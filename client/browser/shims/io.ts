/* In-page stand-in for Socket.IO: one client, one server, the same events. Payloads are copied as JSON, as on a real wire. */
/* eslint-disable @typescript-eslint/no-explicit-any */
type Fn = (...a: any[]) => void;
const copy = <T,>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
class Bus {
  private m = new Map<string, Fn[]>();
  on(e: string, f: Fn) { this.m.set(e, [...(this.m.get(e) ?? []), f]); return this; }
  fire(e: string, ...a: unknown[]) { this.m.get(e)?.forEach((f) => f(...a)); return this.m.has(e); }
  clear() { this.m.clear(); }
}

export class ServerSocket {
  bus = new Bus(); data: Record<string, any> = {}; rooms = new Set<string>();
  constructor(public id: string, public handshake: { auth: { token: string | null } }, private client: Bus, private server: FakeServer) {}
  on(e: string, f: Fn) { this.bus.on(e, f); return this; }
  join(room: string) { this.rooms.add(room); }
  emit(e: string, ...a: unknown[]) { const v = a.map(copy); queueMicrotask(() => this.client.fire(e, ...v)); }
  disconnect() { if (!this.server.sockets.sockets.delete(this.id)) return; this.bus.fire('disconnect'); this.client.fire('disconnect'); }
}
export class FakeServer {
  sockets = { sockets: new Map<string, ServerSocket>() };
  private guards: ((s: ServerSocket, next: (e?: Error) => void) => void)[] = []; private bus = new Bus(); private n = 0;
  use(f: (s: any, next: (e?: Error) => void) => void) { this.guards.push(f); }
  on(e: string, f: Fn) { this.bus.on(e, f); }
  private in_(room: string) { return [...this.sockets.sockets.values()].filter((s) => s.rooms.has(room)); }
  to(room: string) { return { emit: (e: string, ...a: unknown[]) => this.in_(room).forEach((s) => s.emit(e, ...a)) }; }
  in(room: string) { return { disconnectSockets: () => this.in_(room).forEach((s) => s.disconnect()) }; }
  accept(client: Bus, token: string | null): Promise<ServerSocket> {
    const s = new ServerSocket(`local-${++this.n}`, { auth: { token } }, client, this);
    return new Promise((ok, no) => {
      const run = (i: number): void => { if (i < this.guards.length) return this.guards[i](s, (e) => (e ? no(e) : run(i + 1))); this.sockets.sockets.set(s.id, s); this.bus.fire('connection', s); ok(s); };
      run(0);
    });
  }
}

export const server = new FakeServer();

/** The client half, with the slice of the socket.io-client API that src/lib/socket.ts uses. */
export function io(opts: { auth: (cb: (a: { token: string | null }) => void) => void }) {
  const bus = new Bus(); let peer: ServerSocket | null = null, closed = false, opening = false;
  const connect = () => {
    if (closed || opening || peer) return;
    opening = true;
    opts.auth(({ token }) => void server.accept(bus, token).then((s) => { opening = false; if (closed) return s.disconnect(); peer = s; bus.fire('connect'); }, (e: Error) => { opening = false; bus.fire('connect_error', e); }));
  };
  const drop = () => { const p = peer; peer = null; p?.disconnect(); };
  // A hidden tab pauses the match, as leaving does on the full server. Coming back resumes it.
  const visible = () => (document.hidden ? drop() : connect());
  document.addEventListener('visibilitychange', visible); addEventListener('pagehide', drop);
  setTimeout(connect);
  return {
    on: (e: string, f: Fn) => bus.on(e, f), connect, removeAllListeners: () => bus.clear(),
    close: () => { closed = true; document.removeEventListener('visibilitychange', visible); removeEventListener('pagehide', drop); drop(); },
    timeout: (ms: number) => ({ emitWithAck: (e: string, v?: unknown) => new Promise<any>((ok, no) => { const t = setTimeout(() => no(new Error('timeout')), ms); if (!peer) return; peer.bus.fire(e, copy(v), (r: unknown) => { clearTimeout(t); ok(copy(r)); }); }) }),
  };
}
export type Socket = ReturnType<typeof io>;
