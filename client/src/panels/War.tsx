import { useMemo, useState } from 'react';
import { ArrowRight, TriangleAlert } from 'lucide-react';
import { attackCost, attackOrder, campusLevel, canAfford, defenseLevelCost, defenseOrder, defenseSlots, isMaxDefense, MAX_DEFENSE_LEVEL, neighborsOf, type AttackId, type DefenseId } from '@campus/shared';
import { oddsFor, UpgradeList } from '../components/CampusPanel';
import { CostLine, Empty, Heading, Meter, ownedList, useClock } from '../components/ui';
import { hpOf, openPanel, select, send, uniOf, useGame } from '../lib/store';
import { ATTACK_UI, DEFENSE_UI, ownerColor } from '../lib/theme';

const NoMatch = ({ what }: { what: string }) => <Empty title="No match running"><p className="mb-4">{what}</p><button className="btn" onClick={() => openPanel('home')}>Choose a game mode</button></Empty>;

export function AttackCenter() {
  const m = useGame((s) => s.match), base = useGame((s) => s.config)!, [pick, setPick] = useState<AttackId>('student'), clock = useClock(!!m), cfg = (m?.config ?? base).attacks[pick], ui = ATTACK_UI[pick];
  const counters = Object.values((m?.config ?? base).defenses).filter((d) => d.resist[pick]).sort((a, b) => b.resist[pick]! - a.resist[pick]!);
  const owned = m ? ownedList(m) : [];
  const targets = !m ? [] : (cfg.range === 'any' ? m.uids.filter((id) => m.campuses[id].owner !== m.slot) : [...new Set(owned.flatMap((id) => neighborsOf(id, m.edges)))].filter((id) => m.campuses[id].owner !== m.slot))
    .map((id) => { const o = oddsFor(m, pick, id, clock), hp = m.campuses[id].hp; return { id, o, hp, v: o.e ? o.e.chance * Math.min(1, o.e.avg / hp) : 0 }; }).sort((a, b) => b.v - a.v).slice(0, 14);
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{attackOrder.map((id) => { const U = ATTACK_UI[id], a = (m?.config ?? base).attacks[id], wait = m ? Math.max(0, (m.me.cd[id] ?? 0) - clock) : 0; return <button key={id} aria-pressed={pick === id} onClick={() => setPick(id)} className="card relative overflow-hidden p-3 text-left hover:brightness-125" style={{ borderColor: pick === id ? U.color : undefined, background: pick === id ? `${U.color}26` : undefined }}>{wait > 0 && <span className="absolute inset-y-0 left-0 bg-black/40" style={{ width: `${(wait / a.cooldown) * 100}%` }} />}<span className="relative flex items-center gap-2"><U.icon size={18} color={U.color} /><b className="font-display text-sm">{a.name}</b></span><span className="num relative mt-1 block text-sm text-mute">{!a.enabled ? 'Disabled' : wait > 0 ? `Ready in ${Math.ceil(wait)}s` : m ? 'Ready' : `${a.cooldown}s cooldown`}</span></button>; })}</div>
      <section className="card mt-4 p-4" style={{ borderColor: `${ui.color}66` }}>
        <h3 className="flex items-center gap-2 text-xl font-bold" style={{ color: ui.color }}><ui.icon size={22} />{cfg.name}</h3><p className="mt-1">{cfg.summary}</p>
        <dl className="num mt-3 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">{([['Base power', cfg.power], ['Base success', pick === 'mission' ? 'Your answer' : `${Math.round(cfg.success * 100)}%`], ['Armor ignored', `${Math.round(cfg.pierce * 100)}%`], ['Cooldown', `${cfg.cooldown}s`], ['Range', cfg.range === 'any' ? 'Whole map' : 'Linked campuses'], ['Captures', cfg.canCapture ? 'Yes' : 'No']] as const).map(([l, v]) => <div key={l}><dt className="font-body text-xs text-mute">{l}</dt><dd className="font-semibold">{v}</dd></div>)}<div className="col-span-2"><dt className="font-body text-xs text-mute">Cost now</dt><dd><CostLine cost={attackCost(pick, Math.max(1, owned.length), m?.config ?? base)} have={m?.me} /></dd></div></dl>
        <p className="mt-3 text-sm text-mute">Countered by {counters.map((d) => `${d.name} (${Math.round(d.resist[pick]! * 100)}%)`).join(', ') || 'no specific defense'}</p>
      </section>
      <Heading sub={m ? 'Best odds first. Damage is compared with the defense that remains.' : undefined}>Targets in reach</Heading>
      {!m ? <NoMatch what="Start a match to see which campuses you can attack, with live odds for each." /> : !targets.length ? <Empty title="Nothing in reach">You hold every linked campus.</Empty> :
        <ul className="grid gap-1.5">{targets.map(({ id, o, hp }) => { const u = uniOf(id), c = m.campuses[id]; return (
          <li key={id} className="card flex items-center gap-3 p-2.5"><span className="size-3 shrink-0 rounded-full" style={{ background: ownerColor(c.owner) }} />
            <button className="min-w-0 flex-1 text-left hover:text-white" onClick={() => select(id, true)}><b className="font-display">{u.short}</b><span className="ml-2 hidden text-sm text-mute sm:inline">{u.name}</span><span className="num block text-sm text-mute">{o.e ? `${o.e.min}–${o.e.max} damage vs ${Math.round(hp)} defense` : 'Out of reach'}</span></button>
            <span className="num w-14 text-right text-lg font-bold" style={{ color: ui.color }}>{pick === 'mission' ? 'Quiz' : o.e ? `${Math.round(o.e.chance * 100)}%` : ''}</span>
            <button className="btn sm min-w-24" disabled={!!o.block} onClick={() => void send({ kind: 'attack', attack: pick, target: id })}>{o.block ?? 'Launch'}</button></li>); })}</ul>}
    </>
  );
}

