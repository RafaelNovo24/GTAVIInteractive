import { For, Show } from "solid-js";
import { useApp } from "../state";
import { L, MY_CATS, myCat, myName } from "../mine";

/** The My markers tab: your own markers by category, your favourites, and the backup of everything saved. */
export function MinePanel() {
  const app = useApp();
  const cats = () => MY_CATS.filter((c) => app.state.markers.some((m) => myCat(m.cat).key === c.key));
  const of = (cat: string) => app.state.markers.filter((m) => myCat(m.cat).key === cat);
  const sorted = () => [...app.state.markers].sort((a, b) => b.ts - a.ts);
  const favorites = () => [...app.state.favorites].map((id) => app.itemById.get(id)).filter((it) => !!it);
  let file!: HTMLInputElement;

  const exportSave = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([app.exportSave()], { type: "application/json" }));
    a.download = `gta6-map-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const importSave = async () => {
    const f = file.files?.[0];
    file.value = "";
    if (!f || !confirm(L.importAsk)) return;
    if (!app.importSave(await f.text())) alert(L.importBad);
  };

  return (
    <div class="mine">
      <button
        type="button"
        class="btn primary mine-add"
        onClick={() => {
          if (innerWidth < 800) app.setPanelOpen(false);
          app.map()?.startPlacing();
        }}
      >
        + {L.addMarker}
      </button>
      <Show when={app.state.markers.length} fallback={<p class="mine-hint">{L.mineEmpty}</p>}>
        <For each={cats()}>
          {(c) => (
            <label class="kind">
              <input
                class="sr"
                type="checkbox"
                checked={!app.state.hiddenMine.includes(c.key)}
                onChange={() => app.toggleMine(c.key)}
              />
              <span class="mine-dot" style={{ background: c.colour }}>
                {c.icon}
              </span>
              <span class="name">{c.name}</span>
              <span class="count">
                {of(c.key).filter((m) => m.done).length} of {of(c.key).length}
              </span>
            </label>
          )}
        </For>
        <ul class="mine-list">
          <For each={sorted()}>
            {(m) => (
              <li>
                <button type="button" class={m.done ? "done" : undefined} onClick={() => app.focusMarker(m.id)}>
                  <span class="mine-dot" style={{ background: myCat(m.cat).colour }}>
                    {myCat(m.cat).icon}
                  </span>
                  <span class="mine-text">
                    <b>{myName(m)}</b>
                    <Show when={m.note}>
                      <small>{m.note}</small>
                    </Show>
                  </span>
                  <Show when={m.done}>
                    <span class="mine-tick" aria-label={L.done}>
                      ✓
                    </span>
                  </Show>
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>

      <h2 class="mine-h">
        {L.favorites} <span class="count">{favorites().length || ""}</span>
      </h2>
      <Show when={favorites().length} fallback={<p class="mine-hint">{L.noFavorites}</p>}>
        <ul class="mine-list">
          <For each={favorites()}>
            {(it) => (
              <li>
                <button type="button" class={app.state.found.has(it.id) ? "done" : undefined} onClick={() => app.focus(it.id)}>
                  <img src={app.map()?.itemIcon(it)} alt="" />
                  <span class="mine-text">
                    <b>{it.label}</b>
                    <small>{[app.typeName(it), it.district].filter(Boolean).join(", ")}</small>
                  </span>
                  <Show when={app.state.found.has(it.id)}>
                    <span class="mine-tick">✓</span>
                  </Show>
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>

      <h2 class="mine-h">{L.backup}</h2>
      <div class="mine-backup">
        <button type="button" class="btn" onClick={exportSave}>
          {L.exportData}
        </button>
        <button type="button" class="btn" onClick={() => file.click()}>
          {L.importData}
        </button>
        <button
          type="button"
          class="btn danger"
          onClick={() => {
            if (confirm(L.resetAsk)) app.clearFound();
          }}
        >
          {L.resetFound}
        </button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={() => void importSave()} />
      </div>
    </div>
  );
}
