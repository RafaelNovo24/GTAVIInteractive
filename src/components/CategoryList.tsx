import { createEffect, For, Show } from "solid-js";
import type { Kind } from "../data";
import { ALL_TAB, GUIDES_TAB, MINE_TAB, useApp } from "../state";
import { MinePanel } from "./MinePanel";
import { L } from "../mine";
import { GuidePanel } from "./GuidePanel";
import { ChevronIcon } from "./icons";
import { t } from "../i18n";

const slug = (group: string) => group.toLowerCase().replace(/[^a-z0-9]+/g, "-");

/**
 * The legend: show or hide everything, then one tab per category group after an All tab that lists every
 * group folded. The tabs share one panel and pick which groups it shows. Every row stays in the page
 * (hidden when not picked), so the rows are always there to find.
 */
export function CategoryList() {
  const app = useApp();
  const tabs = [ALL_TAB, ...app.data.groups, GUIDES_TAB, MINE_TAB];
  const buttons: HTMLButtonElement[] = [];
  const keys = app.data.shownKinds.map((k) => k.key);
  const on = () => keys.filter((key) => app.state.filters.kinds.has(key)).length;
  const pick = (tab: string) =>
    app.setState((s) => {
      s.panel.tab = tab;
    });

  // Arrow keys, Home and End move between tabs and pick the one they land on (the ARIA tabs pattern).
  const onKeyDown = (e: KeyboardEvent) => {
    const i = tabs.indexOf(app.state.panel.tab);
    const rtl = document.dir === "rtl";
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
    const next =
      e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : step ? (i + step + tabs.length) % tabs.length : -1;
    if (next < 0) return;
    e.preventDefault();
    pick(tabs[next]);
    buttons[next].focus();
  };

  return (
    <>
      <div class="quick-actions">
        <button type="button" class="qa-btn" disabled={on() === keys.length} onClick={() => app.showKinds(keys, true)}>
          {t("showAll")}
        </button>
        <button type="button" class="qa-btn" disabled={on() === 0} onClick={() => app.showKinds(keys, false)}>
          {t("hideAll")}
        </button>
        <span class="qa-count">{t("countOf", { got: on(), total: keys.length })}</span>
      </div>
      <div class="tabs" role="tablist" aria-label={t("groupCategories")} onKeyDown={onKeyDown}>
        <For each={tabs}>
          {(tab) => (
            <Tab
              tab={tab}
              selected={app.state.panel.tab === tab}
              ref={(el) => (buttons[tabs.indexOf(tab)] = el)}
              onClick={() => pick(tab)}
            />
          )}
        </For>
      </div>
      <div id="categories" role="tabpanel" aria-labelledby={`tab-${slug(app.state.panel.tab)}`}>
        <For each={app.data.groups}>{(group) => <Group group={group} />}</For>
        <Show when={app.state.panel.tab === GUIDES_TAB}>
          <GuidePanel />
        </Show>
        <Show when={app.state.panel.tab === MINE_TAB}>
          <MinePanel />
        </Show>
      </div>
    </>
  );
}

function Tab(props: { tab: string; selected: boolean; ref: (el: HTMLButtonElement) => void; onClick: () => void }) {
  const app = useApp();
  // Found and total over the group's trackable categories; All and groups with none (Places) get no bar.
  const progress = () => {
    let got = 0,
      total = 0;
    for (const k of app.data.shownKinds)
      if (k.group === props.tab && k.pinnable) {
        total += app.data.counts[k.key];
        got += app.foundByKind()[k.key] ?? 0;
      }
    return { got, total };
  };
  return (
    <button
      type="button"
      role="tab"
      ref={props.ref}
      id={`tab-${slug(props.tab)}`}
      aria-selected={props.selected ? "true" : "false"}
      aria-controls="categories"
      tabindex={props.selected ? 0 : -1}
      onClick={() => props.onClick()}
    >
      {props.tab === ALL_TAB ? t("all") : props.tab === GUIDES_TAB
          ? t("guides")
          : props.tab === MINE_TAB
            ? `${L.mine}${app.state.markers.length ? ` (${app.state.markers.length})` : ""}`
            : app.data.groupName(props.tab)}
      {progress().total > 0 && (
        <>
          <span class="sr">, {t("districtProgress", progress())}</span>
          <i class="meter" aria-hidden="true">
            <b style={{ width: `${(100 * progress().got) / progress().total}%` }} />
          </i>
        </>
      )}
    </button>
  );
}

/** One category group. On the All tab it folds, and stays as you left it; on its own tab it is always open. */
function Group(props: { group: string }) {
  const app = useApp();
  const kinds = () => app.data.shownKinds.filter((k) => k.group === props.group);
  const on = () => kinds().filter((k) => app.state.filters.kinds.has(k.key)).length;
  const onAllTab = () => app.state.panel.tab === ALL_TAB;
  const onToggle = (e: MouseEvent) => {
    e.preventDefault(); // the store decides what is open, not the <details>
    if (!onAllTab()) return;
    app.setState(({ panel }) => {
      panel.openGroups = panel.openGroups.includes(props.group)
        ? panel.openGroups.filter((g) => g !== props.group)
        : [...panel.openGroups, props.group];
    });
  };
  let all!: HTMLInputElement;
  // Some shown, some not: the switch sits halfway. There is no attribute for that, only the property.
  createEffect(
    () => on() > 0 && on() < kinds().length,
    (some) => {
      all.indeterminate = some;
    },
  );
  return (
    <details
      class="group"
      hidden={!onAllTab() && app.state.panel.tab !== props.group}
      open={!onAllTab() || app.state.panel.openGroups.includes(props.group)}
    >
      <summary class="group-head" onClick={onToggle}>
        {onAllTab() && <ChevronIcon />}
        <h2>{app.data.groupName(props.group)}</h2>
        <span class="group-count">{t("shownOf", { on: on(), total: kinds().length })}</span>
        <input
          ref={all}
          class="switch"
          type="checkbox"
          aria-label={`${t("showAll")}: ${app.data.groupName(props.group)}`}
          checked={on() === kinds().length}
          onClick={(e) => e.stopPropagation()}
          onChange={() =>
            app.showKinds(
              kinds().map((k) => k.key),
              on() < kinds().length,
            )
          }
        />
      </summary>
      <For each={kinds()}>{(kind) => <CategoryRow kind={kind} />}</For>
    </details>
  );
}

function CategoryRow(props: { kind: Kind }) {
  const app = useApp();
  const total = () => app.data.counts[props.kind.key];
  return (
    <label class="kind">
      <input
        class="sr"
        type="checkbox"
        name="kinds"
        value={props.kind.key}
        checked={app.state.filters.kinds.has(props.kind.key)}
        onChange={(e) => app.showKinds([props.kind.key], e.currentTarget.checked)}
      />
      <img src={app.map()?.kindIcon(props.kind.key)} alt="" />
      <span class="name">{props.kind.name}</span>
      <button
        type="button"
        class="only-btn"
        aria-label={t("showOnly", { name: props.kind.name })}
        onClick={() => app.showOnly(props.kind.key)}
      >
        {t("only")}
      </button>
      <span class="count">
        {props.kind.pinnable ? t("countOf", { got: app.foundByKind()[props.kind.key] ?? 0, total: total() }) : total()}
      </span>
    </label>
  );
}
