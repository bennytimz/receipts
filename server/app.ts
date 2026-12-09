// The Receipts API, served by Netlify Server as one long-running process.
import path from 'node:path';
import { Hono, type Context, type Next } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import { decideDraft, mayClassify, parseCaps, aiCredits, dbCredits, type CapConfig } from '../shared/caps.ts';
import { SECTIONS, type ClassifiedEvent, type VerifiedDraft } from '../shared/domain.ts';
import { buildPack, packHash, localDate } from '../shared/evidence.ts';
import {
  buildYearView,
  totalsOf,
  toTimeline,
  yesterdayOf,
  type ReceiptView,
  type YearView,
} from '../shared/views.ts';
import { draftWithAi, plainResult, type DraftResult } from './ai/drafter.ts';
import { classifyUnclear } from './ai/classifier.ts';
import { providerFromEnv } from './ai/provider.ts';
import { pkceChallenge, randomToken, sign, unsign } from './crypto.ts';
import { getDb, meter, type Db } from './db/client.ts';
import * as store from './db/store.ts';
import {
  exchangeCode,
  getViewer,
  GitHubError,
  githubWeb,
  listInstallations,
  redactPath,
  refreshAccess,
  revokeGrant,
} from './github/client.ts';
import { githubSource, runSync, weekStart, type Progress } from './github/sync.ts';
import { unclear } from '../shared/classify.ts';
import { runtimeConfig, sampleDraft } from './runtime-config.ts';

const log = (msg: string, extra: Record<string, string | number | boolean> = {}) =>
  // Only ids and counts are logged: never repo names, titles or tokens.
  console.log(`[receipts] ${msg}`, Object.keys(extra).length ? JSON.stringify(extra) : '');

const SESSION = 'rcpt_s';
const CSRF = 'rcpt_csrf';
const OAUTH = 'rcpt_oauth';
const SESSION_DAYS = 30;

interface Session {
  uid: number;
  login: string;
  exp: number;
}

type Env = { Variables: { session: Session | null; usedDb: boolean } };

const isSecure = () =>
  process.env.NETLIFY_DEV !== 'true' && !process.env.VITEST && process.env.NODE_ENV !== 'test';

function origin(c: Context): string {
  // APP_ORIGIN pins it locally, where netlify dev proxies through a random port.
  if (process.env.APP_ORIGIN) return process.env.APP_ORIGIN;
  if (process.env.URL && isSecure()) return process.env.URL;
  const u = new URL(c.req.url);
  const host = c.req.header('x-forwarded-host') ?? c.req.header('host') ?? u.host;
  const proto = c.req.header('x-forwarded-proto') ?? u.protocol.replace(':', '');
  return `${proto}://${host}`;
}

// ---------------------------------------------------------------- rate limiting

const buckets = new Map<string, { tokens: number; at: number }>();
function rateLimited(key: string, perMinute: number, burst = perMinute): boolean {
  const now = Date.now();
  const b = buckets.get(key) ?? { tokens: burst, at: now };
  b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 60_000) * perMinute);
  b.at = now;
  const limited = b.tokens < 1;
  if (!limited) b.tokens -= 1;
  buckets.set(key, b);
  if (buckets.size > 5_000) for (const [k, v] of buckets) if (now - v.at > 600_000) buckets.delete(k);
  return limited;
}

const clientIp = (c: Context) =>
  c.req.header('x-nf-client-connection-ip') ??
  c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ??
  'local';

function limit(name: string, perMinute: number, burst?: number) {
  return async (c: Context<Env>, next: Next) => {
    const who = c.get('session')?.uid ?? clientIp(c);
    if (rateLimited(`${name}:${who}`, perMinute, burst)) {
      return c.json({ error: 'slow_down', message: 'That’s a lot of requests. Give it a minute.' }, 429);
    }
    await next();
  };
}

// ---------------------------------------------------------------- database budget

let ledgerBase: { db: number; aiToday: number; aiTotal: number; day: string } | null = null;

