import { createEffect, onSettled, untrack } from "solid-js";
import { createMap } from "../map";
import { useApp } from "../state";
import { t } from "../i18n";

/** Hosts the imperative Leaflet map and keeps it in step with the shared state. */
export function MapView() {
  const app = useApp();
  let el!: HTMLDivElement;

  onSettled(() => {
    void createMap({
      el,
      data: app.data,
      filters: untrack(app.filters),
      view: app.init.view,
      embed: app.init.embed,
      isFound: app.isFound,
      toggleFound: (id) => app.toggleFound(id),
      isFav: app.isFav,
      toggleFav: (id) => app.toggleFav(id),
      saveMarker: (m) => app.saveMarker(m),
      removeMarker: (id) => app.removeMarker(id),
      onMove: app.moved,
      openPanel: () => app.setPanelOpen(true),
      onOpen: (id) => app.setOpenId(id),
      onDistrict: (name) => app.showDistrict(name),
      inGuide: (id) => app.guides.includes(id),
      guideNext: (id) => app.guides.next(id),
      picking: () => app.guides.picking(),
      onPickPin: (id) => app.guides.addPin(id),
      onPickPoint: (x, y) => {
        app.guides.pickPoint(x, y);
        if (innerWidth < 800) app.setPanelOpen(true); // placing hid a phone's panel: bring the note back
      },
      panelWidth: () => (untrack(() => app.state.panel.open) && innerWidth >= 800 ? 402 : 0),
    }).then((map) => {
      app.setMap(() => map);
      el.dataset.ready = ""; // lets tests (and anything else) wait until pins and handlers exist
      const pending = app.takePendingFocus();
      if (pending) app.focus(pending, map);
    });
  });

  createEffect(
    () => ({ map: app.map(), filters: app.filters() }),
    ({ map, filters }) => map?.setFilters(filters),
  );
  createEffect(
    () => ({ map: app.map(), found: app.state.found, favorites: app.state.favorites }),
    ({ map }) => map?.foundChanged(),
  );
  createEffect(
    () => ({ map: app.map(), markers: app.state.markers, hidden: app.state.hiddenMine }),
    ({ map, markers, hidden }) => map?.setMarkers([...markers], [...hidden]),
  );
  createEffect(
    () => ({ map: app.map(), marks: app.guideMarks() }),
    ({ map, marks }) => map?.setGuide(marks),
  );

  return <div id="map" ref={el} aria-label={t("mapLabel")} />;
}
