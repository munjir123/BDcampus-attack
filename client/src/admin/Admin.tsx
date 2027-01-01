import L from 'leaflet';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Ban, Building2, Check, Gauge, Pencil, Plus, Shield, ShieldAlert, Swords, Target, Trash2, Trophy, Users, Wallet, Zap, type LucideIcon } from 'lucide-react';
import { ATTACK_IDS, attackOrder, defenseOrder, DIVISIONS, ITEMS, UNIVERSITY_TYPES, type AttackConfig, type DefenseConfig, type Division, type EconomyConfig, type GameConfig, type LeaderboardRow, type MissionDef, type RewardBundle, type University } from '@campus/shared';
import { TILES } from '../lib/edition';
import { ask } from '../components/Ask';
import { Logo } from '../components/Logo';
import { RewardLine, useBusy } from '../components/ui';
import { api, get } from '../lib/api';
import { fail, loadWorld, toast, useGame } from '../lib/store';
import { ago, ATTACK_UI, DEFENSE_UI, fmt, MODE_NAME, TYPE_UI } from '../lib/theme';
import { countryRings } from '../map/territory';

const TABS: { id: string; label: string; icon: LucideIcon; C: () => ReactNode }[] = [
  { id: 'overview', label: 'Overview', icon: Gauge, C: Overview }, { id: 'universities', label: 'Universities', icon: Building2, C: Universities }, { id: 'players', label: 'Players', icon: Users, C: Players }, { id: 'attacks', label: 'Attacks', icon: Zap, C: Attacks },
  { id: 'defenses', label: 'Defenses', icon: Shield, C: Defenses }, { id: 'economy', label: 'Economy', icon: Wallet, C: Economy }, { id: 'missions', label: 'Missions', icon: Target, C: Missions }, { id: 'battles', label: 'Battles', icon: Swords, C: Battles },
  { id: 'leaderboard', label: 'Leaderboards', icon: Trophy, C: Boards }, { id: 'flags', label: 'Suspicious activity', icon: ShieldAlert, C: Flags },
];

export default function Admin() {
  const [tab, setTab] = useState(() => location.hash.slice(1) || 'overview'), t = TABS.find((x) => x.id === tab) ?? TABS[0];
  const go = (id: string) => { history.replaceState(null, '', `#${id}`); setTab(id); };
  return (
    <div className="flex h-full flex-col md:flex-row">
      <aside className="shrink-0 border-b border-line bg-deep md:w-60 md:overflow-y-auto md:border-b-0 md:border-r">
        <div className="jamdani flex items-center justify-between p-4"><Logo small /><a href="/" className="text-sm text-sky-300 md:hidden">Game</a></div>
        <nav aria-label="Admin" className="flex gap-1 overflow-x-auto p-2 md:grid">{TABS.map((x) => <button key={x.id} aria-current={x.id === t.id ? 'page' : undefined} onClick={() => go(x.id)} className="flex min-h-[42px] shrink-0 items-center gap-3 rounded-lg px-3 text-left text-[#c3d2fb] hover:bg-white/5 aria-[current=page]:bg-electric/20 aria-[current=page]:text-white"><x.icon size={18} />{x.label}</button>)}<a href="/" className="mt-3 hidden min-h-[42px] items-center gap-3 rounded-lg px-3 text-mute hover:text-white md:flex"><ArrowLeft size={18} />Back to the game</a></nav>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-7"><h1 className="mb-5 text-2xl font-bold">{t.label}</h1><t.C /></main>
    </div>
  );
}

