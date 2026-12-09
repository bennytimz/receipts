// Regression tests for the GitHub import, from real (anonymised) responses
// and from the null-shaped data GitHub documents: deleted repositories,
// ghost users, nodes a token can't see, restricted private contributions.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { GitHubError, graphql } from '../server/github/client.ts';
import { COMMIT_WINDOWS, QUERIES, commitWindow, mapPage, weekStart } from '../server/github/sync.ts';
import real from './fixtures/github-real.json' with { type: 'json' };

type Phase = 'prs' | 'reviews' | 'issues' | 'commits';
const data = (page: unknown) => (page as { data: unknown }).data;

describe('real responses (anonymised, captured from a live account)', () => {
  it('maps every pull request, with nothing skipped', () => {
    const pages = real.prs.map((p) => mapPage('prs', data(p)));
    const nodes = real.prs.flatMap(
      (p) =>
        (data(p) as { user: { contributionsCollection: { pullRequestContributions: { nodes: unknown[] } } } })
          .user.contributionsCollection.pullRequestContributions.nodes,
    );
    expect(pages.flatMap((p) => p.events)).toHaveLength(nodes.length);
    expect(pages.reduce((n, p) => n + p.skipped, 0)).toBe(0);
    expect(nodes.length).toBeGreaterThan(0);
  });

  it('maps empty review and issue collections without failing', () => {
    for (const phase of ['reviews', 'issues'] as const) {
      for (const p of real[phase]) {
        const page = mapPage(phase, data(p));
        expect(page.skipped).toBe(0);
        expect(page.next).toBeNull();
      }
    }
  });

  it('reads commits from every window, grouped per repo per week', () => {
    const events = real.commits.flatMap((p) => mapPage('commits', data(p)).events);
    expect(events.length).toBeGreaterThan(0);
    for (const e of events) {
      expect(e.kind).toBe('commit_batch');
      expect(e.meta.commits).toBeGreaterThan(0);
    }
    // Windows never split a week, so a batch id appears in only one window.
    const ids = events.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('carries no GraphQL errors and no real names', () => {
    const text = JSON.stringify(real);
    expect(text).not.toContain('"errors"');
    expect(text).not.toMatch(/bennytimz/i);
  });
});

const conn = (nodes: unknown[], next: string | null = null) => ({
  pageInfo: { hasNextPage: !!next, endCursor: next },
  nodes,
});
const page = (inner: Record<string, unknown>, restricted: number | null = 0) => ({
  user: { contributionsCollection: { restrictedContributionsCount: restricted, ...inner } },
});
const repo = (name = 'o/r', language: string | null = 'Go') => ({
  nameWithOwner: name,
  isPrivate: false,
  primaryLanguage: language ? { name: language } : null,
});

describe('documented nulls', () => {
  it('keeps a review of a pull request by a deleted user (ghost)', () => {
    const p = mapPage(
      'reviews',
      page({
        pullRequestReviewContributions: conn([
          {
            occurredAt: '2026-05-01T10:00:00Z',
            pullRequestReview: { id: 'R1', url: 'https://github.com/o/r/pull/1#r', state: 'APPROVED' },
            pullRequest: { number: 1, title: 'T', author: null, repository: repo() },
          },
        ]),
      }),
    );
    expect(p.events).toHaveLength(1);
    expect(p.events[0]?.meta.author).toBeUndefined();
    expect(p.skipped).toBe(0);
  });

  it('skips and counts nodes GitHub nulled (no access, deleted repository)', () => {
    const p = mapPage(
      'reviews',
      page({
        pullRequestReviewContributions: conn(
          [
            null,
            { occurredAt: '2026-05-01T10:00:00Z', pullRequestReview: null, pullRequest: null },
            {
              occurredAt: '2026-05-02T10:00:00Z',
              pullRequestReview: { id: 'R2', url: 'u', state: null },
              pullRequest: { number: 2, title: 'T', author: { login: 'a' }, repository: null },
            },
            {
              occurredAt: '2026-05-03T10:00:00Z',
              pullRequestReview: { id: 'R3', url: 'u', state: 'COMMENTED' },
              pullRequest: { number: 3, title: 'T', author: { login: 'a' }, repository: repo() },
            },
          ],
          'next',
        ),
      }),
    );
    expect(p.events.map((e) => e.id)).toEqual(['review:R3']);
    expect(p.skipped).toBe(3);
    expect(p.next).toBe('next');
  });

  it('tolerates null languages, labels, merge fields and restricted counts', () => {
    const p = mapPage(
      'prs',
      page(
        {
          pullRequestContributions: conn([
            {
              occurredAt: '2026-03-01T10:00:00Z',
              pullRequest: {
                id: 'P1',
                number: 7,
                title: 'Add a thing',
                url: 'https://github.com/o/r/pull/7',
                merged: null,
                mergedAt: '2026-03-02T10:00:00Z',
                state: null,
                additions: null,
                deletions: null,
                labels: null,
                repository: repo('o/r', null),
              },
            },
          ]),
        },
        null,
      ),
    );
    expect(p.restricted).toBe(0);
    expect(p.events[0]).toMatchObject({ kind: 'pr_merged', language: null, meta: { labels: [] } });
  });

  it('treats a closedAt without a state as closed', () => {
    const p = mapPage(
      'issues',
      page({
        issueContributions: conn([
          {
            occurredAt: '2026-04-01T10:00:00Z',
            issue: {
              id: 'I1',
              number: 3,
              title: 'Bug',
              url: 'u',
              state: null,
              closedAt: '2026-04-02T10:00:00Z',
              labels: { nodes: [null, { name: 'bug' }] },
              repository: repo(),
            },
          },
        ]),
      }),
    );
    expect(p.events[0]).toMatchObject({ kind: 'issue_closed', meta: { labels: ['bug'] } });
  });

  it('skips commit repositories GitHub nulled and empty day lists', () => {
    const p = mapPage(
      'commits',
      page({
        commitContributionsByRepository: [
          {
            repository: null,
            contributions: { nodes: [{ occurredAt: '2026-02-02T10:00:00Z', commitCount: 3 }] },
          },
          { repository: repo('o/empty'), contributions: { nodes: null } },
          {
            repository: repo('o/r'),
            contributions: {
              nodes: [
                { occurredAt: '2026-02-02T10:00:00Z', commitCount: 2 },
                null,
                { occurredAt: '2026-02-04T10:00:00Z', commitCount: 5 },
              ],
            },
          },
        ],
      }),
    );
    expect(p.skipped).toBe(1);
    expect(p.events).toHaveLength(1);
    expect(p.events[0]).toMatchObject({ id: 'commits:o/r:2026-02-02', meta: { commits: 7 } });
  });

  it('returns nothing (not an error) for a missing user or collection', () => {
    for (const phase of ['prs', 'reviews', 'issues', 'commits'] as Phase[]) {
      expect(mapPage(phase, { user: null }).events).toEqual([]);
      expect(mapPage(phase, { user: { contributionsCollection: null } }).events).toEqual([]);
    }
  });
});

describe('graphql()', () => {
  afterEach(() => vi.unstubAllGlobals());
  const respond = (body: unknown) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })),
    );

  it('keeps the data when every error points inside a node', async () => {
    respond({
      data: { ok: true },
      errors: [
        {
          type: 'FORBIDDEN',
          message: 'secret/repo is private',
          path: ['user', 'x', 'nodes', 3, 'pullRequest'],
        },
      ],
    });
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    await expect(graphql('t', 'q', {}, z.object({ ok: z.boolean() }))).resolves.toEqual({ ok: true });
  });

  it('fails on query-level errors, naming types and paths but never messages', async () => {
    respond({
      errors: [{ message: 'Variable $after is declared by anonymous query but not used in secret/repo' }],
    });
    const err = await graphql('t', 'q', {}, z.unknown()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GitHubError);
    expect((err as GitHubError).kind).toBe('bad_response');
    expect((err as GitHubError).message).toContain('error at (root)');
    expect((err as GitHubError).message).not.toContain('secret');
  });

  it('fails when errors come without data', async () => {
    respond({ data: null, errors: [{ type: 'NOT_FOUND', path: ['user', 'nodes', 0] }] });
    await expect(graphql('t', 'q', {}, z.unknown())).rejects.toBeInstanceOf(GitHubError);
  });
});

