// Keeps what you found, your favourites and your markers on the map's own server (server/api.mjs), so
// every device on the network shares one save with no account. localStorage holds a copy: the map still
// works when the server is away, and what changed meanwhile is sent when it is back.
import type { MyMarker } from "./mine";
import { storage } from "./storage";

export type Saved = { found: string[]; favorites: string[]; markers: MyMarker[] };
export type Remote = { kind: "ok"; saved: Saved & { rev: number } } | { kind: "none" } | { kind: "offline" };
export type SyncStatus = "server" | "offline" | "local";

/** The server's save. "none": this copy of the map has no storage API (plain static hosting). */
export async function fetchSaved(): Promise<Remote> {
  try {
    const r = await fetch("api/state", { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!r.ok) return { kind: "none" };
    const s = (await r.json()) as Partial<Saved> & { rev?: number };
    if (!Array.isArray(s.found)) return { kind: "none" };
    return {
      kind: "ok",
      saved: { rev: s.rev ?? 0, found: s.found, favorites: s.favorites ?? [], markers: s.markers ?? [] },
    };
  } catch (err) {
    // No answer at all, as opposed to an answer that isn't ours (a static host's 404 page).
    return err instanceof SyntaxError ? { kind: "none" } : { kind: "offline" };
  }
}

export function createSync(o: { remote: Remote; snapshot(): Saved; onStatus(s: SyncStatus): void }) {
  // Whether this map has a server at all: known from this load, or remembered from the last one.
  const hasServer = o.remote.kind === "ok" || (o.remote.kind === "offline" && storage.get("hasServer", false));
  if (o.remote.kind !== "offline") storage.set("hasServer", o.remote.kind === "ok");
  /** Changes made here that the server has not taken yet. */
  let dirty: boolean = hasServer && storage.get<boolean>("unsynced", false);
  let chain = Promise.resolve();
  const setDirty = (on: boolean) => storage.set("unsynced", (dirty = on));
  const call = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`api/${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
  };
  /** Sends one change; after a failure, the whole save instead, so nothing made offline is lost. */
  const push = (method: string, path: string, body?: unknown) => {
    if (!hasServer) return;
    chain = chain.then(async () => {
      try {
        if (dirty) {
          await call("PUT", "state", o.snapshot());
          setDirty(false);
        } else await call(method, path, body);
        o.onStatus("server");
      } catch {
        setDirty(true);
        o.onStatus("offline");
      }
    });
  };
  o.onStatus(!hasServer ? "local" : o.remote.kind === "ok" ? "server" : "offline");
  return {
    hasServer,
    isDirty: () => dirty,
    push,
    /** Sends the whole save: after an import, or to catch the server up. */
    pushAll: () => {
      if (hasServer) setDirty(true);
      push("PUT", "state");
    },
  };
}
