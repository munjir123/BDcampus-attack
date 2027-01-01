import type { BattleReport, CampusState, GameConfig, GameEvent, GameMode, MatchOutcome, MatchPlayer, Objective, PrivatePlayer, Scope, University } from '@campus/shared';

export type Rng = () => number;

export interface Quiz { id: string; slot: number; target: string; from: string; prompt: string; options: string[]; answer: number; expiresAt: number }

export interface EnginePlayer extends Omit<MatchPlayer, 'campuses' | 'connected'> {
  priv: PrivatePlayer;
  nextThink: number;
  forfeited: boolean;
  /** Match XP already credited to the account. */
  xpPaid: number;
}

/** Full match state. Serialised as JSON for persistence; never sent to clients as is (see `viewFor`). */
export interface MatchState {
  id: string;
  mode: GameMode;
  /** Quick matches change ratings; private rooms do not. */
  rated?: boolean;
  scope: Scope;
  stage: number | null;
  status: 'active' | 'finished';
  clock: number;
  timeLimit: number | null;
  objective: Objective;
  uids: string[];
  edges: [string, string][];
  players: EnginePlayer[];
  campuses: Record<string, CampusState>;
  config: GameConfig;
  quizzes: Quiz[];
  seq: number;
  outcome: MatchOutcome | null;
}

/** Facts for the progression system. The engine knows nothing about accounts or databases. */
export interface MetricDelta { slot: number; metric: string; op: 'add' | 'max'; value: number }

/** Everything that changed during one engine call. */
export class Effects {
  dirty = new Set<string>();
  battles: BattleReport[] = [];
  events: GameEvent[] = [];
  metrics: MetricDelta[] = [];
  merge(o: Effects) {
    o.dirty.forEach((d) => this.dirty.add(d));
    this.battles.push(...o.battles); this.events.push(...o.events); this.metrics.push(...o.metrics);
  }
  get empty() { return !this.dirty.size && !this.battles.length && !this.events.length && !this.metrics.length; }
}

export interface World { unis: Map<string, University>; rng: Rng; now: () => number }
