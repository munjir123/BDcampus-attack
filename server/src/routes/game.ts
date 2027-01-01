import { Router } from 'express';
import { z } from 'zod';
import { ACHIEVEMENTS, CAMPAIGN, DAILY_REWARDS, DIVISIONS, ITEM_IDS, ITEMS, type GameAction, type LeaderboardRow } from '@campus/shared';
import type { Database } from '../db';
import type { MatchManager } from '../game/manager';
import { difficultySchema, scopeSchema } from '../game/lobby';
import { dayKey, describeReward, grant, loadProfile, periodKey, weekKey } from '../game/progress';
import type { GameStore } from '../game/store';
import { requireUser } from '../lib/auth';
import { HttpError, parse, wrap } from '../lib/http';
import { actionRequest } from '../sockets';

const AVATARS = ['falcon', 'tiger', 'dolphin', 'doel', 'owl', 'elephant', 'crocodile', 'otter'];
const uuid = z.uuid();
const POINTS = 'sum(e.attack+e.defense+e.captures*50+e.wins*200)';

export async function leaderboard(db: Database, q: { board: string; period: string; division?: string; limit: number }): Promise<LeaderboardRow[]> {
  const where = ['NOT u.leaderboard_hidden', `u.status='active'`], args: unknown[] = [];
  if (q.board === 'campus') {
    if (q.division) { args.push(q.division); where.push(`n.division=$${args.length}`); }
    args.push(q.limit);
    return db.query(
      `SELECT (row_number() OVER (ORDER BY c.power DESC))::int AS rank, u.id AS "userId", u.username, u.avatar, h.short AS home, c.power AS value, c.level AS captures, 0 AS wins, n.short AS detail
       FROM campus_records c JOIN users u ON u.id=c.user_id JOIN universities n ON n.id=c.university_id LEFT JOIN universities h ON h.id=u.home_university_id
       WHERE ${where.join(' AND ')} ORDER BY c.power DESC LIMIT $${args.length}`, args);
  }
  if (q.period === 'week') { args.push(weekKey().slice(1)); where.push(`e.created_at >= ($${args.length}::date::timestamp AT TIME ZONE 'Asia/Dhaka')`); }
  if (q.period === 'month') { args.push(`${dayKey().slice(0, 7)}-01`); where.push(`e.created_at >= ($${args.length}::date::timestamp AT TIME ZONE 'Asia/Dhaka')`); }
  if (q.division) { args.push(q.division); where.push(`e.division=$${args.length}`); }
  const value = { overall: POINTS, captures: 'sum(e.captures)', attack: 'sum(e.attack)', defense: 'sum(e.defense)' }[q.board] ?? POINTS;
  args.push(q.limit);
  return db.query(
    `SELECT (row_number() OVER (ORDER BY ${value} DESC))::int AS rank, u.id AS "userId", u.username, u.avatar, h.short AS home, ${value}::int AS value, sum(e.captures)::int AS captures, sum(e.wins)::int AS wins
     FROM score_events e JOIN users u ON u.id=e.user_id LEFT JOIN universities h ON h.id=u.home_university_id
     WHERE ${where.join(' AND ')} GROUP BY u.id, u.username, u.avatar, h.short HAVING ${value} > 0 ORDER BY ${value} DESC LIMIT $${args.length}`, args);
}

