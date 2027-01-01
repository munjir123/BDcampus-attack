import { io, type Socket } from 'socket.io-client';
import type { MatchPatch } from '@campus/shared';
import { getToken, refresh } from './api';
import { socketEvents as on } from './store';

let socket: Socket | null = null;
export function openSocket(h: { onPatch: (p: MatchPatch) => void; onReady: () => void }) {
  closeSocket();
  const s = io({ auth: (cb) => cb({ token: getToken() }), transports: ['websocket', 'polling'], reconnectionDelayMax: 4000 });
  socket = s;
  s.on('connect', h.onReady);
  s.on('disconnect', on.offline);
  s.on('connect_error', async (e) => {
    on.offline();
    if (e.message !== 'unauthenticated') return; // network trouble: the client retries by itself
    try { if (await refresh()) s.connect(); else on.expired(); } catch { setTimeout(() => s.connect(), 3000); }
  });
  s.on('match:patch', h.onPatch);
  s.on('match:reward', on.reward);
  s.on('toasts', on.toasts);
  s.on('profile:changed', on.profile);
  s.on('lobby:state', on.lobby);
  s.on('lobby:error', on.lobbyError);
  s.on('lobby:matched', on.matched);
  s.on('kicked', on.kicked);
}
export function closeSocket() { socket?.removeAllListeners(); socket?.close(); socket = null; }
export function emit<T>(event: string, payload?: unknown): Promise<T> {
  if (!socket) return Promise.reject(new Error('Not connected to the game server.'));
  return socket.timeout(6000).emitWithAck(event, payload).catch(() => { throw new Error('The game server did not answer. Reconnecting…'); });
}
