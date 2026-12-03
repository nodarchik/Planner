# Palace 1 apartment — 3D model

Long reference notes live in `docs/`; read the matching file before working on that area.

Interactive, photoreal-leaning 3D model of one real apartment ("Palace 1", Tbilisi; plan PDF 107.3 m², owner counts 130 m² total with balconies). The owner iterates on layout and furniture by plain-language requests ("make the closet 1.30 m", "rotate the bed to face the balcony"). Every request must be answerable by a small, safe edit.

## Current state
- Vite + vanilla ES modules, three 0.160 + three-gpu-pathtracer. Procedural geometry and textures, plus CC0 Poly Haven assets in `public/assets/` (13 models, scanned normal/roughness maps, sky HDRI; sources in `assets/CREDITS.md`). Every asset has a procedural fallback.
- **The apartment is data: `src/plan/palace1.json`** (rooms, walls with openings, blocks, items, views). Code in `src/` builds whatever the file says. A layout or furniture request is an edit to that file, not to code.
- Photo render (path tracer), stills hook, lamps in lumens, cabinet bevels and pulls, shadow and orbit performance work are done (PLAN.md Phases 6–8 status).
- **Walk mode** (Phase 9, done): `Walk` button, eye height 1.60, 1.4 m/s (Shift 2.5), radius 0.25, collision from plan data; Esc or the button leaves, view change teleports, Photo/Cut/Edit plan and walk switch each other off. `P` (or the Photo button, labelled "Take photo (P)" while walking) renders from the walk pose with the walk FOV; leaving Photo walks on from the same spot (scripted `__still` does not resume).
- `PLAN.md` — the refactor + realism plan and its status.
- `legacy/palace-apartment.html` — the original single-file app (Claude artifact version 22). Reference only; do not edit.
- `baseline/*.png` — 13 reference screenshots (12 views day + `top_night`) of the current plan with models, scanned maps and sky loaded. Recapture them after any intended visual change.

## Commands
- `npm run dev` — dev server. `npm run check` — lint + validate + build. `npm run preview` — serve `dist/` on :4173.
- `npm run validate` — schema + reference checks, then the geometric checks (overlaps, clearances, door swings, routes). Findings are listed; `-- --strict` makes errors fail. `-- --all` lists passed checks too.
- `npm run build:single` — `dist-single/index.html`, one self-contained file without external assets, for the Claude artifact.
- `node tools/fetch_assets.mjs` / `node tools/fetch_textures.mjs` — re-download and convert the Poly Haven assets (needs network access to polyhaven.com).
- `npm run shots` — 13 screenshots of the preview server into `shots/` (~40 s with `SHOT_GPU=1` on an M4; ~22 min with default software GL); `npm run shots:diff` — compare with `baseline/` (fails above 2 % differing pixels; identical builds differ by 0.1–1.5 % on GPU (software-GL and GPU shots differ by 1–3 %, so keep the baseline from one mode) from unseeded ambient-occlusion noise, so also look at `shots/diff/*.png`: grain is noise, shapes are real changes).
- `SHOT_GPU=1 npm run shots` (also `tools/editor_test.py`) launches Chromium on the real GPU (ANGLE Metal on macOS) instead of SwiftShader; default stays software GL. `tools/launch.py` is the shared launcher; without CHROME_PATH or /opt/pw-browsers it uses Playwright's own Chromium. If system Python refuses pip, use `.venv` (`source .venv/bin/activate` first).
- `npm run stills` — `tools/stills.py`: 2560×1440 path-traced stills of the 12 day views into `renders/` (`--samples N` default 96, `--views a,b`, `--night`, `--focal mm`, `--fstop f`, `--bounces N`, `--draft` (48 samples, 1920×1080, into `renders/draft/`; wc, closet, bath, corridor, hall keep 96 samples; `--samples`/`--size`/outdir override); ~7–11 min per still at 96 samples on an M4; needs `SHOT_GPU=1`). `renders/` is gitignored (143 MB for 15 stills); every still there predates the denoiser change (darker, textures smoothed away): re-render all. A timed-out or failed still reloads the page and goes on with the next view.
- `python3 tools/editor_test.py <url> [dir]` — functional test of the in-page editor.
- `python3 tools/walk_test.py <url> [dir]` (`npm run walk:test` against :4173) — test of walk mode: collisions, doors, balcony edge, teleport, Esc, mode exclusion, phone stick (needs `SHOT_GPU=1` for speed).
- `npm run products:test` (needs `npm run preview` on :4173) — all shop products: box sizes, kind sanity, contact sheets.
- `npm run chat:test` / `history:test` / `chat-api:test` / `editor:test` / `walk:test` / `sync:test` (need `npm run preview` on :4173 for the browser ones). `python3 tools/chat_test.py <url>` — test of the in-app assistant against a mocked `/api/chat` (no Claude API call). `node tools/chat_api_test.mjs` — api/chat.js with a stubbed client (model allow-list, per-model options). `python3 tools/history_test.py <url>` — saved chat history against mocked `/api/chat` (strict conversation check) and `/api/history`.
- `python3 tools/bindings_test.py <url>` (`npm run bindings:test` against :4173) — test of input bindings: default table, three-finger pan, wheel remap, keys, rejection and rollback, walk mode, `?safe=1`.
- `npm run sync:test` — shared plan storage: `tools/plan_api_test.mjs` (api/plan.js with a stubbed Blob module) then `tools/sync_test.py <url>` (browser, mocked `/api/plan`).
- Python needs `pip install playwright pillow numpy`; Chromium is taken from `CHROME_PATH` or `/opt/pw-browsers/chromium`.

