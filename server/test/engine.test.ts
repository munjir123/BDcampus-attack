import { beforeEach, describe, expect, it } from 'vitest';
import { attackCost, DEFAULT_CONFIG, maxHpOf, neighborsOf, type Difficulty, type GameMode, type Scope } from '@campus/shared';
import { loadSeedUniversities } from '../src/db/universities';
import { runAi } from '../src/engine/ai';
import { act, createMatch, forfeit, ownedBy, patchFor, step, viewFor } from '../src/engine/engine';
import { seeded } from '../src/engine/balance';
import type { MatchState, World } from '../src/engine/state';

const universities = loadSeedUniversities();
let w: World, now: number;
const make = (o: Partial<{ mode: GameMode; scope: Scope; ai: Difficulty[]; goal: number; timeLimit: number; home: string }> = {}) =>
  createMatch({ id: 'm', mode: o.mode ?? 'ai', scope: o.scope ?? { kind: 'division', division: 'Sylhet' }, config: DEFAULT_CONFIG, universities, goal: o.goal, timeLimit: o.timeLimit,
    players: [{ kind: 'human', userId: 'u1', name: 'Me', home: o.home ?? 'sust' }, ...(o.ai ?? ['normal']).map((d, i) => ({ kind: 'ai' as const, name: `AI${i}`, difficulty: d }))] }, w);
const rich = (s: MatchState, slot = 0) => Object.assign(s.players[slot].priv, { coins: 1e5, energy: 1e5, research: 1e5 });
const target = (s: MatchState) => neighborsOf(s.players[0].home, s.edges).find((id) => s.campuses[id].owner === null)!;
beforeEach(() => { now = 1e6; w = { unis: new Map(universities.map((u) => [u.id, u])), rng: seeded(7), now: () => now }; });

describe('attacks', () => {
  it('charges the exact cost and starts the cooldown', () => {
    const s = make(), before = { ...s.players[0].priv }, c = attackCost('student', 1, s.config);
    expect(act(s, 0, { kind: 'attack', attack: 'student', target: target(s) }, w).result.ok).toBe(true);
    expect(s.players[0].priv.energy).toBe(before.energy - c.energy);
    expect(act(s, 0, { kind: 'attack', attack: 'student', target: target(s) }, w).result.code).toBe('cooldown');
  });
  it('rejects unaffordable, unreachable, own, unknown and protected targets without side effects', () => {
    const s = make(), t = target(s), far = s.uids.find((id) => id !== s.players[0].home && !neighborsOf(s.players[0].home, s.edges).includes(id) && s.campuses[id].owner === null)!;
    const snap = () => JSON.stringify([s.players[0].priv, s.campuses]);
    expect(act(s, 0, { kind: 'attack', attack: 'mega', target: t }, w).result.code).toBe('cooldown'); // no opening Mega
    s.players[0].priv.cd = {}; s.players[0].priv.coins = 50;
    const before = snap();
    expect(act(s, 0, { kind: 'attack', attack: 'mega', target: t }, w).result.code).toBe('resources');
    expect(act(s, 0, { kind: 'attack', attack: 'cyber', target: far }, w).result.code).toBe('not_adjacent');
    expect(act(s, 0, { kind: 'attack', attack: 'cyber', target: s.players[0].home }, w).result.code).toBe('own_campus');
    expect(act(s, 0, { kind: 'attack', attack: 'cyber', target: 'nope' }, w).result.code).toBe('bad_target');
    expect(act(s, 0, { kind: 'attack', attack: 'cyber', target: t, from: s.players[1].home }, w).result.code).toBe('bad_source');
    expect(snap()).toBe(before);
    s.campuses[t].graceUntil = 99;
    expect(act(s, 0, { kind: 'attack', attack: 'cyber', target: t }, w).result.code).toBe('protected');
  });
  it('only lets capture-capable attacks take a broken campus', () => {
    const s = make(), t = target(s); rich(s); w.rng = () => 0.3;
    s.campuses[t].hp = 5;
    const a = act(s, 0, { kind: 'attack', attack: 'cyber', target: t }, w).result.battle!;
    expect(a).toMatchObject({ success: true, captured: false, breached: true });
    expect(s.campuses[t]).toMatchObject({ owner: null, hp: 1 });
    expect(act(s, 0, { kind: 'attack', attack: 'student', target: t }, w).result.battle!.captured).toBe(true);
    expect(s.campuses[t].owner).toBe(0);
    expect(s.players[0].score.captures).toBe(1);
  });
  it('never captures on a failed roll', () => {
    const s = make(), t = target(s); rich(s); w.rng = () => 0.999;
    s.campuses[t].hp = 1;
    expect(act(s, 0, { kind: 'attack', attack: 'tech', target: t }, w).result.battle).toMatchObject({ success: false, captured: false });
  });
  it('applies the special effects of each attack', () => {
    const s = make({ scope: { kind: 'division', division: 'Dhaka' }, home: 'du' }), t = target(s); rich(s); w.rng = () => 0.3;
    act(s, 0, { kind: 'attack', attack: 'research', target: t }, w);
    expect(s.campuses[t].disruptedUntil).toBe(30);
    s.campuses[t].def = [{ id: 'wall', level: 1, absorb: 500, until: 99 }];
    expect(act(s, 0, { kind: 'attack', attack: 'knowledge', target: t }, w).result.battle!.stripped).toBe('wall');
    s.campuses[t].hp = 1e5; s.players[0].priv.cd = {};
    const a1 = act(s, 0, { kind: 'attack', attack: 'ai', target: t }, w).result.battle!; s.players[0].priv.cd = {};
    const a2 = act(s, 0, { kind: 'attack', attack: 'ai', target: t }, w).result.battle!;
    expect(a2.damage).toBeGreaterThan(a1.damage * 1.1);
    s.players[0].priv.cd = {};
    expect(act(s, 0, { kind: 'attack', attack: 'mega', target: t }, w).result.battle!.splash.length).toBeGreaterThan(0);
  });
});

