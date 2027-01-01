/* The few parts of Express the route files use: routers, path parameters, middleware and JSON replies. */
/* eslint-disable @typescript-eslint/no-explicit-any */
type Next = (err?: unknown) => void;
type Handler = (req: any, res: any, next: Next) => void;
interface Layer { method: string | null; test: RegExp | null; keys: string[]; fns: Handler[] }

export function Router() {
  const layers: Layer[] = [];
  const add = (method: string) => (path: string, ...fns: Handler[]) => {
    const keys: string[] = [], source = path.replace(/:(\w+)/g, (_m, k: string) => { keys.push(k); return '([^/]+)'; });
    layers.push({ method, test: new RegExp(`^${source}/?$`), keys, fns });
  };
  return { layers, use: (...fns: Handler[]) => { layers.push({ method: null, test: null, keys: [], fns }); }, get: add('GET'), post: add('POST'), put: add('PUT'), patch: add('PATCH'), delete: add('DELETE') };
}
export type BrowserRouter = ReturnType<typeof Router>;

export interface Reply { status: number; body: unknown }
/** Runs a request through a router. Resolves null when nothing matched. */
export function dispatch(router: BrowserRouter, method: string, path: string, req: Record<string, unknown>, cookies: { set(k: string, v: string): void; clear(k: string): void }, onError: (err: unknown, req: any, res: any, next: Next) => void): Promise<Reply | null> {
  return new Promise((done) => {
    const steps: { fn: Handler; params?: Record<string, string> }[] = [];
    for (const l of router.layers) {
      const m = l.test ? (l.method === method ? l.test.exec(path) : null) : true;
      if (!m) continue;
      const params = m === true ? undefined : Object.fromEntries(l.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      l.fns.forEach((fn) => steps.push({ fn, params }));
    }
    let status = 200;
    const res = {
      headersSent: false, status(s: number) { status = s; return res; },
      json(body: unknown) { res.headersSent = true; done({ status, body: JSON.parse(JSON.stringify(body)) }); return res; },
      cookie(k: string, v: string) { cookies.set(k, v); return res; }, clearCookie(k: string) { cookies.clear(k); return res; },
    };
    const next: Next = (err) => {
      if (err) return onError(err, req, res, () => undefined);
      const s = steps.shift();
      if (!s) return done(null);
      if (s.params) req.params = s.params;
      try { s.fn(req, res, next); } catch (e) { next(e); }
    };
    next();
  });
}
