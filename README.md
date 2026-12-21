# GTA 6 Map

A self-hosted interactive map of Leonida. No account: what you mark is saved on your own server, so
every device on your network shares the same progress.

- Mark locations as found, with overall, per-category and per-district progress.
- Favourite any location (☆ on its card) and filter to favourites only.
- Your own markers: right-click the map (long press on a phone), or use **+ Add marker**. Pick a category
  (waypoint, vehicle, weapon, stash, mission, shop, animal, photo spot, note), add a name and a note, tick it
  done later. They are listed in the **My markers** tab.
- Backup: export and import everything as one JSON file from the **My markers** tab.

## Run it on a home server

Everything is one small Node process (`server/server.mjs`): it serves the built map and keeps the save in
`data/state.json`. It listens on port 8686.

**From this PC** (the server needs Docker and SSH access; this is how it is deployed now):

    deploy/deploy.sh dev@192.168.10.87

It builds here, copies `dist/` and `server/` to `~/gta6-map` on the server and (re)starts the
`gta6-map` container. Run it again after any change.

**Or build on the server**, in a clone of this repo: `docker compose up -d --build`.

Then open `http://192.168.10.87:8686`. To have it at `http://192.168.10.87/gta6/` instead, add
`deploy/nginx-location.conf` to the nginx that already serves port 80.

There is no login, so anyone who can reach the port can change the save. Keep it on your home network.
Back up `data/state.json` (or use Export backup in the map).

## Develop

Needs Node 22 or newer and pnpm.

    pnpm install
    pnpm dev

Then open http://localhost:5173. The dev server has the same storage API and keeps its save in `data/`.
`pnpm build` writes the site to `dist/`; `pnpm start` serves it.

If the map is opened from plain static hosting (no API), it still works and keeps progress in the
browser only. The dot beside the progress bar shows which: teal is the server, grey is this browser.

## Credit

The default base map (the in-game map, `public/tiles/game`) and the place names (`public/data/labels.json`)
come from [gtadb.org](https://map.gtadb.org) ([repo](https://github.com/rolux/gtadb.org)), CC BY 4.0:
"GTA VI Map Tiles (CC BY 4.0) — https://map.gtadb.org". The names were converted to this map's units and
one coarser tile level was added.

The rest of the map data, the Night and Day tiles and the code come from [Open GTA 6 Map](https://github.com/fbritoferreira/gta6).
The data and tiles are CC BY 4.0 (see `LICENSE`): keep this credit if you share them.
No license is stated for the source code. Icons in `public/icons` are Lucide (ISC).
GTA material belongs to Rockstar Games and Take-Two Interactive.
