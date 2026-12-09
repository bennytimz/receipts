// Records one account's real GraphQL responses, anonymised, as regression
// fixtures: structure, nulls, numbers, dates and languages are kept; names,
// titles, ids, URLs, logins, labels and cursors are replaced.
//   GITHUB_TOKEN=... GITHUB_LOGIN=... npx tsx scripts/capture-github.ts
import fs from 'node:fs';
import { COMMIT_WINDOWS, QUERIES, commitWindow } from '../server/github/sync.ts';

const token = process.env.GITHUB_TOKEN;
const login = process.env.GITHUB_LOGIN;
if (!token || !login) throw new Error('Set GITHUB_TOKEN and GITHUB_LOGIN');

const maps = new Map<string, Map<string, string>>();
const alias = (kind: string, value: string, make: (n: number) => string) => {
  const m = maps.get(kind) ?? new Map<string, string>();
  maps.set(kind, m);
  if (!m.has(value)) m.set(value, make(m.size + 1));
  return m.get(value) as string;
};
const repoOf = (v: string) => alias('repo', v, (n) => `owner-${Math.ceil(n / 3)}/repo-${n}`);

function anonymise(x: unknown, key = '', parent = ''): unknown {
  if (Array.isArray(x)) return x.map((v) => anonymise(v, key, parent));
  if (x && typeof x === 'object')
    return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, anonymise(v, k, key)]));
  if (typeof x !== 'string') return x;
  switch (key) {
    case 'nameWithOwner':
      return repoOf(x);
    case 'title':
      return alias('title', x, (n) => `Title ${n}`);
    case 'id':
      return alias('id', x, (n) => `ID_${n}`);
    case 'login':
      return alias('login', x, (n) => `user-${n}`);
    case 'endCursor':
      return alias('cursor', x, (n) => `cursor-${n}`);
    case 'url': {
      const m = /github\.com\/([^/]+\/[^/]+)(\/.*)?$/.exec(x);
      const rest = (m?.[2] ?? '')
        .replace(/#.*$/, '')
        .replace(/[^/\d]+(?=\/|$)/g, (s) => (/^(pull|issues|commits)$/.test(s) ? s : 'x'));
      return `https://github.com/${m ? repoOf(m[1] ?? '') : 'owner/repo'}${rest}`;
    }
    case 'name':
      // Languages stay (they matter to classification); labels don't.
      return parent === 'primaryLanguage' ? x : alias('label', x, (n) => `label-${n}`);
    default:
      return x;
  }
}

const to = new Date();
const from = new Date(to.getTime() - 365 * 86_400_000);
const call = async (query: string, variables: Record<string, unknown>) => {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      'user-agent': 'receipts-capture',
    },
    body: JSON.stringify({ query, variables: { login, ...variables } }),
  });
  return (await res.json()) as { data?: unknown; errors?: unknown };
};

const out: Record<string, unknown[]> = { prs: [], reviews: [], issues: [], commits: [] };
for (const phase of ['prs', 'reviews', 'issues'] as const) {
  let after: string | null = null;
  do {
    const body = await call(QUERIES[phase], { from: from.toISOString(), to: to.toISOString(), after });
    out[phase]?.push(anonymise(body));
    const conn = Object.values(
      ((body.data as { user?: { contributionsCollection?: Record<string, unknown> } } | undefined)?.user
        ?.contributionsCollection ?? {}) as Record<
        string,
        { pageInfo?: { hasNextPage: boolean; endCursor: string } }
      >,
    ).find((v) => v && typeof v === 'object' && 'pageInfo' in v);
    after = conn?.pageInfo?.hasNextPage ? conn.pageInfo.endCursor : null;
  } while (after);
}
for (let w = 0; w < COMMIT_WINDOWS; w++) {
  const win = commitWindow(from, to, w);
  out.commits?.push(
    anonymise(await call(QUERIES.commits, { from: win.from.toISOString(), to: win.to.toISOString() })),
  );
}
fs.mkdirSync('tests/fixtures', { recursive: true });
fs.writeFileSync(
  'tests/fixtures/github-real.json',
  `${JSON.stringify({ capturedAt: to.toISOString().slice(0, 10), ...out }, null, 1)}\n`,
);
console.log(
  Object.entries(out)
    .map(([k, v]) => `${k}: ${v.length} page(s)`)
    .join(', '),
);