export function DefenseCenter() {
  const m = useGame((s) => s.match), base = useGame((s) => s.config)!, [pick, setPick] = useState<DefenseId>('shield'), clock = useClock(!!m), all = (m?.config ?? base).defenses, cfg = all[pick], ui = DEFENSE_UI[pick], lv = m?.me.defLv[pick] ?? 1;
  const list = useMemo(() => !m ? [] : ownedList(m).map((id) => { const { hp, max } = hpOf(m, id); const front = neighborsOf(id, m.edges).some((n) => { const o = m.campuses[n].owner; return o !== null && o !== m.slot; }); return { id, hp, max, front, hit: m.clock - m.campuses[id].lastHit < 20 && m.campuses[id].lastHit > 0 }; }).sort((a, b) => +b.hit - +a.hit || +b.front - +a.front || a.hp / a.max - b.hp / b.max), [m]);
  const wait = m ? Math.max(0, (m.me.defCd[pick] ?? 0) - clock) : 0;
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{defenseOrder.map((id) => { const U = DEFENSE_UI[id], w = m ? Math.max(0, (m.me.defCd[id] ?? 0) - clock) : 0; return <button key={id} aria-pressed={pick === id} onClick={() => setPick(id)} className="card p-3 text-left hover:brightness-125" style={{ borderColor: pick === id ? U.color : undefined, background: pick === id ? `${U.color}26` : undefined }}><span className="flex items-center gap-2"><U.icon size={18} color={U.color} /><b className="font-display text-sm">{all[id].name}</b></span><span className="num mt-1 block text-sm text-mute">{m ? `Level ${m.me.defLv[id]}${w > 0 ? `, ${Math.ceil(w)}s` : ''}` : `${all[id].duration}s`}</span></button>; })}</div>
      <section className="card mt-4 p-4" style={{ borderColor: `${ui.color}66` }}>
        <h3 className="flex items-center gap-2 text-xl font-bold" style={{ color: ui.color }}><ui.icon size={22} />{cfg.name}</h3><p className="mt-1">{cfg.summary}</p>
        <dl className="num mt-3 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">{([['Level', `${lv} of ${MAX_DEFENSE_LEVEL}`], ['Duration', `${Math.round(cfg.duration * (1 + 0.1 * (lv - 1)))}s`], ['Absorbs', Math.round(cfg.absorb * (1 + 0.2 * (lv - 1)))], ['Cooldown', `${cfg.cooldown}s`]] as const).map(([l, v]) => <div key={l}><dt className="font-body text-xs text-mute">{l}</dt><dd className="font-semibold">{v}</dd></div>)}</dl>
        <p className="mt-3 text-sm text-mute">{cfg.immune ? 'Blocks every attack while active.' : `Resists ${Object.entries(cfg.resist).map(([a, r]) => `${(m?.config ?? base).attacks[a as AttackId].name} ${Math.round(Math.min(0.8, r! * (1 + 0.2 * (lv - 1))) * 100)}%`).join(', ')}`}</p>
        {m && <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3"><button className="btn purple" disabled={isMaxDefense(lv) || !canAfford(m.me, defenseLevelCost(lv))} onClick={() => void send({ kind: 'upgradeDefense', defense: pick })}>{isMaxDefense(lv) ? 'Highest level' : `Raise to level ${lv + 1}`}</button>{!isMaxDefense(lv) && <CostLine cost={defenseLevelCost(lv)} have={m.me} />}<span className="text-sm text-mute">Applies to all your campuses for this match</span></div>}
      </section>
      <Heading sub={m ? 'Campuses under attack or beside a rival come first' : undefined}>Your campuses</Heading>
      {!m ? <NoMatch what="Start a match to defend your campuses." /> :
        <ul className="grid gap-1.5">{list.map(({ id, hp, max, front, hit }) => { const c = m.campuses[id], u = uniOf(id), live = c.def.filter((d) => d.until > clock), on = live.some((d) => d.id === pick); const block = wait > 0 ? `${Math.ceil(wait)}s` : !on && live.length >= defenseSlots(c) ? 'Slots full' : !canAfford(m.me, cfg.cost) ? 'Too expensive' : !cfg.enabled ? 'Unavailable' : null; return (
          <li key={id} className="card flex flex-wrap items-center gap-x-4 gap-y-2 p-2.5" style={hit ? { borderColor: '#ff4d6a' } : undefined}>
            <button className="min-w-0 flex-1 basis-40 text-left" onClick={() => select(id, true)}><span className="flex items-center gap-2"><b className="font-display">{u.short}</b>{hit ? <span className="inline-flex items-center gap-1 text-xs text-[#ff8095]"><TriangleAlert size={12} />Under attack</span> : front && <span className="text-xs text-gold">Borders a rival</span>}</span><Meter value={hp} max={max} color={hp / max < 0.35 ? '#ff4d6a' : '#3b9dff'} label={`${u.short} defense`} /><span className="num text-xs text-mute">{Math.round(hp)} / {max}</span></button>
            <span className="flex min-w-16 gap-1.5">{live.map((d) => { const U = DEFENSE_UI[d.id]; return <span key={d.id} title={`${all[d.id].name}, ${Math.ceil(d.until - clock)}s left`}><U.icon size={18} color={U.color} aria-label={all[d.id].name} /></span>; })}</span>
            <CostLine cost={cfg.cost} have={m.me} /><button className="btn sm min-w-24" disabled={!!block} onClick={() => void send({ kind: 'defend', defense: pick, target: id })}>{block ?? (on ? 'Renew' : 'Deploy')}</button></li>); })}</ul>}
    </>
  );
}

