import { useEffect, useState } from 'react';
import { BarChart3, Crosshair, History, House, Lock, MapPin, ShieldCheck, Wrench, X, Zap } from 'lucide-react';
import {
  attackCost, attackOrder, campusLevel, campusStats, canAfford, defenseOrder, defenseSlots, estimate, isImmune, isMaxUpgrade, MAX_UPGRADE, maxHpOf, neighborsOf, upgradeCost, upgradeOrder,
  type AttackId, type BattleReport, type DefenseId, type MatchView, type UpgradeId,
} from '@campus/shared';
import { api, get } from '../lib/api';
import { fail, openPanel, select, send, toast, uniOf, useGame } from '../lib/store';
import { ATTACK_UI, DEFENSE_UI, fmt, ownerColor, TYPE_UI, UPGRADE_UI } from '../lib/theme';
import { CostLine, Meter, ownedList, Tabs, useBusy, useClock } from './ui';

/** Odds for one attack, from the strongest campus in range: the same choice the server makes. */
export function oddsFor(m: MatchView, attack: AttackId, target: string, clock: number) {
  const linked = neighborsOf(target, m.edges).filter((id) => m.campuses[id].owner === m.slot), pool = m.config.attacks[attack].range === 'any' ? ownedList(m) : linked;
  const from = pool.map((id) => ({ id, a: campusStats(m.campuses[id], uniOf(id), m.config).attack })).sort((a, b) => b.a - a.a)[0]?.id;
  const cost = attackCost(attack, ownedList(m).length, m.config), wait = Math.max(0, (m.me.cd[attack] ?? 0) - clock);
  const e = from ? estimate({ attack, from: m.campuses[from], fromUni: uniOf(from), to: m.campuses[target], toUni: uniOf(target), clock, support: linked.length, aiStacks: m.me.aiFocus?.uid === target ? m.me.aiFocus.stacks : 0, cfg: m.config }) : null;
  const block = !m.config.attacks[attack].enabled ? 'Unavailable' : !from ? 'Out of reach' : isImmune(m.campuses[target], clock, m.config) ? 'Protected' : wait > 0 ? `${Math.ceil(wait)}s` : !canAfford(m.me, cost) ? 'Too expensive' : m.status !== 'active' ? 'Match over' : null;
  return { from, e, cost, wait, block };
}

export function AttackButton({ m, attack, target, clock }: { m: MatchView; attack: AttackId; target: string; clock: number }) {
  const a = m.config.attacks[attack], ui = ATTACK_UI[attack], o = oddsFor(m, attack, target, clock), hp = m.campuses[target].hp;
  const finish = o.e && a.canCapture && o.e.min >= hp + m.campuses[target].def.reduce((x, d) => x + d.absorb, 0);
  return (
    <button disabled={!!o.block} title={a.summary} onClick={() => void send({ kind: 'attack', attack, target })}
      className="group relative overflow-hidden rounded-[10px] border p-2.5 text-left transition enabled:hover:-translate-y-0.5 enabled:hover:brightness-125 disabled:opacity-55" style={{ borderColor: `${ui.color}${finish ? '' : '55'}`, background: `linear-gradient(150deg, ${ui.color}2b, rgb(9 16 40 / .6))`, boxShadow: finish && !o.block ? `0 0 14px ${ui.color}88` : undefined }}>
      {o.wait > 0 && <span className="absolute inset-y-0 left-0 bg-black/45" style={{ width: `${(o.wait / a.cooldown) * 100}%` }} />}
      <span className="relative flex items-center gap-2"><ui.icon size={17} color={ui.color} className="shrink-0" /><b className="min-w-0 flex-1 font-display text-[13.5px] leading-tight">{a.name}</b></span>
      <span className="num relative mt-1 flex items-baseline justify-between"><span className="text-lg font-bold" style={{ color: ui.color }}>{attack === 'mission' ? 'Quiz' : o.e ? `${Math.round(o.e.chance * 100)}%` : '–'}</span><span className="text-sm text-[#dbe6ff]">{o.e ? `${o.e.min}–${o.e.max}` : ''}</span></span>
      <span className="relative mt-1 flex items-center justify-between gap-1"><CostLine cost={o.cost} have={m.me} />{o.block && <span className="num text-xs font-semibold text-white">{o.block}</span>}</span>
      <span className="relative mt-1 block text-xs" style={{ color: finish ? '#2fe38c' : '#9aabd6' }}>{finish ? 'Will capture if it lands' : a.canCapture ? 'Can capture' : 'Weakens only'}</span>
    </button>
  );
}

