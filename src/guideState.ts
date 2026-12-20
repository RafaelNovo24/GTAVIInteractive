// The guide being followed: which one, its per-guide ticks, and the step to go to next.

import { createMemo, createSignal, untrack } from "solid-js";
import {
  currentStep,
  decodeGuide,
  encodeGuide,
  guideKey,
  LIMITS,
  parseGuide,
  stepStatus,
  type Guide,
  type Step,
  type StepCtx,
} from "./guide.ts";

export type GuideDeps = {
  storage: { get: <T>(key: string, fallback: T) => T; set: (key: string, value: unknown) => void };
  location: { hash: string; search: string };
  /** The page address without query or fragment, which a share link is built on. */
  base: string;
  /** Whether the Guides tab is showing, the only place the draft is edited. */
  onGuidesTab: () => boolean;
  panelOpen: () => boolean;
  /** A phone's panel covers the map, so it is closed while pins are picked. */
  phone: () => boolean;
  /** The interface language, which a new draft is written in. */
  lang: string;
  fetchJson: (path: string) => Promise<unknown>;
  isFound: (id: string) => boolean;
  toggleFound: (id: string) => boolean;
  /** The current id of a location, following merges, or undefined once it is gone. */
  resolve: (id: string) => string | undefined;
  /** Whether a location's category is tracked as found. */
  trackable: (id: string) => boolean;
  focus: (id: string) => void;
  flyTo: (x: number, y: number) => void;
  /** Opens the panel on the Guides tab, for a step with no spot on the map. */
  showPanel: () => void;
};

/** inline is the #guide= code a link's own guide came in, kept so the address bar can keep it. */
type Followed = { guide: Guide; slug?: string; inline?: string };
const TICKS = "guide-ticks";
const DRAFT = "guide-draft";

/** The stored draft, or undefined when it is missing or damaged. A draft may still have no title. */
function readDraft(raw: unknown): Guide | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const title = (raw as { title?: unknown }).title;
  const g = parseGuide({ ...raw, title: title || "-" });
  return g && { ...g, title: title ? g.title : "" };
}

