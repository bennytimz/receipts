// Sam Okafor, platform engineer at Lumen (fictional), and twelve months of
// work: hand-written titles, a seeded shuffle, and a story underneath.
// Q1 rewrites the deploy pipeline; March has a payments outage; in May Sam
// picks up Rust for the edge cache; the summer is onboarding and docs;
// autumn ships preview environments. Deterministic: same input, same year.
import type { YearEvent } from './domain.ts';

export const SAMPLE_USER = {
  login: 'samokafor',
  name: 'Sam Okafor',
  role: 'Platform engineer',
  timeZone: 'Europe/London',
  knownLanguages: ['Go', 'TypeScript', 'Python', 'HCL', 'Shell'],
  year: 2026,
  /** "Today" in the sample, so Today's Receipt always has a yesterday. */
  today: '2026-12-09',
};

const REPOS: Record<string, { lang: string; private: boolean }> = {
  'lumenhq/deploy-pipeline': { lang: 'TypeScript', private: true },
  'lumenhq/platform-api': { lang: 'Go', private: true },
  'lumenhq/payments-service': { lang: 'Go', private: true },
  'lumenhq/web-dashboard': { lang: 'TypeScript', private: true },
  'lumenhq/infra': { lang: 'HCL', private: true },
  'lumenhq/handbook': { lang: 'Markdown', private: false },
  'lumenhq/edge-cache': { lang: 'Rust', private: false },
  'lumenhq/data-jobs': { lang: 'Python', private: true },
  'lumenhq/cli': { lang: 'Go', private: false },
};

const PEOPLE = [
  'lena-k',
  'dev-raman',
  'mo-adeyemi',
  'priya-s',
  'tomasz-w',
  'jules-park',
  'ana-ruiz',
  'kofi-mensah',
  'hana-ito',
];