## Local setup
- Prerequisites: Node 20+ and `npm install`; Python 3 venv (`python3 -m venv .venv && source .venv/bin/activate && pip install playwright pillow numpy && playwright install chromium`); Vercel CLI (`npm i -g vercel`, then `vercel link` once).
- `.env.local` (gitignored, copy from `.env.example`): `ANTHROPIC_API_KEY` (needed by the assistant); optional `CHAT_PASSWORD`; optional `ANTHROPIC_WORKSPACE_ID` (needed when the API key is not scoped to a workspace).
- Shared plan edits need a private Vercel Blob store connected to the project; it adds `BLOB_READ_WRITE_TOKEN` (or `BLOB_STORE_ID` + OIDC). Store setup (NOT yet run or verified): `vercel blob create-store palace1-plan --access private -e production -e preview -e development -y`. `vercel env pull .env.local` brings the token for `npm run dev:full`, but it overwrites `.env.local`: back up the `ANTHROPIC_API_KEY` line (and any local-only values) first. Without a store `/api/plan` answers 503 and the app stays local-only (badge "Saved on this device only"). Without `CHAT_PASSWORD`, anyone who can reach the site can overwrite the shared plan (today the site is behind Vercel login). The single-file build never calls the API. Known: two simultaneous very first writes (no stored blob yet, so no etag) can race.
- `npm run dev` — app only, http://localhost:5173 (no assistant). It calls `/api/plan`, gets `index.html` back, and goes local-only (badge).
- `npm run dev:full` — app + assistant API with `.env.local` loaded, http://127.0.0.1:3000 (`tools/dev-full.sh`; stops with a clear message if `.env.local` or `vercel` is missing).
- `npm run check` — lint + validate + build.
- Screenshots / stills: `npm run build && npm run preview`, then in another shell `SHOT_GPU=1 npm run shots` and `SHOT_GPU=1 npm run stills`.

## How to make a change
1. Edit `src/plan/palace1.json` (one value where possible). Examples: closet depth → `items[closet-b1].unitDepth`; wardrobe width → `from`/`to`; vanity basins → `basins`; guest shower side → `along`; move a wall → its `from`/`to` (and the room `poly` points on it).
2. `npm run validate` and read the findings. Report any value below standard.
3. Screenshot the affected views and look at them.
The owner can make the same edits in the page (Edit plan) and paste the "Copy changes" summary; apply those lines to the JSON.

