import { config } from 'dotenv';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { SERVER_ROOT } from './paths';

config({ path: resolve(SERVER_ROOT, '../.env'), quiet: true });
const e = process.env;
const production = e.NODE_ENV === 'production';
const pgliteDir = e.PGLITE_DIR || './.data/pglite';
const dataDir = pgliteDir === 'memory' ? null : isAbsolute(pgliteDir) ? pgliteDir : resolve(SERVER_ROOT, '..', pgliteDir);

function secret() {
  if (e.JWT_SECRET && e.JWT_SECRET.length >= 32) return e.JWT_SECRET;
  if (production) throw new Error('JWT_SECRET must be set to at least 32 characters in production');
  if (!dataDir) return randomBytes(32).toString('hex');
  // Development: keep one generated secret on disk so sign-ins survive restarts.
  const file = resolve(dirname(dataDir), 'dev-jwt-secret');
  if (!existsSync(file)) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 }); }
  return readFileSync(file, 'utf8').trim();
}

if (production && !e.DATABASE_URL) throw new Error('DATABASE_URL is required in production');

export const env = {
  production,
  port: Number(e.PORT ?? 4000),
  databaseUrl: e.DATABASE_URL || null,
  dataDir,
  jwtSecret: secret(),
  origins: (e.CORS_ORIGINS ?? 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
  cookieSecure: e.COOKIE_SECURE ? e.COOKIE_SECURE === '1' : production,
  trustProxy: Number(e.TRUST_PROXY ?? 0),
  sampleAccounts: e.SEED_SAMPLE_ACCOUNTS ? ['1', 'true', 'yes'].includes(e.SEED_SAMPLE_ACCOUNTS.toLowerCase()) : !production,
  adminEmail: e.ADMIN_EMAIL || null,
  adminPassword: e.ADMIN_PASSWORD || null,
};
