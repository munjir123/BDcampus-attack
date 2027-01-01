import {
  attackCost, buildEdges, campusStats, canAfford, clamp, DEFENSE_START, defenseLevelCost, defenseSlots, defenseStrength,
  DIFFICULTY, distanceKm, estimate, incomeOf, isImmune, isMaxDefense, isMaxUpgrade, ITEMS, maxHpOf, neighborsOf, scopeCampuses,
  SLOT_NAMES, UPGRADE_START, upgradeCost,
  type ActionResult, type AttackId, type BattleReport, type CampusState, type Cost, type Difficulty, type EventKind, type GameAction,
  type GameConfig, type GameMode, type MatchPatch, type MatchPlayer, type MatchView, type Scope, type University,
} from '@campus/shared';
import { makeQuiz } from './quiz';
import { Effects, type EnginePlayer, type MatchState, type Quiz, type World } from './state';

const fail = (code: string, error: string): ActionResult => ({ ok: false, code, error });
const pay = (r: Cost, c: Cost) => { r.coins -= c.coins; r.energy -= c.energy; r.research -= c.research; };
const uni = (w: World, id: string): University => {
  const u = w.unis.get(id);
  if (!u) throw new Error(`Unknown campus ${id}`);
  return u;
};

/** Starting resources would cover a Mega Attack, so it is locked while everyone settles in. */
const MEGA_WARMUP = 75;

export const ownedBy = (s: MatchState, slot: number) => s.uids.filter((id) => s.campuses[id].owner === slot);

function event(s: MatchState, fx: Effects, kind: EventKind, slot: number | null, text: string, uid?: string) {
  fx.events.push({ id: `${s.id}-${s.seq++}`, clock: s.clock, kind, slot, uid, text });
}

// ---------------------------------------------------------------- creation

export interface PlayerSetup { kind: 'human' | 'ai'; userId?: string; name: string; difficulty?: Difficulty; home?: string | null }
/** Multiplayer wins earned faster than this, or without a capture, count as walkovers. */
const WALKOVER_S = 120;

export interface MatchSetup {
  id: string; mode: GameMode; scope: Scope; stage?: number | null; players: PlayerSetup[]; config: GameConfig;
  timeLimit?: number | null; goal?: number; rated?: boolean; universities: University[];
}

/** Gives every player a distinct start: requested homes first, then the campus farthest from all others. */
function assignHomes(setup: MatchSetup, uids: string[], w: World) {
  const homes: (string | null)[] = setup.players.map(() => null);
  const taken = new Set<string>();
  setup.players.forEach((p, i) => {
    if (p.home && uids.includes(p.home) && !taken.has(p.home)) { homes[i] = p.home; taken.add(p.home); }
  });
  homes.forEach((h, i) => {
    if (h) return;
    const ranked = uids.filter((id) => !taken.has(id)).map((id) => {
      const d = taken.size ? Math.min(...[...taken].map((t) => distanceKm(uni(w, id), uni(w, t)))) : 1;
      return { id, v: d * (0.75 + 0.5 * w.rng()) };
    }).sort((a, b) => b.v - a.v);
    homes[i] = ranked[0].id; taken.add(ranked[0].id);
  });
  return homes as string[];
}