function DefendTab({ m, uid, clock }: { m: MatchView; uid: string; clock: number }) {
  const c = m.campuses[uid], live = c.def.filter((d) => d.until > clock), slots = defenseSlots(c);
  return (
    <div className="grid gap-2">
      <div className="text-sm text-mute">{live.length} of {slots} defense slots in use{slots < 3 && '. Cybersecurity Center level 3 opens a third.'}</div>
      {defenseOrder.map((id: DefenseId) => {
        const d = m.config.defenses[id], ui = DEFENSE_UI[id], on = live.find((x) => x.id === id), wait = Math.max(0, (m.me.defCd[id] ?? 0) - clock), lv = m.me.defLv[id];
        const block = !d.enabled ? 'Unavailable' : wait > 0 ? `${Math.ceil(wait)}s` : !on && live.length >= slots ? 'Slots full' : !canAfford(m.me, d.cost) ? 'Too expensive' : null;
        return (
          <div key={id} className="card flex items-center gap-3 p-2.5" style={on ? { borderColor: ui.color } : undefined}>
            <ui.icon size={20} color={ui.color} className="shrink-0" />
            <div className="min-w-0 flex-1"><div className="font-display font-semibold leading-tight">{d.name} <span className="num text-sm text-mute">Lv {lv}</span></div><div className="text-xs leading-snug text-mute">{d.summary}</div>{on ? <div className="num mt-0.5 text-sm" style={{ color: ui.color }}>Active {Math.ceil(on.until - clock)}s{on.absorb > 0 && `, absorbs ${Math.round(on.absorb)}`}</div> : <CostLine cost={d.cost} have={m.me} />}</div>
            <button className="btn sm" disabled={!!block} onClick={() => void send({ kind: 'defend', defense: id, target: uid })}>{block ?? (on ? 'Renew' : 'Deploy')}</button>
          </div>);
      })}
      <button className="text-left text-sm text-sky-300 hover:text-white" onClick={() => openPanel('defense')}>Raise defense levels in the Defense Center</button>
    </div>
  );
}

export function UpgradeList({ m, uid }: { m: MatchView; uid: string }) {
  const c = m.campuses[uid];
  const names: Record<string, string> = { attack: 'attack', defense: 'defense', coins: 'coins/min', energy: 'energy/min', research: 'research/min', reputation: 'reputation/min', xp: 'XP/min' };
  return (
    <div className="grid gap-2">{upgradeOrder.map((id: UpgradeId) => {
      const u = m.config.upgrades[id], Icon = UPGRADE_UI[id], lv = c.up[id], max = isMaxUpgrade(lv), cost = upgradeCost(id, lv, m.config);
      return (
        <div key={id} className="card flex items-center gap-3 p-2.5">
          <Icon size={19} className="shrink-0 text-electric" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2"><b className="font-display font-semibold leading-tight">{u.name}</b><span className="flex gap-0.5" role="img" aria-label={`Level ${lv} of ${MAX_UPGRADE}`}>{Array.from({ length: MAX_UPGRADE }, (_, i) => <i key={i} className="h-2.5 w-1.5 rounded-[1px]" style={{ background: i < lv ? '#2fe38c' : '#ffffff22' }} />)}</span></div>
            <div className="text-xs text-mute">{Object.entries(u.perLevel).map(([k, v]) => `+${v} ${names[k]}`).join(', ')}</div>
            {!max && <CostLine cost={cost} have={m.me} />}
          </div>
          <button className="btn green sm" disabled={max || m.status !== 'active' || !canAfford(m.me, cost)} onClick={() => void send({ kind: 'upgrade', upgrade: id, target: uid })}>{max ? 'Max' : 'Build'}</button>
        </div>);
    })}</div>
  );
}

