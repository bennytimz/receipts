// A local stand-in for the parts of GitHub that Receipts talks to, so the
// signed-in flow can be developed and tested end to end at no cost and with
// no real account. It serves Sam Okafor's sample year as "your" activity.
//
//   npm run mock-github            # listens on :8890
//   npm run dev:mock               # netlify dev pointed at it
//
// It checks PKCE and state like the real thing, so the sign-in code path is
// exercised for real. MOCK_GH_DELAY_MS slows each GraphQL page (default 250)
// so progress is visible; MOCK_GH_FAIL_AFTER=n makes page n+1 fail once.
import { createHash, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { fixturePage, phaseOfQuery } from '../server/github/fixtures.ts';
import { SAMPLE_USER, sampleEvents } from '../shared/sample-year.ts';

const PORT = Number(process.env.MOCK_GH_PORT ?? 8890);
const DELAY = Number(process.env.MOCK_GH_DELAY_MS ?? 250);
let failAfter = process.env.MOCK_GH_FAIL_AFTER ? Number(process.env.MOCK_GH_FAIL_AFTER) : null;
let pages = 0;

const events = sampleEvents();
const codes = new Map<string, { challenge: string; redirect: string }>();
const tokens = new Set<string>();
const refreshTokens = new Set<string>();

const b64url = (b: Buffer) => b.toString('base64url');
const token = (prefix: string) => `${prefix}_${b64url(randomBytes(18))}`;

async function body(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

function send(res: ServerResponse, status: number, data: unknown, type = 'application/json') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof data === 'string' ? data : JSON.stringify(data));
}

function authed(req: IncomingMessage): boolean {
  const h = req.headers.authorization ?? '';
  const t = h.replace(/^(bearer|token)\s+/i, '');
  return tokens.has(t);
}

const page = (title: string, inner: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:30rem;margin:4rem auto;padding:0 1rem;color:#222}
.tag{display:inline-block;font:12px monospace;background:#ffe9a8;padding:.15rem .5rem;border-radius:4px}
button{font:inherit;padding:.6rem 1rem;margin-right:.5rem;border-radius:6px;border:1px solid #888;background:#fff;cursor:pointer}
button.primary{background:#222;color:#fff;border-color:#222}</style></head><body>
<p class="tag">Mock GitHub · local test server</p>${inner}</body></html>`;

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const path = url.pathname;
  try {
    if (req.method === 'GET' && path === '/login/oauth/authorize') {
      const redirect = url.searchParams.get('redirect_uri') ?? '';
      const state = url.searchParams.get('state') ?? '';
      const challenge = url.searchParams.get('code_challenge') ?? '';
      if (url.searchParams.get('code_challenge_method') !== 'S256' || !challenge || !state)
        return send(res, 400, page('Bad request', '<p>Missing PKCE or state.</p>'), 'text/html');
      const code = token('code');
      codes.set(code, { challenge, redirect });
      const ok = new URL(redirect);
      ok.searchParams.set('code', code);
      ok.searchParams.set('state', state);
      const no = new URL(redirect);
      no.searchParams.set('error', 'access_denied');
      no.searchParams.set('state', state);
      return send(
        res,
        200,
        page(
          'Authorize (mock)',
          `<h1>Sign in as ${SAMPLE_USER.name}?</h1>
<p>This stand-in returns the sample year as your activity. Nothing leaves your machine.</p>
<form method="get" action="${ok.origin}${ok.pathname}" style="display:inline">
${[...ok.searchParams].map(([k, v]) => `<input type="hidden" name="${k}" value="${v}">`).join('')}
<button class="primary" type="submit">Authorize</button></form>
<form method="get" action="${no.origin}${no.pathname}" style="display:inline">
${[...no.searchParams].map(([k, v]) => `<input type="hidden" name="${k}" value="${v}">`).join('')}
<button type="submit">Cancel</button></form>`,
        ),
        'text/html',
      );
    }

    if (req.method === 'POST' && path === '/login/oauth/access_token') {
      const p = JSON.parse((await body(req)) || '{}') as Record<string, string>;
      if (p.grant_type === 'refresh_token') {
        if (!p.refresh_token || !refreshTokens.delete(p.refresh_token))
          return send(res, 200, { error: 'bad_refresh_token' });
      } else {
        const saved = p.code ? codes.get(p.code) : undefined;
        if (p.code) codes.delete(p.code);
        const expected =
          saved &&
          b64url(
            createHash('sha256')
              .update(p.code_verifier ?? '')
              .digest(),
          );
        if (!saved || expected !== saved.challenge || saved.redirect !== p.redirect_uri)
          return send(res, 200, { error: 'bad_verification_code' });
      }
      const access = token('ghu');
      const refresh = token('ghr');
      tokens.add(access);
      refreshTokens.add(refresh);
      return send(res, 200, {
        access_token: access,
        token_type: 'bearer',
        expires_in: 28_800,
        refresh_token: refresh,
        refresh_token_expires_in: 15_811_200,
      });
    }

    if (req.method === 'GET' && path === '/user') {
      if (!authed(req)) return send(res, 401, { message: 'Bad credentials' });
      return send(res, 200, {
        id: 990_001,
        login: SAMPLE_USER.login,
        name: SAMPLE_USER.name,
        avatar_url: null,
      });
    }

    if (req.method === 'GET' && path === '/user/installations') {
      if (!authed(req)) return send(res, 401, { message: 'Bad credentials' });
      return send(res, 200, {
        installations: [{ id: 1, account: { login: SAMPLE_USER.login, type: 'User' } }],
      });
    }

    if (req.method === 'POST' && path === '/graphql') {
      if (!authed(req)) return send(res, 401, { message: 'Bad credentials' });
      const q = JSON.parse(await body(req)) as {
        query: string;
        variables?: { after?: string | null; from?: string; to?: string };
      };
      const phase = phaseOfQuery(q.query);
      if (!phase) return send(res, 200, { errors: [{ message: 'Unknown query' }] });
      await new Promise((r) => setTimeout(r, DELAY));
      if (failAfter !== null && pages >= failAfter) {
        failAfter = null;
        return send(res, 502, { message: 'Server Error' });
      }
      pages++;
      // Like GitHub, only contributions inside [from, to) (commits are read in windows).
      const v = q.variables ?? {};
      const inWindow = events.filter(
        (e) => (!v.from || e.occurredAt >= v.from) && (!v.to || e.occurredAt < v.to),
      );
      return send(res, 200, { data: fixturePage(inWindow, phase, v.after ?? null, 2) });
    }

    const grant = path.match(/^\/applications\/[^/]+\/grant$/);
    if (req.method === 'DELETE' && grant) {
      const p = JSON.parse((await body(req)) || '{}') as { access_token?: string };
      if (p.access_token) tokens.delete(p.access_token);
      res.writeHead(204).end();
      return;
    }

    if (req.method === 'GET' && /^\/apps\/[^/]+\/installations\/new$/.test(path))
      return send(
        res,
        200,
        page('Install (mock)', '<p>Installing on organizations is not simulated.</p>'),
        'text/html',
      );

    send(res, 404, { message: 'Not Found' });
  } catch (err) {
    send(res, 500, { message: err instanceof Error ? err.message : 'error' });
  }
});

server.listen(PORT, () => console.log(`Mock GitHub listening on http://localhost:${PORT}`));