export function createMatch(setup: MatchSetup, w: World): MatchState {
  const cfg = structuredClone(setup.config);
  const { uids, objective } = scopeCampuses(setup.universities, setup.scope);
  if (uids.length < setup.players.length * 2) throw new Error('Not enough campuses for this many players');
  const edges = buildEdges(uids.map((id) => uni(w, id)));
  // Everyone starts inside the contested area: border campuses do not count toward the goal.
  const homes = assignHomes(setup, objective.length >= setup.players.length ? objective : uids, w);
  const campuses: Record<string, CampusState> = {};
  for (const id of uids) {
    campuses[id] = { owner: null, hp: 0, up: { ...UPGRADE_START }, def: [], lastHit: -999, graceUntil: 0, disruptedUntil: 0, homeOf: null };
  }
  const boost = setup.mode === 'time' ? 2 : 1;
  const players: EnginePlayer[] = setup.players.map((p, slot) => {
    const c = campuses[homes[slot]];
    c.owner = slot; c.homeOf = slot; c.up.innovation = 1; c.up.energy = 1; c.up.research = 1;
    return {
      slot, kind: p.kind, userId: p.userId ?? null, name: p.name, difficulty: p.difficulty ?? null, home: homes[slot], alive: true, forfeited: false,
      score: { attack: 0, defense: 0, captures: 0, lost: 0, won: 0, fought: 0, defended: 0 },
      nextThink: 4 + slot, xpPaid: 0,
      priv: {
        coins: cfg.economy.startCoins * boost, energy: cfg.economy.startEnergy * boost, research: cfg.economy.startResearch * boost,
        reputation: 0, xp: 0, cd: { mega: MEGA_WARMUP }, defCd: {}, defLv: { ...DEFENSE_START }, itemsUsed: 0, aiFocus: null,
      },
    };
  });
  for (const id of uids) campuses[id].hp = maxHpOf(campuses[id], uni(w, id), cfg);
  if (setup.mode === 'time') cfg.economy.baseEnergyPerMin *= 2;
  const kind = setup.mode === 'time' ? 'time' : setup.goal ? 'control' : 'most';
  return {
    id: setup.id, mode: setup.mode, rated: !!setup.rated, scope: setup.scope, stage: setup.stage ?? null, status: 'active', clock: 0, timeLimit: setup.timeLimit ?? null,
    objective: { kind, target: kind === 'control' ? Math.max(2, Math.ceil(objective.length * setup.goal!)) : 0, uids: objective },
    uids, edges, players, campuses, config: cfg, quizzes: [], seq: 1, outcome: null,
  };
}

// ---------------------------------------------------------------- time

/** Advances the match clock. Solo matches only tick while their player is connected, so nothing is lost offline. */
export function step(s: MatchState, dt: number, w: World): Effects {
  const fx = new Effects();
  if (s.status !== 'active') return fx;
  s.clock += dt;
  const e = s.config.economy, scaleOf = (id: string) => uni(w, id);

  for (const p of s.players) {
    if (!p.alive) continue;
    const inc = incomeOf(p.slot, s.campuses, scaleOf, s.clock, s.config, p.priv.reputation);
    const k = (dt / 60) * (p.difficulty ? DIFFICULTY[p.difficulty].income : 1);
    p.priv.coins += inc.coins * k;
    p.priv.research += inc.research * k;
    p.priv.reputation += inc.reputation * k;
    p.priv.xp += inc.xp * k;
    if (p.priv.energy < inc.energyCap) p.priv.energy = Math.min(inc.energyCap, p.priv.energy + inc.energy * k);
  }
  for (const id of s.uids) {
    const c = s.campuses[id];
    if (c.def.length) {
      const live = c.def.filter((d) => d.until > s.clock);
      if (live.length !== c.def.length) { c.def = live; fx.dirty.add(id); }
    }
    if (s.clock - c.lastHit < e.regenDelay) continue;
    const max = maxHpOf(c, uni(w, id), s.config);
    if (c.hp < max) { c.hp = Math.min(max, c.hp + (max * e.regenPctPerSec * dt) / 100); fx.dirty.add(id); }
  }
  for (const q of [...s.quizzes]) if (q.expiresAt <= w.now()) finishQuiz(s, q, false, w, fx);
  checkEnd(s, w, fx);
  return fx;
}

// ---------------------------------------------------------------- actions

