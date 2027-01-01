import { randomUUID } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  CAMPAIGN, campusLevel, campusPower, type ActionResult, type Difficulty, type GameAction, type GameMode, type MatchReward, type RewardBundle, type Scope,
} from '@campus/shared';
import type { Database } from '../db';
import { runAi } from '../engine/ai';
import { act, createMatch, forfeit, ownedBy, patchFor, step, viewFor, type PlayerSetup } from '../engine/engine';
import { Effects, type MatchState } from '../engine/state';
import { HttpError } from '../lib/http';
import { grant, notify, record, weekKey, type Toast } from './progress';
import type { GameStore } from './store';

interface Seat { socket: Socket; userId: string; slot: number }
interface Room {
  state: MatchState;
  seats: Map<string, Seat>;
  outbox: Effects;
  unsaved: Effects;
  chain: Promise<void>;
  lastSave: number;
  lastTick: number;
  emptySince: number;
  seen: Map<string, number>;
  settled: boolean;
}

const TICK_MS = 1000, SAVE_MS = 3000, EVICT_MS = 10 * 60_000, MP_ABSENCE_MS = 120_000, MAX_ACTIVE = 6;
const MODE_REWARD: Record<GameMode, number> = { campaign: 1, conquest: 2.2, division: 1.3, multiplayer: 2, ai: 1, time: 0.7 };
const DIFF_REWARD: Record<Difficulty, number> = { easy: 0.6, normal: 1, hard: 1.5, elite: 2.1 };
/** The client never sends these on its own, so repeated hits point to a tampered client. */
const TAMPER = new Set(['not_owner', 'bad_source', 'bad_target', 'not_adjacent', 'disabled', 'unknown', 'own_campus']);

/**
 * Owns every running match. All rules run here and in the engine; clients only send intentions and
 * receive results. Node is single-threaded and engine calls are synchronous, so actions within a match are strictly ordered.
 */
export class MatchManager {
  private rooms = new Map<string, Room>();
  private loading = new Map<string, Promise<Room>>();
  private buckets = new Map<string, { tokens: number; at: number; limited: number }>();
  private offences = new Map<string, { n: number; since: number }>();
  private replies = new Map<string, { at: number; result: Promise<ActionResult> }>();
  private timer: NodeJS.Timeout;

