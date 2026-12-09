import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { closeDb, testDb, type Db } from '../server/db/client.ts';
import * as store from '../server/db/store.ts';
import { fixturePage } from '../server/github/fixtures.ts';
import { mapPage, runSync, type ContributionSource } from '../server/github/sync.ts';
import { sampleEvents } from '../shared/sample-year.ts';
import { decrypt } from '../server/crypto.ts';

let db: Db;
const year = sampleEvents();
// Commits are regrouped per repo per week on import, so count what an import yields.
const imported = (['prs', 'reviews', 'issues', 'commits'] as const).reduce((n, phase) => {
  let after: string | null = null;
  do {
    const p = mapPage(phase, fixturePage(year, phase, after));
    n += p.events.length;
    after = p.next;
  } while (after);
  return n;
}, 0);

function source(events = year, calls: string[] = []): ContributionSource {
  return {
    async page(phase, after) {
      calls.push(`${phase}:${after ?? '-'}`);
      return mapPage(phase, fixturePage(events, phase, after, 3));
    },
  };
}

async function user(login = 'samokafor', githubId = 1) {
  return store.upsertUser(db, { githubId, login, displayName: 'Sam', avatarUrl: null });
}

async function count(table: string) {
  const r = await db.execute(sql.raw(`select count(*)::int as n from ${table}`));
  return Number((r as unknown as { rows: { n: number }[] }).rows[0]?.n);
}

beforeEach(async () => {
  db = await testDb();
});
afterEach(async () => {
  await closeDb();
});

describe('sync', () => {
  it('imports a year, page by page, and sorts it', async () => {
    const u = await user();
    const run = await store.startRun(db, u.id);
    const progress: string[] = [];
    const out = await runSync({
      db,
      userId: u.id,
      runId: run.id,
      cursor: run.cursor,
      counts: run.counts,
      source: source(),
      onProgress: (p) => progress.push(p.message),
    });
    const events = await store.listEvents(db, u.id);
    expect(events.length).toBe(imported);
    expect(out.counts.reviews).toBe(61);
    expect(out.restricted).toBe(3);
    expect(progress.at(-1)).toMatch(/^All done/);
    expect(events.every((e) => e.reason !== 'Not sorted yet')).toBe(true);
    expect((await store.latestRun(db, u.id))?.status).toBe('done');
  });

  it('is idempotent: importing twice changes nothing', async () => {
    const u = await user();
    for (let i = 0; i < 2; i++) {
      const run = await store.startRun(db, u.id);
      await runSync({
        db,
        userId: u.id,
        runId: run.id,
        cursor: run.cursor,
        counts: run.counts,
        source: source(),
      });
    }
    expect((await store.listEvents(db, u.id)).length).toBe(imported);
  });

  it('resumes from the saved cursor after a crash, without re-reading pages', async () => {
    const u = await user();
    const run = await store.startRun(db, u.id);
    await expect(
      runSync({
        db,
        userId: u.id,
        runId: run.id,
        cursor: run.cursor,
        counts: run.counts,
        source: source(),
        maxPages: 2,
      }),
    ).rejects.toThrow('stopped');
    const saved = (await store.latestRun(db, u.id))!;
    expect(saved.status).toBe('running');
    expect(saved.cursor.phase).toBe('reviews');
    const calls: string[] = [];
    await runSync({
      db,
      userId: u.id,
      runId: saved.id,
      cursor: saved.cursor,
      counts: saved.counts,
      source: source(year, calls),
    });
    expect(calls[0]).toMatch(/^reviews:/);
    expect(calls.some((c) => c.startsWith('prs'))).toBe(false);
    expect((await store.listEvents(db, u.id)).length).toBe(imported);
  });

  it('keeps an AI decision when the rules run again', async () => {
    const u = await user();
    const run = await store.startRun(db, u.id);
    await runSync({
      db,
      userId: u.id,
      runId: run.id,
      cursor: run.cursor,
      counts: run.counts,
      source: source(),
    });
    const e = (await store.listEvents(db, u.id))[0]!;
    await store.saveClassifications(db, [
      { eventId: e.dbId, c: { bucket: 'learned', confidence: 0.7, method: 'ai', reason: 'ai' } },
    ]);
    const again = await store.startRun(db, u.id);
    await runSync({
      db,
      userId: u.id,
      runId: again.id,
      cursor: again.cursor,
      counts: again.counts,
      source: source(),
    });
    expect((await store.listEvents(db, u.id)).find((x) => x.dbId === e.dbId)?.bucket).toBe('learned');
  });
});

