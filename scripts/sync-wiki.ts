/**
 * Keeps the gta.wiki maps in step with the data: after each deploy to main, compares every page in
 * dist/wiki/index.json with what the wiki has, and only edits what changed. Editors' work is never overwritten:
 * - map pages: when someone else edited the page since our last edit, only our new and removed pins are applied
 *   on top of their version (mergeMap);
 * - articles (index.articles): only the generated locations block is replaced, and not at all when someone else
 *   edited inside it since our last edit (blockEdited);
 * - every edit names the revision it was based on, so an edit made meanwhile makes ours fail, not vanish.
 * Uses the MediaWiki Action API with a bot password (Special:BotPasswords):
 *
 *   WIKI_BOT_USER=Fbritoferreira@map-sync WIKI_BOT_PASSWORD=... node scripts/sync-wiki.ts
 *
 * Without the two variables it does nothing, so forks and local builds never touch the wiki.
 */
import { readFileSync } from "node:fs";
import { findSection, replaceSection } from "./export-wiki.ts";

const API = process.env.WIKI_API ?? "https://gta.wiki/api.php";
const EDIT_GAP_MS = 9000; // new accounts may make 8 edits a minute
const RATE_LIMIT_WAIT_MS = 65000;

type Page = { title: string; path: string };
type Index = { maps: Page[]; articles?: Page[] };
type ApiError = { code: string; info: string };

/** True when the wiki page holds the same JSON, ignoring formatting (the wiki re-indents it). */
export function sameJson(current: string | undefined, next: string): boolean {
  if (current === undefined) return false;
  try {
    return JSON.stringify(JSON.parse(current)) === JSON.stringify(JSON.parse(next));
  } catch {
    return false;
  }
}

/** The generated block's lines, trimmed and without blank ones (the wiki trims whitespace on save). */
const blockLines = (page?: string) => {
  const at = page === undefined ? undefined : findSection(page);
  return (
    at &&
    page!
      .slice(...at)
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
  );
};

/**
 * True when someone else changed the article's generated block since our last edit of the page (moved a pin,
 * fixed a row, changed the map width): replacing the block would undo their work, so the sync skips the page
 * until the change is in our data. lastOurs is the page as our last edit left it; undefined when we never
 * edited it, and then any content between the markers counts as theirs.
 */
export function blockEdited(current: string, lastOurs: string | undefined): boolean {
  const now = blockLines(current) ?? [];
  const ours = blockLines(lastOurs) ?? [now[0], now.at(-1)];
  return now.join("\n") !== ours.join("\n");
}

type Marker = { id: string; categoryId: string; position: [number, number] };
type MapJson = { categories?: { id: string }[]; markers?: Marker[] };

/**
 * The map page to write. When nobody else edited the page since our last edit, that is the generated page.
 * Otherwise their version stays and only our own changes since that edit go on top: pins we added (unless a pin
 * is already there) and pins we removed (if still where we put them). Pins an editor moved, deleted or added,
 * and anything else they changed, are kept. Pins are matched by position.
 */
export function mergeMap(current: string | undefined, lastOurs: string | undefined, generated: string): string {
  if (current === undefined || (lastOurs !== undefined && sameJson(current, lastOurs))) return generated;
  let theirs: MapJson;
  try {
    theirs = JSON.parse(current) as MapJson;
  } catch {
    return current; // not JSON any more: someone restructured the page, leave it
  }
  const at = (m: Marker) => m.position.join(",");
  const base = new Set(((lastOurs === undefined ? {} : (JSON.parse(lastOurs) as MapJson)).markers ?? []).map(at));
  const next = (JSON.parse(generated) as MapJson).markers ?? [];
  const keep = new Set(next.map(at));
  const markers = (theirs.markers ?? []).filter((m) => !base.has(at(m)) || keep.has(at(m)));
  const there = new Set(markers.map(at));
  const categories = new Set((theirs.categories ?? []).map((c) => c.id));
  let id = Math.max(0, ...markers.map((m) => Number(m.id) || 0));
  for (const m of next) {
    if (base.has(at(m)) || there.has(at(m)) || !categories.has(m.categoryId)) continue;
    markers.push({ ...m, id: String(++id) });
  }
  return JSON.stringify({ ...theirs, markers }, null, "\t") + "\n";
}

