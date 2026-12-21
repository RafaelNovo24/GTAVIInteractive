import { districtAt } from "./geo.ts";
import { mergePlaces } from "./merge.ts";
import { lang } from "./i18n.ts";
import { localize, type L10n } from "./l10n.ts";
/** name is in the current language; orig is the English it came from. */
export type Kind = {
  key: string;
  name: string;
  orig: string;
  colour: string;
  icon: string;
  group: string;
  pinnable: boolean;
  /** Counts toward the in-game 100% Completion checklist. */
  completion?: boolean;
};
export type Item = {
  id: string;
  kind: string;
  x: number;
  y: number;
  name: string;
  type?: string;
  description?: string;
  area?: string;
  real_life?: string;
  /** Exact real-world spot, when known; links use it instead of searching the address. */
  real_life_lat?: number;
  real_life_lng?: number;
  real_life_street_view_pano?: string;
  service?: string;
  screenshot?: string | null;
  /** Search areas, for something that roams rather than sits at the pin: [x, y, radius] in map units. */
  areas?: [x: number, y: number, r: number][];
  /** Set when only the Ultimate Edition has it (a shop, garage or gang it adds). */
  edition?: "ultimate";
  /** Pin image slug in icons/pins/, or null to draw the category badge. */
  pin: string | null;
  /** The district whose outline contains it (data/districts.json), if any. */
  district?: string;
  /** The name to show: translated if it is descriptive, else the name itself (src/l10n.ts). */
  label: string;
  /** Translated type and description prose, where there is an up-to-date translation. */
  l10n?: { type?: string; description?: string };
};
/** A name written on the map: a county, town, district, bay, hill... z is the zoom it appears at. */
export type PlaceLabel = { name: string; kind: string; x: number; y: number; z: number };
export type District = { name: string; x: number; y: number; rings: [number, number][][] };

const json = async <T>(path: string): Promise<T> => {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json() as Promise<T>;
};

// Pins: hand-drawn map pins in icons/pins/<type>.webp, listed in icons/pins/index.json.
// A location's type is its id without the number (bank-001 is a bank). Types without their
// own pin borrow a close one; anything left uses the category badge.
const PIN_ALIASES: Record<string, string> = {
  comics: "magazine",
  "cafe-takeout": "street-food",
  "food-and-drink": "bar",
  "phone-store": "electronics",
  parachuting: "base-jump",
  "gang-compound": "gang-operation",
  "vehicle-mod-shop": "pay-n-spray",
};
const KIND_PINS: Record<string, string> = {
  card: "collectible-card",
  magazine: "magazine",
  bookswap: "book-swap",
  waink: "waink-curiosity",
  food: "bar",
  transport: "bus-stop",
  safehouse: "safehouse",
  fence: "fence",
  loot: "yellow-loot-box",
  watch: "luxury-watch",
  easteregg: "easter-egg",
};

const typeOf = (id: string) => id.replace(/-\d+$/, "");

/** For each id type, the category most of its locations are in (hidden-package-* is mostly "package"). */
export function usualKinds(items: { id: string; kind: string }[]): Map<string, string> {
  const tally = new Map<string, Map<string, number>>();
  for (const it of items) {
    const t = tally.get(typeOf(it.id)) ?? new Map<string, number>();
    t.set(it.kind, (t.get(it.kind) ?? 0) + 1);
    tally.set(typeOf(it.id), t);
  }
  return new Map([...tally].map(([type, t]) => [type, [...t].sort((a, b) => b[1] - a[1])[0][0]]));
}

/**
 * The pin slug for a location: its own type's pin, a close stand-in, its category's pin, or null.
 * A location filed under another category than its type usually is (a card with a hidden-package id)
 * gets its category's pin, so the pin matches what it is rather than how it was numbered.
 */
export function pinFor(
  it: { id: string; kind: string },
  pinNames: Set<string>,
  usual?: Map<string, string>,
): string | null {
  const type = typeOf(it.id);
  const want = PIN_ALIASES[type] ?? (type.startsWith("card-") ? "collectible-card" : type);
  const typeFits = !usual || usual.get(type) === undefined || usual.get(type) === it.kind;
  if (typeFits && pinNames.has(want)) return want;
  const fallback = KIND_PINS[it.kind];
  return fallback && pinNames.has(fallback) ? fallback : null;
}

const NO_L10N: L10n = {};

export async function loadData() {
  const [cats, locations, places, districts, pinList, placeLabels, l10n] = await Promise.all([
    json<{ groups: string[]; kinds: Omit<Kind, "orig">[] }>("data/categories.json"),
    json<Omit<Item, "pin" | "label" | "l10n">[]>("data/locations.json"),
    json<Omit<Item, "pin" | "label" | "l10n">[]>("data/places.json"),
    json<District[]>("data/districts.json"),
    json<string[]>("icons/pins/index.json").catch(() => []),
    json<PlaceLabel[]>("data/labels.json").catch(() => []),
    // A missing translation leaves the data in English rather than stopping the map.
    lang === "en"
      ? NO_L10N
      : json<L10n>(`data/l10n-${lang}.json`).catch((err: unknown) => {
          console.warn(`No ${lang} data translation:`, err);
          return NO_L10N;
        }),
  ]);
  const kindList: Kind[] = cats.kinds.map((k) => ({ ...k, name: l10n.kinds?.[k.key] || k.name, orig: k.name }));
  const catBy: Record<string, Kind> = Object.fromEntries(kindList.map((k) => [k.key, k]));
  const pinNames = new Set(pinList);
  const { items: all, merged } = mergePlaces(locations, places);
  const known = all.filter((it) => catBy[it.kind]);
  const usual = usualKinds(known);
  const items: Item[] = known.map((it) => ({
    ...it,
    pin: pinFor(it, pinNames, usual),
    district: districtAt(it.x, it.y, districts),
    ...localize(it, l10n),
  }));

  const counts: Record<string, number> = {};
  const tally: Record<string, Record<string, number>> = {};
  for (const it of items) {
    counts[it.kind] = (counts[it.kind] ?? 0) + 1;
    if (it.pin) {
      const t = (tally[it.kind] ??= {});
      t[it.pin] = (t[it.pin] ?? 0) + 1;
    }
  }
  // The legend shows, for each category, the pin most of its items use.
  const kindPin: Record<string, string> = Object.fromEntries(
    Object.entries(tally).map(([k, t]) => [k, Object.entries(t).sort((a, b) => b[1] - a[1])[0][0]]),
  );

  const shownKinds = kindList.filter((k) => counts[k.key]);
  return {
    groups: cats.groups.filter((g) => shownKinds.some((k) => k.group === g)),
    catBy,
    items,
    counts,
    kindPin,
    shownKinds,
    districts,
    /** Place names from gtadb.org, without the districts, which have their own clickable names. */
    placeLabels: placeLabels.filter((l) => !districts.some((d) => d.name === l.name)),
    defaultKinds: shownKinds.filter((k) => k.group !== "Places").map((k) => k.key),
    /** What the 100% checklist filter shows. */
    completionKinds: shownKinds.filter((k) => k.completion).map((k) => k.key),
    /** Place ids folded into a location (src/merge.ts), so old ?id= links still open it. */
    merged,
    /** A category group's name in the current language; the English key stays for logic. */
    groupName: (group: string) => l10n.groups?.[group] || group,
    /** A description's fact label ("Take value") in the current language. */
    factLabel: (label: string) => l10n.facts?.[label] || label,
  };
}
export type Data = Awaited<ReturnType<typeof loadData>>;
