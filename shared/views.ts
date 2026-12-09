// What the screens receive. The sample year and a signed-in year produce
// exactly these shapes, so every screen works for both.
import type { Bucket, ClassifiedEvent, EvidenceItem, EvidencePack, Fact, Receipt } from './domain.ts';
import { buildPack, localDate } from './evidence.ts';

export interface Person {
  login: string;
  name: string | null;
  avatarUrl: string | null;
  role?: string;
}

export interface TimelineEvent {
  id: string;
  kind: ClassifiedEvent['kind'];
  bucket: Bucket;
  title: string;
  repo: string | null;
  private: boolean;
  date: string;
  url: string | null;
  reason: string;
  people: string[];
  count?: number;
}

export interface YearView {
  person: Person;
  year: number;
  pack: EvidencePack;
  events: TimelineEvent[];
  /** Private contributions GitHub counted but did not show us. */
  restricted: number;
  lastSyncedAt: string | null;
}

export interface ReceiptView extends Receipt {
  facts: Fact[];
  items: EvidenceItem[];
  totals: { contributions: number; reviews: number; people: number };
  /** Why the plain writer was used, when it was. */
  notice?: string;
}

export function toTimeline(events: ClassifiedEvent[], timeZone: string): TimelineEvent[] {
  return events.map((e) => ({
    id: e.id,
    kind: e.kind,
    bucket: e.bucket,
    title: e.title,
    repo: e.repo,
    private: e.repoPrivate,
    date: localDate(e.occurredAt, timeZone),
    url: e.url,
    reason: e.reason,
    people: e.meta.author ? [e.meta.author] : [],
    ...(e.meta.commits ? { count: e.meta.commits } : {}),
  }));
}

export function buildYearView(
  events: ClassifiedEvent[],
  o: {
    person: Person;
    year: number;
    timeZone: string;
    kept?: Set<string>;
    restricted?: number;
    lastSyncedAt?: string | null;
  },
): YearView {
  const timeline = toTimeline(events, o.timeZone).filter((e) => e.date.startsWith(String(o.year)));
  return {
    person: o.person,
    year: o.year,
    pack: buildPack(events, {
      year: o.year,
      login: o.person.login,
      timeZone: o.timeZone,
      kept: o.kept ?? new Set(),
      perBucket: 12,
    }),
    events: timeline,
    restricted: o.restricted ?? 0,
    lastSyncedAt: o.lastSyncedAt ?? null,
  };
}

export function totalsOf(pack: EvidencePack) {
  const v = (id: string) => pack.facts.find((f) => f.id === id)?.value ?? 0;
  return { contributions: v('f-contributions'), reviews: v('f-reviews'), people: v('f-people') };
}

/** The day before `today` (YYYY-MM-DD). */
export function yesterdayOf(today: string): string {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
