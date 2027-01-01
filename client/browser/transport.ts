/*
 * The browser edition's "server". It runs the real route, match, AI and progress code from server/src on an
 * embedded PostgreSQL, all inside this page. Nothing is sent anywhere; progress is kept in this browser.
 */
import { PGlite } from '@electric-sql/pglite';
import wasmUrl from '@electric-sql/pglite/dist/pglite.wasm?url';
import initUrl from '@electric-sql/pglite/dist/initdb.wasm?url';
import dataUrl from 'virtual:postgres-files';
import type { Server } from 'socket.io';
import { applyMigrations, fromPglite, PGLITE_PARSERS, type Database } from '../../server/src/db/core';
import { seed } from '../../server/src/db/seed';
import { Lobby } from '../../server/src/game/lobby';
import { MatchManager } from '../../server/src/game/manager';
import { GameStore } from '../../server/src/game/store';
import { errorHandler } from '../../server/src/lib/http';
import { authRoutes } from '../../server/src/routes/auth';
import { gameRoutes } from '../../server/src/routes/game';
import { attachSockets } from '../../server/src/sockets';
import { store as local } from '../src/lib/storage';
import { dispatch, type BrowserRouter } from './shims/express';
import { server } from './shims/io';

const migrations = Object.entries(import.meta.glob<string>('../../server/src/db/migrations/*.sql', { query: '?raw', import: 'default', eager: true })).map(([p, sql]) => ({ name: p.split('/').pop()!, sql }));
const SIZES = [__PG_SIZES__.wasm, __PG_SIZES__.init, __PG_SIZES__.data], TOTAL = SIZES.reduce((a, b) => a + b, 0);

let onProgress: (pct: number) => void = () => undefined;
export const watchProgress = (f: (pct: number) => void) => { onProgress = f; };
/** False when this browser refuses storage, for example in some private windows. */
export let saves = true;

async function download(urls: string[]) {
  let got = 0;
  return Promise.all(urls.map(async (u) => {
    const r = await fetch(u);
    if (!r.ok || !r.body) throw new Error(`Could not load ${u}`);
    const parts: BlobPart[] = [], reader = r.body.getReader();
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value as BlobPart); got += value.length; onProgress(Math.min(99, Math.round((got / TOTAL) * 100))); }
    return new Blob(parts);
  }));
}

/**
 * Copies the database files to IndexedDB shortly after each change, and only while no query runs. PGlite's own
 * background copy can overlap a query; if that query removes a file, the copy fails and the save is lost.
 */
function keepSaved(lite: PGlite) {
  const copy = (lite as unknown as { fs: { syncToFs(): Promise<void> } }).fs;
  let dirty = false, running = false, timer: ReturnType<typeof setTimeout> | undefined;
  const flush = async () => {
    clearTimeout(timer); timer = undefined;
    if (running || !dirty) return;
    running = true; dirty = false;
    try { await lite.runExclusive(() => copy.syncToFs()); } catch (e) { console.error('[browser edition] save failed, trying again:', e); dirty = true; }
    running = false;
    if (dirty) later();
  };
  const later = () => { timer ??= setTimeout(() => void flush(), 250); };
  lite.syncToFs = async () => { dirty = true; later(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) void flush(); });
  addEventListener('pagehide', () => void flush());
  dirty = true; later();
}

async function open(): Promise<Database> {
  const [wasm, init, files] = await download([wasmUrl, initUrl, dataUrl]);
  const [pgliteWasmModule, initdbWasmModule] = await Promise.all([wasm, init].map(async (b) => WebAssembly.compile(await b.arrayBuffer())));
  const packed = atob((JSON.parse(await files.text()) as { data: string }).data), bytes = new Uint8Array(packed.length);
  for (let i = 0; i < packed.length; i++) bytes[i] = packed.charCodeAt(i);
  const fsBundle = new Blob([bytes]);
  const base = { pgliteWasmModule, initdbWasmModule, fsBundle, parsers: PGLITE_PARSERS };
  onProgress(100);
  try {
    await new Promise<void>((ok, no) => { const q = indexedDB.open('ca-probe'); q.onsuccess = () => { q.result.close(); indexedDB.deleteDatabase('ca-probe'); ok(); }; q.onerror = () => no(q.error); });
    const lite = await PGlite.create({ ...base, dataDir: 'idb://campus-attack' });
    keepSaved(lite);
    return fromPglite(lite);
  } catch (e) {
    console.warn('[browser edition] progress will not be saved:', e);
    saves = false;
    return fromPglite(await PGlite.create(base));
  }
}

/** Two open tabs would overwrite each other's saved files, so one tab holds the game. A reload gets a moment to hand over. */
async function claimTab() {
  if (!navigator.locks) return;
  await new Promise<void>((ok, no) => {
    navigator.locks.request('campus-attack', { signal: AbortSignal.timeout(3000) }, () => { ok(); return new Promise(() => undefined); })
      .catch((e: Error) => (e.name === 'SecurityError' ? ok() : no(new Error('Campus Attack is already open in another tab. Close that tab, then try again.'))));
  });
}

async function start() {
  await claimTab();
  const db = await open();
  await applyMigrations(db, migrations);
  await seed(db);
  const game = new GameStore(db);
  await game.load();
  const io = server as unknown as Server, manager = new MatchManager(db, game, io), lobby = new Lobby(io, manager);
  attachSockets(io, db, manager, lobby);
  return [['/auth', authRoutes(db)], ['', gameRoutes(db, game, manager)]] as unknown as [string, BrowserRouter][];
}

let ready: ReturnType<typeof start> | null = null;
const jar = { get: () => JSON.parse(local.get('ca-session') ?? '{}') as Record<string, string>, set: (k: string, v: string) => local.set('ca-session', JSON.stringify({ ...jar.get(), [k]: v })), clear: (k: string) => { const c = jar.get(); delete c[k]; local.set('ca-session', JSON.stringify(c)); } };

/** Same contract as the network version in src/lib/transport.ts. */
export async function request(method: string, path: string, body: unknown, token: string | null): Promise<{ status: number; data: any }> { // eslint-disable-line @typescript-eslint/no-explicit-any
  ready ??= start();
  const routers = await ready.catch((e) => { ready = null; console.error(e); throw e; }), url = new URL(path, 'http://local');
  for (const [prefix, router] of routers) {
    if (!url.pathname.startsWith(`${prefix}/`)) continue;
    const req = { method, body: body === undefined ? {} : JSON.parse(JSON.stringify(body)), query: Object.fromEntries(url.searchParams), params: {}, cookies: jar.get(), headers: { authorization: token ? `Bearer ${token}` : undefined } };
    const r = await dispatch(router, method, url.pathname.slice(prefix.length), req, jar, errorHandler as never);
    if (r) return { status: r.status, data: r.body };
  }
  return { status: 404, data: { error: 'Not found', code: 'not_found' } };
}
