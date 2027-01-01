/** Domain types shared by the server (authoritative) and the client (display only). */

export const DIVISIONS = ['Dhaka', 'Chattogram', 'Rajshahi', 'Khulna', 'Sylhet', 'Barishal', 'Rangpur', 'Mymensingh'] as const;
export type Division = (typeof DIVISIONS)[number];

export const UNIVERSITY_TYPES = ['public', 'private', 'international', 'special'] as const;
export type UniversityType = (typeof UNIVERSITY_TYPES)[number];

export interface University {
  id: string;
  name: string;
  short: string;
  type: UniversityType;
  division: Division;
  district: string;
  locality: string;
  lat: number;
  lng: number;
  /** In-game size class (1 small, 2 medium, 3 large). A gameplay value, not an academic ranking. */
  scale: 1 | 2 | 3;
  aka: string;
  active: boolean;
}

export const ATTACK_IDS = ['cyber', 'knowledge', 'tech', 'research', 'student', 'ai', 'mission', 'mega'] as const;
export type AttackId = (typeof ATTACK_IDS)[number];
export const DEFENSE_IDS = ['shield', 'firewall', 'research', 'wall', 'student', 'barrier', 'emergency'] as const;
export type DefenseId = (typeof DEFENSE_IDS)[number];
export const UPGRADE_IDS = ['research', 'tech', 'innovation', 'ai', 'library', 'student', 'cyber', 'energy'] as const;
export type UpgradeId = (typeof UPGRADE_IDS)[number];
export const ITEM_IDS = ['energy_cell', 'coin_crate', 'research_cache', 'repair_kit', 'cooldown_chip', 'shield_capsule'] as const;
export type ItemId = (typeof ITEM_IDS)[number];

export interface Cost { coins: number; energy: number; research: number }

export interface AttackConfig {
  id: AttackId;
  name: string;
  summary: string;
  power: number;
  /** Base probability (0–1) that the attack lands. */
  success: number;
  cost: Cost;
  cooldown: number;
  /** Share of the target's armour that is ignored (0–1). */
  pierce: number;
  /** Only capture-capable attacks can take a campus once its defense is broken. */
  canCapture: boolean;
  range: 'adjacent' | 'any';
  enabled: boolean;
}

export interface DefenseConfig {
  id: DefenseId;
  name: string;
  summary: string;
  cost: Cost;
  duration: number;
  cooldown: number;
  /** Extra hit points that soak damage first. */
  absorb: number;
  resist: Partial<Record<AttackId, number>>;
  immune: boolean;
  enabled: boolean;
}

export interface CampusStats {
  attack: number;
  defense: number;
  coins: number;
  energy: number;
  research: number;
  reputation: number;
  xp: number;
}

export interface UpgradeConfig {
  id: UpgradeId;
  name: string;
  summary: string;
  cost: { coins: number; research: number };
  perLevel: Partial<CampusStats>;
}

export interface EconomyConfig {
  startCoins: number;
  startEnergy: number;
  startResearch: number;
  baseEnergyPerMin: number;
  energyCapBase: number;
  energyCapPerCampus: number;
  /** Extra attack cost per campus already owned. Keeps leaders from snowballing. */
  logisticsPerCampus: number;
  regenPctPerSec: number;
  regenDelay: number;
  captureGrace: number;
  maxItemsPerMatch: number;
}

export interface GameConfig {
  attacks: Record<AttackId, AttackConfig>;
  defenses: Record<DefenseId, DefenseConfig>;
  upgrades: Record<UpgradeId, UpgradeConfig>;
  economy: EconomyConfig;
}

export type Difficulty = 'easy' | 'normal' | 'hard' | 'elite';
export type GameMode = 'campaign' | 'conquest' | 'division' | 'multiplayer' | 'ai' | 'time';

export interface Scope { kind: 'all' | 'major' | 'division'; division?: Division }

export interface ActiveDefense { id: DefenseId; level: number; absorb: number; until: number }

export interface CampusState {
  owner: number | null;
  hp: number;
  up: Record<UpgradeId, number>;
  def: ActiveDefense[];
  /** Match clock of the last hit; regeneration waits for a pause in fighting. */
  lastHit: number;
  graceUntil: number;
  disruptedUntil: number;
  homeOf: number | null;
}

export interface PlayerScore {
  attack: number;
  defense: number;
  captures: number;
  lost: number;
  won: number;
  fought: number;
  defended: number;
}

export interface MatchPlayer {
  slot: number;
  kind: 'human' | 'ai';
  userId: string | null;
  name: string;
  difficulty: Difficulty | null;
  home: string;
  alive: boolean;
  connected: boolean;
  campuses: number;
  score: PlayerScore;
}