export function createGuideStore(deps: GuideDeps) {
  const [followed, setFollowed] = createSignal<Followed>();
  const [error, setError] = createSignal<"broken" | "missing">();
  // The step the Guides tab scrolls to and highlights. A fresh object each time, so the same step scrolls again.
  const [shown, setShown] = createSignal<{ i: number }>();
  // Corrupt storage (not a plain object of number arrays) counts as no ticks.
  const stored = deps.storage.get<unknown>(TICKS, {});
  let latest: Record<string, number[]> =
    typeof stored === "object" &&
    stored !== null &&
    !Array.isArray(stored) &&
    Object.values(stored).every((v) => Array.isArray(v) && v.every((n) => typeof n === "number"))
      ? (stored as Record<string, number[]>)
      : {};
  const [ticks, setTicks] = createSignal(latest);
  const key = createMemo(() => {
    const f = followed();
    return f ? guideKey(f.guide) : "";
  });

  // isFound reads state.found, so statuses follow found changes.
  const ctx = (): StepCtx => ({
    resolve: deps.resolve,
    trackable: deps.trackable,
    found: deps.isFound,
    ticked: new Set(ticks()[key()]),
  });
  const statuses = createMemo(() => {
    const f = followed();
    return f ? f.guide.steps.map((s, i) => stepStatus(s, i, ctx())) : [];
  });
  const current = createMemo(() => {
    const f = followed();
    return f ? currentStep(f.guide, ctx()) : -1;
  });

  // The draft being made. It lives in storage, so closing the page loses nothing.
  // latestDraft is read by edits, not the signal: Solid batches writes, so a second edit in one batch would lose the first.
  let latestDraft = readDraft(deps.storage.get<unknown>(DRAFT, undefined));
  const [draft, setDraft] = createSignal(latestDraft);
  const [editing, setEditing] = createSignal(false);
  // The note typed in the panel while its spot is picked on the map.
  const [pending, setPending] = createSignal<string>();
  // Map clicks only build the draft while its editor is in view: on the Guides tab, with the panel open
  // (a phone's panel is closed to show the map).
  const picking = (): "pin" | "point" | undefined => {
    if (!editing() || !deps.onGuidesTab() || !(deps.panelOpen() || deps.phone())) return undefined;
    return pending() !== undefined ? "point" : "pin";
  };
  const save = (g: Guide) => {
    latestDraft = g;
    setDraft(g);
    deps.storage.set(DRAFT, g);
  };
  /** Changes the draft with one function of it; returning nothing refuses the change. */
  const change = (fn: (g: Guide) => Guide | undefined) => {
    const next = latestDraft && fn(latestDraft);
    if (next) save(next);
  };
  const append = (step: Step) =>
    change((g) => (g.steps.length < LIMITS.steps ? { ...g, steps: [...g.steps, step] } : undefined));
  const addNote = (note: string, at?: { x: number; y: number }) => {
    const text = note.trim();
    if (text && text.length <= LIMITS.text) append(at ? { note: text, ...at } : { note: text });
  };

  function follow(guide: Guide, slug?: string, inline?: string) {
    setError(undefined);
    setShown(undefined);
    setFollowed({ guide, slug, inline });
  }

  /** The followed guide's step at a location, or -1. */
  function stepOf(id: string) {
    const now = deps.resolve(id);
    return untrack(followed)?.guide.steps.findIndex((s) => "id" in s && deps.resolve(s.id) === now) ?? -1;
  }

  function go(i: number) {
    const step = untrack(followed)?.guide.steps[i];
    if (!step || untrack(statuses)[i] === "removed") return;
    if ("id" in step) deps.focus(step.id);
    else if (step.x !== undefined && step.y !== undefined) deps.flyTo(step.x, step.y);
    else {
      setShown({ i });
      deps.showPanel();
    }
  }

  return {
    followed,
    error,
    shown,
    statuses,
    current,
    follow,
    stop: () => setFollowed(undefined),
    draft,
    editing,
    picking,
    pending,
    startNew() {
      if (!latestDraft) save({ v: 1, title: "", author: "", lang: deps.lang, steps: [] });
      setEditing(true);
    },
    /** Copy and edit: the guide becomes the draft, without the licence, which is the gallery's to give. */
    edit(g: Guide) {
      const copy: Guide = { ...g, steps: [...g.steps] };
      delete copy.license;
      save(copy);
      setEditing(true);
    },
    stopEditing() {
      setPending(undefined);
      setEditing(false);
    },
    addPin: (id: string) => append({ id }),
    addNote,
    /** Starts placing a note: its text is kept while the next map click picks the spot. */
    place: (note: string) => setPending(note),
    cancelPlace: () => setPending(undefined),
    pickPoint(x: number, y: number) {
      const note = untrack(pending);
      setPending(undefined);
      if (note !== undefined) addNote(note, { x, y });
    },
    move(from: number, to: number) {
      change((g) => {
        if (!g.steps[from] || !g.steps[to] || from === to) return undefined;
        const steps = [...g.steps];
        steps.splice(to, 0, ...steps.splice(from, 1));
        return { ...g, steps };
      });
    },
    remove: (i: number) => change((g) => (g.steps[i] ? { ...g, steps: g.steps.filter((_, j) => j !== i) } : undefined)),
    setMeta(m: Partial<Pick<Guide, "title" | "author" | "intro">>) {
      change((g) =>
        (["title", "author", "intro"] as const).every((k) => (m[k]?.length ?? 0) <= LIMITS[k])
          ? { ...g, ...m }
          : undefined,
      );
    },
    /** A tip goes on a location step; an empty one removes it. */
    setTip(i: number, tip: string) {
      change((g) => {
        const step = g.steps[i];
        if (!step || !("id" in step) || tip.length > LIMITS.text) return undefined;
        const steps = [...g.steps];
        steps[i] = tip ? { id: step.id, tip } : { id: step.id };
        return { ...g, steps };
      });
    },
    async shareLink() {
      const g = latestDraft;
      return `${deps.base}#guide=${g ? await encodeGuide(g) : ""}`;
    },
    async load() {
      const { hash, search } = deps.location;
      const inline = /^#guide=(.+)$/.exec(hash)?.[1];
      if (inline !== undefined) {
        const g = await decodeGuide(inline);
        if (g) follow(g, undefined, inline);
        else setError("broken");
        return;
      }
      const slug = new URLSearchParams(search).get("guide");
      if (!slug) return;
      let g: Guide | undefined;
      try {
        g = /^[\w-]+$/.test(slug) ? parseGuide(await deps.fetchJson(`guides/${slug}.json`)) : undefined;
      } catch {
        g = undefined;
      }
      if (g) follow(g, slug);
      else setError("missing");
    },
    tick(i: number) {
      const f = untrack(followed);
      const step = f?.guide.steps[i];
      if (!f || !step || untrack(statuses)[i] === "removed") return;
      if ("id" in step) {
        const id = deps.resolve(step.id);
        if (id !== undefined && deps.trackable(id)) return void deps.toggleFound(id);
      }
      // Read from latest, not the signal: Solid batches writes, so a second tick in one batch would lose the first.
      const k = untrack(key);
      const set = new Set(latest[k]);
      if (!set.delete(i)) set.add(i);
      latest = { ...latest, [k]: [...set].sort((a, b) => a - b) };
      setTicks(latest);
      deps.storage.set(TICKS, latest);
    },
    /** Whether a location is a step of the guide being followed. */
    includes: (id: string) => stepOf(id) >= 0,
    /** Goes to one step: its location's popup, a note's spot on the map, or a note without one in the Guides tab. */
    go,
    /**
     * Goes to the first step still to do. From a location's popup (fromId): when that location is the
     * current step, the next one to do after it, so the button never reopens the same popup.
     */
    next(fromId?: string) {
      const f = untrack(followed);
      const cur = untrack(current);
      const step = f?.guide.steps[cur];
      if (f && step && fromId !== undefined && "id" in step && deps.resolve(step.id) === deps.resolve(fromId)) {
        const after = untrack(statuses).findIndex((s, i) => i > cur && s === "todo");
        if (after >= 0) return go(after);
      }
      go(cur);
    },
    /**
     * Goes back one step: the one before the open location's step (fromId), else the one before the
     * current step (the last one when the guide is done). Removed steps are skipped; on the first step it does nothing.
     */
    prev(fromId?: string) {
      if (!untrack(followed)) return;
      const at = fromId === undefined ? -1 : stepOf(fromId);
      // Nothing open: back from the current step, or from past the last once every step is done.
      const from = at >= 0 ? at : untrack(current) >= 0 ? untrack(current) : untrack(statuses).length;
      const st = untrack(statuses);
      for (let i = from - 1; i >= 0; i--) if (st[i] !== "removed") return go(i);
    },
  };
}