// [month (1-12), day, repo, title, labels, additions, deletions]
type PrRow = [number, number, string, string, string[], number, number];
const PRS: PrRow[] = [
  [1, 8, 'lumenhq/deploy-pipeline', 'Add a dry-run mode to the deploy CLI', [], 412, 38],
  [1, 14, 'lumenhq/deploy-pipeline', 'Cache Docker layers between pipeline stages', ['performance'], 230, 96],
  [1, 21, 'lumenhq/infra', 'Move build runners to spot instances', [], 145, 61],
  [1, 27, 'lumenhq/deploy-pipeline', 'Fix flaky integration test for rollback hooks', ['bug'], 28, 44],
  [2, 3, 'lumenhq/deploy-pipeline', 'Implement parallel deploys per region', [], 688, 210],
  [2, 9, 'lumenhq/platform-api', 'Add health endpoint with dependency checks', [], 199, 12],
  [2, 12, 'lumenhq/deploy-pipeline', 'Launch the new pipeline for the web team', ['release'], 96, 340],
  [2, 18, 'lumenhq/handbook', 'Write the deploy pipeline guide', ['documentation'], 520, 0],
  [2, 24, 'lumenhq/platform-api', 'Fix connection pool leak under load', ['bug'], 33, 19],
  [
    3,
    2,
    'lumenhq/payments-service',
    'Hotfix: retry idempotent charges on gateway timeout',
    ['incident'],
    87,
    14,
  ],
  [
    3,
    3,
    'lumenhq/payments-service',
    'Fix double-write when the ledger replica lags',
    ['incident', 'bug'],
    141,
    52,
  ],
  [3, 4, 'lumenhq/infra', 'Raise Postgres failover alarm sensitivity', ['incident'], 18, 6],
  [3, 5, 'lumenhq/payments-service', 'Add circuit breaker around the card gateway', [], 264, 30],
  [3, 6, 'lumenhq/handbook', 'Postmortem: March 2 payments outage', ['documentation'], 310, 0],
  [3, 17, 'lumenhq/platform-api', 'Stabilise the rate limiter under burst traffic', ['bug'], 77, 41],
  [3, 26, 'lumenhq/deploy-pipeline', 'Add automatic rollback on failed health checks', [], 356, 44],
  [4, 7, 'lumenhq/web-dashboard', 'Build the deploy history page', [], 734, 58],
  [4, 15, 'lumenhq/cli', 'Add `lumen logs --follow`', [], 211, 17],
  [4, 22, 'lumenhq/platform-api', 'Upgrade to Go 1.24', [], 64, 71],
  [4, 29, 'lumenhq/infra', 'Fix DNS timeout in staging', ['bug'], 9, 4],
  [5, 6, 'lumenhq/edge-cache', 'Spike: prototype the edge cache in Rust', ['spike'], 902, 0],
  [5, 14, 'lumenhq/edge-cache', 'Add LRU eviction with size limits', [], 388, 47],
  [5, 21, 'lumenhq/edge-cache', 'Fix cache stampede on cold keys', ['bug'], 122, 30],
  [5, 28, 'lumenhq/edge-cache', 'Ship edge cache to 5% of traffic', ['release'], 56, 8],
  [6, 4, 'lumenhq/handbook', 'Write the on-call onboarding guide', ['documentation'], 640, 12],
  [6, 11, 'lumenhq/handbook', 'Add a runbook for edge cache incidents', ['documentation'], 280, 0],
  [6, 18, 'lumenhq/platform-api', 'Fix timezone bug in usage reports', ['bug'], 21, 13],
  [6, 25, 'lumenhq/cli', 'Add `lumen doctor` to check local setup', [], 330, 22],
  [7, 2, 'lumenhq/data-jobs', 'Fix nightly export retries', ['bug'], 46, 20],
  [7, 9, 'lumenhq/handbook', 'Pairing guide for new platform engineers', ['documentation'], 260, 4],
  [7, 16, 'lumenhq/deploy-pipeline', 'Add deploy freeze windows', [], 290, 35],
  [7, 23, 'lumenhq/edge-cache', 'Roll edge cache out to all traffic', ['release'], 34, 12],
  [7, 30, 'lumenhq/infra', 'Fix flaky Terraform plan in CI', ['bug'], 15, 11],
  [8, 6, 'lumenhq/web-dashboard', 'Fix chart crash on empty deploy history', ['bug'], 12, 3],
  [8, 13, 'lumenhq/platform-api', 'Add audit log for environment changes', [], 476, 20],
  [8, 20, 'lumenhq/deploy-pipeline', 'Refactor stage runner for testability', [], 410, 380],
  [8, 27, 'lumenhq/handbook', 'Update the incident review template', ['documentation'], 88, 40],
  [9, 3, 'lumenhq/deploy-pipeline', 'Implement preview environments per pull request', [], 1120, 140],
  [9, 10, 'lumenhq/infra', 'Add ephemeral namespaces for previews', [], 260, 18],
  [9, 17, 'lumenhq/web-dashboard', 'Build the preview environments panel', [], 590, 44],
  [9, 24, 'lumenhq/deploy-pipeline', 'Fix preview teardown leaking load balancers', ['bug'], 66, 25],
  [10, 1, 'lumenhq/deploy-pipeline', 'Launch preview environments for every team', ['release'], 40, 6],
  [10, 8, 'lumenhq/cli', 'Add `lumen preview open`', [], 120, 9],
  [10, 15, 'lumenhq/platform-api', 'Fix race in environment lock release', ['bug'], 58, 31],
  [10, 22, 'lumenhq/data-jobs', 'Add deploy frequency metrics job', [], 233, 5],
  [10, 29, 'lumenhq/handbook', 'Document preview environments for product teams', ['documentation'], 330, 0],
  [11, 5, 'lumenhq/edge-cache', 'Add per-tenant cache metrics', [], 210, 18],
  [11, 12, 'lumenhq/payments-service', 'Fix timeout in refund reconciliation', ['bug'], 39, 12],
  [11, 19, 'lumenhq/deploy-pipeline', 'Cut median deploy time with warm runners', ['performance'], 188, 92],
  [11, 26, 'lumenhq/platform-api', 'Remove the legacy v1 deploy endpoint', [], 12, 640],
  [12, 3, 'lumenhq/web-dashboard', 'Add deploy frequency chart to team pages', [], 260, 14],
  [12, 7, 'lumenhq/infra', 'Fix alert routing for weekend on-call', ['bug'], 14, 9],
];

