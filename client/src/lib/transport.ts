/* How requests reach the game server. The browser edition replaces this file with client/browser/transport.ts. */
export async function request(method: string, path: string, body: unknown, token: string | null): Promise<{ status: number; data: any }> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const r = await fetch(`/api${path}`, { method, credentials: 'include', headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
export const watchProgress = (_f: (pct: number) => void) => undefined;
export const saves = true;
