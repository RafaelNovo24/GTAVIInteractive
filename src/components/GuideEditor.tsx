import { createEffect, createSignal, For, onCleanup, Show } from "solid-js";
import { LIMITS, type Step } from "../guide.ts";
import { copy } from "../copy";
import { useApp } from "../state";
import { t } from "../i18n";

/** Making a guide: its text, its steps (pins clicked on the map, notes) and the link to share it. */
export function GuideEditor() {
  const app = useApp();
  const guides = app.guides;
  const draft = () => guides.draft()!;
  const [adding, setAdding] = createSignal(false);
  const [note, setNote] = createSignal("");
  // The share link is kept current as the draft changes, so a click can copy or open it at once (a popup or
  // clipboard write after an await loses the click's user activation).
  const [link, setLink] = createSignal("");
  let latest = 0;
  createEffect(
    () => draft(),
    () => {
      const n = ++latest;
      // A failed encode (a browser without CompressionStream) clears the link, so nothing stale is copied.
      guides.shareLink().then(
        (l) => n === latest && setLink(l),
        () => n === latest && setLink(""),
      );
    },
  );
  const ready = () => !!draft().title.trim() && draft().steps.length > 0 && !!link();
  let dragFrom = -1;

  const label = (step: Step) =>
    "id" in step ? (app.itemById.get(app.data.merged.get(step.id) ?? step.id)?.label ?? step.id) : step.note;
  const closeNote = () => {
    setAdding(false);
    setNote("");
  };
  const addNote = () => {
    guides.addNote(note());
    closeNote();
  };

  // Escape closes the note field (App cancels placing a note).
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") closeNote();
  };
  window.addEventListener("keydown", onKey);
  onCleanup(() => {
    window.removeEventListener("keydown", onKey);
    guides.cancelPlace(); // leaving the tab must not leave the map waiting for a click
  });

  return (
    <div class="guide guide-editor">
      <label class="guide-field">
        <span>{t("guideTitle")}</span>
        <input
          type="text"
          dir="auto"
          maxlength={LIMITS.title}
          value={draft().title}
          onInput={(e) => guides.setMeta({ title: e.currentTarget.value })}
        />
      </label>
      <label class="guide-field">
        <span>{t("guideAuthor")}</span>
        <input
          type="text"
          dir="auto"
          maxlength={LIMITS.author}
          value={draft().author}
          onInput={(e) => guides.setMeta({ author: e.currentTarget.value })}
        />
      </label>
      <label class="guide-field">
        <span>{t("guideIntro")}</span>
        <textarea
          dir="auto"
          rows="3"
          maxlength={LIMITS.intro}
          value={draft().intro ?? ""}
          onInput={(e) => guides.setMeta({ intro: e.currentTarget.value })}
        />
      </label>

      <p class="muted" role="status">
        {guides.pending() !== undefined ? t("guidePlacing") : t("guideHint")}
      </p>
      <Show when={draft().steps.length >= LIMITS.steps}>
        <p class="guide-error" role="alert">
          {t("guideLimit", { n: LIMITS.steps })}
        </p>
      </Show>

      <ol class="guide-steps">
        <For each={draft().steps}>
          {(step, i) => (
            <li
              class="guide-step"
              draggable="true"
              onDragStart={() => (dragFrom = i())}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                guides.move(dragFrom, i());
              }}
            >
              <span class="guide-mark" aria-hidden="true">
                {i() + 1}
              </span>
              <span class="guide-text" dir="auto">
                {label(step)}
                <Show when={"id" in step}>
                  <input
                    type="text"
                    dir="auto"
                    class="guide-tip"
                    maxlength={LIMITS.text}
                    placeholder={t("guideTip")}
                    aria-label={`${t("guideTip")}: ${label(step)}`}
                    value={"tip" in step ? (step.tip ?? "") : ""}
                    onChange={(e) => guides.setTip(i(), e.currentTarget.value)}
                  />
                </Show>
              </span>
              <button
                type="button"
                class="btn"
                disabled={i() === 0}
                aria-label={`${t("guideMoveUp")}: ${label(step)}`}
                onClick={() => guides.move(i(), i() - 1)}
              >
                ↑
              </button>
              <button
                type="button"
                class="btn"
                disabled={i() === draft().steps.length - 1}
                aria-label={`${t("guideMoveDown")}: ${label(step)}`}
                onClick={() => guides.move(i(), i() + 1)}
              >
                ↓
              </button>
              <button
                type="button"
                class="btn"
                aria-label={`${t("guideRemoveStep")}: ${label(step)}`}
                onClick={() => guides.remove(i())}
              >
                ×
              </button>
            </li>
          )}
        </For>
      </ol>

      <Show
        when={adding()}
        fallback={
          <button type="button" class="btn" onClick={() => setAdding(true)}>
            {t("guideAddNote")}
          </button>
        }
      >
        <form
          class="guide-note"
          onSubmit={(e) => {
            e.preventDefault();
            addNote();
          }}
        >
          <input
            type="text"
            dir="auto"
            ref={(el) => queueMicrotask(() => el.focus())}
            maxlength={LIMITS.text}
            aria-label={t("guideAddNote")}
            value={note()}
            onInput={(e) => setNote(e.currentTarget.value)}
          />
          <button
            type="button"
            class="btn"
            disabled={!note().trim()}
            onClick={() => {
              guides.place(note().trim());
              closeNote();
              if (innerWidth < 800) app.setPanelOpen(false); // a phone's panel covers the map
            }}
          >
            {t("guidePlaceNote")}
          </button>
        </form>
      </Show>

      <div class="guide-actions">
        <button
          type="button"
          class="btn guide-next"
          disabled={!ready()}
          onClick={(e) => void copy(link(), e.currentTarget)}
        >
          {t("guideShare")}
        </button>
        <button type="button" class="btn" onClick={() => guides.stopEditing()}>
          {t("guideDone")}
        </button>
      </div>
    </div>
  );
}
