// Recorded-shape GitHub responses for tests and the local mock GitHub. They
// are generated from a year of events in exactly the GraphQL shape GitHub
// returns, paged the way GitHub pages them.
import type { YearEvent } from '../../shared/domain.ts';

type Phase = 'prs' | 'reviews' | 'issues' | 'commits';
const PAGE = 50;

const repo = (e: YearEvent) => ({
  nameWithOwner: e.repo ?? 'unknown/unknown',
  isPrivate: e.repoPrivate,
  primaryLanguage: e.language ? { name: e.language } : null,
});

const wrapCollection = (inner: Record<string, unknown>, restricted: number) => ({
  rateLimit: { cost: 1, remaining: 4990, resetAt: new Date(Date.now() + 3_600_000).toISOString() },
  user: { contributionsCollection: { restrictedContributionsCount: restricted, ...inner } },
});

function conn(nodes: unknown[], after: string | null) {
  const start = after ? Number(Buffer.from(after, 'base64').toString().replace('cursor:', '')) : 0;
  const slice = nodes.slice(start, start + PAGE);
  const end = start + slice.length;
  return {
    pageInfo: { hasNextPage: end < nodes.length, endCursor: Buffer.from(`cursor:${end}`).toString('base64') },
    nodes: slice,
  };
}

/** One GraphQL `data` object for a phase and cursor. */
export function fixturePage(
  events: YearEvent[],
  phase: Phase,
  after: string | null,
  restricted = 0,
): unknown {
  switch (phase) {
    case 'prs':
      return wrapCollection(
        {
          pullRequestContributions: conn(
            events
              .filter((e) => e.kind === 'pr_authored' || e.kind === 'pr_merged')
              .map((e) => ({
                occurredAt: e.occurredAt,
                pullRequest: {
                  id: e.id.replace(/^pr:/, ''),
                  number: e.meta.number ?? 1,
                  title: e.title,
                  url: e.url ?? `https://github.com/${e.repo}/pull/${e.meta.number ?? 1}`,
                  merged: e.kind === 'pr_merged',
                  mergedAt: e.kind === 'pr_merged' ? e.occurredAt : null,
                  state: e.kind === 'pr_merged' ? 'MERGED' : 'OPEN',
                  additions: e.meta.additions ?? 0,
                  deletions: e.meta.deletions ?? 0,
                  labels: { nodes: (e.meta.labels ?? []).map((name) => ({ name })) },
                  repository: repo(e),
                },
              })),
            after,
          ),
        },
        restricted,
      );
    case 'reviews':
      return wrapCollection(
        {
          pullRequestReviewContributions: conn(
            events
              .filter((e) => e.kind === 'review_given')
              .map((e) => ({
                occurredAt: e.occurredAt,
                pullRequestReview: {
                  id: e.id.replace(/^review:/, ''),
                  url: e.url ?? `https://github.com/${e.repo}/pull/${e.meta.number ?? 1}#review`,
                  state: e.meta.state ?? 'APPROVED',
                },
                pullRequest: {
                  number: e.meta.number ?? 1,
                  title: e.title,
                  author: e.meta.author ? { login: e.meta.author } : null,
                  repository: repo(e),
                },
              })),
            after,
          ),
        },
        restricted,
      );
    case 'issues':
      return wrapCollection(
        {
          issueContributions: conn(
            events
              .filter((e) => e.kind === 'issue_opened' || e.kind === 'issue_closed')
              .map((e) => ({
                occurredAt: e.occurredAt,
                issue: {
                  id: e.id.replace(/^issue:/, ''),
                  number: e.meta.number ?? 1,
                  title: e.title,
                  url: e.url ?? `https://github.com/${e.repo}/issues/${e.meta.number ?? 1}`,
                  state: e.kind === 'issue_closed' ? 'CLOSED' : 'OPEN',
                  closedAt: e.kind === 'issue_closed' ? e.occurredAt : null,
                  labels: { nodes: (e.meta.labels ?? []).map((name) => ({ name })) },
                  repository: repo(e),
                },
              })),
            after,
          ),
        },
        restricted,
      );
    case 'commits': {
      const byRepo = new Map<string, YearEvent[]>();
      for (const e of events.filter((x) => x.kind === 'commit_batch'))
        byRepo.set(e.repo ?? '', [...(byRepo.get(e.repo ?? '') ?? []), e]);
      return wrapCollection(
        {
          commitContributionsByRepository: [...byRepo.values()].map((es) => ({
            repository: repo(es[0] as YearEvent),
            contributions: {
              nodes: es.map((e) => ({ occurredAt: e.occurredAt, commitCount: e.meta.commits ?? 1 })),
            },
          })),
        },
        restricted,
      );
    }
  }
}

/** Which phase a GraphQL query is asking for. */
export function phaseOfQuery(query: string): Phase | null {
  if (query.includes('pullRequestContributions')) return 'prs';
  if (query.includes('pullRequestReviewContributions')) return 'reviews';
  if (query.includes('issueContributions')) return 'issues';
  if (query.includes('commitContributionsByRepository')) return 'commits';
  return null;
}
