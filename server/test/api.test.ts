import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ActionResult, MatchView } from '@campus/shared';
import { neighborsOf } from '@campus/shared';
import { createApp } from '../src/app';
import { migrate, openDatabase, type Database } from '../src/db';
import { seed } from '../src/db/seed';

/* eslint-disable @typescript-eslint/no-explicit-any */
let db: Database, game: Awaited<ReturnType<typeof createApp>>, base: string, n = 0;
const sockets: Socket[] = [];
const call = async (method: string, path: string, token?: string, body?: unknown, cookie?: string) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }), ...(cookie && { cookie }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as any, cookie: r.headers.getSetCookie()[0]?.split(';')[0] };
};
const signup = async () => { const k = `t${++n}`; const r = await call('POST', '/api/auth/register', undefined, { email: `${k}@test.local`, username: `Tester ${k}`, password: 'Passw0rd1', homeUniversityId: 'sust' }); return { token: r.body.token as string, id: r.body.profile.id as string, cookie: r.cookie! }; };
const login = async (email: string, password: string) => (await call('POST', '/api/auth/login', undefined, { email, password })).body.token as string;
const socket = async (token: string) => { const s = connect(base, { auth: { token }, transports: ['websocket'], forceNew: true }); sockets.push(s); await new Promise<void>((ok, no) => { s.on('connect', () => ok()); s.on('connect_error', no); }); return s; };
const emit = <T>(s: Socket, e: string, v?: unknown) => new Promise<T>((ok) => s.emit(e, v, ok));
const until = async (fn: () => Promise<boolean> | boolean, ms = 8000) => { const t = Date.now(); while (!(await fn())) { if (Date.now() - t > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 50)); } };
const act = (s: Socket, matchId: string, action: object, actionId = crypto.randomUUID() as string) => emit<ActionResult>(s, 'match:action', { matchId, actionId, action });

beforeAll(async () => {
  db = await openDatabase();
  if (db.kind === 'postgres') await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(db); await seed(db); await seed(db); // seeding twice must be harmless
  game = await createApp(db);
  await new Promise<void>((r) => game.http.listen(0, r));
  base = `http://localhost:${(game.http.address() as AddressInfo).port}`;
});
afterAll(async () => { sockets.forEach((s) => s.close()); await game.close(); await db.close(); });

describe('accounts', () => {
  it('registers, rejects duplicates and weak passwords, and never returns the hash', async () => {
    const r = await call('POST', '/api/auth/register', undefined, { email: 'a@test.local', username: 'Alpha', password: 'Passw0rd1' });
    expect(r.status).toBe(200); expect(JSON.stringify(r.body)).not.toMatch(/hash|\$2/);
    expect((await call('POST', '/api/auth/register', undefined, { email: 'A@test.local', username: 'Beta', password: 'Passw0rd1' })).body.code).toBe('email_taken');
    expect((await call('POST', '/api/auth/register', undefined, { email: 'b@test.local', username: 'alpha', password: 'Passw0rd1' })).body.code).toBe('name_taken');
    expect((await call('POST', '/api/auth/register', undefined, { email: 'c@test.local', username: 'Gamma', password: 'short' })).status).toBe(400);
    expect((await call('POST', '/api/auth/login', undefined, { email: 'a@test.local', password: 'wrong' })).status).toBe(401);
  });
  it('rotates refresh tokens and detects replay', async () => {
    const u = await signup();
    const a = await call('POST', '/api/auth/refresh', undefined, {}, u.cookie);
    expect(a.status).toBe(200); expect(a.cookie).not.toBe(u.cookie);
    await db.query(`UPDATE refresh_tokens SET used_at=now()-interval '1 hour' WHERE user_id=$1 AND used_at IS NOT NULL`, [u.id]);
    expect((await call('POST', '/api/auth/refresh', undefined, {}, u.cookie)).status).toBe(401);
    expect((await call('POST', '/api/auth/refresh', undefined, {}, a.cookie)).status).toBe(401); // whole family revoked
  });
  it('pays the daily reward once, even when requested in parallel', async () => {
    const u = await signup();
    const rs = await Promise.all([1, 2, 3].map(() => call('POST', '/api/daily', u.token)));
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
  });
  it('never lets the shop overspend', async () => {
    const u = await signup();
    const rs = await Promise.all(Array.from({ length: 5 }, () => call('POST', '/api/shop', u.token, { item: 'coin_crate' })));
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1); // 300 coins, 180 each
    expect((await call('GET', '/api/me', u.token)).body.coins).toBe(120);
  });
});

