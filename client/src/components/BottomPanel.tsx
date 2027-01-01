import { useEffect, useState } from 'react';
import { Flag, ShieldCheck, Swords, Wrench, Zap, type LucideIcon } from 'lucide-react';
import type { EventKind, RewardBundle } from '@campus/shared';
import { get } from '../lib/api';
import { openPanel, select, uniOf, useGame } from '../lib/store';
import { ago, ATTACK_UI, ownerColor, time } from '../lib/theme';
import { Meter } from './ui';

export interface Mission { id: string; title: string; description: string; period: 'daily' | 'weekly'; target: number; progress: number; claimed: boolean; reward: RewardBundle }
const ICON: Partial<Record<EventKind, LucideIcon>> = { capture: Flag, defense: ShieldCheck, upgrade: Wrench, battle: Swords };
const col = 'flex min-h-0 min-w-0 flex-col px-3.5 pb-2';
const Title = ({ children }: { children: React.ReactNode }) => <h3 className="mb-1 shrink-0 font-display text-sm font-semibold text-[#c3d2fb]">{children}</h3>;

export function BottomPanel({ stacked = false }: { stacked?: boolean }) {
  const { battles, events, match, missionsVersion: v } = useGame(), [missions, setMissions] = useState<Mission[]>([]), [world, setWorld] = useState<{ id: string; to: string; attacker: string; defender: string | null; createdAt: string }[]>([]);
  useEffect(() => { void get<{ missions: Mission[] }>('/missions').then((d) => setMissions(d.missions)).catch(() => undefined); }, [v, match?.status]);
  useEffect(() => { if (!match) void get<typeof world>('/feed').then(setWorld).catch(() => undefined); }, [match?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Captures, defenses and upgrades; routine hits already appear under recent battles.
  const feed = events.filter((e) => e.kind !== 'battle');
  return (
    <div className={stacked ? 'grid gap-6' : 'grid h-full grid-cols-3 divide-x divide-line'}>
      <section className={col}><Title>Recent battles</Title><ul className="min-h-0 flex-1 overflow-y-auto text-sm">
        {match ? battles.slice(0, 15).map((b) => { const U = ATTACK_UI[b.type]; return <li key={b.id}><button className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-white/5" onClick={() => select(b.to, true)}><U.icon size={14} color={U.color} className="shrink-0" /><span className="size-2 shrink-0 rounded-full" style={{ background: ownerColor(b.attacker) }} /><span className="truncate">{uniOf(b.from).short} → {uniOf(b.to).short}</span><span className={`num ml-auto shrink-0 ${b.captured ? 'text-neon' : b.success ? '' : 'text-mute'}`}>{b.captured ? 'Captured' : b.success ? `-${b.damage}` : 'Blocked'}</span></button></li>; })
          : world.map((b) => <li key={b.id} className="flex items-center gap-2 px-1 py-0.5"><Flag size={13} className="shrink-0 text-neon" /><span className="truncate"><b className="num">{useGame.getState().byId.get(b.to)?.short ?? b.to}</b> to {b.attacker}</span><span className="ml-auto shrink-0 text-xs text-mute">{ago(b.createdAt)}</span></li>)}
        {(match ? !battles.length : !world.length) && <li className="text-mute">{match ? 'No battles yet. Select a pulsing campus to attack.' : 'No captures on this server yet.'}</li>}</ul></section>
      <section className={col}><Title>Mission progress</Title><ul className="grid grid-cols-1 min-h-0 flex-1 content-start gap-1.5 overflow-y-auto text-sm">{missions.filter((x) => !x.claimed).sort((a, b) => b.progress / b.target - a.progress / a.target).slice(0, 6).map((x) => <li key={x.id}><button className="w-full text-left" onClick={() => openPanel('missions')}><span className="flex justify-between gap-2"><span className="truncate">{x.description}</span><span className={`num shrink-0 ${x.progress >= x.target ? 'text-neon' : 'text-mute'}`}>{x.progress >= x.target ? 'Claim' : `${x.progress}/${x.target}`}</span></span><Meter value={x.progress} max={x.target} color={x.progress >= x.target ? '#2fe38c' : '#3b9dff'} label={x.title} h={4} /></button></li>)}{missions.length > 0 && missions.every((x) => x.claimed) && <li className="text-mute">Every mission is done. New ones arrive at midnight.</li>}</ul></section>
      <section className={col}><Title>Activity feed</Title><ul className="min-h-0 flex-1 overflow-y-auto text-sm" aria-live="off">{feed.map((e) => { const I = ICON[e.kind] ?? Zap; return <li key={e.id} className="flex items-start gap-2 px-1 py-0.5"><I size={14} className="mt-1 shrink-0" color={ownerColor(e.slot)} /><span>{e.text}</span><span className="num ml-auto shrink-0 text-xs text-mute">{time(e.clock)}</span></li>; })}{!feed.length && <li className="text-mute">{match ? 'Captures, upgrades and defenses will appear here.' : 'Start a match to see live activity.'}</li>}</ul></section>
    </div>
  );
}