// ---------------------------------------------------------------- helpers
function useLoad<T>(path: string) {
  const [data, set] = useState<T | null>(null), load = useCallback(() => get<T>(path).then(set).catch(fail), [path]);
  useEffect(() => { void load(); }, [load]);
  return [data, load] as const;
}
const saved = (title: string) => toast({ kind: 'info', title });
const Loading = () => <p className="text-mute">Loading…</p>;
function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return <div className="overflow-x-auto rounded-[10px] border border-line"><table className="w-full min-w-[640px] text-sm"><thead className="bg-white/5 text-left text-mute"><tr>{head.map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-2 font-normal">{h}</th>)}</tr></thead><tbody className="[&_td]:border-t [&_td]:border-line/50 [&_td]:px-3 [&_td]:py-2">{children}</tbody></table></div>;
}
const Num = ({ label, value, set, step = 1, min = 0, max }: { label: string; value: number; set: (n: number) => void; step?: number; min?: number; max?: number }) => <label className="grid gap-1 text-xs text-mute">{label}<input className="field num !min-h-9 text-sm" type="number" value={Number.isNaN(value) ? '' : value} step={step} min={min} max={max} onChange={(e) => set(e.target.valueAsNumber)} /></label>;
const Tick = ({ label, value, set }: { label: string; value: boolean; set: (v: boolean) => void }) => <label className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[#3b9dff]" checked={value} onChange={(e) => set(e.target.checked)} />{label}</label>;
const Text = ({ label, value, set, ...p }: { label: string; value: string; set: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value'>) => <label className="grid gap-1 text-xs text-mute">{label}<input className="field !min-h-9 text-sm" value={value} onChange={(e) => set(e.target.value)} {...p} /></label>;
function Pick<T extends string | number>({ label, value, set, options }: { label: string; value: T; set: (v: T) => void; options: { v: T; l: string }[] }) {
  return <label className="grid gap-1 text-xs text-mute">{label}<select className="field !min-h-9 text-sm" value={value} onChange={(e) => set(options.find((o) => String(o.v) === e.target.value)!.v)}>{options.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}</select></label>;
}

// ---------------------------------------------------------------- sections
interface OverviewData { players: number; activeToday: number; matches: number; activeMatches: number; battles: number; battlesToday: number; universities: number; flags: number; engine: { rooms: number; live: number }; database: string; attacks: { type: keyof GameConfig['attacks']; uses: number; hitRate: number; captures: number; damage: number }[]; audit: { id: number; action: string; detail: Record<string, unknown>; createdAt: string; username: string | null }[] }
function Overview() {
  const [d] = useLoad<OverviewData>('/admin/overview'), cfg = useGame((s) => s.config)!;
  if (!d) return <Loading />;
  return (
    <div className="grid gap-7">
      <dl className="num grid grid-cols-2 gap-3 lg:grid-cols-4">{([['Players', d.players, `${d.activeToday} active today`], ['Matches', d.matches, `${d.activeMatches} unfinished, ${d.engine.live} being played now`], ['Battles', d.battles, `${d.battlesToday} in the last day`], ['Open flags', d.flags, `${d.universities} campuses, ${d.database}`]] as const).map(([l, v, s]) => <div key={l} className="card p-4"><dt className="font-body text-mute">{l}</dt><dd className="text-3xl font-bold">{fmt(v)}</dd><dd className="font-body text-sm text-mute">{s}</dd></div>)}</dl>
      <section><h2 className="mb-2 text-lg font-semibold">Attack usage</h2>{d.attacks.length ? <Table head={['Attack', 'Uses', 'Landed', 'Captures', 'Average damage']}>{d.attacks.map((a) => { const U = ATTACK_UI[a.type]; return <tr key={a.type}><td><span className="flex items-center gap-2"><U.icon size={15} color={U.color} />{cfg.attacks[a.type].name}</span></td><td className="num">{a.uses}</td><td className="num">{a.hitRate}%</td><td className="num">{a.captures}</td><td className="num">{a.damage}</td></tr>; })}</Table> : <p className="text-mute">No battles have been fought yet.</p>}</section>
      <section><h2 className="mb-2 text-lg font-semibold">Recent admin changes</h2>{d.audit.length ? <Table head={['When', 'Who', 'Action', 'Detail']}>{d.audit.map((a) => <tr key={a.id}><td className="whitespace-nowrap text-mute">{ago(a.createdAt)}</td><td>{a.username ?? 'Deleted account'}</td><td>{a.action}</td><td className="max-w-md truncate font-mono text-xs text-mute">{JSON.stringify(a.detail)}</td></tr>)}</Table> : <p className="text-mute">No changes yet.</p>}</section>
    </div>
  );
}

const BLANK: University = { id: '', name: '', short: '', type: 'private', division: 'Dhaka', district: 'Dhaka', locality: '', lat: 23.78, lng: 90.4, scale: 1, aka: '', active: true };
function Universities() {
  const [list, load] = useLoad<University[]>('/admin/universities'), [q, setQ] = useState(''), [edit, setEdit] = useState<{ u: University; isNew: boolean } | null>(null);
  if (edit) return <UniversityForm {...edit} done={() => { setEdit(null); void load(); void loadWorld(); }} cancel={() => setEdit(null)} />;
  const remove = async (u: University) => { if (!(await ask(`Remove ${u.name}? If it appears in match history it is retired instead: hidden from new matches, and you can bring it back by editing it.`, 'Remove'))) return; const r = await api<{ retired: boolean }>('DELETE', `/admin/universities/${u.id}`).catch(fail); if (r) { saved(r.retired ? `${u.short} retired` : `${u.short} removed`); void load(); void loadWorld(); } };
  const shown = list?.filter((u) => `${u.name} ${u.short} ${u.district} ${u.division}`.toLowerCase().includes(q.toLowerCase())) ?? [];
  return !list ? <Loading /> : <><div className="mb-4 flex flex-wrap gap-3"><input className="field max-w-xs" placeholder="Search universities" aria-label="Search universities" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn green" onClick={() => setEdit({ u: BLANK, isNew: true })}><Plus size={16} />Add university</button><span className="self-center text-mute">{shown.length} of {list.length}</span></div>
    <Table head={['Name', 'Short', 'Type', 'District', 'Division', 'Coordinates', 'Size', '']}>{shown.map((u) => <tr key={u.id} className={u.active ? '' : 'opacity-50'}><td>{u.name}{!u.active && ' (retired)'}</td><td className="num">{u.short}</td><td>{TYPE_UI[u.type].label}</td><td>{u.district}</td><td>{u.division}</td><td className="num whitespace-nowrap">{u.lat.toFixed(4)}, {u.lng.toFixed(4)}</td><td className="num">{u.scale}</td><td><span className="flex gap-1.5"><button className="btn ghost sm" onClick={() => setEdit({ u, isNew: false })} aria-label={`Edit ${u.short}`}><Pencil size={14} /></button>{u.active && <button className="btn ghost sm" onClick={() => void remove(u)} aria-label={`Remove ${u.short}`}><Trash2 size={14} /></button>}</span></td></tr>)}</Table></>;
}

function UniversityForm({ u, isNew, done, cancel }: { u: University; isNew: boolean; done: () => void; cancel: () => void }) {
  const [v, setV] = useState(u), [busy, run] = useBusy(), host = useRef<HTMLDivElement>(null), marker = useRef<L.Marker | null>(null), set = (p: Partial<University>) => setV((x) => ({ ...x, ...p })), tile = useGame((s) => s.settings.tiles) && TILES;
  const place = useCallback(async (lat: number, lng: number) => { set({ lat: +lat.toFixed(5), lng: +lng.toFixed(5) }); const r = await get<{ place: { name: string; division: Division } | null }>(`/admin/locate?lat=${lat}&lng=${lng}`).catch(() => null); if (r?.place) set({ district: r.place.name, division: r.place.division }); }, []);
  useEffect(() => {
    const m = L.map(host.current!, { attributionControl: true }).setView([u.lat, u.lng], isNew ? 7 : 13);
    L.polygon(countryRings.map((r) => r.map(([x, y]) => [y, x] as [number, number])), { color: '#3b9dff', weight: 1.5, fillOpacity: tile ? 0.05 : 0.2 }).addTo(m);
    if (tile) L.tileLayer(import.meta.env.VITE_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: import.meta.env.VITE_TILE_ATTRIBUTION || '© OpenStreetMap contributors' }).addTo(m);
    const mk = L.marker([u.lat, u.lng], { draggable: true, icon: L.divIcon({ className: '', iconSize: [34, 34], html: '<div class="mk s3 t-public sel" style="--c:#2fe38c"><i></i></div>' }) }).addTo(m);
    marker.current = mk;
    mk.on('dragend', () => { const p = mk.getLatLng(); void place(p.lat, p.lng); });
    m.on('click', (e) => { mk.setLatLng(e.latlng); void place(e.latlng.lat, e.latlng.lng); });
    return () => { m.remove(); };
  }, [u, isNew, place, tile]);
  useEffect(() => { if (Number.isFinite(v.lat) && Number.isFinite(v.lng)) marker.current?.setLatLng([v.lat, v.lng]); }, [v.lat, v.lng]);
  const save = () => void run(async () => { const r = await api(isNew ? 'POST' : 'PUT', isNew ? '/admin/universities' : `/admin/universities/${u.id}`, v).catch((e) => { fail(e); return null; }); if (r) { saved(`${v.short} saved`); done(); } });
  return (
    <form className="grid gap-5 lg:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="grid content-start gap-3">
        <Text label="Name" value={v.name} set={(name) => set({ name })} required /><div className="grid grid-cols-2 gap-3"><Text label="Abbreviation" value={v.short} set={(short) => set({ short })} required maxLength={12} /><Text label="ID, cannot be changed later" value={v.id} set={(id) => set({ id })} required disabled={!isNew} pattern="[a-z0-9\-]{2,40}" title="Lowercase letters, numbers and dashes" /></div>
        <div className="grid grid-cols-2 gap-3"><Pick label="Type" value={v.type} set={(type) => set({ type })} options={UNIVERSITY_TYPES.map((t) => ({ v: t, l: TYPE_UI[t].label }))} /><Pick label="Size in the game" value={v.scale} set={(scale) => set({ scale })} options={[{ v: 1 as const, l: 'Small' }, { v: 2 as const, l: 'Medium' }, { v: 3 as const, l: 'Large' }]} /></div>
        <div className="grid grid-cols-2 gap-3"><Pick label="Division" value={v.division} set={(division) => set({ division })} options={DIVISIONS.map((d) => ({ v: d, l: d }))} /><Text label="District" value={v.district} set={(district) => set({ district })} required /></div>
        <div className="grid grid-cols-2 gap-3"><Num label="Latitude" value={v.lat} set={(lat) => set({ lat })} step={0.00001} min={20} max={27} /><Num label="Longitude" value={v.lng} set={(lng) => set({ lng })} step={0.00001} min={87} max={93} /></div>
        <Text label="Locality" value={v.locality} set={(locality) => set({ locality })} /><Text label="Other or former names" value={v.aka} set={(aka) => set({ aka })} /><Tick label="Available in new matches" value={v.active} set={(active) => set({ active })} />
        <div className="flex gap-3"><button className="btn" disabled={busy}>Save</button><button type="button" className="btn ghost" onClick={cancel}>Cancel</button></div>
      </div>
      <div><p className="mb-2 text-sm text-mute">Click the map or drag the marker. District and division fill in by themselves.</p><div ref={host} className="h-[460px] rounded-[10px] border border-line" /></div>
    </form>
  );
}

interface PlayerRow { id: string; username: string; email: string; role: 'player' | 'admin'; status: 'active' | 'banned'; xp: number; coins: number; energy: number; research: number; reputation: number; rating: number; hidden: boolean; lastSeen: string; matches: number; flags: number }
function Players() {
  const [q, setQ] = useState(''), [search, setSearch] = useState(''), [list, load] = useLoad<PlayerRow[]>(`/admin/players?q=${encodeURIComponent(search)}`), [edit, setEdit] = useState<PlayerRow | null>(null), [busy, run] = useBusy(), me = useGame((s) => s.profile!.id);
  useEffect(() => { const t = setTimeout(() => setSearch(q), 300); return () => clearTimeout(t); }, [q]);
  const patch = (id: string, b: object, msg: string) => run(async () => { const r = await api('PATCH', `/admin/players/${id}`, b).catch((e) => { fail(e); return null; }); if (r) { saved(msg); setEdit(null); await load(); } });
  return (
    <><input className="field mb-4 max-w-xs" placeholder="Search by name or email" aria-label="Search players" value={q} onChange={(e) => setQ(e.target.value)} />
      {edit && <div className="card mb-4 grid gap-3 border-electric p-4"><h2 className="text-lg font-semibold">{edit.username}</h2><div className="grid grid-cols-2 gap-3 sm:grid-cols-5">{(['coins', 'energy', 'research', 'reputation', 'xp'] as const).map((k) => <Num key={k} label={k === 'xp' ? 'XP' : k[0].toUpperCase() + k.slice(1)} value={edit[k]} set={(n) => setEdit({ ...edit, [k]: n })} />)}</div><div className="flex flex-wrap items-center gap-5"><Tick label="Administrator" value={edit.role === 'admin'} set={(a) => setEdit({ ...edit, role: a ? 'admin' : 'player' })} /><Tick label="Hide from leaderboards" value={edit.hidden} set={(hidden) => setEdit({ ...edit, hidden })} /></div><div className="flex gap-3"><button className="btn" disabled={busy} onClick={() => void patch(edit.id, { coins: edit.coins, energy: edit.energy, research: edit.research, reputation: edit.reputation, xp: edit.xp, role: edit.role, hidden: edit.hidden }, `${edit.username} updated`)}>Save</button><button className="btn ghost" onClick={() => setEdit(null)}>Cancel</button></div></div>}
      {!list ? <Loading /> : !list.length ? <p className="text-mute">No players match.</p> : <Table head={['Player', 'Email', 'Coins', 'Energy', 'Research', 'XP', 'Rating', 'Matches', 'Flags', 'Seen', '']}>{list.map((p) => <tr key={p.id} className={p.status === 'banned' ? 'bg-danger/10' : ''}><td><b>{p.username}</b>{p.role === 'admin' && <span className="ml-2 text-gold">Admin</span>}{p.status === 'banned' && <span className="ml-2 text-[#ff8095]">Suspended</span>}</td><td className="text-mute">{p.email}</td>{[p.coins, p.energy, p.research, p.xp, p.rating, p.matches, p.flags].map((n, i) => <td key={i} className="num">{fmt(n)}</td>)}<td className="whitespace-nowrap text-mute">{ago(p.lastSeen)}</td><td><span className="flex gap-1.5"><button className="btn ghost sm" aria-label={`Edit ${p.username}`} onClick={() => setEdit(p)}><Pencil size={14} /></button>{p.id !== me && <button className={`btn sm ${p.status === 'banned' ? 'green' : 'ghost'}`} disabled={busy} onClick={async () => { if (p.status === 'banned' || (await ask(`Suspend ${p.username}? They are signed out at once.`, 'Suspend'))) void patch(p.id, { status: p.status === 'banned' ? 'active' : 'banned' }, p.status === 'banned' ? 'Account restored' : 'Account suspended'); }}>{p.status === 'banned' ? <Check size={14} /> : <Ban size={14} />}{p.status === 'banned' ? 'Restore' : 'Suspend'}</button>}</span></td></tr>)}</Table>}</>
  );
}

function useConfig() { const [d, load] = useLoad<{ config: GameConfig; missions: MissionDef[]; metrics: string[] }>('/admin/config'); return [d, async () => { await load(); await loadWorld(); }] as const; }
function ResetConfig({ k, load }: { k: string; load: () => Promise<void> }) { return <button className="btn ghost red sm mb-4" onClick={async () => { if (!(await ask('Restore the original values for this whole section?', 'Restore'))) return; const r = await api('DELETE', `/admin/config/${k}`).catch((e) => { fail(e); return null; }); if (r) { saved('Original values restored'); await load(); } }}>Restore original values</button>; }
const Note = () => <p className="mb-3 text-mute">Changes apply to matches started from now on. Running matches keep the rules they began with.</p>;

function Attacks() { const [d, load] = useConfig(); return !d ? <Loading /> : <><Note /><ResetConfig k="attacks" load={load} /><div className="grid gap-3 xl:grid-cols-2">{attackOrder.map((id) => <AttackForm key={`${id}${JSON.stringify(d.config.attacks[id])}`} a={d.config.attacks[id]} load={load} />)}</div></>; }
function AttackForm({ a, load }: { a: AttackConfig; load: () => Promise<void> }) {
  const [v, setV] = useState(a), [busy, run] = useBusy(), U = ATTACK_UI[a.id], set = (p: Partial<AttackConfig>) => setV({ ...v, ...p }), cost = (k: keyof AttackConfig['cost']) => (n: number) => set({ cost: { ...v.cost, [k]: n } });
  const save = () => run(async () => { const { power, success, cost: c, cooldown, pierce, canCapture, enabled } = v; const r = await api('PUT', `/admin/config/attacks/${a.id}`, { power, success, cost: c, cooldown, pierce, canCapture, enabled }).catch((e) => { fail(e); return null; }); if (r) { saved(`${a.name} saved`); await load(); } });
  return <section className="card p-4"><h2 className="mb-3 flex items-center gap-2 text-lg font-semibold"><U.icon size={18} color={U.color} />{a.name}</h2><div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><Num label="Power" value={v.power} set={(power) => set({ power })} /><Num label="Success (0–1)" value={v.success} step={0.01} max={1} set={(success) => set({ success })} /><Num label="Cooldown (s)" value={v.cooldown} set={(cooldown) => set({ cooldown })} /><Num label="Armor ignored (0–1)" value={v.pierce} step={0.05} max={1} set={(pierce) => set({ pierce })} /><Num label="Coins" value={v.cost.coins} set={cost('coins')} /><Num label="Energy" value={v.cost.energy} set={cost('energy')} /><Num label="Research" value={v.cost.research} set={cost('research')} /></div><div className="mt-3 flex flex-wrap items-center gap-5"><Tick label="Can capture" value={v.canCapture} set={(canCapture) => set({ canCapture })} /><Tick label="Enabled" value={v.enabled} set={(enabled) => set({ enabled })} /><button className="btn sm ml-auto" disabled={busy || v === a} onClick={() => void save()}>Save</button></div></section>;
}

function Defenses() { const [d, load] = useConfig(); return !d ? <Loading /> : <><Note /><ResetConfig k="defenses" load={load} /><div className="grid gap-3 xl:grid-cols-2">{defenseOrder.map((id) => <DefenseForm key={`${id}${JSON.stringify(d.config.defenses[id])}`} d={d.config.defenses[id]} names={d.config} load={load} />)}</div></>; }
function DefenseForm({ d, names, load }: { d: DefenseConfig; names: GameConfig; load: () => Promise<void> }) {
  const [v, setV] = useState(d), [busy, run] = useBusy(), U = DEFENSE_UI[d.id], set = (p: Partial<DefenseConfig>) => setV({ ...v, ...p }), cost = (k: keyof DefenseConfig['cost']) => (n: number) => set({ cost: { ...v.cost, [k]: n } });
  const save = () => run(async () => { const { cost: c, duration, cooldown, absorb, resist, enabled } = v; const r = await api('PUT', `/admin/config/defenses/${d.id}`, { cost: c, duration, cooldown, absorb, resist, enabled }).catch((e) => { fail(e); return null; }); if (r) { saved(`${d.name} saved`); await load(); } });
  return <section className="card p-4"><h2 className="mb-3 flex items-center gap-2 text-lg font-semibold"><U.icon size={18} color={U.color} />{d.name}</h2><div className="grid grid-cols-3 gap-3"><Num label="Duration (s)" value={v.duration} set={(duration) => set({ duration })} /><Num label="Cooldown (s)" value={v.cooldown} set={(cooldown) => set({ cooldown })} /><Num label="Absorbs" value={v.absorb} set={(absorb) => set({ absorb })} /><Num label="Coins" value={v.cost.coins} set={cost('coins')} /><Num label="Energy" value={v.cost.energy} set={cost('energy')} /><Num label="Research" value={v.cost.research} set={cost('research')} /></div>{!d.immune && <details className="mt-3"><summary className="cursor-pointer text-sm text-sky-300">Resistance to each attack (0–0.8)</summary><div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">{ATTACK_IDS.map((a) => <Num key={a} label={names.attacks[a].name} value={v.resist[a] ?? 0} step={0.05} max={0.8} set={(n) => set({ resist: { ...v.resist, [a]: n } })} />)}</div></details>}<div className="mt-3 flex items-center justify-between"><Tick label="Enabled" value={v.enabled} set={(enabled) => set({ enabled })} /><button className="btn sm" disabled={busy || v === d} onClick={() => void save()}>Save</button></div></section>;
}

const ECON: [keyof EconomyConfig, string, number][] = [['startCoins', 'Starting coins', 10], ['startEnergy', 'Starting energy', 5], ['startResearch', 'Starting research', 10], ['baseEnergyPerMin', 'Base energy per minute', 5], ['energyCapBase', 'Energy limit', 10], ['energyCapPerCampus', 'Energy limit per campus', 1], ['logisticsPerCampus', 'Extra attack cost per campus owned', 0.01], ['regenPctPerSec', 'Defense recovery, % per second', 0.1], ['regenDelay', 'Seconds of calm before recovery', 1], ['captureGrace', 'Protection after capture (s)', 1], ['maxItemsPerMatch', 'Items allowed per match', 1]];
function Economy() { const [d, load] = useConfig(); return !d ? <Loading /> : <><Note /><ResetConfig k="economy" load={load} /><EconomyForm key={JSON.stringify(d.config.economy)} e={d.config.economy} load={load} /></>; }
function EconomyForm({ e, load }: { e: EconomyConfig; load: () => Promise<void> }) { const [v, setV] = useState(e), [busy, run] = useBusy(); return <section className="card max-w-3xl p-4"><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{ECON.map(([k, l, step]) => <Num key={k} label={l} value={v[k]} step={step} set={(n) => setV({ ...v, [k]: n })} />)}</div><button className="btn mt-4" disabled={busy || v === e} onClick={() => void run(async () => { const r = await api('PUT', '/admin/config/economy', v).catch((x) => { fail(x); return null; }); if (r) { saved('Economy saved'); await load(); } })}>Save</button></section>; }

const NEW_MISSION: MissionDef = { id: '', title: '', description: '', period: 'daily', metric: 'captures', op: 'add', target: 1, reward: { coins: 100, xp: 50 }, active: true };
function Missions() {
  const [d, load] = useConfig(), [v, setV] = useState<MissionDef | null>(null), [isNew, setNew] = useState(false), [busy, run] = useBusy();
  if (!d) return <Loading />;
  const set = (p: Partial<MissionDef>) => setV((x) => ({ ...x!, ...p })), rw = (k: keyof RewardBundle) => (n: number) => set({ reward: { ...v!.reward, [k]: n || 0 } });
  const remove = async (m: MissionDef) => { if (!(await ask(`Delete "${m.title}"? Players lose their progress on it.`, 'Delete'))) return; const r = await api('DELETE', `/admin/missions/${m.id}`).catch((e) => { fail(e); return null; }); if (r) { saved('Mission deleted'); await load(); } };
  return (
    <><button className="btn green mb-4" onClick={() => { setV(NEW_MISSION); setNew(true); }}><Plus size={16} />Add mission</button>
      {v && <form className="card mb-4 grid gap-3 border-electric p-4" onSubmit={(e) => { e.preventDefault(); void run(async () => { const { coins, energy, research, reputation, xp, items } = v.reward; const r = await api('PUT', `/admin/missions/${v.id}`, { ...v, reward: { coins, energy, research, reputation, xp, items } }).catch((x) => { fail(x); return null; }); if (r) { saved('Mission saved'); setV(null); await load(); } }); }}>
        <div className="grid gap-3 sm:grid-cols-3"><Text label="ID" value={v.id} set={(id) => set({ id })} required disabled={!isNew} pattern="[a-z0-9\-]{2,40}" title="Lowercase letters, numbers and dashes" /><Text label="Title" value={v.title} set={(title) => set({ title })} required /><Text label="Description" value={v.description} set={(description) => set({ description })} required /></div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><Pick label="Repeats" value={v.period} set={(period) => set({ period })} options={[{ v: 'daily', l: 'Daily' }, { v: 'weekly', l: 'Weekly' }]} /><Pick label="Counts" value={v.metric} set={(metric) => set({ metric })} options={d.metrics.map((m) => ({ v: m, l: m.replaceAll('_', ' ') }))} /><Pick label="How it counts" value={v.op} set={(op) => set({ op })} options={[{ v: 'add', l: 'Add up' }, { v: 'max', l: 'Best value' }]} /><Num label="Target" value={v.target} min={1} set={(target) => set({ target })} /></div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">{(['coins', 'energy', 'research', 'reputation', 'xp'] as const).map((k) => <Num key={k} label={`Reward: ${k === 'xp' ? 'XP' : k}`} value={v.reward[k] ?? 0} set={rw(k)} />)}</div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">{Object.values(ITEMS).map((i) => <Num key={i.id} label={`Reward: ${i.name}`} value={v.reward.items?.[i.id] ?? 0} max={10} set={(n) => { const items = { ...v.reward.items, [i.id]: n || 0 }; if (!n) delete items[i.id]; set({ reward: { ...v.reward, items } }); }} />)}</div>
        <div className="flex items-center gap-4"><Tick label="Active" value={v.active} set={(active) => set({ active })} /><button className="btn" disabled={busy}>Save</button><button type="button" className="btn ghost" onClick={() => setV(null)}>Cancel</button></div></form>}
      <Table head={['Mission', 'Repeats', 'Counts', 'Target', 'Reward', 'Active', '']}>{d.missions.map((m) => <tr key={m.id} className={m.active ? '' : 'opacity-50'}><td><b>{m.title}</b><div className="text-mute">{m.description}</div></td><td>{m.period === 'daily' ? 'Daily' : 'Weekly'}</td><td>{m.metric.replaceAll('_', ' ')}</td><td className="num">{m.target}</td><td><RewardLine r={m.reward} /></td><td>{m.active ? 'Yes' : 'No'}</td><td><span className="flex gap-1.5"><button className="btn ghost sm" aria-label={`Edit ${m.title}`} onClick={() => { setV(m); setNew(false); }}><Pencil size={14} /></button><button className="btn ghost sm" aria-label={`Delete ${m.title}`} onClick={() => void remove(m)}><Trash2 size={14} /></button></span></td></tr>)}</Table></>
  );
}

interface BattleRow { id: string; attacker: string; defender: string | null; type: keyof GameConfig['attacks']; from: string; to: string; success: boolean; captured: boolean; damage: number; score: number; createdAt: string; mode: string }
function Battles() {
  const [list, load] = useLoad<BattleRow[]>('/admin/battles'), { byId, config } = useGame();
  useEffect(() => { const t = setInterval(() => void load(), 5000); return () => clearInterval(t); }, [load]);
  const n = (id: string) => byId.get(id)?.short ?? id;
  return !list ? <Loading /> : !list.length ? <p className="text-mute">No battles yet.</p> : <><p className="mb-3 text-mute">The latest 100 battles, refreshed every five seconds</p><Table head={['When', 'Mode', 'Attacker', 'Attack', 'Route', 'Defender', 'Result', 'Damage', 'Score']}>{list.map((b) => <tr key={b.id}><td className="whitespace-nowrap text-mute">{ago(b.createdAt)}</td><td>{MODE_NAME[b.mode]}</td><td>{b.attacker}</td><td>{config!.attacks[b.type].name}</td><td className="whitespace-nowrap">{n(b.from)} → {n(b.to)}</td><td>{b.defender ?? 'Neutral'}</td><td className={b.captured ? 'text-neon' : ''}>{b.captured ? 'Captured' : b.success ? 'Hit' : 'Blocked'}</td><td className="num">{b.damage}</td><td className="num">{b.score}</td></tr>)}</Table></>;
}

function Boards() {
  const [d, load] = useLoad<{ week: LeaderboardRow[]; all: LeaderboardRow[] }>('/admin/leaderboard');
  const act = async (fn: () => Promise<unknown>, msg: string) => { const r = await fn().catch((e) => { fail(e); return null; }); if (r) { saved(msg); void load(); } };
  if (!d) return <Loading />;
  const B = ({ title, rows }: { title: string; rows: LeaderboardRow[] }) => <section className="mb-7"><h2 className="mb-2 text-lg font-semibold">{title}</h2>{rows.length ? <Table head={['Rank', 'Player', 'Points', 'Captures', 'Wins', '']}>{rows.map((r) => <tr key={r.userId}><td className="num">{r.rank}</td><td>{r.username}</td><td className="num">{fmt(r.value)}</td><td className="num">{r.captures}</td><td className="num">{r.wins}</td><td><span className="flex gap-1.5"><button className="btn ghost sm" onClick={() => void act(() => api('PATCH', `/admin/players/${r.userId}`, { hidden: true }), `${r.username} hidden`)}>Hide</button><button className="btn ghost red sm" onClick={async () => { if (await ask(`Erase every score ${r.username} has earned? This cannot be undone.`, 'Erase scores')) void act(() => api('DELETE', `/admin/leaderboard/${r.userId}`), 'Scores erased'); }}>Erase scores</button></span></td></tr>)}</Table> : <p className="text-mute">No scores yet.</p>}</section>;
  return <><p className="mb-4 text-mute">To show a hidden player again, edit them under Players.</p><B title="This week" rows={d.week} /><B title="All time" rows={d.all} /></>;
}

interface Flag { id: number; kind: string; detail: object; reviewed: boolean; createdAt: string; userId: string | null; username: string | null; status: string }
const FLAG: Record<string, string> = { invalid_actions: 'Impossible moves, such as attacking out of range', action_flood: 'Far more actions than a person can make', malformed_action: 'Messages the game client never sends', refresh_token_reuse: 'An old sign-in token was used again' };
function Flags() {
  const [list, load] = useLoad<Flag[]>('/admin/suspicious');
  const review = async (f: Flag) => { const r = await api('POST', `/admin/suspicious/${f.id}/review`, {}).catch((e) => { fail(e); return null; }); if (r) void load(); };
  const suspend = async (f: Flag) => { if (!(await ask(`Suspend ${f.username}?`, 'Suspend'))) return; const r = await api('PATCH', `/admin/players/${f.userId}`, { status: 'banned' }).catch((e) => { fail(e); return null; }); if (r) { saved('Account suspended'); await review(f); } };
  return !list ? <Loading /> : !list.length ? <p className="text-mute">Nothing suspicious has been recorded.</p> : <Table head={['When', 'Player', 'What happened', 'Detail', '']}>{list.map((f) => <tr key={f.id} className={f.reviewed ? 'opacity-50' : ''}><td className="whitespace-nowrap text-mute">{ago(f.createdAt)}</td><td>{f.username}{f.status === 'banned' && <span className="ml-2 text-[#ff8095]">Suspended</span>}</td><td>{FLAG[f.kind] ?? f.kind}</td><td className="max-w-sm truncate font-mono text-xs text-mute" title={JSON.stringify(f.detail)}>{JSON.stringify(f.detail)}</td><td>{!f.reviewed && <span className="flex gap-1.5"><button className="btn ghost sm" onClick={() => void review(f)}>Mark reviewed</button>{f.status !== 'banned' && <button className="btn ghost red sm" onClick={() => void suspend(f)}>Suspend</button>}</span>}</td></tr>)}</Table>;
}
