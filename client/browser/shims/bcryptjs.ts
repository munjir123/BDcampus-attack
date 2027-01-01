/* The browser edition has no passwords: each commander gets a random one that is never used again. */
const hash = (s: string) => `local:${s}`;
export default { hash: async (s: string) => hash(s), hashSync: hash, compare: async (s: string, h: string) => hash(s) === h };
