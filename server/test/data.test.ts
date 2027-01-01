import { describe, expect, it } from 'vitest';
import { buildEdges, CAMPAIGN, DIVISIONS, inGeometry, scopeCampuses } from '@campus/shared';
import districts from '../../shared/geo/districts.json' with { type: 'json' };
import { loadSeedUniversities } from '../src/db/universities';

const unis = loadSeedUniversities();
describe('university dataset', () => {
  it('covers all eight divisions with unique ids and short names', () => {
    expect(new Set(unis.map((u) => u.division))).toEqual(new Set(DIVISIONS));
    expect(new Set(unis.map((u) => u.id)).size).toBe(unis.length);
    expect(new Set(unis.map((u) => u.short)).size).toBe(unis.length);
    expect(unis.length).toBeGreaterThan(130);
  });
  it('places every campus inside its stated district', () => {
    const fs = (districts as never as { features: { properties: { name: string; division: string }; geometry: { type: string; coordinates: unknown } }[] }).features;
    expect(fs).toHaveLength(64);
    const wrong = unis.filter((u) => { const f = fs.find((x) => inGeometry(u.lng, u.lat, x.geometry)); return f?.properties.name !== u.district || f.properties.division !== u.division; });
    expect(wrong.map((u) => u.id)).toEqual([]);
  });
  it('links every battlefield into one connected network', () => {
    const scopes = [{ kind: 'all' as const }, { kind: 'major' as const }, ...CAMPAIGN.map((c) => c.scope), ...DIVISIONS.map((division) => ({ kind: 'division' as const, division }))];
    for (const s of scopes) {
      const { uids, objective } = scopeCampuses(unis, s);
      expect(uids.length).toBeGreaterThanOrEqual(12);
      expect(objective.length).toBeGreaterThanOrEqual(5);
      const edges = buildEdges(uids.map((id) => unis.find((u) => u.id === id)!));
      const seen = new Set([uids[0]]), q = [uids[0]];
      while (q.length) { const c = q.pop()!; for (const [a, b] of edges) { const n = a === c ? b : b === c ? a : null; if (n && !seen.has(n)) { seen.add(n); q.push(n); } } }
      expect(seen.size).toBe(uids.length);
    }
  });
});