describe('surprise mission', () => {
  it('hides the answer, reaches any campus, and resolves by correctness', () => {
    const s = make(), far = s.uids.find((id) => s.campuses[id].owner === null && !neighborsOf(s.players[0].home, s.edges).includes(id))!; rich(s);
    const { result } = act(s, 0, { kind: 'attack', attack: 'mission', target: far }, w);
    expect(result.quiz!.options).toHaveLength(4);
    expect(JSON.stringify(result) + JSON.stringify(viewFor(s, 0, new Set(), now))).not.toContain('"answer"');
    const r = act(s, 0, { kind: 'answer', quizId: result.quiz!.id, choice: s.quizzes[0].answer }, w).result;
    expect(r.battle).toMatchObject({ success: true, type: 'mission' });
    expect(act(s, 0, { kind: 'answer', quizId: result.quiz!.id, choice: 0 }, w).result.code).toBe('no_quiz');
  });
  it('fails when time runs out, even with the right answer', () => {
    const s = make(); rich(s);
    const q = act(s, 0, { kind: 'attack', attack: 'mission', target: target(s) }, w).result.quiz!;
    const right = s.quizzes[0].answer; now += 15001;
    expect(act(s, 0, { kind: 'answer', quizId: q.id, choice: right }, w).result.battle!.success).toBe(false);
  });
});