describe('solo match', () => {
  it('plays, persists, feeds missions, and ignores duplicate requests', async () => {
    const u = await signup(), s = await socket(u.token);
    const { body } = await call('POST', '/api/matches', u.token, { mode: 'campaign', home: 'sust' });
    const { view } = await emit<{ view: MatchView }>(s, 'match:join', body.id);
    expect(view.players[0].home).toBe('sust');
    const t = neighborsOf('sust', view.edges).find((id) => view.campuses[id].owner === null)!;
    const id = crypto.randomUUID();
    const [a, b] = await Promise.all([act(s, body.id, { kind: 'attack', attack: 'student', target: t }, id), act(s, body.id, { kind: 'attack', attack: 'student', target: t }, id)]);
    expect(a.ok).toBe(true); expect(b).toEqual(a);
    await until(async () => (await db.query('SELECT 1 FROM battles WHERE match_id=$1 AND attacker_user_id=$2', [body.id, u.id])).length === 1);
    // Force a capture through the engine state, then check that the progression system saw it.
    const live = (await (game.manager as any).room(body.id)).state; live.campuses[t].hp = 1; live.players[0].priv.cd = {}; live.players[0].priv.energy = 500; live.players[0].priv.coins = 5000;
    await until(async () => { live.campuses[t].hp = Math.min(live.campuses[t].hp, 1); live.players[0].priv.cd = {}; const r = await act(s, body.id, { kind: 'attack', attack: 'student', target: t }); return r.battle?.captured === true || r.code === 'own_campus'; });
    await until(async () => (await call('GET', '/api/missions', u.token)).body.achievements.find((x: any) => x.id === 'beginner').earnedAt !== null);
    const claim = await Promise.all([1, 2].map(() => call('POST', '/api/missions/d-capture/claim', u.token)));
    expect(claim.map((c) => c.status).sort()).toEqual([200, 409]);
    expect((await call('GET', '/api/leaderboard?board=captures', u.token)).body.me.value).toBeGreaterThanOrEqual(1);
    const row = await db.one('SELECT state FROM matches WHERE id=$1', [body.id]);
    expect(row.state.campuses[t].owner).toBe(0);
  });
  it('blocks outsiders, unearned items, locked chapters, and logs tampering', async () => {
    const u = await signup(), other = await signup(), s = await socket(u.token), o = await socket(other.token);
    const { body } = await call('POST', '/api/matches', u.token, { mode: 'ai', home: 'sust', scope: { kind: 'division', division: 'Sylhet' } });
    await emit(s, 'match:join', body.id);
    expect(await emit(o, 'match:join', body.id)).toMatchObject({ ok: false });
    expect((await act(o, body.id, { kind: 'attack', attack: 'cyber', target: 'sylau' })).code).toBe('not_in_match');
    expect((await act(s, body.id, { kind: 'item', item: 'cooldown_chip' })).code).toBe('no_item');
    expect((await act(s, body.id, { kind: 'attack', attack: 'cyber', target: 'sylau', damage: 9999, chance: 1 })).battle?.damage ?? 0).toBeLessThan(200);
    expect((await call('POST', '/api/matches', u.token, { mode: 'campaign', stage: 5 })).status).toBe(403);
    for (let i = 0; i < 11; i++) await act(s, body.id, { kind: 'upgrade', upgrade: 'tech', target: 'du' });
    await until(async () => (await db.query(`SELECT 1 FROM suspicious_events WHERE user_id=$1 AND kind='invalid_actions'`, [u.id])).length === 1);
    const burst = await Promise.all(Array.from({ length: 30 }, () => act(s, body.id, { kind: 'upgrade', upgrade: 'tech', target: 'du' })));
    expect(burst.some((r) => r.code === 'rate_limited')).toBe(true);
  });
});

