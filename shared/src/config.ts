import type { AttackId, CampaignStage, Cost, DefenseId, Difficulty, Division, GameConfig, ItemConfig, ItemId, RewardBundle, UpgradeId } from './types';

const cost = (coins: number, energy: number, research: number): Cost => ({ coins, energy, research });

/**
 * Default balance sheet. Admins can override attacks, defenses and economy at runtime; every match
 * stores a snapshot, so changing these never alters a match already in progress.
 * Tuned with `npm run balance`.
 */
export const DEFAULT_CONFIG: GameConfig = {
  attacks: {
    cyber: { id: 'cyber', name: 'Cyber Strike', summary: 'Cheap, fast and reliable. Wears defenses down but cannot capture.', power: 90, success: 0.88, cost: cost(0, 15, 0), cooldown: 6, pierce: 0.1, canCapture: false, range: 'adjacent', enabled: true },
    knowledge: { id: 'knowledge', name: 'Knowledge Bomb', summary: 'Heavy defense damage and strips one active defense. Cannot capture.', power: 270, success: 0.66, cost: cost(0, 34, 40), cooldown: 36, pierce: 0.2, canCapture: false, range: 'adjacent', enabled: true },
    tech: { id: 'tech', name: 'Tech Invasion', summary: 'Technology units that break defenses and take the campus.', power: 170, success: 0.76, cost: cost(95, 20, 0), cooldown: 13, pierce: 0.15, canCapture: true, range: 'adjacent', enabled: true },
    research: { id: 'research', name: 'Research Attack', summary: 'Ignores most armor and halts the campus income for 30 seconds. Cannot capture.', power: 128, success: 0.82, cost: cost(0, 15, 50), cooldown: 17, pierce: 0.75, canCapture: false, range: 'adjacent', enabled: true },
    student: { id: 'student', name: 'Student Power', summary: 'Student units. Stronger for every campus you hold next to the target.', power: 98, success: 0.8, cost: cost(75, 18, 0), cooldown: 10, pierce: 0, canCapture: true, range: 'adjacent', enabled: true },
    ai: { id: 'ai', name: 'AI Attack', summary: 'Learns its target: +15% power per consecutive hit, up to three.', power: 188, success: 0.75, cost: cost(75, 25, 25), cooldown: 20, pierce: 0.2, canCapture: true, range: 'adjacent', enabled: true },
    mission: { id: 'mission', name: 'Surprise Mission', summary: 'Hits any campus on the map, if you answer a timed challenge correctly.', power: 270, success: 0.95, cost: cost(90, 30, 25), cooldown: 60, pierce: 0.25, canCapture: true, range: 'any', enabled: true },
    mega: { id: 'mega', name: 'Mega Attack', summary: 'Enormous strike that also splashes onto every hostile campus beside the target.', power: 660, success: 0.84, cost: cost(330, 68, 110), cooldown: 155, pierce: 0.3, canCapture: true, range: 'adjacent', enabled: true },
  },
  defenses: {
    shield: { id: 'shield', name: 'Cyber Shield', summary: 'Blocks Cyber Strikes and blunts Research Attacks.', cost: cost(60, 10, 0), duration: 70, cooldown: 12, absorb: 70, resist: { cyber: 0.5, research: 0.2, knowledge: 0.1 }, immune: false, enabled: true },
    firewall: { id: 'firewall', name: 'AI Firewall', summary: 'Counters AI Attacks and Tech Invasions.', cost: cost(90, 14, 0), duration: 65, cooldown: 18, absorb: 50, resist: { ai: 0.5, tech: 0.4, cyber: 0.1 }, immune: false, enabled: true },
    research: { id: 'research', name: 'Research Defense', summary: 'Paid in research. Counters Research Attacks and Knowledge Bombs.', cost: cost(0, 8, 45), duration: 80, cooldown: 18, absorb: 60, resist: { research: 0.5, knowledge: 0.35, mega: 0.15 }, immune: false, enabled: true },
    wall: { id: 'wall', name: 'Knowledge Wall', summary: 'Long-lasting wall against Knowledge Bombs and Surprise Missions.', cost: cost(80, 0, 30), duration: 95, cooldown: 20, absorb: 110, resist: { knowledge: 0.5, mission: 0.4 }, immune: false, enabled: true },
    student: { id: 'student', name: 'Student Defense', summary: 'Volunteers who hold the gates against unit attacks.', cost: cost(70, 8, 0), duration: 65, cooldown: 12, absorb: 70, resist: { student: 0.5, tech: 0.2, mission: 0.25 }, immune: false, enabled: true },
    barrier: { id: 'barrier', name: 'Energy Barrier', summary: 'A large damage buffer against everything, especially Mega Attacks.', cost: cost(40, 36, 0), duration: 50, cooldown: 30, absorb: 320, resist: { mega: 0.3 }, immune: false, enabled: true },
    emergency: { id: 'emergency', name: 'Emergency Protection', summary: 'The campus cannot be attacked at all for a few seconds.', cost: cost(190, 50, 50), duration: 16, cooldown: 150, absorb: 0, resist: {}, immune: true, enabled: true },
  },
  upgrades: {
    research: { id: 'research', name: 'Research Center', summary: 'Main source of research points.', cost: { coins: 150, research: 0 }, perLevel: { research: 14, attack: 12 } },
    tech: { id: 'tech', name: 'Technology Lab', summary: 'Raises attack power.', cost: { coins: 170, research: 20 }, perLevel: { attack: 48 } },
    innovation: { id: 'innovation', name: 'Innovation Center', summary: 'Main source of coins.', cost: { coins: 180, research: 10 }, perLevel: { coins: 30, attack: 10 } },
    ai: { id: 'ai', name: 'AI Laboratory', summary: 'The strongest attack upgrade, and the most research-hungry.', cost: { coins: 220, research: 60 }, perLevel: { attack: 66, research: 4 } },
    library: { id: 'library', name: 'Digital Library', summary: 'Adds research, defense and XP.', cost: { coins: 130, research: 10 }, perLevel: { research: 7, defense: 38, xp: 2 } },
    student: { id: 'student', name: 'Student Community', summary: 'Adds reputation, coins and defense.', cost: { coins: 120, research: 0 }, perLevel: { reputation: 3, coins: 10, defense: 34, xp: 2 } },
    cyber: { id: 'cyber', name: 'Cybersecurity Center', summary: 'Raises defense power and resistance to every attack. Level 3 opens a third defense slot.', cost: { coins: 170, research: 20 }, perLevel: { defense: 92 } },
    energy: { id: 'energy', name: 'Campus Energy Center', summary: 'Produces energy and raises your energy limit.', cost: { coins: 160, research: 10 }, perLevel: { energy: 9 } },
  },
  economy: {
    startCoins: 450, startEnergy: 120, startResearch: 120,
    baseEnergyPerMin: 95, energyCapBase: 140, energyCapPerCampus: 6,
    logisticsPerCampus: 0.03, regenPctPerSec: 0.5, regenDelay: 14, captureGrace: 14, maxItemsPerMatch: 3,
  },
};