/**
 * Editors often embed our pages with {{Map|data=Map:GTA VI: ...}}, copied from the GTA V articles. That template
 * only draws image maps (mapImage), so on our tiled pages it leaves an empty box. Swap it for <map>.
 */
export function fixMapEmbeds(text: string): string {
  return text.replace(/\{\{\s*[Mm]ap\s*\|([^{}]*)\}\}/g, (call, params: string) => {
    const data = params
      .split("|")
      .map((p) => /^\s*data\s*=\s*(Map:GTA VI:.*?)\s*$/.exec(p)?.[1])
      .find(Boolean);
    return data ? `<map width="100%" height="600px">${data}</map>` : call;
  });
}

/** A tiny API client that keeps the session cookies MediaWiki needs between login and edits. */
function client(api: string) {
  const cookies = new Map<string, string>();
  const call = async (params: Record<string, string>, body?: FormData) => {
    const url = body ? api : `${api}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
    if (body) for (const [k, v] of Object.entries({ format: "json", formatversion: "2", ...params })) body.set(k, v);
    const res = await fetch(url, {
      method: body ? "POST" : "GET",
      body,
      headers: { Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "), "User-Agent": "open-gta6-map-sync" },
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
    if (!res.ok) throw new Error(`${params.action}: HTTP ${res.status}`);
    return (await res.json()) as Record<string, unknown> & { error?: ApiError };
  };
  const post = (params: Record<string, string>, extra?: (f: FormData) => void) => {
    const f = new FormData();
    extra?.(f);
    return call(params, f);
  };
  return { call, post };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const user = process.env.WIKI_BOT_USER;
  const password = process.env.WIKI_BOT_PASSWORD;
  const dryRun = process.env.WIKI_DRY_RUN === "1"; // reads the public pages and reports, no login or edits
  if (!dryRun && (!user || !password)) {
    console.log("wiki sync: WIKI_BOT_USER / WIKI_BOT_PASSWORD not set, skipping");
    return;
  }
  const index = JSON.parse(readFileSync("dist/wiki/index.json", "utf8")) as Index;
  const { call, post } = client(API);

  let csrf = "";
  if (!dryRun) {
    const loginToken = (
      (await call({ action: "query", meta: "tokens", type: "login" })) as { query: { tokens: { logintoken: string } } }
    ).query.tokens.logintoken;
    const login = (await post({ action: "login", lgname: user!, lgpassword: password!, lgtoken: loginToken })) as {
      login?: { result: string; reason?: string };
    };
    if (login.login?.result !== "Success")
      throw new Error(`wiki login failed: ${login.login?.reason ?? login.login?.result ?? "no response"}`);
    csrf = ((await call({ action: "query", meta: "tokens" })) as { query: { tokens: { csrftoken: string } } }).query
      .tokens.csrftoken;
  }

  type Rev = { timestamp: string; slots: { main: { content: string } } };
  type Pages = { curtimestamp: string; query?: { pages: { title: string; missing?: boolean; revisions?: Rev[] }[] } };

  /** Retries once the rate limit window passes; other errors are returned to the caller. */
  const write = async (params: Record<string, string>, extra?: (f: FormData) => void) => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const r = await post({ ...params, token: csrf }, extra);
      if (r.error?.code !== "ratelimited") return r;
      await sleep(RATE_LIMIT_WAIT_MS);
    }
    throw new Error(`${params.title ?? params.filename}: still rate limited`);
  };

  /** The page as our account last saved it; bot passwords edit as the main account. */
  const owner = (user ?? process.env.WIKI_OWNER ?? "Fbritoferreira").split("@")[0];
  const lastOwnRevision = async (title: string) => {
    const r = (await call({
      action: "query",
      prop: "revisions",
      titles: title,
      rvprop: "content",
      rvslots: "main",
      rvuser: owner,
      rvlimit: "1",
    })) as Pages;
    return r.query!.pages[0].revisions?.[0]?.slots.main.content;
  };
  /** Makes the edit fail with editconflict, instead of overwriting, if the page changed after we read it. */
  const basedOn = (r: Pages, rev?: Rev): Record<string, string> =>
    rev ? { basetimestamp: rev.timestamp, starttimestamp: r.curtimestamp } : { starttimestamp: r.curtimestamp };

  let edited = 0;
  const skipped: string[] = [];
  const pages = [
    ...index.maps.map((m) => ({ ...m, article: false })),
    ...(index.articles ?? []).map((a) => ({ ...a, article: true })),
  ];
  for (const m of pages) {
    const generated = readFileSync(`dist/wiki/${m.path}`, "utf8");
    const q = (await call({
      action: "query",
      prop: "revisions",
      titles: m.title,
      rvprop: "content|timestamp",
      rvslots: "main",
      curtimestamp: "1",
    })) as Pages;
    const rev = q.query!.pages[0].revisions?.[0];
    const current = rev?.slots.main.content;
    let next = generated;
    if (m.article) {
      const replaced = current === undefined ? undefined : replaceSection(current, generated.trimEnd());
      if (replaced === undefined) {
        skipped.push(`${m.title}: no locations markers on the page`);
        continue;
      }
      if (replaced === current) continue;
      if (blockEdited(current!, await lastOwnRevision(m.title))) {
        skipped.push(`${m.title}: someone edited inside the locations block; put their change in the data first`);
        continue;
      }
      next = replaced;
    } else {
      if (sameJson(current, next)) continue;
      next = current === undefined ? next : mergeMap(current, await lastOwnRevision(m.title), next);
      if (sameJson(current, next)) continue;
    }
    if (dryRun) {
      console.log(`wiki sync (dry run): would ${current === undefined ? "create" : "update"} ${m.title}`);
      edited++;
      continue;
    }
    const r = await write({
      action: "edit",
      title: m.title,
      text: next,
      summary: "Update locations",
      bot: "1",
      ...basedOn(q, rev),
    });
    if (r.error) {
      // A title the wiki's spam filter blocks needs an admin; report it without failing the deploy.
      skipped.push(`${m.title}: ${r.error.code}`);
      continue;
    }
    edited++;
    console.log(`wiki sync: ${current === undefined ? "created" : "updated"} ${m.title}`);
    await sleep(EDIT_GAP_MS);
  }

  // Pages that draw one of our maps through {{Map}}, which can't (see fixMapEmbeds).
  // The API returns the content of 50 pages at a time; continue until it has sent them all.
  const embedded: { title: string; current: string; base: Record<string, string> }[] = [];
  let more: Record<string, string> = {};
  do {
    const r = (await call({
      action: "query",
      generator: "embeddedin",
      geititle: "Template:Map",
      geilimit: "500",
      prop: "revisions",
      rvprop: "content|timestamp",
      rvslots: "main",
      curtimestamp: "1",
      ...more,
    })) as Pages & { continue?: Record<string, string> };
    for (const p of r.query?.pages ?? []) {
      const rev = p.revisions?.[0];
      if (rev) embedded.push({ title: p.title, current: rev.slots.main.content, base: basedOn(r, rev) });
    }
    more = r.continue ?? {};
  } while (Object.keys(more).length);
  for (const { title, current, base } of embedded) {
    const next = fixMapEmbeds(current);
    if (next === current) continue;
    if (dryRun) {
      console.log(`wiki sync (dry run): would fix the map embed on ${title}`);
      continue;
    }
    const r = await write({
      action: "edit",
      title,
      text: next,
      summary: "Map:GTA VI pages are tiled; {{Map}} only draws image maps, so embed with <map>",
      bot: "1",
      ...base,
    });
    if (r.error) console.warn(`wiki sync: could not fix the map embed on ${title}: ${r.error.code}`);
    else console.log(`wiki sync: fixed the map embed on ${title}`);
    await sleep(EDIT_GAP_MS);
  }

  console.log(`wiki sync: ${edited} change(s), ${pages.length - edited - skipped.length} unchanged`);
  for (const s of skipped) console.warn(`wiki sync: skipped ${s}`);
}

if (import.meta.main) await main();
