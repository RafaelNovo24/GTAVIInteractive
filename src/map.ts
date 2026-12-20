// The map itself: MapLibre GL, drawn on the GPU and driven imperatively. The Solid UI talks to it
// through the controller createMap() returns; nothing in here knows about Solid.
import {
  AttributionControl,
  GeoJSONSource,
  LngLat,
  LngLatBounds,
  Map as GLMap,
  Marker,
  NavigationControl,
  Popup,
  setWorkerUrl,
} from "maplibre-gl";
import type {
  ControlPosition,
  ExpressionSpecification,
  MapGeoJSONFeature,
  PointLike,
  RasterTileSource,
  StyleSpecification,
} from "maplibre-gl";
import type * as GeoJSON from "geojson";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import type { Data, Item } from "./data";
import type { Filters, View } from "./url";
import { copy } from "./copy";
import { LICENSE_URL, REPO_URL } from "./repo";
import { splitChallenge, splitFacts } from "./facts";
import { dir, t } from "./i18n";
import { circle } from "./geo";
import { lngLatToUnits, TILES, tilePath, toLeafletZoom, toMapZoom, unitsToLngLat } from "./coords";
import {
  districtAt,
  missingLocationUrl,
  realWorldMapUrl,
  streetViewUrl,
  realWorldUrl,
  screenshotUrl,
  toGame,
  wrongLocationUrl,
} from "./report";

// Vite doesn't follow MapLibre's own worker lookup, so hand it the bundled file.
setWorkerUrl(workerUrl);

export type MapOptions = {
  el: HTMLElement;
  data: Data;
  filters: Filters;
  view?: View;
  embed: boolean;
  isFound(id: string): boolean;
  toggleFound(id: string): boolean;
  onMove(): void;
  openPanel(): void;
  /** A location's popup opened (its id) or the popup closed (undefined). */
  onOpen(id: string | undefined): void;
  /** A district outline or name was clicked. */
  onDistrict(name: string): void;
  /** Room the panel takes on its side (left, or right in a right-to-left language), so fitted views centre in the space beside it. */
  panelWidth(): number;
  /** Whether a location is a step of the guide being followed. */
  inGuide(id: string): boolean;
  /** The popup's Next step button, given the popup's location: go to the next step to do. */
  guideNext(id: string): void;
  /** What a map click is for while a guide is being made: a pin to add, a spot for a note, or nothing. */
  picking(): "pin" | "point" | undefined;
  onPickPin(id: string): void;
  /** A spot for a note, in map units. */
  onPickPoint(x: number, y: number): void;
};
/** A step of the followed guide, as the map draws it. Removed steps are left out. */
export type GuideMark = {
  n: number;
  x: number;
  y: number;
  state: "done" | "todo" | "current" | "removed";
  id?: string;
  note?: string;
};
export type MapController = Awaited<ReturnType<typeof createMap>>;

// Right to left, the panel sits on the right and the map's controls swap sides with it.
const panelSide = dir === "rtl" ? "right" : "left";
const mirror = (p: ControlPosition) =>
  dir === "rtl" ? (p.replace(/left|right/, (s) => (s === "left" ? "right" : "left")) as ControlPosition) : p;

const esc = (s: string | null | undefined) =>
  (s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const BASE = location.origin + location.pathname;
// A pull request's preview (/pr-preview/pr-N/) leaves out the tiles and screenshots to stay small on
// gh-pages (.github/workflows/pages.yml), and reads the live site's instead.
const ASSETS = BASE.replace(/pr-preview\/pr-\d+\/.*$/, "");
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)").matches;
const IOS =
  /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

// Tiles exist for map units 160..832 (x) and 160..800 (y). Zooms below are Leaflet's (coords.ts converts).
const PAN_PAD = 0.3; // how far past the tiles the view may go, as a share of their size
const CLUSTER_BELOW = 3; // clusters below this zoom (whole levels only: MapLibre clusters per level)
const CLUSTER_RADIUS = 40; // px
const PIN_GROWS_AT = 3; // pins step from radius 10 to 12 here
const DISTRICT_FILL_UNTIL = 3; // districts are clickable areas below this zoom
const FOUND_FILL = "#56627A";
const STEP_FILL = { todo: "#0F1D30", current: "#F2D7A6", done: "#3FE0D0" };

type Sprite = HTMLCanvasElement & { w: number; h: number; ax: number; ay: number };
type XY = [number, number];

const lngLat = (x: number, y: number): XY => {
  const p = unitsToLngLat(x, y);
  return [p.lng, p.lat];
};
/** The box around some map-unit points, grown by `pad` of its size on each side. */
const boundsOf = (pts: XY[], pad = 0) => {
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const px = (x1 - x0) * pad,
    py = (y1 - y0) * pad;
  return new LngLatBounds(lngLat(x0 - px, y1 + py), lngLat(x1 + px, y0 - py));
};

