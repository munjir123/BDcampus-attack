import { Router } from 'express';
import { z } from 'zod';
import { ATTACK_IDS, DEFENSE_IDS, DIVISIONS, inGeometry, ITEMS, MISSION_METRICS, UNIVERSITY_TYPES } from '@campus/shared';
import districts from '../../../shared/geo/districts.json' with { type: 'json' };
import type { Database } from '../db';
import type { MatchManager } from '../game/manager';
import { notify } from '../game/progress';
import type { GameStore } from '../game/store';
import { requireAdmin, requireUser } from '../lib/auth';
import { HttpError, parse, wrap } from '../lib/http';
import { leaderboard } from './game';

type Feature = { properties: { name: string; division: string }; geometry: { type: string; coordinates: unknown } };
const locate = (lng: number, lat: number) => (districts as unknown as { features: Feature[] }).features.find((f) => inGeometry(lng, lat, f.geometry))?.properties ?? null;

const university = z.object({
  id: z.string().regex(/^[a-z0-9-]{2,40}$/, 'Use lowercase letters, numbers and dashes'), name: z.string().trim().min(3).max(140), short: z.string().trim().min(1).max(12),
  type: z.enum(UNIVERSITY_TYPES), division: z.enum(DIVISIONS), district: z.string().trim().min(2).max(40), locality: z.string().trim().max(80).default(''),
  lat: z.number().min(20.3).max(26.8), lng: z.number().min(87.9).max(92.8), scale: z.union([z.literal(1), z.literal(2), z.literal(3)]), aka: z.string().trim().max(200).default(''), active: z.boolean().default(true),
});
const cost = z.object({ coins: z.number().min(0).max(5000), energy: z.number().min(0).max(1000), research: z.number().min(0).max(5000) });
const attackCfg = z.object({ power: z.number().min(1).max(3000), success: z.number().min(0.05).max(1), cost, cooldown: z.number().min(1).max(1200), pierce: z.number().min(0).max(1), canCapture: z.boolean(), enabled: z.boolean() }).partial();
const defenseCfg = z.object({ cost, duration: z.number().min(1).max(1200), cooldown: z.number().min(1).max(1200), absorb: z.number().min(0).max(5000), resist: z.partialRecord(z.enum(ATTACK_IDS), z.number().min(0).max(0.8)), enabled: z.boolean() }).partial();
const economyCfg = z.object({
  startCoins: z.number().min(0).max(1e5), startEnergy: z.number().min(0).max(1e4), startResearch: z.number().min(0).max(1e5), baseEnergyPerMin: z.number().min(1).max(5000), energyCapBase: z.number().min(20).max(1e4), energyCapPerCampus: z.number().min(0).max(500),
  logisticsPerCampus: z.number().min(0).max(0.5), regenPctPerSec: z.number().min(0).max(10), regenDelay: z.number().min(0).max(300), captureGrace: z.number().min(0).max(300), maxItemsPerMatch: z.number().int().min(0).max(20),
}).partial();
const n0 = z.number().int().min(0).max(100000);
const mission = z.object({
  id: z.string().regex(/^[a-z0-9-]{2,40}$/, 'Use lowercase letters, numbers and dashes'), title: z.string().trim().min(2).max(60), description: z.string().trim().min(2).max(160), period: z.enum(['daily', 'weekly']),
  metric: z.enum(MISSION_METRICS), op: z.enum(['add', 'max']), target: z.number().int().min(1).max(100000), reward: z.object({ coins: n0, energy: n0, research: n0, reputation: n0, xp: n0, items: z.record(z.string().refine((k) => k in ITEMS, 'Unknown item'), z.number().int().min(1).max(10)) }).partial(), active: z.boolean(),
});

