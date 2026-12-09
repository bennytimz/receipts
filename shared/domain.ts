// The words Receipts uses everywhere: events, buckets, evidence and drafts.
// Pure TypeScript shared by the browser, the server and the tests.
import { z } from 'zod';

export const EVENT_KINDS = [
  'pr_authored',
  'pr_merged',
  'review_given',
  'issue_opened',
  'issue_closed',
  'commit_batch',
  'note',
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const BUCKETS = ['built', 'fixed', 'helped', 'learned'] as const;
export type Bucket = (typeof BUCKETS)[number];

export const BUCKET_LABEL: Record<Bucket, string> = {
  built: 'Built',
  fixed: 'Fixed',
  helped: 'Helped',
  learned: 'Learned',
};

export const BUCKET_BLURB: Record<Bucket, string> = {
  built: 'Features and launches',
  fixed: 'Bugs, reliability, incidents',
  helped: 'Reviews, docs, unblocking others',
  learned: 'New languages, repos and areas',
};

export interface EventMeta {
  number?: number;
  additions?: number;
  deletions?: number;
  commits?: number;
  labels?: string[];
  /** For reviews: the person whose pull request was reviewed. */
  author?: string;
  state?: string;
  note?: string;
}

/** One thing that happened, normalised from GitHub or written by the user. */
export interface YearEvent {
  /** Stable source id, e.g. `pr:MDExOlB1bGxSZXF1ZXN0`. Unique per user. */
  id: string;
  kind: EventKind;
  /** `owner/name`, or null for notes. */
  repo: string | null;
  repoPrivate: boolean;
  language: string | null;
  title: string;
  url: string | null;
  /** ISO timestamp. */
  occurredAt: string;
  meta: EventMeta;
}

export interface Classification {
  bucket: Bucket;
  confidence: number;
  method: 'rule' | 'ai';
  reason: string;
}

export type ClassifiedEvent = YearEvent & Classification;

// ---------------------------------------------------------------- evidence

/** A fact the writer may state as a number. Values come from the database. */
export interface Fact {
  id: string;
  label: string;
  value: number;
  /** People or repos the fact is about, so claims about them can be checked. */
  people?: string[];
  repos?: string[];
  /** A date (YYYY-MM-DD) the fact is anchored to, such as the busiest week. */
  date?: string;
}

export interface EvidenceItem {
  id: string;
  bucket: Bucket;
  kind: EventKind;
  title: string;
  repo: string | null;
  /** YYYY-MM-DD in the user's timezone. */
  date: string;
  people: string[];
  url: string | null;
  /** The underlying event ids (one, or several for a commit batch). */
  eventIds: string[];
  /** A number this item carries, such as commits in a batch. */
  count?: number;
}

export interface Highlights {
  busiestWeek: { start: string; count: number } | null;
  topRepoHelped: { repo: string; reviews: number } | null;
  topPersonReviewed: { login: string; reviews: number } | null;
  newLanguages: { language: string; firstDate: string; repo: string | null }[];
}

export interface EvidencePack {
  year: number;
  login: string;
  facts: Fact[];
  items: EvidenceItem[];
  highlights: Highlights;
  /** Counts per bucket, per month (0 = January). */
  months: Record<Bucket, number[]>;
}

// ---------------------------------------------------------------- drafts

export const ClaimSchema = z.object({
  type: z.enum(['count', 'repo', 'date', 'person']),
  value: z.union([z.string().min(1).max(120), z.number()]),
});
export type Claim = z.infer<typeof ClaimSchema>;

export const SentenceSchema = z.object({
  text: z.string().min(1).max(400),
  evidence_ids: z.array(z.string().max(40)).max(8),
  claims: z.array(ClaimSchema).max(8).default([]),
});
export type Sentence = z.infer<typeof SentenceSchema>;

export const SECTIONS = ['opening', 'built', 'fixed', 'helped', 'learned', 'closing'] as const;
export type Section = (typeof SECTIONS)[number];

export const DraftSchema = z.object({
  opening: z.array(SentenceSchema).max(3),
  built: z.array(SentenceSchema).max(6),
  fixed: z.array(SentenceSchema).max(6),
  helped: z.array(SentenceSchema).max(6),
  learned: z.array(SentenceSchema).max(6),
  closing: z.array(SentenceSchema).max(2),
});
export type Draft = z.infer<typeof DraftSchema>;

export interface RemovedSentence {
  section: Section;
  text: string;
  reasons: string[];
}

export interface VerificationReport {
  checkedSentences: number;
  keptSentences: number;
  checkedClaims: number;
  citations: number;
  removed: RemovedSentence[];
}

export interface VerifiedSentence {
  text: string;
  evidenceIds: string[];
  /** True when the user edited the sentence after verification. */
  edited?: boolean;
}

export type VerifiedDraft = Record<Section, VerifiedSentence[]>;

export interface Receipt {
  year: number;
  draft: VerifiedDraft;
  report: VerificationReport;
  writer: 'ai' | 'plain';
  model: string | null;
  generatedAt: string;
  version: number;
}

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export function monthName(date: string): string {
  return MONTHS[Number(date.slice(5, 7)) - 1] ?? '';
}