// [month, day, repo, title, labels, closed?]
type IssueRow = [number, number, string, string, string[], boolean];
const ISSUES: IssueRow[] = [
  [1, 12, 'lumenhq/deploy-pipeline', 'Deploys take 14 minutes on average', ['performance'], true],
  [2, 20, 'lumenhq/platform-api', 'Connection pool exhausted during load test', ['bug'], true],
  [3, 2, 'lumenhq/payments-service', 'Card charges failing with gateway timeouts', ['incident'], true],
  [3, 9, 'lumenhq/handbook', 'We need a postmortem template', ['documentation'], true],
  [4, 3, 'lumenhq/infra', 'Staging DNS lookups time out', ['bug'], true],
  [4, 20, 'lumenhq/edge-cache', 'Proposal: an edge cache for static API responses', [], true],
  [5, 19, 'lumenhq/edge-cache', 'Cache stampede when popular keys expire', ['bug'], true],
  [6, 9, 'lumenhq/handbook', 'On-call onboarding is tribal knowledge', ['documentation'], true],
  [7, 1, 'lumenhq/data-jobs', 'Nightly export silently fails on retries', ['bug'], true],
  [8, 4, 'lumenhq/web-dashboard', 'Deploy history crashes for new projects', ['bug'], true],
  [8, 25, 'lumenhq/deploy-pipeline', 'Preview environments for every pull request', [], true],
  [9, 22, 'lumenhq/deploy-pipeline', 'Preview teardown leaves load balancers behind', ['bug'], true],
  [10, 13, 'lumenhq/platform-api', 'Environment lock sometimes never releases', ['bug'], true],
  [11, 10, 'lumenhq/payments-service', 'Refund reconciliation times out on large batches', ['bug'], true],
  [11, 24, 'lumenhq/cli', 'Explore shell completions for the CLI', [], false],
  [12, 2, 'lumenhq/infra', 'Weekend alerts go to the wrong rotation', ['bug'], true],
];

const REVIEW_TITLES: Record<string, [string, string][]> = {
  'lena-k': [
    ['lumenhq/web-dashboard', 'Redesign the project switcher'],
    ['lumenhq/web-dashboard', 'Add keyboard shortcuts to the deploy view'],
    ['lumenhq/web-dashboard', 'Move charts to the new design tokens'],
    ['lumenhq/web-dashboard', 'Lazy-load the logs panel'],
    ['lumenhq/platform-api', 'Paginate the deployments endpoint'],
    ['lumenhq/web-dashboard', 'Empty states for new projects'],
    ['lumenhq/web-dashboard', 'Fix focus trap in the command menu'],
  ],
  'kofi-mensah': [
    ['lumenhq/cli', 'My first PR: fix typo in `lumen help`'],
    ['lumenhq/deploy-pipeline', 'Add retry to artifact upload'],
    ['lumenhq/infra', 'Add staging alert for queue depth'],
    ['lumenhq/handbook', 'Notes from my first on-call week'],
    ['lumenhq/deploy-pipeline', 'Log stage durations'],
    ['lumenhq/cli', 'Add `--json` output to `lumen status`'],
  ],
  'priya-s': [
    ['lumenhq/payments-service', 'Idempotency keys for refunds'],
    ['lumenhq/payments-service', 'Split the ledger writer from the API'],
    ['lumenhq/payments-service', 'Add reconciliation dashboard queries'],
    ['lumenhq/data-jobs', 'Backfill missing settlement rows'],
  ],
  'dev-raman': [
    ['lumenhq/platform-api', 'Introduce request tracing'],
    ['lumenhq/platform-api', 'Structured logging for the API'],
    ['lumenhq/infra', 'Terraform module for Redis'],
  ],
  'mo-adeyemi': [
    ['lumenhq/edge-cache', 'Add TLS session resumption'],
    ['lumenhq/edge-cache', 'Benchmark harness'],
    ['lumenhq/infra', 'Edge nodes in São Paulo'],
  ],
  'tomasz-w': [
    ['lumenhq/data-jobs', 'Port the usage export to Arrow'],
    ['lumenhq/data-jobs', 'Schedule jobs with the new runner'],
  ],
  'jules-park': [
    ['lumenhq/web-dashboard', 'Team settings page'],
    ['lumenhq/web-dashboard', 'Invite flow polish'],
  ],
  'ana-ruiz': [
    ['lumenhq/handbook', 'Security review checklist'],
    ['lumenhq/platform-api', 'Rotate signing keys without downtime'],
  ],
  'hana-ito': [['lumenhq/cli', 'Windows support for `lumen login`']],
};
// How many reviews each person gets over the year (61 in total).
const REVIEW_COUNTS: Record<string, number> = {
  'lena-k': 14,
  'kofi-mensah': 11,
  'priya-s': 9,
  'dev-raman': 7,
  'mo-adeyemi': 6,
  'tomasz-w': 5,
  'jules-park': 4,
  'ana-ruiz': 3,
  'hana-ito': 1,
};