/** Only ever sent to the player it belongs to. */
export interface PrivatePlayer {
  coins: number;
  energy: number;
  research: number;
  reputation: number;
  xp: number;
  cd: Partial<Record<AttackId, number>>;
  defCd: Partial<Record<DefenseId, number>>;
  defLv: Record<DefenseId, number>;
  itemsUsed: number;
  /** AI Attack adaptation: consecutive hits on the same target. */
  aiFocus: { uid: string; stacks: number } | null;
}

export interface Objective { kind: 'control' | 'most' | 'time'; target: number; uids: string[] }

export interface MatchView {
  id: string;
  mode: GameMode;
  scope: Scope;
  stage: number | null;
  status: 'active' | 'finished';
  clock: number;
  timeLimit: number | null;
  objective: Objective;
  uids: string[];
  edges: [string, string][];
  players: MatchPlayer[];
  campuses: Record<string, CampusState>;
  config: GameConfig;
  slot: number;
  me: PrivatePlayer;
  outcome: MatchOutcome | null;
  quiz: QuizView | null;
}

export interface MatchOutcome {
  /** The opponent left before the match was really played, so it pays like a loss. */
  walkover?: boolean;
  winner: number | null;
  reason: string;
  /** Stars for Time Attack (0–3). */
  stars?: number;
}

export interface QuizView { id: string; target: string; prompt: string; options: string[]; msLeft: number }

export interface BattleReport {
  id: string;
  clock: number;
  type: AttackId;
  from: string;
  to: string;
  attacker: number;
  defender: number | null;
  attackPower: number;
  defensePower: number;
  chance: number;
  success: boolean;
  critical: boolean;
  damage: number;
  absorbed: number;
  resist: number;
  hpBefore: number;
  hpAfter: number;
  maxHp: number;
  captured: boolean;
  breached: boolean;
  stripped: DefenseId | null;
  splash: { uid: string; damage: number }[];
  cost: Cost;
  score: number;
  defenseScore: number;
  xp: number;
  coins: number;
}

export type EventKind = 'battle' | 'capture' | 'defense' | 'upgrade' | 'eliminated' | 'item' | 'forfeit' | 'end' | 'info';
export interface GameEvent { id: string; clock: number; kind: EventKind; slot: number | null; uid?: string; text: string }

export interface MatchPatch {
  id: string;
  clock: number;
  status: 'active' | 'finished';
  players: MatchPlayer[];
  me: PrivatePlayer;
  campuses: Record<string, CampusState>;
  events: GameEvent[];
  battles: BattleReport[];
  outcome: MatchOutcome | null;
  quiz: QuizView | null;
}

export type GameAction =
  | { kind: 'attack'; attack: AttackId; target: string; from?: string }
  | { kind: 'answer'; quizId: string; choice: number }
  | { kind: 'defend'; defense: DefenseId; target: string }
  | { kind: 'upgrade'; upgrade: UpgradeId; target: string }
  | { kind: 'upgradeDefense'; defense: DefenseId }
  | { kind: 'item'; item: ItemId; target?: string };

export interface ActionResult { ok: boolean; code?: string; error?: string; battle?: BattleReport; quiz?: QuizView }

export interface RewardBundle { coins?: number; energy?: number; research?: number; reputation?: number; xp?: number; items?: Partial<Record<ItemId, number>> }

export interface ItemConfig { id: ItemId; name: string; summary: string; price: Cost; needsTarget: boolean }

export interface Profile {
  id: string;
  email: string;
  username: string;
  role: 'player' | 'admin';
  avatar: string;
  homeUniversityId: string | null;
  xp: number;
  level: number;
  levelFloor: number;
  levelCeil: number;
  coins: number;
  energy: number;
  research: number;
  reputation: number;
  rating: number;
  campaignStage: number;
  loginStreak: number;
  dailyAvailable: boolean;
  settings: Record<string, unknown>;
  createdAt: string;
}

export interface CampaignStage {
  id: number;
  title: string;
  brief: string;
  scope: Scope;
  rivals: number;
  difficulty: Difficulty;
  goal: number;
  reward: RewardBundle;
}

export interface MatchReward { matchId: string; won: boolean; reward: RewardBundle; stars: number | null; ratingChange: number | null; nextStage: number | null }

export interface LobbyMember { userId: string; name: string; rating: number; home: string | null; host: boolean }
export interface LobbyState {
  status: 'idle' | 'queued' | 'room';
  waited?: number;
  size?: number;
  scope?: Scope;
  code?: string;
  members?: LobbyMember[];
  fillAi?: boolean;
  difficulty?: Difficulty;
  online: number;
}
export interface LeaderboardRow { rank: number; userId: string; username: string; avatar: string; home: string | null; value: number; captures: number; wins: number; detail?: string }
