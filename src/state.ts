import { createContext, createEffect, createMemo, createSignal, createStore, untrack, useContext } from "solid-js";
import type { Data, Item } from "./data";
import type { GuideMark, MapController } from "./map";
import { readUrl, writeUrl, type Filters } from "./url";
import { storage } from "./storage";
import { lang } from "./i18n";
import { createGuideStore } from "./guideState";
import { decodeProgress, encodeProgress, trackableIds, type Decoded } from "./progress";

export const BASE = location.origin + location.pathname;
/** The overview tab, next to one tab per category group. */
export const ALL_TAB = "all";
/** The tab after the group tabs: the guide being followed. */
export const GUIDES_TAB = "guides";

type PanelState = { open: boolean; tab: string; openGroups: string[] };
/** The last visit: filters and view as the query string a link would carry, and how the panel was left. */
type Session = { query?: string; panel?: Partial<PanelState> };
type State = {
  filters: Filters;
  /** Ids marked found. Sets are not reactive inside a store: replace them, never edit in place. */
  found: Set<string>;
  panel: PanelState;
  embedOpen: boolean;
  /** The progress link we were opened with, until it is taken or dismissed. */
  progressOffer?: Decoded;
};

const isPhone = () => innerWidth < 800;

/** Everything the UI shares: the URL-backed filters, "found" progress, panel and map handles. */
export function createAppState(data: Data) {
  const session = storage.get<Session>("session", {});
  // A link's own parameters win over the last visit. A first visit starts with every category off.
  const init = readUrl(
    location.search || (session.query ?? "?kinds="),
    new Set(Object.keys(data.counts)),
    data.defaultKinds,
  );
  // Looking at someone's link or an embed must not replace the last visit. Reloading our own URL may.
  const keepSession = !init.embed && (!location.search || location.search === `?${session.query}`);
  const itemById = new Map(data.items.map((it) => [it.id, it]));
  // Progress links: the trackable ids in the order the link's bits follow.
  const progressIds = trackableIds(data.items, (kind) => !!data.catBy[kind]?.pinnable);

  const [state, setState] = createStore<State>({
    filters: {
      ...init.filters,
      district: data.districts.find((d) => d.name === init.filters.district)?.name,
    },
    found: new Set(storage.get<string[]>("found", [])),
    panel: {
      open: !init.embed && !isPhone() && (session.panel?.open ?? true),
      tab: data.groups.find((g) => g === session.panel?.tab) ?? ALL_TAB,
      openGroups: session.panel?.openGroups ?? [],
    },
    embedOpen: false,
    progressOffer: init.progress ? decodeProgress(init.progress, progressIds) : undefined,
  });
  const [map, setMap] = createSignal<MapController>();
  /** The location whose popup is open on the map, if any. */
  const [openId, setOpenId] = createSignal<string>();
  const [moves, setMoves] = createSignal(0); // bumps on every pan and zoom, so view-dependent things follow
  let pendingFocus: string | undefined = init.id; // a search pick, or ?id=, made before the map is ready

  /** A plain copy: the map compares the filters it gets with the ones it had. */
  const filters = (): Filters => ({ ...state.filters });
  /** Query string for the current filters, plus the current view unless withView is false. */
  const link = (withView = true) => writeUrl(filters(), data.defaultKinds, withView ? map()?.view() : undefined);

  createEffect(
    () => {
      moves();
      if (!keepSession || !map()) return;
      return { query: link().toString(), panel: { ...state.panel, openGroups: [...state.panel.openGroups] } };
    },
    (session) => {
      if (session) storage.set("session", session);
    },
  );

  const saveFound = (found: Set<string>) => {
    setState((s) => {
      s.found = found;
    });
    storage.set("found", [...found]);
  };
  const showKinds = (keys: string[], on: boolean) =>
    setState((s) => {
      const kinds = new Set(s.filters.kinds);
      for (const key of keys) {
        if (on) kinds.add(key);
        else kinds.delete(key);
      }
      s.filters.kinds = kinds;
    });

  const dismissProgress = () =>
    setState((s) => {
      s.progressOffer = undefined;
    });

  const foundByKind = createMemo(() => {
    const tally: Record<string, number> = {};
    for (const id of state.found) {
      const k = itemById.get(id)?.kind;
      if (k) tally[k] = (tally[k] ?? 0) + 1;
    }
    return tally;
  });

  /** Zooms to a location. Before the map has loaded, it is remembered and shown once the map is ready. */
  function focus(id: string, readyMap?: MapController) {
    const it = itemById.get(data.merged.get(id) ?? id);
    if (!it) return;
    showKinds([it.kind], true);
    setState((s) => {
      if (it.district !== s.filters.district) s.filters.district = undefined;
      if (it.edition === "ultimate") s.filters.hideUltimate = false;
      if (isPhone()) s.panel.open = false;
    });
    // readyMap: the caller just set the map; Solid 2 batches writes, so map() would still be stale.
    const ready = readyMap ?? untrack(map);
    if (ready) ready.focus(it.id);
    else pendingFocus = it.id;
  }

  /** Whether a location counts towards progress: collectibles and activities. */
  const trackable = (id: string) => !!data.catBy[itemById.get(id)?.kind ?? ""]?.pinnable;
  const showGuides = () =>
    setState((s) => {
      s.panel.open = true;
      s.panel.tab = GUIDES_TAB;
    });
  const isFound = (id: string) => untrack(() => state.found).has(id);
  const toggleFound = (id: string): boolean => {
    const next = new Set(untrack(() => state.found));
    const on = !next.delete(id);
    if (on) next.add(id);
    saveFound(next);
    return on;
  };
  const guides = createGuideStore({
    storage,
    location,
    base: BASE,
    onGuidesTab: () => state.panel.tab === GUIDES_TAB,
    panelOpen: () => state.panel.open,
    phone: isPhone,
    lang,
    fetchJson: async (path) => {
      const r = await fetch(path);
      return r.ok ? ((await r.json()) as unknown) : undefined;
    },
    isFound: (id) => state.found.has(id),
    toggleFound,
    resolve: (id) => {
      const now = data.merged.get(id) ?? id;
      return itemById.has(now) ? now : undefined;
    },
    trackable,
    focus: (id) => focus(id),
    flyTo: (x, y) => untrack(map)?.flyTo(x, y),
    showPanel: showGuides,
  });

  /** The steps as the map draws them: the draft while editing, else the followed guide. Notes without a spot have no mark. */
  const guideMarks = createMemo(() => {
    const editing = guides.editing();
    const steps = editing ? guides.draft()?.steps : guides.followed()?.guide.steps;
    const marks: GuideMark[] = [];
    steps?.forEach((step, i) => {
      const status = guides.statuses()[i];
      const state = editing ? "todo" : status === "todo" && i === guides.current() ? "current" : status;
      if ("id" in step) {
        const it = itemById.get(data.merged.get(step.id) ?? step.id);
        if (it) marks.push({ n: i + 1, x: it.x, y: it.y, state, id: it.id });
      } else if (step.x !== undefined && step.y !== undefined)
        marks.push({ n: i + 1, x: step.x, y: step.y, state, note: step.note });
    });
    return marks;
  });

  return {
    data,
    init,
    itemById,
    guideMarks,
    state,
    /** For plain assignments; changes that take more than that have a function below. */
    setState,
    map,
    setMap,
    openId,
    setOpenId,
    trackable,
    /** Opens the panel on the Guides tab. */
    showGuides,
    /** What a location is, in the interface language: its own type, else its category's name. */
    typeName: (it: Item) => it.l10n?.type ?? (it.type || data.catBy[it.kind].name),
    /** A link to the map as it is now: filters and view. */
    viewLink: () => `${BASE}?${link()}`,
    moves,
    moved: () => setMoves((n) => n + 1),
    filters,
    link,
    foundByKind,
    /** Collectibles and activities in a district, and how many of them are marked found. */
    districtProgress(name: string) {
      let total = 0,
        got = 0;
      for (const it of data.items)
        if (it.district === name && data.catBy[it.kind]?.pinnable) {
          total++;
          if (state.found.has(it.id)) got++;
        }
      return { got, total };
    },
    /** A link that carries this device's found list. */
    progressLink: () =>
      `${BASE}?progress=${encodeProgress(
        untrack(() => state.found),
        progressIds,
      )}`,
    /** Applies the progress from the link we were opened with, replacing or adding to this device's. */
    takeProgress(mode: "replace" | "add") {
      const { progressOffer: offer, found } = untrack(() => ({ ...state }));
      if (offer?.ok) saveFound(new Set(mode === "replace" ? offer.found : [...found, ...offer.found]));
      dismissProgress();
    },
    dismissProgress,
    isFound,
    /** Returns the new state: Solid 2 batches writes, so reading state.found straight after would be stale. */
    toggleFound,
    guides,
    setPanelOpen: (open: boolean) =>
      setState((s) => {
        s.panel.open = open;
      }),
    showKinds,
    /** Changes some filters, as the Options menu and the ⌘K box do. */
    setFilters: (change: Partial<Filters>) =>
      setState((s) => {
        Object.assign(s.filters, change);
      }),
    /** Whether the 100% checklist is on: just the categories the in-game completion list counts, found ones hidden. */
    checklist() {
      const ck = data.completionKinds;
      return (
        state.filters.hideFound && state.filters.kinds.size === ck.length && ck.every((k) => state.filters.kinds.has(k))
      );
    },
    setChecklist: (on: boolean) =>
      setState((s) => {
        s.filters.kinds = new Set(on ? data.completionKinds : data.defaultKinds);
        s.filters.hideFound = on;
      }),
    /** Shows only one category and fits the map to it. */
    showOnly(kind: string) {
      setState((s) => {
        s.filters.kinds = new Set([kind]);
        if (isPhone()) s.panel.open = false;
      });
      untrack(map)?.showKind(kind);
    },
    /** Shows only the locations inside one district and flies to it. */
    showDistrict(name: string) {
      setState((s) => {
        s.filters.district = name;
        if (isPhone()) s.panel.open = false;
      });
      untrack(map)?.showDistrict(name);
    },
    focus,
    /** Called once by MapView when the map is ready: shows the location picked while it loaded. */
    takePendingFocus() {
      const id = pendingFocus;
      pendingFocus = undefined;
      return id;
    },
  };
}

export type AppState = ReturnType<typeof createAppState>;
export const AppContext = createContext<AppState>();
// Solid 2 throws when this runs outside an <AppContext>, so a missing provider fails loudly.
export const useApp = () => useContext(AppContext);