describe('privacy', () => {
  it('encrypts tokens at rest', async () => {
    const u = await user();
    await store.saveTokens(db, u.id, {
      access: 'ghu_plain',
      refresh: 'ghr_plain',
      accessExpiresAt: null,
      refreshExpiresAt: null,
    });
    const r = await db.execute(sql.raw('select access_token, refresh_token from github_tokens'));
    const row = (r as unknown as { rows: { access_token: string; refresh_token: string }[] }).rows[0]!;
    expect(row.access_token).not.toContain('ghu_plain');
    expect(decrypt(row.access_token)).toBe('ghu_plain');
    expect((await store.loadTokens(db, u.id))?.refresh).toBe('ghr_plain');
  });

  it('“Delete everything” removes every row the user owns and nobody else’s', async () => {
    const sam = await user('samokafor', 1);
    const other = await user('someone', 2);
    for (const u of [sam, other]) {
      const run = await store.startRun(db, u.id);
      await runSync({
        db,
        userId: u.id,
        runId: run.id,
        cursor: run.cursor,
        counts: run.counts,
        source: source(),
      });
      await store.saveTokens(db, u.id, {
        access: 'a',
        refresh: null,
        accessExpiresAt: null,
        refreshExpiresAt: null,
      });
      await store.saveCheckin(db, u.id, '2026-12-08', [], 'Helped the payments team');
      await store.saveReceipt(db, {
        userId: u.id,
        year: 2026,
        draft: {},
        writer: 'plain',
        evidenceHash: 'h',
        verificationReport: {
          checkedSentences: 0,
          keptSentences: 0,
          checkedClaims: 0,
          citations: 0,
          removed: [],
        },
      });
      await store.addUsage(db, 'ai_draft', 100, 0.1, u.id);
    }
    const before = await store.storedCounts(db, sam.id);
    expect(before.events).toBeGreaterThan(100);

    await store.deleteEverything(db, sam.id);

    expect(await store.getUser(db, sam.id)).toBeNull();
    expect(await store.storedCounts(db, sam.id)).toEqual({
      events: 0,
      repos: 0,
      receipts: 0,
      checkins: 0,
      syncRuns: 0,
    });
    expect(await store.loadTokens(db, sam.id)).toBeNull();
    const ledger = await db.execute(
      sql.raw(`select count(*)::int as n from usage_ledger where user_id = ${sam.id}`),
    );
    expect((ledger as unknown as { rows: { n: number }[] }).rows[0]?.n).toBe(0);
    expect((await store.storedCounts(db, other.id)).events).toBe(before.events + 0);
    expect(await count('classifications')).toBeGreaterThan(0);
  });
});

describe('check-ins', () => {
  it('turns a note into evidence, and removes it when cleared', async () => {
    const u = await user();
    await store.saveCheckin(db, u.id, '2026-12-08', [], 'Unblocked the payments team');
    let notes = (await store.listEvents(db, u.id)).filter((e) => e.kind === 'note');
    expect(notes[0]?.bucket).toBe('helped');
    await store.saveCheckin(db, u.id, '2026-12-08', [], null);
    notes = (await store.listEvents(db, u.id)).filter((e) => e.kind === 'note');
    expect(notes).toEqual([]);
  });
});
