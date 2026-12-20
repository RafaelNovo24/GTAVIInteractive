import { createEffect, createSignal, For, onSettled, untrack } from "solid-js";
import { useApp } from "../state";
import { storage } from "../storage";
import { t } from "../i18n";
import type { Key } from "../i18n/en";
import { isPaletteKey, isTyping, keyOf, MOD } from "../shortcuts";
import { Palette } from "./Palette";

const LETTERS = "letter-keys";

/**
 * The page's keyboard shortcuts: ⌘K / Ctrl K or "/" open the search box, "?" this list, and one-letter
 * keys act on the map. The letters can be turned off (WCAG 2.1.4: speech input types letters too), and
 * none of them fire while typing in a field or with Ctrl, ⌘ or Alt held, so browser shortcuts stay.
 */
export function Shortcuts() {
  const app = useApp();
  // At most one of the two is open.
  const [open, setOpen] = createSignal<"palette" | "help">();
  const [letters, setLetters] = createSignal(storage.get(LETTERS, true));
  let dialog!: HTMLDialogElement;
  // A dialog's close event comes after the switch to the other one, so it may only close itself.
  const close = (which: "palette" | "help") => {
    if (untrack(open) === which) setOpen(undefined);
  };

  createEffect(
    () => open() === "help",
    (help) => {
      if (help && !dialog.open) dialog.showModal();
      if (!help && dialog.open) dialog.close();
    },
  );

  onSettled(() => {
    /** The open place, when it counts towards progress. */
    const place = () => {
      const id = untrack(app.openId);
      return id && app.trackable(id) ? id : undefined;
    };
    const step = (dir: "next" | "prev") => {
      if (untrack(app.guides.followed)) app.guides[dir](untrack(app.openId));
    };
    const keys: Record<string, () => void> = {
      "/": () => setOpen("palette"),
      "?": () => setOpen("help"),
    };
    const letterKeys: Record<string, () => void> = {
      f: () => {
        const id = place();
        if (id) app.toggleFound(id);
      },
      n: () => {
        const id = place();
        if (id) untrack(app.map)?.nextNearby(id);
      },
      h: () => app.setFilters({ hideFound: !untrack(() => app.state.filters.hideFound) }),
      "[": () => app.setPanelOpen(!untrack(() => app.state.panel.open)),
      j: () => step("next"),
      k: () => step("prev"),
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      if (isPaletteKey(e)) {
        e.preventDefault(); // the browser's own ⌘K / Ctrl K (Firefox: its search bar)
        setOpen(untrack(open) === "palette" ? undefined : "palette");
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      if ((e.target as Element).closest?.("dialog")) return; // a dialog keeps its keys (modals hold focus)
      const k = keyOf(e);
      const run = keys[k] ?? (untrack(letters) ? letterKeys[k] : undefined);
      if (!run) return;
      e.preventDefault();
      run();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  /** Each row: what it does, and its keys; "or" goes between keys that are alternatives. */
  const rows: { title: Key; rows: [Key, string[], "or"?][] }[] = [
    {
      title: "keysFind",
      rows: [
        ["keySearch", [`${MOD} K`, "/"], "or"],
        ["keyClose", ["Esc"]],
        ["keyHelp", ["?"]],
      ],
    },
    {
      title: "keysMap",
      rows: [
        ["keyZoom", ["+", "−"]],
        ["keyPan", ["←", "↑", "↓", "→"]],
        ["keyPanel", ["["]],
        ["hideFound", ["H"]],
      ],
    },
    {
      title: "keysCollecting",
      rows: [
        ["keyFound", ["F"]],
        ["keyNext", ["N"]],
        ["keyGuideNext", ["J"]],
        ["keyGuidePrev", ["K"]],
      ],
    },
  ];

  return (
    <>
      <Palette
        open={() => open() === "palette"}
        onClose={() => close("palette")}
        letters={letters}
        onHelp={() => setOpen("help")}
      />
      <dialog ref={dialog} class="keys" aria-labelledby="keys-title" onClose={() => close("help")}>
        <h3 id="keys-title">{t("shortcutsTitle")}</h3>
        <p>{t("shortcutsNote")}</p>
        <For each={rows}>
          {(group) => (
            <section>
              <h4>{t(group.title)}</h4>
              <dl>
                <For each={group.rows}>
                  {([label, keys, or]) => (
                    <div>
                      <dt>{t(label)}</dt>
                      <dd>
                        <For each={keys}>
                          {(k, i) => (
                            <>
                              {i() > 0 && or ? ` ${t("or")} ` : ""}
                              <kbd>{k}</kbd>
                            </>
                          )}
                        </For>
                      </dd>
                    </div>
                  )}
                </For>
              </dl>
            </section>
          )}
        </For>
        <label class="keys-toggle">
          <input
            type="checkbox"
            role="switch"
            checked={letters()}
            onChange={(e) => {
              setLetters(e.currentTarget.checked);
              storage.set(LETTERS, e.currentTarget.checked);
            }}
          />
          <span>
            {t("letterKeys")}
            <small>{t("letterKeysHint")}</small>
          </span>
        </label>
        <div class="row">
          <button class="btn primary" type="button" onClick={() => close("help")}>
            {t("close")}
          </button>
        </div>
      </dialog>
    </>
  );
}
