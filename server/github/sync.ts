// Imports a year of contributions. The work runs in phases (pull requests,
// reviews, issues, commits), page by page. After every page, the events are
// upserted on (user_id, source_id) and the cursor is saved in sync_runs, so a
// run that dies mid-way resumes exactly where it stopped, and re-running
// never duplicates anything.
import { z } from 'zod';
import { classifyAll, WRITES_CODE } from '../../shared/classify.ts';
import type { YearEvent } from '../../shared/domain.ts';
import type { Db } from '../db/client.ts';
import type { SyncCounts, SyncCursor } from '../db/schema.ts';
import * as store from '../db/store.ts';
import { graphql, type RateInfo } from './client.ts';

// ---------------------------------------------------------------- GraphQL

const Repo = z.object({
  nameWithOwner: z.string(),
  isPrivate: z.boolean(),
  primaryLanguage: z.object({ name: z.string() }).nullable(),
});
const PageInfo = z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() });
const Labels = z
  .object({ nodes: z.array(z.object({ name: z.string() }).nullable()) })
  .nullable()
  .optional();

const REPO = 'repository { nameWithOwner isPrivate primaryLanguage { name } }';
const RATE = 'rateLimit { cost remaining resetAt }';
const wrap = (
  inner: string,
  paged = true,
) => `query($login: String!, $from: DateTime!, $to: DateTime!${paged ? ', $after: String' : ''}) {
  ${RATE}
  user(login: $login) { contributionsCollection(from: $from, to: $to) { restrictedContributionsCount ${inner} } }
}`;

export const QUERIES = {
  prs: wrap(`pullRequestContributions(first: 50, after: $after) { pageInfo { hasNextPage endCursor }
    nodes { occurredAt pullRequest { id number title url merged mergedAt state additions deletions
      labels(first: 5) { nodes { name } } ${REPO} } } }`),
  reviews: wrap(`pullRequestReviewContributions(first: 50, after: $after) { pageInfo { hasNextPage endCursor }
    nodes { occurredAt pullRequestReview { id url state } pullRequest { number title author { login } ${REPO} } } }`),
  issues: wrap(`issueContributions(first: 50, after: $after) { pageInfo { hasNextPage endCursor }
    nodes { occurredAt issue { id number title url state closedAt labels(first: 5) { nodes { name } } ${REPO} } } }`),
  // Commits are not paged by cursor: the year is read in quarter windows, each
  // short enough (at most 92 days) to fit one repository's 100-day page.
  commits: wrap(
    `commitContributionsByRepository(maxRepositories: 100) { ${REPO}
    contributions(first: 100) { nodes { occurredAt commitCount } } }`,
    false,
  ),
} as const;

// Real GitHub data has holes: deleted repositories, ghost users, and nodes the
// app's token may not see (GitHub nulls them and reports a partial error).
// So containers are validated loosely, every node on its own, and a node that
// doesn't fit is skipped and counted instead of failing the whole sync.
const collection = <T extends z.ZodTypeAny>(inner: T) =>
  z.object({
    user: z
      .object({
        contributionsCollection: z
          .object({ restrictedContributionsCount: z.number().nullish() })
          .and(inner)
          .nullable(),
      })
      .nullable(),
  });

const Conn = z.object({ pageInfo: PageInfo, nodes: z.array(z.unknown()).nullable() });

const Author = z.object({ login: z.string() }).nullish();

export const NODES = {
  prs: z.object({
    occurredAt: z.string(),
    pullRequest: z.object({
      id: z.string(),
      number: z.number(),
      title: z.string(),
      url: z.string(),
      merged: z.boolean().nullish(),
      mergedAt: z.string().nullish(),
      state: z.string().nullish(),
      additions: z.number().nullish(),
      deletions: z.number().nullish(),
      labels: Labels,
      repository: Repo,
    }),
  }),
  reviews: z.object({
    occurredAt: z.string(),
    pullRequestReview: z.object({ id: z.string(), url: z.string(), state: z.string().nullish() }),
    pullRequest: z.object({
      number: z.number(),
      title: z.string(),
      author: Author,
      repository: Repo,
    }),
  }),
  issues: z.object({
    occurredAt: z.string(),
    issue: z.object({
      id: z.string(),
      number: z.number(),
      title: z.string(),
      url: z.string(),
      state: z.string().nullish(),
      closedAt: z.string().nullish(),
      labels: Labels,
      repository: Repo,
    }),
  }),
  commitRepo: z.object({
    repository: Repo,
    contributions: z.object({
      nodes: z.array(z.object({ occurredAt: z.string(), commitCount: z.number() }).nullable()).nullable(),
    }),
  }),
};