export function gameRoutes(db: Database, store: GameStore, manager: MatchManager) {
  const r = Router();
  r.get('/bootstrap', wrap(async () => ({ universities: store.universities.filter((u) => u.active), config: store.config, avatars: AVATARS })));

  r.use(requireUser(db));
  const me = (req: { user?: { id: string } }) => req.user!.id;

  r.get('/me', wrap((req) => loadProfile(db, me(req))));
  r.patch('/me', wrap(async (req) => {
    const v = parse(z.object({
      avatar: z.enum(AVATARS as [string, ...string[]]).optional(), homeUniversityId: z.string().max(40).optional(),
      settings: z.record(z.string().max(30), z.union([z.string().max(60), z.number(), z.boolean()])).refine((s) => Object.keys(s).length <= 30).optional(),
    }), req.body);
    if (v.homeUniversityId && !store.universities.some((u) => u.id === v.homeUniversityId && u.active)) throw new HttpError(400, 'bad_home', 'Choose a campus from the map.');
    await db.query('UPDATE users SET avatar=COALESCE($2,avatar), home_university_id=COALESCE($3,home_university_id), settings=settings||$4::jsonb WHERE id=$1', [me(req), v.avatar ?? null, v.homeUniversityId ?? null, JSON.stringify(v.settings ?? {})]);
    return loadProfile(db, me(req));
  }));

  r.post('/daily', wrap((req) => db.tx(async (t) => {
    const today = dayKey(), yesterday = dayKey(new Date(Date.now() - 864e5));
    const u = await t.one('UPDATE users SET login_streak=CASE WHEN last_daily=$3::date THEN login_streak+1 ELSE 1 END, last_daily=$2::date WHERE id=$1 AND last_daily IS DISTINCT FROM $2::date RETURNING login_streak', [me(req), today, yesterday]);
    if (!u) throw new HttpError(409, 'claimed', 'Today\'s reward is already in your vault. Come back tomorrow.');
    const reward = DAILY_REWARDS[(u.login_streak - 1) % DAILY_REWARDS.length];
    await grant(t, me(req), reward);
    return { reward, streak: u.login_streak, text: describeReward(reward), profile: await loadProfile(t, me(req)) };
  })));

  // ---------------------------------------------------------- matches
  r.get('/matches', wrap((req) => db.query(
    `SELECT m.id, m.mode, m.scope, m.status, m.outcome, m.created_at AS "createdAt", m.updated_at AS "updatedAt", p.won, (m.state->>'clock')::float AS clock, (m.state->>'stage')::int AS stage,
       (SELECT count(*)::int FROM jsonb_each(m.state->'campuses') c WHERE (c.value->>'owner') = p.slot::text) AS campuses, (SELECT count(*)::int FROM jsonb_object_keys(m.state->'campuses')) AS total
     FROM matches m JOIN match_players p ON p.match_id=m.id WHERE p.user_id=$1 ORDER BY (m.status='active') DESC, m.updated_at DESC LIMIT 20`, [me(req)])));
  r.post('/matches', wrap(async (req) => {
    const v = parse(z.object({
      mode: z.enum(['campaign', 'conquest', 'division', 'ai', 'time']), home: z.string().max(40).nullish(), difficulty: difficultySchema.optional(),
      rivals: z.number().int().min(1).max(3).optional(), scope: scopeSchema.optional(), stage: z.number().int().min(1).max(CAMPAIGN.length).optional(),
    }), req.body);
    const s = await manager.createSolo(req.user!, v);
    return { id: s.id };
  }));
  r.get('/matches/:id', wrap((req) => manager.view(parse(uuid, req.params.id), me(req))));
  r.post('/matches/:id/actions', wrap((req) => {
    const v = parse(actionRequest, { ...req.body, matchId: req.params.id });
    return manager.act(me(req), v.matchId, v.actionId, v.action as GameAction);
  }));
  r.post('/matches/:id/forfeit', wrap(async (req) => { await manager.forfeit(me(req), parse(uuid, req.params.id)); }));
  r.get('/matches/:id/battles', wrap(async (req) => {
    const id = parse(uuid, req.params.id);
    if (!(await db.one('SELECT 1 FROM match_players WHERE match_id=$1 AND user_id=$2', [id, me(req)]))) throw new HttpError(403, 'not_in_match', 'You are not part of this match.');
    const campus = typeof req.query.campus === 'string' ? req.query.campus : null;
    return db.query('SELECT report, attacker_name AS attacker, defender_name AS defender FROM battles WHERE match_id=$1 AND ($2::text IS NULL OR to_uid=$2 OR from_uid=$2) ORDER BY clock DESC LIMIT 60', [id, campus]);
  }));
  r.get('/universities/:id/stats', wrap(async (req) => {
    const id = String(req.params.id);
    const t = await db.one(`SELECT count(*)::int AS attacks, count(*) FILTER (WHERE captured)::int AS captures, count(*) FILTER (WHERE NOT success)::int AS held, COALESCE(sum(damage),0)::int AS damage FROM battles WHERE to_uid=$1`, [id]);
    const launched = await db.one('SELECT count(*)::int AS n FROM battles WHERE from_uid=$1', [id]);
    const types = await db.query('SELECT attack_type AS type, count(*)::int AS n FROM battles WHERE to_uid=$1 GROUP BY 1 ORDER BY 2 DESC', [id]);
    const best = await db.one('SELECT u.username, c.power, c.level FROM campus_records c JOIN users u ON u.id=c.user_id WHERE c.university_id=$1 AND NOT u.leaderboard_hidden ORDER BY c.power DESC LIMIT 1', [id]);
    const homes = await db.one('SELECT count(*)::int AS n FROM users WHERE home_university_id=$1', [id]);
    return { ...t, launched: launched!.n, types, best, homePlayers: homes!.n };
  }));

  // ---------------------------------------------------------- progression
  r.get('/missions', wrap(async (req) => {
    const rows = await db.query('SELECT m.*, p.progress, p.claimed_at FROM missions m LEFT JOIN mission_progress p ON p.mission_id=m.id AND p.user_id=$1 AND p.period_key = CASE m.period WHEN \'daily\' THEN $2 ELSE $3 END WHERE m.active ORDER BY m.period, m.target', [me(req), periodKey('daily'), periodKey('weekly')]);
    const earned = new Map((await db.query('SELECT achievement_id, earned_at FROM user_achievements WHERE user_id=$1', [me(req)])).map((x) => [x.achievement_id, x.earned_at]));
    const stats = new Map((await db.query('SELECT metric, value FROM user_stats WHERE user_id=$1', [me(req)])).map((x) => [x.metric, x.value]));
    return {
      missions: rows.map((m) => ({ id: m.id, title: m.title, description: m.description, period: m.period, target: m.target, reward: m.reward, progress: m.progress ?? 0, claimed: !!m.claimed_at })),
      achievements: ACHIEVEMENTS.map((a) => ({ ...a, progress: Math.min(a.target, stats.get(a.metric) ?? 0), earnedAt: earned.get(a.id) ?? null })),
      stats: Object.fromEntries(stats),
    };
  }));
  r.post('/missions/:id/claim', wrap((req) => db.tx(async (t) => {
    const m = await t.one('SELECT * FROM missions WHERE id=$1', [req.params.id]);
    if (!m) throw new HttpError(404, 'not_found', 'Mission not found.');
    const ok = await t.one('UPDATE mission_progress SET claimed_at=now() WHERE user_id=$1 AND mission_id=$2 AND period_key=$3 AND progress>=$4 AND claimed_at IS NULL RETURNING 1 AS ok', [me(req), m.id, periodKey(m.period), m.target]);
    if (!ok) throw new HttpError(409, 'not_ready', 'This mission is unfinished or already claimed.');
    await grant(t, me(req), m.reward);
    return { text: describeReward(m.reward), profile: await loadProfile(t, me(req)) };
  })));

  r.get('/inventory', wrap(async (req) => Object.fromEntries((await db.query('SELECT item_id, qty FROM inventory WHERE user_id=$1', [me(req)])).map((x) => [x.item_id, x.qty]))));
  r.post('/shop', wrap((req) => db.tx(async (t) => {
    const v = parse(z.object({ item: z.enum(ITEM_IDS), qty: z.number().int().min(1).max(20).default(1) }), req.body), p = ITEMS[v.item].price;
    const ok = await t.one('UPDATE users SET coins=coins-$2, energy=energy-$3, research=research-$4 WHERE id=$1 AND coins>=$2 AND energy>=$3 AND research>=$4 RETURNING 1 AS ok', [me(req), p.coins * v.qty, p.energy * v.qty, p.research * v.qty]);
    if (!ok) throw new HttpError(409, 'resources', 'Your vault does not hold enough for this item.');
    await t.query('INSERT INTO inventory (user_id,item_id,qty) VALUES ($1,$2,$3) ON CONFLICT (user_id,item_id) DO UPDATE SET qty=inventory.qty+$3', [me(req), v.item, v.qty]);
    return { profile: await loadProfile(t, me(req)) };
  })));

  r.get('/leaderboard', wrap(async (req) => {
    const v = parse(z.object({ board: z.enum(['overall', 'captures', 'attack', 'defense', 'campus']).default('overall'), period: z.enum(['week', 'month', 'all']).default('week'), division: z.enum(DIVISIONS).optional() }), req.query);
    const rows = await leaderboard(db, { ...v, limit: 500 });
    return { top: rows.slice(0, 10), me: rows.find((x) => x.userId === me(req)) ?? null, players: rows.length };
  }));
  r.get('/notifications', wrap((req) => db.query('SELECT id,kind,title,body,read_at IS NOT NULL AS read,created_at AS "createdAt" FROM notifications WHERE user_id=$1 ORDER BY id DESC LIMIT 30', [me(req)])));
  r.post('/notifications/read', wrap(async (req) => { await db.query('UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL', [me(req)]); }));
  r.get('/feed', wrap(() => db.query('SELECT id, attack_type AS type, to_uid AS "to", attacker_name AS attacker, defender_name AS defender, captured, success, created_at AS "createdAt" FROM battles WHERE captured ORDER BY created_at DESC LIMIT 20')));
  return r;
}