export function act(s: MatchState, slot: number, a: GameAction, w: World): { result: ActionResult; fx: Effects } {
  const fx = new Effects();
  const p = s.players[slot];
  let result: ActionResult;
  if (s.status !== 'active') result = fail('finished', 'This match is over.');
  else if (!p?.alive) result = fail('eliminated', 'You no longer hold a campus in this match.');
  else {
    switch (a.kind) {
      case 'attack': result = attack(s, p, a.attack, a.target, a.from, w, fx); break;
      case 'answer': result = answer(s, p, a.quizId, a.choice, w, fx); break;
      case 'defend': result = defend(s, p, a.defense, a.target, fx, w); break;
      case 'upgrade': result = upgrade(s, p, a.upgrade, a.target, fx, w); break;
      case 'upgradeDefense': result = upgradeDefense(s, p, a.defense, fx); break;
      case 'item': result = useItem(s, p, a.item, a.target, w, fx); break;
      default: result = fail('unknown', 'Unknown action.');
    }
    if (result.ok) checkEnd(s, w, fx);
  }
  return { result, fx };
}

/** Strongest owned campus that can reach the target. */
export function bestSource(s: MatchState, slot: number, target: string, range: 'adjacent' | 'any', w: World): string | null {
  const pool = range === 'any' ? ownedBy(s, slot) : neighborsOf(target, s.edges).filter((id) => s.campuses[id].owner === slot);
  let best: string | null = null, v = -1;
  for (const id of pool) { const x = campusStats(s.campuses[id], uni(w, id), s.config).attack; if (x > v) { v = x; best = id; } }
  return best;
}

export function preview(s: MatchState, slot: number, id: AttackId, from: string, target: string, w: World) {
  const p = s.players[slot];
  const support = neighborsOf(target, s.edges).filter((n) => s.campuses[n].owner === slot).length;
  return estimate({
    attack: id, from: s.campuses[from], fromUni: uni(w, from), to: s.campuses[target], toUni: uni(w, target), clock: s.clock, support,
    aiStacks: p.priv.aiFocus?.uid === target ? p.priv.aiFocus.stacks : 0, cfg: s.config,
  });
}

/** Every rule an attack must satisfy. Also used by the AI, so it plays by the same rules. */
export function checkAttack(s: MatchState, p: EnginePlayer, id: AttackId, target: string, from: string | undefined, w: World): ActionResult & { from?: string } {
  const cfg = s.config.attacks[id];
  const c = s.campuses[target];
  if (!cfg?.enabled) return fail('disabled', 'This attack is not available.');
  if (!c) return fail('bad_target', 'That campus is not in this match.');
  if (c.owner === p.slot) return fail('own_campus', 'You already own this campus.');
  if (isImmune(c, s.clock, s.config)) return fail('protected', 'This campus is protected right now.');
  if ((p.priv.cd[id] ?? 0) > s.clock) return fail('cooldown', `${cfg.name} is recharging.`);
  if (!canAfford(p.priv, attackCost(id, ownedBy(s, p.slot).length, s.config))) return fail('resources', `Not enough resources for ${cfg.name}.`);
  let src = bestSource(s, p.slot, target, cfg.range, w);
  if (from && from !== src) {
    if (s.campuses[from]?.owner !== p.slot) return fail('bad_source', 'You do not own the attacking campus.');
    if (cfg.range === 'adjacent' && !neighborsOf(target, s.edges).includes(from)) return fail('not_adjacent', 'That campus is not linked to the target.');
    src = from;
  }
  if (!src) return fail('not_adjacent', 'Out of reach. Attack campuses linked to your territory.');
  return { ok: true, from: src };
}

