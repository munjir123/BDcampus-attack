import type { Profile } from '@campus/shared';

export class ApiError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }

let token: string | null = null;
let refreshing: Promise<Profile | null> | null = null;
export const getToken = () => token;
export const setToken = (t: string | null) => { token = t; };

async function raw(method: string, path: string, body?: unknown) {
  let r: Response;
  try {
    r = await fetch(`/api${path}`, { method, credentials: 'include', headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw new ApiError(0, 'offline', 'Cannot reach the game server. Check your connection.'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, data.code ?? 'error', data.error ?? 'The server did not answer. Try again.');
  return data;
}

/** Renews the access token from the httpOnly cookie. Parallel callers share one request. */
export function refresh(): Promise<Profile | null> {
  refreshing ??= raw('POST', '/auth/refresh', {}).then((d) => { token = d.token; return d.profile as Profile; }, (e) => { if (e.status === 0 || e.status >= 500) throw e; token = null; return null; }).finally(() => { refreshing = null; });
  return refreshing;
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  try { return await raw(method, path, body); }
  catch (e) {
    if (e instanceof ApiError && e.status === 401 && e.code === 'unauthenticated' && token && (await refresh())) return raw(method, path, body);
    throw e;
  }
}
export const get = <T,>(p: string) => api<T>('GET', p);
export const post = <T,>(p: string, b: unknown = {}) => api<T>('POST', p, b);