export const MAX_UPGRADE = 5;
export const MAX_DEFENSE_LEVEL = 5;
export const QUIZ_MS = 15000;
export const PLAYER_COLORS = ['#3b9dff', '#ff4d6a', '#2fe38c', '#a873ff'];
export const NEUTRAL_COLOR = '#7d8db0';
export const SLOT_NAMES = ['Blue', 'Red', 'Green', 'Purple'];

export const DIVISION_BN: Record<Division, string> = {
  Dhaka: 'ঢাকা', Chattogram: 'চট্টগ্রাম', Rajshahi: 'রাজশাহী', Khulna: 'খুলনা',
  Sylhet: 'সিলেট', Barishal: 'বরিশাল', Rangpur: 'রংপুর', Mymensingh: 'ময়মনসিংহ',
};

export const DIFFICULTY: Record<Difficulty, { label: string; think: number; income: number; noise: number; quiz: number }> = {
  easy: { label: 'Easy', think: 9, income: 0.6, noise: 0.7, quiz: 0.35 },
  normal: { label: 'Normal', think: 5.5, income: 0.85, noise: 0.4, quiz: 0.5 },
  hard: { label: 'Hard', think: 3.2, income: 1, noise: 0.2, quiz: 0.7 },
  elite: { label: 'Elite', think: 2, income: 1.2, noise: 0.08, quiz: 0.85 },
};

export const ITEMS: Record<ItemId, ItemConfig> = {
  energy_cell: { id: 'energy_cell', name: 'Energy Cell', summary: '+70 energy, even above your limit.', price: cost(40, 60, 0), needsTarget: false },
  coin_crate: { id: 'coin_crate', name: 'Coin Crate', summary: '+300 match coins.', price: cost(180, 0, 0), needsTarget: false },
  research_cache: { id: 'research_cache', name: 'Research Cache', summary: '+100 match research points.', price: cost(40, 0, 80), needsTarget: false },
  repair_kit: { id: 'repair_kit', name: 'Repair Kit', summary: 'Restores one campus to full defense.', price: cost(120, 30, 0), needsTarget: true },
  cooldown_chip: { id: 'cooldown_chip', name: 'Cooldown Chip', summary: 'Clears every attack cooldown except Mega Attack.', price: cost(150, 0, 60), needsTarget: false },
  shield_capsule: { id: 'shield_capsule', name: 'Shield Capsule', summary: 'Deploys a level 3 Energy Barrier on one campus for free.', price: cost(140, 50, 20), needsTarget: true },
};