### Plan file conventions
- Walls: `from`–`to` is the reference face (axis-aligned), `t` thickness grows towards `grow` (N/S/E/W). Openings: `at` (coordinate along the wall) + `w`; types `door`, `window`, `balconyDoor`, `arch`; `leaf` = hinge end, swing side, open angle in degrees; each leaf gets a light switch on the latch side automatically, `leaf.switch: false` turns it off (place a `switch` item by hand instead).
- Wall-attached items: `wall` + `side` (the face the item stands against and protrudes from) + `from`/`to` along the wall + `depth`. Moving the wall moves the item. Alternative without a wall: `axis` + `back` + `face`.
- Free furniture (catalog types sofa, coffee, dining, chair, armchair, stool, sidetable, floorlamp, desk, deskchair): `pos` [x, y], `rot` degrees clockwise as seen from above (0 = facing north) or `lookAt` [x, y], `variant` index into `DESIGNS` in `src/catalog.js`.
- Bathtub: `shape:"oval"` = freestanding oval tub (solidWhite, brass floor filler); default is the built-in box. Material key `marfil` = CL KER Torla Marfil Matt 60 × 120 tile (scan `marfil_map.webp`).
- `resize` [x, height, y] (any built item; Size box in Edit plan): scale factors, 0.2-4; wall items keep their back on the wall and stay centred along it, footprints follow. The Size box writes native keys where the builder honours them (`to`, `depth`, `height`, bed `size`, `rect`), else `resize`.
- `rot` (degrees clockwise from above) on a wall-attached `bathtub` turns it about its footprint centre (body, checks and walk collision follow; editor: rotate buttons / R key / `rot` field); no `rot` = as before.
- Room `wallFinishBy` { side N/S/E/W: material key } overrides `wallFinish` on that wall of the room (unused now; the bath sink wall (east wall x 7.37, y −0.01–2.25, full height), the NW niche back (shelves) and the WC niche above the cistern box (back and two sides, z 1.20–1.50 only) carry `onyxWave` as panels in `accent-bath`; the shaft face is plain marfil: 33.3 × 55 cm portrait relief tile, grid from the floor; scan built by `tools/make_onyx_wave.py` from the generated 3 x 2 tile sheet).
- `vanity` keys: `mirrorLights:"sides"` (shorter mirror, a lit brass bar at each end, 2 × 600 lm kind `mirrorBar` instead of the one mirror lamp), `underLight:true` (emissive LED line under the cabinet, no lamp), `basin:"inset"` (with `basins:1`: 0.55 × 0.32 cutout in the stone top, white bowl 0.12 deep, deck tap; default = vessel bowl).
- `laundryTower` takes `height` (cabinet top; top board adds 0.02; default 2.6).
- `wardrobe` keys: `pull` ("none" = handle-less), `top:false` (no oak top board), `plinth` (m, recessed base with a LED line), `inlay` (m inset, brass frame on each door); `front:"wall"` = wall-coloured doors.
- Beds: `anchor` { wall, side, offset along the wall, gap } or free `pos` + `rot`.
- `coversWall` (margin in m) makes wall mouldings skip the item. `label` puts the item in the Furniture overlay and table (sizes are measured from what is built).
- `parts` item (any object the catalog lacks): `pos`, `rot`, `h` (base height), `label`, `solid:false` (no floor footprint), `parts:[{shape: box|rbox|cyl|sphere, pos:[x,y,z] (x,y centre, z bottom, local, metres), size ([w,d,h] | [r,h] | [r]), rot:[rx,ry,rz] degrees, material (key of `M`), color (hex tint), radius}]`. Builder `src/items/parts.js`.
- Surface colours (hex `#rrggbb`, all optional, defaults leave the look unchanged): `floors[i].color` (+ `material`/`finish` keys), `meta.style.floorTint|wallTint|ceilingTint|trimTint|frameTint`, `walls[].color`, `blocks[].color`, `ceilings[i].color`, `rooms[].wallColor|trimColor`, `openings[].leaf.color`; items use `look`. Applied in `src/arch/shell.js`.
- `glb` on `bathtub`, `wc`, `vanity`: `{ path:"assets/bath/x.glb", rot?: yaw deg (0 = the model's +Z faces out from the wall), fit?: "box" (default, stretched to size) | "width", size?: [along wall, out, height] (default: the built body's own box; back stays on the wall), lift?: underside height (default: the body's) }` replaces only the body (filler, flush plate, mirrors, lights stay); missing file or single-file build keeps the parametric body (`src/items/util.js` `glbSwap`).
- Models: a catalog design marked "(3D model)", a `planter` with `model`, or an item of type `model` (`model` id from `MODELS` in `src/assets.js`, `pos`, `rot`, `h` = height of its base, optional `width`).
- Shop products (`type:"product"`, `src/items/product.js`, `product-designs.js`, `comforter-models.json`): see `docs/shop-products.md`.
- Lights: `type:"light"` items take `lm` (lumens) and `k` (kelvin); builders' own lamps read `meta.lights.kinds` (lm, K per fixture or per metre); `meta.lights.scale` maps lumens to scene units (one constant). Lamps of rooms without windows are also on in day Photo.
- Input bindings (`meta.bindings`: camera gestures and key shortcuts editable like any value) and device limits: see `docs/bindings.md`.
- `meta.site` (lat, lon, time zone) and `meta.north` (compass bearing of plan north, degrees; 352 was read off a map screenshot and is approximate) drive the sun; `meta.sun` is the default month and hour.
- Skirting, wall cladding, mouldings, rounded corners and ceiling trays are derived from rooms and walls; nothing is listed by hand.

