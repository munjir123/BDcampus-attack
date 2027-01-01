import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Server package root, whether running from src/ (tsx) or the bundled dist/. */
function find(): string {
  let d = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(resolve(d, 'data/universities.csv'))) { const up = dirname(d); if (up === d) throw new Error('server root not found'); d = up; }
  return d;
}
export const SERVER_ROOT = find();