export async function createMap(o: MapOptions) {
  const { catBy, items, districts, shownKinds } = o.data;
  let filters = o.filters;
  const byId = new Map(items.map((it) => [it.id, it]));
  const at = new Map(items.map((it) => [it.id, lngLat(it.x, it.y)]));
  const kinds = [...new Set(items.map((it) => it.kind))];

  // --- Icons -------------------------------------------------------------------------------
  // icons/<kind>.svg (Lucide, ISC) for the category badges; icons/pins/<type>.webp for pins.
  const ICONS: Record<string, HTMLImageElement> = {};
  const PINS: Record<string, HTMLImageElement> = {};
  await Promise.all([
    ...shownKinds.map(async (k) => {
      try {
        const r = await fetch(`icons/${k.key}.svg`);
        if (!r.ok) return;
        const svg = (await r.text())
          .replace(/currentColor/g, "#fff")
          .replace(/stroke-width="2"/, 'stroke-width="2.25"')
          .replace(/width="24"/, 'width="96"')
          .replace(/height="24"/, 'height="96"'); // rasterise large, draw small: crisp
        const img = new Image();
        img.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
        await img.decode();
        ICONS[k.key] = img;
      } catch {
        /* keep the emoji fallback */
      }
    }),
    ...[...new Set(items.map((it) => it.pin).filter((p): p is string => !!p))].map(async (slug) => {
      const img = new Image();
      img.src = `icons/pins/${slug}.webp`;
      try {
        await img.decode();
        PINS[slug] = img;
      } catch {
        /* fall back to the badge */
      }
    }),
  ]);

  // --- Sprites -----------------------------------------------------------------------------
  // Every kind, size and found state is drawn once to an offscreen canvas and stamped with
  // drawImage. Sizes are CSS pixels; (ax, ay) is the point that sits on the location.
  const sprites = new Map<string, Sprite>();
  const makeSprite = (
    key: string,
    w: number,
    h: number,
    ax: number,
    ay: number,
    draw: (x: CanvasRenderingContext2D) => void,
  ) => {
    const dpr = devicePixelRatio || 1;
    const c = Object.assign(document.createElement("canvas"), { w, h, ax, ay });
    c.width = Math.ceil(w * dpr);
    c.height = Math.ceil(h * dpr);
    const x = c.getContext("2d")!;
    x.scale(dpr, dpr);
    draw(x);
    sprites.set(key, c);
    return c;
  };
  const pinPath = (x: CanvasRenderingContext2D, x0: number, y0: number, s: number, rr: number, tail: number) => {
    const x1 = x0 + s,
      y1 = y0 + s,
      cx = x0 + s / 2,
      tw = s * 0.19;
    x.beginPath();
    x.moveTo(x0 + rr, y0);
    x.lineTo(x1 - rr, y0);
    x.arcTo(x1, y0, x1, y0 + rr, rr);
    x.lineTo(x1, y1 - rr);
    x.arcTo(x1, y1, x1 - rr, y1, rr);
    if (tail) {
      x.lineTo(cx + tw, y1);
      x.lineTo(cx, y1 + tail);
      x.lineTo(cx - tw, y1);
    }
    x.lineTo(x0 + rr, y1);
    x.arcTo(x0, y1, x0, y1 - rr, rr);
    x.lineTo(x0, y0 + rr);
    x.arcTo(x0, y0, x0 + rr, y0, rr);
    x.closePath();
  };
  /** The category badge: a white icon on a rounded square in the category colour. */
  function badge(kind: string, r: number, done = false, pin = true): Sprite {
    const key = `${kind}:${r}:${done}:${pin}`;
    const hit = sprites.get(key);
    if (hit) return hit;
    const { colour, icon } = catBy[kind];
    const fill = done ? FOUND_FILL : colour;
    if (r < 6) {
      const m = r + 2;
      return makeSprite(key, m * 2, m * 2, m, m, (x) => {
        x.beginPath();
        x.arc(m, m, r, 0, Math.PI * 2);
        x.fillStyle = fill;
        x.fill();
        x.lineWidth = 1.25;
        x.strokeStyle = "rgba(9,19,33,.85)";
        x.stroke();
      });
    }
    const side = r * 2,
      tail = pin ? Math.round(r * 0.5) : 0,
      pad = Math.ceil(r * 0.45) + 2;
    const w = side + pad * 2,
      h = side + tail + pad * 2;
    return makeSprite(key, w, h, w / 2, pin ? pad + side + tail : pad + side / 2, (x) => {
      x.save();
      x.shadowColor = "rgba(0,0,0,.5)";
      x.shadowBlur = r * 0.5;
      x.shadowOffsetY = r * 0.15;
      pinPath(x, pad, pad, side, r * 0.45, tail);
      x.fillStyle = fill;
      x.fill();
      x.restore();
      x.lineWidth = Math.max(1.5, r * 0.13);
      x.strokeStyle = "#F5EFE6";
      x.stroke();
      const g = side * 0.62,
        gx = pad + (side - g) / 2;
      x.globalAlpha = done ? 0.55 : 1;
      if (ICONS[kind]) x.drawImage(ICONS[kind], gx, gx, g, g);
      else {
        // emoji fallback, flattened to white
        const dpr = devicePixelRatio || 1;
        const t = document.createElement("canvas");
        t.width = t.height = Math.ceil(side * dpr);
        const tx = t.getContext("2d")!;
        tx.scale(dpr, dpr);
        tx.font = `${Math.round(g)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
        tx.textAlign = "center";
        tx.textBaseline = "middle";
        tx.fillText(icon, side / 2, side / 2 + 1);
        tx.globalCompositeOperation = "source-in";
        tx.fillStyle = "#fff";
        tx.fillRect(0, 0, side, side);
        x.drawImage(t, pad, pad, side, side);
      }
      x.globalAlpha = 1;
    });
  }
  /** A numbered disc for a guide step: dark when to do, gold when current, teal when done. */
  const stepSprite = (n: number, state: keyof typeof STEP_FILL) =>
    makeSprite(`step:${n}:${state}`, 34, 34, 17, 17, (x) => {
      x.beginPath();
      x.arc(17, 17, 13, 0, Math.PI * 2);
      x.fillStyle = STEP_FILL[state];
      x.fill();
      x.lineWidth = 2.5;
      x.strokeStyle = state === "todo" ? "#F5EFE6" : "#0F1D30";
      x.stroke();
      x.fillStyle = state === "todo" ? "#F5EFE6" : "#0F1D30";
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.font = `700 ${n > 99 ? 10 : 13}px Archivo, system-ui, sans-serif`;
      x.fillText(String(n), 17, 18);
    });
  /** A hand-drawn pin, tail tip on the spot; found ones go grey. */
  function pinSprite(slug: string, r: number, done: boolean): Sprite {
    const key = `pin:${slug}:${r}:${done}`;
    const img = PINS[slug];
    const h = Math.round(r * 2.7),
      w = Math.round((h * img.naturalWidth) / img.naturalHeight);
    return (
      sprites.get(key) ??
      makeSprite(key, w, h, w / 2, h, (x) => {
        if (done) {
          x.filter = "grayscale(1)";
          x.globalAlpha = 0.5;
        }
        x.drawImage(img, 0, 0, w, h);
      })
    );
  }
  const badgeUrl = (kind: string) => badge(kind, 12, false, false).toDataURL();
  const itemIcon = (it: Item) => (it.pin && PINS[it.pin] ? `icons/pins/${it.pin}.webp` : badgeUrl(it.kind));
  const kindIcon = (kind: string) => {
    const pin = o.data.kindPin[kind];
    return pin && PINS[pin] ? `icons/pins/${pin}.webp` : badgeUrl(kind);
  };

  const inDistrict = (it: Item, f: Filters) => !f.district || it.district === f.district;
  const inEdition = (it: Item, f: Filters) => !(f.hideUltimate && it.edition === "ultimate");
  const visible = (it: Item) =>
    filters.kinds.has(it.kind) &&
    inDistrict(it, filters) &&
    inEdition(it, filters) &&
    !(filters.hideFound && o.isFound(it.id));

  /** A cluster bubble: dark disc, ring of its top categories, count in the middle. */
  function clusterSprite(count: number, slices: [string, number][]): Sprite {
    const r = Math.round(15 + Math.min(11, Math.log2(count) * 2.2)),
      m = r + 12; // room for the shadow
    return makeSprite(`cl:${count}:${slices.join(";")}`, m * 2, m * 2, m, m, (ctx) => {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,.5)";
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 2;
      ctx.beginPath();
      ctx.arc(m, m, r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(15,29,48,.92)";
      ctx.fill();
      ctx.restore();
      let a = -Math.PI / 2;
      ctx.lineWidth = 4;
      for (const [colour, n] of slices) {
        const b = a + (n / count) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(m, m, r - 3, a, b);
        ctx.strokeStyle = colour;
        ctx.stroke();
        a = b;
      }
      ctx.fillStyle = "#F5EFE6";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `700 ${r < 20 ? 12 : 14}px Archivo, system-ui, sans-serif`;
      ctx.fillText(count >= 1000 ? `${(count / 1000).toFixed(1)}k` : String(count), m, m + 1);
    });
  }
  /** Categories in a cluster, most first, from the per-kind counts MapLibre sums for it. */
  const clusterKinds = (p: Record<string, unknown>) =>
    kinds
      .map((k): [string, number] => [k, Number(p[`k:${k}`] ?? 0)])
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1]);

  // --- Map -----------------------------------------------------------------------------------
  // Image names the layers ask for; the missing-image resolver below draws each one the first time it's needed.
  //   pin|<slug>|<r>|<done>, badge|<kind>|<r>|<done>, cl|<count>|<count per kind, in `kinds` order>
  const sized = (r: string): ExpressionSpecification => [
    "concat",
    ["get", "img"],
    `|${r}|`,
    ["case", ["==", ["get", "done"], 1], "true", "false"],
  ];
  // Badges leave shadow room under their tail, so their spot is that many px above the image bottom.
  const tailGap = (gap: number): ExpressionSpecification => [
    "case",
    ["==", ["get", "isPin"], 1],
    ["literal", [0, 0]],
    ["literal", [0, gap]],
  ];
  const clusterImage: ExpressionSpecification = [
    "concat",
    "cl|",
    ["to-string", ["get", "point_count"]],
    "|",
    ...kinds.map((k, i): ExpressionSpecification => ["concat", i ? "," : "", ["to-string", ["get", `k:${k}`]]]),
  ];

  const pinData = (): GeoJSON.FeatureCollection<GeoJSON.Point> => ({
    type: "FeatureCollection",
    features: items.filter(visible).map((it) => {
      const isPin = !!(it.pin && PINS[it.pin]);
      return {
        type: "Feature",
        geometry: { type: "Point", coordinates: at.get(it.id)! },
        properties: {
          id: it.id,
          kind: it.kind,
          img: isPin ? `pin|${it.pin}` : `badge|${it.kind}`,
          isPin: isPin ? 1 : 0,
          done: o.isFound(it.id) ? 1 : 0,
        },
      };
    }),
  });
  // Search areas: a translucent disc in the category colour under the pin, for what roams instead of sitting
  // at one spot (a deck's animals). Found ones go when found ones are hidden, like their pins.
  const areaData = (): GeoJSON.FeatureCollection<GeoJSON.Polygon> => ({
    type: "FeatureCollection",
    features: items
      .filter((it) => it.areas && visible(it))
      .flatMap((it) =>
        it.areas!.map(([x, y, r]) => ({
          type: "Feature" as const,
          geometry: { type: "Polygon" as const, coordinates: [circle(x, y, r).map(([cx, cy]) => lngLat(cx, cy))] },
          properties: { colour: catBy[it.kind].colour, done: o.isFound(it.id) ? 1 : 0 },
        })),
      ),
  });
  const districtData: GeoJSON.FeatureCollection<GeoJSON.MultiPolygon> = {
    type: "FeatureCollection",
    features: districts.map((d) => ({
      type: "Feature",
      geometry: { type: "MultiPolygon", coordinates: d.rings.map((ring) => [ring.map(([x, y]) => lngLat(x, y))]) },
      properties: { name: d.name },
    })),
  };

  const tileUrl = (style: string) => `${new URL("gtatile", BASE).href}/${style}/{z}/{x}/{y}`;
  const attribution = `<a href="${REPO_URL}" target="_blank" rel="noopener">Open GTA 6 Map</a> (<a href="${LICENSE_URL}" target="_blank" rel="noopener">CC BY 4.0</a>)`;
  const hovered = (on: number, off: number): ExpressionSpecification => [
    "case",
    ["boolean", ["feature-state", "hover"], false],
    on,
    off,
  ];
  const style: StyleSpecification = {
    version: 8,
    sources: {
      base: {
        type: "raster",
        tiles: [tileUrl(filters.style)],
        tileSize: 512,
        minzoom: 3, // folder level -2 (coords.ts)
        maxzoom: 10, // folder level 5; MapLibre stretches it past that
        bounds: [...lngLat(TILES.minX, TILES.maxY), ...lngLat(TILES.maxX, TILES.minY)],
        attribution,
      },
      districts: { type: "geojson", data: districtData, promoteId: "name" },
      areas: { type: "geojson", data: areaData() },
      guide: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
      pins: {
        type: "geojson",
        data: pinData(),
        cluster: true,
        clusterMaxZoom: toMapZoom(CLUSTER_BELOW) - 1,
        clusterRadius: CLUSTER_RADIUS,
        clusterProperties: Object.fromEntries(
          kinds.map((k) => [`k:${k}`, ["+", ["case", ["==", ["get", "kind"], k], 1, 0]]]),
        ),
      },
    },
    layers: [
      { id: "base", type: "raster", source: "base" },
      {
        id: "district-fill",
        type: "fill",
        source: "districts",
        maxzoom: toMapZoom(DISTRICT_FILL_UNTIL),
        paint: { "fill-color": "#F5EFE6", "fill-opacity": hovered(0.09, 0.03) },
      },
      {
        id: "district-line",
        type: "line",
        source: "districts",
        paint: {
          "line-color": "#F5EFE6",
          "line-width": 1.5,
          "line-dasharray": [5 / 1.5, 6 / 1.5],
          "line-opacity": hovered(0.95, 0.5),
        },
      },
      {
        id: "area-fill",
        type: "fill",
        source: "areas",
        paint: { "fill-color": ["get", "colour"], "fill-opacity": ["case", ["==", ["get", "done"], 1], 0.08, 0.22] },
      },
      {
        id: "area-line",
        type: "line",
        source: "areas",
        paint: { "line-color": ["get", "colour"], "line-width": 2, "line-opacity": 0.8 },
      },
      {
        id: "clusters",
        type: "symbol",
        source: "pins",
        filter: ["has", "point_count"],
        layout: { "icon-image": clusterImage, "icon-allow-overlap": true, "icon-ignore-placement": true },
      },
      {
        id: "pins",
        type: "symbol",
        source: "pins",
        filter: ["!", ["has", "point_count"]],
        layout: {
          "icon-image": ["step", ["zoom"], sized("10"), toMapZoom(PIN_GROWS_AT), sized("12")],
          "icon-anchor": "bottom",
          "icon-offset": ["step", ["zoom"], tailGap(7), toMapZoom(PIN_GROWS_AT), tailGap(8)],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      },
      // The followed guide: drawn above the pins, and not subject to the category or district filters.
      {
        id: "guide-line",
        type: "line",
        source: "guide",
        filter: ["==", ["geometry-type"], "LineString"],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#F2D7A6", "line-width": 3, "line-opacity": 0.85, "line-dasharray": [2, 1.5] },
      },
      {
        id: "guide-steps",
        type: "symbol",
        source: "guide",
        filter: ["==", ["geometry-type"], "Point"],
        layout: {
          "icon-image": ["concat", "step|", ["to-string", ["get", "n"]], "|", ["get", "state"]],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      },
    ],
  };

  // The view never strays more than PAN_PAD past the tiles; a view wider than that stays centred,
  // as Leaflet's maxBounds did. MapLibre's own maxBounds would raise the minimum zoom instead.
  const clampCenter = (c: LngLat, zoom: number) => {
    const scale = 2 ** toLeafletZoom(zoom), // px per map unit
      { x, y } = lngLatToUnits(c);
    const axis = (v: number, lo: number, hi: number, viewPx: number) => {
      const pad = (hi - lo) * PAN_PAD,
        half = viewPx / scale / 2;
      return hi - lo + 2 * pad <= 2 * half ? (lo + hi) / 2 : Math.min(Math.max(v, lo - pad + half), hi + pad - half);
    };
    const [lng, lat] = lngLat(
      axis(x, TILES.minX, TILES.maxX, o.el.clientWidth),
      axis(y, TILES.minY, TILES.maxY, o.el.clientHeight),
    );
    return new LngLat(lng, lat);
  };

  // First view: a ?view= link, a ?district= link's district, or the area the locations cover, not the
  // whole tile square (mostly sea), so the island fills a phone screen instead of a third of it.
  const districtBounds = new Map(districts.map((d) => [d.name, boundsOf(d.rings.flat())]));
  const firstBounds =
    (filters.district && districtBounds.get(filters.district)) ||
    boundsOf(
      items.map((it) => [it.x, it.y]),
      0.04,
    );
  const map = new GLMap({
    container: o.el,
    style,
    ...(o.view
      ? { center: lngLat(o.view.x, o.view.y), zoom: toMapZoom(o.view.zoom) }
      : {
          bounds: firstBounds,
          fitBoundsOptions: { padding: { left: 0, right: 0, [panelSide]: o.panelWidth(), top: 0, bottom: 0 } },
        }),
    minZoom: toMapZoom(-1),
    maxZoom: toMapZoom(7),
    renderWorldCopies: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    maxPitch: 0,
    attributionControl: false, // added below, on the side away from the panel
    transformRequest: (url) => {
      const m = /\/gtatile\/(\w+)\/(\d+)\/(\d+)\/(\d+)$/.exec(url);
      return m ? { url: new URL(tilePath(m[1], +m[2], +m[3], +m[4]), ASSETS).href } : undefined;
    },
    transformCameraUpdate: ({ center, zoom }) => ({ center: clampCenter(center, zoom) }),
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  // A resolver, not a styleimagemissing listener: since MapLibre 6.20 a listener's image comes too
  // late for the request that asked, so new pins and clusters (after any filter change) drew blank.
  map.setMissingStyleImageResolver((id) => {
    const [type, a, b, c] = id.split("|");
    let s: Sprite;
    if (type === "cl") {
      const count = Number(a),
        top = clusterKinds(Object.fromEntries(b.split(",").map((n, i) => [`k:${kinds[i]}`, n])));
      // Top four categories by share, the rest as one muted slice: more reads as confetti.
      s = clusterSprite(count, [
        ...top.slice(0, 4).map(([k, n]): [string, number] => [catBy[k].colour, n]),
        ...(top.length > 4 ? [["#56627A", top.slice(4).reduce((t, [, n]) => t + n, 0)] as [string, number]] : []),
      ]);
    } else if (type === "pin") s = pinSprite(a, Number(b), c === "true");
    else if (type === "badge") s = badge(a, Number(b), c === "true");
    else if (type === "step") s = stepSprite(Number(a), b as keyof typeof STEP_FILL);
    else return;
    map.addImage(id, s.getContext("2d")!.getImageData(0, 0, s.width, s.height), {
      pixelRatio: devicePixelRatio || 1,
    });
  });
  await new Promise((resolve) => map.once("load", resolve));

  const control = (el: HTMLElement, at: ControlPosition) => {
    const position = mirror(at);
    const box = document.createElement("div");
    box.className = "maplibregl-ctrl";
    box.append(el);
    map.addControl({ onAdd: () => box, onRemove: () => box.remove() }, position);
  };
  const filtersBtn = document.createElement("button");
  filtersBtn.className = "ctl ctl-filters";
  filtersBtn.type = "button";
  filtersBtn.innerHTML =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg> ' +
    esc(t("filters"));
  filtersBtn.onclick = () => o.openPanel();
  control(filtersBtn, "top-left");
  map.addControl(new AttributionControl({ compact: false }), mirror("bottom-right"));
  map.addControl(new NavigationControl({ showCompass: false }), mirror("bottom-right"));

  // --- Popups --------------------------------------------------------------------------------
  // One popup at a time, and a ring on the selected pin so it is easy to find again after panning.
  const pulseEl = document.createElement("div");
  pulseEl.className = "pulse";
  const pulse = new Marker({ element: pulseEl, anchor: "top-left" });
  let current: Popup | undefined;
  let openId: string | undefined; // the location whose popup is open
  const tip = new Popup({ closeButton: false, closeOnClick: false, className: "tip", anchor: "bottom", offset: 28 });

  /** MapLibre popups don't pan into view; this keeps one clear of the panel and the screen edges. */
  const panIntoView = (p: Popup) =>
    requestAnimationFrame(() => {
      const r = p.getElement()?.getBoundingClientRect(),
        m = o.el.getBoundingClientRect();
      if (!r) return;
      const phone = innerWidth < 800,
        panel = phone ? 16 : Math.max(16, o.panelWidth() + 12),
        left = m.left + (panelSide === "left" ? panel : 16),
        top = m.top + (phone ? 16 : 20),
        right = m.right - (panelSide === "right" ? panel : 16),
        bottom = m.bottom - 16;
      const dx = r.left < left ? r.left - left : r.right > right ? r.right - right : 0;
      const dy = r.top < top ? r.top - top : r.bottom > bottom ? r.bottom - bottom : 0;
      if (dx || dy) map.panBy([dx, dy] as PointLike, { duration: REDUCED_MOTION ? 0 : 250 });
    });

  function openPopup(where: XY, content: HTMLElement, opts: { minWidth: number; offset: number; ring: boolean }) {
    current?.remove();
    tip.remove();
    content.style.minWidth = `${opts.minWidth}px`;
    const p = new Popup({ maxWidth: "320px", anchor: "bottom", offset: opts.offset, focusAfterOpen: false })
      .setLngLat(where)
      .setDOMContent(content)
      .addTo(map);
    current = p;
    if (opts.ring) pulse.setLngLat(where).addTo(map);
    p.on("close", () => {
      if (current === p) {
        current = undefined;
        if (openId) o.onOpen((openId = undefined));
        pulse.remove();
      }
    });
    panIntoView(p);
    return p;
  }
  const paintFound = (fb: HTMLButtonElement, on: boolean) => {
    fb.setAttribute("aria-pressed", String(on));
    fb.textContent = t(on ? "foundBtn" : "markFound");
  };
  const openItem = (it: Item) => {
    const p = openPopup(at.get(it.id)!, popup(it), { minWidth: 280, offset: 22, ring: true });
    openId = it.id;
    o.onOpen(it.id);
    return p;
  };

  /** The description's prose, a stunt jump's challenge, then its labelled facts (take value, security...) as rows. */
  function describe(it: Item) {
    if (!it.description) return "";
    const { text, facts } = splitFacts(it.description);
    const label = o.data.factLabel("Challenge");
    const { text: prose, challenge } = splitChallenge(it.l10n?.description ?? text, label);
    return (
      (prose ? `<p dir="auto">${esc(prose)}</p>` : "") +
      (challenge
        ? `<div class="pop-challenge"><span>${esc(label)}</span><p dir="auto">${esc(challenge)}</p></div>`
        : "") +
      (facts.length
        ? `<dl class="pop-facts">${facts.map(([k, v]) => `<dt>${esc(o.data.factLabel(k))}</dt><dd><bdi>${esc(v)}</bdi></dd>`).join("")}</dl>`
        : "")
    );
  }

  function popup(it: Item) {
    const c = catBy[it.kind];
    const el = document.createElement("div");
    el.className = "pop";
    el.innerHTML = `
      ${it.screenshot ? `<a class="pop-shot" href="${esc(new URL(it.screenshot, ASSETS).href)}" target="_blank" rel="noopener"><img src="${esc(new URL(it.screenshot, ASSETS).href)}" alt="${esc(t("screenshotOf", { name: it.name }))}" loading="lazy"></a>` : ""}
      <div class="pop-body">
        <div class="pop-kind"><img src="${itemIcon(it)}" alt=""><bdi>${esc(it.l10n?.type ?? (it.type || c.name))}</bdi>${it.area || it.district ? `<bdi class="pop-where">${esc(it.area || it.district!)}</bdi>` : ""}</div>
        <h3><bdi>${esc(it.label)}</bdi></h3>
        ${it.label !== it.name ? `<p class="pop-orig" lang="en" dir="ltr">${esc(it.name)}</p>` : ""}
        ${it.edition === "ultimate" ? `<p class="pop-edition">${esc(t("ultimateOnly"))}</p>` : ""}
        ${describe(it)}
        ${it.real_life ? `<p><span class="muted">${esc(t("realLife"))}</span> <a href="${esc(realWorldMapUrl(it.real_life, it.real_life_lat, it.real_life_lng))}" target="_blank" rel="noopener"><bdi>${esc(it.real_life)}</bdi></a>${it.real_life_street_view_pano ? ` (<a href="${esc(streetViewUrl(it.real_life_street_view_pano))}" target="_blank" rel="noopener">${esc(t("streetView"))}</a>)` : ""}</p>` : ""}
        ${it.service ? `<p><span class="muted">${esc(t("service"))}</span> <bdi>${esc(it.service)}</bdi></p>` : ""}
      </div>
      <div class="pop-tray">
        <div class="pop-actions">
          ${c.pinnable ? '<button type="button" class="btn found-btn"></button>' : ""}
          ${c.pinnable ? `<button type="button" class="btn" data-next>${esc(t("nextNearby"))}</button>` : ""}
          ${o.inGuide(it.id) ? `<button type="button" class="btn" data-guide-next>${esc(t("nextStep"))}</button>` : ""}
          <button type="button" class="btn pop-more" popovertarget="pop-menu" aria-label="${esc(t("more"))}"><span aria-hidden="true">⋯</span></button>
        </div>
        <div class="menu pop-menu" id="pop-menu" popover>
          <button type="button" class="item" data-copy>${esc(t("copyLink"))}</button>
          <a class="item" href="${esc(screenshotUrl(it))}" target="_blank" rel="noopener">${esc(t(it.screenshot ? "replaceScreenshot" : "addScreenshot"))}</a>
          ${c.group === "Places" ? `<a class="item" href="${esc(realWorldUrl(it))}" target="_blank" rel="noopener">${esc(t(it.real_life ? "wrongRealWorld" : "suggestRealWorld"))}</a>` : ""}
          <hr>
          <a class="item pop-report" href="${esc(wrongLocationUrl(it))}" target="_blank" rel="noopener">${esc(t("reportProblem"))}</a>
        </div>
      </div>`;
    const fb = el.querySelector<HTMLButtonElement>(".found-btn");
    if (fb) {
      paintFound(fb, o.isFound(it.id));
      fb.onclick = () => paintFound(fb, o.toggleFound(it.id));
    }
    const next = el.querySelector<HTMLButtonElement>("[data-next]");
    if (next)
      next.onclick = () => {
        if (!controller.nextNearby(it.id)) next.textContent = t("allFoundHere");
      };
    const menu = el.querySelector<HTMLElement>(".pop-menu")!;
    for (const a of menu.querySelectorAll("a")) a.addEventListener("click", () => menu.hidePopover());
    const gn = el.querySelector<HTMLButtonElement>("[data-guide-next]");
    if (gn) gn.onclick = () => o.guideNext(it.id);
    el.querySelector<HTMLButtonElement>("[data-copy]")!.onclick = (e) =>
      copy(`${BASE}?id=${encodeURIComponent(it.id)}`, e.currentTarget as HTMLElement);
    return el;
  }

  // --- Pointer -------------------------------------------------------------------------------
  // What's under the pointer, topmost first. A few px of slack so the dashed district lines can be hit.
  const hit = (p: { x: number; y: number }): MapGeoJSONFeature | undefined =>
    map.queryRenderedFeatures(
      [
        [p.x - 3, p.y - 3],
        [p.x + 3, p.y + 3],
      ],
      { layers: ["guide-steps", "pins", "clusters", ...(filters.labels ? ["district-line", "district-fill"] : [])] },
    )[0];
  let hoverDistrict: string | undefined;
  const setHoverDistrict = (name?: string) => {
    if (name === hoverDistrict) return;
    if (hoverDistrict) map.setFeatureState({ source: "districts", id: hoverDistrict }, { hover: false });
    hoverDistrict = name;
    if (name) map.setFeatureState({ source: "districts", id: name }, { hover: true });
  };
  const clusterTip = (p: Record<string, unknown>) =>
    `${esc(t("nLocations", { n: Number(p.point_count) }))}<br>${clusterKinds(p)
      .slice(0, 3)
      .map(([k, n]) => `${n} ${esc(catBy[k].name.toLowerCase())}`)
      .join("<br>")}`;

  // Game coordinates under the cursor, with a hint that right-click reports a missing location.
  const coords = document.createElement("div");
  coords.className = "coords";
  coords.setAttribute("aria-hidden", "true");
  control(coords, "bottom-left");
  const fmt = (n: number) => n.toLocaleString("en");

  map.on("mousemove", (e) => {
    const { x, y } = lngLatToUnits(e.lngLat);
    const { gx, gy } = toGame(x, y);
    coords.textContent = `X ${fmt(gx)}   Y ${fmt(gy)}   ${t("coordsHint")}`;
    const f = hit(e.point),
      layer = f?.layer.id;
    map.getCanvas().style.cursor = o.picking() === "point" ? "crosshair" : f ? "pointer" : "";
    setHoverDistrict(layer?.startsWith("district") ? String(f!.properties.name) : undefined);
    if (layer === "guide-steps") tip.remove();
    else if (layer === "pins") {
      const it = byId.get(String(f!.properties.id))!;
      tip
        .setOffset(28)
        .setLngLat(at.get(it.id)!)
        .setHTML(`<bdi>${esc(it.label)}</bdi>`)
        .addTo(map);
    } else if (layer === "clusters") {
      tip
        .setOffset(18)
        .setLngLat((f!.geometry as GeoJSON.Point).coordinates as XY)
        .setHTML(clusterTip(f!.properties))
        .addTo(map);
    } else tip.remove();
  });
  map.on("mouseout", () => {
    coords.textContent = "";
    tip.remove();
    setHoverDistrict();
  });

  /** A guide step: a pin step opens its location, a note step a small popup with the note as plain text. */
  function openStep(p: Record<string, unknown>) {
    const it = typeof p.id === "string" ? byId.get(p.id) : undefined;
    if (it) return void openItem(it);
    const el = document.createElement("div");
    el.className = "pop";
    el.innerHTML = `<div class="pop-body"><p dir="auto"><bdi>${esc(typeof p.note === "string" ? p.note : "")}</bdi></p></div>`;
    openPopup(lngLat(Number(p.x), Number(p.y)), el, { minWidth: 160, offset: 18, ring: false });
  }

  const zoomToCluster = async (f: MapGeoJSONFeature) => {
    const src = map.getSource<GeoJSONSource>("pins")!;
    const leaves = await src.getClusterLeaves(Number(f.properties.cluster_id), Number(f.properties.point_count), 0);
    const b = new LngLatBounds();
    for (const l of leaves) b.extend((l.geometry as GeoJSON.Point).coordinates as XY);
    const fit = map.cameraForBounds(b, { padding: 80 });
    const zoom = Math.min(
      Math.max(fit?.zoom ?? 0, toMapZoom(Math.ceil(toLeafletZoom(map.getZoom())) + 1)),
      toMapZoom(4),
    );
    if (REDUCED_MOTION) map.jumpTo({ center: b.getCenter(), zoom });
    else map.flyTo({ center: b.getCenter(), zoom, duration: 600 });
  };

  map.on("click", (e) => {
    if ((e.originalEvent.target as Element).closest(".maplibregl-marker")) return; // district names handle themselves
    const picking = o.picking();
    if (picking === "point") {
      const { x, y } = lngLatToUnits(e.lngLat);
      return o.onPickPoint(x, y);
    }
    const f = hit(e.point);
    // Making a guide takes over pin clicks only: clusters still zoom in, so their pins can be reached.
    if (picking === "pin" && f?.layer.id === "pins") return o.onPickPin(String(f.properties.id));
    if (!f) return;
    if (f.layer.id === "guide-steps") openStep(f.properties);
    else if (f.layer.id === "pins") openItem(byId.get(String(f.properties.id))!);
    else if (f.layer.id === "clusters") void zoomToCluster(f);
    else o.onDistrict(String(f.properties.name));
  });

  // Right-click anywhere: offer to report what's missing there. Android turns a long press into a
  // contextmenu itself; iOS Safari doesn't, so a long press is timed by hand there.
  const reportMissing = (where: LngLat) => {
    const { x, y } = lngLatToUnits(where);
    const district = districtAt(x, y, districts);
    const { gx, gy } = toGame(x, y);
    const el = document.createElement("div");
    el.className = "pop";
    el.innerHTML = `
      <div class="pop-body">
        <div class="pop-kind">${district ? esc(district) : "Leonida"}</div>
        <h3>${esc(t("missingHere"))}</h3>
        <p class="muted">X ${fmt(gx)}, Y ${fmt(gy)}</p>
        <div class="pop-actions">
          <a class="btn primary" href="${esc(missingLocationUrl(x, y, district))}" target="_blank" rel="noopener">${esc(t("reportMissing"))}</a>
        </div>
      </div>`;
    openPopup([where.lng, where.lat], el, { minWidth: 240, offset: 0, ring: false });
  };
  map.on("contextmenu", (e) => {
    e.preventDefault();
    reportMissing(e.lngLat);
  });
  if (IOS) {
    let timer: ReturnType<typeof setTimeout> | undefined, start: { x: number; y: number } | undefined;
    const cancel = () => clearTimeout(timer);
    map.on("touchstart", (e) => {
      cancel();
      if (e.originalEvent.touches.length !== 1) return;
      start = e.point;
      const where = e.lngLat;
      timer = setTimeout(() => reportMissing(where), 500);
    });
    map.on("touchmove", (e) => {
      if (!start || Math.hypot(e.point.x - start.x, e.point.y - start.y) > 10) cancel();
    });
    map.on("touchend", cancel);
    map.on("touchcancel", cancel);
  }

  // --- Districts -----------------------------------------------------------------------------
  // Approximate outlines (scripts/build-districts.ts) are GPU layers; names stay HTML so they keep
  // a title, keyboard focus and their CSS. Click either to show only that district.
  const labels = districts.map((d) => {
    const el = document.createElement("div");
    el.className = "place-label";
    el.title = t("showOnly", { name: d.name });
    el.tabIndex = 0;
    el.setAttribute("role", "button");
    el.innerHTML = `<span>${esc(d.name)}</span>`;
    el.onclick = () => o.onDistrict(d.name);
    el.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        o.onDistrict(d.name);
      }
    };
    return new Marker({ element: el, anchor: "top-left" }).setLngLat(lngLat(d.x, d.y));
  });

  function render() {
    void map.getSource<GeoJSONSource>("pins")!.setData(pinData());
    void map.getSource<GeoJSONSource>("areas")!.setData(areaData());
    const show = filters.labels ? "visible" : "none";
    map.setLayoutProperty("district-fill", "visibility", show);
    map.setLayoutProperty("district-line", "visibility", show);
    for (const l of labels) {
      if (filters.labels) l.addTo(map);
      else l.remove();
    }
  }

  // --- Other controls ------------------------------------------------------------------------
  if (o.embed) {
    const full = new URLSearchParams(location.search);
    full.delete("embed");
    const a = document.createElement("a");
    a.className = "ctl";
    a.href = `${BASE}?${full}`;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = t("openFullMap");
    control(a, "top-right");
  }
  if (document.fullscreenEnabled) {
    // mostly for embeds
    const fs = document.createElement("button");
    fs.className = "ctl ctl-icon";
    fs.type = "button";
    fs.title = t("fullScreen");
    fs.setAttribute("aria-label", t("fullScreen"));
    fs.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/></svg>';
    fs.onclick = () =>
      document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    control(fs, "bottom-right");
  }

  // District names crowd each other when fully zoomed out: hidden there, smaller mid-way.
  const onZoom = () => {
    const z = toLeafletZoom(map.getZoom());
    o.el.classList.toggle("zoom-far", z < 1);
    o.el.classList.toggle("zoom-mid", z >= 1 && z < CLUSTER_BELOW);
  };
  map.on("zoom", onZoom);
  map.on("moveend", () => o.onMove());
  map.once("idle", () => (o.el.dataset.tiles = "")); // lets tests wait for the first tiles
  onZoom();
  render();

  const fitPadding = (extra = 0) => ({
    left: extra,
    right: extra,
    [panelSide]: o.panelWidth() + extra,
    top: extra,
    bottom: extra,
  });
  const controller = {
    kindIcon,
    itemIcon,
    setFilters(f: Filters) {
      if (f.style !== filters.style) map.getSource<RasterTileSource>("base")!.setTiles([tileUrl(f.style)]);
      filters = f;
      render();
    },
    /** Call after the found set changes: repaints pins and re-applies "hide found". */
    foundChanged() {
      render();
      // Found can change from outside the popup too (the F key, the ⌘K box): keep its button in step.
      const fb = current?.getElement()?.querySelector<HTMLButtonElement>(".found-btn");
      if (fb && openId) paintFound(fb, o.isFound(openId));
    },
    /**
     * For collecting on the go: opens the closest location of the same category not yet found, within the
     * filters. False when there is none left.
     */
    nextNearby(id: string) {
      const it = byId.get(id);
      if (!it) return false;
      const d = (x: Item) => (x.x - it.x) ** 2 + (x.y - it.y) ** 2;
      const target = items
        .filter(
          (x) =>
            x.kind === it.kind && x.id !== it.id && !o.isFound(x.id) && inDistrict(x, filters) && inEdition(x, filters),
        )
        .sort((a, b) => d(a) - d(b))[0];
      if (target) controller.focus(target.id);
      return !!target;
    },
    /** Zooms to a location and opens its popup, showing its category if it was hidden. */
    focus(id: string) {
      const it = byId.get(id);
      if (!it) return;
      if (!filters.kinds.has(it.kind)) filters = { ...filters, kinds: new Set([...filters.kinds, it.kind]) };
      if (!inDistrict(it, filters)) filters = { ...filters, district: undefined };
      if (!inEdition(it, filters)) filters = { ...filters, hideUltimate: false };
      render();
      map.jumpTo({ center: at.get(id)!, zoom: Math.max(map.getZoom(), toMapZoom(4)) });
      // Keyboard and screen-reader users land inside the popup, on its first action.
      openItem(it).getElement()?.querySelector<HTMLElement>(".pop-actions button, .pop-actions a")?.focus();
    },
    /**
     * The locations on screen under the given filters, nearest the centre first: the list view's
     * text alternative to the canvas pins.
     */
    inView(f: Filters, limit: number) {
      const b = map.getBounds(),
        nw = lngLatToUnits(b.getNorthWest()),
        se = lngLatToUnits(b.getSouthEast()),
        c = lngLatToUnits(map.getCenter());
      const shown = items.filter(
        (it) =>
          f.kinds.has(it.kind) &&
          inDistrict(it, f) &&
          inEdition(it, f) &&
          !(f.hideFound && o.isFound(it.id)) &&
          it.x >= nw.x &&
          it.x <= se.x &&
          it.y >= nw.y &&
          it.y <= se.y,
      );
      const dist = (it: Item) => (it.x - c.x) ** 2 + (it.y - c.y) ** 2;
      shown.sort((p, q) => dist(p) - dist(q));
      return { total: shown.length, items: shown.slice(0, limit) };
    },
    /** Draws the guide being followed (numbered steps joined by a line), or clears it. */
    setGuide(marks?: GuideMark[]) {
      const shown = (marks ?? []).filter((m) => m.state !== "removed");
      const features: GeoJSON.Feature[] = shown.map((m) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: lngLat(m.x, m.y) },
        properties: { n: m.n, state: m.state, id: m.id ?? null, note: m.note ?? null, x: m.x, y: m.y },
      }));
      if (shown.length > 1)
        features.push({
          type: "Feature",
          geometry: { type: "LineString", coordinates: shown.map((m) => lngLat(m.x, m.y)) },
          properties: {},
        });
      void map.getSource<GeoJSONSource>("guide")!.setData({ type: "FeatureCollection", features });
    },
    /** Flies to a district. */
    showDistrict(name: string) {
      const b = districtBounds.get(name);
      if (b) map.fitBounds(b, { padding: fitPadding(40), duration: REDUCED_MOTION ? 0 : 800 });
    },
    /** Flies to a point on the map, given in map units. */
    flyTo(x: number, y: number) {
      map.flyTo({
        center: lngLat(x, y),
        zoom: Math.max(map.getZoom(), toMapZoom(4)),
        duration: REDUCED_MOTION ? 0 : 800,
      });
    },
    /** Fits the view to every location of one category, after search narrows the map to it. */
    showKind(kind: string) {
      const its = items.filter((it) => it.kind === kind);
      if (its.length)
        map.fitBounds(
          boundsOf(
            its.map((it) => [it.x, it.y]),
            0.1,
          ),
          { padding: fitPadding(), duration: REDUCED_MOTION ? 0 : 500 },
        );
    },
    view(): View {
      const c = lngLatToUnits(map.getCenter());
      return { zoom: Math.round(toLeafletZoom(map.getZoom()) * 100) / 100, x: c.x, y: c.y };
    },
    invalidate: () => map.resize(),
  };
  return controller;
}
