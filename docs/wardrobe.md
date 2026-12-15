# Wardrobe planner

`Wardrobe` button (next to Electrical) opens a panel beside the 3D view with a front drawing of one wardrobe run, built from `src/plan/palace1.json`. Code: `src/ui/wardrobe.js` (panel, edits, print), `src/plan/wardrobe.js` (pure: runs, parts list, totals, findings, fit widths), `src/items/wardrobe.js` (3D interior), CSS at the end of `src/style.css`.

## Data
A run is `{ depth, height, sections: [{ id, w, parts: [{ type, z, h? }] }] }`.
- `closet-b1` (`walkInCloset`): runs under `sides.east`, `sides.north`, `sides.west`. Each has its own `depth` (max 0.50) and `height`.
- `wardrobe` items (`wardrobe-b2`, `wardrobe-corridor`, `wardrobe-entrance`): `sections` on the item; the run length is `|to - from|`, depth and height come from the item (the doors take 0.021 of the depth).
- `z` = underside of the part in metres from the floor; for a rail it is the rod height. Section ids are free text (`e1`, `k2`); split makes a new unique one.
- Part types and defaults: `shelf` (0.025 thick), `rail` (0.04, rod), `drawer` (h 0.20), `tray` (0.08), `shoe` (0.12 shelf, 0.22 per pair), `basket` (0.20), `bench` (h 0.10 = oak seat board 0.04 + cushion, plus a back cushion; z 0.45), `hooks` (a row of brass coat hooks 0.145 apart on the back wall, h 0.02; z 1.50). `h` is only written when it differs from the default (drawer, tray, basket, bench).
- Hinged wardrobe doors: normally `doors` equal doors. With `doorSplit` (m) on the item or `open: true` on a section, the doors follow the sections instead: one door per section (a pair when wider than 0.62), `open` sections get no door, and `doorSplit` cuts the doors into lower and upper ones (an open section keeps only its upper door; a `shelf` at the split height is the cupboard floor). `sideOpen: true` on the first or last section leaves its end panel out below the split. An LED line is drawn under the split over an open bay. The closed look of `wardrobe-b2` / `wardrobe-corridor` is unchanged (no such keys).
- Run length of a closet: the north run owns both corners (its length is the room width); east and west start at the front face of the north run and stop 0.015 / 0.025 before the south edge. So changing the north depth changes the east and west lengths; the mode rescales their last section in the same edit (refused if it would go under 0.30).
- Side panels are 0.025 thick, centred on the section borders; the end panels sit inside the run.

## Garments
Rails carry procedural garments on hangers (`src/furniture/garments.js`, called by `hang()` in `src/items/wardrobe.js`): shirts, jackets, trousers, skirts, and coats / dresses where the drop is 1.25 m or more. Runs 0.44 m deep or more hang side-on along one rod; shallower runs hang face-out on a rod per 0.48 m. Seeded per section, merged into two meshes per rail (cloth, hangers), no data keys.

## Findings (listed under the drawing, all runs, clicking one selects it)
- error: widths do not add up to the run length (+/- 0.005), unknown part type, no `z`, part outside 0 to height minus 0.025.
- warn: section under 0.30 wide, shelf span over 1.00, drawer / tray / basket top above 1.40, less than 0.90 hanging space under a rail, two parts overlapping in height.
- `Fit widths` appears when the current run's widths do not add up: it changes the last section, or scales all if the last would go under 0.30.

## Controls
- Click a section or a part; drag a part up or down (0.05 steps, Alt = 0.01; a drag under 0.02 keeps the old value); drag a divider sideways (0.01 steps, min width 0.30).
- Palette adds a part into the lowest free place of the selected section (Bench starts at 0.45, Hooks at 1.50). Section group: `Open bay` and, for an end section, `Open side` checkboxes (hinged wardrobes only); run group: `Door split` field (empty = none). The drawing shows an open bay dashed with the label and the split as a dashed line. Fields: part `z` and `h`, section width, run depth and height (closet only; the hinged wardrobe's depth and height are set in Edit plan).
- Split halves a section (new id), Merge joins it with the one on the right, Copy interior to all copies its parts to every section of the run.
- Totals (hanging m, shelf m, drawers, trays, baskets, shoe pairs, and benches / hook rails when there are any) and a grouped parts list (sizes to the millimetre) for this run or the whole wardrobe; `Copy list` puts it on the clipboard as tab-separated text.
- Undo / Redo buttons and Ctrl+Z; every change is a normal edit (Edit plan undo stack, saved plan, "Copy changes" gives one short line per changed section).
- Camera looks straight at the run from as far back as the whole run (length and height) needs, normal FOV, run centred in the part of the view the panel leaves free; the camera may stand outside the room and `camera.near` is raised so that everything up to 0.90 m (or the free aisle) in front of the run (walls, opposite units) is clipped, recomputed while orbiting and restored on close. A hinged wardrobe is shown without doors, and a door leaf standing in front of it is hidden while the mode is open.
- Phone (under 800 px): the panel is a bottom sheet. Esc or the close button leaves; Walk, Photo, Cut, Edit plan and Electrical switch the mode off.
- Print: A4 landscape, one page per run (with heights) and one page with totals and parts list.

## Test hook
`window.__wardrobe`: `open(id?, runKey?)`, `close`, `isOpen`, `state()`, `select(section, part?)`, `add(type)`, `start`, `toggleOpen`, `toggleSideOpen`, `movePart(section, part, z)`, `remove`, `resizeDivider(i, dx)`, `split`, `merge`, `setW`, `fit`, `duplicate`, `copyAll`, `setField`, `run(key)`, `scope(s)`, `printPrepare`, `printDone`, `listText`, `cam`, `leavesHidden`. Test: `npm run wardrobe:test`.

## Known limits
- Every `wardrobe` and `walkInCloset` item is listed, also without `sections` (or with the old array sides): the panel then shows `Start interior`, which creates default sections in one undoable edit (hinged: one section per door, a rail under a shelf at 2.0; closet: each side that is not a run becomes one, old bays kept as sections).
- Two devices editing the same wardrobe: the last save wins per `sides` / `sections` field.
- Parts are not checked against each other in depth; shoe shelves are drawn as a sloped shelf.
