// Every read and write Receipts makes to Netlify Database, in one place.
import { and, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import type { Classification, ClassifiedEvent, EventMeta, YearEvent } from '../../shared/domain.ts';
import { decrypt, encrypt } from '../crypto.ts';
import type { Db } from './client.ts';
import {
  classifications,
  dailyCheckins,
  events,
  githubTokens,
  receipts,
  repos,
  syncRuns,
  usageLedger,
  users,
  type SyncCounts,
  type SyncCursor,
} from './schema.ts';

export type UserRow = typeof users.$inferSelect;
export type SyncRun = typeof syncRuns.$inferSelect;
export type ReceiptRow = typeof receipts.$inferSelect;

// ---------------------------------------------------------------- users

export async function upsertUser(
  db: Db,
  u: { githubId: number; login: string; displayName: string | null; avatarUrl: string | null },
): Promise<UserRow> {
  const [row] = await db
    .insert(users)
    .values(u)
    .onConflictDoUpdate({
      target: users.githubId,
      set: { login: u.login, displayName: u.displayName, avatarUrl: u.avatarUrl, deletedAt: null },
    })
    .returning();
  if (!row) throw new Error('upsertUser returned nothing');
  return row;
}

export async function getUser(db: Db, id: number): Promise<UserRow | null> {
  const [row] = await db.select().from(users).where(eq(users.id, id));
  return row ?? null;
}

export async function setTimeZone(db: Db, userId: number, timeZone: string) {
  await db.update(users).set({ timeZone }).where(eq(users.id, userId));
}

/** "Delete everything": the user row goes, and every table cascades from it. */
export async function deleteEverything(db: Db, userId: number): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.update(usageLedger).set({ userId: null }).where(eq(usageLedger.userId, userId));
    await tx.delete(users).where(eq(users.id, userId));
  });
}

// ---------------------------------------------------------------- tokens

export interface Tokens {
  access: string;
  refresh: string | null;
  accessExpiresAt: Date | null;
  refreshExpiresAt: Date | null;
}

export async function saveTokens(db: Db, userId: number, t: Tokens) {
  const values = {
    userId,
    accessToken: encrypt(t.access),
    refreshToken: t.refresh ? encrypt(t.refresh) : null,
    accessExpiresAt: t.accessExpiresAt,
    refreshExpiresAt: t.refreshExpiresAt,
    updatedAt: new Date(),
  };
  await db
    .insert(githubTokens)
    .values(values)
    .onConflictDoUpdate({ target: githubTokens.userId, set: values });
}

export async function loadTokens(db: Db, userId: number): Promise<Tokens | null> {
  const [row] = await db.select().from(githubTokens).where(eq(githubTokens.userId, userId));
  if (!row) return null;
  return {
    access: decrypt(row.accessToken),
    refresh: row.refreshToken ? decrypt(row.refreshToken) : null,
    accessExpiresAt: row.accessExpiresAt,
    refreshExpiresAt: row.refreshExpiresAt,
  };
}

export async function deleteTokens(db: Db, userId: number) {
  await db.delete(githubTokens).where(eq(githubTokens.userId, userId));
}

// ---------------------------------------------------------------- repos and events

export interface RepoInput {
  fullName: string;
  isPrivate: boolean;
  language: string | null;
}

export async function upsertRepos(db: Db, userId: number, input: RepoInput[]): Promise<Map<string, number>> {
  const unique = [...new Map(input.map((r) => [r.fullName.toLowerCase(), r])).values()];
  const out = new Map<string, number>();
  if (!unique.length) return out;
  const rows = await db
    .insert(repos)
    .values(
      unique.map((r) => {
        const [owner = '', name = ''] = r.fullName.split('/');
        return { userId, owner, name, isPrivate: r.isPrivate, primaryLanguage: r.language };
      }),
    )
    .onConflictDoUpdate({
      target: [repos.userId, repos.owner, repos.name],
      set: { isPrivate: sql`excluded.is_private`, primaryLanguage: sql`excluded.primary_language` },
    })
    .returning({ id: repos.id, owner: repos.owner, name: repos.name });
  for (const r of rows) out.set(`${r.owner}/${r.name}`.toLowerCase(), r.id);
  return out;
}

