/* Builds the browser edition: the whole game as static files, with no server. See docs/ARCHITECTURE.md. */
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { defineConfig, normalizePath, type Plugin } from 'vite';

const at = (p: string) => normalizePath(resolve(import.meta.dirname, p));
const pg = resolve(dirname(createRequire(import.meta.url).resolve('@electric-sql/pglite')));
const size = (f: string) => statSync(resolve(pg, f)).size;
/** PostgreSQL's support files as JSON, because many static hosts refuse or never compress the package's .data type. */
const pgFiles = JSON.stringify({ source: '@electric-sql/pglite/dist/pglite.data', encoding: 'base64', data: readFileSync(resolve(pg, 'pglite.data')).toString('base64') });
const FILES_ID = 'virtual:postgres-files';
const files: Plugin = {
  name: 'postgres-files',
  resolveId: (id) => (id === FILES_ID ? `\0${FILES_ID}` : null),
  load(id) {
    if (id !== `\0${FILES_ID}`) return null;
    if (this.meta.watchMode) return `export default '/postgres-files.json';`;
    return `export default import.meta.ROLLUP_FILE_URL_${this.emitFile({ type: 'asset', name: 'postgres-files.json', source: pgFiles })};`;
  },
  // PGlite also refers to its own copy, which is never fetched because the JSON above is passed in.
  generateBundle(_o, bundle) { for (const f of Object.keys(bundle)) if (f.endsWith('.data')) delete bundle[f]; },
  configureServer(s) { s.middlewares.use('/postgres-files.json', (_q, r) => { r.setHeader('content-type', 'application/json'); r.end(pgFiles); }); },
};
/** Project files that are replaced by their browser counterpart. */
const SWAP: Record<string, string> = { [at('src/lib/transport.ts')]: at('browser/transport.ts'), [at('../server/src/lib/env.ts')]: at('browser/shims/env.ts'), [at('../server/src/db/universities.ts')]: at('browser/shims/universities.ts') };
const swap: Plugin = { name: 'browser-edition', enforce: 'pre', async resolveId(source, importer) { if (!source.startsWith('.') || !importer) return null; const r = await this.resolve(source, importer, { skipSelf: true }); return r && SWAP[normalizePath(r.id)] ? SWAP[normalizePath(r.id)] : null; } };

export default defineConfig({
  base: './', envDir: '..',
  plugins: [swap, files, react(), tailwindcss()],
  define: { 'import.meta.env.VITE_EDITION': '"browser"', __PG_SIZES__: JSON.stringify({ wasm: size('pglite.wasm'), init: size('initdb.wasm'), data: pgFiles.length }) },
  resolve: { alias: [
    { find: '@campus/shared', replacement: at('../shared/src/index.ts') }, { find: '@geo', replacement: at('../shared/geo') }, { find: 'socket.io-client', replacement: at('browser/shims/io.ts') },
    { find: /^express$/, replacement: at('browser/shims/express.ts') }, { find: 'express-rate-limit', replacement: at('browser/shims/express-rate-limit.ts') }, { find: 'jsonwebtoken', replacement: at('browser/shims/jsonwebtoken.ts') },
    { find: 'bcryptjs', replacement: at('browser/shims/bcryptjs.ts') }, { find: 'node:crypto', replacement: at('browser/shims/crypto.ts') }, { find: /^@electric-sql\/pglite\/dist\//, replacement: `${normalizePath(pg)}/` },
  ] },
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  server: { port: 5174 },
  build: { outDir: 'dist-browser', emptyOutDir: true, chunkSizeWarningLimit: 2500, assetsInlineLimit: 0 },
});
