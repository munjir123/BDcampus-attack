import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { create } from 'zustand';

const useAsk = create<{ q: { text: string; yes: string; done: (ok: boolean) => void } | null }>(() => ({ q: null }));
/** Asks before something that cannot be undone. Resolves true only when the player agrees. */
export const ask = (text: string, yes: string) => new Promise<boolean>((done) => { useAsk.getState().q?.done(false); useAsk.setState({ q: { text, yes, done } }); });

export function AskDialog() {
  const q = useAsk((s) => s.q), no = useRef<HTMLButtonElement>(null);
  const close = (ok: boolean) => { q?.done(ok); useAsk.setState({ q: null }); };
  useEffect(() => {
    if (!q) return;
    const before = document.activeElement as HTMLElement | null; no.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(false); } };
    addEventListener('keydown', key, true); return () => { removeEventListener('keydown', key, true); before?.focus?.(); };
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  return <AnimatePresence>{q && <motion.div className="fixed inset-0 z-[1500] grid place-items-center bg-[#040817d9] p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} onClick={() => close(false)}>
    <div role="alertdialog" aria-modal="true" aria-describedby="ask-text" className="glass w-full max-w-md !bg-[#0b1535] p-5" onClick={(e) => e.stopPropagation()}>
      <p id="ask-text" className="leading-snug">{q.text}</p>
      <div className="mt-5 flex flex-wrap justify-end gap-3"><button ref={no} className="btn ghost" onClick={() => close(false)}>Cancel</button><button className="btn red" onClick={() => close(true)}>{q.yes}</button></div>
    </div></motion.div>}</AnimatePresence>;
}
