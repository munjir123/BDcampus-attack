import L from 'leaflet';
import { useEffect, useRef, useState } from 'react';
import { CloudOff, LocateFixed, Minus, Plus } from 'lucide-react';
import { DIVISION_BN, isImmune, maxHpOf, neighborsOf, type Division, type MatchView, type University } from '@campus/shared';
import divisionsGeo from '@geo/divisions.json';
import { TILES } from '../lib/edition';
import { clockNow, onBattle, select, useGame } from '../lib/store';
import { ownerColor, TYPE_UI } from '../lib/theme';
import { FxLayer } from './fx';
import { buildTerritories, countryRings } from './territory';

const BOUNDS = L.latLngBounds([20.55, 87.95], [26.68, 92.75]);
const DIV_CENTER: Record<Division, [number, number]> = { Dhaka: [23.35, 90.02], Chattogram: [22.72, 92.12], Rajshahi: [24.55, 89.4], Khulna: [22.35, 89.3], Sylhet: [24.55, 91.75], Barishal: [22.13, 90.3], Rangpur: [26.0, 88.75], Mymensingh: [25.02, 90.35] };
const TILE_URL = import.meta.env.VITE_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTR = import.meta.env.VITE_TILE_ATTRIBUTION || '© OpenStreetMap contributors';
/** Keeps the country clear of the search bar and attribution. */
const FIT = { paddingTopLeft: [6, 54] as [number, number], paddingBottomRight: [6, 18] as [number, number] };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

interface Layers { map: L.Map; terr: Map<string, L.Polygon>; markers: Map<string, { m: L.Marker; html: string }>; links: L.LayerGroup; clusters: L.LayerGroup; tiles: L.TileLayer; labels: L.LayerGroup; fx: FxLayer }

/** Ownership colour during a match; campus type colour while exploring. */
const tint = (u: University, m: MatchView | null) => (m ? ownerColor(m.campuses[u.id]?.owner) : TYPE_UI[u.type].color);

/** Campuses that pass the filters. Selected campuses always show. */
function visible(u: University, m: MatchView | null, f: ReturnType<typeof useGame.getState>['filters']) {
  if (f.division && u.division !== f.division) return false;
  if (f.type && u.type !== f.type) return false;
  if (m && f.owner !== 'all') {
    const o = m.campuses[u.id]?.owner;
    if (o === undefined) return false;
    return f.owner === 'neutral' ? o === null : f.owner === 'mine' ? o === m.slot : o !== null && o !== m.slot;
  }
  return true;
}

