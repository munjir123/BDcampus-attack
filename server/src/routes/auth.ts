import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { Database } from '../db';
import { issueRefresh, REFRESH_COOKIE, requireUser, revokeRefresh, rotateRefresh, setRefreshCookie, signAccess } from '../lib/auth';
import { HttpError, parse, wrap } from '../lib/http';
import { loadProfile } from '../game/progress';

const password = z.string().min(8, 'Use at least 8 characters').max(72, 'Use at most 72 characters').regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number');
const register = z.object({
  email: z.email('Enter a valid email address').max(200), password,
  username: z.string().trim().min(3, 'Use at least 3 characters').max(20, 'Use at most 20 characters').regex(/^[\p{L}\p{M}\p{N}_ -]+$/u, 'Use letters, numbers, spaces, - or _'),
  homeUniversityId: z.string().max(40).optional(),
});
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 11);

export function authRoutes(db: Database) {
  const r = Router();
  const limit = rateLimit({ windowMs: 15 * 60_000, limit: 40, standardHeaders: true, legacyHeaders: false, skipSuccessfulRequests: true, message: { error: 'Too many attempts. Try again in a few minutes.', code: 'rate_limited' } });

  r.post('/register', limit, wrap(async (req, res) => {
    const v = parse(register, req.body);
    if (await db.one('SELECT 1 FROM users WHERE lower(email)=lower($1)', [v.email])) throw new HttpError(409, 'email_taken', 'An account with this email already exists.');
    if (await db.one('SELECT 1 FROM users WHERE lower(username)=lower($1)', [v.username])) throw new HttpError(409, 'name_taken', 'That commander name is taken.');
    const home = v.homeUniversityId && (await db.one('SELECT id FROM universities WHERE id=$1 AND active', [v.homeUniversityId]));
    const u = await db.one('INSERT INTO users (email,username,password_hash,home_university_id) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id,token_version', [v.email, v.username, await bcrypt.hash(v.password, 11), home ? home.id : null]);
    if (!u) throw new HttpError(409, 'name_taken', 'That email or commander name is taken.');
    await db.query(`INSERT INTO inventory (user_id,item_id,qty) VALUES ($1,'energy_cell',2),($1,'repair_kit',1)`, [u.id]);
    setRefreshCookie(res, await issueRefresh(db, u.id));
    return { token: signAccess(u.id, u.token_version), profile: await loadProfile(db, u.id) };
  }));

  r.post('/login', limit, wrap(async (req, res) => {
    const v = parse(z.object({ email: z.string().max(200), password: z.string().max(200) }), req.body);
    const u = await db.one('SELECT id,password_hash,token_version,status FROM users WHERE lower(email)=lower($1)', [v.email]);
    // Always hash, so response time does not reveal which emails exist.
    const ok = await bcrypt.compare(v.password, u?.password_hash ?? DUMMY_HASH);
    if (!u || !ok) throw new HttpError(401, 'bad_credentials', 'Email or password is incorrect.');
    if (u.status === 'banned') throw new HttpError(403, 'banned', 'This account has been suspended.');
    setRefreshCookie(res, await issueRefresh(db, u.id));
    return { token: signAccess(u.id, u.token_version), profile: await loadProfile(db, u.id) };
  }));

  r.post('/refresh', wrap(async (req, res) => {
    const t = req.cookies?.[REFRESH_COOKIE];
    if (!t) throw new HttpError(401, 'unauthenticated', 'Sign in to continue.');
    const o = await rotateRefresh(db, t);
    setRefreshCookie(res, o.refresh);
    return { token: signAccess(o.userId, o.version), profile: await loadProfile(db, o.userId) };
  }));

  r.post('/logout', wrap(async (req, res) => {
    const t = req.cookies?.[REFRESH_COOKIE];
    if (t) await revokeRefresh(db, t);
    res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
  }));

  r.post('/password', requireUser(db), limit, wrap(async (req, res) => {
    const v = parse(z.object({ current: z.string().max(200), next: password }), req.body), id = req.user!.id;
    const u = await db.one('SELECT password_hash FROM users WHERE id=$1', [id]);
    if (!(await bcrypt.compare(v.current, u!.password_hash))) throw new HttpError(400, 'bad_credentials', 'Your current password is incorrect.');
    const n = await db.one('UPDATE users SET password_hash=$2, token_version=token_version+1 WHERE id=$1 RETURNING token_version', [id, await bcrypt.hash(v.next, 11)]);
    await db.query('DELETE FROM refresh_tokens WHERE user_id=$1', [id]); // signs out every other device
    setRefreshCookie(res, await issueRefresh(db, id));
    return { token: signAccess(id, n!.token_version) };
  }));
  return r;
}
