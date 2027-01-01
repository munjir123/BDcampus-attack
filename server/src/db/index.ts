import { PGlite } from '@electric-sql/pglite';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import pg from 'pg';
import { env } from '../lib/env';
import { SERVER_ROOT } from '../lib/paths';
import { applyMigrations, fromPglite, PGLITE_PARSERS, wrap, type Database } from './core';

export type { Database, Db } from './core';

/* eslint-disable @typescript-eslint/no-explicit-any */
// node-postgres returns BIGINT and NUMERIC as strings by default.
for (const [oid, parse] of Object.entries(PGLITE_PARSERS)) pg.types.setTypeParser(Number(oid), parse as (v: string) => unknown);

/** PostgreSQL when DATABASE_URL is set, otherwise an embedded PostgreSQL (PGlite). Same SQL for both. */
export async function openDatabase(url = env.databaseUrl, dir = env.dataDir): Promise<Database> {
  if (url) {
    const pool = new pg.Pool({ connectionString: url, max: 12 });
    return {
      kind: 'postgres', ...wrap((s, p) => pool.query(s, p as any[])),
      exec: async (s) => { await pool.query(s); },
      close: () => pool.end(),
      async tx(fn) {
        const c = await pool.connect();
        try { await c.query('BEGIN'); const r = await fn(wrap((s, p) => c.query(s, p as any[]))); await c.query('COMMIT'); return r; }
        catch (err) { await c.query('ROLLBACK'); throw err; } finally { c.release(); }
      },
    };
  }
  if (dir) mkdirSync(dir, { recursive: true });
  return fromPglite(await PGlite.create({ dataDir: dir ?? undefined, parsers: PGLITE_PARSERS }));
}

/** Applies every file in src/db/migrations that has not run yet. */
export function migrate(db: Database): Promise<string[]> {
  const dir = resolve(SERVER_ROOT, 'src/db/migrations');
  return applyMigrations(db, readdirSync(dir).filter((f) => f.endsWith('.sql')).map((name) => ({ name, sql: readFileSync(resolve(dir, name), 'utf8') })));
}
