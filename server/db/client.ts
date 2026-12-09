// One Drizzle database for every environment:
// - production: Netlify Database over node-postgres, with short-lived idle
//   connections so the database can go to sleep;
// - local dev and tests: PGlite (embedded Postgres), so they cost nothing.
// Every query is timed by the DbMeter, which estimates database compute.
import path from 'node:path';
import fs from 'node:fs';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { DbMeter } from '../../shared/caps.ts';
import * as schema from './schema.ts';

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export const meter = new DbMeter();

const MIGRATIONS = path.resolve(import.meta.dirname, '../../netlify/database/migrations');

let current: { db: Db; close: () => Promise<void>; kind: 'netlify' | 'pglite' } | null = null;
let opening: Promise<Db> | null = null;

export function isProductionDb(): boolean {
  return (
    !!process.env.NETLIFY_DB_URL && process.env.NETLIFY_DEV !== 'true' && process.env.DB_DRIVER !== 'pglite'
  );
}

/** Applies checked-in migrations to a PGlite database, in order, once each. */
export async function applyMigrations(
  exec: (sql: string) => Promise<unknown>,
  query: (sql: string) => Promise<{ rows: unknown[] }>,
) {
  await exec(
    'CREATE TABLE IF NOT EXISTS _local_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())',
  );
  const done = new Set(
    ((await query('SELECT name FROM _local_migrations')).rows as { name: string }[]).map((r) => r.name),
  );
  const dirs = fs
    .readdirSync(MIGRATIONS)
    .filter((d) => /^\d+_[a-z0-9_-]+$/.test(d))
    .sort();
  for (const d of dirs) {
    if (done.has(d)) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS, d, 'migration.sql'), 'utf8');
    for (const stmt of sql.split('--> statement-breakpoint')) if (stmt.trim()) await exec(stmt);
    await exec(`INSERT INTO _local_migrations (name) VALUES ('${d.replace(/'/g, "''")}')`);
  }
}

async function openPglite(dataDir?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  if (dataDir) fs.mkdirSync(path.dirname(dataDir), { recursive: true });
  const client = new PGlite(dataDir);
  await applyMigrations(
    (s) => client.exec(s),
    (s) => client.query(s),
  );
  const db = drizzle({ client, schema }) as unknown as Db;
  current = { db, close: () => client.close(), kind: 'pglite' };
  return db;
}

async function openNetlify(): Promise<Db> {
  const { getConnectionString } = await import('@netlify/database');
  const pool = new pg.Pool({
    connectionString: getConnectionString(),
    max: 4,
    // Close idle connections quickly so nothing holds the database awake.
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 15_000,
  });
  const query = pool.query.bind(pool) as (...args: unknown[]) => Promise<unknown>;
  (pool as unknown as { query: typeof query }).query = async (...args: unknown[]) => {
    const start = Date.now();
    try {
      return await query(...args);
    } finally {
      meter.record(start, Date.now());
    }
  };
  pool.on('connect', (client) => {
    const q = client.query.bind(client) as (...args: unknown[]) => Promise<unknown>;
    (client as unknown as { query: typeof q }).query = async (...args: unknown[]) => {
      const start = Date.now();
      try {
        return await q(...args);
      } finally {
        meter.record(start, Date.now());
      }
    };
  });
  pool.on('error', (err) => console.error('[db] pool error', err.message));
  const db = drizzlePg({ client: pool, schema });
  current = { db, close: () => pool.end(), kind: 'netlify' };
  return db;
}

export function getDb(): Promise<Db> {
  if (current) return Promise.resolve(current.db);
  opening ??= (
    isProductionDb()
      ? openNetlify()
      : openPglite(
          process.env.VITEST ? undefined : (process.env.PGLITE_DIR ?? path.resolve('.dev-data/pglite')),
        )
  ).finally(() => {
    opening = null;
  });
  return opening;
}

/** A fresh in-memory database for a test. */
export async function testDb(): Promise<Db> {
  current = null;
  return openPglite();
}

export async function closeDb() {
  const c = current;
  current = null;
  await c?.close();
}
