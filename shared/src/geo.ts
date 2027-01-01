import type { Scope, University } from './types';

type Pt = Pick<University, 'id' | 'lat' | 'lng'>;
const project = (p: Pt) => ({ id: p.id, x: p.lng * Math.cos((23.7 * Math.PI) / 180), y: p.lat });
export const distanceKm = (a: Pt, b: Pt) => {
  const A = project(a), B = project(b);
  return Math.hypot(A.x - B.x, A.y - B.y) * 111.2;
};

/**
 * Campus network as a Gabriel graph: two campuses are linked when no third campus lies inside the circle
 * whose diameter joins them. It always yields one connected network, needs no hand-written
 * adjacency list, and adapts when an admin adds or moves a campus.
 */
export function buildEdges(unis: Pt[]): [string, string][] {
  const p = unis.map(project), edges: [string, string][] = [];
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
    const cx = (p[i].x + p[j].x) / 2, cy = (p[i].y + p[j].y) / 2;
    const r2 = ((p[i].x - p[j].x) ** 2 + (p[i].y - p[j].y) ** 2) / 4;
    let ok = true;
    for (let k = 0; k < p.length && ok; k++) {
      if (k === i || k === j) continue;
      if ((p[k].x - cx) ** 2 + (p[k].y - cy) ** 2 < r2 - 1e-12) ok = false;
    }
    if (ok) edges.push([p[i].id, p[j].id]);
  }
  return edges;
}

export const MIN_BATTLEFIELD = 12;

/**
 * Campuses that take part in a match. Small divisions are topped up with the nearest campuses
 * across the border ("frontier"); only campuses inside the division count toward the objective.
 */
export function scopeCampuses(all: University[], scope: Scope): { uids: string[]; objective: string[] } {
  const live = all.filter((u) => u.active);
  if (scope.kind === 'all') return { uids: live.map((u) => u.id), objective: live.map((u) => u.id) };
  if (scope.kind === 'major') {
    const pick = live.filter((u) => u.scale >= 2 || u.type === 'public');
    return { uids: pick.map((u) => u.id), objective: pick.map((u) => u.id) };
  }
  const inside = live.filter((u) => u.division === scope.division);
  const frontier = live
    .filter((u) => u.division !== scope.division)
    .map((u) => ({ u, d: Math.min(...inside.map((i) => distanceKm(i, u))) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, Math.max(0, MIN_BATTLEFIELD - inside.length))
    .map((x) => x.u);
  return { uids: [...inside, ...frontier].map((u) => u.id), objective: inside.map((u) => u.id) };
}

type Ring = [number, number][];
const inRing = (x: number, y: number, ring: Ring) => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) c = !c;
  }
  return c;
};
export const inGeometry = (lng: number, lat: number, g: { type: string; coordinates: unknown }) =>
  ((g.type === 'Polygon' ? [g.coordinates] : g.coordinates) as Ring[][]).some((poly) => inRing(lng, lat, poly[0]) && !poly.slice(1).some((h) => inRing(lng, lat, h)));