export const CAMPAIGN: CampaignStage[] = [
  { id: 1, title: 'Haor Awakening', brief: 'Learn the network in Sylhet against one cautious rival.', scope: { kind: 'division', division: 'Sylhet' }, rivals: 1, difficulty: 'easy', goal: 0.6, reward: { coins: 200, research: 50, xp: 120, items: { energy_cell: 1 } } },
  { id: 2, title: 'Delta Crossing', brief: 'The rivers of Barishal leave few routes. Hold the chokepoints.', scope: { kind: 'division', division: 'Barishal' }, rivals: 1, difficulty: 'easy', goal: 0.7, reward: { coins: 250, energy: 60, xp: 150 } },
  { id: 3, title: 'Brahmaputra Front', brief: 'Mymensingh is small and every campus counts.', scope: { kind: 'division', division: 'Mymensingh' }, rivals: 1, difficulty: 'normal', goal: 0.8, reward: { coins: 300, research: 80, xp: 190, items: { repair_kit: 1 } } },
  { id: 4, title: 'Northern Lights', brief: 'Two rivals want Rangpur before you.', scope: { kind: 'division', division: 'Rangpur' }, rivals: 2, difficulty: 'normal', goal: 0.7, reward: { coins: 350, energy: 90, xp: 230 } },
  { id: 5, title: 'Mangrove Gambit', brief: 'Khulna rewards players who counter the right attack.', scope: { kind: 'division', division: 'Khulna' }, rivals: 2, difficulty: 'normal', goal: 0.6, reward: { coins: 400, research: 120, xp: 280, items: { shield_capsule: 1 } } },
  { id: 6, title: 'Barind Siege', brief: 'Rajshahi is defended by skilled opponents.', scope: { kind: 'division', division: 'Rajshahi' }, rivals: 2, difficulty: 'hard', goal: 0.55, reward: { coins: 500, energy: 120, xp: 340 } },
  { id: 7, title: 'Port City Storm', brief: 'Three rivals fight over Chattogram, from Cumilla to Cox\'s Bazar.', scope: { kind: 'division', division: 'Chattogram' }, rivals: 3, difficulty: 'hard', goal: 0.45, reward: { coins: 650, research: 200, xp: 420, items: { cooldown_chip: 1 } } },
  { id: 8, title: 'Capital Gridlock', brief: 'Dhaka: the densest campus network in the country.', scope: { kind: 'division', division: 'Dhaka' }, rivals: 3, difficulty: 'hard', goal: 0.4, reward: { coins: 800, energy: 200, xp: 520 } },
  { id: 9, title: 'One Nation, One Network', brief: 'The whole map, against three elite commanders.', scope: { kind: 'major' }, rivals: 3, difficulty: 'elite', goal: 0.45, reward: { coins: 1500, research: 500, energy: 300, xp: 1000, items: { energy_cell: 3, cooldown_chip: 2, shield_capsule: 2 } } },
];

export const DAILY_REWARDS: RewardBundle[] = [
  { coins: 100, energy: 30 },
  { coins: 120, research: 40 },
  { coins: 150, energy: 60 },
  { coins: 180, items: { energy_cell: 1 } },
  { coins: 220, research: 80 },
  { coins: 260, energy: 90, items: { repair_kit: 1 } },
  { coins: 400, energy: 120, research: 120, items: { cooldown_chip: 1, energy_cell: 1 } },
];

export interface AchievementDef { id: string; name: string; description: string; metric: string; target: number; reward: RewardBundle; icon: string }
export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'beginner', name: 'Campus Beginner', description: 'Capture your first campus.', metric: 'captures', target: 1, reward: { coins: 100, xp: 50 }, icon: 'flag' },
  { id: 'commander', name: 'University Commander', description: 'Control 10 campuses in one match.', metric: 'control_max', target: 10, reward: { coins: 300, xp: 150 }, icon: 'crown' },
  { id: 'research', name: 'Research Master', description: 'Build 15 Research Center levels.', metric: 'research_upgrades', target: 15, reward: { research: 250, xp: 200 }, icon: 'flask' },
  { id: 'cyber', name: 'Cyber Warrior', description: 'Land 50 Cyber Strikes.', metric: 'cyber_hits', target: 50, reward: { energy: 200, xp: 200 }, icon: 'zap' },
  { id: 'division', name: 'Division Conqueror', description: 'Win a Division War.', metric: 'division_wins', target: 1, reward: { coins: 400, xp: 250 }, icon: 'map' },
  { id: 'champion', name: 'Bangladesh Champion', description: 'Win a Bangladesh Conquest.', metric: 'conquest_wins', target: 1, reward: { coins: 1000, research: 300, energy: 200, xp: 600 }, icon: 'trophy' },
  { id: 'wall', name: 'Unbroken', description: 'Hold off 25 attacks.', metric: 'defended', target: 25, reward: { energy: 150, xp: 150 }, icon: 'shield' },
  { id: 'sprinter', name: 'Against the Clock', description: 'Capture 10 campuses in one Time Attack.', metric: 'time_best', target: 10, reward: { coins: 300, xp: 200 }, icon: 'timer' },
  { id: 'quiz', name: 'Know Your Country', description: 'Complete 10 Surprise Missions.', metric: 'mission_hits', target: 10, reward: { research: 200, xp: 200 }, icon: 'brain' },
  { id: 'rival', name: 'Worthy Rival', description: 'Win a multiplayer match.', metric: 'mp_wins', target: 1, reward: { coins: 400, xp: 300 }, icon: 'swords' },
];