export function adminRoutes(db: Database, store: GameStore, manager: MatchManager) {
  const r = Router();
  r.use(requireUser(db), requireAdmin);
  const forget = (id: string) => db.query('INSERT INTO removed_seeds (id) VALUES ($1) ON CONFLICT DO NOTHING', [id]);
  const audit = (admin: string, action: string, detail: object) => db.query('INSERT INTO admin_audit (admin_id,action,detail) VALUES ($1,$2,$3)', [admin, action, JSON.stringify(detail)]);

  r.get('/overview', wrap(async () => ({
    ...(await db.one(`SELECT (SELECT count(*)::int FROM users) AS players, (SELECT count(*)::int FROM users WHERE last_seen > now()-interval '1 day') AS "activeToday", (SELECT count(*)::int FROM matches) AS matches,
      (SELECT count(*)::int FROM matches WHERE status='active') AS "activeMatches", (SELECT count(*)::int FROM battles) AS battles, (SELECT count(*)::int FROM battles WHERE created_at > now()-interval '1 day') AS "battlesToday",
      (SELECT count(*)::int FROM universities WHERE active) AS universities, (SELECT count(*)::int FROM suspicious_events WHERE NOT reviewed) AS flags`)),
    engine: manager.stats, database: db.kind,
    attacks: await db.query('SELECT attack_type AS type, count(*)::int AS uses, round(avg(success::int)*100)::int AS "hitRate", count(*) FILTER (WHERE captured)::int AS captures, round(avg(damage))::int AS damage FROM battles GROUP BY 1 ORDER BY 2 DESC'),
    audit: await db.query('SELECT a.id, a.action, a.detail, a.created_at AS "createdAt", u.username FROM admin_audit a LEFT JOIN users u ON u.id=a.admin_id ORDER BY a.id DESC LIMIT 15'),
  })));

  // Universities
  r.get('/universities', wrap(() => db.query('SELECT id,name,short,type,division,district,locality,lat,lng,scale,aka,active FROM universities ORDER BY name')));
  r.get('/locate', wrap(async (req) => { const v = parse(z.object({ lat: z.coerce.number(), lng: z.coerce.number() }), req.query); return { place: locate(v.lng, v.lat) }; }));
  const checkPlace = (u: z.infer<typeof university>) => {
    const p = locate(u.lng, u.lat);
    if (!p) throw new HttpError(400, 'outside', 'Those coordinates are outside Bangladesh.');
    if (p.division !== u.division || p.name !== u.district) throw new HttpError(400, 'mismatch', `Those coordinates are in ${p.name}, ${p.division} Division. Correct the district or move the marker.`);
  };
  r.post('/universities', wrap(async (req) => {
    const u = parse(university, req.body); checkPlace(u);
    const ok = await db.one('INSERT INTO universities (id,name,short,type,division,district,locality,lat,lng,scale,aka,active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (id) DO NOTHING RETURNING id', [u.id, u.name, u.short, u.type, u.division, u.district, u.locality, u.lat, u.lng, u.scale, u.aka, u.active]);
    if (!ok) throw new HttpError(409, 'exists', 'A university with this ID already exists.');
    await audit(req.user!.id, 'university.add', { id: u.id }); await store.load(); return ok;
  }));
  r.put('/universities/:id', wrap(async (req) => {
    const u = parse(university, { ...req.body, id: req.params.id }); checkPlace(u);
    const ok = await db.one('UPDATE universities SET name=$2,short=$3,type=$4,division=$5,district=$6,locality=$7,lat=$8,lng=$9,scale=$10,aka=$11,active=$12,updated_at=now() WHERE id=$1 RETURNING id', [u.id, u.name, u.short, u.type, u.division, u.district, u.locality, u.lat, u.lng, u.scale, u.aka, u.active]);
    if (!ok) throw new HttpError(404, 'not_found', 'University not found.');
    await audit(req.user!.id, 'university.edit', { id: u.id }); await store.load(); return ok;
  }));
  /** Campuses that appear in match history are retired instead of erased, so old battles still resolve. */
  r.delete('/universities/:id', wrap(async (req) => {
    const id = String(req.params.id);
    const used = await db.one(`SELECT 1 AS x FROM matches WHERE state->'campuses' ? $1 LIMIT 1`, [id]);
    const row = used ? await db.one('UPDATE universities SET active=false WHERE id=$1 RETURNING id', [id]) : await db.one('DELETE FROM universities WHERE id=$1 RETURNING id', [id]);
    if (!row) throw new HttpError(404, 'not_found', 'University not found.');
    if (!used) await forget(`university:${id}`);
    await audit(req.user!.id, used ? 'university.retire' : 'university.delete', { id }); await store.load();
    return { retired: !!used };
  }));

  // Players and resources
  r.get('/players', wrap((req) => db.query(
    `SELECT u.id,u.username,u.email,u.role,u.status,u.xp,u.coins,u.energy,u.research,u.reputation,u.rating,u.leaderboard_hidden AS "hidden",u.created_at AS "createdAt",u.last_seen AS "lastSeen",
      (SELECT count(*)::int FROM match_players p WHERE p.user_id=u.id) AS matches, (SELECT count(*)::int FROM suspicious_events s WHERE s.user_id=u.id) AS flags
     FROM users u WHERE $1='' OR u.username ILIKE '%'||$1||'%' OR u.email ILIKE '%'||$1||'%' ORDER BY u.last_seen DESC LIMIT 100`, [String(req.query.q ?? '').slice(0, 60)])));
  r.patch('/players/:id', wrap(async (req) => {
    const v = parse(z.object({ status: z.enum(['active', 'banned']), role: z.enum(['player', 'admin']), hidden: z.boolean(), coins: n0, energy: n0, research: n0, reputation: n0, xp: z.number().int().min(0).max(1e7) }).partial(), req.body), id = parse(z.uuid(), req.params.id);
    if (id === req.user!.id && (v.status === 'banned' || v.role === 'player')) throw new HttpError(400, 'self', 'You cannot suspend or demote your own account.');
    const row = await db.one(
      `UPDATE users SET status=COALESCE($2,status), role=COALESCE($3,role), leaderboard_hidden=COALESCE($4,leaderboard_hidden), coins=COALESCE($5,coins), energy=COALESCE($6,energy), research=COALESCE($7,research), reputation=COALESCE($8,reputation), xp=COALESCE($9,xp),
        token_version=token_version + CASE WHEN $2='banned' THEN 1 ELSE 0 END WHERE id=$1 RETURNING id`,
      [id, v.status ?? null, v.role ?? null, v.hidden ?? null, v.coins ?? null, v.energy ?? null, v.research ?? null, v.reputation ?? null, v.xp ?? null]);
    if (!row) throw new HttpError(404, 'not_found', 'Player not found.');
    if (v.status === 'banned') { await db.query('DELETE FROM refresh_tokens WHERE user_id=$1', [id]); manager.kick(id); }
    await audit(req.user!.id, 'player.edit', { id, ...v });
    if (v.coins !== undefined || v.energy !== undefined || v.research !== undefined) await notify(db, id, { kind: 'info', title: 'Vault updated', body: 'An administrator adjusted your resources' });
    return row;
  }));

  // Configuration
  r.get('/config', wrap(async () => ({ config: store.config, missions: await db.query('SELECT * FROM missions ORDER BY period, id'), metrics: MISSION_METRICS })));
  const merge = async (key: string, patch: object) => {
    await db.query('INSERT INTO game_config (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2, updated_at=now()', [key, JSON.stringify(patch)]);
    await store.load();
  };
  const current = async (key: string) => (await db.one<{ value: Record<string, object> }>('SELECT value FROM game_config WHERE key=$1', [key]))?.value ?? {};
  r.put('/config/attacks/:id', wrap(async (req) => {
    const id = parse(z.enum(ATTACK_IDS), req.params.id), v = parse(attackCfg, req.body), all = await current('attacks');
    await merge('attacks', { ...all, [id]: { ...all[id], ...v } }); await audit(req.user!.id, 'attack.edit', { id, ...v }); return store.config.attacks[id];
  }));
  r.put('/config/defenses/:id', wrap(async (req) => {
    const id = parse(z.enum(DEFENSE_IDS), req.params.id), v = parse(defenseCfg, req.body), all = await current('defenses');
    await merge('defenses', { ...all, [id]: { ...all[id], ...v } }); await audit(req.user!.id, 'defense.edit', { id, ...v }); return store.config.defenses[id];
  }));
  r.put('/config/economy', wrap(async (req) => { const v = parse(economyCfg, req.body); await merge('economy', { ...(await current('economy')), ...v }); await audit(req.user!.id, 'economy.edit', v); return store.config.economy; }));
  r.delete('/config/:key', wrap(async (req) => { const key = parse(z.enum(['attacks', 'defenses', 'economy']), req.params.key); await db.query('DELETE FROM game_config WHERE key=$1', [key]); await store.load(); await audit(req.user!.id, 'config.reset', { key }); }));

  r.put('/missions/:id', wrap(async (req) => {
    const m = parse(mission, { ...req.body, id: req.params.id });
    await db.query(`INSERT INTO missions (id,title,description,period,metric,op,target,reward,active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT (id) DO UPDATE SET title=$2,description=$3,period=$4,metric=$5,op=$6,target=$7,reward=$8,active=$9`, [m.id, m.title, m.description, m.period, m.metric, m.op, m.target, JSON.stringify(m.reward), m.active]);
    await audit(req.user!.id, 'mission.save', { id: m.id }); return m;
  }));
  r.delete('/missions/:id', wrap(async (req) => { await db.query('DELETE FROM missions WHERE id=$1', [req.params.id]); await forget(`mission:${req.params.id}`); await audit(req.user!.id, 'mission.delete', { id: req.params.id }); }));

  // Monitoring
  r.get('/battles', wrap(() => db.query('SELECT b.id, b.attacker_name AS attacker, b.defender_name AS defender, b.attack_type AS type, b.from_uid AS "from", b.to_uid AS "to", b.success, b.captured, b.damage, b.score, b.created_at AS "createdAt", m.mode FROM battles b JOIN matches m ON m.id=b.match_id ORDER BY b.created_at DESC LIMIT 100')));
  r.get('/leaderboard', wrap(async () => ({ week: await leaderboard(db, { board: 'overall', period: 'week', limit: 50 }), all: await leaderboard(db, { board: 'overall', period: 'all', limit: 50 }) })));
  r.delete('/leaderboard/:userId', wrap(async (req) => {
    const id = parse(z.uuid(), req.params.userId);
    await db.tx(async (t) => { await t.query('DELETE FROM score_events WHERE user_id=$1', [id]); await t.query('DELETE FROM campus_records WHERE user_id=$1', [id]); });
    await audit(req.user!.id, 'leaderboard.reset', { id });
  }));
  r.get('/suspicious', wrap(() => db.query('SELECT s.id, s.kind, s.detail, s.reviewed, s.created_at AS "createdAt", u.id AS "userId", u.username, u.status FROM suspicious_events s LEFT JOIN users u ON u.id=s.user_id ORDER BY s.reviewed, s.id DESC LIMIT 100')));
  r.post('/suspicious/:id/review', wrap(async (req) => { await db.query('UPDATE suspicious_events SET reviewed=true WHERE id=$1', [Number(req.params.id)]); await audit(req.user!.id, 'flag.review', { id: req.params.id }); }));
  return r;
}
