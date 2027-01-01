/**
 * Balance report: plays AI-vs-AI matches with fixed seeds and prints how each attack performs,
 * how long matches last, and whether harder AIs really beat easier ones.
 *   npm run balance -- [matches]
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ATTACK_IDS, DEFAULT_CONFIG, type AttackId, type Difficulty, type Scope } from '@campus/shared';
import { loadSeedUniversities } from '../db/universities';
import { runAi } from './ai';
import { createMatch, step } from './engine';
import type { World } from './state';

export const seeded = (a: number) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export function simulate(seed: number, scope: Scope, diffs: Difficulty[], timeLimit: number, goal?: number, without?: { slot: number; attack: AttackId }) {
  const universities = loadSeedUniversities();
  const rng = seeded(seed);
  const w: World = { unis: new Map(universities.map((u) => [u.id, u])), rng, now: () => 0 };
  const s = createMatch({ id: `sim${seed}`, mode: 'conquest', scope, config: DEFAULT_CONFIG, universities, timeLimit, goal, players: diffs.map((d, i) => ({ kind: 'ai', name: `AI${i}`, difficulty: d })) }, w);
  const use = Object.fromEntries(ATTACK_IDS.map((a) => [a, { n: 0, hit: 0, dmg: 0, cap: 0, energy: 0, coins: 0, research: 0 }])) as unknown as Record<AttackId, Record<string, number>>;
  const curve: number[] = [];
  while (s.status === 'active') {
    if (without) s.players[without.slot].priv.cd[without.attack] = Infinity;
    const fx = step(s, 1, w); fx.merge(runAi(s, w));
    for (const b of fx.battles) { const u = use[b.type]; u.n++; u.hit += +b.success; u.dmg += b.damage; u.cap += +b.captured; u.energy += b.cost.energy; u.coins += b.cost.coins; u.research += b.cost.research; }
    if (Math.round(s.clock) % 120 === 0) curve.push(s.uids.filter((i) => s.campuses[i].owner !== null).length);
  }
  return { s, use, curve };
}

const SECTIONS = ['usage', 'ladder', ...ATTACK_IDS.map((a) => `without:${a}`)];

function section(name: string, N: number) {
  const div: Scope = { kind: 'division', division: 'Chattogram' };
  if (name === 'usage') {
    const tot = Object.fromEntries(ATTACK_IDS.map((a) => [a, { n: 0, hit: 0, dmg: 0, cap: 0, energy: 0, coins: 0, research: 0 }])) as unknown as Record<AttackId, Record<string, number>>;
    const len: number[] = [];
    for (let i = 0; i < N; i++) {
      const r = simulate(i + 1, { kind: 'major' }, ['hard', 'hard', 'hard'], 1500, 0.45);
      len.push(r.s.clock);
      if (i < 2) console.log('claimed campuses every 2 min:', r.curve.join(' '), '| of', r.s.uids.length);
      for (const a of ATTACK_IDS) for (const k of Object.keys(tot[a])) tot[a][k] += r.use[a][k];
    }
    const all = ATTACK_IDS.reduce((x, a) => x + tot[a].n, 0), caps = ATTACK_IDS.reduce((x, a) => x + tot[a].cap, 0);
    console.table(Object.fromEntries(ATTACK_IDS.map((a) => { const t = tot[a]; return [a, { 'use %': +((100 * t.n) / all).toFixed(1), 'hit %': +((100 * t.hit) / t.n).toFixed(0), 'dmg/use': Math.round(t.dmg / t.n), 'dmg per resource': +(t.dmg / (t.energy + t.coins / 5 + t.research / 3)).toFixed(2), 'captures %': +((100 * t.cap) / caps).toFixed(1) }]; })));
    len.sort((a, b) => a - b);
    console.log(`match length (s): median ${len[len.length >> 1]}, min ${len[0]}, max ${len.at(-1)}`);
  } else if (name === 'ladder') {
    for (const [a, b] of [['normal', 'easy'], ['hard', 'normal'], ['elite', 'hard']] as [Difficulty, Difficulty][]) {
      let win = 0;
      for (let i = 0; i < N; i++) { const flip = i % 2; win += +(simulate(100 + i, div, flip ? [b, a] : [a, b], 900, 0.6).s.outcome?.winner === flip); }
      console.log(`${a} beats ${b}: ${Math.round((100 * win) / N)}%`);
    }
  } else {
    // Does losing any single attack cripple a player? If so, that attack dominates the game.
    const attack = name.split(':')[1] as AttackId;
    let win = 0;
    for (let i = 0; i < N * 2; i++) { const slot = i % 2; win += +(simulate(500 + i, div, ['hard', 'hard'], 900, 0.6, { slot, attack }).s.outcome?.winner === slot); }
    console.log(`win rate without ${attack}: ${Math.round((50 * win) / N)}% (50% = no effect)`);
  }
}

if (process.argv[1]?.endsWith('balance.ts')) {
  const N = Number(process.argv[2] ?? 24), only = process.argv[3];
  if (only) section(only, N);
  else {
    // One process per section, four at a time.
    const queue = [...SECTIONS];
    const run = async () => {
      for (let n = queue.shift(); n; n = queue.shift()) {
        const { stdout } = await promisify(execFile)(process.execPath, [...process.execArgv, process.argv[1], String(N), n], { maxBuffer: 1e7 });
        process.stdout.write(stdout);
      }
    };
    await Promise.all([run(), run(), run(), run()]);
  }
}
