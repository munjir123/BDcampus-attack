import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError, type ZodType } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export const wrap = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler => (req, res, next) => {
  fn(req, res).then((v) => { if (!res.headersSent) res.json(v ?? { ok: true }); }).catch(next);
};
export const parse = <T>(schema: ZodType<T>, v: unknown): T => schema.parse(v ?? {});

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return void res.status(err.status).json({ error: err.message, code: err.code });
  if (err instanceof ZodError) {
    const i = err.issues[0];
    return void res.status(400).json({ error: i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message, code: 'invalid' });
  }
  const status = (err as { status?: number }).status;
  if (status && status < 500) return void res.status(status).json({ error: 'Bad request', code: 'bad_request' });
  console.error('[http]', err);
  res.status(500).json({ error: 'Something went wrong on the server. Try again.', code: 'server' });
}