function HistoryTab({ m, uid }: { m: MatchView; uid: string }) {
  const [rows, setRows] = useState<{ report: BattleReport; attacker: string; defender: string | null }[] | null>(null), latest = useGame((s) => s.battles.find((b) => b.to === uid || b.from === uid)?.id);
  useEffect(() => { const t = setTimeout(() => void get<NonNullable<typeof rows>>(`/matches/${m.id}/battles?campus=${uid}`).then(setRows).catch(() => setRows([])), latest ? 400 : 0); return () => clearTimeout(t); }, [m.id, uid, latest]);
  if (!rows) return <p className="text-mute">Loading history…</p>;
  if (!rows.length) return <p className="text-mute">No battles at this campus yet.</p>;
  return <ul className="grid gap-1.5">{rows.map(({ report: b, attacker, defender }) => { const ui = ATTACK_UI[b.type]; return <li key={b.id} className="card flex gap-2.5 p-2.5 text-sm"><ui.icon size={16} color={ui.color} className="mt-0.5 shrink-0" /><div><b className="font-semibold">{attacker}</b> {b.captured ? 'captured' : b.success ? 'hit' : 'failed against'} {uniOf(b.to).short}{defender && ` (${defender})`}<div className="num text-mute">{m.config.attacks[b.type].name}, {b.damage} damage, {Math.max(0, Math.round((m.clock - b.clock) / 60))} min ago</div></div></li>; })}</ul>;
}

interface Stats { attacks: number; captures: number; held: number; damage: number; launched: number; homePlayers: number; types: { type: AttackId; n: number }[]; best: { username: string; power: number; level: number } | null }
function StatsTab({ uid }: { uid: string }) {
  const [s, set] = useState<Stats | null>(null), cfg = useGame((x) => x.config)!;
  useEffect(() => { set(null); void get<Stats>(`/universities/${uid}/stats`).then(set).catch(fail); }, [uid]);
  if (!s) return <p className="text-mute">Loading statistics…</p>;
  const max = Math.max(1, ...s.types.map((t) => t.n));
  return (
    <div className="grid gap-3">
      <p className="text-sm text-mute">Across every match played on this server</p>
      <dl className="num grid grid-cols-2 gap-2">{([['Times attacked', s.attacks], ['Times captured', s.captures], ['Attacks held off', s.held], ['Attacks launched', s.launched], ['Damage taken', s.damage], ['Players based here', s.homePlayers]] as const).map(([l, v]) => <div key={l} className="card p-2.5"><dd className="text-lg font-bold">{fmt(v)}</dd><dt className="font-body text-xs text-mute">{l}</dt></div>)}</dl>
      {s.best && <p className="text-sm">Strongest ever: <b>{s.best.username}</b> with {s.best.power} power at level {s.best.level}</p>}
      {s.types.length > 0 && <div className="grid gap-1.5"><b className="font-display">Attacks used here</b>{s.types.map((t) => <div key={t.type} className="grid grid-cols-[110px_1fr_34px] items-center gap-2 text-sm"><span className="truncate">{cfg.attacks[t.type].name}</span><Meter value={t.n} max={max} color={ATTACK_UI[t.type].color} label={cfg.attacks[t.type].name} /><span className="num text-right">{t.n}</span></div>)}</div>}
    </div>
  );
}

