// The map's own storage: one JSON file on the server holding what you found, your favourites and your
// markers. No accounts: whoever can reach the server shares the one save. Used by server.mjs in
// production and by the Vite dev server (vite.config.ts), so both keep progress the same way.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

const MAX_BODY = 5 * 1024 * 1024;
const empty = () => ({ rev: 0, found: [], favorites: [], markers: [] });

const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
const ids = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === "string" && x.length <= 120))] : []);
/** A marker as stored: unknown fields dropped, text capped, coordinates required. */
function cleanMarker(m) {
  if (!m || typeof m !== "object" || typeof m.id !== "string" || !/^[\w-]{1,64}$/.test(m.id)) return;
  if (!Number.isFinite(m.x) || !Number.isFinite(m.y)) return;
  return {
    id: m.id,
    x: m.x,
    y: m.y,
    cat: str(m.cat, 40) || "waypoint",
    name: str(m.name, 120),
    note: str(m.note, 4000),
    done: !!m.done,
    ts: Number.isFinite(m.ts) ? m.ts : Date.now(),
  };
}
const cleanState = (s) => ({
  rev: Number.isFinite(s?.rev) ? s.rev : 0,
  found: ids(s?.found),
  favorites: ids(s?.favorites),
  markers: (Array.isArray(s?.markers) ? s.markers : []).map(cleanMarker).filter(Boolean),
});

export function createApi(dataDir) {
  const file = join(dataDir, "state.json");
  let state; // loaded on first use
  let queue = Promise.resolve(); // one change at a time, so writes never interleave

  const load = async () => {
    if (state) return state;
    try {
      state = cleanState(JSON.parse(await readFile(file, "utf8")));
    } catch (err) {
      if (err.code !== "ENOENT") throw err; // a damaged file must not be silently replaced by an empty one
      state = empty();
    }
    return state;
  };
  const save = async () => {
    state.rev++;
    await mkdir(dataDir, { recursive: true });
    await writeFile(`${file}.tmp`, JSON.stringify(state));
    await rename(`${file}.tmp`, file); // whole file or nothing: a crash mid-write keeps the old one
  };
  const change = (fn) => {
    const run = queue.then(async () => {
      await load();
      fn(state);
      await save();
      return state;
    });
    queue = run.catch(() => {});
    return run;
  };
  const toggle = (list, id, on) => {
    const i = list.indexOf(id);
    if (on && i < 0) list.push(id);
    if (!on && i >= 0) list.splice(i, 1);
  };

  const body = (req) =>
    new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on("data", (c) => {
        size += c.length;
        if (size > MAX_BODY) reject(Object.assign(new Error("too large"), { status: 413 }));
        else chunks.push(c);
      });
      req.on("end", () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "null"));
        } catch {
          reject(Object.assign(new Error("bad json"), { status: 400 }));
        }
      });
      req.on("error", reject);
    });
  const send = (res, status, data) => {
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(data));
  };
  const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

  /** Answers an /api/ request. `path` is the part after "/api/". Returns false when it is not ours. */
  return async function handle(req, res, path) {
    try {
      const m = req.method;
      if (path === "state" && m === "GET") return send(res, 200, await load());
      if (path === "state" && m === "PUT") {
        const next = cleanState(await body(req));
        return send(
          res,
          200,
          await change((s) => Object.assign(s, { found: next.found, favorites: next.favorites, markers: next.markers })),
        );
      }
      if ((path === "found" || path === "favorite") && m === "POST") {
        const b = await body(req);
        if (typeof b?.id !== "string" || b.id.length > 120) throw bad("id");
        const s = await change((s) => toggle(path === "found" ? s.found : s.favorites, b.id, !!b.on));
        return send(res, 200, { rev: s.rev });
      }
      const marker = /^markers\/([\w-]{1,64})$/.exec(path);
      if (marker && m === "PUT") {
        const mk = cleanMarker({ ...(await body(req)), id: marker[1] });
        if (!mk) throw bad("marker");
        const s = await change((s) => {
          const i = s.markers.findIndex((x) => x.id === mk.id);
          if (i < 0) s.markers.push(mk);
          else s.markers[i] = mk;
        });
        return send(res, 200, { rev: s.rev });
      }
      if (marker && m === "DELETE") {
        const s = await change((s) => {
          s.markers = s.markers.filter((x) => x.id !== marker[1]);
        });
        return send(res, 200, { rev: s.rev });
      }
      return send(res, 404, { error: "not found" });
    } catch (err) {
      console.error("api", path, err);
      return send(res, err.status ?? 500, { error: String(err.message ?? err) });
    }
  };
}
