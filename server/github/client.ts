// GitHub, read-only: OAuth for the GitHub App, and GraphQL for the year's
// contributions. Base URLs come from the environment so local development
// and end-to-end tests can point at the mock GitHub instead.
import { z } from 'zod';

export const githubApi = () => process.env.GITHUB_API_URL ?? 'https://api.github.com';
export const githubWeb = () => process.env.GITHUB_WEB_URL ?? 'https://github.com';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class GitHubError extends Error {
  readonly status: number;
  readonly kind: 'auth' | 'rate_limited' | 'unavailable' | 'bad_response';
  readonly retryAt: number | undefined;
  constructor(message: string, status: number, kind: GitHubError['kind'], retryAt?: number) {
    super(message);
    this.status = status;
    this.kind = kind;
    this.retryAt = retryAt;
  }
}

/** Exponential backoff with full jitter, capped. */
export function backoff(attempt: number, base = 1_000, cap = 30_000, rand = Math.random): number {
  return Math.round(rand() * Math.min(cap, base * 2 ** attempt));
}

export interface RateInfo {
  remaining: number | null;
  resetAt: number | null;
  cost: number | null;
}

export async function ghFetch(
  url: string,
  init: RequestInit & { token?: string },
  opts: { attempts?: number; onRate?: (r: RateInfo) => void; wait?: (ms: number) => Promise<void> } = {},
): Promise<Response> {
  const attempts = opts.attempts ?? 4;
  const wait = opts.wait ?? sleep;
  for (let attempt = 0; ; attempt++) {
    const headers = new Headers(init.headers);
    headers.set('accept', headers.get('accept') ?? 'application/vnd.github+json');
    headers.set('user-agent', 'receipts-year-in-review');
    headers.set('x-github-api-version', '2022-11-28');
    if (init.token) headers.set('authorization', `Bearer ${init.token}`);
    let res: Response;
    try {
      res = await fetch(url, { ...init, headers, signal: AbortSignal.timeout(20_000) });
    } catch (err) {
      if (attempt + 1 >= attempts)
        throw new GitHubError(`GitHub is unreachable (${(err as Error).name})`, 0, 'unavailable');
      await wait(backoff(attempt));
      continue;
    }
    const remaining = res.headers.get('x-ratelimit-remaining');
    const reset = res.headers.get('x-ratelimit-reset');
    opts.onRate?.({
      remaining: remaining === null ? null : Number(remaining),
      resetAt: reset === null ? null : Number(reset) * 1000,
      cost: null,
    });
    if (res.ok) return res;

    const retryAfter = Number(res.headers.get('retry-after'));
    const limited =
      res.status === 429 || (res.status === 403 && (remaining === '0' || !!res.headers.get('retry-after')));
    if (res.status === 401) throw new GitHubError('GitHub token was rejected', 401, 'auth');
    if (limited) {
      const until = retryAfter
        ? Date.now() + retryAfter * 1000
        : reset
          ? Number(reset) * 1000
          : Date.now() + backoff(attempt);
      // Short waits are absorbed here; long ones go back to the caller, which resumes later from the cursor.
      if (until - Date.now() > 60_000 || attempt + 1 >= attempts)
        throw new GitHubError('GitHub rate limit reached', res.status, 'rate_limited', until);
      await wait(Math.max(0, until - Date.now()) + backoff(0, 500));
      continue;
    }
    if (res.status >= 500 && attempt + 1 < attempts) {
      await wait(backoff(attempt));
      continue;
    }
    throw new GitHubError(
      `GitHub answered ${res.status}`,
      res.status,
      res.status >= 500 ? 'unavailable' : 'bad_response',
    );
  }
}

/** A path with list indexes as #: safe to log (no names, no titles). */
export const redactPath = (p: readonly PropertyKey[]) =>
  p.map((x) => (typeof x === 'number' ? '#' : String(x))).join('.') || '(root)';

/** Error types and paths, never messages (they can quote repository names). */
export const describeErrors = (errors: { type?: string; path?: (string | number)[] }[]) =>
  errors
    .slice(0, 3)
    .map((e) => `${e.type ?? 'error'} at ${redactPath(e.path ?? [])}`)
    .join(', ');