async function loadLedger(db: Db) {
  const day = new Date().toISOString().slice(0, 10);
  if (!ledgerBase || ledgerBase.day !== day) {
    const t = await store.usageTotals(db, day);
    ledgerBase = { db: t.dbTotal, aiToday: t.aiToday, aiTotal: t.aiTotal, day };
    meter.takeUnflushedMinutes(); // what is already in the ledger is not counted twice
    sessionMinutesAtLoad = meter.minutes;
  }
  return ledgerBase;
}
let sessionMinutesAtLoad = 0;

function dbCap(): number {
  const v = Number(process.env.DB_CREDITS_CAP);
  return Number.isFinite(v) && v > 0 ? v : 4.5;
}

const RESTING = {
  error: 'resting',
  message:
    'Receipts has used its database budget for now, so signed-in years are resting. The sample year still works.',
};

async function withDb(c: Context<Env>): Promise<Db | Response> {
  if ((await runtimeConfig()).dbEnabled === false) return c.json(RESTING, 503);
  const db = await getDb();
  c.set('usedDb', true);
  const l = await loadLedger(db);
  const spent = l.db + dbCredits(meter.minutes - sessionMinutesAtLoad);
  if (spent >= dbCap()) {
    return c.json(RESTING, 503);
  }
  return db;
}

async function flushMeter(c: Context<Env>) {
  if (!c.get('usedDb')) return;
  const minutes = meter.takeUnflushedMinutes();
  if (minutes <= 0) return;
  try {
    const db = await getDb();
    await store.addUsage(db, 'db_compute', minutes, dbCredits(minutes));
    if (ledgerBase) ledgerBase.db += dbCredits(minutes);
    sessionMinutesAtLoad += minutes;
  } catch (err) {
    log('meter flush failed', { error: (err as Error).message.slice(0, 80) });
  }
}

// ---------------------------------------------------------------- tokens

async function validToken(db: Db, userId: number): Promise<string | null> {
  const t = await store.loadTokens(db, userId);
  if (!t) return null;
  const soon = Date.now() + 5 * 60_000;
  if (t.accessExpiresAt && t.accessExpiresAt.getTime() < soon && t.refresh) {
    try {
      const fresh = await refreshAccess(t.refresh);
      await store.saveTokens(db, userId, fresh);
      return fresh.access;
    } catch {
      return null;
    }
  }
  return t.access;
}

// ---------------------------------------------------------------- sync jobs

interface Job {
  progress: Progress;
  listeners: Set<(p: Progress | { error: string; message: string }) => void>;
  finished: boolean;
  error?: { error: string; message: string };
}
const jobs = new Map<number, Job>();
const yearCache = new Map<number, { view: YearView; at: number }>();

const SYNC_ERRORS: Record<string, string> = {
  rate_limited: 'GitHub asked us to slow down. We saved our place and will pick up from here.',
  unavailable: 'GitHub isn’t answering right now. We saved our place; try again in a few minutes.',
  auth: 'GitHub no longer accepts our sign-in. Please connect GitHub again.',
  bad_response: 'GitHub sent something unexpected. We saved our place; try again shortly.',
};

