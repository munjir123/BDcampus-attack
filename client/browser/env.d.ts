/// <reference types="vite/client" />
declare const __PG_SIZES__: { wasm: number; init: number; data: number };
declare module 'virtual:postgres-files' { const url: string; export default url; }
