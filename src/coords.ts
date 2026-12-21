// Map units (the 1024-unit square the data and tiles use) to MapLibre's Web Mercator and back.
// MapLibre won't zoom out past its world, so the square sits inside a world WORLD units wide, at OFFSET
// on both axes. OFFSET is a multiple of 1024 so the coarser tile levels (-1, -2) still line up.
export const WORLD = 8192;
export const OFFSET = 3072;
/** The map units the base map tiles cover; the rest of the 1024-unit square is never drawn. */
export const TILES = { minX: 160, minY: 160, maxX: 832, maxY: 800 };

/** Leaflet zoom L (1024 units in 1024 * 2^L px) to MapLibre zoom z (WORLD units in 512 * 2^z px). */
export const ZOOM_SHIFT = Math.log2(WORLD / 512);
export const toMapZoom = (leafletZoom: number) => leafletZoom + ZOOM_SHIFT;
export const toLeafletZoom = (mapZoom: number) => mapZoom - ZOOM_SHIFT;

export type LngLat = { lng: number; lat: number };

export function unitsToLngLat(x: number, y: number): LngLat {
  const mx = (x + OFFSET) / WORLD,
    my = (y + OFFSET) / WORLD;
  return { lng: mx * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * my))) * 180) / Math.PI };
}

export function lngLatToUnits({ lng, lat }: LngLat): { x: number; y: number } {
  const mx = (lng + 180) / 360;
  const s = Math.sin((lat * Math.PI) / 180);
  const my = 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
  return { x: mx * WORLD - OFFSET, y: my * WORLD - OFFSET };
}

/**
 * The file for a MapLibre tile request, with tileSize 512: level t = z covers WORLD in 2^t tiles, which is
 * folder level f = t - 5 (256 / 2^f units a tile). Levels below 0 live in tiles-low/ (scripts/build-low-tiles.ts).
 */
export function tilePath(style: string, z: number, x: number, y: number): string {
  const f = z - 5,
    shift = (OFFSET / 1024) * 4 * 2 ** f;
  const tx = x - shift,
    ty = y - shift;
  // The in-game tiles (gtadb.org) are JPEG; this project's own drawings are WebP.
  return `${f < 0 ? "tiles-low" : "tiles"}/${style}/${f}/${f},${ty},${tx}.${style === "game" ? "jpg" : "webp"}`;
}