function attack(s: MatchState, p: EnginePlayer, id: AttackId, target: string, from: string | undefined, w: World, fx: Effects): ActionResult {
  const chk = checkAttack(s, p, id, target, from, w);
  if (!chk.ok) return chk;
  if (id === 'mission' && s.quizzes.some((q) => q.slot === p.slot)) return fail('quiz_open', 'Finish your current mission first.');
  const cost = attackCost(id, ownedBy(s, p.slot).length, s.config);
  pay(p.priv, cost);
  p.priv.cd[id] = s.clock + s.config.attacks[id].cooldown;
  if (id === 'mission' && p.kind === 'human') {
    const q = makeQuiz([...w.unis.values()], p.slot, chk.from!, target, w.now(), w.rng);
    s.quizzes.push(q);
    return { ok: true, quiz: quizView(q, w.now()) };
  }
  // An AI commander "answers" with a fixed skill per difficulty.
  const forced = id === 'mission' ? w.rng() < DIFFICULTY[p.difficulty ?? 'normal'].quiz : undefined;
  return { ok: true, battle: resolve(s, p, id, chk.from!, target, cost, w, fx, forced) };
}

function answer(s: MatchState, p: EnginePlayer, quizId: string, choice: number, w: World, fx: Effects): ActionResult {
  const q = s.quizzes.find((x) => x.id === quizId && x.slot === p.slot);
  if (!q) return fail('no_quiz', 'That mission has already ended.');
  const battle = finishQuiz(s, q, q.expiresAt > w.now() && choice === q.answer, w, fx);
  return battle ? { ok: true, battle } : fail('protected', 'The target is no longer available.');
}

function finishQuiz(s: MatchState, q: Quiz, correct: boolean, w: World, fx: Effects) {
  s.quizzes = s.quizzes.filter((x) => x !== q);
  const p = s.players[q.slot], c = s.campuses[q.target];
  if (!p.alive || c.owner === q.slot || isImmune(c, s.clock, s.config)) return null;
  const src = s.campuses[q.from].owner === q.slot ? q.from : bestSource(s, q.slot, q.target, 'any', w);
  return src ? resolve(s, p, 'mission', src, q.target, attackCost('mission', ownedBy(s, q.slot).length, s.config), w, fx, correct) : null;
}

/** Applies damage to active defenses first, then to the campus itself. */
function applyDamage(c: CampusState, amount: number, clock: number) {
  let left = amount, absorbed = 0;
  for (const d of c.def) {
    if (left <= 0) break;
    const k = Math.min(d.absorb, left); d.absorb -= k; left -= k; absorbed += k;
  }
  c.hp = Math.max(0, c.hp - left); c.lastHit = clock;
  return { absorbed, dealt: left };
}

