import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SERVER_ROOT } from '../lib/paths';
import { parseUniversities } from './core';

export const loadSeedUniversities = () => parseUniversities(readFileSync(resolve(SERVER_ROOT, 'data/universities.csv'), 'utf8'));
