// Pure geometry on map units, shared by the app and the build scripts (no browser or build globals).

/** A district outline: one or more rings of [x, y] map units. */
export type Outline = { name: string; rings: [number, number][][] };

/** Map units to game coordinates (README: x = (gx + 16384) / 32, y = (16384 - gy) / 32). */
export const toGame = (x: number, y: number) => ({ gx: Math.round(x * 32 - 16384), gy: Math.round(16384 - y * 32) });

/** The district whose outline contains the point, by ray casting; undefined outside all of them. */
export function districtAt(x: number, y: number, districts: Outline[]): string | undefined {
  const inside = (ring: [number, number][]) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  return districts.find((d) => d.rings.some(inside))?.name;
}


/** A closed ring of `n` points around (x, y) at radius r, in map units: a search area drawn as a polygon. */
export const circle = (x: number, y: number, r: number, n = 48): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = (2 * Math.PI * (i % n)) / n;
    return [x + r * Math.cos(a), y + r * Math.sin(a)];
  });
