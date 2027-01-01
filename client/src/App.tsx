import { lazy, Suspense, useEffect, useState } from 'react';
import { AskDialog } from './components/Ask';
import { AuthScreen } from './components/AuthScreen';
import { Shell } from './components/Shell';
import { Toasts } from './components/Toasts';
import { boot, useGame } from './lib/store';
import { unlockAudio } from './lib/audio';
import { BROWSER } from './lib/edition';
import { watchProgress } from './lib/transport';
import { Logo } from './components/Logo';

const Admin = BROWSER ? () => null : lazy(() => import('./admin/Admin'));
let booted = false;

export function App() {
  const problem = useGame((s) => s.problem), phase = useGame((s) => s.phase), reduced = useGame((s) => s.settings.reducedMotion), role = useGame((s) => s.profile?.role);
  useEffect(() => {
    if (!booted) { booted = true; void boot(); }
    const unlock = () => unlockAudio();
    addEventListener('pointerdown', unlock, { once: true }); addEventListener('keydown', unlock, { once: true });
  }, []);
  useEffect(() => { document.documentElement.classList.toggle('reduce', reduced); }, [reduced]);
  const admin = !BROWSER && location.pathname.startsWith('/admin');
  return (
    <>
      {phase === 'loading' && <Loading />}
      {phase === 'offline' && <Splash text={BROWSER ? problem : 'The game server is not answering.'}><button className="btn" onClick={() => void boot()}>Try again</button></Splash>}
      {phase === 'guest' && <AuthScreen />}
      {phase === 'ready' && (admin ? (role === 'admin'
        ? <Suspense fallback={<Splash text="Opening the control room" />}><Admin /></Suspense>
        : <Splash text="This area is for administrators."><a className="btn" href="/">Back to the game</a></Splash>) : <Shell />)}
      <AskDialog /><Toasts />
    </>
  );
}

/** The browser edition downloads its database engine once, so it shows real progress. */
function Loading() {
  const [pct, setPct] = useState(0);
  useEffect(() => watchProgress(setPct), []);
  if (!BROWSER) return <Splash text="Loading the campus network" />;
  return <Splash text={pct < 100 ? `Loading the campus network, ${pct}%` : 'Setting up the map'}><div role="progressbar" aria-label="Loading" aria-valuenow={pct} className="h-1.5 w-56 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-electric transition-[width]" style={{ width: `${pct}%` }} /></div></Splash>;
}

function Splash({ text, children }: { text: string; children?: React.ReactNode }) {
  return <div className="jamdani grid h-full place-content-center justify-items-center gap-5 p-6 text-center"><Logo /><p className="text-mute">{text}</p>{children ?? <div className="h-1 w-48 overflow-hidden rounded-full bg-white/10"><div className="h-full w-1/3 animate-[slide_1.1s_ease-in-out_infinite_alternate] rounded-full bg-electric" /></div>}</div>;
}