describe('defense, upgrades and items', () => {
  it('limits slots, blocks with Emergency Protection, and expires', () => {
    const s = make(), h = s.players[0].home; rich(s); rich(s, 1);
    expect(act(s, 0, { kind: 'defend', defense: 'shield', target: h }, w).result.ok).toBe(true);
    expect(act(s, 0, { kind: 'defend', defense: 'emergency', target: h }, w).result.ok).toBe(true);
    expect(act(s, 0, { kind: 'defend', defense: 'wall', target: h }, w).result.code).toBe('slots');
    expect(act(s, 1, { kind: 'attack', attack: 'mission', target: h }, w).result.code).toBe('protected');
    expect(act(s, 0, { kind: 'defend', defense: 'wall', target: s.players[1].home }, w).result.code).toBe('not_owner');
    for (let i = 0; i < 80; i++) step(s, 1, w);
    expect(s.campuses[h].def).toHaveLength(0);
  });
  it('raises stats with upgrades and stops at the maximum', () => {
    const s = make(), h = s.players[0].home; rich(s);
    const before = maxHpOf(s.campuses[h], w.unis.get(h)!, s.config);
    for (let i = 0; i < 5; i++) expect(act(s, 0, { kind: 'upgrade', upgrade: 'cyber', target: h }, w).result.ok).toBe(true);
    expect(act(s, 0, { kind: 'upgrade', upgrade: 'cyber', target: h }, w).result.code).toBe('max');
    expect(maxHpOf(s.campuses[h], w.unis.get(h)!, s.config)).toBeGreaterThan(before + 400);
  });
  it('caps items per match', () => {
    const s = make();
    for (let i = 0; i < 3; i++) expect(act(s, 0, { kind: 'item', item: 'coin_crate' }, w).result.ok).toBe(true);
    expect(act(s, 0, { kind: 'item', item: 'coin_crate' }, w).result.code).toBe('item_limit');
  });
});

describe('match flow', () => {
  it('starts everyone inside the contested division, even when the home campus is elsewhere', () => {
    const s = make({ mode: 'division', scope: { kind: 'division', division: 'Barishal' }, home: 'ku', ai: ['easy', 'easy'], goal: 0.6 });
    for (const p of s.players) expect(s.objective.uids).toContain(p.home);
  });
  it('ends when the control goal is met', () => {
    const s = make({ goal: 0.5 }); rich(s); w.rng = () => 0.3;
    s.objective.uids.filter((id) => s.campuses[id].owner === null).slice(0, s.objective.target - 2).forEach((id) => { s.campuses[id].owner = 0; });
    const t = s.objective.uids.find((id) => s.campuses[id].owner === null && neighborsOf(id, s.edges).some((n) => s.campuses[n].owner === 0))!;
    s.campuses[t].hp = 1;
    act(s, 0, { kind: 'attack', attack: 'student', target: t }, w);
    expect(s.outcome?.winner).toBe(0);
    expect(act(s, 0, { kind: 'attack', attack: 'student', target: t }, w).result.code).toBe('finished');
  });
  it('scores Time Attack at the limit', () => {
    const s = make({ mode: 'time', ai: [], timeLimit: 180 });
    for (let i = 0; i < 181; i++) step(s, 1, w);
    expect(s).toMatchObject({ status: 'finished', outcome: { winner: null, stars: 0 } });
  });
  it('turns a leaving player\'s campuses neutral and ends a duel', () => {
    const s = make(); forfeit(s, 0, w);
    expect(ownedBy(s, 0)).toHaveLength(0);
    expect(s.outcome?.winner).toBe(1);
  });
  it('never leaks opponents\' private data', () => {
    const s = make(), fx = step(s, 1, w);
    s.players[1].priv.coins = 987654;
    expect(JSON.stringify([viewFor(s, 0, new Set(), now), patchFor(s, 0, fx, new Set(), now)])).not.toContain('987654');
  });
  it('plays full AI games in every mode with consistent state', () => {
    for (const scope of [{ kind: 'all' as const }, { kind: 'division' as const, division: 'Mymensingh' as const }]) {
      const s = createMatch({ id: 'x', mode: 'conquest', scope, config: DEFAULT_CONFIG, universities, goal: 0.6, timeLimit: 400, players: ['easy', 'normal', 'elite'].map((d, i) => ({ kind: 'ai' as const, name: `A${i}`, difficulty: d as Difficulty })) }, w);
      while (s.status === 'active') {
        step(s, 1, w); runAi(s, w);
        for (const p of s.players) for (const k of ['coins', 'energy', 'research'] as const) expect(p.priv[k]).toBeGreaterThanOrEqual(0);
        for (const id of s.uids) { const c = s.campuses[id]; if (c.hp < 0 || c.hp > maxHpOf(c, w.unis.get(id)!, s.config) + 1) throw new Error(`hp out of range at ${id}`); }
      }
      expect(s.outcome?.winner).not.toBeNull();
    }
  });
});
