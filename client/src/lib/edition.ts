/** True in the version that runs entirely inside the page, with no server and no other players. */
export const BROWSER = import.meta.env.VITE_EDITION === 'browser';
/** Street map tiles. Set VITE_TILE_URL=none where the host blocks outside images: the built-in map is used alone. */
export const TILES = import.meta.env.VITE_TILE_URL !== 'none';
