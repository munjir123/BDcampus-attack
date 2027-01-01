import type { Server } from 'socket.io';
import { z } from 'zod';
import { ATTACK_IDS, DEFENSE_IDS, ITEM_IDS, UPGRADE_IDS, type ActionResult, type GameAction } from '@campus/shared';
import type { Database } from './db';
import type { Lobby } from './game/lobby';
import type { MatchManager } from './game/manager';
import { authenticate, type AuthUser } from './lib/auth';
import { HttpError } from './lib/http';

const uid = z.string().min(1).max(40);
export const actionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('attack'), attack: z.enum(ATTACK_IDS), target: uid, from: uid.optional() }),
  z.object({ kind: z.literal('answer'), quizId: z.string().max(40), choice: z.number().int().min(-1).max(3) }),
  z.object({ kind: z.literal('defend'), defense: z.enum(DEFENSE_IDS), target: uid }),
  z.object({ kind: z.literal('upgrade'), upgrade: z.enum(UPGRADE_IDS), target: uid }),
  z.object({ kind: z.literal('upgradeDefense'), defense: z.enum(DEFENSE_IDS) }),
  z.object({ kind: z.literal('item'), item: z.enum(ITEM_IDS), target: uid.optional() }),
]);
export const actionRequest = z.object({ matchId: z.uuid(), actionId: z.string().min(8).max(64), action: actionSchema });

export function attachSockets(io: Server, db: Database, manager: MatchManager, lobby: Lobby) {
  io.use((socket, next) => {
    authenticate(db, socket.handshake.auth?.token).then((u) => { socket.data.user = u; next(); }, (e) => next(new Error(e instanceof HttpError ? e.code : 'server')));
  });
  io.on('connection', (socket) => {
    const user = socket.data.user as AuthUser;
    let malformed = 0;
    void socket.join(`user:${user.id}`);
    void db.query('UPDATE users SET last_seen=now() WHERE id=$1', [user.id]).catch(() => undefined);

    socket.on('match:join', (id: unknown, ack?: (r: object) => void) => {
      if (typeof ack !== 'function') return;
      const p = z.uuid().safeParse(id);
      if (!p.success) return ack({ ok: false, error: 'Match not found.' });
      manager.join(socket, user.id, p.data).then((view) => ack({ ok: true, view }), (e) => ack({ ok: false, error: e instanceof HttpError ? e.message : 'Could not open the match.' }));
    });
    socket.on('match:leave', () => manager.leave(socket));
    socket.on('match:action', (req: unknown, ack?: (r: ActionResult) => void) => {
      const reply = typeof ack === 'function' ? ack : () => undefined;
      const p = actionRequest.safeParse(req);
      if (!p.success) {
        // Flag once per connection, after a few, so a broken client cannot flood the table.
        if (++malformed === 5) void manager.flag(user.id, 'malformed_action', { issue: p.error.issues[0]?.message });
        return reply({ ok: false, code: 'invalid', error: 'That action is not valid.' });
      }
      manager.act(user.id, p.data.matchId, p.data.actionId, p.data.action as GameAction).then(reply, (e) => {
        if (!(e instanceof HttpError)) console.error('[action]', e);
        reply({ ok: false, code: e instanceof HttpError ? e.code : 'server', error: e instanceof HttpError ? e.message : 'Something went wrong. Try again.' });
      });
    });
    lobby.attach(socket, user);
    socket.on('disconnect', () => {
      manager.leave(socket);
      if (![...io.sockets.sockets.values()].some((s) => s.id !== socket.id && s.data.user?.id === user.id)) lobby.leave(user.id);
    });
  });
}
