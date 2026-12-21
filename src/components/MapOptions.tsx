import { For, Show } from "solid-js";
import type { Style } from "../url";
import { useApp } from "../state";
import { copy } from "../copy";
import { t } from "../i18n";
import { MoreMenu } from "./PanelFooter";
import { L } from "../mine";

const STYLES: { value: Style; label: () => string }[] = [
  { value: "game", label: () => "Game" },
  { value: "night", label: () => t("night") },
  { value: "day", label: () => t("day") },
];

/**
 * One line under the search: the base map switch, the district chip when one is picked, and two menus.
 * Options holds the toggles (its badge counts the ones hiding pins); ⋯ holds embed, link and language.
 * Both are native popovers: Escape and a click outside close them, and focus returns to the button.
 */
export function MapOptions() {
  const app = useApp();
  const progress = (name: string) => {
    const p = app.districtProgress(name);
    return t("districtProgress", { got: p.got, total: p.total });
  };
  const hiding = () => Number(app.state.filters.hideFound) + Number(!!app.state.filters.hideUltimate) + Number(!!app.state.filters.onlyFav);
  return (
    <div class="bar">
      <div class="seg" role="radiogroup" aria-label={t("baseMap")}>
        <For each={STYLES}>
          {(s) => (
            <label>
              <input
                type="radio"
                name="style"
                value={s.value}
                checked={app.state.filters.style === s.value}
                onChange={() => app.setFilters({ style: s.value })}
              />{" "}
              {s.label()}
            </label>
          )}
        </For>
      </div>
      <button class="tool" type="button" popovertarget="options-menu">
        {t("options")}
        <Show when={hiding()}>{(n) => <em>{n()}</em>}</Show>
      </button>
      <button class="tool more" type="button" popovertarget="more-menu" aria-label={t("more")}>
        <span aria-hidden="true">⋯</span>
      </button>
      <Show when={app.state.filters.district}>
        {(name) => (
          <button
            class="chip chip-on"
            type="button"
            aria-label={t("onlyDistrictLabel", { name: name(), progress: progress(name()) })}
            onClick={() => app.setFilters({ district: undefined })}
          >
            {t("onlyDistrict", { name: name(), progress: progress(name()) })} <span aria-hidden="true">×</span>
          </button>
        )}
      </Show>
      <div class="menu" id="options-menu" popover>
        <Check
          label={t("districts")}
          name="labels"
          checked={app.state.filters.labels}
          onChange={(labels) => app.setFilters({ labels })}
        />
        <Check
          label={t("hideFound")}
          name="hidefound"
          checked={app.state.filters.hideFound}
          onChange={(hideFound) => app.setFilters({ hideFound })}
        />
        <Check
          label={L.onlyFavorites}
          name="onlyfav"
          checked={!!app.state.filters.onlyFav}
          onChange={(onlyFav) => app.setFilters({ onlyFav })}
        />
        <Check
          label={t("completionChecklist")}
          name="checklist"
          checked={app.checklist()}
          onChange={app.setChecklist}
        />
        <Check
          label={t("standardEdition")}
          name="edition"
          checked={!!app.state.filters.hideUltimate}
          onChange={(hideUltimate) => app.setFilters({ hideUltimate })}
        />
        <hr />
        <button
          class="item"
          type="button"
          title={t("shareProgressTitle")}
          onClick={(e) => void copy(app.progressLink(), e.currentTarget)}
        >
          {t("shareProgress")}
        </button>
      </div>
      <div class="menu more-menu" id="more-menu" popover>
        <MoreMenu />
      </div>
    </div>
  );
}

function Check(props: { label: string; name: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label class="item">
      <input
        type="checkbox"
        name={props.name}
        checked={props.checked}
        onChange={(e) => props.onChange(e.currentTarget.checked)}
      />{" "}
      {props.label}
    </label>
  );
}
