// Your own markers: waypoints, cars worth coming back for, notes. They live beside the map's data,
// saved on the server (src/sync.ts) and in this browser, and are never part of the shared map data.

export type MyMarker = {
  id: string;
  /** Map units, like every location. */
  x: number;
  y: number;
  /** A key of MY_CATS. */
  cat: string;
  name: string;
  note: string;
  /** Ticked off: collected, visited, dealt with. */
  done: boolean;
  ts: number;
};

export type MyCat = { key: string; name: string; icon: string; colour: string };
export const MY_CATS: MyCat[] = [
  { key: "waypoint", name: "Waypoint", icon: "📍", colour: "#FF5FA2" },
  { key: "vehicle", name: "Vehicle", icon: "🚗", colour: "#4DA3FF" },
  { key: "weapon", name: "Weapon", icon: "🔫", colour: "#E5484D" },
  { key: "stash", name: "Stash / money", icon: "💰", colour: "#F5B93A" },
  { key: "mission", name: "Mission", icon: "❗", colour: "#B07CFF" },
  { key: "shop", name: "Shop", icon: "🛍", colour: "#3FE0D0" },
  { key: "animal", name: "Animal", icon: "🦌", colour: "#7BC96F" },
  { key: "photo", name: "Photo spot", icon: "📷", colour: "#FF8A5C" },
  { key: "note", name: "Note", icon: "📝", colour: "#C9D3E3" },
];
export const myCat = (key: string) => MY_CATS.find((c) => c.key === key) ?? MY_CATS[0];
/** The name to show: its own, else its category's. */
export const myName = (m: MyMarker) => m.name || myCat(m.cat).name;

export const newId = () => `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Interface strings of the personal features. English only: the map's other strings are in src/i18n/. */
export const L = {
  favorite: "Favorite",
  favorited: "Favorited",
  onlyFavorites: "Only favorites",
  mine: "My markers",
  addMarker: "Add marker",
  addMarkerHint: "Click the map where the marker goes. Escape cancels.",
  mineEmpty:
    "No markers of your own yet. Right-click the map (or use the + Marker button) to drop a waypoint, a car you want, a note.",
  name: "Name",
  category: "Category",
  note: "Note",
  save: "Save",
  cancel: "Cancel",
  edit: "Edit",
  remove: "Delete",
  removeAsk: "Delete this marker?",
  done: "Done",
  markDone: "Mark done",
  newMarker: "New marker",
  editMarker: "Edit marker",
  backup: "Backup",
  exportData: "Export backup",
  importData: "Import backup",
  importAsk: "Replace everything saved here (found, favorites, markers) with this backup?",
  importBad: "That file is not a backup from this map.",
  resetFound: "Clear all found marks",
  resetAsk: "Clear every found mark? This cannot be undone.",
  overall: "{got} of {total} found",
  syncServer: "Saved on your server",
  syncOffline: "Server unreachable: kept in this browser, sent when it is back",
  syncLocal: "Saved in this browser only",
  favorites: "Favorites",
  noFavorites: "Nothing favorited yet. Use ☆ Favorite on any location.",
} as const;
