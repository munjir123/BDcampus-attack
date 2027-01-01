import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Activity, Backpack, Bell, ChevronDown, ChevronUp, Crosshair, Gauge, Home, LogOut, Map as MapIcon, Menu, Settings as Cog, ShieldCheck, Swords, Target, Trophy, WifiOff, Wrench, X, type LucideIcon } from 'lucide-react';
import { MapView } from '../map/MapView';
import { get, post } from '../lib/api';
import { BROWSER } from '../lib/edition';
import { logout, openPanel, select, useGame, type PanelId } from '../lib/store';
import { ago, AVATAR, fmt, MODE_NAME, RES_UI, time } from '../lib/theme';
import { PanelHost } from '../panels/PanelHost';
import { BattleScreen, QuizScreen, QuickResult, ResultScreen } from './Battle';
import { BottomPanel } from './BottomPanel';
import { CampusPanel } from './CampusPanel';
import { Logo } from './Logo';
import { MapFilters } from './MapFilters';
import { Standings } from './Standings';
import { Meter, useClock } from './ui';

export const NAV: { id: PanelId | null; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: 'Home', icon: Home }, { id: null, label: 'Bangladesh Map', icon: MapIcon }, { id: 'attack', label: 'Attack Center', icon: Crosshair }, { id: 'defense', label: 'Defense Center', icon: ShieldCheck },
  { id: 'upgrades', label: 'Campus Upgrades', icon: Wrench }, { id: 'multiplayer', label: 'Multiplayer', icon: Swords }, { id: 'missions', label: 'Missions', icon: Target }, { id: 'leaderboard', label: 'Leaderboard', icon: Trophy }, { id: 'inventory', label: 'Inventory', icon: Backpack }, { id: 'settings', label: 'Settings', icon: Cog },
];

function useMedia(q: string) {
  const [m, set] = useState(() => matchMedia(q).matches);
  useEffect(() => { const x = matchMedia(q), f = () => set(x.matches); x.addEventListener('change', f); return () => x.removeEventListener('change', f); }, [q]);
  return m;
}

function ProfileCard() {
  const p = useGame((s) => s.profile)!, home = useGame((s) => (p.homeUniversityId ? s.byId.get(p.homeUniversityId) : null));
  return (
    <button onClick={() => openPanel('profile')} className="card w-full p-3 text-left hover:border-electric" aria-label="Open your player profile">
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-electric/20 text-2xl" aria-hidden>{AVATAR[p.avatar]}</span>
        <div className="min-w-0"><div className="truncate font-display font-semibold">{p.username}</div><div className="truncate text-sm text-mute">Level {p.level}{home ? `, ${home.short}` : ''}</div></div>
      </div>
      <div className="mt-2.5"><Meter value={p.xp - p.levelFloor} max={p.levelCeil - p.levelFloor} color={RES_UI.xp.color} label="XP to next level" h={5} /></div>
      <div className="num mt-1 text-xs text-mute">{fmt(p.xp)} / {fmt(p.levelCeil)} XP</div>
    </button>
  );
}

