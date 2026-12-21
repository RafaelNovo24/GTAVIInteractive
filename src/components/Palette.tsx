import { createEffect, createMemo, createSignal, For, Show, type Accessor } from "solid-js";
import { BASE, useApp } from "../state";
import type { Item } from "../data";
import { normalize } from "../search";
import { copy } from "../copy";
import { t } from "../i18n";
import type { Key } from "../i18n/en";
import { searchGroups, type Option } from "./Search";
import { SearchIcon } from "./icons";

/** A row in the box: a search result, or an action with a glyph, an on/off state and its one-letter key. */
type Row = Omit<Option, "run"> & {
  glyph?: string;
  state?: string;
  on?: boolean;
  key?: string;
  /** Stays open after running, so the state pill or "Copied" can be seen. */
  stay?: boolean;
  /** Gets the row's label, which copy() relabels "Copied". */
  run: (label: HTMLElement) => void;
};
type Section = { name: string; rows: Row[] };
type Chip = "all" | "locations" | "districts" | "categories" | "actions" | "guides";
const CHIPS: { key: Chip; label: Key }[] = [
  { key: "all", label: "all" },
  { key: "locations", label: "groupLocations" },
  { key: "districts", label: "groupDistricts" },
  { key: "categories", label: "groupCategories" },
  { key: "actions", label: "groupActions" },
  { key: "guides", label: "guides" },
];

/**
 * The ⌘K box: search, as in the panel, plus actions (the Options and ⋯ menus, guides, the open place).
 * Chips narrow it to one kind; Tab and Shift+Tab move between them. With a place's card open and nothing
 * typed, it leads with that place. A native modal dialog, so Escape, focus and the backdrop come free.
 */