## Photo render and performance notes
- Photo render (`src/pathtracer.js`, `src/denoise.js`), shadows, Fast mode, performance and texture notes: see `docs/photo-render.md`. Read it before changing rendering.

## Owner preferences
- Replies: blunt, short, no filler, no questions, no offers. State what changed and stop.
- Only the **Soft classic** layout exists.
- Design language: greige walls (#E9DDCC), picture-frame mouldings + chair rail, light-oak chevron floor, rounded-shoulder arches, fluted rounded corners, coffered ceilings with LED cove, brass, travertine, cream lacquer, bouclé.
- Dimensions are in metres, shown to 2 decimals. Walk-in closet units: 0.50 m deep maximum.

## Coordinate system
Plan coordinates `(x, y)` in metres, x → east, y → south, origin at (0, 0); the NW interior corner of bedroom 1 is at (0, −0.15). three.js mapping: plan x → world X, plan y → world Z, height → world Y. Ceiling height `H` = 2.80.

| Room | x | y | Notes |
|---|---|---|---|
| Bedroom 1 | 0–2.95 (lobe to 4.85 at y 2.88–3.81) | −0.15–3.81 | door on east wall y 2.88–3.68; west wall: window y 1.63–2.83, balcony door y 2.84–3.61 |
| B1 walk-in closet | 3.05–4.85 | −0.15–2.78 | partition x 2.95–3.05; entrance fully open (x 3.05–4.85 at y 2.78–2.88), no arch, no door |
| Kids room (bed2) | 0–5.55 | 3.98–7.15 | door on east wall y 4.79–5.69; west wall: balcony door y 4.74–5.48, window y 5.48–6.71 |
| Bathroom | 4.95–7.37 | −0.01–2.25 (north edge: −0.32 at x 4.95–5.27, shaft at −0.01 x 5.27–6.64, recess −0.53 at x 6.64–7.37) | door x 5.77–6.57 in south wall (hinged west, swings north into the room, shown open 90°) |
| Corridor | 4.99–6.59 (to 5.65–6.59 at y 3.81–4.35) | 2.39–3.81 (to 4.35) | open to hall (no arch) |
| Hall | 5.65–9.45 | 4.35–7.15 | entrance door x 5.78–6.73 (south wall, hinged west, swings north into the hall, shown open 90°) |
| Kitchen | 7.52–9.455 | −0.15–4.21 | arch to hall x 7.71–9.26 (south wall); column x 9.21–9.70 at y −0.09–0.11 |
| Studio (living + dining) | 9.455–14.27 | −0.15–4.21 | balcony doors on east wall y 0.89–1.69, 1.69–2.48, 2.48–3.28 |
| Office | 9.55–14.27 | 4.40–7.15 (shaft notch x 9.84–11.47, y 6.64–7.15) | door on west wall y 4.83–5.60; east wall: balcony door y 4.71–5.51, window y 5.51–6.55 |
| Guest shower room | 7.58–9.32 | 7.41–8.93 | door x 8.50–9.20 in the north wall (office-side corner), hinged east, swings south into the room, shown open 90°; niche x 7.27–7.58 at y 8.51–8.93 on the west wall (back x 7.27, 0.42 along × 0.31 deep) |
| West balcony | −1.80–−0.25 | −0.15–7.15 | off both bedrooms |
| East balcony (main) | 14.52–15.97 | −0.15–7.15 | off studio and office |

## Current furniture plan (Soft classic)
- **Bedroom 1**: bed 1.80 × 2.00 (label says 160), headboard on the closet partition (x 2.95), faces west to the balcony; nightstands (2.60, 0.21) and (2.60, 2.53); beauty table x 0.60–1.70, y 3.35–3.81 on the south wall + 0.40 m organiser x 1.72–2.12, vanity stool (1.15, 3.05).
- **B1 closet**: east units depth 0.50 (x 4.35–4.85), north unit depth 0.30, west units depth 0.30 (x 3.05–3.35); drawer units under the rail, top shelf at 2.42; face-out hanging; aisle 1.00.
- **Kids room**: king bed 1.80 × 2.00, headboard on south wall (cx 1.58), nightstands (0.30, 6.90) and (2.75, 6.90); hinged wardrobe x 4.10–5.55, y 6.55–7.15, h 2.60, 3 doors; kids desk (4.20, 4.28).
- **Bathroom**: WC cistern box 0.73 × 0.52, h 1.20 filling the NE recess (`prewall-bath`, x 6.64–7.37, y −0.53–−0.01, travertine60 front (plain room wall tile), marfil top) with the WC on its front (0.37 × 0.55, x 6.68–7.05, y −0.01–0.54, facing south); bidet 0.37 × 0.55 flat on the north shaft face next to the WC (x 6.09–6.46, y −0.01–0.54, 0.22 clear of the WC), facing south; vanity 1.20 × 0.48 with one inset basin (0.55 × 0.32 cutout, bowl 0.12 deep, deck tap; vase at (7.13, 2.05)) on the east wall (x 6.89–7.37, y 1.05–2.25), facing west, lit by two brass bars at the mirror ends (2 × 600 lm) and an LED line under the cabinet; freestanding oval bathtub 1.70 × 0.70, h 0.60 (`bathtub-bath`, `assets/bath/tub.glb` over the oval builder, west wall, x 4.95–5.65, y −0.01–1.69), no shower; above the box a lit open niche z 1.20–1.50 (LED line, 300 lm 3000 K) and a walnut cabinet z 1.50–2.60 with 2 doors and brass edge pulls (`cabinet-bath`); brass towel rail 0.45 wide on the east wall (x 7.37, y 0.38–0.83, bars 0.90–1.50); ceiling: 5 recessed downlights (400 lm, 3000 K, 2,000 lm total) at (6.55, 1.65) vanity, (5.35, 1.55) tub (south end), (6.27, 0.25) bidet, (5.65, 0.25) tub (north end), (7.00, 0.25) WC (recess); LED lines in the NW niche; linear floor drain `drain-bath` 0.40 × 0.08 at (5.87, 0.09) along the shaft wall (0.06 off its face, room for the trap) between the tub and the bidet; door in the south wall x 5.77–6.57, hinged west, swings north (0.80 from the sink wall, 0.82 from the west wall); floor travertine60 like the walls, tinted #f9eedb; room light switch `switch-bath` outside on the corridor face (x 5.65, h 1.05, hinge side; no room on the latch side); `controls-bath` on the entrance (south) wall above the counter (x 6.77–7.02, y 2.25, h 1.11–1.19, west of the vase so all stay visible): exhaust switch, mirror light switch, outlet (nearest the mirror; 1.29 from the tub, 0.31 from the basin cutout); nothing on the sink wall.
- **Corridor**: washer + dryer tower y 2.39–3.10 (2.45 high, wall panel 2.45–2.80 above it on the arch-head line) and wardrobe y 3.11–3.95 (2.60 h), both x 6.59–7.37 (depth 0.78); robot vacuum niche at (6.98, 4.18); black ceiling track 0.70 m with 2 spots at x 6.29.
- **Hall**: stone console x 9.15–9.45, y 5.48–6.28, plaster artwork and brass sconce on the east wall; entrance wardrobe 1.72 × 0.40 (x 6.73–8.45, y 6.75–7.15; bench bay + 2 cupboard doors, 3-door top cupboard); chandelier.
- **Kitchen**: walnut kitchen NW (north run 1.69 × 0.58, west run 1.99 × 0.58), fridge housing and oven tower on the west wall (x 7.52–8.12, y 2.43–3.64), open shelves at the arch; bar x 8.82–9.42, y 0.21–2.15 with 4 stools; 3 brass glass-globe pendants over the bar.
- **Studio**: product sofa (chaise R) at (12.67, 0.97); coffee table (13.10, 1.52); dining table 1.40 at (10.25, 3.66) with 4 chairs; TV wall on the south wall x 11.75–14.25, LED line along the top of the panel (under the 2.64 ceiling border).
- **Office**: built-in desk x 11.47–14.27, y 6.47–7.15, 2 chairs; no wardrobe: walnut shelving on the shaft's north face (x 9.84–11.47, y 6.64): backboard 1.63 × 1.14 (z 0.99–2.13), 3 boards 0.22 deep, 0.028 thick (tops 1.128 / 1.528 / 1.928; the middle one 1.20 wide, right-aligned), brass front edges and one slim brass rod 0.012 × 0.012 (the shaft's rounded corner trim is off at the light column: `blk-shaft` bullnose NE only), LED under each board, books, bowl, vase, succulent; no floor lamp; tall utility cupboard in the slot by the door (x 9.55–9.84, y 6.64–7.15, 2.64 high; flush walnut doors z 0.08–2.13 and 2.136–2.58, fascia to 2.64, brass edge pull on the right of each door; no light); ceiling LED line 1.63 m (x 9.84–11.47, y 6.50, on the 2.80 slab) above the shelves with 2 lamps (300 lm, 3000 K, h 2.74); black ceiling track 3.34 m with 5 spots at y 5.59; desk task strip 2 lamps, 450 lm/m 3500 K (kind `deskStrip`).
- **Guest shower room**: shower 0.80 × 0.80 in the SW corner (x 7.58–8.38), glass wall east, fixed glass 0.40 (x 7.58–7.98) + sliding glass door 0.42 (x 7.96–8.38, inside the tray edge, drawn closed, 0.38 clear when slid open) on the north side, shower drain `drain-shower-wc` 0.10 × 0.10 at (7.43, 8.72) on the niche floor under the shelves (west of the tray); WC on the west wall y 7.61–7.97 (x 7.58–8.13, facing east, 0.20 to the north wall, 0.16 to the shower glass); basin 0.72 × 0.45 on the south wall x 8.49–9.21 with `onyxWave` decor behind it (x 8.38–9.32, the only panel in `accent-wc`; the shower walls are plain); towel dryer 0.50 on the north wall x 7.72–8.22; floor drain `drain-wc` 0.10 × 0.10 at (9.17, 8.78) under the floating basin; floor travertine60 like the walls, tinted #f9eedb, carried through the door threshold (x 8.50–9.20, y 7.13–7.31); room light switch `switch-wc` outside on the hall face (x 9.32, h 1.05, hinge side; no room on the latch side); `controls-wc` on the east wall by the mirror (x 9.32, y 8.64–8.90, h 1.11–1.19): outlet (nearest the corner, 0.93 from the shower tray), mirror light switch, exhaust switch; niche shelves `wc-recess-shelves` (4 travertine boards 0.28 × 0.40 at z 0.95 / 1.40 / 1.85 / 2.30, decor, LED under each) with an `onyxWave` panel on the niche back (x 7.27, y 8.51–8.93) in `accent-wc`.
- **West balcony**: 2 lounge chairs (−1.03, 2.15) and (−1.03, 3.35) with side table; children's play corner at (−0.90, 6.10); planters.
- **East balcony**: terrace sofa x 14.57–15.37, y 0.06–1.66; coffee table (15.65, 0.95); dining for 4 at (15.25, 3.60); herb garden y 6.72–7.05; 2 lounge chairs at y 5.35 and 6.30.

