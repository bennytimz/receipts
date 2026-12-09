// The verifier. Every sentence a writer produces must carry its receipts:
// cited evidence that exists and belongs to the user, numbers that match the
// database exactly, and repos, dates and people that appear in what it cites.
// Anything else is cut, and the cut is written down in the report.
import {
  MONTHS,
  SECTIONS,
  type Claim,
  type Draft,
  type EvidenceItem,
  type EvidencePack,
  type Fact,
  type RemovedSentence,
  type Sentence,
  type VerificationReport,
  type VerifiedDraft,
} from './domain.ts';

export interface VerifyOptions {
  /** Returns true when an underlying event id belongs to the current user. */
  ownsEvent?: (eventId: string) => boolean;
}

interface Cited {
  facts: Fact[];
  items: EvidenceItem[];
}

const norm = (s: string) => s.trim().toLowerCase().replace(/^@/, '');

function repoMatches(value: string, repo: string): boolean {
  const v = norm(value);
  const r = repo.toLowerCase();
  return v === r || v === r.split('/')[1];
}

function parseNumber(v: string | number): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const cleaned = v.replace(/[,\s]/g, '');
  return /^-?\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : null;
}

function monthIndexOf(value: string): number | null {
  const v = value.trim();
  const iso = /^(\d{4})-(\d{2})/.exec(v);
  if (iso) return Number(iso[2]) - 1;
  const i = MONTHS.findIndex(
    (m) => m.toLowerCase() === v.toLowerCase() || m.slice(0, 3).toLowerCase() === v.toLowerCase(),
  );
  return i >= 0 ? i : null;
}

function checkClaim(claim: Claim, cited: Cited, year: number): string | null {
  switch (claim.type) {
    case 'count': {
      const n = parseNumber(claim.value);
      if (n === null) return `“${claim.value}” is not a number`;
      const ok =
        cited.facts.some((f) => f.value === n) ||
        cited.items.some((i) => i.count === n) ||
        (cited.items.length > 0 && cited.items.length === n);
      return ok ? null : `the number ${n} doesn’t match the records it cites`;
    }
    case 'repo': {
      const v = String(claim.value);
      const ok =
        cited.items.some((i) => i.repo && repoMatches(v, i.repo)) ||
        cited.facts.some((f) => (f.repos ?? []).some((r) => repoMatches(v, r)));
      return ok ? null : `the repo “${v}” isn’t in the cited records`;
    }
    case 'person': {
      const v = norm(String(claim.value));
      const ok =
        cited.items.some((i) => i.people.some((p) => norm(p) === v)) ||
        cited.facts.some((f) => (f.people ?? []).some((p) => norm(p) === v));
      return ok ? null : `@${v} isn’t in the cited records`;
    }
    case 'date': {
      const v = String(claim.value).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
        return cited.items.some((i) => i.date === v) ? null : `nothing cited happened on ${v}`;
      }
      if (/^\d{4}$/.test(v)) return Number(v) === year ? null : `the year ${v} is outside this receipt`;
      const m = monthIndexOf(v);
      if (m === null) return `“${v}” is not a date`;
      return citedMonths(cited).has(m) ? null : `nothing cited happened in ${MONTHS[m]}`;
    }
  }
}

