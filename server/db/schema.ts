// Netlify Database schema. Migrations are generated from this file by
// drizzle-kit into netlify/database/migrations, which Netlify applies on
// deploy. Every user-owned row cascades from `users`, so "Delete everything"
// is one statement.
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { EventMeta, VerificationReport } from '../../shared/domain.ts';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  githubId: bigint('github_id', { mode: 'number' }).notNull().unique(),
  login: text('login').notNull(),
  displayName: text('display_name'),
  avatarUrl: text('avatar_url'),
  timeZone: text('time_zone').notNull().default('UTC'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const githubTokens = pgTable('github_tokens', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** AES-256-GCM: base64url(iv | tag | ciphertext). Never sent to the client. */
  accessToken: text('access_token').notNull(),
  refreshToken: text('refresh_token'),
  accessExpiresAt: timestamp('access_expires_at', { withTimezone: true }),
  refreshExpiresAt: timestamp('refresh_expires_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const repos = pgTable(
  'repos',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    owner: text('owner').notNull(),
    name: text('name').notNull(),
    isPrivate: boolean('is_private').notNull().default(false),
    primaryLanguage: text('primary_language'),
  },
  (t) => [uniqueIndex('repos_user_full_name').on(t.userId, t.owner, t.name)],
);

export const events = pgTable(
  'events',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Stable id from the source, e.g. `pr:PR_kwDO...`. */
    sourceId: text('source_id').notNull(),
    kind: text('kind', {
      enum: [
        'pr_authored',
        'pr_merged',
        'review_given',
        'issue_opened',
        'issue_closed',
        'commit_batch',
        'note',
      ],
    }).notNull(),
    repoId: integer('repo_id').references(() => repos.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    url: text('url'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    metadata: jsonb('metadata').$type<EventMeta>().notNull().default({}),
  },
  (t) => [
    uniqueIndex('events_user_source').on(t.userId, t.sourceId),
    index('events_user_time').on(t.userId, t.occurredAt),
  ],
);

export const classifications = pgTable('classifications', {
  eventId: integer('event_id')
    .primaryKey()
    .references(() => events.id, { onDelete: 'cascade' }),
  bucket: text('bucket', { enum: ['built', 'fixed', 'helped', 'learned'] }).notNull(),
  confidence: real('confidence').notNull(),
  method: text('method', { enum: ['rule', 'ai'] }).notNull(),
  reason: text('reason').notNull(),
});

export interface SyncCursor {
  phase: 'prs' | 'reviews' | 'issues' | 'commits' | 'done';
  after: string | null;
  /** The window being imported (ISO). Kept so a resumed run imports the same range. */
  from?: string;
  to?: string;
}

export interface SyncCounts {
  prs: number;
  reviews: number;
  issues: number;
  commits: number;
  repos: number;
  /** Records GitHub returned empty or unusable (deleted, no access): skipped. */
  skipped?: number;
}

export const syncRuns = pgTable(
  'sync_runs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    cursor: jsonb('cursor').$type<SyncCursor>().notNull().default({ phase: 'prs', after: null }),
    status: text('status', { enum: ['running', 'done', 'failed'] })
      .notNull()
      .default('running'),
    counts: jsonb('counts')
      .$type<SyncCounts>()
      .notNull()
      .default({ prs: 0, reviews: 0, issues: 0, commits: 0, repos: 0 }),
    error: text('error'),
  },
  (t) => [index('sync_runs_user').on(t.userId, t.startedAt)],
);

export const receipts = pgTable(
  'receipts',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    year: integer('year').notNull(),
    /** The verified draft plus the evidence items it cites. */
    draft: jsonb('draft').notNull(),
    version: integer('version').notNull().default(1),
    generatedAt: timestamp('generated_at', { withTimezone: true }).notNull().defaultNow(),
    writer: text('writer', { enum: ['ai', 'plain'] }).notNull(),
    model: text('model'),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    costEstimate: real('cost_estimate').notNull().default(0),
    evidenceHash: text('evidence_hash').notNull(),
    verificationReport: jsonb('verification_report').$type<VerificationReport>().notNull(),
    editedAt: timestamp('edited_at', { withTimezone: true }),
  },
  (t) => [index('receipts_user_year').on(t.userId, t.year, t.generatedAt)],
);

export const dailyCheckins = pgTable(
  'daily_checkins',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    date: date('date').notNull(),
    keptEventIds: jsonb('kept_event_ids').$type<string[]>().notNull().default([]),
    note: text('note'),
    noteEventId: integer('note_event_id').references(() => events.id, { onDelete: 'set null' }),
  },
  (t) => [uniqueIndex('daily_checkins_user_date').on(t.userId, t.date)],
);

export const usageLedger = pgTable(
  'usage_ledger',
  {
    id: serial('id').primaryKey(),
    date: date('date')
      .notNull()
      .default(sql`CURRENT_DATE`),
    kind: text('kind', { enum: ['ai_draft', 'ai_classify', 'db_compute'] }).notNull(),
    /** Tokens for AI rows, awake minutes for database rows. */
    units: real('units').notNull(),
    estimatedCredits: real('estimated_credits').notNull(),
    /** Not a foreign key: the ledger outlives deleted users. */
    userId: integer('user_id'),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('usage_ledger_date').on(t.date, t.kind)],
);