function resolve(s: MatchState, p: EnginePlayer, id: AttackId, from: string, target: string, cost: Cost, w: World, fx: Effects, forced?: boolean): BattleReport {
  const cfg = s.config, a = cfg.attacks[id], c = s.campuses[target], tu = uni(w, target);
  const est = preview(s, p.slot, id, from, target, w);
  const defender = c.owner === null ? null : s.players[c.owner];
  const hpBefore = c.hp;

  const chance = forced === undefined ? est.chance : a.success;
  const success = forced ?? w.rng() < est.chance;
  const critical = success && w.rng() < 0.08;
  let damage = est.avg * (0.88 + 0.24 * w.rng()) * (critical ? 1.5 : 1);
  if (!success) damage *= 0.15; // a failed attack still grazes the target

  const { absorbed } = applyDamage(c, damage, s.clock);
  let stripped: BattleReport['stripped'] = null;
  const splash: BattleReport['splash'] = [];
  if (success) {
    if (id === 'knowledge' && c.def.length) {
      const [d] = c.def.splice(Math.floor(w.rng() * c.def.length), 1);
      stripped = d.id;
    }
    if (id === 'research') c.disruptedUntil = s.clock + 30;
    if (id === 'mega') {
      for (const n of neighborsOf(target, s.edges)) {
        const nc = s.campuses[n];
        if (nc.owner === p.slot || isImmune(nc, s.clock, cfg)) continue;
        const dmg = damage * 0.3;
        applyDamage(nc, dmg, s.clock); nc.hp = Math.max(1, nc.hp);
        splash.push({ uid: n, damage: Math.round(dmg) }); fx.dirty.add(n);
      }
    }
  }
  if (id === 'ai') p.priv.aiFocus = success ? { uid: target, stacks: Math.min(3, (p.priv.aiFocus?.uid === target ? p.priv.aiFocus.stacks : 0) + 1) } : null;

  const broken = c.hp <= 0;
  const captured = broken && success && a.canCapture;
  if (broken && !captured) c.hp = 1;

  let defenseScore = 0;
  let score = Math.round(damage / 4), xp = success ? 6 : 2, coins = 0;
  p.score.fought++;
  fx.metrics.push({ slot: p.slot, metric: 'battles_fought', op: 'add', value: 1 });
  if (success) {
    p.score.won++;
    fx.metrics.push({ slot: p.slot, metric: 'battles_won', op: 'add', value: 1 });
    if (id === 'cyber') fx.metrics.push({ slot: p.slot, metric: 'cyber_hits', op: 'add', value: 1 });
    if (id === 'mission') fx.metrics.push({ slot: p.slot, metric: 'mission_hits', op: 'add', value: 1 });
  } else if (defender) {
    defender.score.defended++;
    defenseScore = Math.round(est.avg / 4);
    defender.priv.xp += 5;
    fx.metrics.push({ slot: defender.slot, metric: 'defended', op: 'add', value: 1 });
  }
  if (defender && success) defenseScore = Math.round((absorbed + est.avg * est.resist) / 4);
  if (defender) defender.score.defense += defenseScore;

  if (captured) {
    coins = (defender ? 110 : 60) * tu.scale;
    xp += (defender ? 45 : 25) * tu.scale;
    score += (defender ? 120 : 50) * tu.scale;
    if (defender) {
      const loot = Math.round(defender.priv.coins * 0.08);
      defender.priv.coins -= loot; coins += loot;
      defender.score.lost++; defender.priv.reputation = Math.max(0, defender.priv.reputation - 5 * tu.scale);
    }
    c.owner = p.slot; c.def = []; c.disruptedUntil = 0;
    c.graceUntil = s.clock + cfg.economy.captureGrace;
    c.hp = maxHpOf(c, tu, cfg) * 0.45;
    p.score.captures++;
    p.priv.reputation += 8 * tu.scale;
    const mine = ownedBy(s, p.slot);
    fx.metrics.push(
      { slot: p.slot, metric: 'captures', op: 'add', value: 1 },
      { slot: p.slot, metric: 'control_max', op: 'max', value: mine.length },
      { slot: p.slot, metric: 'divisions_max', op: 'max', value: new Set(mine.map((m) => uni(w, m).division)).size },
    );
    event(s, fx, 'capture', p.slot, `${p.name} captured ${tu.short}${defender ? ` from ${defender.name}` : ''}`, target);
    if (defender && !ownedBy(s, defender.slot).length) {
      defender.alive = false;
      event(s, fx, 'eliminated', defender.slot, `${defender.name} has lost every campus`);
    }
  } else {
    const who = defender ? `${defender.name}'s ` : '';
    event(s, fx, 'battle', p.slot, success
      ? `${p.name} hit ${who}${tu.short} with ${a.name} for ${Math.round(damage)}${broken ? ' and broke its defenses' : ''}`
      : `${who}${tu.short} held off ${p.name}'s ${a.name}`, target);
  }
  p.priv.coins += coins; p.priv.xp += xp; p.score.attack += score;
  fx.dirty.add(target);

  const report: BattleReport = {
    id: `${s.id}-${s.seq++}`, clock: Math.round(s.clock), type: id, from, to: target, attacker: p.slot, defender: defender?.slot ?? null,
    attackPower: est.attackPower, defensePower: est.maxHp, chance, success, critical, damage: Math.round(damage), absorbed: Math.round(absorbed),
    resist: est.resist, hpBefore: Math.round(hpBefore), hpAfter: captured ? 0 : Math.round(c.hp), maxHp: est.maxHp, captured, breached: broken && !captured,
    stripped, splash, cost, score, defenseScore, xp, coins: Math.round(coins),
  };
  fx.battles.push(report);
  return report;
}

