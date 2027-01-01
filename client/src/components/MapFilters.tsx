import { useMemo, useState } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { DIVISIONS, UNIVERSITY_TYPES, type Division } from '@campus/shared';
import { select, useGame, type Filters } from '../lib/store';
import { ownerColor, TYPE_UI } from '../lib/theme';

export function MapFilters() {
  const [q, setQ] = useState(''), [open, setOpen] = useState(false), [cursor, setCursor] = useState(0);
  const { unis, filters, match } = useGame();
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const score = (u: (typeof unis)[number]) => { const sh = u.short.toLowerCase(), n = u.name.toLowerCase(); return sh === s ? 4 : sh.startsWith(s) ? 3 : n.startsWith(s) ? 2.5 : n.includes(s) ? 2 : `${u.aka} ${u.district} ${u.locality}`.toLowerCase().includes(s) ? 1 : 0; };
    return unis.map((u) => ({ u, k: score(u) })).filter((x) => x.k).sort((a, b) => b.k - a.k || b.u.scale - a.u.scale).slice(0, 7).map((x) => x.u);
  }, [q, unis]);
  const set = (f: Partial<Filters>) => useGame.setState({ filters: { ...filters, ...f } });
  const go = (id: string) => { setQ(''); select(id, true); };
  const active = [filters.division, filters.type, filters.owner !== 'all' && filters.owner].filter(Boolean).length;
  return (
    <div className="absolute left-2 right-16 top-2 z-[520] flex max-w-[460px] flex-col gap-2 sm:left-3 sm:top-3">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={17} className="absolute left-3 top-1/2 z-10 -translate-y-1/2 text-mute" />
          <input className="glass h-10 w-full pl-9 pr-9 text-white placeholder:text-mute" placeholder="Find a campus, district or old name" aria-label="Find a campus" role="combobox" aria-expanded={hits.length > 0} aria-controls="campus-hits" value={q} onChange={(e) => { setQ(e.target.value); setCursor(0); }}
            onKeyDown={(e) => { if (e.key === 'ArrowDown') { setCursor(Math.min(hits.length - 1, cursor + 1)); e.preventDefault(); } else if (e.key === 'ArrowUp') { setCursor(Math.max(0, cursor - 1)); e.preventDefault(); } else if (e.key === 'Enter' && hits[cursor]) go(hits[cursor].id); else if (e.key === 'Escape') { setQ(''); e.stopPropagation(); } }} />
          {q && <button className="absolute right-1 top-1 grid size-8 place-items-center text-mute" aria-label="Clear search" onClick={() => setQ('')}><X size={16} /></button>}
        </div>
        <button className="glass inline-flex h-10 items-center gap-2 px-3 text-sm" aria-expanded={open} onClick={() => setOpen(!open)}><SlidersHorizontal size={17} /><span className="hidden sm:inline">Filters</span>{active > 0 && <span className="num grid size-5 place-items-center rounded-full bg-electric text-xs font-bold">{active}</span>}</button>
      </div>
      {q && <ul id="campus-hits" role="listbox" className="glass overflow-hidden !bg-[#0c1738] py-1">
        {hits.map((u, i) => <li key={u.id} role="option" aria-selected={i === cursor}><button className={`flex w-full items-center gap-3 px-3 py-2 text-left ${i === cursor ? 'bg-electric/20' : 'hover:bg-white/5'}`} onClick={() => go(u.id)}><span className="size-2.5 shrink-0 rounded-full" style={{ background: ownerColor(match?.campuses[u.id]?.owner) }} /><span className="min-w-0 flex-1"><span className="block truncate">{u.name}</span><span className="text-xs text-mute">{u.short}, {u.district}</span></span></button></li>)}
        {!hits.length && <li className="px-3 py-3 text-mute">No campus matches “{q}”.</li>}
      </ul>}
      {open && !q && <div className="glass grid gap-3 !bg-[#0c1738f2] p-3">
        <div><div className="mb-1.5 text-xs text-mute">Division</div><div className="flex flex-wrap gap-1.5">{DIVISIONS.map((d: Division) => <button key={d} className="chip" aria-pressed={filters.division === d} onClick={() => set({ division: filters.division === d ? null : d })}>{d}</button>)}</div></div>
        <div><div className="mb-1.5 text-xs text-mute">Type, shown by marker shape</div><div className="flex flex-wrap gap-1.5">{UNIVERSITY_TYPES.map((t) => <button key={t} className="chip" aria-pressed={filters.type === t} onClick={() => set({ type: filters.type === t ? null : t })}><span className={`mk t-${t} !size-5`} style={{ '--c': TYPE_UI[t].color, '--s': '11px' } as React.CSSProperties}><i /></span>{TYPE_UI[t].label}</button>)}</div></div>
        {match && <div><div className="mb-1.5 text-xs text-mute">Ownership</div><div className="flex flex-wrap gap-1.5">{(['all', 'mine', 'enemy', 'neutral'] as const).map((o) => <button key={o} className="chip" aria-pressed={filters.owner === o} onClick={() => set({ owner: o })}>{{ all: 'All', mine: 'Mine', enemy: 'Rivals', neutral: 'Neutral' }[o]}</button>)}</div></div>}
        {active > 0 && <button className="justify-self-start text-sm text-sky-300" onClick={() => useGame.setState({ filters: { division: null, type: null, owner: 'all' } })}>Clear filters</button>}
      </div>}
    </div>
  );
}
