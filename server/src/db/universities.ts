import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { University } from '@campus/shared';
import { SERVER_ROOT } from '../lib/paths';

/** Parses the seed CSV. Fields never contain commas, so no quoting rules are needed. */
export function loadSeedUniversities(): University[] {
  const [head, ...rows] = readFileSync(resolve(SERVER_ROOT, 'data/universities.csv'), 'utf8').trim().split(/\r?\n/);
  const cols = head.split(',');
  return rows.map((r) => {
    const v = r.split(',');
    if (v.length !== cols.length) throw new Error(`Bad row in universities.csv: ${r}`);
    const o = Object.fromEntries(cols.map((c, i) => [c, v[i]]));
    return { ...o, lat: Number(o.lat), lng: Number(o.lng), scale: Number(o.scale), active: true } as unknown as University;
  });
}
