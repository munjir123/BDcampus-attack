import { Delaunay } from 'd3-delaunay';
import type { University } from '@campus/shared';
import country from '@geo/country.json';

type Pt = [number, number];
type Feature = { geometry: { type: string; coordinates: Pt[][] | Pt[][][] } };
const features = (country as unknown as { features: Feature[] }).features;
export const countryRings: Pt[][] = features.flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates as Pt[][]] : (f.geometry.coordinates as Pt[][][])).map((p) => p[0]));

/** Sutherland–Hodgman clip of `subject` by a convex polygon. Voronoi cells are always convex. */
function clip(subject: Pt[], cell: Pt[]): Pt[] {
  let out = subject;
  for (let i = 0; i < cell.length - 1 && out.length; i++) {
    const [ax, ay] = cell[i], [bx, by] = cell[i + 1], input = out;
    const side = (p: Pt) => (bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax);
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j], q = input[(j + 1) % input.length], sp = side(p), sq = side(q);
      if (sp >= 0) out.push(p);
      if (sp >= 0 !== sq >= 0) { const t = sp / (sp - sq); out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
    }
  }
  return out;
}

/** Each campus rules the land nearest to it, cut to the real coastline and border. Returned as Leaflet [lat, lng] rings. */
export function buildTerritories(unis: University[]): Map<string, [number, number][][]> {
  const k = Math.cos((23.7 * Math.PI) / 180), box: [number, number, number, number] = [87 * k, 20, 93.5 * k, 27.2];
  const v = Delaunay.from(unis, (u) => u.lng * k, (u) => u.lat).voronoi(box);
  const rings = countryRings.map((r) => r.slice(0, -1).map(([x, y]): Pt => [x * k, y]));
  const boxes = rings.map((r) => r.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [1e9, 1e9, -1e9, -1e9]));
  return new Map(unis.map((u, i) => {
    let cell = v.cellPolygon(i) as Pt[];
    const area = cell.slice(1).reduce((a, p, j) => a + cell[j][0] * p[1] - p[0] * cell[j][1], 0);
    if (area < 0) cell = [...cell].reverse();
    const cb = cell.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [1e9, 1e9, -1e9, -1e9]);
    const parts = rings.filter((_, r) => boxes[r][0] <= cb[2] && boxes[r][2] >= cb[0] && boxes[r][1] <= cb[3] && boxes[r][3] >= cb[1]).map((r) => clip(r, cell)).filter((r) => r.length > 2);
    return [u.id, parts.map((r) => r.map(([x, y]): [number, number] => [y, x / k]))];
  }));
}
