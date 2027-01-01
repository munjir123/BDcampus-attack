import { useEffect, useState } from 'react';
import { BrainCircuit, Crown, Flag, FlaskConical, Map as MapIcon, Shield, Swords, Timer, Trophy, Zap, type LucideIcon } from 'lucide-react';
import { canAfford, DIVISIONS, ITEMS, ITEM_IDS, type AchievementDef, type Division, type ItemId, type LeaderboardRow, type Profile } from '@campus/shared';
import type { Mission } from '../components/BottomPanel';
import { CostLine, Empty, Heading, Meter, RewardLine, Tabs, useBusy } from '../components/ui';
import { get, post } from '../lib/api';
import { play } from '../lib/audio';
import { fail, send, toast, uniOf, useGame } from '../lib/store';
import { AVATAR, fmt } from '../lib/theme';

const BADGE: Record<string, LucideIcon> = { flag: Flag, crown: Crown, flask: FlaskConical, zap: Zap, map: MapIcon, trophy: Trophy, shield: Shield, timer: Timer, brain: BrainCircuit, swords: Swords };
const itemName = (i: string) => ITEMS[i as ItemId].name;

export function MissionsPanel() {
  const v = useGame((s) => s.missionsVersion), [d, setD] = useState<{ missions: Mission[]; achievements: (AchievementDef & { progress: number; earnedAt: string | null })[] } | null>(null), [busy, run] = useBusy();
  const load = () => get<NonNullable<typeof d>>('/missions').then(setD).catch(fail);
  useEffect(() => { void load(); }, [v]);
  const claim = (m: Mission) => void run(async () => { const r = await post<{ text: string; profile: Profile }>(`/missions/${m.id}/claim`).catch(fail); if (r) { play('badge'); toast({ kind: 'reward', title: 'Reward collected', body: r.text }); useGame.setState((s) => ({ profile: r.profile, missionsVersion: s.missionsVersion + 1 })); } });
  if (!d) return <p className="text-mute">Loading missions…</p>;
  return (
    <>
      {(['daily', 'weekly'] as const).map((p) => <section key={p} className="mb-7"><Heading sub={p === 'daily' ? 'New every midnight, Bangladesh time' : 'New every Saturday'}>{p === 'daily' ? 'Daily missions' : 'Weekly missions'}</Heading>
        <ul className="grid gap-2">{d.missions.filter((m) => m.period === p).map((m) => <li key={m.id} className={`card flex flex-wrap items-center gap-x-4 gap-y-2 p-3 ${m.claimed ? 'opacity-55' : m.progress >= m.target ? 'border-neon' : ''}`}><div className="min-w-0 flex-1 basis-56"><div className="flex justify-between gap-3"><b className="font-display">{m.title}</b><span className="num text-sm text-mute">{m.progress} / {m.target}</span></div><p className="mb-1.5 text-sm text-mute">{m.description}</p><Meter value={m.progress} max={m.target} color={m.progress >= m.target ? '#2fe38c' : '#3b9dff'} label={m.title} /></div><RewardLine r={m.reward} itemName={itemName} /><button className="btn green sm min-w-24" disabled={busy || m.claimed || m.progress < m.target} onClick={() => claim(m)}>{m.claimed ? 'Claimed' : 'Claim'}</button></li>)}</ul></section>)}
      <Heading sub="Rewards arrive automatically when you earn a badge">Badges</Heading>
      <ul className="grid gap-2 sm:grid-cols-2">{d.achievements.map((a) => { const I = BADGE[a.icon]; return <li key={a.id} className={`card flex gap-3 p-3 ${a.earnedAt ? 'border-gold/60' : ''}`}><span className="grid size-12 shrink-0 place-items-center" style={{ clipPath: 'polygon(50% 0, 95% 25%, 95% 75%, 50% 100%, 5% 75%, 5% 25%)', background: a.earnedAt ? 'linear-gradient(160deg,#ffe08a,#d98a12)' : '#26345f' }}><I size={22} color={a.earnedAt ? '#3a2200' : '#7f90bd'} /></span><div className="min-w-0 flex-1"><b className="font-display">{a.name}</b><p className="text-sm leading-snug text-mute">{a.description}</p>{a.earnedAt ? <span className="text-sm text-gold">Earned {new Date(a.earnedAt).toLocaleDateString()}</span> : <><div className="my-1"><Meter value={a.progress} max={a.target} color="#a873ff" label={a.name} h={5} /></div><RewardLine r={a.reward} itemName={itemName} /></>}</div></li>; })}</ul>
    </>
  );
}