/** Facts and counts the writer stated in words, without declaring them as claims. */
function scanText(s: Sentence, cited: Cited, pack: EvidencePack): string[] {
  const reasons: string[] = [];
  const declared = new Set(
    s.claims
      .filter((c) => c.type === 'count')
      .map((c) => parseNumber(c.value))
      .filter((n): n is number => n !== null),
  );
  const citedText = cited.items.map((i) => `${i.title} ${i.repo ?? ''}`).join(' ');
  const citedNumbers = new Set((citedText.match(/\d+(?:\.\d+)?/g) ?? []).map(Number));

  // Strip ids and urls so "v2" or "#412" inside a quoted title are compared fairly.
  const text = s.text.replace(/https?:\/\/\S+/g, '');
  for (const raw of text.match(/(?<![\w.#/-])\d[\d,]*(?:\.\d+)?(?![\w-])/g) ?? []) {
    const n = Number(raw.replace(/,/g, ''));
    if (n === pack.year || declared.has(n) || citedNumbers.has(n)) continue;
    reasons.push(`the number ${raw} has no receipt`);
  }

  for (const m of text.match(/@[a-z\d](?:[a-z\d-]{0,38})/gi) ?? []) {
    const who = norm(m);
    const ok =
      cited.items.some((i) => i.people.some((p) => norm(p) === who)) ||
      cited.facts.some((f) => (f.people ?? []).some((p) => norm(p) === who));
    if (!ok) reasons.push(`${m} isn’t in the cited records`);
  }

  for (const [idx, month] of MONTHS.entries()) {
    if (!new RegExp(`\\b${month}\\b`).test(text)) continue;
    if (!citedMonths(cited).has(idx)) reasons.push(`nothing cited happened in ${month}`);
  }

  // A repo named in the sentence must be one of the repos it cites.
  const allRepos = new Set(pack.items.map((i) => i.repo).filter((r): r is string => !!r));
  for (const f of pack.facts) for (const r of f.repos ?? []) allRepos.add(r);
  const citedRepos = new Set([
    ...cited.items.map((i) => i.repo).filter((r): r is string => !!r),
    ...cited.facts.flatMap((f) => f.repos ?? []),
  ]);
  // Quoted titles are the cited records' own words, so they are not scanned.
  const lower = text
    .replace(/[“"][^”"]*[”"]/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .toLowerCase();
  for (const repo of allRepos) {
    if (citedRepos.has(repo)) continue;
    const name = repo.split('/')[1] ?? repo;
    // Bare names are checked only when distinctive: "cli" or "api" are ordinary words.
    const names = name.includes('-') || name.length >= 6 ? [repo, name] : [repo];
    const re = new RegExp(`(^|[^\\w/-])(${names.map(escape).join('|')})(?![\\w/-])`, 'i');
    if (re.test(lower)) reasons.push(`mentions ${repo} without citing it`);
  }
  return reasons;
}

function citedMonths(cited: Cited): Set<number> {
  const dates = [
    ...cited.items.map((i) => i.date),
    ...cited.facts.map((f) => f.date).filter((d): d is string => !!d),
  ];
  return new Set(dates.map((d) => Number(d.slice(5, 7)) - 1));
}

function escape(s: string) {
  return s.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function verifyDraft(
  draft: Draft,
  pack: EvidencePack,
  opts: VerifyOptions = {},
): { draft: VerifiedDraft; report: VerificationReport } {
  const facts = new Map(pack.facts.map((f) => [f.id, f]));
  const items = new Map(pack.items.map((i) => [i.id, i]));
  const removed: RemovedSentence[] = [];
  const out = Object.fromEntries(SECTIONS.map((s) => [s, []])) as unknown as VerifiedDraft;
  let checkedSentences = 0;
  let checkedClaims = 0;
  let citations = 0;

  for (const section of SECTIONS) {
    for (const s of draft[section]) {
      checkedSentences++;
      checkedClaims += s.claims.length;
      const reasons: string[] = [];
      const cited: Cited = { facts: [], items: [] };
      const ids = [...new Set(s.evidence_ids)];

      if (ids.length === 0) reasons.push('no receipt cited');
      for (const id of ids) {
        const f = facts.get(id);
        const i = items.get(id);
        if (f) cited.facts.push(f);
        else if (i) {
          if (opts.ownsEvent && !i.eventIds.every((e) => opts.ownsEvent?.(e)))
            reasons.push(`receipt ${id} isn’t yours`);
          else cited.items.push(i);
        } else reasons.push(`receipt ${id} doesn’t exist`);
      }
      for (const c of s.claims) {
        const r = checkClaim(c, cited, pack.year);
        if (r) reasons.push(r);
      }
      reasons.push(...scanText(s, cited, pack));

      if (reasons.length) removed.push({ section, text: s.text, reasons: [...new Set(reasons)] });
      else {
        citations += ids.length;
        out[section].push({ text: s.text.trim(), evidenceIds: ids });
      }
    }
  }

  return {
    draft: out,
    report: {
      checkedSentences,
      keptSentences: checkedSentences - removed.length,
      checkedClaims,
      citations,
      removed,
    },
  };
}

/** Share of sentences cut. Above 30% the drafter retries once with a correction. */
export function failureRate(report: VerificationReport): number {
  return report.checkedSentences === 0 ? 1 : report.removed.length / report.checkedSentences;
}
