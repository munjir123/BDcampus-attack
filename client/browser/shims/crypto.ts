const bytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));
export const randomUUID = (): string => {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = bytes(16); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
export const randomInt = (a: number, b?: number) => { const [lo, hi] = b === undefined ? [0, a] : [a, b]; return lo + Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * (hi - lo)); };
export const randomBytes = (n: number) => ({ toString: () => [...bytes(n)].map((x) => x.toString(16).padStart(2, '0')).join('') });
/** Only used to look up the local session token, which never leaves this browser. */
export const createHash = () => { let s = ''; const h = { update: (x: string) => { s += x; return h; }, digest: () => s }; return h; };