  constructor(private db: Database, private store: GameStore, private io: Server) {
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  // ------------------------------------------------------------ creating and loading

  async create(o: { mode: GameMode; scope: Scope; players: PlayerSetup[]; stage?: number; goal?: number; timeLimit?: number | null; rated?: boolean }): Promise<MatchState> {
    let state: MatchState;
    try {
      state = createMatch({ id: randomUUID(), ...o, config: this.store.config, universities: this.store.universities }, this.store.world);
    } catch (err) { throw new HttpError(400, 'bad_setup', (err as Error).message); }
    await this.db.tx(async (db) => {
      await db.query('INSERT INTO matches (id,mode,scope,state) VALUES ($1,$2,$3,$4)', [state.id, state.mode, JSON.stringify(state.scope), JSON.stringify(state)]);
      for (const p of state.players) await db.query('INSERT INTO match_players (match_id,slot,user_id,name) VALUES ($1,$2,$3,$4)', [state.id, p.slot, p.userId, p.name]);
    });
    this.rooms.set(state.id, this.newRoom(state));
    return state;
  }

  async createSolo(user: { id: string; username: string }, o: { mode: GameMode; home?: string | null; difficulty?: Difficulty; rivals?: number; scope?: Scope; stage?: number }) {
    const active = await this.db.one<{ n: number }>(`SELECT count(*)::int AS n FROM matches m JOIN match_players p ON p.match_id=m.id WHERE p.user_id=$1 AND m.status='active'`, [user.id]);
    if (active!.n >= MAX_ACTIVE) throw new HttpError(409, 'too_many', `You have ${MAX_ACTIVE} unfinished matches. Finish or leave one first.`);
    const me: PlayerSetup = { kind: 'human', userId: user.id, name: user.username, home: o.home };
    const names = ['Meghna Syndicate', 'Jamuna Collective', 'Karnaphuli Order'];
    const ai = (n: number, d: Difficulty): PlayerSetup[] => Array.from({ length: n }, (_, i) => ({ kind: 'ai', name: names[i], difficulty: d }));
    const diff = o.difficulty ?? 'normal', rivals = o.rivals ?? 1;
    switch (o.mode) {
      case 'campaign': {
        const u = await this.db.one<{ campaign_stage: number }>('SELECT campaign_stage FROM users WHERE id=$1', [user.id]);
        const st = CAMPAIGN.find((s) => s.id === (o.stage ?? u!.campaign_stage)) ?? CAMPAIGN[CAMPAIGN.length - 1];
        if (st.id > u!.campaign_stage) throw new HttpError(403, 'locked', 'Finish the earlier chapters first.');
        return this.create({ mode: 'campaign', stage: st.id, scope: st.scope, goal: st.goal, players: [me, ...ai(st.rivals, st.difficulty)] });
      }
      case 'conquest': return this.create({ mode: 'conquest', scope: { kind: o.scope?.kind === 'major' ? 'major' : 'all' }, goal: 0.5, timeLimit: 45 * 60, players: [me, ...ai(3, diff)] });
      case 'division': {
        if (o.scope?.kind !== 'division') throw new HttpError(400, 'bad_setup', 'Choose a division.');
        return this.create({ mode: 'division', scope: o.scope, goal: 0.6, timeLimit: 20 * 60, players: [me, ...ai(rivals, diff)] });
      }
      case 'ai': return this.create({ mode: 'ai', scope: o.scope ?? { kind: 'major' }, goal: 0.6, timeLimit: 25 * 60, players: [me, ...ai(rivals, diff)] });
      case 'time': return this.create({ mode: 'time', scope: o.scope ?? { kind: 'major' }, timeLimit: 180, players: [me] });
      default: throw new HttpError(400, 'bad_setup', 'Multiplayer matches start from the lobby.');
    }
  }

  private newRoom(state: MatchState): Room {
    const now = Date.now();
    return { state, seats: new Map(), outbox: new Effects(), unsaved: new Effects(), chain: Promise.resolve(), lastSave: now, lastTick: now, emptySince: now, seen: new Map(state.players.filter((p) => p.userId).map((p) => [p.userId!, now])), settled: state.status === 'finished' };
  }

  private async room(id: string): Promise<Room> {
    const r = this.rooms.get(id);
    if (r) return r;
    let l = this.loading.get(id);
    if (!l) {
      l = (async () => {
        const row = await this.db.one<{ state: MatchState }>('SELECT state FROM matches WHERE id=$1', [id]);
        if (!row) throw new HttpError(404, 'not_found', 'Match not found.');
        const room = this.newRoom(row.state);
        this.rooms.set(id, room);
        return room;
      })().finally(() => this.loading.delete(id));
      this.loading.set(id, l);
    }
    return l;
  }

  private slotOf(s: MatchState, userId: string) {
    const p = s.players.find((x) => x.userId === userId);
    if (!p) throw new HttpError(403, 'not_in_match', 'You are not part of this match.');
    return p.slot;
  }
  private online = (r: Room) => new Set([...r.seats.values()].map((s) => s.userId));

  async view(id: string, userId: string) {
    const r = await this.room(id);
    return viewFor(r.state, this.slotOf(r.state, userId), this.online(r), Date.now());
  }

  async join(socket: Socket, userId: string, id: string) {
    const r = await this.room(id), slot = this.slotOf(r.state, userId);
    this.leave(socket, id);
    r.seats.set(socket.id, { socket, userId, slot });
    r.seen.set(userId, Date.now());
    return viewFor(r.state, slot, this.online(r), Date.now());
  }

  /** Without `keep`, the socket leaves every match it is seated in. */
  leave(socket: Socket, keep?: string) {
    for (const [id, r] of this.rooms) {
      if (id === keep || !r.seats.delete(socket.id)) continue;
      if (!r.seats.size) { r.emptySince = Date.now(); this.save(r); }
    }
  }

  // ------------------------------------------------------------ actions

  act(userId: string, matchId: string, actionId: string, action: GameAction): Promise<ActionResult> {
    const key = `${userId}:${matchId}:${actionId}`;
    const seen = this.replies.get(key);
    if (seen) return seen.result; // duplicate request: same answer, no second effect
    const result = this.perform(userId, matchId, action);
    this.replies.set(key, { at: Date.now(), result });
    result.catch(() => this.replies.delete(key));
    return result;
  }

  private async perform(userId: string, matchId: string, action: GameAction): Promise<ActionResult> {
    if (!this.allow(userId)) return { ok: false, code: 'rate_limited', error: 'Too many actions at once. Slow down a little.' };
    const r = await this.room(matchId), slot = this.slotOf(r.state, userId);
    let paid = false;
    if (action.kind === 'item') {
      const row = await this.db.one('UPDATE inventory SET qty=qty-1 WHERE user_id=$1 AND item_id=$2 AND qty>0 RETURNING qty', [userId, action.item]);
      if (!row) return { ok: false, code: 'no_item', error: 'You do not have that item.' };
      paid = true;
    }
    const { result, fx } = act(r.state, slot, action, this.store.world);
    if (!result.ok) {
      if (paid && action.kind === 'item') await this.db.query('UPDATE inventory SET qty=qty+1 WHERE user_id=$1 AND item_id=$2', [userId, action.item]);
      if (TAMPER.has(result.code!)) this.offence(userId, result.code!, matchId, action);
      return result;
    }
    this.publish(r, fx);
    this.save(r);
    return result;
  }

  async forfeit(userId: string, matchId: string) {
    const r = await this.room(matchId), slot = this.slotOf(r.state, userId);
    this.publish(r, forfeit(r.state, slot, this.store.world));
    await this.save(r);
  }

  /** Token bucket: 6 actions per second with bursts of 12. */
  private allow(userId: string) {
    const now = Date.now(), b = this.buckets.get(userId) ?? { tokens: 12, at: now, limited: 0 };
    b.tokens = Math.min(12, b.tokens + ((now - b.at) / 1000) * 6); b.at = now;
    this.buckets.set(userId, b);
    if (b.tokens >= 1) { b.tokens--; return true; }
    if (++b.limited % 40 === 0) void this.flag(userId, 'action_flood', { limited: b.limited });
    return false;
  }

  private offence(userId: string, code: string, matchId: string, action: GameAction) {
    const now = Date.now(), o = this.offences.get(userId);
    if (!o || now - o.since > 60_000) { this.offences.set(userId, { n: 1, since: now }); return; }
    if (++o.n === 10) void this.flag(userId, 'invalid_actions', { matchId, code, last: action, perMinute: o.n });
  }

  flag(userId: string, kind: string, detail: object) {
    return this.db.query('INSERT INTO suspicious_events (user_id,kind,detail) VALUES ($1,$2,$3)', [userId, kind, JSON.stringify(detail)]).catch((e) => console.error('[flag]', e));
  }

  // ------------------------------------------------------------ clock and broadcast

  private tick() {
    const now = Date.now();
    for (const [id, r] of this.rooms) {
      try {
        const dt = Math.min(3, (now - r.lastTick) / 1000);
        r.lastTick = now;
        for (const s of r.seats.values()) r.seen.set(s.userId, now);
        if (r.state.status === 'active' && r.seats.size) {
          const fx = step(r.state, dt, this.store.world);
          fx.merge(runAi(r.state, this.store.world));
          if (r.state.mode === 'multiplayer') {
            for (const p of r.state.players) if (p.userId && p.alive && now - (r.seen.get(p.userId) ?? now) > MP_ABSENCE_MS) fx.merge(forfeit(r.state, p.slot, this.store.world));
          }
          this.publish(r, fx, true);
          if (now - r.lastSave > SAVE_MS || r.state.status !== 'active') this.save(r);
        } else if (!r.seats.size && now - r.emptySince > EVICT_MS && r.unsaved.empty) this.rooms.delete(id);
      } catch (err) { console.error(`[match ${id}] tick failed`, err); }
    }
    if (this.replies.size > 200) for (const [k, v] of this.replies) if (now - v.at > 60_000) this.replies.delete(k);
  }

  private publish(r: Room, fx: Effects, always = false) {
    r.unsaved.merge(fx);
    if (!always && fx.empty) return;
    const online = this.online(r), now = Date.now();
    for (const s of r.seats.values()) s.socket.emit('match:patch', patchFor(r.state, s.slot, fx, online, now));
  }

  // ------------------------------------------------------------ persistence

  private save(r: Room): Promise<void> {
    r.lastSave = Date.now();
    r.chain = r.chain.then(() => this.write(r)).catch((err) => console.error(`[match ${r.state.id}] save failed`, err));
    return r.chain;
  }

  /** One transaction per save: state, battles, scores, missions and XP always agree with each other. */
  private async write(r: Room) {
    const fx = r.unsaved, s = r.state;
    r.unsaved = new Effects();
    const finishing = s.status === 'finished' && !r.settled;
    const snapshot = JSON.stringify({ ...s, players: s.players.map((p) => ({ ...p, xpPaid: Math.floor(p.priv.xp) })) });
    const xpNow = s.players.map((p) => Math.floor(p.priv.xp));
    const best = s.players.map((p) => {
      if (!p.userId) return null;
      return ownedBy(s, p.slot).map((id) => ({ id, power: campusPower(s.campuses[id], this.store.world.unis.get(id)!, s.config), level: campusLevel(s.campuses[id]) })).sort((a, b) => b.power - a.power)[0] ?? null;
    });
    const toasts = new Map<string, Toast[]>(), rewards: [string, MatchReward][] = [];
    try {
      await this.db.tx(async (db) => {
        await db.query('UPDATE matches SET state=$2, status=$3, outcome=$4, updated_at=now(), ended_at=CASE WHEN $3=\'finished\' THEN COALESCE(ended_at,now()) END WHERE id=$1', [s.id, snapshot, s.status, s.outcome ? JSON.stringify(s.outcome) : null]);
        for (const b of fx.battles) {
          const A = s.players[b.attacker], D = b.defender === null ? null : s.players[b.defender];
          await db.query(
            `INSERT INTO battles (id,match_id,clock,attack_type,from_uid,to_uid,attacker_user_id,defender_user_id,attacker_name,defender_name,success,captured,damage,score,report) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) ON CONFLICT (id) DO NOTHING`,
            [b.id, s.id, b.clock, b.type, b.from, b.to, A.userId, D?.userId ?? null, A.name, D?.name ?? null, b.success, b.captured, b.damage, b.score, JSON.stringify(b)],
          );
          const division = this.store.world.unis.get(b.to)!.division;
          const add = (uid: string, attack: number, defense: number, captures: number) =>
            db.query('INSERT INTO score_events (user_id,match_id,mode,division,attack,defense,captures) VALUES ($1,$2,$3,$4,$5,$6,$7)', [uid, s.id, s.mode, division, attack, defense, captures]);
          if (A.userId) await add(A.userId, b.score, 0, +b.captured);
          if (D?.userId && b.defenseScore) await add(D.userId, 0, b.defenseScore, 0);
        }
        for (const p of s.players) {
          if (!p.userId) continue;
          const out: Toast[] = [];
          const gained = xpNow[p.slot] - p.xpPaid;
          if (gained > 0) out.push(...(await grant(db, p.userId, { xp: gained })));
          const mine = fx.metrics.filter((m) => m.slot === p.slot);
          if (mine.length) out.push(...(await record(db, p.userId, mine)));
          const b = best[p.slot];
          if (b) await db.query(`INSERT INTO campus_records (user_id,university_id,power,level) VALUES ($1,$2,$3,$4) ON CONFLICT (user_id,university_id) DO UPDATE SET power=$3, level=$4, updated_at=now() WHERE campus_records.power < $3`, [p.userId, b.id, b.power, b.level]);
          if (finishing) rewards.push([p.userId, await this.settle(db, s, p.slot, out)]);
          if (out.length) toasts.set(p.userId, out);
        }
        if (finishing && s.rated) await this.rate(db, s, rewards);
      });
    } catch (err) {
      const newer = r.unsaved; r.unsaved = fx; r.unsaved.merge(newer); // keep for the next attempt
      throw err;
    }
    s.players.forEach((p, i) => { p.xpPaid = xpNow[i]; });
    if (finishing) r.settled = true;
    for (const [u, t] of toasts) this.io.to(`user:${u}`).emit('toasts', t);
    for (const [u, rw] of rewards) this.io.to(`user:${u}`).emit('match:reward', rw);
    for (const p of s.players) if (p.userId && (fx.battles.length || finishing || toasts.has(p.userId))) this.io.to(`user:${p.userId}`).emit('profile:changed');
  }

  private async settle(db: Parameters<Parameters<Database['tx']>[0]>[0], s: MatchState, slot: number, out: Toast[]): Promise<MatchReward> {
    const p = s.players[slot], won = s.outcome?.winner === slot, paid = won && !s.outcome?.walkover, uid = p.userId!;
    await db.query('UPDATE match_players SET won=$3 WHERE match_id=$1 AND slot=$2', [s.id, slot, won]);
    const diff = s.players.find((x) => x.difficulty)?.difficulty ?? 'normal';
    const k = MODE_REWARD[s.mode] * (s.mode === 'time' ? 1 : DIFF_REWARD[diff]);
    // Leaving a match early pays nothing, so matches cannot be farmed by quitting.
    const reward: RewardBundle = p.forfeited ? {} : {
      coins: Math.round((paid ? 180 : 50) * k + p.score.captures * 6), energy: paid ? Math.round(40 * k) : 0, research: paid ? Math.round(40 * k) : 10,
      reputation: Math.round(p.priv.reputation / 10), xp: Math.round((paid ? 120 : 35) * k),
    };
    let nextStage: number | null = null;
    if (s.mode === 'campaign' && won) {
      const st = CAMPAIGN.find((x) => x.id === s.stage)!;
      const up = await db.one('UPDATE users SET campaign_stage=campaign_stage+1 WHERE id=$1 AND campaign_stage=$2 RETURNING campaign_stage', [uid, st.id]);
      if (up) {
        nextStage = up.campaign_stage;
        for (const key of ['coins', 'energy', 'research', 'xp'] as const) reward[key] = (reward[key] ?? 0) + (st.reward[key] ?? 0);
        reward.items = st.reward.items;
      }
    }
    out.push(...(await grant(db, uid, reward)));
    if (paid) await db.query('INSERT INTO score_events (user_id,match_id,mode,division,wins) SELECT $1,$2,$3,COALESCE((SELECT division FROM universities WHERE id=$4),\'Dhaka\'),1', [uid, s.id, s.mode, p.home]);
    const top = await db.one(
      `SELECT e.user_id FROM score_events e JOIN users u ON u.id=e.user_id JOIN universities h ON h.id=(SELECT home_university_id FROM users WHERE id=$1)
       WHERE e.division=h.division AND NOT u.leaderboard_hidden AND e.created_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Dhaka') GROUP BY e.user_id ORDER BY sum(e.attack+e.defense+e.captures*50+e.wins*200) DESC LIMIT 1`,
      [uid, weekKey().slice(1)],
    );
    if (top?.user_id === uid) out.push(...(await record(db, uid, [{ metric: 'division_top', op: 'max', value: 1 }])));
    await notify(db, uid, { kind: 'info', title: won ? 'Match won' : 'Match over', body: s.outcome?.reason ?? '' });
    return { matchId: s.id, won, reward, stars: s.outcome?.stars ?? null, ratingChange: null, nextStage };
  }

  /** Elo between human players only; each pair counts once. */
  private async rate(db: Parameters<Parameters<Database['tx']>[0]>[0], s: MatchState, rewards: [string, MatchReward][]) {
    const humans = s.players.filter((p) => p.userId);
    if (humans.length < 2) return;
    const rows = await db.query<{ id: string; rating: number }>('SELECT id,rating FROM users WHERE id = ANY($1::uuid[])', [humans.map((h) => h.userId)]);
    const rating = new Map(rows.map((x) => [x.id, x.rating]));
    const key = (slot: number) => (s.outcome?.winner === slot ? 1e9 : 0) + (s.players[slot].forfeited ? -1e6 : 0) + ownedBy(s, slot).length * 1000 + s.players[slot].score.attack / 1000;
    for (const a of humans) {
      let d = 0;
      for (const b of humans) {
        if (a === b) continue;
        const exp = 1 / (1 + 10 ** ((rating.get(b.userId!)! - rating.get(a.userId!)!) / 400));
        d += (32 / (humans.length - 1)) * ((key(a.slot) > key(b.slot) ? 1 : 0) - exp);
      }
      d = Math.round(d);
      await db.query('UPDATE users SET rating=GREATEST(100, rating+$2) WHERE id=$1', [a.userId, d]);
      const rw = rewards.find(([u]) => u === a.userId); if (rw) rw[1].ratingChange = d;
    }
  }

  /** Disconnects a suspended player everywhere. */
  kick(userId: string) { this.io.to(`user:${userId}`).emit('kicked'); this.io.in(`user:${userId}`).disconnectSockets(true); }

  async shutdown() {
    clearInterval(this.timer);
    await Promise.all([...this.rooms.values()].map((r) => this.save(r)));
  }
  get stats() { const a = [...this.rooms.values()]; return { rooms: a.length, live: a.filter((r) => r.seats.size && r.state.status === 'active').length }; }
}