function defend(s: MatchState, p: EnginePlayer, id: keyof typeof DEFENSE_START, target: string, fx: Effects, w: World): ActionResult {
  const cfg = s.config.defenses[id], c = s.campuses[target];
  if (!cfg?.enabled) return fail('disabled', 'This defense is not available.');
  if (!c || c.owner !== p.slot) return fail('not_owner', 'You can only defend your own campuses.');
  if ((p.priv.defCd[id] ?? 0) > s.clock) return fail('cooldown', `${cfg.name} is recharging.`);
  const same = c.def.find((d) => d.id === id);
  if (!same && c.def.filter((d) => d.until > s.clock).length >= defenseSlots(c)) return fail('slots', 'All defense slots on this campus are in use.');
  if (!canAfford(p.priv, cfg.cost)) return fail('resources', `Not enough resources for ${cfg.name}.`);
  pay(p.priv, cfg.cost);
  p.priv.defCd[id] = s.clock + cfg.cooldown;
  const level = p.priv.defLv[id], k = defenseStrength(level);
  const d = { id, level, absorb: Math.round(cfg.absorb * k), until: s.clock + cfg.duration * (1 + 0.1 * (level - 1)) };
  c.def = [...c.def.filter((x) => x !== same), d];
  fx.dirty.add(target);
  fx.metrics.push({ slot: p.slot, metric: 'defenses_deployed', op: 'add', value: 1 });
  event(s, fx, 'defense', p.slot, `${p.name} raised ${cfg.name} at ${uni(w, target).short}`, target);
  return { ok: true };
}

function upgrade(s: MatchState, p: EnginePlayer, id: keyof typeof UPGRADE_START, target: string, fx: Effects, w: World): ActionResult {
  const c = s.campuses[target], cfg = s.config.upgrades[id];
  if (!cfg) return fail('unknown', 'Unknown upgrade.');
  if (!c || c.owner !== p.slot) return fail('not_owner', 'You can only upgrade your own campuses.');
  if (isMaxUpgrade(c.up[id])) return fail('max', `${cfg.name} is already at its highest level.`);
  const cost = upgradeCost(id, c.up[id], s.config);
  if (!canAfford(p.priv, cost)) return fail('resources', `Not enough resources for ${cfg.name}.`);
  pay(p.priv, cost);
  const before = maxHpOf(c, uni(w, target), s.config);
  c.up[id]++;
  c.hp += maxHpOf(c, uni(w, target), s.config) - before;
  p.priv.xp += 8;
  fx.dirty.add(target);
  fx.metrics.push({ slot: p.slot, metric: 'upgrades', op: 'add', value: 1 });
  if (id === 'research') fx.metrics.push({ slot: p.slot, metric: 'research_upgrades', op: 'add', value: 1 });
  event(s, fx, 'upgrade', p.slot, `${p.name} raised ${cfg.name} to level ${c.up[id]} at ${uni(w, target).short}`, target);
  return { ok: true };
}

function upgradeDefense(s: MatchState, p: EnginePlayer, id: keyof typeof DEFENSE_START, fx: Effects): ActionResult {
  const lv = p.priv.defLv[id], cfg = s.config.defenses[id];
  if (!cfg) return fail('unknown', 'Unknown defense.');
  if (isMaxDefense(lv)) return fail('max', `${cfg.name} is already at its highest level.`);
  const cost = defenseLevelCost(lv);
  if (!canAfford(p.priv, cost)) return fail('resources', 'Not enough resources for this research.');
  pay(p.priv, cost);
  p.priv.defLv[id]++;
  p.priv.xp += 8;
  event(s, fx, 'upgrade', p.slot, `${p.name} improved ${cfg.name} to level ${lv + 1}`);
  return { ok: true };
}

