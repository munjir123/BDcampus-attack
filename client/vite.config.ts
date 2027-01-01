import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const dir = (p: string) => new URL(p, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const target = `http://localhost:${process.env.PORT ?? 4000}`;
export default defineConfig({
  envDir: '..',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@campus/shared': dir('../shared/src/index.ts'), '@geo': dir('../shared/geo') } },
  server: { port: 5173, proxy: { '/api': target, '/socket.io': { target, ws: true } } },
  build: { chunkSizeWarningLimit: 900 },
});
