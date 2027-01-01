import { randomInt } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { DIVISIONS, type Difficulty, type LobbyState, type Scope } from '@campus/shared';
import type { PlayerSetup } from '../engine/engine';
import type { AuthUser } from '../lib/auth';
import type { MatchManager } from './manager';

export const scopeSchema = z.object({ kind: z.enum(['all', 'major', 'division']), division: z.enum(DIVISIONS).optional() }).refine((s) => s.kind !== 'division' || s.division, 'Choose a division');
const homeSchema = z.string().max(40).nullish();
export const difficultySchema = z.enum(['easy', 'normal', 'hard', 'elite']);

interface Ticket { user: AuthUser; size: number; scope: Scope; home?: string | null; since: number; fillAi: boolean }
interface PrivateRoom { code: string; hostId: string; size: number; scope: Scope; fillAi: boolean; difficulty: Difficulty; members: { user: AuthUser; home?: string | null }[] }

const AI_FILL_AFTER = 25_000;
const AI_NAMES = ['Meghna Syndicate', 'Jamuna Collective', 'Karnaphuli Order'];
const scopeKey = (s: Scope) => `${s.kind}:${s.division ?? ''}`;

/** Quick match by rating, and private rooms with a share code. */
export class Lobby {
  private tickets = new Map<string, Ticket>();
  private rooms = new Map<string, PrivateRoom>();
  private timer: NodeJS.Timeout;

  constructor(private io: Server, private manager: MatchManager) { this.timer = setInterval(() => void this.pair(), 1000); }
  stop() { clearInterval(this.timer); }

  private roomOf(userId: string) { return [...this.rooms.values()].find((r) => r.members.some((m) => m.user.id === userId)); }
  private online() { const ids = new Set<string>(); for (const s of this.io.sockets.sockets.values()) if (s.data.user) ids.add(s.data.user.id); return ids.size; }

  state(userId: string): LobbyState {
    const online = this.online(), t = this.tickets.get(userId), r = this.roomOf(userId);
    if (t) return { status: 'queued', waited: Math.round((Date.now() - t.since) / 1000), size: t.size, scope: t.scope, fillAi: t.fillAi, online };
    if (r) return { status: 'room', code: r.code, size: r.size, scope: r.scope, fillAi: r.fillAi, difficulty: r.difficulty, online, members: r.members.map((m) => ({ userId: m.user.id, name: m.user.username, rating: m.user.rating, home: m.home ?? null, host: m.user.id === r.hostId })) };
    return { status: 'idle', online };
  }
  private push(userId: string) { this.io.to(`user:${userId}`).emit('lobby:state', this.state(userId)); }
  private pushRoom(r: PrivateRoom) { r.members.forEach((m) => this.push(m.user.id)); }

  leave(userId: string) {
    this.tickets.delete(userId);
    const r = this.roomOf(userId);
    if (r) {
      r.members = r.members.filter((m) => m.user.id !== userId);
      if (!r.members.length) this.rooms.delete(r.code);
      else { if (r.hostId === userId) r.hostId = r.members[0].user.id; this.pushRoom(r); }
    }
    this.push(userId);
  }

  private async start(players: { user: AuthUser; home?: string | null }[], size: number, scope: Scope, fillAi: boolean, difficulty: Difficulty, rated: boolean) {
    const setup: PlayerSetup[] = players.map((p) => ({ kind: 'human', userId: p.user.id, name: p.user.username, home: p.home }));
    if (fillAi) for (let i = 0; setup.length < size; i++) setup.push({ kind: 'ai', name: AI_NAMES[i], difficulty });
    const s = await this.manager.create({ mode: 'multiplayer', scope, goal: 0.55, timeLimit: 15 * 60, players: setup, rated });
    for (const p of players) { this.tickets.delete(p.user.id); this.io.to(`user:${p.user.id}`).emit('lobby:matched', { matchId: s.id }); }
  }

