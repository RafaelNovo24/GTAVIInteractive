# Open GTA 6 Map

An open-source map of Leonida from GTA 6: base map tiles, collectibles, activities, services, named places with their
real-life counterparts, and screenshots. Everything is plain JSON and images, hosted on GitHub Pages, so you can use it
in your own map, app or tool.

- Map: https://gta6.fbritoferreira.com/
- Index of every hosted file: https://gta6.fbritoferreira.com/assets.json

The site moved here from `fbritoferreira.github.io/gta6/` in December 2026. Old links redirect, path and query
included. Code that fetches the data from another website must use the new address: GitHub's redirect has no CORS
header, so a browser blocks the old one. Progress marked on the old address comes along on a browser's first visit
([`src/moved.ts`](src/moved.ts)).

No ads and no paywall. If the map helps you, you can [buy me a coffee](https://buymeacoffee.com/fbritoferreira) to cover hosting.

The map, its categories, location names and descriptions are in English, Russian, French, German, Spanish, Portuguese
(Portugal and Brazil), Polish and Arabic. It opens in the browser's language, the footer switches it, and `?lang=ar`
links to one. Arabic reads right to left, so the whole layout mirrors. Proper names (vehicles, shops, districts) stay
as the game has them. See [docs/i18n.md](docs/i18n.md).

Search matches every word you type against a location's name, type, category, district, area, real-world
counterpart and description, in the map's language and in English, ignoring case and accents (and, when nothing matches as typed, allowing a typo or two), so "ritz" finds the hotels based on Ritz-Carlton buildings and
"card key lento" finds the cards in Key Lento. Results come in three groups: districts, categories (such as "WAiNK
scans") and locations. Up and down move through the results, Enter picks one and Escape clears the box. Picking a category
shows only that category. Picking a district, or clicking one on the map, shows only the locations inside it; the
"Only <district>" chip in the panel counts how many of its collectibles and activities you have found ("Only Hamlet, 12
of 71 found") and shows everything again when clicked. A `?district=` link opens zoomed to that district.

### Keyboard shortcuts

`⌘K` (Ctrl K off a Mac) or `/` opens a search box in the middle of the screen. It searches what the panel does and
also lists actions: Share progress, Hide found, Base map, District names, 100% checklist, Standard edition, Side panel,
Copy link, Embed map, and guide steps while following one. Toggles show whether they are on and stay open after Enter.
Chips under the box (All, Locations, Districts, Categories, Actions, Guides) narrow the list; Tab and Shift+Tab move
between them. With a location's card open and nothing typed, the box leads with that location: Copy link, and for a
collectible or activity Mark as found and Next nearby. `?` lists every shortcut.

| Key                  | Does                                             |
| -------------------- | ------------------------------------------------ |
| `⌘K` / `Ctrl K`, `/` | Search box                                       |
| `?`                  | Shortcut list                                    |
| `Esc`                | Close (the panel's search box: clear)            |
| `+` `-`, arrows      | Zoom, pan (map focused)                          |
| `F`                  | Mark the open location found                     |
| `N`                  | Next nearby not found                            |
| `H`                  | Hide found                                       |
| `[`                  | Side panel                                       |
| `J` / `K`            | Next / previous step of the guide being followed |

The keys follow what other sites use: `⌘K` and `/` as on GitHub, Linear and Slack, `?` as on GitHub and Gmail,
`J`/`K` as in Gmail, `[` as in Linear, `+`/`-` and arrows as in Google Maps. One-letter keys do nothing while
typing in a field or with Ctrl, ⌘ or Alt held, and read the key's place on the keyboard, so they work on Russian and
Arabic layouts too. They can be turned off in the `?` list (WCAG 2.1.4, for speech input); the choice is kept in the
browser. Embeds have no shortcuts, so they never take keys from the page around them (`src/shortcuts.ts`,
`src/components/Shortcuts.tsx`, `src/components/Palette.tsx`).

The map is drawn on the GPU with [MapLibre GL JS](https://maplibre.org), pins included, so the panel's **In view** section lists the locations on screen as buttons, nearest
the centre first. With a keyboard or screen reader, open it, pick a location, and focus moves into its popup.

There are list pages too: one per category (`/c/meteorites/`), one per district (`/d/hamlet/`) and an index of both
([`/browse/`](https://gta6.fbritoferreira.com/browse/), linked from the panel), each listing every location with where it
is (`scripts/export-hubs.ts`). They link every location page, so none is reachable only through the sitemap.

Locations also have their own pages for search engines, at `https://gta6.fbritoferreira.com/l/<id>/` (for example
[`/l/hidden-package-001/`](https://gta6.fbritoferreira.com/l/hidden-package-001/)), listed in
[`sitemap.xml`](https://gta6.fbritoferreira.com/sitemap.xml) (an index of one sitemap per language). A missing `/l/<id>/` page forwards to the map at that id; any other
missing page shows a short "not on the map" page (`404.html`). `scripts/export-pages.ts` writes them during the
build: plain HTML with the name, district, screenshot, real-life counterpart, nearby locations and an "Open on the
map" link. Only locations with a description or screenshot, and places with a real-world address, get a page.

Every location and list page also exists in each of the map's other languages, under a prefix: `/pt-pt/`, `/pt-br/`,
`/ru/`, `/fr/`, `/de/`, `/es/`, `/pl/` and `/ar/` (for example
[`/pt-pt/c/meteorites/`](https://gta6.fbritoferreira.com/pt-pt/c/meteorites/)). English stays at the root, paths
keep their English slugs, each page links its other languages (and tells search engines with `hreflang`), and "Open
on the map" opens the map in the page's language. Arabic pages read right to left.

The map keeps working with no signal. After one visit, `public/sw.js` (a service worker) answers from the browser's
cache when the network doesn't: the page, data and gallery guides are fetched fresh when online, and tiles, pins and screenshots are
kept once viewed (shown from the cache, then refreshed in the background, so a replaced screenshot shows
on the next visit). Areas you have never zoomed into stay blank offline. It only runs in the built site, not in
`pnpm dev`.

Collectible and activity popups have **Mark as found** and **Next nearby** on one line: Next nearby jumps to the
closest one of the same category you haven't marked found, within the current district filter. The card's **⋯** holds
Copy link, Add or Replace screenshot and Report a problem. A stunt jump's bonus challenge shows as its own row, on the
card and on its location page.

The side panel files categories under tabs (All, Collectibles, Activities, Crime, Places, Other). Each group has a
switch that shows or hides all of it, and its tab a bar for how much is found; **Show all** and **Hide all** cover every
group, and **Only** on a row leaves just that category. A first visit starts with every category off; after that the
map reopens as you left it (filters, view and panel, kept in the browser). Opening someone's link doesn't change that. **Options** holds District
names, Hide found, 100% checklist (only the categories the in-game 100% Completion list counts, found ones hidden) and Standard edition; **⋯** holds Embed map, Copy link and the language menu.

"Found" progress is kept in the browser. **Share progress** (in **Options**) copies a link (`?progress=...`, one character per 6 trackable locations, about 300 today) that
carries it to another device: opening the link asks whether to replace that device's progress or add to it. The link
holds one bit per trackable location in data order, plus how many it covers and a checksum of those, so it keeps
working after a data sync adds locations (they start unfound); if earlier entries changed, it is reported as outdated
instead of marking the wrong locations (`src/progress.ts`). There are no accounts and
nothing is sent to a server. The live site counts visits with Google Analytics (GA4 through Google Tag Manager, [`public/ga.js`](public/ga.js));
previews, local builds and forks do not load it.

## Guides

A guide is an ordered list of steps on the map: a title, an author, a short intro and steps that are either a location
or a note (a note can point at a spot on the map). Guides live in the link, so there is no server: a guide link carries
its steps after `#guide=` (compressed with the browser's `CompressionStream`, `src/guide.ts`), and a guide in the
repository gallery (`public/guides/`, see below) opens as `?guide=<slug>`. Opening one selects the **Guides** tab in the
panel and draws the steps on the map as numbered markers joined by a line, above the pins and whatever the category and
district filters show. The address bar keeps the guide while you follow it, so a reload carries on; **Stop following**
drops it.

In the tab, **Next step** (also in a location's popup) goes to the first step still to do. **Tick** marks a step done
and **Go** shows it again. A step on a collectible or activity is done when that location is marked found, so ticking
it changes your found progress too, and sharing progress shares it. Any other step (a note, or a place that isn't
tracked) is ticked per guide, in the browser. A location that has since been removed from the map shows as removed and
is skipped. A note with no spot on the map has nothing to fly to, so **Next step** and **Go** open the tab on it
instead. Text in a guide is always shown as plain text, never as HTML.

### Making a guide

**New guide** in the Guides tab opens the editor. Fill in a title, an author and an intro, then add steps: click a pin
on the map to add that location, or press **+ Note step**, type the note and press **Place on map** to give it a spot
with one click (Enter adds it without a spot, Escape cancels placing). While you edit, the map draws your steps instead
of the guide you follow, and clicking a pin adds it rather than opening its popup (a cluster still zooms in). Each step
has **Move up** and **Move down** buttons (rows can also be dragged), a remove button and, for a location, an optional
tip. **Copy and edit** on a guide you follow starts from a copy of it.

Your draft is kept in this browser (`guide-draft`), so closing the page loses nothing; **Edit your draft** picks it
up again. **Share link** copies `#guide=` followed by the draft, compressed, so anyone who opens the link follows the
same steps. Limits: title 80 characters, author 40, intro 500, a tip or note 200, and 1,000 steps.

**Submit to gallery** opens a pre-filled GitHub issue (`.github/ISSUE_TEMPLATE/guide.yml`, label `guide`) with the title and
share link, for a guide you want in the repository gallery; submitting means agreeing to publish it under CC BY 4.0. If
the link is too long for a pre-filled URL (6,000 characters), it is copied and the form opens without it, to paste.

### Adding a guide to the gallery (maintainers)

Gallery guides live in `public/guides/<slug>.json` (with `"license": "CC-BY-4.0"`), listed in `public/guides/index.json`.
For a submitted issue, run `pnpm guide:import <issue-number>` (needs the GitHub CLI). It reads the issue's share link,
refuses an unticked licence box, a link without `#guide=`, a guide that fails validation, or a pin id that is not in
the data, then writes the guide and the index and prints the slug (`-2`, `-3` on a clash). It does not commit: review
the files and open a PR. `pnpm validate` (part of the build) fails on a gallery guide with an unknown pin id, no licence,
or a missing `index.json` entry, so fix a guide whose pin was removed before merging.

### Gallery pages

The build writes a plain HTML page for every gallery guide, in every language (`scripts/export-guides.ts`): `/guides/` lists
them by title (with author, language and step count) and `/g/<slug>/` shows one (title, author, intro, ordered steps, each location linking to its `/l/<id>/` page
when it has one, and an **Open on the map** link to `/?guide=<slug>`). Other languages sit under their prefix, like
`/pt-pt/guides/` and `/ar/g/<slug>/`, with `hreflang` links between them, and both are in the sitemaps. With no guides in
the gallery none of these pages is written, and the Guides tab shows its **Browse the guide gallery** link only once
`public/guides/index.json` lists one.

## Use the data

Every file in [`public/`](public) is published at the same path on the site, so the URL for any file is the site
address plus its path:

| What               | URL                                                                                     |
| ------------------ | --------------------------------------------------------------------------------------- |
| Locations          | `https://gta6.fbritoferreira.com/data/locations.json`                                   |
| Places             | `https://gta6.fbritoferreira.com/data/places.json`                                      |
| Categories         | `https://gta6.fbritoferreira.com/data/categories.json`                                  |
| District outlines  | `https://gta6.fbritoferreira.com/data/districts.json`                                   |
| Land (coastline)   | `https://gta6.fbritoferreira.com/data/land.json`                                        |
| Surface            | `https://gta6.fbritoferreira.com/data/surface.json`                                     |
| Roads              | `https://gta6.fbritoferreira.com/data/roads.json`                                       |
| Railways           | `https://gta6.fbritoferreira.com/data/rails.json`                                       |
| Route shields      | `https://gta6.fbritoferreira.com/data/routes.json`                                      |
| Base map tiles     | `https://gta6.fbritoferreira.com/tiles/{night,day}/{z}/{z},{y},{x}.webp`                |
| Pins               | `https://gta6.fbritoferreira.com/icons/pins/{type}.webp`                                |
| Screenshots        | `https://gta6.fbritoferreira.com/screenshots/{id}.webp`                                 |
| Everything, listed | `https://gta6.fbritoferreira.com/assets.json`                                           |
| Mobile apps        | `https://gta6.fbritoferreira.com/mobile/version.json` (see [Mobile apps](#mobile-apps)) |

GitHub Pages sends `Access-Control-Allow-Origin: *`, so you can `fetch` these from any site. With Leaflet:

```js
const BASE = "https://gta6.fbritoferreira.com";
const map = L.map("map", { crs: L.CRS.Simple, minZoom: 0, maxZoom: 7 });
L.tileLayer(`${BASE}/tiles/night/{z}/{z},{y},{x}.webp`, { tileSize: 256, maxNativeZoom: 5, noWrap: true }).addTo(map);

const locations = await fetch(`${BASE}/data/locations.json`).then((r) => r.json());
for (const l of locations) L.marker([-l.y, l.x]).bindPopup(l.name).addTo(map);
```

Credit "Open GTA 6 Map" with a link to this repository; see [License](#license).

### Mobile apps

For an app, `mobile/` has ready-made MapLibre styles (`mobile/style-night.json`, `mobile/style-day.json`), every
location as longitude/latitude GeoJSON (all at once or one file per category), the pins as sprites, and a
`version.json` with a hash per file so an app downloads only what changed. The base maps are also published as one
PMTiles file each on the [`tiles` release](https://github.com/fbritoferreira/gta6/releases/tag/tiles), for MapLibre
Native to read over the network or offline. [docs/mobile.md](docs/mobile.md) shows how to use them on Android, iOS,
React Native and Flutter.

### Maps for gta.wiki

Every build also exports the collectibles and activities as [gta.wiki](https://gta.wiki/) interactive maps, in the
same format as the wiki's own maps (for example `Map:GTA Vice City: Hidden Packages`): one page per category, popups
reading `Location: [[District]]`, drawn on the wiki's own tiled Leonida map (`Map:LeonidaDay`, the
[Weird Gloop tiles](https://maps.weirdgloop.org/tiles/gta/leonida-day/1795106372277/view?map=LeonidaDay)), with markers
in game coordinates. When that page moves to a new tile version, update `LEONIDA_TILES` in `scripts/export-wiki.ts`. Embed one in an
article with `<map width="100%" height="600px">Map:GTA VI: Hidden Packages</map>`; the older `{{Map|data=...}}` template
only draws image maps and leaves an empty box, so the sync below rewrites any `{{Map|data=Map:GTA VI: ...}}` it finds
to `<map>`.

- `https://gta6.fbritoferreira.com/wiki/index.json`: the page titles and where to get each one
- `https://gta6.fbritoferreira.com/wiki/maps/<kind>.json`: the JSON for a `Map:GTA VI: ...` page
- `https://gta6.fbritoferreira.com/wiki/articles/<n>.wiki`: the generated block of an article (below)

`scripts/export-wiki.ts` builds them; Places (shops, food, transport) are left out, as the wiki maps only collectibles
and activities. Cocaine flamingos have their own map, `Map:GTA VI: Cocaine Flamingos`, apart from the other hidden
packages (weed, cash, mailboxes); `pnpm validate` fails when a data sync files one as a hidden package. SCOOP containers, yellow loot boxes, doubloons, luxury watches, clothing pickups, Kitty Litter labs and secrets and easter eggs have their own categories and maps too (`Map:GTA VI: SCOOP Containers`, `Map:GTA VI: Yellow Loot Boxes`, and so on). Some map pages split a category into layers by type, or leave types out, to match the article they sit in (`WIKI_LAYERS`): Fences and Pay 'n' Spray, Video Games, Pool and Mini Golf, and Magazines, Books and Comics without the style and tattoo magazines. Collectible cards get no map page: editors keep `Map:GTA VI: Collectible Cards` themselves, checked against `Collectible Card Sets/locations`. `Map:GTA VI: 100% Completion` combines the completion items into one map with a layer each, and a layers button (`showLegend`) to show or hide them.

Some articles also carry a generated block: the interactive map and a sortable table of every location (`ARTICLES` in
`scripts/export-wiki.ts`, for example `Payday Loans`, `Bank Jobs`, `Stick Ups`, `Meditation Spots`, `SCOOP Containers`, `Luxury Watches`, `1010 Murals`, `Ahol Street Art`, `Magazine Tattoos`, `Fences`, `Fishing`, `Shooting Ranges in GTA VI`, `Doubloons`, `Treasures in GTA VI`, `Messages in a Bottle`, `Take Out Kitty Litter`). An entry with `mapOnly` gets the map but no table, for lists too long for one (`Secrets and Easter Eggs in GTA VI`, `Yellow Loot Boxes`, `Meteorites`, `Safes in GTA VI`, `Towable ATMs`, `Standout Vehicles`). `description` narrows an entry further: `Standout Vehicles` takes only the vehicles that name their in-game set, not ordinary spawns. The build writes each block to
`wiki/articles/<n>.wiki`. The block sits between two HTML comments that start with `<!-- Locations:` (pages made earlier use `<!-- Open GTA 6 Map`, which the sync still finds); the sync
replaces only the text between them, so the rest of the article stays as editors wrote it. A page without both comments
is skipped, so to add an article, put the comments on the page and add it to `ARTICLES`. If someone else changed anything inside the block since our last edit of the page (moved or added a pin, fixed a row, changed the map size), the sync skips the page and says so, instead of undoing their work; put their change in the data and edit the page once by hand to take it back. On a `Map:GTA VI` page someone else edited, the sync keeps their version and applies only its own changes since its last edit: pins it added (unless one is already at that spot) and pins it removed (if still where it put them). Every edit names the revision it was based on, so an edit made in the meantime makes the sync's edit fail rather than disappear. Nothing the sync writes on gta.wiki credits or links this project (blocks, map pages, edit summaries): the wiki counts that as self-promotion.

After every deploy to `main`, `scripts/sync-wiki.ts` (`pnpm sync:wiki`) logs in to the
[MediaWiki API](https://www.mediawiki.org/wiki/API:Main_page) with a bot password and edits only the map pages and article blocks
that changed, plus any page that embeds a `Map:GTA VI` page through `{{Map}}`. To enable it:

1. On gta.wiki, open [Special:BotPasswords](https://gta.wiki/w/Special:BotPasswords), create a bot (for example
   `map-sync`) with the grants "Edit existing pages", "Create, edit, and move pages", "Upload new files" and "Upload,
   replace, and move files".
2. Save the login and password as repository secrets: `gh secret set WIKI_BOT_USER` (for example
   `Fbritoferreira@map-sync`) and `gh secret set WIKI_BOT_PASSWORD`.

Without the secrets the step skips. `WIKI_DRY_RUN=1 pnpm sync:wiki` (after `pnpm build`) shows what it would change
without logging in.

## Embed the map

Click **Embed map** (in the panel's **⋯** menu) to get an `<iframe>` with your current base map, categories and view, or build the URL
yourself:

```html
<iframe
  src="https://gta6.fbritoferreira.com/?embed=1"
  width="100%"
  height="600"
  style="border:0"
  loading="lazy"
  title="GTA 6 map"
  allowfullscreen
></iframe>
```

| Parameter   | Example                 | Effect                                                                                                                                                               |
| ----------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `embed`     | `embed=1`               | Compact mode: filters start closed, with an "Open full map" button                                                                                                   |
| `style`     | `style=day`             | Base map, `night` (default) or `day`                                                                                                                                 |
| `kinds`     | `kinds=card,package`    | Categories to show (keys from `data/categories.json`). Defaults to everything except Places. `default,hotel` adds to the defaults, `default,-card` removes from them |
| `view`      | `view=3/500/480`        | Zoom, then x and y in map units                                                                                                                                      |
| `id`        | `id=hidden-package-001` | Open one location and zoom to it                                                                                                                                     |
| `district`  | `district=Hamlet`       | Show only the locations inside one district                                                                                                                          |
| `labels`    | `labels=0`              | Hide district names                                                                                                                                                  |
| `hidefound` | `hidefound=1`           | Hide collectibles the viewer has marked as found                                                                                                                     |
| `edition`   | `edition=standard`      | Hide what only the Ultimate Edition has (its shops, garages, gang and vehicles)                                                                                      |
| `lang`      | `lang=pt-BR`            | Language: `en`, `ru`, `fr`, `de`, `es`, `pt`, `pt-BR`, `pl` or `ar` (right to left). Defaults to the viewer's language                                               |
| `guide`     | `guide=night-run`       | Follow the gallery guide `public/guides/night-run.json`. A shared guide link carries its guide after `#guide=` instead, not in the query                             |

Keep the credit in the corner of the map visible; CC BY 4.0 requires it.

## The data

Everything here lives in `public/` and is served as is.

- `tiles/night/` and `tiles/day/`: the two base maps (Night: navy water and slate land; Day: turquoise water and sand
  land) at zooms 0 to 5, named `<z>/<z>,<y>,<x>.webp`. Each tile is a 1024 px image shown in a 256 px slot
  (`tileSize: 256`), so it stays sharp up to zoom 7 and on high-density screens. They are drawn from the data below by
  the pipeline in `scripts/tiles/` (see its README). At zoom 0 the map is 1024 units square
  (Leaflet `CRS.Simple`, latitude = -y). `tiles-low/` holds two coarser levels (-1 and -2) for the most zoomed-out
  views, made from zoom 0 by `node scripts/build-low-tiles.ts`. The app places the 1024-unit square inside a larger Web
  Mercator world for MapLibre (`src/coords.ts`); `?view=` links keep Leaflet zoom levels.
- `data/locations.json`: collectibles, activities and services. `kind` is the map category, `type` the label shown, `description` free text whose `; Label: value` parts (Take value, Security, Gang... listed in `src/facts.ts`) show as rows in the popup and on location pages,
  `x`/`y` map units, `screenshot` a path in `screenshots/` or null. `"edition": "ultimate"` marks what only the Ultimate Edition has; the map shows it
  with a badge, and the Standard edition option hides it. The sync doesn't set it: `pnpm validate` fails on a location whose
  description says it is Ultimate Edition only and that lacks the flag. A `type` has one spelling and one `kind`:
  `pnpm validate` fails on "Bus Stop" beside "Bus stop", or ATMs under two categories. Loot boxes and SCOOP containers hold random contents, so what someone found in one is written "Can contain the X card.", not "A member found the X card here." or "Members found X."; `pnpm validate` fails on the latter.
- `data/places.json`: named places with their real-life counterparts (`real_life`) and the area they sit in. A place
  that is also in `locations.json` (same name within 1 map unit; same category at the very same coordinates; or
  same category within 0.5 units and sharing a word, like "Marina" by "Peacock Bay Marina") is shown once. When the
  names don't show it, give the place `"same_as": "<location id>"` ("Watkins Auto Parts" is Moses's shop). The map
  merges these when it loads (`src/merge.ts`), and the place's old `?id=` and `/l/<id>/` links lead to the location.
- `data/categories.json`: every `kind` with its name, colour, icon (an emoji glyph), group, whether players can mark
  it as found, and `completion: true` on the categories the in-game 100% Completion checklist counts. Kenton's seven
  treasure sets are the `treasure` category (loose gold doubloons go in `doubloon`), and `bret` holds the three
  target decks with a fixed spot (13 to 15); decks 1 to 12 are search areas Bret marks in the game.
- `areas` (optional, on a location): search areas for something that roams instead of sitting at the pin, as
  `[x, y, radius]` in map units. The map draws each as a see-through circle in the category colour under the pin;
  Bret's target decks 1 to 12 use it, with approximate circles on the named areas.
- `pnpm validate` also lists possible duplicates to check by hand (same name close together, or two entries at the
  same coordinates); they are notes, not errors, since some are real pairs. A pair checked and kept goes in
  `data/not-duplicates.json` (its ids and a reason) so it isn't listed again.
- `data/removed.json`: ids taken out on purpose (duplicates, things not in the game), each with a reason. The data
  sync never adds them back, and `pnpm build` fails if one reappears. To remove a location, delete its entry and list
  its id here.
- `data/labels.json`: district names and where they sit.
- `data/districts.json`: approximate district outlines, generated from `places.json` by `pnpm districts` (part of
  `pnpm build`). There is no official boundary data; outlines sharpen as more places get an `area`. Each district is
  clipped to `land.json`, so outlines stop at the coast.
- `data/land.json`: the land as polygons in map units (`[[[x, y], ...], ...]` per polygon, outer ring then holes for
  lakes): the mainland, islands and keys, traced from Rockstar's printable Leonida map.
- `data/surface.json`: GeoJSON polygons in map units, each with a `layer`: `shallow` (shallow water along the coasts),
  `park`, `urban` (built-up ground), `paved` (runways), `building` and `sand`.
- `data/roads.json`: GeoJSON lines in map units, every road with its `kind`: `highway`, `main`, `street` or `minor`
  (country roads and tracks). Traced from the in-game map tiles by `scripts/roads/ingame.ts` (see `scripts/roads/README.md`).
- `data/rails.json`: GeoJSON lines in map units, the railways, traced from Rockstar's printable Leonida map.
- `data/routes.json`: the highway route shields on Rockstar's printable map: `ref` (`I-97`, `US-35`, `SR-1A`, `CR-62`...),
  `kind` (`interstate`, `us`, `state`, `toll` or `county`) and `x`/`y` in map units. The map has no street names, so
  there are none here.
- `icons/pins/<type>.webp`: the map pins, one per location type, where the type is the location's `id` without its
  number (`bank-001` uses `bank.webp`). A location filed under another category than its id type usually is (a card numbered `hidden-package-001`) uses its category's pin instead. Pins are 56×64 with the tail tip at the bottom centre. List every pin in
  `icons/pins/index.json`. Most are hand-drawn; the ones listed in `scripts/make-pins.ts` (meteorite, Ahol street art, random event,
  landmark, police, fire station, hospital, public transport, message in a bottle, cinema) are drawn in the same style
  by `pnpm pins` with [Lucide](https://lucide.dev) glyphs. To add a type, add a line there and run `pnpm pins`.
- `icons/<kind>.svg`: fallback icons for categories without a pin, from [Lucide](https://lucide.dev) (ISC, see
  `icons/LICENSE`), one per category: `pnpm validate` fails on a category without one (pick it from
  `lucide-static@1.77.0`, the version `scripts/make-pins.ts` uses).
- `screenshots/`: one image per location that has one, named after the location's `id`.

### Coordinates

Game coordinates have 0,0 at the map's centre and span 32,768 units. To get map units:

```
x = (gx + 16384) / 32
y = (16384 - gy) / 32
```

## Develop

Needs Node 24.2 or later and pnpm.

```sh
pnpm install
pnpm dev          # map at http://localhost:5173, reloads as you edit
pnpm build        # regenerate districts, validate data, type-check, bundle into dist/
pnpm preview      # serve dist/ the way GitHub Pages will
pnpm test         # unit tests (Vitest)
pnpm lint         # ESLint
pnpm format       # Prettier
```

Open the built site through `pnpm preview`, not by double-clicking `dist/index.html`: browsers block module scripts
and `fetch` on `file://` pages.

```
public/            served as is: data/, tiles/, icons/, screenshots/, sw.js
src/               the map app (Solid 2 + MapLibre GL JS)
  map.ts           the MapLibre map, drawn on the GPU, driven imperatively
  coords.ts        map units and Leaflet zoom to MapLibre coordinates and tile files
  state.ts         shared state: URL-backed filters, found progress, panel
  guide.ts         the guide format: validation, the #guide= link, step status
  guideState.ts    the followed guide, its ticks and the draft being made
  url.ts           reading and writing the query string
  data.ts          loading the data and picking each location's pin
  i18n.ts, i18n/   interface language and its strings, one file per language
  l10n.ts          applying a map data translation (public/data/l10n-<lang>.json)
  components/      the panel UI, one small component per file
scripts/           build-districts.ts, validate-data.ts, export-mobile.ts (run by pnpm build); build-pmtiles.ts; l10n.ts
docs/mobile.md     using the map in a mobile app
docs/i18n.md       languages, right to left, and keeping a translation current
.github/workflows/ Pages deploy with PR previews, the CLA check, and the PMTiles release (tiles.yml)
```

## Contribute

Corrections and new locations are welcome as pull requests.

- Before your first pull request can be merged, you sign the [Contributor License Agreement](CLA.md) by posting the
  comment the CLA bot asks for. It confirms you license your contribution under CC BY 4.0 and have the right to do so.
  You only sign once.
- Add or fix entries in the JSON under `public/data/`. Keep `id` unique across `locations.json` and `places.json`, use
  map units for `x`/`y`, and use a `kind` listed in `categories.json`.
- No Git needed for screenshots: on the map, open the pin and choose **Add a screenshot** (or **Replace screenshot**).
  It opens an issue with the location filled in; drag your image into it.
- Real Florida spots: a place's popup links its real-life counterpart to Google Maps, so you can compare it in
  Street View (to the exact spot when `real_life_lat`/`real_life_lng` are set, and straight into Street View when
  `real_life_street_view_pano` is). **Suggest a real-world spot** (or **Wrong real-world spot?**) opens an issue for the match; include how you
  know, such as a game screenshot or trailer timestamp next to a Street View link. Matches are reviewed before they go
  in.
- To add a screenshot yourself, put it in `public/screenshots/` named after the location's `id` (`.webp` preferred) and set
  `screenshot` to its path.
- To add a pin, put a 56×64 `.webp` in `public/icons/pins/` named after the location type and add the name to
  `index.json`.
- `pnpm build` checks that every JSON file parses, every screenshot file is used, every `screenshot` exists and is written as `screenshots/<file>` (no leading `/`), every `kind` is in `categories.json` (and none is `other` where the id type is usually filed elsewhere), no
  `id` repeats and the pin list matches the files. CI runs it, plus lint, format and tests, on every pull request, and
  checks every commit has a real author (not a placeholder such as a `.local` email). `main` is protected: the
  `deploy` and `cla` checks must pass before anything merges, admins included, so auto-merge waits for a green build.
- Each pull request gets a temporary preview on GitHub Pages under `pr-preview/pr-<number>/`. The link is posted on the
  PR and the preview is deleted when the PR closes. Merges to `main` deploy to the live site. A preview leaves out the
  tiles, screenshots, location pages and mobile files and reads the live site's tiles and screenshots instead: the live
  site is about 800 MB and GitHub Pages stops deploying past 1 GB, previews included. CI warns when the build passes
  900 MB and fails at 950 MB.
- Translations of the interface and the map data: see [docs/i18n.md](docs/i18n.md).

## License

[CC BY 4.0](LICENSE): use, share and adapt the data for anything, including commercially, as long as you credit this
project, link the license and say if you changed it. Suggested credit: "Map data from Open GTA 6 Map (fbritoferreira),
CC BY 4.0" with a link to this repository.

## Disclaimer

This is a fan project. It is not affiliated with or endorsed by Rockstar Games or Take-Two Interactive. Grand Theft Auto
and related names, the game's map art and in-game screenshots belong to their owners.
