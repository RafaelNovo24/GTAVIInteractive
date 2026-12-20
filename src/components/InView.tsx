import { createMemo, For, Show } from "solid-js";
import type { Item } from "../data";
import { useApp } from "../state";
import { ChevronIcon } from "./icons";
import { t } from "../i18n";

const LIMIT = 40;

/**
 * The locations currently on screen as a list of buttons: a keyboard and screen-reader way to reach
 * the pins, which are drawn on a canvas. Follows the filters and the view as you pan and zoom.
 */
export function InView() {
  const app = useApp();
  const list = createMemo(() => {
    app.moves();
    void app.state.found; // the map hides found ones itself
    return app.map()?.inView(app.filters(), LIMIT) ?? { total: 0, items: [] as Item[] };
  });

  return (
    <details class="group in-view">
      <summary class="group-head">
        <h2>
          {t("inView")} <span class="count">({list().total})</span>
        </h2>
        <ChevronIcon />
      </summary>
      <Show when={list().total > LIMIT}>
        <p class="hint">{t("inViewHint", { limit: LIMIT, total: list().total })}</p>
      </Show>
      <ul aria-label={t("inViewList")}>
        <For each={list().items}>{(it) => <InViewRow item={it} />}</For>
      </ul>
    </details>
  );
}

function InViewRow(props: { item: Item }) {
  const app = useApp();
  const done = () => app.state.found.has(props.item.id);
  return (
    <li>
      <button type="button" onClick={() => app.focus(props.item.id)}>
        <img src={app.map()?.itemIcon(props.item)} alt="" />
        <span>
          <bdi>{props.item.label}</bdi>
          <small>
            {app.typeName(props.item)}
            {done() ? t("foundSuffix") : ""}
          </small>
        </span>
      </button>
    </li>
  );
}
