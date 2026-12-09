// Builds the evidence pack: every number and every item the writer may use,
// each with a stable id. Nothing reaches a writer, human or AI, except this.
import {
  BUCKETS,
  type Bucket,
  type ClassifiedEvent,
  type EvidenceItem,
  type EvidencePack,
  type Fact,
  type Highlights,
} from './domain.ts';
import { WRITES_CODE } from './classify.ts';

export function localDate(iso: string, timeZone = 'UTC'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function weekStart(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

function increment<K>(m: Map<K, number>, k: K, by = 1) {
  m.set(k, (m.get(k) ?? 0) + by);
}

function top<K>(m: Map<K, number>): [K, number] | null {
  let best: [K, number] | null = null;
  for (const [k, v] of m)
    if (!best || v > best[1] || (v === best[1] && String(k) < String(best[0]))) best = [k, v];
  return best;
}

const PREFIX: Record<Bucket, string> = { built: 'b', fixed: 'x', helped: 'h', learned: 'l' };

export interface PackOptions {
  year: number;
  login: string;
  timeZone?: string;
  /** Event ids the user kept in Today's Receipt: they rank higher. */
  kept?: Set<string>;
  /** Items per bucket. The AI pack uses fewer to stay under the token budget. */
  perBucket?: number;
}

function score(e: ClassifiedEvent, kept: Set<string>): number {
  let s = 1;
  if (e.kind === 'note') s += 3;
  if (kept.has(e.id)) s += 5;
  if (e.kind === 'pr_merged') s += 1.5;
  if (e.kind === 'issue_closed') s += 0.5;
  const size = (e.meta.additions ?? 0) + (e.meta.deletions ?? 0);
  if (size) s += Math.min(2.5, Math.log10(size + 1));
  if (e.meta.commits) s += Math.min(2, Math.log10(e.meta.commits + 1) * 1.5);
  return s + e.confidence;
}

export function buildPack(events: ClassifiedEvent[], opts: PackOptions): EvidencePack {
  const tz = opts.timeZone ?? 'UTC';
  const kept = opts.kept ?? new Set<string>();
  const perBucket = opts.perBucket ?? 8;
  const inYear = events
    .map((e) => ({ e, date: localDate(e.occurredAt, tz) }))
    .filter(({ date }) => date.startsWith(String(opts.year)))
    .sort((a, b) => a.e.occurredAt.localeCompare(b.e.occurredAt) || a.e.id.localeCompare(b.e.id));

  const count = (k: ClassifiedEvent['kind']) => inYear.filter(({ e }) => e.kind === k).length;
  const prsMerged = count('pr_merged');
  const prs = count('pr_authored') + prsMerged;
  const reviews = count('review_given');
  const issuesOpened = count('issue_opened') + count('issue_closed');
  const issuesClosed = count('issue_closed');
  const commits = inYear.reduce((n, { e }) => n + (e.kind === 'commit_batch' ? (e.meta.commits ?? 0) : 0), 0);
  const notes = count('note');
  const repos = new Set(inYear.map(({ e }) => e.repo).filter((r): r is string => !!r));
  const languages = new Set(
    inYear
      .filter(({ e }) => e.kind !== 'review_given')
      .map(({ e }) => e.language)
      .filter((l): l is string => !!l),
  );

  const byAuthor = new Map<string, number>();
  const byRepoReviews = new Map<string, number>();
  const byWeek = new Map<string, number>();
  const months = Object.fromEntries(BUCKETS.map((b) => [b, Array<number>(12).fill(0)])) as Record<
    Bucket,
    number[]
  >;
  const byBucket = new Map<Bucket, number>();

  for (const { e, date } of inYear) {
    const month = Number(date.slice(5, 7)) - 1;
    const weight = e.kind === 'commit_batch' ? (e.meta.commits ?? 1) : 1;
    (months[e.bucket] as number[])[month] = ((months[e.bucket] as number[])[month] ?? 0) + weight;
    increment(byBucket, e.bucket);
    if (e.kind !== 'note') increment(byWeek, weekStart(date), weight);
    if (e.kind === 'review_given') {
      if (e.meta.author) increment(byAuthor, e.meta.author);
      if (e.repo) increment(byRepoReviews, e.repo);
    }
  }

  const contributions = prs + reviews + issuesOpened + commits;
  const busiest = top(byWeek);
  const topRepo = top(byRepoReviews);
  const topPerson = top(byAuthor);

  // A language is new when the first time the user worked in it this year
  // was classified as learning.
  const newLanguages: Highlights['newLanguages'] = [];
  const seenLang = new Set<string>();
  for (const { e, date } of inYear) {
    if (!e.language || !WRITES_CODE.has(e.kind) || seenLang.has(e.language)) continue;
    seenLang.add(e.language);
    if (e.bucket === 'learned') newLanguages.push({ language: e.language, firstDate: date, repo: e.repo });
  }

  const facts: Fact[] = [
    { id: 'f-contributions', label: 'Contributions', value: contributions },
    { id: 'f-prs', label: 'Pull requests opened', value: prs },
    { id: 'f-merged', label: 'Pull requests merged', value: prsMerged },
    { id: 'f-reviews', label: 'Pull requests reviewed', value: reviews },
    { id: 'f-issues', label: 'Issues opened', value: issuesOpened },
    { id: 'f-issues-closed', label: 'Issues closed', value: issuesClosed },
    { id: 'f-commits', label: 'Commits', value: commits },
    { id: 'f-repos', label: 'Repositories', value: repos.size },
    { id: 'f-languages', label: 'Languages', value: languages.size },
    {
      id: 'f-people',
      label: 'People whose work you reviewed',
      value: byAuthor.size,
      people: [...byAuthor.keys()],
    },
    { id: 'f-notes', label: 'Notes you wrote', value: notes },
    ...BUCKETS.map((b) => ({
      id: `f-${b}`,
      label: `${b[0]?.toUpperCase()}${b.slice(1)} items`,
      value: byBucket.get(b) ?? 0,
    })),
  ];
  if (busiest)
    facts.push({
      id: 'f-busiest-week',
      label: `Busiest week (from ${busiest[0]})`,
      value: busiest[1],
      date: busiest[0],
    });
  if (topRepo)
    facts.push({
      id: 'f-top-repo',
      label: 'Reviews in the repo you helped most',
      value: topRepo[1],
      repos: [topRepo[0]],
    });
  if (topPerson)
    facts.push({
      id: 'f-top-person',
      label: 'Reviews for the person you reviewed most',
      value: topPerson[1],
      people: [topPerson[0]],
    });

  // Items: reviews are grouped by the person helped; everything else stands alone.
  const items: EvidenceItem[] = [];
  for (const bucket of BUCKETS) {
    const pool = inYear.filter(({ e }) => e.bucket === bucket && e.kind !== 'review_given');
    const candidates: (EvidenceItem & { s: number })[] = pool.map(({ e, date }) => ({
      id: '',
      bucket,
      kind: e.kind,
      title: e.title,
      repo: e.repo,
      date,
      people: e.meta.author ? [e.meta.author] : [],
      url: e.url,
      eventIds: [e.id],
      ...(e.meta.commits ? { count: e.meta.commits } : {}),
      s: score(e, kept),
    }));
    if (bucket === 'helped') {
      const groups = new Map<string, { e: ClassifiedEvent; date: string }[]>();
      for (const r of inYear.filter(({ e }) => e.kind === 'review_given' && e.bucket === 'helped')) {
        const who = r.e.meta.author ?? 'someone';
        groups.set(who, [...(groups.get(who) ?? []), r]);
      }
      for (const [who, rs] of groups) {
        const last = rs[rs.length - 1]!;
        const reposReviewed = [...new Set(rs.map((r) => r.e.repo).filter((x): x is string => !!x))];
        candidates.push({
          id: '',
          bucket,
          kind: 'review_given',
          title:
            rs.length === 1 ? `Reviewed “${last.e.title}”` : `Reviewed ${rs.length} pull requests by @${who}`,
          repo: reposReviewed.length === 1 ? (reposReviewed[0] ?? null) : (last.e.repo ?? null),
          date: last.date,
          people: who === 'someone' ? [] : [who],
          url: last.e.url,
          eventIds: rs.map((r) => r.e.id),
          count: rs.length,
          s: 2 + Math.log2(rs.length + 1) + (rs.some((r) => kept.has(r.e.id)) ? 5 : 0),
        });
      }
    }
    candidates
      .sort((a, b) => b.s - a.s || a.date.localeCompare(b.date))
      .slice(0, perBucket)
      .sort((a, b) => a.date.localeCompare(b.date))
      .forEach(({ s: _s, ...item }, i) => items.push({ ...item, id: `${PREFIX[bucket]}${i + 1}` }));
  }

  return {
    year: opts.year,
    login: opts.login,
    facts,
    items,
    highlights: {
      busiestWeek: busiest ? { start: busiest[0], count: busiest[1] } : null,
      topRepoHelped: topRepo ? { repo: topRepo[0], reviews: topRepo[1] } : null,
      topPersonReviewed: topPerson ? { login: topPerson[0], reviews: topPerson[1] } : null,
      newLanguages,
    },
    months,
  };
}

export function factValue(pack: EvidencePack, id: string): number | undefined {
  return pack.facts.find((f) => f.id === id)?.value;
}

/** A stable hash of the pack, so a draft is never generated twice for the same evidence. */
export async function packHash(pack: EvidencePack): Promise<string> {
  const data = new TextEncoder().encode(JSON.stringify({ f: pack.facts, i: pack.items }));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
}