export interface MissionDef { id: string; title: string; description: string; period: 'daily' | 'weekly'; metric: string; op: 'add' | 'max'; target: number; reward: RewardBundle; active: boolean }
export const DEFAULT_MISSIONS: MissionDef[] = [
  { id: 'd-capture', title: 'First ground', description: 'Capture a campus.', period: 'daily', metric: 'captures', op: 'add', target: 1, reward: { coins: 80, xp: 40 }, active: true },
  { id: 'd-battles', title: 'Five wins', description: 'Win five battles.', period: 'daily', metric: 'battles_won', op: 'add', target: 5, reward: { coins: 100, energy: 30, xp: 50 }, active: true },
  { id: 'd-upgrade', title: 'Builder', description: 'Build three campus upgrades.', period: 'daily', metric: 'upgrades', op: 'add', target: 3, reward: { research: 60, xp: 50 }, active: true },
  { id: 'd-defend', title: 'Hold the gates', description: 'Hold off an attack on one of your campuses.', period: 'daily', metric: 'defended', op: 'add', target: 1, reward: { energy: 50, xp: 40 }, active: true },
  { id: 'd-mission', title: 'Quick thinker', description: 'Complete a Surprise Mission.', period: 'daily', metric: 'mission_hits', op: 'add', target: 1, reward: { coins: 90, xp: 60 }, active: true },
  { id: 'w-control', title: 'Rising power', description: 'Control five campuses at once.', period: 'weekly', metric: 'control_max', op: 'max', target: 5, reward: { coins: 250, xp: 150 }, active: true },
  { id: 'w-divisions', title: 'Cross-country', description: 'Hold campuses in three divisions at once.', period: 'weekly', metric: 'divisions_max', op: 'max', target: 3, reward: { coins: 300, research: 100, xp: 200 }, active: true },
  { id: 'w-captures', title: 'Expansion drive', description: 'Capture 30 campuses.', period: 'weekly', metric: 'captures', op: 'add', target: 30, reward: { coins: 400, energy: 120, xp: 250 }, active: true },
  { id: 'w-wins', title: 'Commander', description: 'Win three matches.', period: 'weekly', metric: 'matches_won', op: 'add', target: 3, reward: { coins: 400, items: { cooldown_chip: 1 }, xp: 250 }, active: true },
  { id: 'w-top', title: 'Pride of the division', description: 'Top this week\'s ranking in your home division.', period: 'weekly', metric: 'division_top', op: 'max', target: 1, reward: { coins: 500, research: 150, xp: 300 }, active: true },
];
export const MISSION_METRICS = ['captures', 'battles_won', 'upgrades', 'defended', 'mission_hits', 'cyber_hits', 'research_upgrades', 'control_max', 'divisions_max', 'matches_won', 'matches_played', 'division_wins', 'conquest_wins', 'mp_wins', 'time_best', 'division_top', 'defenses_deployed'] as const;

/** Total XP needed to reach a level. Level 1 starts at 0. */
export const xpForLevel = (level: number) => Math.round(120 * Math.pow(level - 1, 1.6));
export const levelForXp = (xp: number) => { let l = 1; while (xpForLevel(l + 1) <= xp) l++; return l; };

export const attackOrder: AttackId[] = ['cyber', 'student', 'tech', 'research', 'ai', 'knowledge', 'mission', 'mega'];
export const defenseOrder: DefenseId[] = ['shield', 'student', 'firewall', 'research', 'wall', 'barrier', 'emergency'];
export const upgradeOrder: UpgradeId[] = ['innovation', 'energy', 'research', 'tech', 'ai', 'cyber', 'library', 'student'];
