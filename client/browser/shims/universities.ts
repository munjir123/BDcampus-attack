import csv from '../../../server/data/universities.csv?raw';
import { parseUniversities } from '../../../server/src/db/core';
export const loadSeedUniversities = () => parseUniversities(csv);