type Tab = 'attack' | 'defend' | 'upgrade' | 'history' | 'stats';
export function CampusPanel({ uid }: { uid: string }) {
  const u = useGame((s) => s.byId.get(uid)), m = useGame((s) => s.match), profile = useGame((s) => s.profile)!, clock = useClock(!!m), c = m?.campuses[uid], [busy, run] = useBusy();
  const mine = !!c && c.owner === m!.slot, [tab, setTab] = useState<Tab>('stats');
  useEffect(() => { setTab(!c ? 'stats' : mine ? 'defend' : 'attack'); }, [uid, mine, !c]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!u) return null;
  const T = TYPE_UI[u.type], stats = c ? campusStats(c, u, m!.config) : null, max = c ? maxHpOf(c, u, m!.config) : 0, color = ownerColor(c?.owner), owner = c?.owner != null ? m!.players[c.owner] : null;
  const setHome = () => void run(async () => { const p = await api<typeof profile>('PATCH', '/me', { homeUniversityId: uid }).catch(fail); if (p) { useGame.setState({ profile: p }); toast({ kind: 'info', title: `${u.short} is now your home campus` }); } });
  return (
    <div className="grid gap-3.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1"><h2 className="text-xl font-bold leading-tight">{u.name}</h2><div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-mute"><b className="num rounded bg-white/10 px-1.5 text-white">{u.short}</b><span className="inline-flex items-center gap-1"><T.icon size={14} />{T.label}</span><span className="inline-flex items-center gap-1"><MapPin size={14} />{u.district}, {u.division} Division</span></div>{u.aka && <p className="mt-1 text-xs text-mute">Also known as {u.aka}</p>}</div>
        <button className="grid size-9 shrink-0 place-items-center rounded-lg text-mute hover:bg-white/10 hover:text-white" aria-label="Close campus details" onClick={() => select(null)}><X size={18} /></button>
      </div>

      {c && stats && m ? <>
        <div className="card p-3" style={{ borderColor: `${color}88` }}>
          <div className="flex items-center justify-between gap-2"><span className="inline-flex min-w-0 items-center gap-2"><span className="size-3 shrink-0 rounded-full" style={{ background: color, boxShadow: `0 0 9px ${color}` }} /><b className="truncate font-display">{owner ? owner.name : 'Neutral'}</b></span><span className="text-sm text-mute">{owner ? (c.homeOf === c.owner ? 'Home campus' : 'Captured') : 'Uncaptured'}</span></div>
          <div className="mt-3 flex items-baseline justify-between text-sm"><span className="text-mute">Defense power</span><span className="num text-base font-bold">{Math.round(c.hp)} / {max}</span></div>
          <Meter value={c.hp} max={max} color={c.hp / max < 0.3 ? '#ff4d6a' : color} label="Defense power" h={9} />
          <dl className="campus-stats num mt-3 grid grid-cols-3 gap-2 text-center">{([['Level', campusLevel(c)], ['Attack', Math.round(stats.attack)], ['Research/min', Math.round(stats.research)], ['Coins/min', Math.round(stats.coins)], ['Energy/min', Math.round(stats.energy)], ['Reputation', `+${stats.reputation}`]] as const).map(([l, v]) => <div key={l}><dd className="text-base font-bold">{v}</dd><dt className="font-body text-xs text-mute">{l}</dt></div>)}</dl>
          {(c.def.some((d) => d.until > clock) || c.graceUntil > clock || c.disruptedUntil > clock) && <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
            {c.graceUntil > clock && <span className="rounded bg-white/15 px-2 py-0.5"><Lock size={11} className="mr-1 inline" />Protected {Math.ceil(c.graceUntil - clock)}s</span>}
            {c.disruptedUntil > clock && <span className="rounded bg-danger/25 px-2 py-0.5">Income halted {Math.ceil(c.disruptedUntil - clock)}s</span>}
            {c.def.filter((d) => d.until > clock).map((d) => <span key={d.id} className="rounded px-2 py-0.5" style={{ background: `${DEFENSE_UI[d.id].color}33` }}>{m.config.defenses[d.id].name} {Math.ceil(d.until - clock)}s</span>)}</div>}
        </div>
        <Tabs label="Campus actions" value={tab} onChange={setTab} options={[...(mine ? [{ id: 'defend' as const, label: <><ShieldCheck size={14} />Defend</> }, { id: 'upgrade' as const, label: <><Wrench size={14} />Upgrade</> }] : [{ id: 'attack' as const, label: <><Crosshair size={14} />Attack</> }]), { id: 'history', label: <><History size={14} />History</> }, { id: 'stats', label: <><BarChart3 size={14} />Statistics</> }]} />
        {tab === 'attack' && !mine && <><AttackHint m={m} uid={uid} /><div className="grid grid-cols-2 gap-2">{attackOrder.map((a) => <AttackButton key={a} m={m} attack={a} target={uid} clock={clock} />)}</div></>}
        {tab === 'defend' && mine && <DefendTab m={m} uid={uid} clock={clock} />}
        {tab === 'upgrade' && mine && <UpgradeList m={m} uid={uid} />}
        {tab === 'history' && <HistoryTab m={m} uid={uid} />}
      </> : <>
        {m && <p className="card p-3 text-sm text-mute">This campus is outside the current battlefield.</p>}
        {!m && <div className="grid gap-2"><button className="btn green" disabled={busy || profile.homeUniversityId === uid} onClick={setHome}><House size={16} />{profile.homeUniversityId === uid ? 'This is your home campus' : 'Make this my home campus'}</button>{profile.homeUniversityId === uid && <button className="btn" onClick={() => openPanel('home')}><Zap size={16} />Start a match from here</button>}</div>}
      </>}
      {tab === 'stats' && <StatsTab uid={uid} />}
    </div>
  );
}

function AttackHint({ m, uid }: { m: MatchView; uid: string }) {
  const linked = neighborsOf(uid, m.edges).filter((id) => m.campuses[id].owner === m.slot);
  return <p className="text-sm text-mute">{linked.length ? `Linked to ${linked.map((id) => uniOf(id).short).join(', ')}` : 'Not linked to your territory. Only a Surprise Mission can reach it.'}</p>;
}
