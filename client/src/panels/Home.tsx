import { useEffect, useMemo, useState } from 'react';
import { ask } from '../components/Ask';
import { Bot, Check, Flag, Gift, Lock, Map as MapIcon, MapPinned, Play, Swords, Timer, Trash2, type LucideIcon } from 'lucide-react';
import { CAMPAIGN, DAILY_REWARDS, DIFFICULTY, DIVISIONS, ITEMS, type Difficulty, type Division, type ItemId, type MatchOutcome, type Profile, type Scope } from '@campus/shared';
import { get, post } from '../lib/api';
import { play } from '../lib/audio';
import { fail, forfeitMatch, joinMatch, openPanel, startSolo, toast, useGame } from '../lib/store';
import { ago, MODE_NAME, time } from '../lib/theme';
import { Heading, RewardLine, useBusy } from '../components/ui';

interface MatchRow { id: string; mode: string; scope: Scope; status: string; outcome: MatchOutcome | null; won: boolean | null; clock: number; stage: number | null; campuses: number; total: number; updatedAt: string }
type SoloMode = 'campaign' | 'conquest' | 'division' | 'ai' | 'time';
const MODES: { id: SoloMode | 'multiplayer'; icon: LucideIcon; color: string; text: string }[] = [
  { id: 'campaign', icon: Flag, color: '#2fe38c', text: 'Nine chapters. Start with one campus and work up to the whole country.' },
  { id: 'conquest', icon: MapIcon, color: '#3b9dff', text: 'Every campus in Bangladesh, three AI rivals. Hold half of the map.' },
  { id: 'division', icon: MapPinned, color: '#ffc94d', text: 'Win control of a single division.' },
  { id: 'multiplayer', icon: Swords, color: '#ff4d6a', text: 'Live matches for two to four players.' },
  { id: 'ai', icon: Bot, color: '#a873ff', text: 'Choose your rivals and how hard they think.' },
  { id: 'time', icon: Timer, color: '#37d5ff', text: 'Three minutes, no rivals. Capture all you can.' },
];

export function DivisionPicker({ value, onChange }: { value: Division; onChange: (d: Division) => void }) {
  return <div className="flex flex-wrap gap-1.5" role="group" aria-label="Division">{DIVISIONS.map((d) => <button key={d} className="chip" aria-pressed={d === value} onClick={() => onChange(d)}>{d}</button>)}</div>;
}

function Daily({ p }: { p: Profile }) {
  const [busy, run] = useBusy();
  const claim = () => void run(async () => { const r = await post<{ text: string; streak: number; profile: Profile }>('/daily').catch(fail); if (!r) return; play('badge'); useGame.setState({ profile: r.profile }); toast({ kind: 'reward', title: `Day ${r.streak} reward collected`, body: r.text }); });
  const day = p.dailyAvailable ? p.loginStreak % 7 : (p.loginStreak - 1) % 7;
  return (
    <div className="card mb-5 flex flex-wrap items-center gap-x-5 gap-y-3 p-4">
      <Gift size={26} className="shrink-0 text-gold" />
      <div className="min-w-0 flex-1 max-sm:basis-[70%]"><b className="font-display">{p.dailyAvailable ? 'Your daily reward is ready' : 'Daily reward collected'}</b><div className="mt-0.5"><RewardLine r={DAILY_REWARDS[day]} itemName={(i) => ITEMS[i as ItemId].name} /></div></div>
      <div className="flex gap-1" role="img" aria-label={`Day ${day + 1} of a 7-day streak`}>{DAILY_REWARDS.map((_, i) => <i key={i} className="h-6 w-2.5 rounded-sm" style={{ background: i < day || (i === day && !p.dailyAvailable) ? '#ffc94d' : i === day ? '#ffc94d66' : '#ffffff1c' }} />)}</div>
      <button className="btn" disabled={busy || !p.dailyAvailable} onClick={claim}>{p.dailyAvailable ? 'Collect' : 'Back tomorrow'}</button>
    </div>
  );
}

