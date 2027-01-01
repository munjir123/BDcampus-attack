import { randomInt } from 'node:crypto';
import { DEFAULT_CONFIG, type GameConfig, type University } from '@campus/shared';
import type { Database } from '../db';
import type { World } from '../engine/state';

/** In-memory copy of admin-editable reference data, refreshed whenever an admin saves a change. */
export class GameStore {
  universities: University[] = [];
  config: GameConfig = structuredClone(DEFAULT_CONFIG);
  /** Includes inactive campuses: matches already running may still contain them. */
  world: World = { unis: new Map(), rng: () => randomInt(0, 2 ** 32) / 2 ** 32, now: () => Date.now() };
  constructor(private db: Database) {}

  async load() {
    this.universities = await this.db.query<University>('SELECT id,name,short,type,division,district,locality,lat,lng,scale,aka,active FROM universities ORDER BY scale DESC, name');
    this.world.unis = new Map(this.universities.map((u) => [u.id, u]));
    const rows = await this.db.query<{ key: string; value: Record<string, object> }>('SELECT key, value FROM game_config');
    const cfg = structuredClone(DEFAULT_CONFIG) as unknown as Record<string, Record<string, object>>;
    for (const r of rows) {
      if (r.key === 'economy') cfg.economy = { ...cfg.economy, ...r.value };
      else if (cfg[r.key]) for (const id of Object.keys(r.value)) if (cfg[r.key][id]) cfg[r.key][id] = { ...cfg[r.key][id], ...r.value[id] };
    }
    this.config = cfg as unknown as GameConfig;
  }
}
