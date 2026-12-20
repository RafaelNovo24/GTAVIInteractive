import { createEffect, createMemo, createSignal, For, Show, type Accessor } from "solid-js";
import { buildIndex, search } from "../search";
import { useApp, type AppState } from "../state";
import type { Data, Item } from "../data";
import { SearchIcon } from "./icons";
import { t } from "../i18n";
import { MOD } from "../shortcuts";

export type Option = { id: string; label: string; detail?: string; icon?: string; pin?: boolean; run: () => void };
export type Group = { key: "districts" | "categories" | "locations"; name: string; options: Option[] };

// One index for both search boxes, built on the first search rather than at load.
const indexes = new WeakMap<Data, ReturnType<typeof buildIndex<Item>>>();
const indexFor = (data: Data) => {
  let index = indexes.get(data);
  if (!index) {
    index = buildIndex(data.items, (kind) => `${data.catBy[kind].name} ${data.catBy[kind].orig}`);
    indexes.set(data, index);
  }
  return index;
};

/** Search results as groups of options, shared by the panel's search and the ⌘K box. */
export function searchGroups(app: AppState, query: Accessor<string>) {
  const districts = app.data.districts.map((d) => d.name);
  const categories = app.data.shownKinds.map((k) => ({ kind: k.key, name: k.name, alt: k.orig }));
  const results = createMemo(() => search(query().trim() ? indexFor(app.data) : [], query(), districts, categories));
  const groups = createMemo((): Group[] => {
    const r = results();
    return [
      {
        key: "districts" as const,
        name: t("groupDistricts"),
        options: r.districts.map((d) => {
          const { got, total } = app.districtProgress(d.name);
          return {
            id: `district-${d.name}`,
            label: d.name,
            detail: t("showOnlyDistrict", {
              progress: total ? t("districtProgress", { got, total }) : t("nLocations", { n: d.count }),
            }),
            pin: true,
            run: () => app.showDistrict(d.name),
          };
        }),
      },
      {
        key: "categories" as const,
        name: t("groupCategories"),
        options: r.categories.map((c) => ({
          id: `kind-${c.kind}`,
          label: c.name,
          detail: t("showOnlyThese", { n: c.count }),
          icon: app.map()?.kindIcon(c.kind),
          run: () => app.showOnly(c.kind),
        })),
      },
      {
        key: "locations" as const,
        name: t("groupLocations"),
        options: r.items.map((it) => ({
          id: `item-${it.id}`,
          label: it.label,
          detail: [app.typeName(it), it.district, app.state.found.has(it.id) && t("found")].filter(Boolean).join(", "),
          icon: app.map()?.itemIcon(it),
          run: () => app.focus(it.id),
        })),
      },
    ].filter((g) => g.options.length > 0);
  });
  return { results, groups };
}

/**
 * Finds districts, categories and locations by anything a player might type: a name, what it is, its
 * district or area, or the real-world place it is based on. Up and down move through the results,
 * Enter picks one, Escape clears. ⌘K or "/" opens the same search in the middle of the screen (Palette).
 */
export function Search() {
  const app = useApp();
  const [query, setQuery] = createSignal("");
  const [active, setActive] = createSignal(0);
  const { results, groups } = searchGroups(app, query);

  const options = createMemo(() => groups().flatMap((g) => g.options));
  const searching = () => query().trim().length >= 2;
  const optionId = (i: number) => `search-option-${i}`;
  const indexOf = (o: Option) => options().indexOf(o);

  const onKeyDown = (e: KeyboardEvent) => {
    const n = options().length;
    if (e.key === "ArrowDown" && n) setActive((a) => (a + 1) % n);
    else if (e.key === "ArrowUp" && n) setActive((a) => (a - 1 + n) % n);
    else if (e.key === "Enter" && n) options()[Math.min(active(), n - 1)].run();
    else if (e.key === "Escape") setQuery("");
    else return;
    e.preventDefault();
  };

  // Keeps the active row in sight as the arrows move it. An effect, because setActive is batched:
  // active() read straight after it is still the old row.
  createEffect(active, (i) => document.getElementById(optionId(i))?.scrollIntoView({ block: "nearest" }));

  return (
    <>
      <div class="search">
        <SearchIcon />
        <input
          id="q"
          type="search"
          role="combobox"
          aria-label={t("searchLabel")}
          aria-autocomplete="list"
          aria-controls="results"
          aria-expanded={options().length > 0 ? "true" : "false"}
          aria-activedescendant={options().length ? optionId(Math.min(active(), options().length - 1)) : undefined}
          placeholder={t("searchPlaceholder")}
          autocomplete="off"
          value={query()}
          onInput={(e) => {
            setQuery(e.currentTarget.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
        <kbd class="search-key" aria-hidden="true">
          {MOD} K
        </kbd>
      </div>
      <Show when={results().fuzzy && options().length > 0}>
        <p class="result-note" role="status">
          {t("fuzzyNote", { query: query().trim() })}
        </p>
      </Show>
      <div id="results" role="listbox" aria-label={t("searchResults")}>
        <For each={groups()}>
          {(group) => (
            <div role="group" aria-label={group.name} class="result-group">
              <p class="result-head" aria-hidden="true">
                {group.name}
              </p>
              <For each={group.options}>
                {(o) => (
                  <div
                    id={optionId(indexOf(o))}
                    role="option"
                    class="result"
                    aria-selected={indexOf(o) === active() ? "true" : "false"}
                    onMouseEnter={() => setActive(indexOf(o))}
                    onClick={() => o.run()}
                  >
                    <Show
                      when={o.icon}
                      fallback={<span class={o.pin ? "result-pin" : "result-dot"} aria-hidden="true" />}
                    >
                      <img src={o.icon} alt="" />
                    </Show>
                    <span>
                      <bdi>{o.label}</bdi>
                      <small>{o.detail}</small>
                    </span>
                  </div>
                )}
              </For>
            </div>
          )}
        </For>
        <Show when={results().more > 0}>
          <p class="result-note">{t("moreResults", { n: results().more })}</p>
        </Show>
      </div>
      <Show when={searching() && options().length === 0}>
        <p class="result-note" role="status">
          {t("noMatches", { query: query().trim() })}
        </p>
      </Show>
    </>
  );
}
