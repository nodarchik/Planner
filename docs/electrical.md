# Electrical plan

`Electrical` button (next to Edit plan) opens a full-window 2D drawing of sockets, switches and lights, built from `src/plan/palace1.json`. Code: `src/ui/electrical.js` (drawing, editing, print), `src/plan/electrical.js` (pure: door switches, wall faces, distances, counts), CSS at the end of `src/style.css`.

## Data keys (no new item types)
- `socket`: `wall`, `side`, `from` (centre along the wall), `h` (default 0.30); `kind` = `single | double | ip44 | tv | data` (default double); `note` (free text); `plate:false` = no 3D plate (drawing only; use it when the plate would sit inside a cabinet or appliance, or the room has a no-plates rule).
- `switch`: `wall`, `side`, `from`, `h` (default 1.05); `gang` 1-3; `way` 2 = two-way; `ctrl` = ids of the `light` items (or of items that own built lamps, e.g. `vanity-bath`) it controls, drawn as dashed curves; `note`; `plate:false`.
- `light`: `sym` = `ceiling | down | pendant | strip | track | wall`. Missing: id with `pendant`/`chandelier` = pendant, `rail`/`track` = track, `strip`/`led`/`line` = strip, else `h` >= 2.5 and `lm` <= 500 = down, else ceiling.
- Door switches are not items: `src/plan/electrical.js` `doorSwitch()` gives their place (used by the 3D builder and the drawing). Delete one in the drawing = `leaf.switch:false` on that opening.
- Lamps built inside other items (mirror bars, shelf lights, ...) show as grey fixed points labelled by the owning item; they are not editable there.

## In the page
Tools: Select, + Socket, + Switch, + Light (type chosen in the select). Add: click within 0.40 m of a wall face, clear of openings (lights: inside a room); positions snap to 0.05 (Shift = free). Select: click, side panel edits kind / gang / way / h / note / sym / lm / k; `Link lights` then click lights to toggle `ctrl`; drag moves (fittings slide along the wall and may hop to another face, lights move freely); Delete removes. Ctrl/Cmd+Z undo, Shift+Z redo, wheel zooms, drag on empty space pans, Esc closes. Every change goes through the editor's `edit()` (undo, local save, shared sync, 3D rebuilt).
Layers: Sockets, Switches, Lights, Furniture, Dimensions. The distance from a fitting to the nearer wall end or door frame shows for the selection; with the Dimensions layer or in print for all.
Opening it switches off Walk, Photo, Cut and Edit plan; each of those switches it off. Test hook: `window.__elec` (`open`, `close`, `counts`, `add(type, x, y, opts)`, `remove`, `select`, `screen`).

## Language and 3D view
- `KA | EN` switch in the toolbar (default Georgian, kept in localStorage `palace1-elec-lang`, not in the plan). Strings: `src/ui/electrical-i18n.js` (`ka` table keyed by the English text, `t(key)`; `room:<id>` names, `note:<lowercase note>` dictionary). Notes not in the dictionary show as typed. Georgian text uses system fonts (Noto Sans Georgian, BPG Glaho, Sylfaen), no web font.
- `Electric points` button (overlay row) or `3D view` in the Electrical toolbar: `src/ui/electrical3d.js` draws markers from the same `entities()` as the 2D drawing (sockets blue, IP44 teal, TV/data purple, switches orange spheres, lights yellow discs; always on top, through walls), drop lines to the floor, dashed switch to light links, labels for sockets and switches within 6 m of the camera (lights: no label). Not editable, off by default, hidden in Photo, skipped by Fast mode. Hook: `window.__elec.show3d(on)` and `count3d()`.

The `This room only` button (shown next to `Electric points` while the overlay is on, remembered in localStorage `palace1-elec-roomonly`, `state.elecRoomOnly`) hides the markers, lines and labels of every room but the one the viewer is in: the room containing the walk position, else the orbit target (then the camera) on the floor; outside every room or in a top view it keeps the last room (none yet = all shown). Each marker gets its room once at build from `entities()` (the room in front of its wall face, or the room around a light); a tick only toggles `visible`. Hook: `__elec.roomOnly(on)`; `count3d()` counts visible markers and adds `room`.

## Print
`Print` calls `window.print()`: A3 landscape, 10 mm margins, 1 m = 20 mm (1:50), black on white. Page 1: drawing, legend, title block; page 2: schedule (counts per room). No external assets, works in `npm run build:single`. Test: `npm run electrical:test`.