function Sidebar() {
  const panel = useGame((s) => s.panel), admin = useGame((s) => s.profile?.role === 'admin');
  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3">
      <div className="jamdani -m-3 mb-0 border-b border-line p-4"><Logo small /></div>
      <ProfileCard />
      <nav aria-label="Main" className="grid gap-0.5">
        {NAV.map((n) => (
          <button key={n.label} onClick={() => openPanel(n.id)} aria-current={panel === n.id ? 'page' : undefined}
            className="flex min-h-[42px] items-center gap-3 rounded-lg border-l-2 border-transparent px-3 text-left text-[#c3d2fb] hover:bg-white/5 hover:text-white aria-[current=page]:border-electric aria-[current=page]:bg-electric/15 aria-[current=page]:text-white">
            <n.icon size={18} className="shrink-0" />{n.label}
          </button>))}
        {admin && <a href="/admin" className="flex min-h-[42px] items-center gap-3 rounded-lg px-3 text-gold hover:bg-white/5"><Gauge size={18} />Admin dashboard</a>}
      </nav>
      {!BROWSER && <button onClick={() => void logout()} className="mt-auto flex min-h-[42px] items-center gap-3 rounded-lg px-3 text-mute hover:text-white"><LogOut size={18} />Sign out</button>}
    </div>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false), [list, setList] = useState<{ id: number; title: string; body: string; read: boolean; createdAt: string }[]>([]);
  const v = useGame((s) => s.missionsVersion), unread = list.filter((n) => !n.read).length;
  useEffect(() => { void get<typeof list>('/notifications').then(setList).catch(() => undefined); }, [v]);
  const toggle = () => { if (open) setList((l) => l.map((n) => ({ ...n, read: true }))); else if (unread) void post('/notifications/read').catch(() => undefined); setOpen(!open); };
  return (
    <div className="relative">
      <button className="relative grid size-10 place-items-center rounded-lg hover:bg-white/10" onClick={toggle} aria-expanded={open} aria-label={`Notifications, ${unread} unread`}><Bell size={19} />{unread > 0 && <span className="num absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-bold">{unread}</span>}</button>
      {open && <>
        <button className="fixed inset-0 z-40 cursor-default" aria-label="Close notifications" onClick={toggle} />
        <div className="glass absolute right-0 top-12 z-50 max-h-[60vh] w-[min(88vw,340px)] overflow-y-auto p-2 !bg-[#0c1738]">
          {!list.length && <p className="p-4 text-center text-mute">Nothing yet. Battles, badges and missions show up here.</p>}
          {list.map((n) => <div key={n.id} className={`rounded-lg px-3 py-2 ${n.read ? '' : 'bg-electric/15'}`}><div className="flex justify-between gap-3"><b className="font-semibold">{n.title}</b><span className="shrink-0 text-xs text-mute">{ago(n.createdAt)}</span></div><div className="text-sm text-mute">{n.body}</div></div>)}
        </div>
      </>}
    </div>
  );
}

function TopBar() {
  const p = useGame((s) => s.profile)!, m = useGame((s) => s.match), online = useGame((s) => s.online), clock = useClock(!!m), src = m ? m.me : p;
  const left = m?.timeLimit ? m.timeLimit - clock : null;
  return (
    <header className="z-[700] flex h-14 shrink-0 items-center gap-2 border-b border-line bg-deep/90 px-2 backdrop-blur sm:gap-4 sm:px-4">
      <button className="grid size-10 place-items-center rounded-lg hover:bg-white/10 xl:hidden" aria-label="Open menu" onClick={() => useGame.setState({ sidebar: true })}><Menu size={21} /></button>
      <div className="hidden min-w-0 sm:block">
        <div className="truncate font-display font-semibold leading-tight">{p.username}<span className="num ml-2 rounded bg-violet/25 px-1.5 text-sm text-[#dcc8ff]">Lv {p.level}</span></div>
        <div className="truncate text-xs text-mute">{m ? `${MODE_NAME[m.mode]}${m.scope.division ? `, ${m.scope.division}` : ''}` : 'Your vault'}</div>
      </div>
      {m && <div className={`num rounded-md px-2 py-0.5 text-lg font-bold ${left !== null && left < 30 ? 'bg-danger/30 text-white' : 'bg-white/10'}`} role="timer" aria-label={left !== null ? 'Time left' : 'Time played'}>{time(left ?? clock)}</div>}
      <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
        {!online && <span className="inline-flex items-center gap-1.5 rounded-md bg-danger/25 px-2 py-1 text-sm"><WifiOff size={15} /><span className="hidden sm:inline">Reconnecting</span></span>}
        {(['coins', 'energy', 'research'] as const).map((k) => { const R = RES_UI[k]; return <span key={k} title={`${R.label} (${m ? 'this match' : 'vault'})`} className="num inline-flex items-center gap-1.5 rounded-md bg-white/[0.06] px-2 py-1 font-semibold sm:px-3"><R.icon size={16} color={R.color} aria-label={R.label} />{fmt(src[k])}</span>; })}
        <Notifications />
      </div>
    </header>
  );
}

const MOBILE: { id: PanelId | null; label: string; icon: LucideIcon }[] = [{ id: null, label: 'Map', icon: MapIcon }, { id: 'attack', label: 'Attack', icon: Crosshair }, { id: 'defense', label: 'Defense', icon: ShieldCheck }, { id: 'upgrades', label: 'Upgrade', icon: Wrench }, { id: 'activity', label: 'Activity', icon: Activity }, { id: 'home', label: 'Home', icon: Home }];
function MobileNav() {
  const panel = useGame((s) => s.panel);
  return (
    <nav aria-label="Quick navigation" className="z-[700] grid shrink-0 grid-cols-6 border-t border-line bg-deep pb-[env(safe-area-inset-bottom)] md:hidden">
      {MOBILE.map((n) => <button key={n.label} onClick={() => { select(null); openPanel(n.id); }} aria-current={panel === n.id ? 'page' : undefined} className="grid min-h-[54px] place-content-center justify-items-center gap-0.5 text-[11px] text-mute aria-[current=page]:text-electric"><n.icon size={20} />{n.label}</button>)}
    </nav>
  );
}

