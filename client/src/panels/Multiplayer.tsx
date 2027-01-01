import { useEffect, useState } from 'react';
import { Copy, Crown, Radio, Users } from 'lucide-react';
import { DIFFICULTY, type Difficulty, type Division, type LobbyState, type Scope } from '@campus/shared';
import { Heading, useBusy } from '../components/ui';
import { BROWSER } from '../lib/edition';
import { fail, openPanel, toast, useGame } from '../lib/store';
import { emit } from '../lib/socket';
import { time } from '../lib/theme';
import { DivisionPicker } from './Home';

const scopeName = (s?: Scope) => (!s ? '' : s.kind === 'division' ? `${s.division} Division` : s.kind === 'major' ? 'Major campuses' : 'Every campus');

export function Multiplayer() {
  const { lobby, profile: p, online } = useGame(), [busy, run] = useBusy(), [size, setSize] = useState(2), [area, setArea] = useState<'major' | 'all' | 'division'>('major'), [division, setDivision] = useState<Division>('Dhaka'), [fillAi, setFill] = useState(true), [difficulty, setDifficulty] = useState<Difficulty>('normal'), [code, setCode] = useState('');
  const call = (e: string, v: object = {}) => run(async () => { const r = await emit<{ ok: boolean; error?: string; state?: LobbyState }>(e, v).catch((x: Error) => ({ ok: false, error: x.message, state: undefined })); if (!r.ok) fail(new Error(r.error)); else if (r.state) useGame.setState({ lobby: r.state }); });
  useEffect(() => { if (online) void call('lobby:get'); }, [online]); // eslint-disable-line react-hooks/exhaustive-deps
  const scope: Scope = area === 'division' ? { kind: 'division', division } : { kind: area }, setup = { size, scope, home: p?.homeUniversityId, fillAi };
  const info = <p className="mb-5 flex flex-wrap gap-x-5 gap-y-1 text-sm text-mute"><span className="inline-flex items-center gap-1.5"><Radio size={15} className="text-neon" /><span className="num">{lobby.online}</span> {lobby.online === 1 ? 'player' : 'players'} online</span><span>Your rating <b className="num text-white">{p?.rating}</b></span></p>;

  if (BROWSER) return <div className="card max-w-xl p-5"><h3 className="text-lg font-semibold">Live matches need the full game</h3><p className="mt-1.5 text-mute">This online version runs inside your browser, so other people cannot join it. AI Challenge plays by the same rules, with up to three rivals. To play live against friends, run the full game from its source code.</p><button className="btn mt-4" onClick={() => openPanel('home')}>Choose another mode</button></div>;

  if (lobby.status === 'queued') return <>{info}<div className="card grid justify-items-center gap-3 border-electric p-8 text-center"><div className="relative grid size-24 place-items-center"><span className="absolute inset-0 animate-ping rounded-full border-2 border-electric/60" /><Users size={38} className="text-electric" /></div><h3 className="text-xl font-semibold">Looking for {lobby.size! - 1 === 1 ? 'an opponent' : `${lobby.size! - 1} opponents`}</h3><p className="num text-mute">{scopeName(lobby.scope)}, {time(lobby.waited ?? 0)}</p><p className="max-w-sm text-sm text-mute">{lobby.fillAi ? 'If nobody of similar skill turns up within 25 seconds, AI rivals take the empty places.' : 'The rating range widens the longer you wait.'}</p><button className="btn ghost" disabled={busy} onClick={() => void call('lobby:leave')}>Stop looking</button></div></>;

  if (lobby.status === 'room') { const host = lobby.members!.find((m) => m.host)?.userId === p?.id; return <>{info}<div className="card border-electric p-5">
    <p className="text-sm text-mute">Share this code with your friends</p><div className="mb-4 flex items-center gap-3"><span className="num text-4xl font-bold tracking-[0.2em]">{lobby.code}</span><button className="btn ghost sm" onClick={() => void navigator.clipboard?.writeText(lobby.code!).then(() => toast({ kind: 'info', title: 'Code copied' })).catch(() => undefined)}><Copy size={15} />Copy</button></div>
    <p className="mb-3">{scopeName(lobby.scope)}, up to {lobby.size} players{lobby.fillAi && `. Empty places go to ${DIFFICULTY[lobby.difficulty!].label.toLowerCase()} AI rivals.`}</p>
    <ul className="mb-5 grid gap-1.5">{lobby.members!.map((m) => <li key={m.userId} className="flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2"><b className="font-display">{m.name}</b>{m.host && <Crown size={15} className="text-gold" aria-label="Host" />}<span className="num ml-auto text-sm text-mute">{m.rating}</span></li>)}{Array.from({ length: lobby.size! - lobby.members!.length }, (_, i) => <li key={i} className="rounded-lg border border-dashed border-line px-3 py-2 text-mute">Open place</li>)}</ul>
    <div className="flex gap-3">{host ? <button className="btn green" disabled={busy || (lobby.members!.length < 2 && !lobby.fillAi)} onClick={() => void call('lobby:start')}>Start match</button> : <span className="self-center text-mute">Waiting for the host to start</span>}<button className="btn ghost" disabled={busy} onClick={() => void call('lobby:leave')}>Leave room</button></div></div></>; }

  return <>{info}
    <div className="grid gap-4">
      <div><div className="mb-1.5 text-sm text-mute">Players</div><div className="flex gap-1.5">{[2, 3, 4].map((n) => <button key={n} className="chip num min-w-10 justify-center" aria-pressed={size === n} onClick={() => setSize(n)}>{n}</button>)}</div></div>
      <div><div className="mb-1.5 text-sm text-mute">Battlefield</div><div className="mb-2 flex flex-wrap gap-1.5">{([['major', 'Major campuses'], ['all', 'Every campus'], ['division', 'One division']] as const).map(([v, l]) => <button key={v} className="chip" aria-pressed={area === v} onClick={() => setArea(v)}>{l}</button>)}</div>{area === 'division' && <DivisionPicker value={division} onChange={setDivision} />}</div>
      <label className="flex min-h-10 items-center gap-2.5"><input type="checkbox" className="size-5 accent-[#3b9dff]" checked={fillAi} onChange={(e) => setFill(e.target.checked)} />Let AI rivals take empty places</label>
    </div>
    <div className="mt-5 grid gap-3 sm:grid-cols-2">
      <section className="card grid content-start gap-3 p-4"><h3 className="text-lg font-semibold">Quick match</h3><p className="text-sm text-mute">Plays against people near your rating. Results change your rating.</p><button className="btn justify-self-start" disabled={busy || !online} onClick={() => void call('lobby:queue', setup)}>Find a match</button></section>
      <section className="card grid content-start gap-3 p-4"><h3 className="text-lg font-semibold">Private room</h3><p className="text-sm text-mute">Get a code to share with friends. Private matches leave your rating alone.</p>{fillAi && <select className="field" aria-label="AI difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>{(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => <option key={d} value={d}>{DIFFICULTY[d].label} AI</option>)}</select>}<button className="btn purple justify-self-start" disabled={busy || !online} onClick={() => void call('lobby:create', { ...setup, difficulty })}>Create room</button></section>
    </div>
    <Heading>Join a room</Heading>
    <form className="flex max-w-sm gap-2" onSubmit={(e) => { e.preventDefault(); void call('lobby:join', { code, home: p?.homeUniversityId }); }}><input className="field num text-lg uppercase tracking-widest" aria-label="Room code" placeholder="CODE" maxLength={5} value={code} onChange={(e) => setCode(e.target.value)} /><button className="btn" disabled={busy || code.trim().length !== 5 || !online}>Join</button></form>
    <p className="mt-5 text-sm text-mute">Matches last up to 15 minutes. Holding 55% of the campuses wins at once; otherwise the largest network wins. Two minutes offline counts as leaving.</p></>;
}
