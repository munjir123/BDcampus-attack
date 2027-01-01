import type { PGlite } from '@electric-sql/pglite';
import type { University } from '@campus/shared';

/* Everything here runs in Node and in the browser edition alike, so it must not import Node modules. */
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

export const wrap = (run: (sql: string, params: unknown[]) => Promise<{ rows: any[] }>): Db => ({
  query: async (sql, params = []) => (await run(sql, params)).rows,
  one: async (sql, params = []) => (await run(sql, params)).rows[0] ?? null,
});

/** BIGINT, NUMERIC and DATE: every value in this game fits a JS number, and dates stay text. */
export const PGLITE_PARSERS = { 20: Number, 1700: Number, 1082: (v: string) => v };
export const fromPglite = (lite: PGlite): Database => ({
  kind: 'pglite', ...wrap((s, p) => lite.query(s, p as any[])),
  exec: async (s) => { await lite.exec(s); }, close: () => lite.close(),
  tx: (fn) => lite.transaction((t) => fn(wrap((s, p) => t.query(s, p as any[])))) as Promise<any>,
});

/** Applies every migration that has not run yet, in name order. */
export async function applyMigrations(db: Database, files: { name: string; sql: string }[]): Promise<string[]> {
  await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const done = new Set((await db.query<{ name: string }>('SELECT name FROM schema_migrations')).map((r) => r.name)), ran: string[] = [];
  for (const f of [...files].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (done.has(f.name)) continue;
    await db.exec(`BEGIN;\n${f.sql}\nINSERT INTO schema_migrations (name) VALUES ('${f.name}');\nCOMMIT;`);
    ran.push(f.name);
  }
  return ran;
}

/** Parses the seed CSV. Fields never contain commas, so no quoting rules are needed. */
export function parseUniversities(csv: string): University[] {
  const [head, ...rows] = csv.trim().split(/\r?\n/), cols = head.split(',');
  return rows.map((r) => {
    const v = r.split(',');
    if (v.length !== cols.length) throw new Error(`Bad row in universities.csv: ${r}`);
    const o = Object.fromEntries(cols.map((c, i) => [c, v[i]]));
    return { ...o, lat: Number(o.lat), lng: Number(o.lng), scale: Number(o.scale), active: true } as unknown as University;
  });
}