async function startSync(
  db: Db,
  userId: number,
  login: string,
  opts: { force?: boolean } = {},
): Promise<Job> {
  const existing = jobs.get(userId);
  if (existing && !existing.finished) return existing;

  const last = await store.latestRun(db, userId);
  const now = new Date();
  let run = last?.status === 'running' ? last : null;
  if (!run) {
    if (
      last?.status === 'done' &&
      !opts.force &&
      last.finishedAt &&
      now.getTime() - last.finishedAt.getTime() < 10 * 60_000
    ) {
      const job: Job = {
        progress: { phase: 'done', counts: last.counts, restricted: 0, message: 'Already up to date.' },
        listeners: new Set(),
        finished: true,
      };
      return job;
    }
    // Incremental after the first import: from the Monday on or before two days
    // before the last good run. Commits are stored per repo per whole week, so
    // the window must start on a week boundary, or a partial week's count
    // would overwrite the full one.
    const from =
      last?.status === 'done' && last.finishedAt
        ? new Date(
            `${weekStart(new Date(last.finishedAt.getTime() - 2 * 86_400_000).toISOString())}T00:00:00Z`,
          )
        : new Date(now.getTime() - 365 * 86_400_000);
    run = await store.startRun(db, userId);
    run.cursor = { phase: 'prs', after: null, from: from.toISOString(), to: now.toISOString() };
    await store.updateRun(db, run.id, run.cursor, run.counts);
  }

  const job: Job = {
    progress: { phase: run.cursor.phase, counts: run.counts, restricted: 0, message: 'Opening your year…' },
    listeners: new Set(),
    finished: false,
  };
  jobs.set(userId, job);
  const emit = (p: Progress) => {
    job.progress = p;
    for (const l of job.listeners) l(p);
  };
  const fail = (kind: string) => {
    job.error = { error: kind, message: SYNC_ERRORS[kind] ?? 'Something went wrong. We saved our place.' };
    for (const l of job.listeners) l(job.error);
  };

  const runId = run.id;
  const cursor = run.cursor;
  void (async () => {
    try {
      const token = await validToken(db, userId);
      if (!token) throw new GitHubError('no token', 401, 'auth');
      const from = new Date(cursor.from ?? now.getTime() - 365 * 86_400_000);
      const to = new Date(cursor.to ?? now.toISOString());
      await runSync({
        db,
        userId,
        runId,
        cursor,
        counts: run.counts,
        source: githubSource(token, login, from, to),
        onProgress: emit,
      });
      await aiClassify(db, userId);
      yearCache.delete(userId);
      log('sync done', { user: userId });
    } catch (err) {
      const kind = err instanceof GitHubError ? err.kind : 'unavailable';
      // Rate limits and outages keep the run open, so the next start resumes from its cursor.
      if (kind === 'auth') await store.finishRun(db, runId, 'failed', kind).catch(() => undefined);
      else await store.markRunError(db, runId, kind).catch(() => undefined);
      log('sync stopped', {
        user: userId,
        kind,
        error: err instanceof Error ? err.name : 'unknown',
        // GitHubError messages carry only types, codes and index-free paths, and
        // Zod issues are reduced to code and path. Other messages can quote
        // titles, so they are logged on a local machine only.
        detail:
          err instanceof GitHubError
            ? err.message.slice(0, 300)
            : err instanceof z.ZodError
              ? err.issues
                  .slice(0, 3)
                  .map((i) => `${i.code} at ${redactPath(i.path)}`)
                  .join(', ')
              : process.env.NETLIFY_DEV === 'true' && err instanceof Error
                ? err.message.slice(0, 300)
                : '',
      });
      fail(kind);
    } finally {
      job.finished = true;
      setTimeout(() => {
        if (jobs.get(userId) === job) jobs.delete(userId);
      }, 60_000);
      const minutes = meter.takeUnflushedMinutes();
      if (minutes > 0)
        await store.addUsage(db, 'db_compute', minutes, dbCredits(minutes)).catch(() => undefined);
    }
  })();
  return job;
}

async function capConfig(): Promise<CapConfig> {
  const caps = parseCaps(process.env);
  const rc = await runtimeConfig();
  if (rc.aiEnabled === false) caps.aiEnabled = false;
  return caps;
}

async function aiClassify(db: Db, userId: number) {
  const l = await loadLedger(db);
  const caps = await capConfig();
  if (!mayClassify(caps, { globalCreditsToday: l.aiToday, globalCreditsTotal: l.aiTotal })) return;
  const events = await store.listEvents(db, userId);
  const todo = unclear(events);
  if (!todo.length) return;
  const provider = providerFromEnv();
  const { decisions, inputTokens, outputTokens } = await classifyUnclear(todo, provider).catch(() => ({
    decisions: new Map(),
    inputTokens: 0,
    outputTokens: 0,
  }));
  if (inputTokens) {
    const credits = aiCredits(inputTokens, outputTokens);
    await store.addUsage(db, 'ai_classify', inputTokens + outputTokens, credits, userId);
    l.aiToday += credits;
    l.aiTotal += credits;
  }
  const byId = new Map(events.map((e) => [e.id, e]));
  await store.saveClassifications(
    db,
    [...decisions].flatMap(([id, bucket]) => {
      const e = byId.get(id);
      return e
        ? [
            {
              eventId: e.dbId,
              c: {
                bucket,
                confidence: 0.7,
                method: 'ai' as const,
                reason: 'Sorted by the AI from its title',
              },
            },
          ]
        : [];
    }),
  );
}

