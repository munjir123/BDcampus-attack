import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Flag, ShieldCheck, Star, Swords } from 'lucide-react';
import { ITEMS, QUIZ_MS, type BattleReport, type ItemId, type MatchPlayer } from '@campus/shared';
import { closeBattle, leaveMatch, saveSettings, send, startSolo, uniOf, useGame, fail } from '../lib/store';
import { play, playAttack } from '../lib/audio';
import { ATTACK_UI, ownerColor } from '../lib/theme';
import { CostLine, RewardLine, useBusy } from './ui';

function Side({ uid, player, color, label, value, unit, hit }: { uid: string; player: MatchPlayer | null; color: string; label: string; value: number; unit: string; hit: boolean }) {
  const u = uniOf(uid);
  return (
    <motion.div className="min-w-0 flex-1 text-center" animate={hit ? { x: [0, -9, 8, -5, 0] } : {}} transition={{ duration: 0.35 }}>
      <div className="mx-auto grid size-20 place-items-center rounded-full border-[3px] font-display text-lg font-bold sm:size-28 sm:text-2xl" style={{ borderColor: color, background: `radial-gradient(circle, ${color}44, transparent 72%)`, boxShadow: `0 0 28px ${color}77` }}>{u.short}</div>
      <div className="mt-2 truncate font-display font-semibold">{player?.name ?? 'Neutral campus'}</div>
      <div className="line-clamp-2 min-h-[2.5em] text-sm leading-tight text-mute">{u.name}</div>
      <div className="num mt-1 text-2xl font-bold" style={{ color }}>{value}</div><div className="text-xs text-mute">{label}{unit}</div>
    </motion.div>
  );
}

