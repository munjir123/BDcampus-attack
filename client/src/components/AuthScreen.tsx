import { useMemo, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { PLAYER_COLORS } from '@campus/shared';
import { authenticate, useGame } from '../lib/store';
import { BROWSER } from '../lib/edition';
import { saves } from '../lib/transport';
import { countryRings } from '../map/territory';
import { Logo } from './Logo';
import { useBusy } from './ui';

const X = (lng: number) => (lng - 87.9) * 91.5, Y = (lat: number) => (26.7 - lat) * 100;

/** The real campus network, drawn from live data, behind the sign-in form. */
function NetworkArt() {
  const unis = useGame((s) => s.unis);
  const land = useMemo(() => countryRings.map((r) => `M${r.map(([x, y]) => `${X(x).toFixed(1)} ${Y(y).toFixed(1)}`).join('L')}Z`).join(''), []);
  return (
    <svg viewBox="0 0 440 620" className="h-full max-h-[86vh] w-full" role="img" aria-label="Map of Bangladesh with every campus in the game">
      <path d={land} fill="#10204d" stroke="#3b9dff" strokeWidth="1.6" style={{ filter: 'drop-shadow(0 0 9px #3b9dff99)' }} />
      {unis.map((u, i) => <motion.circle key={u.id} cx={X(u.lng)} cy={Y(u.lat)} r={1.6 + u.scale} fill={PLAYER_COLORS[i % 4]} initial={{ opacity: 0, scale: 0 }} animate={{ opacity: [0, 1, 0.75], scale: 1 }} transition={{ delay: 0.2 + Y(u.lat) / 700, duration: 0.6 }} />)}
    </svg>
  );
}

export function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'register'>(BROWSER ? 'register' : 'login'), [error, setError] = useState(''), [busy, run] = useBusy();
  const unis = useGame((s) => s.unis), sorted = useMemo(() => [...unis].sort((a, b) => a.name.localeCompare(b.name)), [unis]);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (!f.homeUniversityId) delete f.homeUniversityId;
    if (BROWSER) { const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`; f.email = `${id}@browser.local`; f.password = `local-1-${id}`; }
    setError('');
    void run(() => authenticate(mode, f).catch((x: Error) => setError(x.message)));
  };
  const label = 'grid gap-1.5 text-sm text-mute';
  return (
    <div className="jamdani h-full overflow-y-auto">
      <div className="mx-auto grid min-h-full max-w-6xl items-center gap-8 p-5 md:grid-cols-[1fr_minmax(0,410px)] md:p-8">
        <div className="hidden justify-center md:flex"><NetworkArt /></div>
        <div>
          <Logo />
          <p className="mb-6 mt-5 max-w-md text-lg leading-snug text-sky-100">{unis.length} real campuses. Eight divisions. One network to control.</p>
          <form onSubmit={submit} className="glass grid gap-4 p-5" key={mode}>
            <h1 className="text-xl font-semibold">{mode === 'login' ? 'Sign in' : 'Create your commander'}</h1>
            {mode === 'register' && <label className={label}>Commander name<input className="field" name="username" required minLength={3} maxLength={20} autoComplete="nickname" autoFocus /></label>}
            {!BROWSER && <><label className={label}>Email<input className="field" name="email" type="email" required autoComplete="email" /></label>
            <label className={label}>Password<input className="field" name="password" type="password" required minLength={mode === 'register' ? 8 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />{mode === 'register' && <span>At least 8 characters, with a letter and a number</span>}</label>
            </>}{mode === 'register' && <label className={label}>Home campus<select className="field" name="homeUniversityId" defaultValue=""><option value="">Choose later on the map</option>{sorted.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>}
            {error && <p role="alert" className="rounded-lg border border-danger/50 bg-danger/15 px-3 py-2 text-sm">{error}</p>}
            <button className="btn w-full text-lg" disabled={busy}>{busy ? 'Connecting…' : mode === 'login' ? 'Sign in' : BROWSER ? 'Start playing' : 'Create account'}</button>
            {BROWSER ? <p className="text-sm text-mute">{saves ? 'No account needed. Your progress is saved in this browser.' : 'No account needed. Progress cannot be saved here, so it ends when you close the page.'}</p> : <button type="button" className="text-sm text-sky-300 hover:text-white" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>{mode === 'login' ? 'New here? Create an account' : 'Already have an account? Sign in'}</button>}
          </form>
          <p className="mt-4 text-sm text-mute">Campus Attack is a fictional strategy game. Every attack is a virtual game move. It is not affiliated with any university.</p>
        </div>
      </div>
    </div>
  );
}
