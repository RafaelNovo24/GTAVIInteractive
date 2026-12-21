import { createEffect, createSignal, For, Show } from "solid-js";
import type { Step } from "../guide.ts";
import { useApp } from "../state";
import { GuideEditor } from "./GuideEditor";
import { t } from "../i18n";

const MARK = { done: "✓", current: "▶", todo: "", removed: "" };

/** The Guides tab: the guide being followed, its steps and how far along it is, or what guides are. */
export function GuidePanel() {
  const app = useApp();
  const guides = app.guides;
  // Copy and edit would replace a draft that has something in it, so it asks first.
  const [asking, setAsking] = createSignal(false);
  const hasDraft = () => !!guides.draft()?.title || !!guides.draft()?.steps.length;
  const copyEdit = () => {
    setAsking(false);
    guides.edit(guide());
  };
  const guide = () => guides.followed()!.guide;
  // A note with no spot on the map is shown here instead: scrolled to and highlighted.
  let list: HTMLOListElement | undefined;
  createEffect(
    () => guides.shown(),
    (shown) => {
      if (shown) list?.children[shown.i]?.scrollIntoView({ block: "nearest" });
    },
  );
  const status = (i: number) => {
    const s = guides.statuses()[i];
    return s === "todo" && i === guides.current() ? "current" : s;
  };
  const done = () => guides.statuses().filter((s) => s === "done").length;
  const label = (step: Step) =>
    "id" in step ? (app.itemById.get(app.data.merged.get(step.id) ?? step.id)?.label ?? step.id) : step.note;

  return (
    <Show when={!guides.editing()} fallback={<GuideEditor />}>
      <div class="guide">
        <Show when={guides.error()}>
          <p class="guide-error" role="alert">
            {t(guides.error() === "broken" ? "guideBroken" : "guideMissing")}
          </p>
        </Show>
        <Show when={guides.followed()} fallback={<p class="guide-empty">{t("guideEmpty")}</p>}>
          <h2 class="guide-title" dir="auto">
            {guide().title}
          </h2>
          <Show when={guide().author}>
            <p class="muted">{t("guideBy", { author: guide().author })}</p>
          </Show>
          <Show when={guide().intro}>
            <p class="guide-intro" dir="auto">
              {guide().intro}
            </p>
          </Show>
          <p class="muted">{t("guideSteps", { n: guide().steps.length, done: done() })}</p>
          <div class="guide-actions">
            <button type="button" class="btn guide-next" disabled={guides.current() < 0} onClick={() => guides.next()}>
              {t("nextStep")}
            </button>
            <button type="button" class="btn" onClick={() => guides.stop()}>
              {t("guideStop")}
            </button>
            <Show
              when={asking()}
              fallback={
                <button type="button" class="btn" onClick={() => (hasDraft() ? setAsking(true) : copyEdit())}>
                  {t("guideCopyEdit")}
                </button>
              }
            >
              <span role="group" aria-label={t("guideReplaceAsk")} class="guide-ask">
                <span>{t("guideReplaceAsk")}</span>
                <button type="button" class="btn" ref={(el) => queueMicrotask(() => el.focus())} onClick={copyEdit}>
                  {t("guideReplace")}
                </button>
                <button type="button" class="btn" onClick={() => setAsking(false)}>
                  {t("guideKeep")}
                </button>
              </span>
            </Show>
          </div>
          <ol class="guide-steps" ref={list}>
            <For each={guide().steps}>
              {(step, i) => (
                <li
                  class="guide-step"
                  data-status={status(i())}
                  data-shown={guides.shown()?.i === i() ? "" : undefined}
                >
                  <span class="guide-mark" aria-hidden="true">
                    {MARK[status(i())] || i() + 1}
                  </span>
                  <span class="guide-text" dir="auto">
                    {status(i()) === "removed" ? t("guideRemoved") : label(step)}
                    <Show when={"tip" in step && step.tip}>
                      <small>{(step as { tip: string }).tip}</small>
                    </Show>
                  </span>
                  <button
                    type="button"
                    class="btn"
                    disabled={status(i()) === "removed"}
                    aria-pressed={status(i()) === "done" ? "true" : "false"}
                    aria-label={`${t("guideTick")}: ${label(step)}`}
                    onClick={() => guides.tick(i())}
                  >
                    {t("guideTick")}
                  </button>
                  <button
                    type="button"
                    class="btn"
                    disabled={status(i()) === "removed"}
                    aria-label={`${t("guideGo")}: ${label(step)}`}
                    onClick={() => guides.go(i())}
                  >
                    {t("guideGo")}
                  </button>
                </li>
              )}
            </For>
          </ol>
        </Show>
        <button type="button" class="btn guide-new" onClick={() => guides.startNew()}>
          {t(guides.draft() ? "guideEdit" : "guideNew")}
        </button>
      </div>
    </Show>
  );
}
