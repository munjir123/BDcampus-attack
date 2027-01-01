import { useEffect, useState, type ReactNode } from 'react';
import { ITEMS, type Cost, type ItemId, type MatchView, type RewardBundle } from '@campus/shared';
import { clockNow, useGame } from '../lib/store';
import { fmt, RES_UI } from '../lib/theme';

export function Meter({ value, max, color, label, h = 7 }: { value: number; max: number; color: string; label: string; h?: number }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div role="meter" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemax={Math.round(max)} className="w-full overflow-hidden rounded-full bg-white/10" style={{ height: h }}>
      <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: color, boxShadow: `0 0 8px ${color}` }} />
    </div>
  );
}

/** A price. Amounts the player cannot cover are shown in red. */
export function CostLine({ cost, have }: { cost: Partial<Cost>; have?: Cost | null }) {
  const parts = (['coins', 'energy', 'research'] as const).filter((k) => cost[k]);
  if (!parts.length) return <span className="text-sm text-neon">Free</span>;
  return (
    <span className="num inline-flex flex-wrap items-center gap-x-2.5 text-sm">
      {parts.map((k) => { const R = RES_UI[k], short = have && have[k] < cost[k]!; return <span key={k} title={R.label} className="inline-flex items-center gap-1" style={{ color: short ? '#ff8095' : '#dbe6ff' }}><R.icon size={13} color={R.color} aria-label={R.label} />{cost[k]}</span>; })}
    </span>
  );
}
export function RewardLine({ r, itemName }: { r: RewardBundle; itemName?: (id: string) => string }) {
  return (
    <span className="num inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      {(['coins', 'energy', 'research', 'reputation', 'xp'] as const).filter((k) => r[k]).map((k) => { const R = RES_UI[k]; return <span key={k} title={R.label} className="inline-flex items-center gap-1"><R.icon size={14} color={R.color} aria-label={R.label} />{fmt(r[k]!)}</span>; })}
      {Object.entries(r.items ?? {}).map(([id, n]) => <span key={id} className="text-sky-200">{n}× {itemName?.(id) ?? ITEMS[id as ItemId]?.name ?? id}</span>)}
    </span>
  );
}

/** Re-renders about four times a second with the extrapolated match clock. */
export function useClock(active = true) {
  const [c, set] = useState(() => clockNow());
  useEffect(() => { if (!active) return; const t = setInterval(() => set(clockNow()), 250); return () => clearInterval(t); }, [active]);
  return active ? Math.max(c, 0) : 0;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="card grid place-items-center gap-2 px-6 py-10 text-center"><h3 className="text-lg font-semibold">{title}</h3><div className="max-w-sm text-mute">{children}</div></div>;
}
export function Tabs<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { id: T; label: ReactNode }[]; label: string }) {
  return <div role="tablist" aria-label={label} className="flex flex-wrap gap-1.5">{options.map((o) => <button key={o.id} role="tab" aria-selected={o.id === value} className="chip" onClick={() => onChange(o.id)}>{o.label}</button>)}</div>;
}
export const Heading = ({ children, sub }: { children: ReactNode; sub?: ReactNode }) => <div className="mb-3 mt-6 first:mt-0"><h3 className="text-lg font-semibold">{children}</h3>{sub && <p className="text-sm text-mute">{sub}</p>}</div>;

/** True while the element's async handler is running, so a double click cannot fire twice. */
export function useBusy() {
  const [busy, set] = useState(false);
  return [busy, async (fn: () => Promise<unknown>) => { if (busy) return; set(true); try { await fn(); } finally { set(false); } }] as const;
}
export const useMe = () => useGame((s) => s.match?.me ?? null);
export const ownedList = (m: MatchView) => m.uids.filter((id) => m.campuses[id].owner === m.slot);
