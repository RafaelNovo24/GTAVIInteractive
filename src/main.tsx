import "maplibre-gl/dist/maplibre-gl.css";
import "./styles.css";
import { render } from "@solidjs/web";
import { App } from "./App";
import { loadData } from "./data";
import { dir, lang, t } from "./i18n";
import { fetchSaved } from "./sync";

document.documentElement.lang = lang;
document.documentElement.dir = dir;

// Caches the map as it is used, so it keeps working with no signal (public/sw.js). Not in dev, where
// a cached page would hide your edits.
if (import.meta.env.PROD && "serviceWorker" in navigator) void navigator.serviceWorker.register("./sw.js");

const root = document.getElementById("app")!;
try {
  const [data, remote] = await Promise.all([loadData(), fetchSaved()]);
  render(() => <App data={data} remote={remote} />, root);
} catch (err) {
  root.innerHTML = `<p class="load-error">${t("loadError", { error: String(err).replace(/</g, "&lt;") })}</p>`;
  throw err;
}
