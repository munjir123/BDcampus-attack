/** One player per browser: there is nobody to limit. */
export const rateLimit = () => (_req: unknown, _res: unknown, next: () => void) => next();