describe('queries', () => {
  it('use every variable they declare (GitHub rejects unused ones)', () => {
    for (const [phase, q] of Object.entries(QUERIES)) {
      const declared = [...(/^query\(([^)]*)\)/.exec(q)?.[1] ?? '').matchAll(/\$(\w+)/g)].map((m) => m[1]);
      const body = q.slice(q.indexOf(')'));
      for (const v of declared) expect(body, `${phase} declares $${v}`).toContain(`$${v}`);
    }
  });
});

describe('commit windows', () => {
  const from = new Date('2025-12-10T14:30:00Z');
  const to = new Date('2026-12-09T14:30:00Z');
  const wins = Array.from({ length: COMMIT_WINDOWS }, (_, w) => commitWindow(from, to, w));

  it('cover the year exactly, in order, without overlap', () => {
    expect(wins[0]?.from).toEqual(from);
    expect(wins.at(-1)?.to).toEqual(to);
    for (let i = 1; i < wins.length; i++) expect(wins[i]?.from).toEqual(wins[i - 1]?.to);
  });

  it('start inner windows on a Monday, so no week is split', () => {
    for (const w of wins.slice(1)) {
      expect(w.from.getUTCDay()).toBe(1);
      expect(w.from.toISOString().slice(0, 10)).toBe(weekStart(w.from.toISOString()));
    }
  });

  it('fit inside one repository’s 100-day page', () => {
    for (const w of wins) expect((w.to.getTime() - w.from.getTime()) / 86_400_000).toBeLessThanOrEqual(98);
  });

  it('leave empty windows for a short incremental range instead of overlapping', () => {
    const f = new Date('2026-12-07T00:00:00Z');
    const t = new Date('2026-12-09T12:00:00Z');
    const short = Array.from({ length: COMMIT_WINDOWS }, (_, w) => commitWindow(f, t, w));
    const covered = short.reduce((n, w) => n + Math.max(0, w.to.getTime() - w.from.getTime()), 0);
    expect(covered).toBe(t.getTime() - f.getTime());
  });
});
