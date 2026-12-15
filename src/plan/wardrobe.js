// Wardrobe interiors as data (pure, no three.js; builder: src/items/wardrobe.js): run { depth, height, sections: [{ id?, w, parts: [{ type, z, h? }] }] }, z = underside (rod height for a rail), m.

export const BOARD = .025, DRAWER_H = .20, TRAY_H = .08, SHOE_H = .12, BASKET_H = .20, SHELF_T = BOARD, RAIL_H = .04; // default part heights
export const SHOE_PITCH = .22, MAX_TOP = 1.40, MAX_SPAN = 1.00, MIN_W = .30, MIN_HANG = .90, DEFAULT_HEIGHT = 2.6, TOL = .005;
export const DOOR_T = .021; // door front + gap of a hinged wardrobe: its interior is that much shallower than the item
export const PART_TYPES = ['shelf', 'rail', 'drawer', 'tray', 'shoe', 'basket'];
const CLOSET_FRONT = .02, CLOSET_END = { east: .015, west: .025 }; // wall offsets of the walk-in closet runs (north back sits 0.02 off the wall)

export const partH = p => p.type === 'rail' ? RAIL_H : p.type === 'shelf' ? SHELF_T : p.h ?? { drawer: DRAWER_H, tray: TRAY_H, shoe: SHOE_H, basket: BASKET_H }[p.type] ?? 0;
// section i: inner span [lo, hi] along the run, between its panels (panels are BOARD thick, centred on the section borders, the end panels inside the run)
export function inner(run, i) { const x = run.sections.slice(0, i).reduce((p, s) => p + s.w, 0), n = run.sections.length, w = run.sections[i].w;
  const lo = i ? x + BOARD / 2 : BOARD, hi = i < n - 1 ? x + w - BOARD / 2 : x + w - BOARD; return [lo, hi]; }

// Closet runs from the room bbox [x1, y1, x2, y2]: north owns both corners; east and west start at its front face and end 0.015 / 0.025 short of the south edge.
function closetRuns(it, bb) {
  const sd = it.sides || {}, out = [], n = sd.north, Dn = Array.isArray(n) ? it.unitDepth ?? 0 : n?.depth ?? 0;
  const mk = (key, side, length, frame) => ({ key, depth: side.depth, height: side.height ?? DEFAULT_HEIGHT, length: length ?? side.sections.reduce((p, s) => p + s.w, 0), sections: side.sections, ...(frame ? { frame } : {}) });
  const isRun = s => s && !Array.isArray(s) && Array.isArray(s.sections);
  if (isRun(sd.north)) out.push(mk('north', sd.north, bb && bb[2] - bb[0], bb && { axis: 'x', a0: bb[0], back: bb[1] + CLOSET_FRONT, dir: 1 }));
  if (isRun(sd.east)) { const a0 = bb && bb[1] + CLOSET_FRONT + Dn; out.push(mk('east', sd.east, bb && bb[3] - CLOSET_END.east - a0, bb && { axis: 'y', a0, back: bb[2], dir: -1 })); }
  if (isRun(sd.west)) { const a0 = bb && bb[1] + CLOSET_FRONT + Dn; out.push(mk('west', sd.west, bb && bb[3] - CLOSET_END.west - a0, bb && { axis: 'y', a0, back: bb[0], dir: 1 })); }
  return out;
}

// runs of an item: [{ key, depth, height, length, sections, frame? }]; frame = args for plan/frame.js (walkInCloset with bb = room bbox)
export function runsOf(item, bb) {
  if (!item) return [];
  if (item.type === 'walkInCloset') return closetRuns(item, bb);
  if (Array.isArray(item.sections)) return [{ key: 'main', depth: item.depth - (item.type === 'wardrobe' ? DOOR_T : 0), height: item.height ?? DEFAULT_HEIGHT, length: Math.abs(item.to - item.from), sections: item.sections }];
  return [];
}

// rows { run, section, type, w, d, h, count } (w along the run, d deep, h tall); borders count as type 'divider'
export function partsList(item, bb) {
  const rows = [];
  for (const run of runsOf(item, bb)) run.sections.forEach((s, i) => { const [lo, hi] = inner(run, i), w = Math.max(0, hi - lo), add = (type, ww, d, h) => rows.push({ run: run.key, section: i, type, w: +ww.toFixed(3), d: +d.toFixed(3), h: +h.toFixed(3), count: 1 });
    add('divider', BOARD, run.depth, run.height); if (i === run.sections.length - 1) add('divider', BOARD, run.depth, run.height); add('top', w, run.depth, BOARD);
    for (const p of s.parts || []) p.type === 'rail' ? add('rail', w, 0, 0) : add(p.type, w, run.depth, partH(p)); });
  return rows;
}
// equal rows merged (run and section dropped), count summed
export function sumRows(rows) { const m = new Map(), mm = v => Math.round(v * 1000) / 1000; for (const r of rows) { const w = mm(r.w), d = mm(r.d), h = mm(r.h), k = [r.type, w, d, h].join('|'); m.has(k) ? m.get(k).count += r.count : m.set(k, { type: r.type, w, d, h, count: r.count }); } return [...m.values()]; }