describe('multiplayer', () => {
  it('pairs two players, syncs actions live, and settles ratings when one leaves', async () => {
    const [a, b] = [await signup(), await signup()], [sa, sb] = [await socket(a.token), await socket(b.token)];
    const found = [sa, sb].map((s) => new Promise<string>((ok) => s.on('lobby:matched', (m: { matchId: string }) => ok(m.matchId))));
    const q = { size: 2, scope: { kind: 'division', division: 'Sylhet' }, home: 'sust', fillAi: false };
    await emit(sa, 'lobby:queue', q); await emit(sb, 'lobby:queue', q);
    const [m1, m2] = await Promise.all(found);
    expect(m1).toBe(m2);
    const { view } = await emit<{ view: MatchView }>(sa, 'match:join', m1); await emit(sb, 'match:join', m1);
    expect(view.players[0].home).not.toBe(view.players[1].home);
    const me = view.slot, t = neighborsOf(view.players[me].home, view.edges).find((id) => view.campuses[id].owner === null)!;
    const seen = new Promise<any>((ok) => sb.on('match:patch', (p: any) => p.battles.length && ok(p.battles[0])));
    await act(sa, m1, { kind: 'attack', attack: 'cyber', target: t });
    expect(await seen).toMatchObject({ to: t, attacker: me });
    const reward = new Promise<any>((ok) => sa.on('match:reward', ok));
    await call('POST', `/api/matches/${m1}/forfeit`, b.token);
    expect(await reward).toMatchObject({ won: true, ratingChange: 16 });
    expect((await call('GET', '/api/me', b.token)).body.rating).toBe(984);
  });
  it('runs private rooms by code', async () => {
    const [a, b] = [await signup(), await signup()], [sa, sb] = [await socket(a.token), await socket(b.token)];
    const c = await emit<any>(sa, 'lobby:create', { size: 3, scope: { kind: 'major' }, home: 'sust', fillAi: true, difficulty: 'easy' });
    expect((await emit<any>(sb, 'lobby:join', { code: 'ZZZZZ' })).ok).toBe(false);
    expect((await emit<any>(sb, 'lobby:join', { code: c.state.code.toLowerCase() })).state.members).toHaveLength(2);
    expect((await emit<any>(sb, 'lobby:start')).ok).toBe(false);
    const matched = new Promise<any>((ok) => sb.on('lobby:matched', ok));
    expect((await emit<any>(sa, 'lobby:start')).ok).toBe(true);
    const { matchId } = await matched;
    expect((await emit<any>(sb, 'match:join', matchId)).view.players).toHaveLength(3);
  });
  it('pays no win bonus for a walkover and never rates private rooms', async () => {
    const [a, b] = [await signup(), await signup()], [sa, sb] = [await socket(a.token), await socket(b.token)];
    const c = await emit<any>(sa, 'lobby:create', { size: 2, scope: { kind: 'major' }, home: 'sust', fillAi: false, difficulty: 'easy' });
    await emit(sb, 'lobby:join', { code: c.state.code });
    const matched = new Promise<any>((ok) => sa.on('lobby:matched', ok)); await emit(sa, 'lobby:start');
    const { matchId } = await matched; await emit(sa, 'match:join', matchId); await emit(sb, 'match:join', matchId);
    const reward = new Promise<any>((ok) => sa.on('match:reward', ok));
    await call('POST', `/api/matches/${matchId}/forfeit`, b.token);
    const r = await reward;
    expect(r).toMatchObject({ won: true, ratingChange: null }); expect(r.reward.energy).toBe(0);
    const missions = (await call('GET', '/api/missions', a.token)).body;
    expect(missions.missions.find((m: any) => m.id === 'w-wins').progress).toBe(0);
    expect((await call('GET', '/api/me', b.token)).body.rating).toBe(1000);
  });
});

describe('admin', () => {
  it('is closed to players and manages campuses, balance and accounts', async () => {
    const p = await signup(), admin = await login('admin@campusattack.local', 'Admin#2025');
    expect((await call('GET', '/api/admin/overview', p.token)).status).toBe(403);
    expect((await call('GET', '/api/admin/overview')).status).toBe(401);
    expect((await call('GET', '/api/admin/overview', admin)).body.universities).toBeGreaterThan(130);
    const u = { id: 'test-u', name: 'Test University', short: 'TEST', type: 'private', division: 'Sylhet', district: 'Sylhet', lat: 24.95, lng: 91.87, scale: 1 };
    expect((await call('POST', '/api/admin/universities', admin, { ...u, lat: 23.7, lng: 90.4 })).body.code).toBe('mismatch');
    expect((await call('POST', '/api/admin/universities', admin, { ...u, lat: 21, lng: 88 })).body.code).toBe('outside');
    expect((await call('POST', '/api/admin/universities', admin, u)).status).toBe(200);
    const m = await call('POST', '/api/matches', p.token, { mode: 'ai', home: 'test-u', scope: { kind: 'division', division: 'Sylhet' } });
    expect((await call('GET', `/api/matches/${m.body.id}`, p.token)).body.players[0].home).toBe('test-u'); // playable with no engine change
    expect((await call('DELETE', '/api/admin/universities/test-u', admin)).body.retired).toBe(true);
    expect((await call('GET', '/api/bootstrap')).body.universities.some((x: any) => x.id === 'test-u')).toBe(false);
    expect((await call('PUT', '/api/admin/config/attacks/cyber', admin, { power: 120 })).body.power).toBe(120);
    expect((await call('PUT', '/api/admin/config/attacks/cyber', admin, { success: 4 })).status).toBe(400);
    expect((await call('GET', '/api/bootstrap')).body.config.attacks.cyber.power).toBe(120);
    await call('DELETE', '/api/admin/config/attacks', admin);
    expect((await call('GET', '/api/bootstrap')).body.config.attacks.cyber.power).toBe(90);
    await call('DELETE', '/api/admin/missions/d-upgrade', admin); await call('DELETE', '/api/admin/universities/bandarban', admin);
    await seed(db); // a restart must not bring back what an admin deleted
    const left = (await call('GET', '/api/admin/config', admin)).body.missions.map((x: any) => x.id);
    expect(left).toContain('d-battles'); expect(left).not.toContain('d-upgrade');
    expect((await call('GET', '/api/admin/universities', admin)).body.some((x: any) => x.id === 'bandarban')).toBe(false);
    const s = await socket(p.token), gone = new Promise((ok) => s.on('disconnect', ok));
    expect((await call('PATCH', `/api/admin/players/${p.id}`, admin, { status: 'banned' })).status).toBe(200);
    await gone;
    expect([401, 403]).toContain((await call('GET', '/api/me', p.token)).status);
  });
});