/** Idempotent: re-importing the same events updates them in place. Returns rows written. */
export async function upsertEvents(db: Db, userId: number, input: YearEvent[]): Promise<number> {
  if (!input.length) return 0;
  const repoIds = await upsertRepos(
    db,
    userId,
    input
      .filter((e) => e.repo)
      .map((e) => ({ fullName: e.repo as string, isPrivate: e.repoPrivate, language: e.language })),
  );
  let written = 0;
  for (let i = 0; i < input.length; i += 200) {
    const chunk = input.slice(i, i + 200);
    const rows = await db
      .insert(events)
      .values(
        chunk.map((e) => ({
          userId,
          sourceId: e.id,
          kind: e.kind,
          repoId: e.repo ? (repoIds.get(e.repo.toLowerCase()) ?? null) : null,
          title: e.title.slice(0, 500),
          url: e.url,
          occurredAt: new Date(e.occurredAt),
          metadata: e.meta,
        })),
      )
      .onConflictDoUpdate({
        target: [events.userId, events.sourceId],
        set: {
          kind: sql`excluded.kind`,
          title: sql`excluded.title`,
          url: sql`excluded.url`,
          occurredAt: sql`excluded.occurred_at`,
          metadata: sql`excluded.metadata`,
          repoId: sql`excluded.repo_id`,
        },
      })
      .returning({ id: events.id });
    written += rows.length;
  }
  return written;
}

export async function listEvents(
  db: Db,
  userId: number,
  from?: Date,
  to?: Date,
): Promise<(ClassifiedEvent & { dbId: number })[]> {
  const conds = [eq(events.userId, userId)];
  if (from) conds.push(gte(events.occurredAt, from));
  if (to) conds.push(lt(events.occurredAt, to));
  const rows = await db
    .select({
      dbId: events.id,
      sourceId: events.sourceId,
      kind: events.kind,
      title: events.title,
      url: events.url,
      occurredAt: events.occurredAt,
      meta: events.metadata,
      owner: repos.owner,
      name: repos.name,
      isPrivate: repos.isPrivate,
      language: repos.primaryLanguage,
      bucket: classifications.bucket,
      confidence: classifications.confidence,
      method: classifications.method,
      reason: classifications.reason,
    })
    .from(events)
    .leftJoin(repos, eq(events.repoId, repos.id))
    .leftJoin(classifications, eq(classifications.eventId, events.id))
    .where(and(...conds))
    .orderBy(events.occurredAt);
  return rows.map((r) => ({
    dbId: r.dbId,
    id: r.sourceId,
    kind: r.kind,
    repo: r.owner && r.name ? `${r.owner}/${r.name}` : null,
    repoPrivate: r.isPrivate ?? false,
    language: r.language ?? null,
    title: r.title,
    url: r.url,
    occurredAt: r.occurredAt.toISOString(),
    meta: r.meta as EventMeta,
    bucket: r.bucket ?? 'built',
    confidence: r.confidence ?? 0,
    method: r.method ?? 'rule',
    reason: r.reason ?? 'Not sorted yet',
  }));
}

export async function saveClassifications(db: Db, rows: { eventId: number; c: Classification }[]) {
  for (let i = 0; i < rows.length; i += 300) {
    const chunk = rows.slice(i, i + 300);
    if (!chunk.length) continue;
    await db
      .insert(classifications)
      .values(chunk.map(({ eventId, c }) => ({ eventId, ...c })))
      .onConflictDoUpdate({
        target: classifications.eventId,
        set: {
          bucket: sql`excluded.bucket`,
          confidence: sql`excluded.confidence`,
          method: sql`excluded.method`,
          reason: sql`excluded.reason`,
        },
        // An AI decision is not overwritten by a later rule pass.
        setWhere: sql`${classifications.method} = 'rule' OR excluded.method = 'ai'`,
      });
  }
}

