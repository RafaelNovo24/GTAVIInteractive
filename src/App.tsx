import { createEffect, untrack } from "solid-js";
import type { Data } from "./data";
import type { Remote } from "./sync";
import { AppContext, createAppState, GUIDES_TAB } from "./state";
import { MapView } from "./components/MapView";
import { Panel } from "./components/Panel";
import { EmbedDialog } from "./components/EmbedDialog";
import { ProgressDialog } from "./components/ProgressDialog";
import { Shortcuts } from "./components/Shortcuts";

export function App(props: { data: Data; remote: Remote }) {
  const app = createAppState(untrack(() => props.data), untrack(() => props.remote)); // loaded once before render; never changes

  void app.guides.load();

  // Escape gives up placing a note, wherever focus is.
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") app.guides.cancelPlace();
  });

  document.body.classList.toggle("embed", app.init.embed);
  // The address bar always holds the current filters and view, so any view can be shared. While a guide
  // is followed it keeps the guide too (#guide= for a link's own, ?guide= for a gallery one), so a reload
  // keeps following it; stopping drops them.
  createEffect(
    () => ({ ready: !!app.map(), query: app.link(), moves: app.moves(), guide: app.guides.followed() }),
    ({ ready, query, guide }) => {
      if (!ready || app.init.embed) return;
      const q = new URLSearchParams(query);
      if (guide?.slug) q.set("guide", guide.slug);
      const hash = guide?.inline ? `#guide=${guide.inline}` : "";
      history.replaceState(null, "", `${location.pathname}?${q}${hash}`);
    },
  );

  // Opening a guide link (or a broken one) lands on the Guides tab, where the guide or the notice is.
  createEffect(
    () => !!app.guides.followed() || !!app.guides.error(),
    (show) => {
      if (show)
        app.setState((s) => {
          s.panel.tab = GUIDES_TAB;
        });
    },
  );

  return (
    <AppContext value={app}>
      <MapView />
      <Panel />
      <EmbedDialog />
      <ProgressDialog />
      {!app.init.embed && <Shortcuts />}
    </AppContext>
  );
}
