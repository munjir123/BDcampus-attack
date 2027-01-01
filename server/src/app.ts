import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { Server } from 'socket.io';
import type { Database } from './db';
import { Lobby } from './game/lobby';
import { MatchManager } from './game/manager';
import { GameStore } from './game/store';
import { env } from './lib/env';
import { errorHandler } from './lib/http';
import { SERVER_ROOT } from './lib/paths';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { gameRoutes } from './routes/game';
import { attachSockets } from './sockets';

export async function createApp(db: Database) {
  const app = express(), http = createServer(app);
  const io = new Server(http, { cors: { origin: env.origins, credentials: true }, maxHttpBufferSize: 20_000 });
  const store = new GameStore(db);
  await store.load();
  const manager = new MatchManager(db, store, io), lobby = new Lobby(io, manager);
  attachSockets(io, db, manager, lobby);

  app.set('trust proxy', env.trustProxy);
  // A tile URL with {s} uses several subdomains, so the policy allows them all.
  const tile = (process.env.VITE_TILE_URL?.match(/^https?:\/\/[^/]+/)?.[0] ?? 'https://tile.openstreetmap.org').replace('{s}', '*');
  app.use(helmet({
    // Tile servers such as OpenStreetMap expect a Referer header from web maps.
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', tile], styleSrc: ["'self'", "'unsafe-inline'"], scriptSrc: ["'self'"], connectSrc: ["'self'", 'ws:', 'wss:'], fontSrc: ["'self'", 'data:'], upgradeInsecureRequests: null } },
    strictTransportSecurity: env.cookieSecure,
  }));
  app.use(compression(), cors({ origin: env.origins, credentials: true }), express.json({ limit: '50kb' }), cookieParser());
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 400, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Wait a moment.', code: 'rate_limited' } }));
  app.get('/api/health', (_q, res) => { db.query('SELECT 1').then(() => res.json({ ok: true, database: db.kind, ...manager.stats }), () => res.status(503).json({ ok: false })); });
  app.use('/api/auth', authRoutes(db));
  app.use('/api/admin', adminRoutes(db, store, manager));
  app.use('/api', gameRoutes(db, store, manager));
  app.use('/api', (_q, res) => { res.status(404).json({ error: 'Not found', code: 'not_found' }); });

  const dist = resolve(SERVER_ROOT, '../client/dist');
  if (existsSync(dist)) {
    app.use(express.static(dist, { maxAge: '1h', setHeaders: (res, p) => { if (p.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache'); else if (/[\\/]assets[\\/]/.test(p)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); } }));
    app.use((req, res, next) => (req.method === 'GET' ? res.set('Cache-Control', 'no-cache').sendFile(resolve(dist, 'index.html'), { cacheControl: false }) : next()));
  }
  app.use(errorHandler);
  return {
    app, http, io, manager, store,
    async close() { lobby.stop(); await manager.shutdown(); await io.close(); },
  };
}
