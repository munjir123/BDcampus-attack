import { PGlite } from '@electric-sql/pglite';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import pg from 'pg';
import { env } from '../lib/env';
import { SERVER_ROOT } from '../lib/paths';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Db {
  query<T = any>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T = any>(sql: string, params?: unknown[]): Promise<T | null>;
}
export interface Database extends Db {
  kind: 'postgres' | 'pglite';
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

const wrap = (run: (sql: string, params: unknown[]) => Promise<{ rows: any[] }>): Db => ({
  query: async (sql, params = []) => (await run(sql, params)).rows,
  one: async (sql, params = []) => (await run(sql, params)).rows[0] ?? null,
});

// BIGINT and NUMERIC come back as strings from node-postgres; every value here fits a JS number.
pg.types.setTypeParser(20, Number);
pg.types.setTypeParser(1700, Number);
pg.types.setTypeParser(1082, (v) => v);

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
  const lite = await PGlite.create({ dataDir: dir ?? undefined, parsers: { 20: Number, 1700: Number, 1082: (v: string) => v } });
  return {
    kind: 'pglite', ...wrap((s, p) => lite.query(s, p as any[])),
    exec: async (s) => { await lite.exec(s); }, close: () => lite.close(),
    tx: (fn) => lite.transaction((t) => fn(wrap((s, p) => t.query(s, p as any[])))) as Promise<any>,
  };
}

/** Applies every migration in src/db/migrations that has not run yet, in file order. */
export async function migrate(db: Database): Promise<string[]> {
  await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const done = new Set((await db.query<{ name: string }>('SELECT name FROM schema_migrations')).map((r) => r.name));
  const dir = resolve(SERVER_ROOT, 'src/db/migrations'), ran: string[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    await db.exec(`BEGIN;\n${readFileSync(resolve(dir, f), 'utf8')}\nINSERT INTO schema_migrations (name) VALUES ('${f}');\nCOMMIT;`);
    ran.push(f);
  }
  return ran;
}
