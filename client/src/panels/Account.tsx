import { useEffect, useState, type FormEvent } from 'react';
import { LogOut } from 'lucide-react';
import type { Profile } from '@campus/shared';
import { Heading, Meter, RewardLine, useBusy } from '../components/ui';
import { api, get, post, setToken } from '../lib/api';
import { play } from '../lib/audio';
import { ask } from '../components/Ask';
import { BROWSER, TILES } from '../lib/edition';
import { saves } from '../lib/transport';
import { fail, logout, saveSettings, select, toast, useGame } from '../lib/store';
import { AVATAR, fmt, RES_UI } from '../lib/theme';

const Toggle = ({ label, sub, on, set }: { label: string; sub?: string; on: boolean; set: (v: boolean) => void }) => (
  <div className="flex items-center justify-between gap-4 py-2.5"><div><div id={label}>{label}</div>{sub && <div className="text-sm text-mute">{sub}</div>}</div><button role="switch" aria-checked={on} aria-labelledby={label} onClick={() => set(!on)} className="relative h-7 w-12 shrink-0 rounded-full bg-white/15 transition aria-checked:bg-electric"><span className="absolute top-1 size-5 rounded-full bg-white transition-all" style={{ left: on ? 24 : 4 }} /></button></div>);
const Volume = ({ label, v, set, off }: { label: string; v: number; set: (n: number) => void; off: boolean }) => (
  <label className={`flex items-center gap-4 py-2.5 ${off ? 'opacity-50' : ''}`}><span className="w-36 shrink-0">{label}</span><input type="range" min={0} max={1} step={0.05} value={v} disabled={off} onChange={(e) => set(Number(e.target.value))} onPointerUp={() => play('select')} className="min-w-0 flex-1 accent-[#3b9dff]" /><span className="num w-10 text-right text-sm text-mute">{Math.round(v * 100)}%</span></label>);

export function SettingsPanel() {
  const s = useGame((x) => x.settings), [busy, run] = useBusy();
  const change = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const form = e.currentTarget, f = Object.fromEntries(new FormData(form)); void run(async () => { const r = await post<{ token: string }>('/auth/password', f).catch(fail); if (r) { setToken(r.token); form.reset(); toast({ kind: 'info', title: 'Password changed', body: 'Your other devices were signed out' }); } }); };
  return (
    <div className="max-w-xl">
      <Heading>Sound</Heading><div className="card divide-y divide-line/60 px-4">
        <Toggle label="Mute everything" on={s.muted} set={(muted) => saveSettings({ muted })} /><Toggle label="Background music" on={s.musicOn} set={(musicOn) => saveSettings({ musicOn })} />
        <Volume label="Music volume" v={s.musicVolume} off={s.muted || !s.musicOn} set={(musicVolume) => saveSettings({ musicVolume })} /><Volume label="Effects volume" v={s.sfxVolume} off={s.muted} set={(sfxVolume) => saveSettings({ sfxVolume })} /></div>
      <Heading>Map and battles</Heading><div className="card divide-y divide-line/60 px-4">
        {TILES && <Toggle label="Street map" sub="OpenStreetMap detail under the territories. Needs internet access." on={s.tiles} set={(tiles) => saveSettings({ tiles })} />}<Toggle label="Battle screen" sub="Show a full-screen battle for your own attacks. Turn it off for faster play." on={s.battleScreen === 'full'} set={(v) => saveSettings({ battleScreen: v ? 'full' : 'quick' })} />
        <Toggle label="Reduce motion" sub="Turns off shaking, pulsing and sliding" on={s.reducedMotion} set={(reducedMotion) => saveSettings({ reducedMotion })} /></div>
      {!BROWSER && <><Heading>Password</Heading><form className="card grid gap-3 p-4" onSubmit={change}><label className="grid gap-1.5 text-sm text-mute">Current password<input className="field" type="password" name="current" required autoComplete="current-password" /></label><label className="grid gap-1.5 text-sm text-mute">New password<input className="field" type="password" name="next" required minLength={8} autoComplete="new-password" /></label><button className="btn justify-self-start" disabled={busy}>Change password</button></form>
      </>}{BROWSER ? <><Heading sub={saves ? 'Your progress is saved in this browser only.' : 'Progress cannot be saved here, so it ends when you close the page.'}>Your commander</Heading><button className="btn ghost" onClick={async () => { if (await ask('Start over as a new commander? You cannot return to this one.', 'Start over')) void logout(); }}>Start over</button></>
        : <button className="btn ghost mt-6" onClick={() => void logout()}><LogOut size={16} />Sign out</button>}
    </div>
  );
}

const LABELS: [string, string][] = [['matches_played', 'Matches played'], ['matches_won', 'Matches won'], ['captures', 'Campuses captured'], ['battles_won', 'Battles won'], ['defended', 'Attacks held off'], ['upgrades', 'Upgrades built'], ['mission_hits', 'Surprise Missions completed'], ['control_max', 'Most campuses held at once'], ['time_best', 'Best Time Attack']];
export function ProfilePanel() {
  const p = useGame((s) => s.profile)!, avatars = useGame((s) => s.avatars), home = useGame((s) => (p.homeUniversityId ? s.byId.get(p.homeUniversityId) : null)), [stats, setStats] = useState<Record<string, number> | null>(null);
  useEffect(() => { void get<{ stats: Record<string, number> }>('/missions').then((d) => setStats(d.stats)).catch(fail); }, []);
  const avatar = (a: string) => void api<Profile>('PATCH', '/me', { avatar: a }).then((profile) => useGame.setState({ profile })).catch(fail);
  return (
    <div className="max-w-2xl">
      <div className="card jamdani flex flex-wrap items-center gap-5 p-5"><span className="grid size-20 place-items-center rounded-xl bg-electric/20 text-5xl" aria-hidden>{AVATAR[p.avatar]}</span><div className="min-w-0 flex-1 basis-56"><h3 className="text-2xl font-bold">{p.username}</h3><p className="text-mute">Level {p.level}, rating <span className="num">{p.rating}</span></p><div className="mt-2"><Meter value={p.xp - p.levelFloor} max={p.levelCeil - p.levelFloor} color={RES_UI.xp.color} label="XP to next level" /></div><p className="num mt-1 text-sm text-mute">{fmt(p.levelCeil - p.xp)} XP to level {p.level + 1}</p></div></div>
      <Heading>Emblem</Heading><div className="flex flex-wrap gap-2">{avatars.map((a) => <button key={a} aria-pressed={p.avatar === a} aria-label={a} className="card grid size-14 place-items-center text-3xl aria-pressed:border-electric aria-pressed:bg-electric/25" onClick={() => avatar(a)}>{AVATAR[a]}</button>)}</div>
      <Heading>Home campus</Heading><p>{home ? <button className="text-sky-300 hover:text-white" onClick={() => select(home.id, true)}>{home.name}, {home.district}</button> : 'Not chosen yet. Select any campus on the map to make it yours.'}</p>
      <Heading>Vault</Heading><RewardLine r={{ coins: p.coins, energy: p.energy, research: p.research, reputation: p.reputation }} />
      <Heading>Career</Heading><dl className="num grid grid-cols-2 gap-2 sm:grid-cols-3">{LABELS.map(([k, l]) => <div key={k} className="card p-3"><dd className="text-xl font-bold">{fmt(stats?.[k] ?? 0)}</dd><dt className="font-body text-sm text-mute">{l}</dt></div>)}</dl>
    </div>
  );
}