export function HomePanel() {
  const { profile: p, byId, match } = useGame(), [rows, setRows] = useState<MatchRow[]>([]), [open, setOpen] = useState<SoloMode | null>(null), [busy, run] = useBusy();
  const [difficulty, setDifficulty] = useState<Difficulty>('normal'), [rivals, setRivals] = useState(2), home = p?.homeUniversityId ? byId.get(p.homeUniversityId) : undefined;
  const [division, setDivision] = useState<Division>(home?.division ?? 'Dhaka'), [area, setArea] = useState<'major' | 'all' | 'division'>('major');
  const load = () => void get<MatchRow[]>('/matches').then(setRows).catch(fail);
  useEffect(load, [match?.id, match?.status]);
  const active = useMemo(() => rows.filter((r) => r.status === 'active' && r.id !== match?.id), [rows, match?.id]), past = rows.filter((r) => r.status !== 'active').slice(0, 5);
  if (!p) return null;
  const start = (body: object) => void run(() => startSolo({ home: p.homeUniversityId, ...body }).catch(fail));
  const scope: Scope = area === 'division' ? { kind: 'division', division } : { kind: area };
  const go = { conquest: () => start({ mode: 'conquest', difficulty }), division: () => start({ mode: 'division', difficulty, rivals, scope: { kind: 'division', division } }), ai: () => start({ mode: 'ai', difficulty, rivals, scope }), time: () => start({ mode: 'time', scope }) };

  return (
    <>
      <Daily p={p} />
      {match && <div className="card mb-5 flex items-center gap-4 border-electric p-4"><div className="flex-1"><b className="font-display">{MODE_NAME[match.mode]} in progress</b><div className="text-sm text-mute">{match.mode === 'multiplayer' ? 'This match keeps running while you are here' : 'The match keeps running while this page is open'}</div></div><button className="btn" onClick={() => openPanel(null)}>Return to map</button></div>}
      <p className="mb-4 text-mute">{home ? <>You start from <b className="text-white">{home.name}</b> whenever it is inside the contested area. <button className="text-sky-300 hover:text-white" onClick={() => openPanel(null)}>Change it on the map</button></> : <>You have no home campus yet. <button className="text-sky-300 hover:text-white" onClick={() => openPanel(null)}>Choose one on the map</button>, or start now from a random campus.</>}</p>

      <div className="grid gap-3 sm:grid-cols-2">
        {MODES.map((m) => (
          <button key={m.id} aria-expanded={open === m.id} onClick={() => { if (m.id === 'multiplayer') openPanel('multiplayer'); else { play('click'); setOpen(open === m.id ? null : m.id); } }}
            className="group relative overflow-hidden rounded-[10px] border p-4 text-left transition hover:-translate-y-0.5" style={{ borderColor: open === m.id ? m.color : `${m.color}44`, background: `linear-gradient(135deg, ${m.color}26, #0b1636aa 60%)` }}>
            <m.icon size={82} color={m.color} className="absolute -bottom-4 -right-3 opacity-15 transition group-hover:opacity-30" />
            <div className="flex items-center gap-2.5"><m.icon size={21} color={m.color} /><h3 className="text-lg font-bold">{MODE_NAME[m.id]}</h3></div><p className="mt-1.5 max-w-[32ch] text-sm leading-snug text-[#c3d2fb]">{m.text}</p>
          </button>))}
      </div>

      {open && open !== 'campaign' && <div className="card mt-3 grid gap-4 border-electric p-4">
        <h3 className="text-lg font-semibold">{MODE_NAME[open]}</h3>
        {(open === 'ai' || open === 'time') && <div><div className="mb-1.5 text-sm text-mute">Battlefield</div><div className="flex flex-wrap gap-1.5">{([['major', 'Major campuses'], ['all', 'Every campus'], ['division', 'One division']] as const).map(([v, l]) => <button key={v} className="chip" aria-pressed={area === v} onClick={() => setArea(v)}>{l}</button>)}</div></div>}
        {(open === 'division' || ((open === 'ai' || open === 'time') && area === 'division')) && <div><div className="mb-1.5 text-sm text-mute">Division</div><DivisionPicker value={division} onChange={setDivision} /></div>}
        {(open === 'division' || open === 'ai') && <div><div className="mb-1.5 text-sm text-mute">AI rivals</div><div className="flex gap-1.5">{[1, 2, 3].map((n) => <button key={n} className="chip num min-w-10 justify-center" aria-pressed={rivals === n} onClick={() => setRivals(n)}>{n}</button>)}</div></div>}
        {open !== 'time' && <div><div className="mb-1.5 text-sm text-mute">Difficulty</div><div className="flex flex-wrap gap-1.5">{(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => <button key={d} className="chip" aria-pressed={difficulty === d} onClick={() => setDifficulty(d)}>{DIFFICULTY[d].label}</button>)}</div><p className="mt-1.5 text-sm text-mute">Rivals act about every {DIFFICULTY[difficulty].think} seconds and earn {Math.round(DIFFICULTY[difficulty].income * 100)}% of your income per campus.</p></div>}
        {open === 'time' && <p className="text-sm text-mute">You start with double resources. 4, 8 and 12 captures earn one, two and three stars.</p>}
        <button className="btn justify-self-start" disabled={busy} onClick={go[open]}><Play size={17} />{busy ? 'Starting…' : 'Start match'}</button>
      </div>}

      {open === 'campaign' && <ol className="mt-3 grid gap-2">{CAMPAIGN.map((s) => { const locked = s.id > p.campaignStage, done = s.id < p.campaignStage; return (
        <li key={s.id} className={`card flex flex-wrap items-center gap-x-4 gap-y-2 p-3.5 ${locked ? 'opacity-50' : ''} ${s.id === p.campaignStage ? 'border-neon' : ''}`}>
          <span className="num grid size-9 shrink-0 place-items-center rounded-lg bg-white/10 text-lg font-bold">{done ? <Check size={18} className="text-neon" aria-label="Completed" /> : locked ? <Lock size={15} aria-label="Locked" /> : s.id}</span>
          <div className="min-w-0 flex-1 basis-52"><b className="font-display">{s.title}</b><p className="text-sm leading-snug text-mute">{s.brief}</p><div className="mt-1 flex flex-wrap gap-x-4 text-sm"><span>{s.rivals} {s.rivals > 1 ? 'rivals' : 'rival'}, {DIFFICULTY[s.difficulty].label.toLowerCase()}</span>{!done && <RewardLine r={s.reward} itemName={(i) => ITEMS[i as ItemId].name} />}</div></div>
          <button className={`btn sm ${done ? 'ghost' : 'green'}`} disabled={locked || busy} onClick={() => start({ mode: 'campaign', stage: s.id })}>{done ? 'Replay' : 'Play'}</button>
        </li>); })}</ol>}

      {active.length > 0 && <><Heading sub="Solo matches pause when you leave, and wait for you">Continue a match</Heading><ul className="grid gap-2">{active.map((r) => <li key={r.id} className="card flex flex-wrap items-center gap-3 p-3"><div className="min-w-0 flex-1"><b className="font-display">{MODE_NAME[r.mode]}{r.stage ? `, chapter ${r.stage}` : ''}{r.scope.division && r.mode !== 'campaign' ? `, ${r.scope.division}` : ''}</b><div className="num text-sm text-mute">{r.campuses} of {r.total} campuses, {time(r.clock)} played</div></div><button className="btn sm" disabled={busy} onClick={() => void run(() => joinMatch(r.id))}>Resume</button><button className="btn ghost red sm" disabled={busy} aria-label="Give up this match" title="Give up this match" onClick={async () => { if (await ask('Give up this match for good?', 'Give up match')) void run(() => forfeitMatch(r.id).then(load).catch(fail)); }}><Trash2 size={15} /></button></li>)}</ul></>}
      {past.length > 0 && <><Heading>Recent results</Heading><ul className="grid gap-1.5">{past.map((r) => <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 border-b border-line/50 pb-1.5 text-sm"><b className={`num w-16 ${r.won ? 'text-neon' : 'text-[#ff8095]'}`}>{r.won ? 'Won' : 'Lost'}</b><span>{MODE_NAME[r.mode]}</span><span className="text-mute">{r.outcome?.reason}</span><span className="ml-auto text-mute">{ago(r.updatedAt)}</span></li>)}</ul></>}
    </>
  );
}
