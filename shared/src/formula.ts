import type { AttackId, CampusState, CampusStats, Cost, DefenseId, GameConfig, University, UpgradeId } from './types';
import { MAX_DEFENSE_LEVEL, MAX_UPGRADE } from './config';

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const upgradeTotal = (c: CampusState) => Object.values(c.up).reduce((a, b) => a + b, 0);
export const campusLevel = (c: CampusState) => 1 + Math.floor(upgradeTotal(c) / 4);

/** Attributes of a campus from its size class, home bonus and upgrades. Income values are per minute. */
export function campusStats(c: CampusState, u: Pick<University, 'scale'>, cfg: GameConfig): CampusStats {
  const s: CampusStats = {
    attack: 220 + 60 * u.scale, defense: 260 + 90 * u.scale,
    coins: 30 + 10 * u.scale, energy: 3 + u.scale, research: 8 + 3 * u.scale, reputation: u.scale, xp: 1,
  };
  for (const id of Object.keys(c.up) as UpgradeId[]) {
    const per = cfg.upgrades[id].perLevel;
    for (const k of Object.keys(per) as (keyof CampusStats)[]) s[k] += (per[k] ?? 0) * c.up[id];
  }
  if (c.homeOf !== null && c.homeOf === c.owner) { s.defense *= 1.35; s.coins += 40; s.research += 10; }
  s.defense = Math.round(s.defense);
  return s;
}

export const campusPower = (c: CampusState, u: Pick<University, 'scale'>, cfg: GameConfig) => {
  const s = campusStats(c, u, cfg);
  return Math.round(s.attack + s.defense);
};

export const logistics = (owned: number, cfg: GameConfig) => 1 + cfg.economy.logisticsPerCampus * Math.max(0, Math.min(owned, 40) - 1);

export function attackCost(id: AttackId, owned: number, cfg: GameConfig): Cost {
  const k = logistics(owned, cfg), c = cfg.attacks[id].cost;
  return { coins: Math.round(c.coins * k), energy: Math.round(c.energy * (1 + (k - 1) / 2)), research: Math.round(c.research * k) };
}

export const upgradeCost = (id: UpgradeId, level: number, cfg: GameConfig) => {
  const c = cfg.upgrades[id].cost, k = Math.pow(1.5, level);
  return { coins: Math.round(c.coins * k), energy: 0, research: Math.round(c.research * k) } satisfies Cost;
};

export const defenseLevelCost = (level: number): Cost => ({ coins: 120 * level, energy: 0, research: 70 * level });

export const canAfford = (r: Cost, c: Cost) => r.coins >= c.coins && r.energy >= c.energy && r.research >= c.research;

export const defenseSlots = (c: CampusState) => (c.up.cyber >= 3 ? 3 : 2);
export const defenseStrength = (level: number) => 1 + 0.2 * (level - 1);

export const isImmune = (c: CampusState, clock: number, cfg: GameConfig) =>
  c.graceUntil > clock || c.def.some((d) => d.until > clock && cfg.defenses[d.id].immune);

export function resistance(c: CampusState, attack: AttackId, clock: number, cfg: GameConfig) {
  let keep = 1 - 0.03 * c.up.cyber;
  for (const d of c.def) if (d.until > clock) keep *= 1 - clamp((cfg.defenses[d.id].resist[attack] ?? 0) * defenseStrength(d.level), 0, 0.8);
  return clamp(1 - keep, 0, 0.8);
}

export interface Estimate { chance: number; min: number; max: number; avg: number; resist: number; maxHp: number; attackPower: number; captures: boolean; bonus: number }

/**
 * The battle formula without the dice. The server rolls against these exact numbers; the client uses
 * them only to preview odds.
 *   damage = power × (0.6 + campusAttack/700) × bonus × (1 − resist) × (1 − armour×(1−pierce)) × 0.88–1.12
 *   armour = maxDefense / (maxDefense + 1500)
 *   chance = base + 0.10·log2(attack/defense scaled) − 0.3·resist, clamped to 15–97%
 */
export function estimate(opts: {
  attack: AttackId; from: CampusState; fromUni: Pick<University, 'scale'>; to: CampusState; toUni: Pick<University, 'scale'>;
  clock: number; support: number; aiStacks: number; cfg: GameConfig;
}): Estimate {
  const { attack, from, to, cfg, clock } = opts;
  const a = cfg.attacks[attack];
  const sA = campusStats(from, opts.fromUni, cfg), sD = campusStats(to, opts.toUni, cfg);
  const maxHp = to.owner === null ? Math.round(sD.defense * 0.75) : sD.defense;
  let bonus = 1;
  if (attack === 'student') bonus += 0.12 * Math.min(4, Math.max(0, opts.support - 1));
  if (attack === 'ai') bonus += 0.15 * Math.min(3, opts.aiStacks);
  const resist = resistance(to, attack, clock, cfg);
  const armour = maxHp / (maxHp + 1500);
  const avg = a.power * (0.6 + sA.attack / 700) * bonus * (1 - resist) * (1 - armour * (1 - a.pierce));
  const chance = clamp(a.success + 0.1 * Math.log2((sA.attack * 1.4) / maxHp) - 0.3 * resist, 0.15, 0.97);
  return { chance, min: Math.round(avg * 0.88), max: Math.round(avg * 1.12), avg, resist, maxHp, attackPower: Math.round(sA.attack), captures: a.canCapture, bonus };
}

export const maxHpOf = (c: CampusState, u: Pick<University, 'scale'>, cfg: GameConfig) => {
  const d = campusStats(c, u, cfg).defense;
  return c.owner === null ? Math.round(d * 0.75) : d;
};

export const neighborsOf = (uid: string, edges: [string, string][]) =>
  edges.reduce<string[]>((acc, [a, b]) => { if (a === uid) acc.push(b); else if (b === uid) acc.push(a); return acc; }, []);

/** Player income per minute, before the AI difficulty multiplier. */
export function incomeOf(slot: number, campuses: Record<string, CampusState>, unis: (id: string) => Pick<University, 'scale'>, clock: number, cfg: GameConfig, reputation: number) {
  const inc = { coins: 0, energy: cfg.economy.baseEnergyPerMin, research: 0, reputation: 0, xp: 0 };
  let cap = cfg.economy.energyCapBase;
  for (const [id, c] of Object.entries(campuses)) {
    if (c.owner !== slot) continue;
    cap += cfg.economy.energyCapPerCampus + 12 * c.up.energy;
    if (c.disruptedUntil > clock) continue;
    const s = campusStats(c, unis(id), cfg);
    inc.coins += s.coins; inc.energy += s.energy; inc.research += s.research; inc.reputation += s.reputation; inc.xp += s.xp;
  }
  const k = 1 + clamp(reputation / 2000, 0, 0.25);
  inc.coins *= k; inc.research *= k;
  return { ...inc, energyCap: cap };
}

export const isMaxUpgrade = (level: number) => level >= MAX_UPGRADE;
export const isMaxDefense = (level: number) => level >= MAX_DEFENSE_LEVEL;
export const DEFENSE_START: Record<DefenseId, number> = { shield: 1, firewall: 1, research: 1, wall: 1, student: 1, barrier: 1, emergency: 1 };
export const UPGRADE_START: Record<UpgradeId, number> = { research: 0, tech: 0, innovation: 0, ai: 0, library: 0, student: 0, cyber: 0, energy: 0 };