  /** Oldest ticket first; the acceptable rating gap widens the longer a player waits. */
  private async pair() {
    const queue = [...this.tickets.values()].sort((a, b) => a.since - b.since), used = new Set<string>();
    for (const t of queue) {
      if (used.has(t.user.id)) continue;
      const waited = Date.now() - t.since, gap = 100 + waited / 40;
      const group = [t, ...queue.filter((o) => o !== t && !used.has(o.user.id) && o.size === t.size && scopeKey(o.scope) === scopeKey(t.scope) && Math.abs(o.user.rating - t.user.rating) <= Math.max(gap, 100 + (Date.now() - o.since) / 40)).slice(0, t.size - 1)];
      const full = group.length === t.size, timeUp = waited > AI_FILL_AFTER && group.every((g) => g.fillAi);
      if (!full && !timeUp) { this.push(t.user.id); continue; }
      group.forEach((g) => { used.add(g.user.id); this.tickets.delete(g.user.id); });
      await this.start(group, t.size, t.scope, !full, 'normal', true).catch((err) => { console.error('[lobby]', err); group.forEach((g) => this.io.to(`user:${g.user.id}`).emit('lobby:error', 'The match could not be started. Try another map.')); });
      group.forEach((g) => this.push(g.user.id));
    }
  }

  attach(socket: Socket, user: AuthUser) {
    const on = <T>(name: string, schema: z.ZodType<T>, fn: (v: T) => void | Promise<void>) => socket.on(name, (v: unknown, ack?: (r: object) => void) => {
      const reply = typeof ack === 'function' ? ack : () => undefined;
      const p = schema.safeParse(v ?? {});
      if (!p.success) return reply({ ok: false, error: p.error.issues[0].message });
      Promise.resolve().then(() => fn(p.data)).then(() => reply({ ok: true, state: this.state(user.id) })).catch((e) => reply({ ok: false, error: (e as Error).message }));
    });
    const size = z.number().int().min(2).max(4);
    on('lobby:get', z.object({}), () => undefined);
    on('lobby:leave', z.object({}), () => this.leave(user.id));
    on('lobby:queue', z.object({ size, scope: scopeSchema, home: homeSchema, fillAi: z.boolean().default(true) }), (v) => {
      this.leave(user.id);
      this.tickets.set(user.id, { user, size: v.size, scope: v.scope, home: v.home, fillAi: v.fillAi, since: Date.now() });
    });
    on('lobby:create', z.object({ size, scope: scopeSchema, home: homeSchema, fillAi: z.boolean().default(true), difficulty: difficultySchema.default('normal') }), (v) => {
      this.leave(user.id);
      const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
      let code: string;
      do code = Array.from({ length: 5 }, () => abc[randomInt(abc.length)]).join(''); while (this.rooms.has(code));
      this.rooms.set(code, { code, hostId: user.id, size: v.size, scope: v.scope, fillAi: v.fillAi, difficulty: v.difficulty, members: [{ user, home: v.home }] });
    });
    on('lobby:join', z.object({ code: z.string().trim().toUpperCase().length(5, 'Room codes have 5 characters'), home: homeSchema }), (v) => {
      const r = this.rooms.get(v.code);
      if (!r) throw new Error('No room has that code.');
      if (r.members.some((m) => m.user.id === user.id)) return;
      if (r.members.length >= r.size) throw new Error('That room is full.');
      this.leave(user.id);
      r.members.push({ user, home: v.home });
      this.pushRoom(r);
    });
    on('lobby:start', z.object({}), async () => {
      const r = this.roomOf(user.id);
      if (!r || r.hostId !== user.id) throw new Error('Only the host can start the match.');
      if (r.members.length < 2 && !r.fillAi) throw new Error('Wait for another player, or allow AI rivals.');
      this.rooms.delete(r.code);
      try { await this.start(r.members, r.size, r.scope, r.fillAi, r.difficulty, false); } catch (e) { this.rooms.set(r.code, r); throw e; }
      r.members.forEach((m) => this.push(m.user.id));
    });
  }
}