/** Inventory ownership is checked by the match manager; here only the in-match rules apply. */
function useItem(s: MatchState, p: EnginePlayer, id: keyof typeof ITEMS, target: string | undefined, w: World, fx: Effects): ActionResult {
  const item = ITEMS[id];
  if (!item) return fail('unknown', 'Unknown item.');
  if (p.priv.itemsUsed >= s.config.economy.maxItemsPerMatch) return fail('item_limit', `Only ${s.config.economy.maxItemsPerMatch} items can be used per match.`);
  const c = target ? s.campuses[target] : undefined;
  if (item.needsTarget && (!c || c.owner !== p.slot)) return fail('not_owner', 'Select one of your own campuses first.');
  if (id === 'energy_cell') p.priv.energy += 70;
  if (id === 'coin_crate') p.priv.coins += 300;
  if (id === 'research_cache') p.priv.research += 100;
  if (id === 'cooldown_chip') p.priv.cd = { mega: p.priv.cd.mega };
  if (id === 'repair_kit') {
    const max = maxHpOf(c!, uni(w, target!), s.config);
    if (c!.hp >= max) return fail('full', 'This campus is already at full defense.');
    c!.hp = max; fx.dirty.add(target!);
  }
  if (id === 'shield_capsule') {
    const b = s.config.defenses.barrier;
    c!.def = [...c!.def.filter((d) => d.id !== 'barrier'), { id: 'barrier', level: 3, absorb: Math.round(b.absorb * defenseStrength(3)), until: s.clock + b.duration }];
    fx.dirty.add(target!);
  }
  p.priv.itemsUsed++;
  event(s, fx, 'item', p.slot, `${p.name} used ${item.name}`, target);
  return { ok: true };
}

export function forfeit(s: MatchState, slot: number, w: World): Effects {
  const fx = new Effects(), p = s.players[slot];
  if (s.status !== 'active' || !p.alive) return fx;
  for (const id of ownedBy(s, slot)) {
    const c = s.campuses[id];
    c.owner = null; c.def = []; c.hp = Math.min(c.hp, maxHpOf(c, uni(w, id), s.config)); fx.dirty.add(id);
  }
  p.alive = false; p.forfeited = true;
  event(s, fx, 'forfeit', slot, `${p.name} left the match`);
  checkEnd(s, w, fx);
  return fx;
}

// ---------------------------------------------------------------- ending

const standing = (s: MatchState, slot: number) => s.objective.uids.filter((id) => s.campuses[id].owner === slot).length;

function checkEnd(s: MatchState, w: World, fx: Effects) {
  if (s.status !== 'active') return;
  const alive = s.players.filter((p) => p.alive);
  const humans = alive.filter((p) => p.kind === 'human');
  const allHuman = s.players.filter((p) => p.kind === 'human');
  const end = (winner: number | null, reason: string, stars?: number) => finish(s, winner, reason, stars, w, fx);

  if (s.objective.kind === 'time') {
    const caps = s.players[0].score.captures, left = s.uids.some((id) => s.campuses[id].owner === null);
    if (!alive.length) return end(null, 'You left the match');
    if (!left || s.clock >= (s.timeLimit ?? 0)) {
      const stars = caps >= 12 ? 3 : caps >= 8 ? 2 : caps >= 4 ? 1 : 0;
      return end(stars ? 0 : null, `${caps} campuses captured`, stars);
    }
    return;
  }
  if (s.objective.kind === 'control') {
    const w1 = alive.find((p) => standing(s, p.slot) >= s.objective.target);
    if (w1) return end(w1.slot, `${w1.name} reached ${s.objective.target} campuses`);
  }
  if (alive.length <= 1 && s.players.length > 1) return end(alive[0]?.slot ?? null, alive[0] ? `${alive[0].name} is the last commander standing` : 'Nobody is left');
  if (allHuman.length && !humans.length) {
    const top = [...alive].sort((a, b) => standing(s, b.slot) - standing(s, a.slot))[0];
    return end(top?.slot ?? null, 'Every human commander has been eliminated');
  }
  if (s.timeLimit !== null && s.clock >= s.timeLimit) {
    const r = [...alive].sort((a, b) => standing(s, b.slot) - standing(s, a.slot) || b.score.attack + b.score.defense - a.score.attack - a.score.defense);
    return end(r[0].slot, `${r[0].name} held the most campuses when time ran out`);
  }
}