// ---------------------------------------------------------------- year view

async function yearView(db: Db, s: Session, year: number): Promise<YearView | null> {
  const cached = yearCache.get(s.uid);
  if (cached && cached.view.year === year && Date.now() - cached.at < 10 * 60_000) return cached.view;
  const user = await store.getUser(db, s.uid);
  if (!user) return null;
  const events = await store.listEvents(db, s.uid);
  const kept = await store.allKept(db, s.uid);
  const last = await store.latestRun(db, s.uid);
  const view = buildYearView(events, {
    person: { login: user.login, name: user.displayName, avatarUrl: user.avatarUrl },
    year,
    timeZone: user.timeZone,
    kept,
    lastSyncedAt: last?.finishedAt?.toISOString() ?? null,
  });
  yearCache.set(s.uid, { view, at: Date.now() });
  return view;
}

const currentYear = () => new Date().getUTCFullYear();

function receiptView(row: store.ReceiptRow, notice?: string): ReceiptView {
  const stored = row.draft as {
    draft: VerifiedDraft;
    facts: ReceiptView['facts'];
    items: ReceiptView['items'];
  };
  const fakePack = { facts: stored.facts } as Parameters<typeof totalsOf>[0];
  return {
    year: row.year,
    draft: stored.draft,
    report: row.verificationReport,
    writer: row.writer,
    model: row.model,
    generatedAt: row.generatedAt.toISOString(),
    version: row.version,
    facts: stored.facts,
    items: stored.items,
    totals: totalsOf(fakePack),
    ...(notice ? { notice } : {}),
  };
}

// ---------------------------------------------------------------- app