/** Mobile campus sheet: drag the handle down to dismiss, or tap it to switch between half and full height. */
function Sheet({ children }: { children: React.ReactNode }) {
  const drag = useDragControls(), [tall, setTall] = useState(false);
  return (
    <motion.section aria-label="Selected campus" drag="y" dragControls={drag} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0.05, bottom: 0.7 }}
      onDragEnd={(_, i) => { if (i.offset.y > 90 || i.velocity.y > 500) select(null); else if (i.offset.y < -30) setTall(true); }}
      initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 32, stiffness: 320 }}
      className="glass sheet absolute inset-x-0 bottom-0 z-[600] flex flex-col !rounded-b-none" data-tall={tall} style={{ height: tall ? '88%' : '54%' }}>
      <button className="grid h-7 shrink-0 touch-none place-items-center" aria-label={tall ? 'Shrink panel' : 'Expand panel'} onPointerDown={(e) => drag.start(e)} onClick={() => setTall(!tall)}><span className="h-1.5 w-12 rounded-full bg-white/30" /></button>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4">{children}</div>
    </motion.section>
  );
}

export function Shell() {
  const { selected, panel, sidebar, match } = useGame();
  const wide = useMedia('(min-width: 1280px)'), desktop = useMedia('(min-width: 768px)'), [bottom, setBottom] = useState(true);
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key !== 'Escape' || useGame.getState().battle) return; if (useGame.getState().sidebar) useGame.setState({ sidebar: false }); else if (useGame.getState().panel) openPanel(null); else select(null); };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, []);
  return (
    <div className="flex h-full">
      {wide && <aside className="w-60 shrink-0 border-r border-line bg-deep"><Sidebar /></aside>}
      <AnimatePresence>
        {sidebar && !wide && <motion.div key="drawer" className="fixed inset-0 z-[1200] bg-black/55" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => useGame.setState({ sidebar: false })}>
          <motion.aside className="relative h-full w-[min(82vw,270px)] border-r border-line bg-deep" initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ type: 'tween', duration: 0.22 }} onClick={(e) => e.stopPropagation()}>
            <button className="absolute right-2 top-4 z-10 grid size-9 place-items-center rounded-lg hover:bg-white/10" aria-label="Close menu" onClick={() => useGame.setState({ sidebar: false })}><X size={19} /></button><Sidebar />
          </motion.aside>
        </motion.div>}
      </AnimatePresence>
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
            <main className="relative min-h-0 flex-1 overflow-hidden">
              <MapView />
              <MapFilters />
              {match && !desktop && !selected && !panel && <div className="glass absolute inset-x-2 bottom-2 z-[500] p-2.5"><Standings compact /></div>}
              <QuickResult />
              <AnimatePresence>{panel && <PanelHost key="panel" id={panel} />}</AnimatePresence>
              {!desktop && <AnimatePresence>{selected && !panel && <Sheet key="sheet"><CampusPanel uid={selected} /></Sheet>}</AnimatePresence>}
            </main>
            {desktop && <div className="shrink-0 border-t border-line bg-deep/95">
              <button onClick={() => setBottom(!bottom)} aria-expanded={bottom} className="flex h-7 w-full items-center justify-center gap-1.5 text-xs text-mute hover:text-white">{bottom ? <ChevronDown size={14} /> : <ChevronUp size={14} />}{bottom ? 'Hide activity' : 'Show activity'}</button>
              {bottom && <div className="h-36"><BottomPanel /></div>}
            </div>}
          </div>
          {desktop && <aside aria-label="Campus details" className="w-[330px] shrink-0 overflow-y-auto border-l border-line bg-deep p-3.5">{selected ? <CampusPanel uid={selected} /> : <Standings />}</aside>}
        </div>
        <MobileNav />
      </div>
      <BattleScreen /><QuizScreen /><ResultScreen />
    </div>
  );
}