## Code map (`src/`)
- `plan/` — `palace1.json` (the apartment), `schema.json`, `plan.js` (working copy `plan`, `PUBLISHED`, wall/face/frame lookups), `geom.js` (pure geometry), `frame.js` (local frame for wall-attached builders: `u` along the wall, `d` out from it; works on all four wall directions), `footprints.js` + `checks.js` (automatic checks), `patch.js` (diff / patch / change summary; saved edits carry a base (`baseOf`) and stale ones are dropped on load (`dropStale`)), `walk.js` (walk collision: `walkSolids`, `moveCircle`; `geom.js` `solids()` / `pointInPoly`)
- `arch/shell.js` — `buildArchitecture`: slabs, floors, walls, openings, door leaves, skirting, cladding, mouldings, corners, ceilings from the plan · `arch/walls.js` — `wallRun`, glazing, `door`, `skirt` · `arch/soft.js` — `softPanels`, `softArch`, `softBullnose`, `softTray`
- `items/` — one parametric builder per item type: `loose.js` (bed, nightstand, rug, planter, curtain, wall art, light…), `hall.js`, `kitchen.js`, `storage.js` (wardrobe, laundry tower, walk-in closet, sliding door, bookshelf, built-in desk), `bath.js` (tub, shower, WC, vanity…), `living.js` (TV wall, beauty table, terrace sofa); `index.js` = registry + `buildItem`
- `catalog.js` — `DESIGNS`: swappable free-furniture designs · `furniture/` — shared shape helpers (`cab` cabinet run, `bed`, chairs, plants, decor)
- `api/chat.js` + `ui/chat.js` — in-app assistant (tools, first-message index, room loading, history cleaning, cache); `api/plan.js` + `plan/sync.js` — shared plan edits; `api/history.js` + `ui/chathistory.js` — saved assistant chats: see `docs/assistant.md`. Read it before changing the assistant.
- `items/product.js` + `plan/products.js` (kind defaults, `productSize`) + `ui/picker.js` (shop product picker) + `products-hook.js` (`window.__products`, test hook) — shop products from `plan/comforter.json`
- `fast.js` — Fast mode (flatten materials, flat lights, `setFast`, `fastSync`, `fastLights`, `fastInherit`; hooks in `build.js` finish, `lighting.js` `syncLights`, `assets.js`, `tint.js`, `post.js` `applyPost`)
- `lights.js` — lumen helpers (`kindOf`, `pointCd`, `spotCd`, `stripNits`, `kelvin`), built-in default kinds when a plan has no `meta.lights`, `isWindowless` · `furniture/pulls.js` — cabinet pulls (brass bar / knob / edge pull, merged per cabinet run) · `tools/stills.py` (stills) · `tools/launch.py` (shared Chromium launcher, `SHOT_GPU=1`)
- `build.js` — `buildAll()` (after structural edits) and `rebuildItem(id)`
- `assets.js` — model and scanned-map loading (`MODELS`, `instance`, `swapIn`, `upgradeMaterials`); `lighting.js` — `solar()`, `setSun()`, sky
- `scene.js` — renderer, scene, camera, `world`, `movables`, and `state` (all shared mutable state). `textures.js`, `materials.js` (`M`), `lighting.js`, `post.js`, `pathtracer.js`, `primitives.js` (`B` box, `RB` rounded box, `C`, `S`, `lathe`, `tube`…)
- `ui/` — `walk.js` (walk mode: look, keys, stick, teleport, `window.__walk` test hook), `editor.js` (select, fields, drag with snapping, add/duplicate/delete, wall move, undo/redo, export/import, change summary, per-device persistence), `style.js` (finishes, presets), `dims.js` (labels computed from the plan), `panels.js` (Plan notes + checks), `toolbar.js`, `views.js`, `bindings.js` (`meta.bindings`: validation, OrbitControls mapping, wheel / three-finger / key listeners, `bindingsInfo()` for the assistant, `window.__bindings` test hook; `applyBindings()` runs at the start of `buildAll`)
- Random details (leaves, drapes, garments, books) are seeded per item id, so editing one item never changes another.

## Working rules
- Never change a room's wall coordinates without being asked — they come from the measured plan.
- After every visual change: run `tools/shot.py` for the affected views and LOOK at the PNGs before reporting.
- Keep clearances honest: aisles ≥ 0.60, door swings free, report any value below standard.
- One change per commit; commit message states the dimension changed.