export function createApp() {
  const app = new Hono<Env>();

  app.use('*', async (c, next) => {
    c.set('usedDb', false);
    c.set('session', unsign<Session>(getCookie(c, SESSION)));
    const s = c.get('session');
    if (s && s.exp < Date.now()) c.set('session', null);
    await next();
    // One Set-Cookie per response, at most: some proxies keep only the last
    // one. So sign-in sets the session alone, and the CSRF cookie (readable by
    // the page, for the double-submit check) follows on the next API call.
    if (c.get('session') && !getCookie(c, CSRF) && !c.res.headers.has('set-cookie')) {
      setCookie(c, CSRF, randomToken(18), {
        httpOnly: false,
        secure: isSecure(),
        sameSite: 'Lax',
        path: '/',
        maxAge: SESSION_DAYS * 86_400,
      });
    }
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    c.header('X-Frame-Options', 'DENY');
    c.header('Cache-Control', c.res.headers.get('Cache-Control') ?? 'no-store');
    if (isSecure()) c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    if (!c.res.headers.has('Content-Security-Policy'))
      c.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    await flushMeter(c);
  });

  // CSRF: mutations need the double-submit token and a same-origin Origin header.
  app.use('/api/*', async (c, next) => {
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      const o = c.req.header('origin');
      if (o && new URL(o).host !== new URL(origin(c)).host) return c.json({ error: 'forbidden' }, 403);
      const cookie = getCookie(c, CSRF);
      if (!cookie || cookie !== c.req.header('x-csrf-token'))
        return c.json({ error: 'csrf', message: 'Please refresh the page and try again.' }, 403);
    }
    await next();
  });

  const needSession = async (c: Context<Env>, next: Next) => {
    if (!c.get('session')) return c.json({ error: 'signed_out' }, 401);
    await next();
  };

  app.get('/api/health', (c) => c.json({ ok: true }));

  app.get('/api/config', async (c) => {
    const rc = await runtimeConfig();
    return c.json({
      aiEnabled: (await capConfig()).aiEnabled,
      installUrl: installUrl(),
      notice: rc.notice ?? null,
    });
  });

  app.get('/api/sample/draft', async (c) => {
    const draft = await sampleDraft();
    // The CDN keeps it for an hour, so the sample costs the server almost nothing.
    c.header('Cache-Control', 'public, max-age=300');
    c.header('Netlify-CDN-Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return draft ? c.json(draft) : c.body(null, 204);
  });

  // ------------------------------------------------------------ auth

  app.get('/auth/login', limit('auth', 10), (c) => {
    if (!process.env.GITHUB_CLIENT_ID) return c.redirect('/?error=not_configured');
    const state = randomToken(18);
    const verifier = randomToken(32);
    setCookie(c, OAUTH, sign({ state, verifier, exp: Date.now() + 10 * 60_000 }), {
      httpOnly: true,
      secure: isSecure(),
      sameSite: 'Lax',
      path: '/auth',
      maxAge: 600,
    });
    const url = new URL(`${githubWeb()}/login/oauth/authorize`);
    url.searchParams.set('client_id', process.env.GITHUB_CLIENT_ID);
    url.searchParams.set('redirect_uri', `${origin(c)}/auth/callback`);
    url.searchParams.set('state', state);
    url.searchParams.set('code_challenge', pkceChallenge(verifier));
    url.searchParams.set('code_challenge_method', 'S256');
    return c.redirect(url.toString());
  });

  app.get('/auth/callback', limit('auth', 10), async (c) => {
    const code = c.req.query('code');
    const state = c.req.query('state');
    const saved = unsign<{ state: string; verifier: string; exp: number }>(getCookie(c, OAUTH));
    // The OAuth cookie is left to expire (ten minutes): its state is single-use,
    // and each response sets at most one cookie (see the middleware above).
    if (c.req.query('error')) return c.redirect('/?error=denied');
    // Arriving from "install the app" carries no state of ours: sign in properly.
    if (!state && c.req.query('installation_id')) return c.redirect('/auth/login');
    if (!code || !saved || saved.exp < Date.now() || saved.state !== state)
      return c.redirect('/?error=expired');
    let tokens;
    let viewer;
    try {
      tokens = await exchangeCode(code, saved.verifier, `${origin(c)}/auth/callback`);
      viewer = await getViewer(tokens.access);
    } catch (err) {
      log('sign-in failed', { kind: err instanceof GitHubError ? err.kind : 'unknown' });
      return c.redirect('/?error=github');
    }
    const db = await withDb(c);
    if (db instanceof Response) return c.redirect('/?error=resting');
    const user = await store.upsertUser(db, {
      githubId: viewer.id,
      login: viewer.login,
      displayName: viewer.name ?? null,
      avatarUrl: viewer.avatar_url ?? null,
    });
    await store.saveTokens(db, user.id, tokens);
    yearCache.delete(user.id);
    const session: Session = { uid: user.id, login: user.login, exp: Date.now() + SESSION_DAYS * 86_400_000 };
    setCookie(c, SESSION, sign(session), {
      httpOnly: true,
      secure: isSecure(),
      sameSite: 'Lax',
      path: '/',
      maxAge: SESSION_DAYS * 86_400,
    });
    log('signed in', { user: user.id });
    const last = await store.latestRun(db, user.id);
    return c.redirect(last?.status === 'done' ? '/app' : '/app/sync');
  });

  app.post('/api/logout', (c) => {
    deleteCookie(c, SESSION, { path: '/' });
    return c.json({ ok: true });
  });

  // ------------------------------------------------------------ me

  app.get('/api/me', needSession, async (c) => {
    const s = c.get('session') as Session;
    const db = await withDb(c);
    if (db instanceof Response) return db;
    const user = await store.getUser(db, s.uid);
    if (!user) {
      deleteCookie(c, SESSION, { path: '/' });
      return c.json({ error: 'signed_out' }, 401);
    }
    const last = await store.latestRun(db, s.uid);
    const tz = c.req.query('tz');
    if (tz && tz !== user.timeZone && tz.length < 64 && isTimeZone(tz)) {
      await store.setTimeZone(db, s.uid, tz);
      yearCache.delete(s.uid);
    }
    return c.json({
      person: { login: user.login, name: user.displayName, avatarUrl: user.avatarUrl },
      sync: last
        ? { status: last.status, finishedAt: last.finishedAt, counts: last.counts, error: last.error }
        : null,
      installUrl: installUrl(),
    });
  });

  app.get('/api/installations', needSession, limit('gh', 6), async (c) => {
    const s = c.get('session') as Session;
    const db = await withDb(c);
    if (db instanceof Response) return db;
    const token = await validToken(db, s.uid);
    return c.json({ installations: token ? await listInstallations(token) : [], installUrl: installUrl() });
  });

  // ------------------------------------------------------------ sync

  app.post('/api/sync', needSession, limit('sync', 4, 4), async (c) => {
    const s = c.get('session') as Session;
    const db = await withDb(c);
    if (db instanceof Response) return db;
    const body = z.object({ force: z.boolean().optional() }).safeParse(await c.req.json().catch(() => ({})));
    const job = await startSync(db, s.uid, s.login, { force: body.success ? body.data.force : false });
    return c.json({ progress: job.progress, finished: job.finished, error: job.error ?? null });
  });

  app.get('/api/sync/stream', needSession, async (c) => {
    const s = c.get('session') as Session;
    const job = jobs.get(s.uid);
    return streamSSE(c, async (stream) => {
      if (!job) {
        await stream.writeSSE({ event: 'idle', data: '{}' });
        return;
      }
      await stream.writeSSE({ event: 'progress', data: JSON.stringify(job.progress) });
      if (job.finished) {
        await stream.writeSSE({
          event: job.error ? 'error' : 'done',
          data: JSON.stringify(job.error ?? job.progress),
        });
        return;
      }
      await new Promise<void>((resolve) => {
        const listener = (p: Progress | { error: string; message: string }) => {
          const isError = 'error' in p;
          const last = isError || p.phase === 'done';
          // Close only once the final event is written, or it can be lost.
          void stream
            .writeSSE({ event: isError ? 'error' : last ? 'done' : 'progress', data: JSON.stringify(p) })
            .finally(() => last && finish());
        };
        const heartbeat = setInterval(() => void stream.writeSSE({ event: 'ping', data: '' }), 15_000);
        const finish = () => {
          clearInterval(heartbeat);
          job.listeners.delete(listener);
          resolve();
        };
        job.listeners.add(listener);
        stream.onAbort(finish);
      });
    });
  });

  // ------------------------------------------------------------ year

  app.get('/api/year', needSession, async (c) => {
    const s = c.get('session') as Session;
    const db = await withDb(c);
    if (db instanceof Response) return db;
    const view = await yearView(db, s, Number(c.req.query('year')) || currentYear());
    return view ? c.json(view) : c.json({ error: 'signed_out' }, 401);
  });

  // ------------------------------------------------------------ receipt

  app.get('/api/receipt', needSession, async (c) => {
    const s = c.get('session') as Session;
    const db = await withDb(c);
    if (db instanceof Response) return db;
    const year = Number(c.req.query('year')) || currentYear();
    const row = await store.latestReceipt(db, s.uid, year);
    return c.json({ receipt: row ? receiptView(row) : null, caps: await capsFor(db, s.uid, year) });
  });

  async function capsFor(db: Db, uid: number, year: number) {
    const l = await loadLedger(db);
    const counts = await store.draftCounts(db, uid, year);
    const d = decideDraft(await capConfig(), {
      userDraftsToday: counts.today,
      userDraftsThisYear: counts.year,
      globalCreditsToday: l.aiToday,
      globalCreditsTotal: l.aiTotal,
    });
    return { ...d, draftsLeftThisYear: Math.max(0, 3 - counts.year) };
  }

  app.post('/api/receipt/generate', needSession, limit('generate', 3, 3), async (c) => {
    const s = c.get('session') as Session;
    const db = await withDb(c);
    if (db instanceof Response) return db;
    const year = Number(c.req.query('year')) || currentYear();
    const view = await yearView(db, s, year);
    if (!view) return c.json({ error: 'signed_out' }, 401);
    if (!view.events.length)
      return c.json(
        { error: 'empty', message: 'There’s nothing to write about yet. Import your year first.' },
        409,
      );

    const events = await store.listEvents(db, s.uid);
    const user = await store.getUser(db, s.uid);
    const tz = user?.timeZone ?? 'UTC';
    const kept = await store.allKept(db, s.uid);
    const pack = buildPack(events, { year, login: s.login, timeZone: tz, kept, perBucket: 6 });
    const hash = await packHash(pack);

    const cached = await store.receiptByHash(db, s.uid, year, hash);
    const caps = await capsFor(db, s.uid, year);
    if (cached && (cached.writer === 'ai' || !caps.allowed || caps.writer === 'plain')) {
      return c.json({
        receipt: receiptView(cached, 'Nothing new since your last draft, so here it is again.'),
        caps,
      });
    }
    if (!caps.allowed) return c.json({ error: 'capped', message: caps.message, caps }, 429);

    const owned = new Set(events.map((e) => e.id));
    const verifyOpts = { ownsEvent: (id: string) => owned.has(id) };
    let result: DraftResult;
    if (caps.writer === 'ai') {
      result = await draftWithAi(pack, providerFromEnv(), verifyOpts);
      if (result.inputTokens) {
        await store.addUsage(db, 'ai_draft', result.inputTokens + result.outputTokens, result.credits, s.uid);
        const l = await loadLedger(db);
        l.aiToday += result.credits;
        l.aiTotal += result.credits;
      }
    } else {
      result = plainResult(pack, verifyOpts, caps.message);
    }
    const row = await store.saveReceipt(db, {
      userId: s.uid,
      year,
      draft: { draft: result.draft, facts: pack.facts, items: pack.items },
      writer: result.writer,
      model: result.model,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      costEstimate: result.credits,
      evidenceHash: hash,
      verificationReport: result.report,
    });
    log('receipt written', {
      user: s.uid,
      writer: result.writer,
      attempts: result.attempts,
      removed: result.report.removed.length,
    });
    return c.json({ receipt: receiptView(row, result.fallback), caps: await capsFor(db, s.uid, year) });
  });

  const EditBody = z.object({
    year: z.number().int(),
    draft: z.record(
      z.enum(SECTIONS),
      z
        .array(
          z.object({
            text: z.string().min(1).max(600),
            evidenceIds: z.array(z.string().max(40)).max(8),
            edited: z.boolean().optional(),
          }),
        )
        .max(12),
    ),
  });

  app.put('/api/receipt', needSession, limit('edit', 30), async (c) => {
    const s = c.get('session') as Session;
    const body = EditBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'invalid' }, 400);
    const db = await withDb(c);
    if (db instanceof Response) return db;
    const row = await store.latestReceipt(db, s.uid, body.data.year);
    if (!row) return c.json({ error: 'missing' }, 404);
    const stored = row.draft as { draft: VerifiedDraft; facts: unknown[]; items: { id: string }[] };
    const known = new Set([
      ...stored.items.map((i) => i.id),
      ...(stored.facts as { id: string }[]).map((f) => f.id),
    ]);
    const draft = Object.fromEntries(
      SECTIONS.map((sec) => {
        const before = new Map(stored.draft[sec].map((x) => [x.text, x]));
        return [
          sec,
          (body.data.draft[sec] ?? []).map((x) => ({
            text: x.text.trim(),
            evidenceIds: x.evidenceIds.filter((id) => known.has(id)),
            ...(before.has(x.text.trim())
              ? before.get(x.text.trim())?.edited
                ? { edited: true }
                : {}
              : { edited: true }),
          })),
        ];
      }),
    ) as VerifiedDraft;
    await store.updateReceiptDraft(db, s.uid, row.id, { ...stored, draft });
    const updated = await store.latestReceipt(db, s.uid, body.data.year);
    return c.json({ receipt: updated ? receiptView(updated) : null });
  });

  // ------------------------------------------------------------ today

  app.get('/api/today', needSession, async (c) => {
    const s = c.get('session') as Session;
    const db = await withDb(c);
    if (db instanceof Response) return db;
    const user = await store.getUser(db, s.uid);
    if (!user) return c.json({ error: 'signed_out' }, 401);
    const today = localDate(new Date().toISOString(), user.timeZone);
    const date = yesterdayOf(today);
    const from = new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000);
    const to = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000);
    const events = (await store.listEvents(db, s.uid, from, to)).filter(
      (e) => localDate(e.occurredAt, user.timeZone) === date && e.kind !== 'note',
    );
    const checkin = await store.getCheckin(db, s.uid, date);
    return c.json({
      date,
      events: toTimeline(events as ClassifiedEvent[], user.timeZone),
      checkin: checkin ? { kept: checkin.keptEventIds, note: checkin.note } : null,
    });
  });

  app.put('/api/today', needSession, limit('today', 20), async (c) => {
    const s = c.get('session') as Session;
    const body = z
      .object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        kept: z.array(z.string().max(200)).max(100),
        note: z.string().max(200).nullable(),
      })
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'invalid' }, 400);
    const db = await withDb(c);
    if (db instanceof Response) return db;
    const owned = await store.ownedSourceIds(db, s.uid, body.data.kept);
    const note = body.data.note?.trim() || null;
    await store.saveCheckin(
      db,
      s.uid,
      body.data.date,
      body.data.kept.filter((k) => owned.has(k)),
      note,
    );
    yearCache.delete(s.uid);
    return c.json({ ok: true });
  });

  // ------------------------------------------------------------ privacy

  app.get('/api/privacy', needSession, async (c) => {
    const s = c.get('session') as Session;
    const db = await withDb(c);
    if (db instanceof Response) return db;
    const tokens = await store.loadTokens(db, s.uid);
    return c.json({
      counts: await store.storedCounts(db, s.uid),
      token: tokens
        ? { encrypted: true, expiresAt: tokens.accessExpiresAt, refreshable: !!tokens.refresh }
        : null,
    });
  });

  app.post('/api/disconnect', needSession, limit('auth', 10), async (c) => {
    const s = c.get('session') as Session;
    const db = await withDb(c);
    if (db instanceof Response) return db;
    const t = await store.loadTokens(db, s.uid);
    if (t) await revokeGrant(t.access);
    await store.deleteTokens(db, s.uid);
    return c.json({ ok: true });
  });

  app.delete('/api/me', needSession, limit('auth', 10), async (c) => {
    const s = c.get('session') as Session;
    const db = await withDb(c);
    if (db instanceof Response) return db;
    const t = await store.loadTokens(db, s.uid).catch(() => null);
    if (t) await revokeGrant(t.access);
    await store.deleteEverything(db, s.uid);
    yearCache.delete(s.uid);
    jobs.delete(s.uid);
    deleteCookie(c, SESSION, { path: '/' });
    log('deleted everything', { user: s.uid });
    return c.json({ ok: true });
  });

  app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));

  // The app shell, for SPA paths that reach the server. `netlify dev` sends
  // every non-static path here, ahead of the rewrites in netlify.toml. In
  // production the server's `path` config should keep it to /api and /auth,
  // with the CDN serving the app; this is the fallback if it ever doesn't.
  const SPA =
    /^\/(sample(\/(receipt|today))?|app(\/(sync|receipt|today|privacy))?|connect|engineering|why)\/?$/;
  let shell: string | null = null;
  app.get('*', async (c) => {
    const { readFile } = await import('node:fs/promises');
    const pathname = new URL(c.req.url).pathname;
    shell ??= await Promise.any(
      [new URL('../dist/index.html', import.meta.url), path.resolve('dist/index.html')].map((f) =>
        readFile(f, 'utf8'),
      ),
    ).catch(() => null);
    if (shell === null) return c.text('Not found', 404);
    c.header(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://avatars.githubusercontent.com; font-src 'self'; connect-src 'self'; frame-ancestors 'none'",
    );
    c.header('Cache-Control', 'no-cache');
    return c.html(shell, SPA.test(pathname) ? 200 : 404);
  });

  app.onError((err, c) => {
    log('error', { path: new URL(c.req.url).pathname, message: err.message.slice(0, 120) });
    return c.json({ error: 'server', message: 'Something broke on our side. Your data is safe.' }, 500);
  });

  return app;
}

function installUrl() {
  return `${githubWeb()}/apps/${process.env.GITHUB_APP_SLUG ?? 'receipts-year-in-review'}/installations/new`;
}

function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** For tests: forget in-memory state between cases. */
export function resetMemory() {
  jobs.clear();
  yearCache.clear();
  buckets.clear();
  ledgerBase = null;
}

export { jobs as _jobs };
