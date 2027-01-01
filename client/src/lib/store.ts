import { create } from 'zustand';
import {
  maxHpOf, type ActionResult, type BattleReport, type Division, type GameAction, type GameConfig, type GameEvent, type LobbyState, type MatchPatch, type MatchReward, type MatchView,
  type Profile, type QuizView, type University, type UniversityType,
} from '@campus/shared';
import { api, get, post, refresh, setToken } from './api';
import { configureAudio, play, playAttack } from './audio';
import { closeSocket, emit, openSocket } from './socket';
import { BROWSER } from './edition';
import { session, store as storage } from './storage';

const ADMIN = !BROWSER && location.pathname.startsWith('/admin');
export type PanelId = 'home' | 'attack' | 'defense' | 'upgrades' | 'missions' | 'leaderboard' | 'inventory' | 'settings' | 'multiplayer' | 'activity' | 'profile';
export interface Toast { id: number; kind: string; title: string; body?: string; icon?: string }
export interface Settings { muted: boolean; musicOn: boolean; musicVolume: number; sfxVolume: number; tiles: boolean; battleScreen: 'full' | 'quick'; reducedMotion: boolean }
const DEFAULTS: Settings = { muted: false, musicOn: true, musicVolume: 0.35, sfxVolume: 0.7, tiles: true, battleScreen: 'full', reducedMotion: false };
export interface Filters { division: Division | null; type: UniversityType | null; owner: 'all' | 'mine' | 'enemy' | 'neutral' }

interface Game {
  phase: 'loading' | 'offline' | 'guest' | 'ready';
  /** Why the game could not start, for the offline screen. */
  problem: string;
  online: boolean;
  profile: Profile | null;
  unis: University[];
  byId: Map<string, University>;
  config: GameConfig | null;
  avatars: string[];
  match: MatchView | null;
  clockAt: number;
  events: GameEvent[];
  battles: BattleReport[];
  selected: string | null;
  panel: PanelId | null;
  filters: Filters;
  battle: BattleReport | null;
  quiz: (QuizView & { deadline: number }) | null;
  reward: MatchReward | null;
  lobby: LobbyState;
  toasts: Toast[];
  settings: Settings;
  /** Flies the map to a campus (or the whole country when null) whenever `n` changes. */
  focus: { uid: string | null; n: number };
  sidebar: boolean;
  missionsVersion: number;
}

export const useGame = create<Game>(() => ({
  phase: 'loading', problem: '', online: false, profile: null, unis: [], byId: new Map(), config: null, avatars: [], match: null, clockAt: 0, events: [], battles: [], selected: null, panel: null,
  filters: { division: null, type: null, owner: 'all' }, battle: null, quiz: null, reward: null, lobby: { status: 'idle', online: 0 }, toasts: [],
  settings: { ...DEFAULTS, ...JSON.parse(storage.get('ca-settings') ?? '{}') }, focus: { uid: null, n: 0 }, sidebar: false, missionsVersion: 0,
}));
const set = useGame.setState, state = useGame.getState;

// ------------------------------------------------------------------ helpers
let toastId = 0;
export function toast(t: Omit<Toast, 'id'>, ms = 4200) {
  const id = ++toastId;
  set((s) => ({ toasts: [...s.toasts.slice(-3), { ...t, id }] }));
  setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), ms);
}
export const fail = (e: unknown) => { play('error'); toast({ kind: 'error', title: (e as Error).message }); };
export const openPanel = (panel: PanelId | null) => { play('click'); set({ panel, sidebar: false }); };
export const select = (uid: string | null, fly = false) => {
  if (uid) play('select');
  set((s) => ({ selected: uid, ...(fly && { focus: { uid, n: s.focus.n + 1 }, panel: null }) }));
};
/** Match clock right now, extrapolated between server updates. */
export const clockNow = (s = state()) => (s.match ? s.match.clock + (s.match.status === 'active' && s.online ? Math.min(3, (performance.now() - s.clockAt) / 1000) : 0) : 0);
export const uniOf = (id: string) => state().byId.get(id)!;
export const hpOf = (m: MatchView, uid: string) => ({ hp: m.campuses[uid].hp, max: maxHpOf(m.campuses[uid], uniOf(uid), m.config) });

export function saveSettings(p: Partial<Settings>) {
  const settings = { ...state().settings, ...p };
  set({ settings });
  storage.set('ca-settings', JSON.stringify(settings));
  configureAudio(settings);
  if (state().profile) void api('PATCH', '/me', { settings }).catch(() => undefined);
}

// ------------------------------------------------------------------ session
export async function boot() {
  set({ phase: 'loading' });
  configureAudio(state().settings);
  try {
    await loadWorld();
    const profile = await refresh();
    if (profile) await enter(profile); else set({ phase: 'guest' });
  } catch (e) { set({ phase: 'offline', problem: (e as Error).message }); }
}
export async function loadWorld() {
  const b = await get<{ universities: University[]; config: GameConfig; avatars: string[] }>('/bootstrap');
  set({ unis: b.universities, byId: new Map(b.universities.map((u) => [u.id, u])), config: b.config, avatars: b.avatars });
}
export async function authenticate(kind: 'login' | 'register', body: object) {
  const d = await post<{ token: string; profile: Profile }>(`/auth/${kind}`, body);
  setToken(d.token);
  await enter(d.profile);
}
async function enter(profile: Profile) {
  const settings = { ...state().settings, ...(profile.settings as Partial<Settings>) };
  configureAudio(settings);
  set({ phase: 'ready', profile, settings, panel: ADMIN ? null : 'home' });
  if (!ADMIN) openSocket({ onPatch, onReady });
}
export async function logout() {
  await post('/auth/logout').catch(() => undefined);
  signedOut();
}
function signedOut() {
  closeSocket(); setToken(null); session.remove('ca-match');
  set({ phase: 'guest', profile: null, match: null, panel: null, selected: null, battle: null, quiz: null, reward: null, lobby: { status: 'idle', online: 0 }, online: false });
}
export const reloadProfile = async () => { try { set({ profile: await get<Profile>('/me') }); } catch { /* next change retries */ } };