export async function ownedSourceIds(db: Db, userId: number, sourceIds: string[]): Promise<Set<string>> {
  if (!sourceIds.length) return new Set();
  const rows = await db
    .select({ s: events.sourceId })
    .from(events)
    .where(and(eq(events.userId, userId), inArray(events.sourceId, sourceIds)));
  return new Set(rows.map((r) => r.s));
}

// ---------------------------------------------------------------- sync runs

export async function latestRun(db: Db, userId: number): Promise<SyncRun | null> {
  const [row] = await db
    .select()
    .from(syncRuns)
    .where(eq(syncRuns.userId, userId))
    .orderBy(desc(syncRuns.startedAt), desc(syncRuns.id))
    .limit(1);
  return row ?? null;
}

export async function startRun(db: Db, userId: number): Promise<SyncRun> {
  const [row] = await db.insert(syncRuns).values({ userId }).returning();
  if (!row) throw new Error('startRun returned nothing');
  return row;
}

export async function updateRun(db: Db, id: number, cursor: SyncCursor, counts: SyncCounts) {
  await db.update(syncRuns).set({ cursor, counts }).where(eq(syncRuns.id, id));
}

/** Records why a run paused, leaving it open so the next start resumes it. */
export async function markRunError(db: Db, id: number, error: string) {
  await db.update(syncRuns).set({ error }).where(eq(syncRuns.id, id));
}

export async function finishRun(db: Db, id: number, status: 'done' | 'failed', error: string | null = null) {
  await db.update(syncRuns).set({ status, error, finishedAt: new Date() }).where(eq(syncRuns.id, id));
}

// ---------------------------------------------------------------- receipts

export async function latestReceipt(db: Db, userId: number, year: number): Promise<ReceiptRow | null> {
  const [row] = await db
    .select()
    .from(receipts)
    .where(and(eq(receipts.userId, userId), eq(receipts.year, year)))
    .orderBy(desc(receipts.generatedAt), desc(receipts.id))
    .limit(1);
  return row ?? null;
}

export async function receiptByHash(
  db: Db,
  userId: number,
  year: number,
  hash: string,
): Promise<ReceiptRow | null> {
  const [row] = await db
    .select()
    .from(receipts)
    .where(and(eq(receipts.userId, userId), eq(receipts.year, year), eq(receipts.evidenceHash, hash)))
    .orderBy(desc(receipts.generatedAt))
    .limit(1);
  return row ?? null;
}

export async function saveReceipt(db: Db, row: typeof receipts.$inferInsert): Promise<ReceiptRow> {
  const [saved] = await db.insert(receipts).values(row).returning();
  if (!saved) throw new Error('saveReceipt returned nothing');
  return saved;
}

export async function updateReceiptDraft(db: Db, userId: number, id: number, draft: unknown) {
  await db
    .update(receipts)
    .set({ draft, editedAt: new Date(), version: sql`${receipts.version} + 1` })
    .where(and(eq(receipts.id, id), eq(receipts.userId, userId)));
}

/** AI drafts this user generated today (UTC) and this year. Plain drafts are free and not counted. */
export async function draftCounts(db: Db, userId: number, year: number, now = new Date()) {
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const rows = await db
    .select({ at: receipts.generatedAt })
    .from(receipts)
    .where(and(eq(receipts.userId, userId), eq(receipts.year, year), eq(receipts.writer, 'ai')));
  return { today: rows.filter((r) => r.at >= dayStart).length, year: rows.length };
}

// ---------------------------------------------------------------- daily check-ins

