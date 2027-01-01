import {
  attackCost, ATTACK_IDS, campusStats, canAfford, defenseSlots, DIFFICULTY, incomeOf, isImmune, isMaxUpgrade, logistics, maxHpOf, neighborsOf, UPGRADE_IDS, upgradeCost,
  type AttackId, type DefenseId, type GameAction, type UpgradeId,
} from '@campus/shared';
import { act, bestSource, checkAttack, ownedBy, preview } from './engine';
import { Effects, type EnginePlayer, type MatchState, type World } from './state';

const COUNTER: Partial<Record<AttackId, DefenseId>> = { cyber: 'shield', knowledge: 'wall', tech: 'firewall', research: 'research', student: 'student', ai: 'firewall', mega: 'barrier', mission: 'wall' };

/** `action: null` means: worth waiting a few seconds for a better move. */
interface Option { action: GameAction | null; value: number }

/** Scores every legal attack by expected progress per resource, with difficulty-dependent noise. */
function attackOptions(s: MatchState, p: EnginePlayer, w: World, noise: number): Option[] {
  const mine = ownedBy(s, p.slot), out: Option[] = [];
  const targets = new Set<string>();
  for (const m of mine) for (const n of neighborsOf(m, s.edges)) if (s.campuses[n].owner !== p.slot) targets.add(n);
  const counts = s.players.map((q) => ownedBy(s, q.slot).length);
  const leader = counts.indexOf(Math.max(...counts));
  const objective = new Set(s.objective.uids);
  // Attacks usable now, plus those a few seconds away, so the AI can save up instead of always spending on the cheapest move.
  const perSec = incomeOf(p.slot, s.campuses, (id) => w.unis.get(id)!, s.clock, s.config, p.priv.reputation);
  const wait = (id: AttackId) => {
    const k = attackCost(id, mine.length, s.config), r = p.priv;
    return Math.max((r.cd[id] ?? 0) - s.clock, ((k.energy - r.energy) * 60) / perSec.energy, ((k.coins - r.coins) * 60) / Math.max(1, perSec.coins), ((k.research - r.research) * 60) / Math.max(1, perSec.research), 0);
  };
  const ready = ATTACK_IDS.filter((id) => s.config.attacks[id].enabled).map((id) => ({ id, wait: wait(id) })).filter((x) => x.wait <= 10);
  const reach = new Map<string, string | null>();
  for (const t of targets) {
    const c = s.campuses[t];
    if (isImmune(c, s.clock, s.config)) continue;
    if (!reach.has(t)) reach.set(t, bestSource(s, p.slot, t, 'adjacent', w));
    for (const { id, wait: delay } of ready) {
      if (!delay && !checkAttack(s, p, id, t, undefined, w).ok) continue;
      const e = preview(s, p.slot, id, reach.get(t)!, t, w), cfg = s.config.attacks[id];
      const chance = id === 'mission' ? DIFFICULTY[p.difficulty ?? 'normal'].quiz : e.chance;
      const soak = c.def.reduce((a, d) => a + d.absorb, 0);
      const pool = c.hp + soak;
      let v = chance * Math.min(1, e.avg / pool) * (0.6 + 0.4 * (1 - pool / (e.maxHp + soak)));
      if (e.avg * 0.95 >= pool) v += cfg.canCapture ? chance * 1.1 : -0.15;
      if (!cfg.canCapture && c.hp < e.maxHp * 0.12) v *= 0.2;
      if (id === 'mega' && e.avg > pool * 2) v *= 0.35;
      v *= 1 + 0.12 * (w.unis.get(t)?.scale ?? 1);
      if (objective.has(t)) v *= 1.25;
      if (c.owner !== null) v *= c.owner === leader && counts[leader] > mine.length ? 1.2 : 0.95;
      const k = attackCost(id, mine.length, s.config);
      v /= 0.35 + (k.energy + k.coins / 5 + k.research / 3) / 70 / logistics(mine.length, s.config);
      v *= 1 - delay * 0.05;
      out.push({ action: delay ? null : { kind: 'attack', attack: id, target: t }, value: v * (1 - noise / 2 + noise * w.rng()) });
    }
  }
  return out;
}