// ------------------------------------------------------------------ live match
/** Runs on every (re)connection: rejoins the open match so a dropped connection heals itself. */
async function onReady() {
  set({ online: true });
  const m = state().match, saved = session.get('ca-match');
  if (m) await joinMatch(m.id, false);
  else if (saved) await joinMatch(saved); // page reload during a match
}
export async function joinMatch(id: string, intro = true) {
  const r = await emit<{ ok: boolean; view?: MatchView; error?: string }>('match:join', id);
  if (!r.ok || !r.view) { session.remove('ca-match'); set({ match: null }); return fail(new Error(r.error ?? 'Could not open the match.')); }
  const view = r.view;
  session.set('ca-match', id);
  const recent = await get<{ report: BattleReport }[]>(`/matches/${id}/battles`).catch(() => []);
  set((s) => ({
    match: view, clockAt: performance.now(), battles: recent.map((x) => x.report).slice(0, 30), quiz: view.quiz ? { ...view.quiz, deadline: Date.now() + view.quiz.msLeft } : null,
    ...(intro && { events: [], selected: null, panel: null, reward: null, battle: null, filters: { division: null, type: null, owner: 'all' as const }, focus: { uid: view.players[view.slot].home, n: s.focus.n + 1 } }),
  }));
}
export async function startSolo(body: object) { const { id } = await post<{ id: string }>('/matches', body); await joinMatch(id); }
export function leaveMatch() { session.remove('ca-match'); void emit('match:leave').catch(() => undefined); set({ match: null, battle: null, quiz: null, reward: null, selected: null, panel: 'home', events: [], battles: [] }); }
export async function forfeitMatch(id: string) { await post(`/matches/${id}/forfeit`); }

const fxListeners = new Set<(b: BattleReport) => void>();
/** The map's effect layer listens here to animate every battle, including other players'. */
export const onBattle = (fn: (b: BattleReport) => void) => { fxListeners.add(fn); return () => { fxListeners.delete(fn); }; };
/** My own battle plays in the battle screen first; its map effect follows when that closes. */
const held = new Set<string>();

function onPatch(p: MatchPatch) {
  const m = state().match;
  if (!m || m.id !== p.id) return;
  const ended = m.status === 'active' && p.status === 'finished';
  set((s) => ({
    match: { ...m, clock: p.clock, status: p.status, players: p.players, me: p.me, campuses: { ...m.campuses, ...p.campuses }, outcome: p.outcome, quiz: p.quiz },
    clockAt: performance.now(), events: [...p.events.slice().reverse(), ...s.events].slice(0, 60), battles: [...p.battles.slice().reverse(), ...s.battles].slice(0, 40),
    quiz: p.quiz ? (s.quiz?.id === p.quiz.id ? s.quiz : { ...p.quiz, deadline: Date.now() + p.quiz.msLeft }) : null,
  }));
  for (const b of p.battles) {
    if (b.attacker === m.slot) { if (state().settings.battleScreen === 'full') { held.add(b.id); continue; } playAttack(b.type); if (b.captured) setTimeout(() => play('capture'), 700); }
    else if (b.defender === m.slot) { play(b.captured ? 'lost' : 'alarm'); if (b.captured) toast({ kind: 'lost', title: `${uniOf(b.to).short} was captured`, body: `Taken by ${m.players[b.attacker].name}` }); }
    fxListeners.forEach((f) => f(b));
  }
  if (ended) setTimeout(() => play(p.outcome?.winner === m.slot ? 'victory' : 'defeat'), 500);
}
export function closeBattle() {
  const b = state().battle;
  set({ battle: null });
  if (b && held.delete(b.id)) fxListeners.forEach((f) => f(b));
}

let sending = false;
export async function send(action: GameAction): Promise<ActionResult | null> {
  const m = state().match;
  if (!m || sending) return null;
  sending = true;
  try {
    // The same action ID is reused on retry, so a lost reply can never charge twice.
    const req = { matchId: m.id, actionId: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, action };
    const r = await emit<ActionResult>('match:action', req).catch(() => emit<ActionResult>('match:action', req));
    if (!r.ok) { fail(new Error(r.error ?? 'That did not work.')); return r; }
    if (r.battle) { if (state().settings.battleScreen === 'full') set({ battle: r.battle }); }
    else if (action.kind === 'defend') play('shield');
    else if (action.kind !== 'attack') play('upgrade');
    return r;
  } catch (e) { fail(e); return null; } finally { sending = false; }
}

export const socketEvents = {
  toasts: (list: Omit<Toast, 'id'>[]) => { list.forEach((t, i) => setTimeout(() => { toast(t, 6000); play(t.kind === 'achievement' || t.kind === 'level' ? 'badge' : 'upgrade'); }, i * 500)); set((s) => ({ missionsVersion: s.missionsVersion + 1 })); },
  reward: (reward: MatchReward) => { if (state().match?.id === reward.matchId) set({ reward }); },
  profile: () => void reloadProfile(),
  lobby: (lobby: LobbyState) => set({ lobby }),
  lobbyError: (m: string) => fail(new Error(m)),
  matched: ({ matchId }: { matchId: string }) => { play('capture'); void joinMatch(matchId); },
  offline: () => set({ online: false }),
  kicked: () => { signedOut(); fail(new Error('This account has been suspended.')); },
  expired: () => { signedOut(); toast({ kind: 'info', title: 'Your session ended. Sign in again.' }); },
};