const NOTES: [number, number, string][] = [
  [3, 3, 'Stayed on the bridge call until the payments outage was over'],
  [6, 16, 'Paired with Kofi on his first on-call shift'],
  [9, 30, 'Unblocked the payments team on the Postgres failover drill'],
  [11, 27, 'Ran the platform office hours for the product teams'],
  [12, 8, 'Walked the data team through preview environments'],
];

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const iso = (m: number, d: number, hour = 10, min = 0) =>
  new Date(Date.UTC(2026, m - 1, d, hour, min)).toISOString();

function weekday(m: number, d: number): [number, number] {
  const date = new Date(Date.UTC(2026, m - 1, d));
  while (date.getUTCDay() === 0 || date.getUTCDay() === 6) date.setUTCDate(date.getUTCDate() + 1);
  return [date.getUTCMonth() + 1, date.getUTCDate()];
}

export function sampleEvents(): YearEvent[] {
  const rand = mulberry32(2026);
  const events: YearEvent[] = [];
  const repoOf = (r: string) => REPOS[r] ?? { lang: null, private: false };

  PRS.forEach(([m, d, repo, title, labels, add, del], i) => {
    const merged = !(i % 17 === 5);
    events.push({
      id: `pr:sam-${i + 1}`,
      kind: merged ? 'pr_merged' : 'pr_authored',
      repo,
      repoPrivate: repoOf(repo).private,
      language: repoOf(repo).lang,
      title,
      url: null,
      occurredAt: iso(m, d, 9 + Math.floor(rand() * 8), Math.floor(rand() * 60)),
      meta: {
        number: 100 + i * 7,
        additions: add,
        deletions: del,
        labels,
        state: merged ? 'MERGED' : 'OPEN',
      },
    });
  });

  ISSUES.forEach(([m, d, repo, title, labels, closed], i) => {
    events.push({
      id: `issue:sam-${i + 1}`,
      kind: closed ? 'issue_closed' : 'issue_opened',
      repo,
      repoPrivate: repoOf(repo).private,
      language: repoOf(repo).lang,
      title,
      url: null,
      occurredAt: iso(m, d, 11, Math.floor(rand() * 60)),
      meta: { number: 40 + i * 3, labels, state: closed ? 'CLOSED' : 'OPEN' },
    });
  });

  let r = 0;
  for (const [who, n] of Object.entries(REVIEW_COUNTS)) {
    const titles = REVIEW_TITLES[who] ?? [];
    for (let k = 0; k < n; k++) {
      const [repo, title] = titles[k % titles.length] ?? ['lumenhq/platform-api', 'Small fix'];
      const suffix = k >= titles.length ? ` (follow-up ${Math.floor(k / titles.length)})` : '';
      // Kofi joined in June; his reviews cluster in the summer.
      const month = who === 'kofi-mensah' ? 6 + Math.floor((k / n) * 5) : 1 + Math.floor(rand() * 11.3);
      const [mm, dd] = weekday(Math.min(12, month), 1 + Math.floor(rand() * (month === 12 ? 7 : 27)));
      r++;
      events.push({
        id: `review:sam-${r}`,
        kind: 'review_given',
        repo,
        repoPrivate: repoOf(repo).private,
        language: repoOf(repo).lang,
        title: `${title}${suffix}`,
        url: null,
        occurredAt: iso(mm, dd, 14 + Math.floor(rand() * 4), Math.floor(rand() * 60)),
        meta: { author: who, state: rand() < 0.8 ? 'APPROVED' : 'COMMENTED', number: 300 + r },
      });
    }
  }

  // Commit batches: one per repo per active week, following the story.
  const focus: [number, string[]][] = [
    [1, ['lumenhq/deploy-pipeline', 'lumenhq/infra']],
    [2, ['lumenhq/deploy-pipeline', 'lumenhq/platform-api']],
    [3, ['lumenhq/payments-service', 'lumenhq/platform-api', 'lumenhq/deploy-pipeline']],
    [4, ['lumenhq/web-dashboard', 'lumenhq/cli']],
    [5, ['lumenhq/edge-cache']],
    [6, ['lumenhq/handbook', 'lumenhq/cli', 'lumenhq/edge-cache']],
    [7, ['lumenhq/deploy-pipeline', 'lumenhq/edge-cache', 'lumenhq/data-jobs']],
    [8, ['lumenhq/platform-api', 'lumenhq/deploy-pipeline']],
    [9, ['lumenhq/deploy-pipeline', 'lumenhq/infra', 'lumenhq/web-dashboard']],
    [10, ['lumenhq/deploy-pipeline', 'lumenhq/data-jobs', 'lumenhq/cli']],
    [11, ['lumenhq/edge-cache', 'lumenhq/deploy-pipeline', 'lumenhq/platform-api']],
    [12, ['lumenhq/web-dashboard', 'lumenhq/infra']],
  ];
  let c = 0;
  for (const [m, repos] of focus) {
    const weeks = m === 12 ? [1, 4, 7] : [2, 6, 9, 13, 16, 20, 23, 27];
    for (const day of weeks) {
      for (const repo of repos) {
        if (rand() < 0.45) continue;
        const busy = m === 3 && day <= 9 ? 3 : 1;
        const commits = Math.max(1, Math.round((1 + rand() * 5) * busy));
        const [mm, dd] = weekday(m, day + Math.floor(rand() * 3));
        c++;
        events.push({
          id: `commits:sam-${c}`,
          kind: 'commit_batch',
          repo,
          repoPrivate: repoOf(repo).private,
          language: repoOf(repo).lang,
          title: `${commits} commit${commits === 1 ? '' : 's'} to ${repo.split('/')[1]}`,
          url: null,
          occurredAt: iso(mm, dd, 18, Math.floor(rand() * 60)),
          meta: { commits },
        });
      }
    }
  }

  NOTES.forEach(([m, d, text], i) => {
    events.push({
      id: `note:sam-${i + 1}`,
      kind: 'note',
      repo: null,
      repoPrivate: false,
      language: null,
      title: text,
      url: null,
      occurredAt: iso(m, d, 17, 30),
      meta: { note: text },
    });
  });

  // Yesterday, for Today's Receipt.
  const y = SAMPLE_USER.today;
  void y;
  events.push(
    {
      id: 'pr:sam-yesterday-1',
      kind: 'pr_merged',
      repo: 'lumenhq/web-dashboard',
      repoPrivate: true,
      language: 'TypeScript',
      title: 'Show who approved each deploy',
      url: null,
      occurredAt: iso(12, 8, 11, 12),
      meta: { number: 642, additions: 96, deletions: 11, labels: [], state: 'MERGED' },
    },
    {
      id: 'review:sam-yesterday-1',
      kind: 'review_given',
      repo: 'lumenhq/cli',
      repoPrivate: false,
      language: 'Go',
      title: 'Add `lumen env diff`',
      url: null,
      occurredAt: iso(12, 8, 15, 40),
      meta: { author: 'kofi-mensah', state: 'APPROVED', number: 655 },
    },
    {
      id: 'issue:sam-yesterday-1',
      kind: 'issue_opened',
      repo: 'lumenhq/infra',
      repoPrivate: true,
      language: 'HCL',
      title: 'Spot runners get evicted during the Friday release',
      url: null,
      occurredAt: iso(12, 8, 16, 5),
      meta: { number: 211, labels: ['bug'], state: 'OPEN' },
    },
  );

  return events.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
}

export const SAMPLE_PEOPLE = PEOPLE;