export function Palette(props: {
  open: Accessor<boolean>;
  onClose: () => void;
  letters: Accessor<boolean>;
  onHelp: () => void;
}) {
  const app = useApp();
  const [query, setQuery] = createSignal("");
  const [chip, setChip] = createSignal<Chip>("all");
  const [active, setActive] = createSignal(0);
  const { results, groups } = searchGroups(app, query);
  let dialog!: HTMLDialogElement;
  let input!: HTMLInputElement;

  createEffect(
    () => props.open(),
    (open) => {
      if (open && !dialog.open) {
        setQuery("");
        setChip("all");
        setActive(0);
        dialog.showModal();
        input.focus();
      }
      if (!open && dialog.open) dialog.close();
    },
  );

  const letter = (k: string) => (props.letters() ? k : undefined);
  const onOff = (on: boolean) => ({ on, state: t(on ? "on" : "off"), stay: true });
  const copyRow = (id: string, label: string, link: () => string, detail?: string): Row => ({
    id,
    glyph: "⧉",
    label,
    detail,
    stay: true,
    run: (el) => void copy(link(), el),
  });
  const f = () => app.state.filters;

  const actions = (): Row[] => [
    { ...copyRow("share-progress", t("shareProgress"), app.progressLink, t("shareProgressTitle")), glyph: "↗" },
    {
      id: "hide-found",
      glyph: "◐",
      label: t("hideFound"),
      key: letter("H"),
      run: () => app.setFilters({ hideFound: !f().hideFound }),
      ...onOff(f().hideFound),
    },
    {
      id: "base-map",
      glyph: "☾",
      label: t("baseMap"),
      detail: `Game / ${t("night")} / ${t("day")}`,
      state: f().style === "game" ? "Game" : t(f().style as "night" | "day"),
      stay: true,
      run: () => app.setFilters({ style: f().style === "game" ? "night" : f().style === "night" ? "day" : "game" }),
    },
    {
      id: "labels",
      glyph: "⌗",
      label: t("districts"),
      run: () => app.setFilters({ labels: !f().labels }),
      ...onOff(f().labels),
    },
    {
      id: "checklist",
      glyph: "✓",
      label: t("completionChecklist"),
      run: () => app.setChecklist(!app.checklist()),
      ...onOff(app.checklist()),
    },
    {
      id: "edition",
      glyph: "★",
      label: t("standardEdition"),
      run: () => app.setFilters({ hideUltimate: !f().hideUltimate }),
      ...onOff(!!f().hideUltimate),
    },
    {
      id: "panel",
      glyph: "◧",
      label: t("keyPanel"),
      key: letter("["),
      run: () => app.setPanelOpen(!app.state.panel.open),
      ...onOff(app.state.panel.open),
    },
    copyRow("copy-view", t("copyViewLink"), app.viewLink),
    {
      id: "embed",
      glyph: "‹›",
      label: t("embedMap"),
      run: () =>
        app.setState((s) => {
          s.embedOpen = true;
        }),
    },
    { id: "help", glyph: "?", label: t("keyHelp"), key: "?", run: props.onHelp },
  ];

  const guideRows = (): Row[] => {
    const g = app.guides;
    const followed = g.followed();
    return [
      ...(followed
        ? [
            {
              id: "guide-next",
              glyph: "→",
              label: t("nextStep"),
              detail: followed.guide.title,
              key: letter("J"),
              run: () => g.next(app.openId()),
            },
            { id: "guide-prev", glyph: "←", label: t("prevStep"), key: letter("K"), run: () => g.prev(app.openId()) },
            { id: "guide-stop", glyph: "×", label: t("guideStop"), run: () => g.stop() },
          ]
        : []),
      { id: "guides-tab", glyph: "☰", label: t("guides"), run: app.showGuides },
      {
        id: "guide-new",
        glyph: "+",
        label: t(g.draft() ? "guideEdit" : "guideNew"),
        run: () => {
          app.showGuides();
          g.startNew();
        },
      },
    ];
  };

  /** What to do to the open place: the same as its card's buttons. */
  const placeRows = (it: Item): Row[] => [
    ...(app.trackable(it.id)
      ? [
          {
            id: "place-found",
            glyph: "✓",
            label: t(app.state.found.has(it.id) ? "foundBtn" : "markFound"),
            key: letter("F"),
            stay: true,
            run: () => void app.toggleFound(it.id),
          },
          {
            id: "place-next",
            glyph: "→",
            label: t("nextNearby"),
            key: letter("N"),
            run: () => void app.map()?.nextNearby(it.id),
          },
        ]
      : []),
    copyRow("place-copy", t("copyPlaceLink"), () => `${BASE}?id=${encodeURIComponent(it.id)}`),
  ];

  /** Actions whose label has every word typed. */
  const matching = (rows: Row[]) => {
    const words = normalize(query()).split(" ").filter(Boolean);
    return rows.filter((r) => words.every((w) => normalize(`${r.label} ${r.detail ?? ""}`).includes(w)));
  };

  /** The open place, when the box leads with it: All chip, nothing typed. */
  const place = createMemo(() => {
    const id = app.openId();
    return id && chip() === "all" && !query().trim() ? app.itemById.get(id) : undefined;
  });

  const sections = createMemo((): Section[] => {
    const c = chip();
    const out: Section[] = [];
    const it = place();
    if (it) out.push({ name: it.label, rows: placeRows(it) });
    if (c === "all" || c === "actions") out.push({ name: t("groupActions"), rows: matching(actions()) });
    if (c === "all" || c === "guides") out.push({ name: t("guides"), rows: matching(guideRows()) });
    // After the few actions, so "night" or "hide" picks the action with one Enter.
    for (const g of groups()) if (c === "all" || c === g.key) out.push({ name: g.name, rows: g.options });
    return out.filter((s) => s.rows.length > 0);
  });
  const rows = createMemo(() => sections().flatMap((s) => s.rows));
  const positions = createMemo(() => new Map(rows().map((r, i) => [r.id, i])));
  const indexOf = (r: Row) => positions().get(r.id) ?? -1;
  const rowId = (i: number) => `palette-option-${i}`;

  const pick = (r: Row) => {
    const label = document.getElementById(rowId(indexOf(r)))!.querySelector("bdi")!;
    // Close first: closing hands focus back to where it was, which would take it from a popup that opens.
    if (!r.stay) props.onClose();
    r.run(label);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const n = rows().length;
    if (e.key === "ArrowDown" && n) setActive((a) => (a + 1) % n);
    else if (e.key === "ArrowUp" && n) setActive((a) => (a - 1 + n) % n);
    else if (e.key === "Enter" && n) pick(rows()[Math.min(active(), n - 1)]);
    else if (e.key === "Tab") {
      const i = CHIPS.findIndex((x) => x.key === chip());
      setChip(CHIPS[(i + (e.shiftKey ? CHIPS.length - 1 : 1)) % CHIPS.length].key);
      setActive(0);
    } else return;
    e.preventDefault();
  };

  // Keeps the active row in sight as the arrows move it. An effect, because setActive is batched:
  // active() read straight after it is still the old row.
  createEffect(active, (i) => document.getElementById(rowId(i))?.scrollIntoView({ block: "nearest" }));

  return (
    <dialog
      ref={dialog}
      class="palette"
      aria-label={t("paletteLabel")}
      onClose={() => props.onClose()}
      onClick={(e) => {
        if (e.target === dialog) props.onClose(); // the backdrop
      }}
    >
      <div class="palette-in">
        <SearchIcon />
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-label={t("searchLabel")}
          aria-keyshortcuts="Meta+K Control+K /"
          aria-autocomplete="list"
          aria-controls="palette-results"
          aria-expanded={rows().length > 0 ? "true" : "false"}
          aria-activedescendant={rows().length ? rowId(Math.min(active(), rows().length - 1)) : undefined}
          placeholder={t("palettePlaceholder")}
          autocomplete="off"
          value={query()}
          onInput={(e) => {
            setQuery(e.currentTarget.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
        <kbd aria-hidden="true">Esc</kbd>
      </div>
      <div class="palette-chips" role="radiogroup" aria-label={t("filters")}>
        <For each={CHIPS}>
          {(c) => (
            <button
              type="button"
              role="radio"
              tabindex="-1"
              class="palette-chip"
              aria-checked={chip() === c.key ? "true" : "false"}
              onClick={() => {
                setChip(c.key);
                setActive(0);
                input.focus();
              }}
            >
              {t(c.label)}
            </button>
          )}
        </For>
      </div>
      <div id="palette-results" class="palette-list" role="listbox" aria-label={t("searchResults")}>
        <Show when={place()}>
          {(it) => (
            <div class="palette-place" aria-hidden="true">
              <img src={app.map()?.itemIcon(it())} alt="" />
              <span>
                <b>
                  <bdi>{it().label}</bdi>
                </b>
                <small>{[app.typeName(it()), it().district].filter(Boolean).join(", ")}</small>
              </span>
            </div>
          )}
        </Show>
        <For each={sections()}>
          {(s, i) => (
            <div role="group" aria-label={s.name} class="result-group">
              <Show when={!(i() === 0 && place())}>
                <p class="result-head" aria-hidden="true">
                  {s.name}
                </p>
              </Show>
              <For each={s.rows}>
                {(r) => (
                  <div
                    id={rowId(indexOf(r))}
                    role="option"
                    class="result"
                    aria-selected={indexOf(r) === active() ? "true" : "false"}
                    onMouseEnter={() => setActive(indexOf(r))}
                    onClick={() => {
                      pick(r);
                      if (r.stay) input.focus();
                    }}
                  >
                    <Show
                      when={r.icon}
                      fallback={
                        <span
                          class={r.glyph ? "palette-glyph" : r.pin ? "result-pin" : "result-dot"}
                          aria-hidden="true"
                        >
                          {r.glyph}
                        </span>
                      }
                    >
                      <img src={r.icon} alt="" />
                    </Show>
                    <span class="palette-text">
                      <bdi>{r.label}</bdi>
                      <Show when={r.detail}>
                        <small>{r.detail}</small>
                      </Show>
                    </span>
                    <Show when={r.state}>
                      <span class={r.on ? "palette-state on" : "palette-state"}>{r.state}</span>
                    </Show>
                    <Show when={r.key}>
                      <kbd aria-hidden="true">{r.key}</kbd>
                    </Show>
                  </div>
                )}
              </For>
            </div>
          )}
        </For>
        <Show when={results().more > 0 && (chip() === "all" || chip() === "locations")}>
          <p class="result-note">{t("moreResults", { n: results().more })}</p>
        </Show>
        <Show when={query().trim().length >= 2 && rows().length === 0}>
          <p class="result-note" role="status">
            {t("noMatches", { query: query().trim() })}
          </p>
        </Show>
      </div>
      <div class="palette-foot" aria-hidden="true">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> {t("hintMove")}
        </span>
        <span>
          <kbd>↵</kbd> {t("hintPick")}
        </span>
        <span>
          <kbd>Tab</kbd> {t("hintFilter")}
        </span>
      </div>
    </dialog>
  );
}
