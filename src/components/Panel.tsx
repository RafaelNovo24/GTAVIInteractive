import { createEffect, untrack } from "solid-js";
import { useApp } from "../state";
import { Brand } from "./Brand";
import { Search } from "./Search";
import { MapOptions } from "./MapOptions";
import { CategoryList } from "./CategoryList";
import { InView } from "./InView";
import { t } from "../i18n";
import { L } from "../mine";

const SYNC = { server: L.syncServer, offline: L.syncOffline, local: L.syncLocal };

/** Overall progress: how much of everything trackable is found, and where the save is kept. */
function Overall() {
  const app = useApp();
  const pct = () => {
    const { got, total } = app.overall();
    return total ? (100 * got) / total : 0;
  };
  return (
    <div class="overall" title={SYNC[app.state.sync]}>
      <div class="overall-line">
        <span>
          <b>{app.overall().got.toLocaleString("en")}</b> / {app.overall().total.toLocaleString("en")} found
        </span>
        <span class="overall-pct">{pct().toFixed(pct() < 10 ? 1 : 0)}%</span>
        <i class={`sync-dot sync-${app.state.sync}`} aria-label={SYNC[app.state.sync]} role="img" />
      </div>
      <i class="meter" aria-hidden="true">
        <b style={{ width: `${pct()}%` }} />
      </i>
    </div>
  );
}

/** The floating side panel. It slides away when closed; the map's Filters button brings it back. */
export function Panel() {
  const app = useApp();

  createEffect(
    () => app.state.panel.open,
    (open) => {
      document.body.classList.toggle("closed", !open);
      const t = setTimeout(() => untrack(app.map)?.invalidate(), 260); // after the slide
      return () => clearTimeout(t);
    },
  );

  return (
    <>
      <aside id="side" aria-label={t("mapOptions")}>
        <header>
          <Brand />
          <Search />
          <Overall />
        </header>
        <MapOptions />
        <div id="scroll">
          <CategoryList />
          <InView />
        </div>
      </aside>
      <button
        type="button"
        class="side-toggle"
        aria-label={t(app.state.panel.open ? "hidePanel" : "filters")}
        onClick={() => app.setPanelOpen(!app.state.panel.open)}
      >
        <span aria-hidden="true">{app.state.panel.open ? "‹" : "›"}</span>
      </button>
    </>
  );
}