export const SCHEMAS = {
  prs: collection(z.object({ pullRequestContributions: Conn })),
  reviews: collection(z.object({ pullRequestReviewContributions: Conn })),
  issues: collection(z.object({ issueContributions: Conn })),
  commits: collection(z.object({ commitContributionsByRepository: z.array(z.unknown()).nullable() })),
};

/** Parses each node on its own; returns the good ones and how many were skipped. */
function nodesOf<T extends z.ZodTypeAny>(
  schema: T,
  nodes: unknown[] | null,
): { ok: z.infer<T>[]; skipped: number } {
  const ok: z.infer<T>[] = [];
  let skipped = 0;
  for (const n of nodes ?? []) {
    const r = schema.safeParse(n);
    if (r.success) ok.push(r.data);
    else skipped++;
  }
  return { ok, skipped };
}

type Phase = Exclude<SyncCursor['phase'], 'done'>;
const PHASES: Phase[] = ['prs', 'reviews', 'issues', 'commits'];

export interface Page {
  events: YearEvent[];
  next: string | null;
  restricted: number;
  /** Nodes that were null or unusable (deleted, inaccessible), skipped. */
  skipped: number;
}

/** Where contributions come from: GitHub in production, recorded pages in tests. */
export interface ContributionSource {
  page(phase: Phase, after: string | null): Promise<Page>;
}

const repoFields = (r: z.infer<typeof Repo>) => ({
  repo: r.nameWithOwner,
  repoPrivate: r.isPrivate,
  language: r.primaryLanguage?.name ?? null,
});
const labelNames = (l: z.infer<typeof Labels>) => (l?.nodes ?? []).flatMap((n) => (n ? [n.name] : []));