const r3 = v => Math.round(v * 1000) / 1000, sumW = run => run.sections.reduce((p, s) => p + s.w, 0);
// new width of the last section so the widths add up to the run length; null when it would drop below MIN_W
export const fitLast = run => { const last = run.length - run.sections.slice(0, -1).reduce((p, s) => p + s.w, 0); return last >= MIN_W - 1e-9 ? r3(last) : null; };
// widths that add up to the run length: last section takes the difference, else all are scaled; null when a section would drop below MIN_W
export function fitWidths(run) { const n = run.sections.length; if (!n) return null; const w = run.sections.map(s => s.w), last = fitLast(run); if (last !== null) return [...w.slice(0, -1), last];
  const k = run.length / sumW(run), out = w.map(v => r3(v * k)); out[n - 1] = r3(run.length - out.slice(0, -1).reduce((p, v) => p + v, 0)); return out.every(v => v >= MIN_W - 1e-9) ? out : null; }

export function totals(item, bb) {
  const t = { hangingM: 0, shelfM: 0, drawers: 0, trays: 0, baskets: 0, shoePairs: 0 };
  for (const run of runsOf(item, bb)) run.sections.forEach((s, i) => { const [lo, hi] = inner(run, i), w = Math.max(0, hi - lo);
    for (const p of s.parts || []) { if (p.type === 'rail') t.hangingM += w; else if (p.type === 'shelf') t.shelfM += w; else if (p.type === 'drawer') t.drawers++; else if (p.type === 'tray') t.trays++; else if (p.type === 'basket') t.baskets++; else if (p.type === 'shoe') t.shoePairs += Math.floor(w / SHOE_PITCH + 1e-9); } });
  t.hangingM = +t.hangingM.toFixed(3); t.shelfM = +t.shelfM.toFixed(3); return t;
}

// [{ level: 'warn' | 'error', run, section, part?, text }]; part = index in the section's parts
export function findings(item, bb) {
  const out = [], f = (level, run, section, text, part) => out.push({ level, run: run.key, section, ...(part !== undefined ? { part } : {}), text });
  for (const run of runsOf(item, bb)) {
    const sum = run.sections.reduce((p, s) => p + s.w, 0); if (Math.abs(sum - run.length) > TOL) f('error', run, undefined, `section widths add up to ${sum.toFixed(3)}, the run is ${run.length.toFixed(3)}`);
    run.sections.forEach((s, i) => { const ps = (s.parts || []).map((p, k) => ({ ...p, k, lo: p.type === 'rail' ? p.z - RAIL_H / 2 : p.z, hi: p.type === 'rail' ? p.z + RAIL_H / 2 : p.z + partH(p) }));
      if (s.w < MIN_W - 1e-9) f('warn', run, i, `section is ${s.w.toFixed(2)} wide, narrower than ${MIN_W.toFixed(2)}`);
      if (s.w > MAX_SPAN + 1e-9 && ps.some(p => p.type === 'shelf')) f('warn', run, i, `shelf span ${s.w.toFixed(2)} is more than ${MAX_SPAN.toFixed(2)}`);
      for (const p of ps) { if (!PART_TYPES.includes(p.type)) { f('error', run, i, `unknown part type "${p.type}"`, p.k); continue; }
        if (!Number.isFinite(p.z)) { f('error', run, i, `${p.type} has no height z`, p.k); continue; }
        if (p.lo < -1e-9 || p.hi > run.height - BOARD + 1e-9) f('error', run, i, `${p.type} at ${p.z.toFixed(2)} is outside the space 0-${(run.height - BOARD).toFixed(2)} under the top board`, p.k);
        if (['drawer', 'tray', 'basket'].includes(p.type) && p.hi > MAX_TOP + 1e-9) f('warn', run, i, `${p.type} top ${p.hi.toFixed(2)} is above ${MAX_TOP.toFixed(2)}`, p.k);
        if (p.type === 'rail') { const below = Math.max(0, ...ps.filter(q => q.type !== 'rail' && q.z < p.z).map(q => q.hi)), clear = p.z - below; if (clear < MIN_HANG - 1e-9) f('warn', run, i, `hanging space under the rail is ${clear.toFixed(2)}, less than ${MIN_HANG.toFixed(2)}`, p.k); }
        for (const q of ps) if (q.k > p.k && p.lo < q.hi - 1e-9 && q.lo < p.hi - 1e-9) f('warn', run, i, `${p.type} and ${q.type} overlap in height`, p.k); } });
  }
  return out;
}
