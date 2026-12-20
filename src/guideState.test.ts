import { describe, expect, it } from "vitest";
import { createRoot, createSignal, flush } from "solid-js";
import { decodeGuide, encodeGuide, guideKey, LIMITS, type Guide } from "./guide.ts";
import { createGuideStore, type GuideDeps } from "./guideState";

const guide: Guide = {
  v: 1,
  title: "T",
  author: "A",
  lang: "en",
  steps: [{ id: "a" }, { id: "b" }, { note: "n", x: 1, y: 2 }],
};

function setup(over: Partial<GuideDeps> = {}, disk: Record<string, unknown> = {}) {
  const [found, setFound] = createSignal(new Set<string>());
  const calls: string[] = [];
  const deps: GuideDeps = {
    storage: { get: (k, f) => (disk[k] as never) ?? f, set: (k, v) => void (disk[k] = v) },
    location: { hash: "", search: "" },
    base: "https://x.test/map/",
    onGuidesTab: () => true,
    panelOpen: () => true,
    phone: () => false,
    lang: "pt",
    fetchJson: () => Promise.resolve(undefined),
    isFound: (id) => found().has(id),
    toggleFound: (id) => {
      const next = new Set(found());
      if (!next.delete(id)) next.add(id);
      setFound(next);
      return next.has(id);
    },
    resolve: (id) => id,
    trackable: (id) => id === "a",
    focus: (id) => void calls.push(`focus ${id}`),
    flyTo: (x, y) => void calls.push(`fly ${x},${y}`),
    showPanel: () => void calls.push("panel"),
    ...over,
  };
  return { store: createRoot(() => createGuideStore(deps)), disk, calls, found };
}