/** The Monday (UTC) of the week containing `iso`, as YYYY-MM-DD. */
export function weekStart(iso: string): string {
  const d = new Date(iso);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** Maps one GraphQL page to events. Pure, so it is tested with recorded pages. */
export function mapPage(phase: Phase, data: unknown): Page {
  const empty = { events: [], next: null, restricted: 0, skipped: 0 };
  switch (phase) {
    case 'prs': {
      const c = SCHEMAS.prs.parse(data).user?.contributionsCollection;
      if (!c) return empty;
      const conn = c.pullRequestContributions;
      const { ok, skipped } = nodesOf(NODES.prs, conn.nodes);
      return {
        restricted: c.restrictedContributionsCount ?? 0,
        next: conn.pageInfo.hasNextPage ? conn.pageInfo.endCursor : null,
        skipped,
        events: ok.map((n) => {
          const pr = n.pullRequest;
          const merged = pr.merged ?? !!pr.mergedAt;
          return {
            id: `pr:${pr.id}`,
            kind: merged ? 'pr_merged' : 'pr_authored',
            ...repoFields(pr.repository),
            title: pr.title,
            url: pr.url,
            occurredAt: n.occurredAt,
            meta: {
              number: pr.number,
              additions: pr.additions ?? undefined,
              deletions: pr.deletions ?? undefined,
              labels: labelNames(pr.labels),
              state: pr.state ?? undefined,
            },
          } satisfies YearEvent;
        }),
      };
    }
    case 'reviews': {
      const c = SCHEMAS.reviews.parse(data).user?.contributionsCollection;
      if (!c) return empty;
      const conn = c.pullRequestReviewContributions;
      const { ok, skipped } = nodesOf(NODES.reviews, conn.nodes);
      return {
        restricted: c.restrictedContributionsCount ?? 0,
        next: conn.pageInfo.hasNextPage ? conn.pageInfo.endCursor : null,
        skipped,
        events: ok.map((n): YearEvent => ({
          id: `review:${n.pullRequestReview.id}`,
          kind: 'review_given',
          ...repoFields(n.pullRequest.repository),
          title: n.pullRequest.title,
          url: n.pullRequestReview.url,
          occurredAt: n.occurredAt,
          meta: {
            number: n.pullRequest.number,
            // A deleted account shows as null (GitHub's "ghost").
            author: n.pullRequest.author?.login ?? undefined,
            state: n.pullRequestReview.state ?? undefined,
          },
        })),
      };
    }
    case 'issues': {
      const c = SCHEMAS.issues.parse(data).user?.contributionsCollection;
      if (!c) return empty;
      const conn = c.issueContributions;
      const { ok, skipped } = nodesOf(NODES.issues, conn.nodes);
      return {
        restricted: c.restrictedContributionsCount ?? 0,
        next: conn.pageInfo.hasNextPage ? conn.pageInfo.endCursor : null,
        skipped,
        events: ok.map((n): YearEvent => {
          const i = n.issue;
          const closed = i.state === 'CLOSED' || !!i.closedAt;
          return {
            id: `issue:${i.id}`,
            kind: closed ? 'issue_closed' : 'issue_opened',
            ...repoFields(i.repository),
            title: i.title,
            url: i.url,
            occurredAt: n.occurredAt,
            meta: { number: i.number, labels: labelNames(i.labels), state: i.state ?? undefined },
          };
        }),
      };
    }
    case 'commits': {
      const c = SCHEMAS.commits.parse(data).user?.contributionsCollection;
      if (!c) return empty;
      const { ok, skipped } = nodesOf(NODES.commitRepo, c.commitContributionsByRepository);
      // Commits arrive per repo per day; they are grouped per repo per week.
      const batches = new Map<string, YearEvent>();
      for (const r of ok) {
        for (const n of r.contributions.nodes ?? []) {
          if (!n) continue;
          const week = weekStart(n.occurredAt);
          const key = `commits:${r.repository.nameWithOwner}:${week}`;
          const prev = batches.get(key);
          const commits = (prev?.meta.commits ?? 0) + n.commitCount;
          const short = r.repository.nameWithOwner.split('/')[1] ?? r.repository.nameWithOwner;
          batches.set(key, {
            id: key,
            kind: 'commit_batch',
            ...repoFields(r.repository),
            title: `${commits} commit${commits === 1 ? '' : 's'} to ${short}`,
            url: `https://github.com/${r.repository.nameWithOwner}/commits`,
            occurredAt: prev && prev.occurredAt > n.occurredAt ? prev.occurredAt : n.occurredAt,
            meta: { commits },
          });
        }
      }
      return {
        events: [...batches.values()],
        next: null,
        restricted: c.restrictedContributionsCount ?? 0,
        skipped,
      };
    }
  }
}

/** The year is read in this many windows for commits (see QUERIES.commits). */
export const COMMIT_WINDOWS = 4;

/**
 * The [from, to) of commit window `w` (0-based) within the year. Inner
 * boundaries fall on a Monday (UTC), so no week is split across two windows:
 * commit batches are per repo per week, and each must be counted whole.
 * Each window is at most 97 days, inside one repository's 100-day page.
 */
export function commitWindow(from: Date, to: Date, w: number): { from: Date; to: Date } {
  const span = (to.getTime() - from.getTime()) / COMMIT_WINDOWS;
  const edge = (i: number) => {
    if (i <= 0) return from;
    if (i >= COMMIT_WINDOWS) return to;
    const monday = new Date(`${weekStart(new Date(from.getTime() + i * span).toISOString())}T00:00:00Z`);
    return monday.getTime() <= from.getTime() ? from : monday;
  };
  return { from: edge(w), to: edge(w + 1) };
}

export function githubSource(
  token: string,
  login: string,
  from: Date,
  to: Date,
  onRate?: (r: RateInfo) => void,
): ContributionSource {
  return {
    async page(phase, after) {
      if (phase === 'commits') {
        // For commits, the cursor is the window index.
        const w = Number(after ?? 0);
        const win = commitWindow(from, to, w);
        const next = w + 1 < COMMIT_WINDOWS ? String(w + 1) : null;
        // A short (incremental) range can leave a window empty: nothing to ask.
        if (win.from.getTime() >= win.to.getTime()) return { events: [], next, restricted: 0, skipped: 0 };
        const data = await graphql(
          token,
          QUERIES.commits,
          { login, from: win.from.toISOString(), to: win.to.toISOString() },
          z.unknown(),
          onRate,
        );
        const page = mapPage('commits', data);
        return { ...page, next };
      }
      const data = await graphql(
        token,
        QUERIES[phase],
        { login, from: from.toISOString(), to: to.toISOString(), after },
        z.unknown(),
        onRate,
      );
      return mapPage(phase, data);
    },
  };
}

// ---------------------------------------------------------------- the run

export interface Progress {
  phase: SyncCursor['phase'] | 'sorting';
  counts: SyncCounts;
  restricted: number;
  message: string;
}

const COUNT_KEY: Record<Phase, keyof SyncCounts> = {
  prs: 'prs',
  reviews: 'reviews',
  issues: 'issues',
  commits: 'commits',
};

function message(p: SyncCursor['phase'] | 'sorting', c: SyncCounts): string {
  const parts = [`${c.prs} pull request${c.prs === 1 ? '' : 's'}`];
  if (p !== 'prs') parts.push(`${c.reviews} review${c.reviews === 1 ? '' : 's'}`);
  if (p === 'issues' || p === 'commits' || p === 'sorting' || p === 'done')
    parts.push(`${c.issues} issue${c.issues === 1 ? '' : 's'}`);
  if (p === 'commits' || p === 'sorting' || p === 'done')
    parts.push(`${c.commits} commit${c.commits === 1 ? '' : 's'}`);
  if (p === 'sorting') return `Sorting ${parts.join(', ')} into piles…`;
  if (p === 'done') return `All done: ${parts.join(', ')}.`;
  return `Found ${parts.join(', ')}…`;
}

export interface RunOptions {
  db: Db;
  userId: number;
  source: ContributionSource;
  runId: number;
  cursor: SyncCursor;
  counts: SyncCounts;
  knownLanguages?: string[];
  onProgress?: (p: Progress) => void;
  /** Lets tests simulate a crash after N pages. */
  maxPages?: number;
}

/** Runs (or resumes) a sync from its cursor until done. */
export async function runSync(o: RunOptions): Promise<{ counts: SyncCounts; restricted: number }> {
  let { cursor } = o;
  const counts = { ...o.counts };
  let restricted = 0;
  let pages = 0;
  while (cursor.phase !== 'done') {
    if (o.maxPages !== undefined && pages >= o.maxPages) throw new Error('stopped (test)');
    const phase = cursor.phase;
    const page = await o.source.page(phase, cursor.after);
    pages++;
    restricted = Math.max(restricted, page.restricted);
    counts.skipped = (counts.skipped ?? 0) + page.skipped;
    await store.upsertEvents(o.db, o.userId, page.events);
    if (phase === 'commits') counts.commits += page.events.reduce((n, e) => n + (e.meta.commits ?? 0), 0);
    else counts[COUNT_KEY[phase]] += page.events.length;
    const nextPhase = PHASES[PHASES.indexOf(phase) + 1] ?? 'done';
    cursor = page.next
      ? { ...cursor, phase, after: page.next }
      : { ...cursor, phase: nextPhase, after: null };
    await store.updateRun(o.db, o.runId, cursor, counts);
    o.onProgress?.({ phase: cursor.phase, counts, restricted, message: message(phase, counts) });
  }
  o.onProgress?.({ phase: 'sorting', counts, restricted, message: message('sorting', counts) });
  const all = await reclassify(o.db, o.userId, o.knownLanguages);
  counts.repos = new Set(all.map((e) => e.repo).filter(Boolean)).size;
  await store.updateRun(o.db, o.runId, cursor, counts);
  await store.finishRun(o.db, o.runId, 'done');
  o.onProgress?.({ phase: 'done', counts, restricted, message: message('done', counts) });
  return { counts, restricted };
}

/**
 * Languages the user already knew: without a longer history, the ones they
 * wrote code in during the first 45 days of the imported window.
 */
export function inferKnownLanguages(events: YearEvent[]): string[] {
  const code = events.filter((e) => e.language && WRITES_CODE.has(e.kind));
  if (!code.length) return [];
  const start = Math.min(...code.map((e) => Date.parse(e.occurredAt)));
  return [
    ...new Set(
      code.filter((e) => Date.parse(e.occurredAt) - start < 45 * 86_400_000).map((e) => e.language as string),
    ),
  ];
}

/** Sorts every event into a bucket with the rules. AI decisions are kept. */
export async function reclassify(db: Db, userId: number, knownLanguages?: string[]) {
  const all = await store.listEvents(db, userId);
  const classified = classifyAll(all, knownLanguages ?? inferKnownLanguages(all));
  await store.saveClassifications(
    db,
    classified.map((e, i) => ({
      eventId: all[i]!.dbId,
      c: { bucket: e.bucket, confidence: e.confidence, method: e.method, reason: e.reason },
    })),
  );
  return classified;
}