export async function graphql<T>(
  token: string,
  query: string,
  variables: Record<string, unknown>,
  schema: z.ZodType<T>,
  onRate?: (r: RateInfo) => void,
): Promise<T> {
  const res = await ghFetch(
    `${githubApi()}/graphql`,
    {
      method: 'POST',
      token,
      body: JSON.stringify({ query, variables }),
      headers: { 'content-type': 'application/json' },
    },
    { onRate },
  );
  const body = (await res.json()) as {
    data?: unknown;
    errors?: { type?: string; message: string; path?: (string | number)[] }[];
  };
  if (body.errors?.length) {
    if (body.errors.some((e) => e.type === 'RATE_LIMITED'))
      throw new GitHubError('GitHub rate limit reached', 200, 'rate_limited', Date.now() + 60_000);
    // Partial errors: GitHub nulls the nodes it won't show (a deleted repository,
    // one the app can't see) and still returns the rest. Those nodes are skipped
    // downstream. Anything else (a broken query, no data) is a real failure.
    const inNodes = (e: { path?: (string | number)[] }) => !!e.path?.some((x) => typeof x === 'number');
    if (body.data == null || !body.errors.every(inNodes))
      throw new GitHubError(`GitHub GraphQL error: ${describeErrors(body.errors)}`, 200, 'bad_response');
    // Types and index-free paths only: safe to log.
    console.info(
      `[receipts] github partial ${JSON.stringify({ count: body.errors.length, sample: describeErrors(body.errors) })}`,
    );
  }
  const parsed = schema.safeParse(body.data);
  if (!parsed.success)
    throw new GitHubError(
      `GitHub sent a response we did not expect: ${parsed.error.issues
        .slice(0, 3)
        .map((i) => `${i.code} at ${redactPath(i.path)}`)
        .join(', ')}`,
      200,
      'bad_response',
    );
  const rl = (body.data as { rateLimit?: { remaining: number; resetAt: string; cost: number } }).rateLimit;
  if (rl) onRate?.({ remaining: rl.remaining, resetAt: Date.parse(rl.resetAt), cost: rl.cost });
  return parsed.data;
}

// ---------------------------------------------------------------- OAuth

const TokenResponse = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().optional(),
  refresh_token: z.string().optional(),
  refresh_token_expires_in: z.number().optional(),
  token_type: z.string().optional(),
});

export interface GitHubTokens {
  access: string;
  refresh: string | null;
  accessExpiresAt: Date | null;
  refreshExpiresAt: Date | null;
}

function toTokens(t: z.infer<typeof TokenResponse>): GitHubTokens {
  const now = Date.now();
  return {
    access: t.access_token,
    refresh: t.refresh_token ?? null,
    accessExpiresAt: t.expires_in ? new Date(now + t.expires_in * 1000) : null,
    refreshExpiresAt: t.refresh_token_expires_in ? new Date(now + t.refresh_token_expires_in * 1000) : null,
  };
}

async function tokenRequest(params: Record<string, string>): Promise<GitHubTokens> {
  const res = await ghFetch(`${githubWeb()}/login/oauth/access_token`, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      ...params,
    }),
  });
  const parsed = TokenResponse.safeParse(await res.json());
  if (!parsed.success) throw new GitHubError('GitHub did not issue a token', 400, 'auth');
  return toTokens(parsed.data);
}

export const exchangeCode = (code: string, verifier: string, redirectUri: string) =>
  tokenRequest({ code, code_verifier: verifier, redirect_uri: redirectUri });

export const refreshAccess = (refresh: string) =>
  tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh });

const Viewer = z.object({
  id: z.number(),
  login: z.string(),
  name: z.string().nullable().optional(),
  avatar_url: z.string().url().nullable().optional(),
});
export type Viewer = z.infer<typeof Viewer>;

export async function getViewer(token: string): Promise<Viewer> {
  const res = await ghFetch(`${githubApi()}/user`, { token });
  const v = Viewer.safeParse(await res.json());
  if (!v.success) throw new GitHubError('Unexpected user response', 200, 'bad_response');
  return v.data;
}

const Installations = z.object({
  installations: z.array(
    z.object({ id: z.number(), account: z.object({ login: z.string(), type: z.string() }).nullable() }),
  ),
});

export async function listInstallations(token: string): Promise<{ login: string; type: string }[]> {
  try {
    const res = await ghFetch(`${githubApi()}/user/installations?per_page=100`, { token }, { attempts: 1 });
    const parsed = Installations.safeParse(await res.json());
    return parsed.success ? parsed.data.installations.flatMap((i) => (i.account ? [i.account] : [])) : [];
  } catch {
    return [];
  }
}

/** Revokes the app's grant for this user, so disconnecting is real. */
export async function revokeGrant(token: string): Promise<void> {
  const id = process.env.GITHUB_CLIENT_ID ?? '';
  const basic = Buffer.from(`${id}:${process.env.GITHUB_CLIENT_SECRET ?? ''}`).toString('base64');
  await ghFetch(
    `${githubApi()}/applications/${id}/grant`,
    {
      method: 'DELETE',
      headers: { authorization: `Basic ${basic}`, 'content-type': 'application/json' },
      body: JSON.stringify({ access_token: token }),
    },
    { attempts: 1 },
  ).catch(() => undefined);
}
