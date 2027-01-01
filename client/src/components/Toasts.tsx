import { AnimatePresence, motion } from 'framer-motion';
import { Award, Bell, CircleAlert, Flag, Gift, Star, Target } from 'lucide-react';
import { useGame } from '../lib/store';

const KIND: Record<string, { icon: typeof Bell; color: string }> = { error: { icon: CircleAlert, color: '#ff4d6a' }, lost: { icon: Flag, color: '#ff4d6a' }, achievement: { icon: Award, color: '#ffc94d' }, level: { icon: Star, color: '#a873ff' }, mission: { icon: Target, color: '#2fe38c' }, reward: { icon: Gift, color: '#ffc94d' }, info: { icon: Bell, color: '#3b9dff' } };
export function Toasts() {
  const list = useGame((s) => s.toasts), over = useGame((s) => s.match?.status === 'finished');
  return (
    <div aria-live="polite" className={`pointer-events-none fixed z-[2000] flex w-[min(92vw,380px)] flex-col gap-2 max-md:left-1/2 max-md:-translate-x-1/2 md:right-4 ${over ? 'max-md:bottom-3 md:top-16' : 'top-16 lg:right-auto lg:left-1/2 lg:-translate-x-1/2'}`}>
      <AnimatePresence>
        {list.map((t) => { const k = KIND[t.kind] ?? KIND.info; return (
          <motion.div key={t.id} layout initial={{ opacity: 0, y: -18, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="glass flex items-center gap-3 px-3.5 py-2.5" style={{ borderColor: `${k.color}88` }}>
            <k.icon size={t.kind === 'achievement' ? 28 : 19} color={k.color} className="shrink-0" />
            <div className="min-w-0"><div className="font-semibold leading-snug">{t.title}</div>{t.body && <div className="text-sm leading-snug text-mute">{t.body}</div>}</div>
          </motion.div>); })}
      </AnimatePresence>
    </div>
  );
}
