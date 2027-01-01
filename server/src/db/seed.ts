import bcrypt from 'bcryptjs';
import { DEFAULT_MISSIONS } from '@campus/shared';
import { env } from '../lib/env';
import type { Database } from './index';
import { loadSeedUniversities } from './universities';

export const SAMPLE_ACCOUNTS = [
  { email: 'admin@campusattack.local', username: 'Admin', password: 'Admin#2025', role: 'admin', home: 'buet' },
  { email: 'player1@campusattack.local', username: 'PadmaRaider', password: 'Player#2025', role: 'player', home: 'du' },
  { email: 'player2@campusattack.local', username: 'SundarbanFox', password: 'Player#2025', role: 'player', home: 'ku' },
];

/** Idempotent. Never overwrites what an admin has edited, and never restores what an admin has deleted. */
export async function seed(db: Database) {
  const removed = new Set((await db.query<{ id: string }>('SELECT id FROM removed_seeds')).map((r) => r.id));
  for (const u of loadSeedUniversities()) {
    if (removed.has(`university:${u.id}`)) continue;
    await db.query(
      `INSERT INTO universities (id,name,short,type,division,district,locality,lat,lng,scale,aka) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (id) DO NOTHING`,
      [u.id, u.name, u.short, u.type, u.division, u.district, u.locality, u.lat, u.lng, u.scale, u.aka],
    );
  }
  for (const m of DEFAULT_MISSIONS) {
    if (removed.has(`mission:${m.id}`)) continue;
    await db.query(
      `INSERT INTO missions (id,title,description,period,metric,op,target,reward,active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
      [m.id, m.title, m.description, m.period, m.metric, m.op, m.target, JSON.stringify(m.reward), m.active],
    );
  }
  const accounts: { email: string; username: string; password: string; role: string; home: string }[] = env.sampleAccounts ? [...SAMPLE_ACCOUNTS] : [];
  if (env.adminEmail && env.adminPassword) accounts.push({ email: env.adminEmail, username: 'GameMaster', password: env.adminPassword, role: 'admin', home: 'du' });
  for (const a of accounts) {
    if (await db.one('SELECT 1 FROM users WHERE lower(email)=lower($1) OR lower(username)=lower($2)', [a.email, a.username])) continue;
    await db.query('INSERT INTO users (email,username,password_hash,role,home_university_id,leaderboard_hidden) VALUES ($1,$2,$3,$4,$5,$6)', [a.email, a.username, await bcrypt.hash(a.password, 11), a.role, a.home, a.role === 'admin']);
  }
}
