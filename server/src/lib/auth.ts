import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Database } from '../db';
import { env } from './env';
import { HttpError } from './http';

export interface AuthUser { id: string; username: string; role: 'player' | 'admin'; rating: number }
declare module 'express-serve-static-core' { interface Request { user?: AuthUser } }

export const REFRESH_COOKIE = 'ca_refresh';
const REFRESH_DAYS = 30;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export const signAccess = (id: string, version: number) => jwt.sign({ sub: id, v: version }, env.jwtSecret, { algorithm: 'HS256', expiresIn: '20m' });

/** Checks signature and expiry, then the account: bans and password changes take effect at once. */
export async function authenticate(db: Database, token: string | undefined): Promise<AuthUser> {
  let p: jwt.JwtPayload;
  try { p = jwt.verify(token ?? '', env.jwtSecret, { algorithms: ['HS256'] }) as jwt.JwtPayload; }
  catch { throw new HttpError(401, 'unauthenticated', 'Sign in to continue.'); }
  const u = await db.one('SELECT id,username,role,status,token_version,rating FROM users WHERE id=$1', [p.sub]);
  if (!u || u.token_version !== p.v) throw new HttpError(401, 'unauthenticated', 'Sign in to continue.');
  if (u.status === 'banned') throw new HttpError(403, 'banned', 'This account has been suspended.');
  return { id: u.id, username: u.username, role: u.role, rating: u.rating };
}

export const requireUser = (db: Database) => (req: Request, _res: Response, next: NextFunction) => {
  authenticate(db, req.headers.authorization?.replace(/^Bearer /, '')).then((u) => { req.user = u; next(); }, next);
};
export const requireAdmin = (req: Request, _res: Response, next: NextFunction) =>
  next(req.user?.role === 'admin' ? undefined : new HttpError(403, 'forbidden', 'Administrators only.'));

export async function issueRefresh(db: Database, userId: string, family: string = randomUUID()) {
  const token = randomBytes(40).toString('base64url');
  await db.query(`INSERT INTO refresh_tokens (user_id,token_hash,family,expires_at) VALUES ($1,$2,$3,now()+interval '${REFRESH_DAYS} days')`, [userId, sha(token), family]);
  await db.query('DELETE FROM refresh_tokens WHERE user_id=$1 AND expires_at < now()', [userId]);
  return token;
}

/** One-time-use rotation. Replaying an old token after a short grace revokes the whole family. */
export async function rotateRefresh(db: Database, token: string) {
  const r = await db.one('SELECT *, now()-used_at > interval \'20 seconds\' AS stale FROM refresh_tokens WHERE token_hash=$1 AND expires_at > now()', [sha(token)]);
  if (!r) throw new HttpError(401, 'unauthenticated', 'Sign in to continue.');
  if (r.used_at && r.stale) {
    await db.query('DELETE FROM refresh_tokens WHERE family=$1', [r.family]);
    await db.query('INSERT INTO suspicious_events (user_id,kind,detail) VALUES ($1,$2,$3)', [r.user_id, 'refresh_token_reuse', '{}']);
    throw new HttpError(401, 'unauthenticated', 'Sign in to continue.');
  }
  await db.query('UPDATE refresh_tokens SET used_at=COALESCE(used_at,now()) WHERE id=$1', [r.id]);
  const u = await db.one('SELECT id,token_version,status FROM users WHERE id=$1', [r.user_id]);
  if (!u || u.status === 'banned') throw new HttpError(403, 'banned', 'This account has been suspended.');
  return { userId: u.id as string, version: u.token_version as number, refresh: await issueRefresh(db, u.id, r.family) };
}
export const revokeRefresh = (db: Database, token: string) => db.query('DELETE FROM refresh_tokens WHERE family=(SELECT family FROM refresh_tokens WHERE token_hash=$1)', [sha(token)]);

export const setRefreshCookie = (res: Response, token: string) =>
  res.cookie(REFRESH_COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: env.cookieSecure, path: '/api/auth', maxAge: REFRESH_DAYS * 864e5 });