/** Replays a result the server has already decided. Nothing here can influence the outcome. */
export function BattleScreen() {
  const b = useGame((s) => s.battle);
  return <AnimatePresence>{b && <Battle key={b.id} b={b} />}</AnimatePresence>;
}
function Battle({ b }: { b: BattleReport }) {
  const m = useGame((s) => s.match)!, [phase, setPhase] = useState(0), ui = ATTACK_UI[b.type], cfg = m.config.attacks[b.type], done = useRef<HTMLButtonElement>(null);
  const A = m.players[b.attacker], D = b.defender === null ? null : m.players[b.defender], cA = ownerColor(b.attacker), cD = ownerColor(b.defender);
  useEffect(() => {
    playAttack(b.type);
    const t = [setTimeout(() => { setPhase(1); play(b.success ? 'hit' : 'shield'); }, 650), setTimeout(() => { setPhase(2); if (b.captured) play('capture'); done.current?.focus(); }, 1350)];
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') closeBattle(); };
    addEventListener('keydown', key);
    return () => { t.forEach(clearTimeout); removeEventListener('keydown', key); };
  }, [b]);
  const title = b.captured ? 'Campus captured' : b.breached ? 'Defenses broken' : b.success ? 'Direct hit' : 'Attack blocked';
  const note = b.captured ? `${uniOf(b.to).short} now flies your color` : b.breached ? 'Send a capturing attack now to take it' : b.success ? (b.stripped ? `Stripped ${m.config.defenses[b.stripped].name}` : `${b.hpAfter} defense left`) : 'The target took only light damage';
  return (
    <motion.div role="dialog" aria-modal="true" aria-label="Battle" className="fixed inset-0 z-[1000] grid place-items-center bg-[#040817d9] p-3 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} onClick={() => phase === 2 && closeBattle()}>
      <motion.div className="glass w-full max-w-2xl !bg-[#0b1535] overflow-hidden" initial={{ scale: 0.93 }} animate={{ scale: 1 }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-center gap-2.5 border-b border-line py-3" style={{ background: `linear-gradient(90deg, ${cA}33, transparent 35%, transparent 65%, ${cD}33)` }}><ui.icon size={22} color={ui.color} /><h2 className="text-xl font-bold" style={{ color: ui.color }}>{cfg.name}</h2></div>
        <div className="relative flex items-start gap-2 px-3 pt-5 sm:px-6">
          <Side uid={b.from} player={A} color={cA} label="Attack power" value={b.attackPower} unit="" hit={false} />
          <div className="relative mt-5 h-14 w-20 shrink-0 sm:w-36">
            <motion.div className="absolute inset-0 grid place-items-center" animate={{ opacity: phase ? 0.25 : 1, scale: phase ? 0.85 : 1 }}><Swords size={34} className="text-white/70" /></motion.div>
            {[0, 1, 2, 3].map((i) => <motion.div key={i} className="absolute top-1/2" initial={{ left: '-10%', opacity: 0 }} animate={{ left: '104%', opacity: [0, 1, 1, 0] }} transition={{ delay: 0.12 + i * 0.1, duration: 0.5, ease: 'easeIn' }}><ui.icon size={b.type === 'mega' ? 34 : 20} color={ui.color} style={{ filter: `drop-shadow(0 0 8px ${ui.color})`, translate: `0 ${-50 + (i - 1.5) * 26}%` }} /></motion.div>)}
          </div>
          <Side uid={b.to} player={D} color={phase === 2 && b.captured ? cA : cD} label="Defense power" value={b.defensePower} unit="" hit={phase === 1 && b.success} />
        </div>
        <div className="px-4 pt-4 sm:px-6">
          <div className="mb-1 flex justify-between text-sm"><span className="text-mute">Target defense</span><span className="num font-semibold">{phase ? b.hpAfter : b.hpBefore} / {b.maxHp}</span></div>
          <div className="relative h-4 overflow-hidden rounded bg-white/10"><motion.div className="absolute inset-y-0 left-0 bg-white/50" initial={{ width: `${(b.hpBefore / b.maxHp) * 100}%` }} animate={{ width: `${((phase ? b.hpAfter : b.hpBefore) / b.maxHp) * 100}%` }} transition={{ duration: 0.8, delay: 0.15 }} /><motion.div className="absolute inset-y-0 left-0" style={{ background: cD }} initial={{ width: `${(b.hpBefore / b.maxHp) * 100}%` }} animate={{ width: `${((phase ? b.hpAfter : b.hpBefore) / b.maxHp) * 100}%` }} transition={{ duration: 0.3 }} /></div>
        </div>
        <div className="min-h-[204px] px-4 pb-4 pt-4 sm:px-6">
          {phase === 2 ? <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <div className="text-center"><div className="font-display text-3xl font-bold" style={{ color: b.captured ? cA : b.success ? '#fff' : '#ff8095' }}>{title}</div><p className="text-mute">{b.critical && <b className="text-gold">Critical hit. </b>}{note}</p></div>
            <dl className="num my-3 grid grid-cols-3 gap-2 text-center sm:grid-cols-6">{([['Damage', b.damage], ['Chance', `${Math.round(b.chance * 100)}%`], ['Resisted', `${Math.round(b.resist * 100)}%`], ['Absorbed', b.absorbed], ['Score', `+${b.score}`], ['XP', `+${b.xp}`]] as const).map(([l, v]) => <div key={l} className="card py-1.5"><dd className="font-bold">{v}</dd><dt className="font-body text-xs text-mute">{l}</dt></div>)}</dl>
            <div className="flex flex-wrap items-center justify-between gap-3"><span className="inline-flex flex-wrap items-center gap-2 text-sm text-mute">Spent <CostLine cost={b.cost} />{b.coins > 0 && <span className="num text-gold">Won {b.coins} coins</span>}{b.splash.length > 0 && <span>{b.splash.length} nearby campuses hit</span>}</span>
              <span className="flex flex-1 items-center justify-end gap-3"><button className="text-sm text-sky-300 hover:text-white" onClick={() => { saveSettings({ battleScreen: 'quick' }); closeBattle(); }}>Show battles on the map only</button><button ref={done} className="btn" onClick={closeBattle}>Continue</button></span></div>
          </motion.div> : <p className="num pt-8 text-center text-lg text-mute">{phase ? 'Impact' : `${Math.round(b.chance * 100)}% chance to land`}</p>}
        </div>
      </motion.div>
    </motion.div>
  );
}

/** Compact result line for players who keep battles on the map. */
export function QuickResult() {
  const m = useGame((s) => s.match), on = useGame((s) => s.settings.battleScreen === 'quick'), last = useGame((s) => s.battles.find((b) => b.attacker === s.match?.slot)), [show, setShow] = useState<string | null>(null), first = useRef(last?.id);
  useEffect(() => { if (!last || last.id === first.current) return; first.current = last.id; setShow(last.id); const t = setTimeout(() => setShow(null), 2600); return () => clearTimeout(t); }, [last]);
  return <AnimatePresence>{on && m && last && show === last.id && <motion.div key={last.id} role="status" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="glass absolute bottom-4 left-1/2 z-[530] -translate-x-1/2 whitespace-nowrap px-4 py-2 text-center" style={{ borderColor: last.captured ? '#2fe38c' : last.success ? undefined : '#ff4d6a' }}><b className="font-display">{last.captured ? `Captured ${uniOf(last.to).short}` : last.breached ? `${uniOf(last.to).short} defenses broken` : last.success ? `${last.damage} damage to ${uniOf(last.to).short}` : `${uniOf(last.to).short} blocked your attack`}</b></motion.div>}</AnimatePresence>;
}

export function QuizScreen() {
  const q = useGame((s) => s.quiz), [left, setLeft] = useState(QUIZ_MS), [picked, setPicked] = useState<number | null>(null);
  useEffect(() => { if (!q) return; setPicked(null); const f = () => setLeft(Math.max(0, q.deadline - Date.now())); f(); const t = setInterval(f, 100); return () => clearInterval(t); }, [q?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const answer = async (i: number) => { if (picked !== null || !q) return; setPicked(i); await send({ kind: 'answer', quizId: q.id, choice: i }); useGame.setState((s) => (s.quiz?.id === q.id ? { quiz: null } : {})); };
  useEffect(() => {
    if (!q) return;
    const f = (e: KeyboardEvent) => { const i = '1234'.indexOf(e.key); if (i >= 0 && i < q.options.length) void answer(i); };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  return <AnimatePresence>{q && <motion.div role="dialog" aria-modal="true" aria-label="Surprise Mission" className="fixed inset-0 z-[1100] grid place-items-center bg-[#040817d9] p-3 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
    <motion.div className="glass w-full max-w-lg !bg-[#0b1535] p-5" initial={{ scale: 0.9, rotate: -1 }} animate={{ scale: 1, rotate: 0 }}>
      <div className="mb-3 flex items-center justify-between"><h2 className="text-xl font-bold" style={{ color: ATTACK_UI.mission.color }}>Surprise Mission</h2><span className="num text-2xl font-bold" role="timer">{Math.ceil(left / 1000)}</span></div>
      <div className="mb-4 h-1.5 overflow-hidden rounded bg-white/10"><div className="h-full" style={{ width: `${(left / QUIZ_MS) * 100}%`, background: left < 5000 ? '#ff4d6a' : ATTACK_UI.mission.color }} /></div>
      <p className="mb-1 text-sm text-mute">Answer correctly to strike {uniOf(q.target).short}</p><p className="mb-4 font-display text-lg font-semibold leading-snug">{q.prompt}</p>
      <div className="grid gap-2">{q.options.map((o, i) => <button key={o} disabled={picked !== null || left === 0} onClick={() => void answer(i)} className={`card flex min-h-[48px] items-center gap-3 px-3.5 text-left hover:border-electric disabled:opacity-60 ${picked === i ? '!border-electric !opacity-100' : ''}`}><kbd className="num grid size-6 shrink-0 place-items-center rounded bg-white/10 text-sm">{i + 1}</kbd>{o}</button>)}</div>
    </motion.div></motion.div>}</AnimatePresence>;
}

export function ResultScreen() {
  const m = useGame((s) => s.match), r = useGame((s) => s.reward), battle = useGame((s) => s.battle), [busy, run] = useBusy();
  if (!m || m.status !== 'finished' || battle) return null;
  const won = m.outcome?.winner === m.slot, me = m.players[m.slot].score, color = won ? '#2fe38c' : '#ff4d6a';
  const again = () => { const diff = m.players.find((p) => p.difficulty)?.difficulty ?? undefined, home = m.players[m.slot].home; void run(() => startSolo({ mode: m.mode, home, scope: m.scope, difficulty: diff, rivals: Math.max(1, m.players.length - 1), stage: r?.nextStage ? Math.min(9, r.nextStage) : m.stage ?? undefined }).catch(fail)); };
  return (
    <motion.div role="dialog" aria-modal="true" aria-label="Match result" className="fixed inset-0 z-[1050] grid place-items-center overflow-y-auto bg-[#040817e6] p-3 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      {won && !useGame.getState().settings.reducedMotion && <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">{Array.from({ length: 46 }, (_, i) => <motion.i key={i} className="absolute top-0 h-3 w-2" style={{ left: `${(i * 37) % 100}%`, background: ['#3b9dff', '#2fe38c', '#ffc94d', '#a873ff', '#ff4d6a'][i % 5] }} initial={{ y: -40, rotate: 0 }} animate={{ y: '110vh', rotate: 540 + i * 20 }} transition={{ duration: 2.6 + (i % 7) * 0.4, delay: (i % 12) * 0.14 }} />)}</div>}
      <motion.div className="glass relative w-full max-w-lg !bg-[#0b1535] p-6 text-center" style={{ borderColor: color }} initial={{ y: 26, scale: 0.94 }} animate={{ y: 0, scale: 1 }} transition={{ type: 'spring', damping: 18 }}>
        {won ? <Flag size={44} color={color} className="mx-auto" /> : <ShieldCheck size={44} color={color} className="mx-auto" />}
        <h2 className="mt-2 text-4xl font-bold" style={{ color }}>{m.mode === 'time' ? 'Time is up' : won ? 'Victory' : 'Defeat'}</h2>
        {m.outcome?.stars !== undefined && <div className="mt-2 flex justify-center gap-1.5" role="img" aria-label={`${m.outcome.stars} of 3 stars`}>{[1, 2, 3].map((i) => <motion.span key={i} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.25 * i, type: 'spring' }}><Star size={34} color="#ffc94d" fill={m.outcome!.stars! >= i ? '#ffc94d' : 'none'} /></motion.span>)}</div>}
        <p className="mt-1 text-mute">{m.outcome?.reason}{m.outcome?.walkover && ". It ended too soon to earn the win bonus."}</p>
        <dl className="num my-5 grid grid-cols-3 gap-2">{([['Captured', me.captures], ['Battles won', `${me.won}/${me.fought}`], ['Held off', me.defended], ['Attack score', me.attack], ['Defense score', me.defense], ['Campuses lost', me.lost]] as const).map(([l, v]) => <div key={l} className="card py-2"><dd className="text-xl font-bold">{v}</dd><dt className="font-body text-xs text-mute">{l}</dt></div>)}</dl>
        <div className="card mb-5 grid min-h-[52px] place-items-center p-3">{r ? <div className="grid justify-items-center gap-1"><RewardLine r={r.reward} itemName={(id) => ITEMS[id as ItemId].name} />{!Object.values(r.reward).some(Boolean) && <span className="text-mute">No reward for leaving early</span>}{r.ratingChange !== null && <span className="num">Rating {r.ratingChange >= 0 ? '+' : ''}{r.ratingChange}</span>}{r.nextStage && <span className="text-neon">{r.nextStage > 9 ? 'Campaign complete' : `Chapter ${r.nextStage} unlocked`}</span>}</div> : <span className="text-mute">{m.players[m.slot].score.fought ? 'Counting rewards…' : 'Match ended'}</span>}</div>
        <div className="flex flex-wrap justify-center gap-3">{m.mode !== 'multiplayer' && <button className="btn green" disabled={busy} onClick={again}>{r?.nextStage && r.nextStage <= 9 ? 'Next chapter' : 'Play again'}</button>}<button className="btn ghost" onClick={leaveMatch}>Back to Home</button></div>
      </motion.div>
    </motion.div>
  );
}