function defenseOption(s: MatchState, p: EnginePlayer, w: World): Option | null {
  let best: Option | null = null;
  for (const id of ownedBy(s, p.slot)) {
    const c = s.campuses[id], since = s.clock - c.lastHit;
    if (since > 12 || c.def.length >= defenseSlots(c)) continue;
    const ratio = c.hp / maxHpOf(c, w.unis.get(id)!, s.config);
    const value = (1.15 - ratio) * (c.homeOf === p.slot ? 1.3 : 1) * 0.9;
    const wanted: DefenseId[] = ratio < 0.3 ? ['emergency', 'barrier', 'student'] : ['barrier', COUNTER.tech!, 'student', 'shield', 'wall', 'research'];
    const pick = wanted.find((d) => s.config.defenses[d].enabled && !c.def.some((x) => x.id === d) && (p.priv.defCd[d] ?? 0) <= s.clock && canAfford(p.priv, s.config.defenses[d].cost));
    if (pick && (!best || value > best.value)) best = { action: { kind: 'defend', defense: pick, target: id }, value };
  }
  return best;
}

function upgradeOption(s: MatchState, p: EnginePlayer, w: World): Option | null {
  const mine = ownedBy(s, p.slot);
  const wants: UpgradeId[] = mine.length < 3 ? ['innovation', 'energy', 'research', 'tech'] : [...UPGRADE_IDS];
  let best: Option | null = null;
  for (const id of mine) for (const up of wants) {
    const c = s.campuses[id];
    if (isMaxUpgrade(c.up[up])) continue;
    const cost = upgradeCost(up, c.up[up], s.config);
    if (!canAfford(p.priv, cost)) continue;
    const front = neighborsOf(id, s.edges).some((n) => s.campuses[n].owner !== p.slot);
    const econ = { innovation: 1, energy: 0.95, research: 0.8, library: 0.45, student: 0.4, tech: front ? 0.75 : 0.1, ai: front ? 0.7 : 0.05, cyber: front ? 0.55 : 0.1 }[up];
    const value = (econ * 190) / (cost.coins + cost.research * 1.5) * (0.8 + 0.4 * w.rng()) * Math.max(0.3, 1 - s.clock / 1500);
    if (!best || value > best.value) best = { action: { kind: 'upgrade', upgrade: up, target: id }, value };
  }
  return best;
}

export function think(s: MatchState, p: EnginePlayer, w: World): GameAction | null {
  const noise = DIFFICULTY[p.difficulty ?? 'normal'].noise;
  const options = attackOptions(s, p, w, noise);
  const d = defenseOption(s, p, w); if (d) options.push(d);
  const u = upgradeOption(s, p, w); if (u) options.push(u);
  if (!options.length) return null;
  options.sort((a, b) => b.value - a.value);
  // Saving up beats a poor trade, except for reckless easy opponents.
  return options[0].value < 0.16 && noise < 0.6 ? null : options[0].action;
}

/** Lets every AI whose turn has come act. Uses the same `act` entry point as human players. */
export function runAi(s: MatchState, w: World): Effects {
  const fx = new Effects();
  for (const p of s.players) {
    if (p.kind !== 'ai' || !p.alive || s.status !== 'active' || s.clock < p.nextThink) continue;
    p.nextThink = s.clock + DIFFICULTY[p.difficulty ?? 'normal'].think * (0.7 + 0.6 * w.rng());
    const a = think(s, p, w);
    if (a) fx.merge(act(s, p.slot, a, w).fx);
  }
  return fx;
}

export const attackPowerOf = (s: MatchState, id: string, w: World) => campusStats(s.campuses[id], w.unis.get(id)!, s.config).attack;