type Board = 'overall' | 'captures' | 'attack' | 'defense' | 'campus';
export function LeaderboardPanel() {
  const [board, setBoard] = useState<Board>('overall'), [period, setPeriod] = useState<'week' | 'month' | 'all'>('week'), [division, setDivision] = useState<Division | ''>(''), [d, setD] = useState<{ top: LeaderboardRow[]; me: LeaderboardRow | null; players: number } | null>(null), me = useGame((s) => s.profile?.id);
  useEffect(() => { let live = true; setD(null); void get<NonNullable<typeof d>>(`/leaderboard?board=${board}&period=${period}${division ? `&division=${division}` : ''}`).then((x) => live && setD(x)).catch(fail); return () => { live = false; }; }, [board, period, division]);
  const unit = { overall: 'Points', captures: 'Captures', attack: 'Attack score', defense: 'Defense score', campus: 'Power' }[board];
  const Row = ({ r }: { r: LeaderboardRow }) => <tr className={`border-b border-line/50 ${r.userId === me ? 'bg-electric/15' : ''}`}><td className="num py-2.5 pl-3 text-lg font-bold" style={{ color: ['#ffc94d', '#cfd8ee', '#e0995e'][r.rank - 1] }}>{r.rank}</td><td className="py-2.5"><span className="flex items-center gap-2.5"><span className="text-xl" aria-hidden>{AVATAR[r.avatar]}</span><span className="min-w-0"><b className="block truncate font-display">{r.username}</b><span className="text-xs text-mute">{board === 'campus' ? `${r.detail}, level ${r.captures}` : r.home ?? 'No home campus'}</span></span></span></td>{board !== 'campus' && <><td className="num hidden text-right sm:table-cell">{r.captures}</td><td className="num hidden text-right sm:table-cell">{r.wins}</td></>}<td className="num pr-3 text-right text-lg font-bold">{fmt(r.value)}</td></tr>;
  return (
    <>
      <div className="mb-4 grid gap-2.5">
        <Tabs label="Ranking" value={board} onChange={setBoard} options={[{ id: 'overall', label: 'Overall' }, { id: 'captures', label: 'Most captures' }, { id: 'attack', label: 'Attack score' }, { id: 'defense', label: 'Defense score' }, { id: 'campus', label: 'Strongest campus' }]} />
        <div className="flex flex-wrap items-center gap-2">{board !== 'campus' && <Tabs label="Period" value={period} onChange={setPeriod} options={[{ id: 'week', label: 'This week' }, { id: 'month', label: 'This month' }, { id: 'all', label: 'All time' }]} />}<select className="field !w-auto !min-h-8 text-sm" aria-label="Division" value={division} onChange={(e) => setDivision(e.target.value as Division | '')}><option value="">All of Bangladesh</option>{DIVISIONS.map((x) => <option key={x} value={x}>{x} Division</option>)}</select></div>
      </div>
      {!d ? <p className="text-mute">Loading ranking…</p> : !d.top.length ? <Empty title="This ranking is open">Nobody has scored here yet. Win a battle{division && ` in ${division}`} to take first place.</Empty> :
        <table className="w-full table-fixed"><thead><tr className="border-b border-line text-left text-xs text-mute"><th className="w-12 py-2 pl-3 font-normal">Rank</th><th className="font-normal">Player</th>{board !== 'campus' && <><th className="hidden w-20 text-right font-normal sm:table-cell">Captures</th><th className="hidden w-16 text-right font-normal sm:table-cell">Wins</th></>}<th className="w-28 pr-3 text-right font-normal">{unit}</th></tr></thead><tbody>{d.top.map((r) => <Row key={`${r.userId}${r.detail}`} r={r} />)}{d.me && d.me.rank > 10 && <Row r={d.me} />}</tbody></table>}
      {board === 'overall' && <p className="mt-4 text-sm text-mute">Points are attack score plus defense score, 50 for each capture and 200 for each win.</p>}
    </>
  );
}

export function InventoryPanel() {
  const { profile: p, match: m, selected } = useGame(), [inv, setInv] = useState<Partial<Record<ItemId, number>> | null>(null), [busy, run] = useBusy();
  const load = () => get<NonNullable<typeof inv>>('/inventory').then(setInv).catch(fail);
  useEffect(() => { void load(); }, []);
  if (!p) return null;
  const target = m && selected && m.campuses[selected]?.owner === m.slot ? selected : m ? m.players[m.slot].home : null, mineTarget = m && target && m.campuses[target].owner === m.slot ? target : null, left = m ? m.config.economy.maxItemsPerMatch - m.me.itemsUsed : 0;
  const buy = (item: ItemId) => void run(async () => { const r = await post<{ profile: Profile }>('/shop', { item, qty: 1 }).catch(fail); if (r) { play('upgrade'); useGame.setState({ profile: r.profile }); await load(); } });
  const use = (item: ItemId) => void run(async () => { await send({ kind: 'item', item, ...(ITEMS[item].needsTarget && mineTarget && { target: mineTarget }) }); await load(); });
  return (
    <>
      <div className="card mb-5 flex flex-wrap items-center justify-between gap-3 p-4"><div><b className="font-display">Your vault</b><p className="text-sm text-mute">Earned from matches, missions and daily rewards. It pays for items, not for moves inside a match.</p></div><RewardLine r={{ coins: p.coins, energy: p.energy, research: p.research, reputation: p.reputation }} /></div>
      {m && <p className="mb-3 text-sm text-mute">{left > 0 ? `You can use ${left} more ${left === 1 ? 'item' : 'items'} in this match.` : 'You have used every item allowed in this match.'}{mineTarget && ` Campus items apply to ${uniOf(mineTarget).short}.`}</p>}
      <ul className="grid gap-2 sm:grid-cols-2">{ITEM_IDS.map((id) => { const it = ITEMS[id], qty = inv?.[id] ?? 0; return (
        <li key={id} className="card grid gap-2 p-3.5"><div className="flex items-start justify-between gap-3"><div><b className="font-display">{it.name}</b><p className="text-sm text-mute">{it.summary}</p></div><span className="num rounded-md bg-white/10 px-2 text-lg font-bold" aria-label={`${qty} owned`}>{qty}</span></div>
          <div className="mt-auto flex items-center justify-between gap-2"><CostLine cost={it.price} have={p} /><span className="flex gap-2"><button className="btn ghost sm" disabled={busy || !canAfford(p, it.price)} onClick={() => buy(id)}>Buy</button><button className="btn sm" disabled={busy || !m || m.status !== 'active' || !qty || left <= 0 || (it.needsTarget && !mineTarget)} title={m ? undefined : 'Items are used during a match'} onClick={() => use(id)}>Use</button></span></div></li>); })}</ul>
    </>
  );
}