describe("guide store", () => {
  it("ticking a non-trackable step persists under guide-ticks and survives re-creation", () => {
    const a = setup();
    a.store.follow(guide);
    flush();
    a.store.tick(1);
    flush();
    expect(a.disk["guide-ticks"]).toEqual({ [guideKey(guide)]: [1] });
    const b = setup({}, a.disk);
    b.store.follow(guide);
    flush();
    expect(b.store.statuses()).toEqual(["todo", "done", "todo"]);
  });

  it("ticking a trackable pin step changes found, not guide-ticks", () => {
    const a = setup();
    a.store.follow(guide);
    flush();
    a.store.tick(0);
    flush();
    expect(a.found().has("a")).toBe(true);
    expect(a.disk["guide-ticks"]).toBeUndefined();
    expect(a.store.statuses()[0]).toBe("done");
    expect(a.store.current()).toBe(1);
  });

  it("load() with #guide=garbage sets error broken and no guide", async () => {
    const a = setup({ location: { hash: "#guide=garbage", search: "" } });
    await a.store.load();
    expect(a.store.error()).toBe("broken");
    expect(a.store.followed()).toBeUndefined();
  });

  it("load() follows a valid #guide=", async () => {
    const a = setup({ location: { hash: `#guide=${await encodeGuide(guide)}`, search: "" } });
    await a.store.load();
    expect(a.store.followed()?.guide).toEqual(guide);
    expect(a.store.error()).toBeUndefined();
  });

  it("load() fetches ?guide=slug, and reports an unknown slug as missing", async () => {
    const paths: string[] = [];
    const fetchJson = (p: string) => (paths.push(p), Promise.resolve(p === "guides/ok.json" ? guide : undefined));
    const ok = setup({ location: { hash: "", search: "?guide=ok" }, fetchJson });
    await ok.store.load();
    expect(ok.store.followed()).toEqual({ guide, slug: "ok" });
    const bad = setup({ location: { hash: "", search: "?guide=nope" }, fetchJson });
    await bad.store.load();
    expect(bad.store.error()).toBe("missing");
    expect(paths).toEqual(["guides/ok.json", "guides/nope.json"]);
  });

  it("next() focuses a pin step, flies to a placed note, and does nothing when finished", () => {
    const a = setup();
    a.store.follow(guide);
    flush();
    a.store.next();
    expect(a.calls).toEqual(["focus a"]);
    a.store.tick(0);
    a.store.tick(1);
    flush();
    a.store.next();
    expect(a.calls).toEqual(["focus a", "fly 1,2"]);
    a.store.tick(2);
    flush();
    a.store.next();
    expect(a.calls).toHaveLength(2);
  });

  it("stop() clears the followed guide", () => {
    const a = setup();
    a.store.follow(guide);
    flush();
    a.store.stop();
    flush();
    expect(a.store.followed()).toBeUndefined();
  });

  it("two ticks in one batch both stick", () => {
    const a = setup();
    a.store.follow(guide);
    flush();
    a.store.tick(1);
    a.store.tick(2);
    flush();
    expect(a.store.statuses()).toEqual(["todo", "done", "done"]);
  });

  it("ticking a removed step does nothing", () => {
    const a = setup({ resolve: (id) => (id === "b" ? undefined : id) });
    a.store.follow(guide);
    flush();
    a.store.tick(1);
    flush();
    expect(a.disk["guide-ticks"]).toBeUndefined();
    expect(a.store.statuses()[1]).toBe("removed");
  });

  it("corrupt stored ticks read as none", () => {
    for (const bad of ["x", [1], { k: "no" }, { k: ["no"] }, null]) {
      const a = setup({}, { "guide-ticks": bad });
      a.store.follow(guide);
      flush();
      expect(a.store.statuses()).toEqual(["todo", "todo", "todo"]);
    }
  });

  it("next(id) from the current step's own location goes on to the next one to do", () => {
    const a = setup();
    a.store.follow(guide);
    flush();
    a.store.next("a");
    a.store.next("b");
    a.store.next();
    expect(a.calls).toEqual(["focus b", "focus a", "focus a"]);
  });

  it("prev(id) goes to the step before that location's, skipping removed ones, and stops at the first", () => {
    const g: Guide = { ...guide, steps: [{ id: "a" }, { id: "gone" }, { id: "b" }] };
    const a = setup({ resolve: (id) => (id === "gone" ? undefined : id) });
    a.store.follow(g);
    flush();
    a.store.prev("b");
    a.store.prev("a");
    expect(a.calls).toEqual(["focus a"]);
  });

  it("prev() on a finished guide goes to the last step", () => {
    const a = setup();
    a.store.follow(guide);
    flush();
    a.store.tick(0);
    a.store.tick(1);
    a.store.tick(2);
    flush();
    a.store.prev();
    expect(a.calls).toEqual(["fly 1,2"]);
  });

  it("prev() with nothing open goes to the step before the current one", () => {
    const a = setup();
    a.store.follow(guide);
    flush();
    a.store.tick(0);
    a.store.tick(1);
    flush();
    a.store.prev();
    expect(a.calls).toEqual(["focus b"]);
  });

  it("next() and go() on a note with no spot open the Guides tab on that step and leave the map", () => {
    const a = setup();
    a.store.follow({ ...guide, steps: [{ note: "first" }, { id: "a" }, { note: "last" }] });
    flush();
    a.store.next();
    flush();
    expect(a.calls).toEqual(["panel"]);
    const first = a.store.shown();
    expect(first?.i).toBe(0);
    a.store.go(2);
    a.store.go(2);
    flush();
    expect(a.calls).toEqual(["panel", "panel", "panel"]);
    expect(a.store.shown()?.i).toBe(2);
    expect(a.store.shown()).not.toBe(first);
  });

  describe("editor", () => {
    it("startNew makes an empty draft in the interface language and edits it", () => {
      const a = setup();
      a.store.startNew();
      flush();
      expect(a.store.editing()).toBe(true);
      expect(a.store.draft()).toMatchObject({ v: 1, title: "", author: "", lang: "pt", steps: [] });
    });

    it("addPin and addNote append; addPin past the step limit refuses", () => {
      const a = setup();
      a.store.startNew();
      a.store.addPin("a");
      a.store.addNote("here", { x: 1, y: 2 });
      a.store.addNote("anywhere");
      flush();
      expect(a.store.draft()?.steps).toEqual([{ id: "a" }, { note: "here", x: 1, y: 2 }, { note: "anywhere" }]);
      a.store.startNew();
      a.store.edit({ ...guide, steps: Array.from({ length: LIMITS.steps }, (_, i) => ({ id: "p" + i })) });
      a.store.addPin("late");
      a.store.addNote("late");
      flush();
      expect(a.store.draft()?.steps).toHaveLength(LIMITS.steps);
    });

    it("addNote refuses an empty or over-long note", () => {
      const a = setup();
      a.store.startNew();
      a.store.addNote("   ");
      a.store.addNote("x".repeat(LIMITS.text + 1));
      flush();
      expect(a.store.draft()?.steps).toEqual([]);
    });

    it("move(0, 2) reorders and remove drops a step", () => {
      const a = setup();
      a.store.edit(guide);
      a.store.move(0, 2);
      flush();
      expect(a.store.draft()?.steps).toEqual([{ id: "b" }, { note: "n", x: 1, y: 2 }, { id: "a" }]);
      a.store.move(0, 9);
      a.store.remove(1);
      flush();
      expect(a.store.draft()?.steps).toEqual([{ id: "b" }, { id: "a" }]);
    });

    it("setMeta and setTip enforce limits", () => {
      const a = setup();
      a.store.edit(guide);
      a.store.setMeta({ title: "New", intro: "hi" });
      a.store.setMeta({ author: "x".repeat(LIMITS.author + 1) });
      a.store.setTip(0, "careful");
      a.store.setTip(1, "y".repeat(LIMITS.text + 1));
      a.store.setTip(2, "no tips on notes");
      flush();
      expect(a.store.draft()).toMatchObject({ title: "New", author: "A", intro: "hi" });
      expect(a.store.draft()?.steps).toEqual([{ id: "a", tip: "careful" }, { id: "b" }, { note: "n", x: 1, y: 2 }]);
      a.store.setTip(0, "");
      flush();
      expect(a.store.draft()?.steps[0]).toEqual({ id: "a" });
    });

    it("the draft survives re-creation", () => {
      const a = setup();
      a.store.startNew();
      a.store.setMeta({ title: "Mine" });
      a.store.addPin("a");
      flush();
      expect(a.disk["guide-draft"]).toMatchObject({ title: "Mine" });
      const b = setup({}, a.disk);
      expect(b.store.draft()).toMatchObject({ title: "Mine", steps: [{ id: "a" }] });
      expect(b.store.editing()).toBe(false);
      expect(setup({}, { "guide-draft": { v: 2 } }).store.draft()).toBeUndefined();
    });

    it("picking is off when the Guides tab is not showing, or the panel is closed on a wide screen", () => {
      const [tab, setTab] = createSignal(true);
      const [open, setOpen] = createSignal(true);
      const [phone, setPhone] = createSignal(false);
      const a = setup({ onGuidesTab: tab, panelOpen: open, phone });
      a.store.startNew();
      a.store.place("x");
      flush();
      expect(a.store.picking()).toBe("point");
      setTab(false);
      flush();
      expect(a.store.picking()).toBeUndefined();
      setTab(true);
      setOpen(false);
      flush();
      expect(a.store.picking()).toBeUndefined();
      setPhone(true); // a phone closes its panel to show the map
      flush();
      expect(a.store.picking()).toBe("point");
    });

    it("edit() of a gallery guide drops license and copies the steps", () => {
      const a = setup();
      const gallery: Guide = { ...guide, license: "CC-BY-4.0" };
      a.store.edit(gallery);
      flush();
      expect(a.store.draft()?.license).toBeUndefined();
      expect(a.store.draft()?.steps).toEqual(gallery.steps);
      expect(a.store.draft()?.steps).not.toBe(gallery.steps);
      expect(a.store.editing()).toBe(true);
      a.store.stopEditing();
      flush();
      expect(a.store.editing()).toBe(false);
    });

    it("shareLink is BASE#guide=code of the draft", async () => {
      const a = setup();
      a.store.edit(guide);
      flush();
      const link = await a.store.shareLink();
      expect(link.startsWith("https://x.test/map/#guide=")).toBe(true);
      expect(await decodeGuide(link.split("#guide=")[1])).toEqual(a.store.draft());
    });

    it("picking is pin while editing, point while placing a note, and Escape-able", () => {
      const a = setup();
      expect(a.store.picking()).toBeUndefined();
      a.store.startNew();
      flush();
      expect(a.store.picking()).toBe("pin");
      a.store.place("look here");
      flush();
      expect(a.store.picking()).toBe("point");
      a.store.pickPoint(3, 4);
      flush();
      expect(a.store.draft()?.steps).toEqual([{ note: "look here", x: 3, y: 4 }]);
      expect(a.store.picking()).toBe("pin");
      a.store.place("x");
      a.store.cancelPlace();
      flush();
      expect(a.store.picking()).toBe("pin");
      a.store.stopEditing();
      flush();
      expect(a.store.picking()).toBeUndefined();
    });
  });
});
