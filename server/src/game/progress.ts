import { ACHIEVEMENTS, ITEMS, levelForXp, xpForLevel, type ItemId, type Profile, type RewardBundle } from '@campus/shared';
import type { Db } from '../db';

export interface Toast { kind: 'achievement' | 'mission' | 'level' | 'reward' | 'info'; title: string; body: string; icon?: string }

export const dayKey = (d = new Date()) => new Date(d.getTime() + 6 * 3600e3).toISOString().slice(0, 10); // Bangladesh time, UTC+6
export const weekKey = (d = new Date()) => {
  const t = new Date(`${dayKey(d)}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 1) % 7)); // weeks start on Saturday in Bangladesh
  return `w${t.toISOString().slice(0, 10)}`;
};
export const periodKey = (p: 'daily' | 'weekly') => (p === 'daily' ? dayKey() : weekKey());

export const describeReward = (r: RewardBundle) => [
  r.coins && `${r.coins} coins`, r.energy && `${r.energy} energy`, r.research && `${r.research} research`, r.reputation && `${r.reputation} reputation`, r.xp && `${r.xp} XP`,
  ...Object.entries(r.items ?? {}).map(([id, n]) => `${n}× ${ITEMS[id as ItemId].name}`),
].filter(Boolean).join(', ');

export async function notify(db: Db, userId: string, t: Toast) {
  await db.query('INSERT INTO notifications (user_id,kind,title,body) VALUES ($1,$2,$3,$4)', [userId, t.kind, t.title, t.body]);
}

/** Adds a reward to the account vault and handles level-ups. Call inside a transaction. */
export async function grant(db: Db, userId: string, r: RewardBundle): Promise<Toast[]> {
  const toasts: Toast[] = [];
  const row = await db.one<{ xp: number }>(
    `UPDATE users SET coins=coins+$2, energy=energy+$3, research=research+$4, reputation=reputation+$5, xp=xp+$6 WHERE id=$1 RETURNING xp`,
    [userId, r.coins ?? 0, r.energy ?? 0, r.research ?? 0, r.reputation ?? 0, r.xp ?? 0],
  );
  for (const [id, n] of Object.entries(r.items ?? {})) {
    await db.query('INSERT INTO inventory (user_id,item_id,qty) VALUES ($1,$2,$3) ON CONFLICT (user_id,item_id) DO UPDATE SET qty=inventory.qty+$3', [userId, id, n]);
  }
  if (row && r.xp) {
    const before = levelForXp(row.xp - r.xp), after = levelForXp(row.xp);
    if (after > before) {
      let coins = 0; for (let l = before + 1; l <= after; l++) coins += 80 + 20 * l;
      await db.query('UPDATE users SET coins=coins+$2 WHERE id=$1', [userId, coins]);
      const t: Toast = { kind: 'level', title: `Level ${after} reached`, body: `${coins} coins were added to your vault` };
      toasts.push(t); await notify(db, userId, t);
    }
  }
  return toasts;
}

/** Feeds gameplay facts into lifetime stats, missions and achievements. Call inside a transaction. */
export async function record(db: Db, userId: string, metrics: { metric: string; op: 'add' | 'max'; value: number }[]): Promise<Toast[]> {
  const toasts: Toast[] = [];
  const merged = new Map<string, { op: 'add' | 'max'; value: number }>();
  for (const m of metrics) {
    const x = merged.get(m.metric);
    if (!x) merged.set(m.metric, { op: m.op, value: m.value });
    else x.value = m.op === 'add' ? x.value + m.value : Math.max(x.value, m.value);
  }
  for (const [metric, { op, value }] of merged) {
    const set = op === 'add' ? 'user_stats.value + excluded.value' : 'GREATEST(user_stats.value, excluded.value)';
    const stat = await db.one<{ value: number }>(`INSERT INTO user_stats (user_id,metric,value) VALUES ($1,$2,$3) ON CONFLICT (user_id,metric) DO UPDATE SET value=${set} RETURNING value`, [userId, metric, value]);
    for (const a of ACHIEVEMENTS) {
      if (a.metric !== metric || stat!.value < a.target) continue;
      const won = await db.one('INSERT INTO user_achievements (user_id,achievement_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING 1 AS ok', [userId, a.id]);
      if (!won) continue;
      const t: Toast = { kind: 'achievement', title: a.name, body: describeReward(a.reward), icon: a.icon };
      toasts.push(t); await notify(db, userId, { ...t, title: `Badge earned: ${a.name}` });
      toasts.push(...(await grant(db, userId, a.reward)));
    }
    const missions = await db.query<{ id: string; title: string; period: 'daily' | 'weekly'; op: string; target: number }>('SELECT id,title,period,op,target FROM missions WHERE active AND metric=$1', [metric]);
    for (const m of missions) {
      const mset = m.op === 'add' ? 'LEAST(mission_progress.progress + excluded.progress, $5)' : 'LEAST(GREATEST(mission_progress.progress, excluded.progress), $5)';
      const old = await db.one<{ progress: number }>('SELECT progress FROM mission_progress WHERE user_id=$1 AND mission_id=$2 AND period_key=$3', [userId, m.id, periodKey(m.period)]);
      const p = await db.one<{ progress: number }>(
        `INSERT INTO mission_progress (user_id,mission_id,period_key,progress) VALUES ($1,$2,$3,LEAST($4::int,$5::int)) ON CONFLICT (user_id,mission_id,period_key) DO UPDATE SET progress=${mset} RETURNING progress`,
        [userId, m.id, periodKey(m.period), value, m.target],
      );
      if (p!.progress >= m.target && (old?.progress ?? 0) < m.target) {
        const t: Toast = { kind: 'mission', title: `Mission complete: ${m.title}`, body: 'Claim the reward in Missions' };
        toasts.push(t); await notify(db, userId, t);
      }
    }
  }
  return toasts;
}

export async function loadProfile(db: Db, userId: string): Promise<Profile | null> {
  const u = await db.one('SELECT * FROM users WHERE id=$1', [userId]);
  if (!u) return null;
  const level = levelForXp(u.xp);
  const yesterday = dayKey(new Date(Date.now() - 864e5));
  return {
    id: u.id, email: u.email, username: u.username, role: u.role, avatar: u.avatar, homeUniversityId: u.home_university_id,
    xp: u.xp, level, levelFloor: xpForLevel(level), levelCeil: xpForLevel(level + 1), coins: u.coins, energy: u.energy, research: u.research, reputation: u.reputation,
    rating: u.rating, campaignStage: u.campaign_stage, dailyAvailable: u.last_daily !== dayKey(),
    loginStreak: u.last_daily === dayKey() || u.last_daily === yesterday ? u.login_streak : 0, settings: u.settings, createdAt: u.created_at,
  };
}