export function MapView() {
  const host = useRef<HTMLDivElement>(null), ref = useRef<Layers | null>(null);
  const [zoom, setZoom] = useState(7), [tilesDown, setTilesDown] = useState(false);
  const unis = useGame((s) => s.unis), match = useGame((s) => s.match), selected = useGame((s) => s.selected), filters = useGame((s) => s.filters);
  const focus = useGame((s) => s.focus), tilesOn = useGame((s) => s.settings.tiles) && TILES;

  // ---- create the map once
  useEffect(() => {
    const map = L.map(host.current!, { zoomControl: false, attributionControl: true, minZoom: 6, maxZoom: 17, zoomSnap: 0.1, zoomDelta: 1, wheelPxPerZoomLevel: 90, maxBounds: BOUNDS.pad(0.45), maxBoundsViscosity: 0.8 });
    map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>').addAttribution('Borders: <a href="https://www.geoboundaries.org">geoBoundaries</a> CC BY 4.0');
    map.fitBounds(BOUNDS, FIT);
    for (const [name, z] of [['land', 210], ['terr', 350], ['lines', 380], ['names', 390]] as const) { const p = map.createPane(name); p.style.zIndex = String(z); if (name !== 'terr') p.style.pointerEvents = 'none'; }
    L.polygon(countryRings.map((r) => r.map(([x, y]) => [y, x] as [number, number])), { pane: 'land', className: 'land', interactive: false, smoothFactor: 0.5 }).addTo(map);
    L.geoJSON(divisionsGeo as unknown as GeoJSON.GeoJsonObject, { pane: 'lines', interactive: false, style: { className: 'division-line', fill: false } }).addTo(map);
    // Territories are clipped to the coastline by an SVG clip path that reuses this outline, so it follows every zoom.
    const outline = L.polygon(countryRings.map((r) => r.map(([x, y]) => [y, x] as [number, number])), { pane: 'terr', interactive: false, stroke: false, fillOpacity: 0, smoothFactor: 0.5 }).addTo(map).getElement() as SVGPathElement;
    outline.id = 'land-outline';
    const clipPath = document.createElementNS('http://www.w3.org/2000/svg', 'clipPath'), use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    clipPath.id = 'land-clip'; use.setAttribute('href', '#land-outline'); clipPath.append(use);
    outline.ownerSVGElement!.prepend(clipPath); outline.parentElement!.setAttribute('clip-path', 'url(#land-clip)');
    const labels = L.layerGroup().addTo(map);
    for (const [d, c] of Object.entries(DIV_CENTER) as [Division, [number, number]][]) L.marker(c, { pane: 'names', interactive: false, keyboard: false, icon: L.divIcon({ className: 'division-name', html: `<span lang="bn">${DIVISION_BN[d]}</span>`, iconSize: [120, 40] }) }).addTo(labels);
    const tiles = L.tileLayer(TILE_URL, { attribution: TILE_ATTR, maxZoom: 19, className: 'osm' });
    let errors = 0;
    tiles.on('tileerror', () => { if (++errors >= 4) setTilesDown(true); }).on('tileload', () => { errors = 0; setTilesDown(false); });
    const fx = new FxLayer(map, (id) => { const u = useGame.getState().byId.get(id); return u ? [u.lat, u.lng] : null; }, (b) => {
      if (b.captured) { const el = ref.current?.terr.get(b.to)?.getElement(); el?.classList.remove('flood'); void el?.getBoundingClientRect(); el?.classList.add('flood'); }
      if (b.type === 'mega' && !useGame.getState().settings.reducedMotion) { const c = map.getContainer(); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake'); }
    });
    ref.current = { map, terr: new Map(), markers: new Map(), links: L.layerGroup().addTo(map), clusters: L.layerGroup().addTo(map), tiles, labels, fx };
    map.on('zoomend', () => setZoom(map.getZoom()));
    map.on('click', () => select(null));
    setZoom(map.getZoom());
    const off = onBattle((b) => fx.add(b));
    const ro = new ResizeObserver(() => map.invalidateSize({ animate: false })); ro.observe(host.current!);
    return () => { off(); ro.disconnect(); fx.destroy(); map.remove(); ref.current = null; };
  }, []);

  useEffect(() => { const l = ref.current!; if (tilesOn) l.tiles.addTo(l.map); else l.tiles.remove(); }, [tilesOn]);
  useEffect(() => { host.current!.classList.toggle('with-tiles', tilesOn && !tilesDown); }, [tilesOn, tilesDown]);

  // ---- territories
  useEffect(() => {
    const l = ref.current!;
    l.terr.forEach((p) => p.remove()); l.terr.clear();
    for (const [id, rings] of buildTerritories(unis)) {
      const p = L.polygon(rings.map((r) => [r]), { pane: 'terr', className: 'terr', smoothFactor: 0.4, weight: 1 }).addTo(l.map);
      p.on('click', (e) => { L.DomEvent.stop(e); select(id); });
      l.terr.set(id, p);
    }
  }, [unis]);

  const ownership = match ? match.uids.map((id) => match.campuses[id].owner ?? '-').join('') : '';
  useEffect(() => {
    const l = ref.current!;
    for (const u of unis) {
      const c = match?.campuses[u.id], inPlay = !match || !!c, owned = c && c.owner !== null, show = visible(u, match, filters), sel = selected === u.id;
      l.terr.get(u.id)?.setStyle({
        color: sel ? '#ffffff' : owned ? ownerColor(c.owner) : '#5f7bc0', weight: sel ? 2.5 : owned ? 1.4 : 0.7, opacity: !inPlay ? 0.12 : sel ? 0.95 : owned ? 0.85 : 0.35,
        fillColor: tint(u, match), fillOpacity: !inPlay ? 0.02 : !show ? 0.04 : owned ? 0.38 : sel ? 0.22 : 0.09,
      });
      if (sel) l.terr.get(u.id)?.bringToFront();
    }
  }, [unis, ownership, selected, filters, match?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- links between neighbouring campuses
  useEffect(() => {
    const l = ref.current!;
    l.links.clearLayers();
    if (!match) return;
    const at = (id: string): [number, number] => { const u = useGame.getState().byId.get(id)!; return [u.lat, u.lng]; };
    for (const [a, b] of match.edges) {
      const A = match.campuses[a].owner, B = match.campuses[b].owner, mine = A === match.slot || B === match.slot;
      const cls = A === B && A !== null ? 'own' : mine ? 'front' : 'idle', hot = selected === a || selected === b;
      const line = A === match.slot && B !== match.slot ? [at(a), at(b)] : [at(b), at(a)]; // the dashes flow outward from my campuses
      L.polyline(line, { pane: 'lines', interactive: false, className: `link ${cls} ${hot ? 'hot' : ''}`, color: cls === 'own' ? ownerColor(A) : cls === 'front' ? ownerColor(match.slot) : '#7f97d4' }).addTo(l.links);
    }
  }, [ownership, selected, match?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- markers with level of detail: campuses too close to draw apart share one badge until the player zooms in
  useEffect(() => {
    const l = ref.current!, { map } = l, clock = clockNow();
    const reach = new Set<string>();
    if (match) for (const id of match.uids) if (match.campuses[id].owner !== match.slot && neighborsOf(id, match.edges).some((n) => match.campuses[n].owner === match.slot)) reach.add(id);
    const list = unis.filter((u) => (!match || match.campuses[u.id]) && (u.id === selected || visible(u, match, filters)));
    const rank = (u: University) => (u.id === selected ? 1000 : 0) + (match?.campuses[u.id].homeOf === match?.slot && match ? 500 : 0) + (match && match.campuses[u.id].homeOf !== null ? 100 : 0) + (match && match.campuses[u.id].owner === match.slot ? 20 : 0) + u.scale * 10;
    const px = new Map(list.map((u) => [u.id, map.project([u.lat, u.lng], zoom)]));
    const gap = zoom < 8 ? 27 : zoom < 11 ? 30 : zoom < 13 ? 25 : 20;
    const groups: { lead: University; all: University[] }[] = [];
    for (const u of [...list].sort((a, b) => rank(b) - rank(a))) {
      const p = px.get(u.id)!;
      const g = zoom >= 14.5 ? undefined : groups.find((x) => x.lead.id !== selected && px.get(x.lead.id)!.distanceTo(p) < gap);
      if (g && u.id !== selected) g.all.push(u); else groups.push({ lead: u, all: [u] });
    }
    const keep = new Set<string>();
    l.clusters.clearLayers();
    for (const { lead, all } of groups) {
      if (all.length > 1) {
        const counts = new Map<string, number>();
        for (const u of all) { const o = tint(u, match); counts.set(o, (counts.get(o) ?? 0) + 1); }
        const places = new Map<string, number>();
        for (const u of all) places.set(u.district, (places.get(u.district) ?? 0) + 1);
        const place = [...places].sort((a, b) => b[1] - a[1])[0][0];
        let acc = 0;
        const ring = [...counts].sort((a, b) => b[1] - a[1]).map(([o, n]) => { const s = acc; acc += (n / all.length) * 100; return `${o} ${s}% ${acc}%`; }).join(',');
        const hot = all.some((u) => reach.has(u.id)), size = 30 + Math.min(16, all.length);
        const mk = L.marker([lead.lat, lead.lng], { title: all.map((u) => u.short).join(', '), alt: `${all.length} campuses near ${lead.short}`, zIndexOffset: 200, icon: L.divIcon({ className: '', iconSize: [size, size], html: `<div class="cluster ${hot ? 'hot' : ''}" style="--ring:conic-gradient(${ring})"><b>${all.length}</b></div><em class="cluster-tag">${esc(zoom < 10.5 ? place : `${lead.short} +${all.length - 1}`)}</em>` }) });
        mk.on('click', () => map.flyToBounds(L.latLngBounds(all.map((u) => [u.lat, u.lng])).pad(0.3), { duration: 0.7, maxZoom: Math.max(zoom + 2, 12) }));
        l.clusters.addLayer(mk);
        continue;
      }
      keep.add(lead.id);
      const c = match?.campuses[lead.id], hp = c && match ? Math.round((c.hp / maxHpOf(c, lead, match.config)) * 20) * 5 : 100;
      const flags = [
        `t-${lead.type}`, `s${lead.scale}`, lead.id === selected && 'sel', c && c.owner !== null && 'owned', reach.has(lead.id) && 'reach', c?.homeOf !== null && c?.homeOf === c?.owner && c && 'home',
        c && match && (isImmune(c, clock, match.config) ? 'immune' : c.def.length ? 'guarded' : ''), c && clock - c.lastHit < 5 && c.lastHit > 0 && 'alert', zoom >= 8.5 || lead.scale === 3 || lead.id === selected || c?.owner != null ? 'named' : '',
      ].filter(Boolean).join(' ');
      const html = `<div class="mk ${flags}" style="--c:${tint(lead, match)};--hp:${hp}%"><i></i><b>${esc(lead.short)}</b></div>`;
      const old = l.markers.get(lead.id);
      if (!old) {
        const m = L.marker([lead.lat, lead.lng], { icon: L.divIcon({ className: '', iconSize: [34, 34], html }), alt: lead.name, title: lead.name, riseOnHover: true }).addTo(map);
        m.on('click', () => select(lead.id));
        l.markers.set(lead.id, { m, html });
      } else if (old.html !== html) {
        old.html = html;
        const el = old.m.getElement();
        if (el) el.innerHTML = html;
        old.m.options.icon = L.divIcon({ className: '', iconSize: [34, 34], html });
      }
      l.markers.get(lead.id)!.m.setLatLng([lead.lat, lead.lng]).setZIndexOffset(lead.id === selected ? 900 : c?.owner != null ? 300 : 0);
    }
    for (const [id, { m }] of l.markers) if (!keep.has(id)) { m.remove(); l.markers.delete(id); }
    if (zoom >= 9) l.labels.remove(); else l.labels.addTo(map);
  }, [unis, match, selected, filters, zoom]);

  // ---- camera
  useEffect(() => {
    if (!focus.n) return;
    const { map } = ref.current!, u = focus.uid ? useGame.getState().byId.get(focus.uid) : null;
    if (!u) map.flyToBounds(BOUNDS, { ...FIT, duration: 0.9 });
    else {
      const m = useGame.getState().match, near = m ? neighborsOf(u.id, m.edges).map((id) => useGame.getState().byId.get(id)!) : [];
      map.flyToBounds(L.latLngBounds([u, ...near].map((x) => [x.lat, x.lng])).pad(0.5), { duration: 1, maxZoom: near.length ? 14 : 12, ...(innerWidth < 768 && useGame.getState().selected ? { paddingTopLeft: [10, 60], paddingBottomRight: [60, map.getSize().y * 0.54] } : {}) });
    }
  }, [focus]);
  useEffect(() => {
    if (!filters.division || !ref.current) return;
    ref.current.map.flyToBounds(L.latLngBounds(unis.filter((u) => u.division === filters.division).map((u) => [u.lat, u.lng])).pad(0.25), { duration: 0.9 });
  }, [filters.division, unis]);

  const btn = 'glass grid size-10 place-items-center text-sky-100 hover:text-white hover:border-electric';
  return (
    <div className="absolute inset-0">
      <div ref={host} className="isolate z-0 size-full" aria-label="Map of Bangladesh's universities" />
      <div className="map-controls absolute right-3 z-[500] flex flex-col gap-1.5">
        <button className={btn} aria-label="Zoom in" onClick={() => ref.current!.map.zoomIn()}><Plus size={18} /></button>
        <button className={btn} aria-label="Zoom out" onClick={() => ref.current!.map.zoomOut()}><Minus size={18} /></button>
        <button className={btn} aria-label="Show all of Bangladesh" title="Show all of Bangladesh" onClick={() => useGame.setState((s) => ({ focus: { uid: null, n: s.focus.n + 1 } }))}><LocateFixed size={18} /></button>
        {tilesOn && tilesDown && <span className="glass grid size-10 place-items-center text-amber-300" title="Street map tiles are unreachable. Showing the built-in map."><CloudOff size={17} /></span>}
      </div>
    </div>
  );
}
