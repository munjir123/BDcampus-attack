import { Crown, LogOut, MousePointerClick, WifiOff } from 'lucide-react';
import { ask } from './Ask';
import { incomeOf } from '@campus/shared';
import { fail, forfeitMatch, openPanel, select, uniOf, useGame } from '../lib/store';
import { fmt, ownerColor, RES_UI, TYPE_UI } from '../lib/theme';
import { Meter, useBusy } from './ui';

/** Match overview when no campus is selected: who holds what, the goal, and income. */
export function Standings({ compact = false }: { compact?: boolean }) {
  const m = useGame((s) => s.match), unis = useGame((s) => s.unis), home = useGame((s) => s.profile?.homeUniversityId), [busy, run] = useBusy();
  if (!m) return (
    <div className="grid gap-4">
      <h2 className="text-xl font-semibold">{unis.length} campuses on the map</h2>
      <p className="text-mute">Select any campus to see its details. Start a match to begin capturing them.</p>
      <button className="btn" onClick={() => openPanel('home')}>Choose a game mode</button>
      {home && <button className="btn ghost" onClick={() => select(home, true)}>Go to my home campus</button>}
      <div className="card grid gap-2.5 p-3.5 text-sm"><b className="font-display">Marker shapes</b>{([['public', 'Public university'], ['private', 'Private university'], ['international', 'International university'], ['special', 'Medical college']] as const).map(([t, l]) => <div key={t} className="flex items-center gap-2.5"><span className={`mk t-${t} !size-6`} style={{ '--c': TYPE_UI[t].color } as React.CSSProperties}><i /></span>{l}</div>)}<p className="text-mute">During a match, color shows the owner and shape still shows the type.</p></div>
    </div>);
  const hold = m.players.map((p) => m.objective.uids.filter((id) => m.campuses[id].owner === p.slot).length), goal = m.objective.kind === 'control' ? m.objective.target : m.uids.length;
  const order = [...m.players].sort((a, b) => hold[b.slot] - hold[a.slot]);
  const text = m.objective.kind === 'control' ? `Hold ${m.objective.target} of ${m.objective.uids.length} campuses${m.scope.division ? ` in ${m.scope.division}` : ''}` : 'Capture as many campuses as you can';
  if (compact) return <div><div className="mb-1.5 text-xs text-mute">{text}</div><div className="flex gap-3">{order.map((p) => <span key={p.slot} className="num inline-flex items-center gap-1.5 text-sm font-semibold"><span className="size-2.5 rounded-full" style={{ background: ownerColor(p.slot) }} />{p.slot === m.slot ? 'You' : p.name.split(' ')[0]} {hold[p.slot]}</span>)}</div></div>;
  const inc = incomeOf(m.slot, m.campuses, uniOf, m.clock, m.config, m.me.reputation);
  return (
    <div className="grid gap-4">
      <div><h2 className="text-xl font-semibold">{text}</h2>{m.objective.uids.length < m.uids.length && <p className="mt-1 text-sm text-mute">Campuses across the border can be captured too, but do not count toward the goal.</p>}</div>
      <ol className="grid gap-2">
        {order.map((p, i) => <li key={p.slot} className={`card p-3 ${p.alive ? '' : 'opacity-50'}`} style={p.slot === m.slot ? { borderColor: ownerColor(p.slot) } : undefined}>
          <div className="mb-1.5 flex items-center gap-2"><span className="size-3 rounded-full" style={{ background: ownerColor(p.slot), boxShadow: `0 0 8px ${ownerColor(p.slot)}` }} /><b className="min-w-0 flex-1 truncate font-display">{p.name}{p.slot === m.slot && ' (you)'}</b>{!p.connected && <WifiOff size={14} className="text-mute" aria-label="Disconnected" />}{i === 0 && hold[p.slot] > 1 && <Crown size={15} color="#ffc94d" aria-label="In the lead" />}<span className="num text-lg font-bold">{hold[p.slot]}</span></div>
          {p.alive ? <Meter value={hold[p.slot]} max={goal} color={ownerColor(p.slot)} label={`${p.name} progress`} /> : <span className="text-sm text-mute">Eliminated</span>}
        </li>)}
      </ol>
      <div className="card p-3"><div className="mb-2 font-display font-semibold">Income per minute</div><div className="num grid grid-cols-3 gap-2">{(['coins', 'energy', 'research'] as const).map((k) => { const R = RES_UI[k]; return <span key={k} className="inline-flex items-center gap-1.5"><R.icon size={15} color={R.color} aria-label={R.label} />+{fmt(inc[k])}</span>; })}</div><div className="mt-2 text-sm text-mute">Energy limit {Math.round(inc.energyCap)}</div></div>
      <p className="flex gap-2 text-sm text-mute"><MousePointerClick size={17} className="mt-0.5 shrink-0" />Pulsing campuses are within reach. Select one to attack, or one of your own to defend and upgrade it.</p>
      {m.status === 'active' && <button className="btn ghost red sm justify-self-start" disabled={busy} onClick={async () => { if (await ask('Leave this match for good? You will lose it, and your campuses become neutral. To pause a solo match instead, just go to Home.', 'Give up match')) void run(() => forfeitMatch(m.id).catch(fail)); }}><LogOut size={15} />Give up match</button>}
    </div>
  );
}
