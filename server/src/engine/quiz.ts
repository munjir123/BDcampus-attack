import { DIVISIONS, QUIZ_MS, type University } from '@campus/shared';
import type { Quiz, Rng } from './state';

const pick = <T>(a: readonly T[], rng: Rng) => a[Math.floor(rng() * a.length)];
const shuffle = <T>(a: T[], rng: Rng) => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const others = <T>(pool: T[], not: T, n: number, rng: Rng) => shuffle([...new Set(pool)].filter((x) => x !== not), rng).slice(0, n);

/** Surprise Mission challenges come from the live university database, so new campuses join the pool. */
export function makeQuiz(all: University[], slot: number, from: string, target: string, now: number, rng: Rng): Quiz {
  const unis = all.filter((u) => u.active);
  const u = pick(unis, rng);
  let prompt: string, right: string, wrong: string[];
  const kind = Math.floor(rng() * 4);
  if (kind === 0) {
    prompt = `Which district is ${u.name} in?`; right = u.district; wrong = others(unis.map((x) => x.district), right, 3, rng);
  } else if (kind === 1) {
    prompt = `${u.name} belongs to which division?`; right = u.division; wrong = others<string>([...DIVISIONS], right, 3, rng);
  } else if (kind === 2) {
    prompt = `Which university is known as ${u.short}?`; right = u.name; wrong = others(unis.map((x) => x.name), right, 3, rng);
  } else {
    const d = pick(DIVISIONS, rng);
    const inside = unis.filter((x) => x.division === d);
    const r = pick(inside.length ? inside : unis, rng);
    prompt = `Which of these campuses is in ${r.division} Division?`; right = r.name;
    wrong = others(unis.filter((x) => x.division !== r.division).map((x) => x.name), right, 3, rng);
  }
  const options = shuffle([right, ...wrong], rng);
  return { id: `q${now.toString(36)}${Math.floor(rng() * 1e9).toString(36)}`, slot, from, target, prompt, options, answer: options.indexOf(right), expiresAt: now + QUIZ_MS };
}