export function UpgradesPanel() {
  const m = useGame((s) => s.match), selected = useGame((s) => s.selected), owned = m ? ownedList(m) : [], [pick, setPick] = useState<string | null>(null), uid = [pick, selected, m?.players[m.slot].home, owned[0]].find((x) => x && owned.includes(x));
  if (!m || !uid) return <NoMatch what="Start a match to develop your campuses. Each has eight buildings with five levels." />;
  const u = uniOf(uid);
  return (
    <div className="grid gap-5 md:grid-cols-[190px_1fr]">
      <ul className="flex gap-1.5 overflow-x-auto md:grid md:content-start md:overflow-visible" aria-label="Your campuses">{owned.map((id) => <li key={id}><button aria-pressed={id === uid} className="card flex w-full min-w-28 items-center justify-between gap-2 px-3 py-2 aria-pressed:border-electric aria-pressed:bg-electric/20" onClick={() => setPick(id)}><b className="font-display">{uniOf(id).short}</b><span className="num text-sm text-mute">Lv {campusLevel(m.campuses[id])}</span></button></li>)}</ul>
      <div><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-lg font-semibold">{u.name}</h3><p className="text-sm text-mute">Buildings stay when a campus changes hands, so whoever captures it keeps them.</p></div><button className="btn ghost sm" onClick={() => select(uid, true)}>On the map<ArrowRight size={14} /></button></div><UpgradeList m={m} uid={uid} /></div>
    </div>
  );
}