function finish(s: MatchState, winner: number | null, reason: string, stars: number | undefined, _w: World, fx: Effects) {
  s.status = 'finished';
  // A live match that ends before it was really played must not pay out, or two accounts could farm wins.
  const walkover = s.mode === 'multiplayer' && winner !== null && (s.clock < WALKOVER_S || !s.players[winner].score.captures);
  s.outcome = { winner, reason, stars, ...(walkover && { walkover }) };
  s.quizzes = [];
  for (const p of s.players) {
    fx.metrics.push({ slot: p.slot, metric: 'matches_played', op: 'add', value: 1 });
    if (s.mode === 'time') fx.metrics.push({ slot: p.slot, metric: 'time_best', op: 'max', value: p.score.captures });
    if (winner !== p.slot || walkover) continue;
    fx.metrics.push({ slot: p.slot, metric: 'matches_won', op: 'add', value: 1 });
    const m = { division: 'division_wins', conquest: 'conquest_wins', multiplayer: 'mp_wins' }[s.mode as string];
    if (m) fx.metrics.push({ slot: p.slot, metric: m, op: 'add', value: 1 });
  }
  event(s, fx, 'end', winner, winner === null ? `Match over: ${reason}` : `${SLOT_NAMES[winner]} wins: ${reason}`);
}

// ---------------------------------------------------------------- views

const quizView = (q: Quiz, now: number) => ({ id: q.id, target: q.target, prompt: q.prompt, options: q.options, msLeft: clamp(q.expiresAt - now, 0, 60000) });

/** Public player list: no resources, cooldowns or defense levels of opponents. */
export const publicPlayers = (s: MatchState, online: Set<string>): MatchPlayer[] =>
  s.players.map((p) => ({
    slot: p.slot, kind: p.kind, userId: p.userId, name: p.name, difficulty: p.difficulty, home: p.home, alive: p.alive,
    connected: p.kind === 'ai' || online.has(p.userId ?? ''), campuses: ownedBy(s, p.slot).length, score: p.score,
  }));

const myQuiz = (s: MatchState, slot: number, now: number) => { const q = s.quizzes.find((x) => x.slot === slot); return q ? quizView(q, now) : null; };

export function viewFor(s: MatchState, slot: number, online: Set<string>, now: number): MatchView {
  return {
    id: s.id, mode: s.mode, scope: s.scope, stage: s.stage, status: s.status, clock: s.clock, timeLimit: s.timeLimit, objective: s.objective, uids: s.uids, edges: s.edges,
    players: publicPlayers(s, online), campuses: s.campuses, config: s.config, slot, me: s.players[slot].priv, outcome: s.outcome, quiz: myQuiz(s, slot, now),
  };
}

export function patchFor(s: MatchState, slot: number, fx: Effects, online: Set<string>, now: number): MatchPatch {
  const campuses: Record<string, CampusState> = {};
  fx.dirty.forEach((id) => { campuses[id] = s.campuses[id]; });
  return {
    id: s.id, clock: s.clock, status: s.status, players: publicPlayers(s, online), me: s.players[slot].priv, campuses,
    events: fx.events, battles: fx.battles, outcome: s.outcome, quiz: myQuiz(s, slot, now),
  };
}