export async function getCheckin(db: Db, userId: number, date: string) {
  const [row] = await db
    .select()
    .from(dailyCheckins)
    .where(and(eq(dailyCheckins.userId, userId), eq(dailyCheckins.date, date)));
  return row ?? null;
}

export async function allKept(db: Db, userId: number): Promise<Set<string>> {
  const rows = await db
    .select({ k: dailyCheckins.keptEventIds })
    .from(dailyCheckins)
    .where(eq(dailyCheckins.userId, userId));
  return new Set(rows.flatMap((r) => r.k));
}

/** Saves the check-in; a note becomes an event, so it is evidence too. */
export async function saveCheckin(db: Db, userId: number, date: string, kept: string[], note: string | null) {
  return db.transaction(async (tx) => {
    let noteEventId: number | null = null;
    const sourceId = `note:${date}`;
    if (note) {
      const [ev] = await tx
        .insert(events)
        .values({
          userId,
          sourceId,
          kind: 'note',
          title: note,
          occurredAt: new Date(`${date}T17:00:00Z`),
          metadata: { note },
        })
        .onConflictDoUpdate({
          target: [events.userId, events.sourceId],
          set: { title: note, metadata: { note } },
        })
        .returning({ id: events.id });
      noteEventId = ev?.id ?? null;
      if (noteEventId) {
        const helped = /unblock|help|pair|mentor|review|onboard|answer|support|explain/i.test(note);
        await tx
          .insert(classifications)
          .values({
            eventId: noteEventId,
            bucket: helped ? 'helped' : 'built',
            confidence: 0.7,
            method: 'rule',
            reason: 'A note in your own words',
          })
          .onConflictDoNothing();
      }
    } else {
      await tx.delete(events).where(and(eq(events.userId, userId), eq(events.sourceId, sourceId)));
    }
    const values = { userId, date, keptEventIds: kept, note, noteEventId };
    await tx
      .insert(dailyCheckins)
      .values(values)
      .onConflictDoUpdate({
        target: [dailyCheckins.userId, dailyCheckins.date],
        set: { keptEventIds: kept, note, noteEventId },
      });
    return values;
  });
}

// ---------------------------------------------------------------- usage ledger

export async function addUsage(
  db: Db,
  kind: 'ai_draft' | 'ai_classify' | 'db_compute',
  units: number,
  estimatedCredits: number,
  userId: number | null = null,
) {
  await db.insert(usageLedger).values({ kind, units, estimatedCredits, userId });
}

export async function usageTotals(db: Db, today = new Date().toISOString().slice(0, 10)) {
  const rows = await db
    .select({
      kind: usageLedger.kind,
      today: sql<number>`coalesce(sum(case when ${usageLedger.date} = ${today} then ${usageLedger.estimatedCredits} else 0 end), 0)`,
      total: sql<number>`coalesce(sum(${usageLedger.estimatedCredits}), 0)`,
    })
    .from(usageLedger)
    .groupBy(usageLedger.kind);
  const get = (k: string) => rows.find((r) => r.kind === k);
  const n = (v: unknown) => Number(v ?? 0);
  return {
    aiToday: n(get('ai_draft')?.today) + n(get('ai_classify')?.today),
    aiTotal: n(get('ai_draft')?.total) + n(get('ai_classify')?.total),
    dbTotal: n(get('db_compute')?.total),
  };
}

/** Everything stored for a user, for the privacy page. */
export async function storedCounts(db: Db, userId: number) {
  const count = async (
    table: typeof events | typeof repos | typeof receipts | typeof dailyCheckins | typeof syncRuns,
  ) =>
    Number(
      (
        await db
          .select({ n: sql<number>`count(*)` })
          .from(table)
          .where(eq(table.userId, userId))
      )[0]?.n ?? 0,
    );
  return {
    events: await count(events),
    repos: await count(repos),
    receipts: await count(receipts),
    checkins: await count(dailyCheckins),
    syncRuns: await count(syncRuns),
  };
}
