import { msg, t } from '../i18n.js';
// Wardrobe interiors as data (pure, no three.js; builder: src/items/wardrobe.js): run { depth, height, sections: [{ id?, w, parts: [{ type, z, h? }] }] }, z = underside (rod height for a rail), m.

export const BOARD = 0.025,
  DRAWER_H = 0.2,
  TRAY_H = 0.08,
  SHOE_H = 0.12,
  BASKET_H = 0.2,
  SHELF_T = BOARD,
  RAIL_H = 0.04,
  BENCH_H = 0.1,
  HOOK_H = 0.02; // default part heights (bench = board + cushion)
export const SHOE_PITCH = 0.22,
  MAX_TOP = 1.4,
  MAX_SPAN = 1.0,
  MIN_W = 0.3,
  MIN_HANG = 0.9,
  DEFAULT_HEIGHT = 2.6,
  TOL = 0.005;
export const DOOR_T = 0.021; // door front + gap of a hinged wardrobe: its interior is that much shallower than the item
export const PART_TYPES = [
  msg('shelf'),
  msg('rail'),
  msg('drawer'),
  msg('tray'),
  msg('shoe'),
  msg('basket'),
  msg('bench'),
  msg('hooks'),
];
const CLOSET_FRONT = 0.02,
  CLOSET_END = { east: 0.015, west: 0.025 }; // wall offsets of the walk-in closet runs (north back sits 0.02 off the wall)

export const partH = (p) =>
  p.type === 'rail'
    ? RAIL_H
    : p.type === 'shelf'
      ? SHELF_T
      : (p.h ??
        {
          drawer: DRAWER_H,
          tray: TRAY_H,
          shoe: SHOE_H,
          basket: BASKET_H,
          bench: BENCH_H,
          hooks: HOOK_H,
        }[p.type] ??
        0);
// section i: inner span [lo, hi] along the run, between its panels (panels are BOARD thick, centred on the section borders, the end panels inside the run)
export function inner(run, i) {
  const x = run.sections.slice(0, i).reduce((p, s) => p + s.w, 0),
    n = run.sections.length,
    w = run.sections[i].w;
  const lo = i ? x + BOARD / 2 : BOARD,
    hi = i < n - 1 ? x + w - BOARD / 2 : x + w - BOARD;
  return [lo, hi];
}

// Closet runs from the room bbox [x1, y1, x2, y2]: north owns both corners; east and west start at its front face and end 0.015 / 0.025 short of the south edge.
function closetRuns(it, bb) {
  const sd = it.sides || {},
    out = [],
    n = sd.north,
    Dn = Array.isArray(n) ? (it.unitDepth ?? 0) : (n?.depth ?? 0);
  const mk = (key, side, length, frame) => ({
    key,
    depth: side.depth,
    height: side.height ?? DEFAULT_HEIGHT,
    length: length ?? side.sections.reduce((p, s) => p + s.w, 0),
    sections: side.sections,
    ...(frame ? { frame } : {}),
  });
  const isRun = (s) => s && !Array.isArray(s) && Array.isArray(s.sections);
  if (isRun(sd.north))
    out.push(
      mk(
        'north',
        sd.north,
        bb && bb[2] - bb[0],
        bb && { axis: 'x', a0: bb[0], back: bb[1] + CLOSET_FRONT, dir: 1 },
      ),
    );
  if (isRun(sd.east)) {
    const a0 = bb && bb[1] + CLOSET_FRONT + Dn;
    out.push(
      mk(
        'east',
        sd.east,
        bb && bb[3] - CLOSET_END.east - a0,
        bb && { axis: 'y', a0, back: bb[2], dir: -1 },
      ),
    );
  }
  if (isRun(sd.west)) {
    const a0 = bb && bb[1] + CLOSET_FRONT + Dn;
    out.push(
      mk(
        'west',
        sd.west,
        bb && bb[3] - CLOSET_END.west - a0,
        bb && { axis: 'y', a0, back: bb[0], dir: 1 },
      ),
    );
  }
  return out;
}

// runs of an item: [{ key, depth, height, length, sections, frame? }]; frame = args for plan/frame.js (walkInCloset with bb = room bbox)
export function runsOf(item, bb) {
  if (!item) return [];
  if (item.type === 'walkInCloset') return closetRuns(item, bb);
  if (Array.isArray(item.sections))
    return [
      {
        key: 'main',
        depth: item.depth - (item.type === 'wardrobe' ? DOOR_T : 0),
        height: item.height ?? DEFAULT_HEIGHT,
        length: Math.abs(item.to - item.from),
        sections: item.sections,
        ...(item.type === 'wardrobe' &&
        item.doorSplit > 0 &&
        item.doorSplit < (item.height ?? DEFAULT_HEIGHT)
          ? { split: item.doorSplit }
          : {}),
      },
    ];
  return [];
}

// rows { run, section, type, w, d, h, count } (w along the run, d deep, h tall); borders count as type 'divider'
export function partsList(item, bb) {
  const rows = [];
  for (const run of runsOf(item, bb))
    run.sections.forEach((s, i) => {
      const [lo, hi] = inner(run, i),
        w = Math.max(0, hi - lo),
        add = (type, ww, d, h) =>
          rows.push({
            run: run.key,
            section: i,
            type,
            w: +ww.toFixed(3),
            d: +d.toFixed(3),
            h: +h.toFixed(3),
            count: 1,
          });
      add('divider', BOARD, run.depth, run.height);
      if (i === run.sections.length - 1) add('divider', BOARD, run.depth, run.height);
      add('top', w, run.depth, BOARD);
      for (const p of s.parts || [])
        p.type === 'rail' || p.type === 'hooks'
          ? add(p.type, w, 0, 0)
          : add(p.type, w, run.depth, partH(p));
    });
  return rows;
}
// equal rows merged (run and section dropped), count summed
export function sumRows(rows) {
  const m = new Map(),
    mm = (v) => Math.round(v * 1000) / 1000;
  for (const r of rows) {
    const w = mm(r.w),
      d = mm(r.d),
      h = mm(r.h),
      k = [r.type, w, d, h].join('|');
    m.has(k) ? (m.get(k).count += r.count) : m.set(k, { type: r.type, w, d, h, count: r.count });
  }
  return [...m.values()];
}

const r3 = (v) => Math.round(v * 1000) / 1000,
  sumW = (run) => run.sections.reduce((p, s) => p + s.w, 0);
// new width of the last section so the widths add up to the run length; null when it would drop below MIN_W
export const fitLast = (run) => {
  const last = run.length - run.sections.slice(0, -1).reduce((p, s) => p + s.w, 0);
  return last >= MIN_W - 1e-9 ? r3(last) : null;
};
// widths that add up to the run length: last section takes the difference, else all are scaled; null when a section would drop below MIN_W
export function fitWidths(run) {
  const n = run.sections.length;
  if (!n) return null;
  const w = run.sections.map((s) => s.w),
    last = fitLast(run);
  if (last !== null) return [...w.slice(0, -1), last];
  const k = run.length / sumW(run),
    out = w.map((v) => r3(v * k));
  out[n - 1] = r3(run.length - out.slice(0, -1).reduce((p, v) => p + v, 0));
  return out.every((v) => v >= MIN_W - 1e-9) ? out : null;
}

export function totals(item, bb) {
  const t = {
    hangingM: 0,
    shelfM: 0,
    drawers: 0,
    trays: 0,
    baskets: 0,
    shoePairs: 0,
    benches: 0,
    hooks: 0,
  };
  for (const run of runsOf(item, bb))
    run.sections.forEach((s, i) => {
      const [lo, hi] = inner(run, i),
        w = Math.max(0, hi - lo);
      for (const p of s.parts || []) {
        if (p.type === 'rail') t.hangingM += w;
        else if (p.type === 'shelf') t.shelfM += w;
        else if (p.type === 'drawer') t.drawers++;
        else if (p.type === 'tray') t.trays++;
        else if (p.type === 'basket') t.baskets++;
        else if (p.type === 'bench') t.benches++;
        else if (p.type === 'hooks') t.hooks++;
        else if (p.type === 'shoe') t.shoePairs += Math.floor(w / SHOE_PITCH + 1e-9);
      }
    });
  t.hangingM = +t.hangingM.toFixed(3);
  t.shelfM = +t.shelfM.toFixed(3);
  return t;
}

// [{ level: 'warn' | 'error', run, section, part?, text }]; part = index in the section's parts
export function findings(item, bb) {
  const out = [],
    f = (level, run, section, text, part) =>
      out.push({ level, run: run.key, section, ...(part !== undefined ? { part } : {}), text });
  for (const run of runsOf(item, bb)) {
    const sum = run.sections.reduce((p, s) => p + s.w, 0);
    if (Math.abs(sum - run.length) > TOL)
      f(
        'error',
        run,
        undefined,
        t('section widths add up to {0}, the run is {1}', sum.toFixed(3), run.length.toFixed(3)),
      );
    run.sections.forEach((s, i) => {
      const ps = (s.parts || []).map((p, k) => ({
        ...p,
        k,
        lo: p.type === 'rail' ? p.z - RAIL_H / 2 : p.z,
        hi: p.type === 'rail' ? p.z + RAIL_H / 2 : p.z + partH(p) + (p.type === 'bench' ? 0.46 : 0),
      }));
      if (s.w < MIN_W - 1e-9)
        f(
          'warn',
          run,
          i,
          t('section is {0} wide, narrower than {1}', s.w.toFixed(2), MIN_W.toFixed(2)),
        );
      if (s.w > MAX_SPAN + 1e-9 && ps.some((p) => p.type === 'shelf'))
        f(
          'warn',
          run,
          i,
          t('shelf span {0} is more than {1}', s.w.toFixed(2), MAX_SPAN.toFixed(2)),
        );
      for (const p of ps) {
        if (!PART_TYPES.includes(p.type)) {
          f('error', run, i, t('unknown part type "{0}"', p.type), p.k);
          continue;
        }
        if (!Number.isFinite(p.z)) {
          f('error', run, i, t('{0} has no height z', t(p.type)), p.k);
          continue;
        }
        if (p.lo < -1e-9 || p.hi > run.height - BOARD + 1e-9)
          f(
            'error',
            run,
            i,
            t(
              '{0} at {1} is outside the space 0-{2} under the top board',
              t(p.type),
              p.z.toFixed(2),
              (run.height - BOARD).toFixed(2),
            ),
            p.k,
          );
        if (['drawer', 'tray', 'basket'].includes(p.type) && p.hi > MAX_TOP + 1e-9)
          f(
            'warn',
            run,
            i,
            t('{0} top {1} is above {2}', t(p.type), p.hi.toFixed(2), MAX_TOP.toFixed(2)),
            p.k,
          );
        if (p.type === 'rail') {
          const below = Math.max(
              0,
              ...ps.filter((q) => q.type !== 'rail' && q.z < p.z).map((q) => q.hi),
            ),
            clear = p.z - below;
          if (clear < MIN_HANG - 1e-9)
            f(
              'warn',
              run,
              i,
              t(
                'hanging space under the rail is {0}, less than {1}',
                clear.toFixed(2),
                MIN_HANG.toFixed(2),
              ),
              p.k,
            );
        }
        for (const q of ps)
          if (q.k > p.k && p.lo < q.hi - 1e-9 && q.lo < p.hi - 1e-9)
            f('warn', run, i, t('{0} and {1} overlap in height', t(p.type), t(q.type)), p.k);
      }
    });
  }
  return out;
}

// run-like stand-in for an item without sections yet (aim the camera, start an interior): { key, depth, height, length, sections: [], frame? }
export function stubRun(item, bb) {
  if (item.type === 'walkInCloset')
    return bb
      ? {
          key: 'north',
          depth: 0.3,
          height: DEFAULT_HEIGHT,
          length: bb[2] - bb[0],
          sections: [],
          frame: { axis: 'x', a0: bb[0], back: bb[1] + CLOSET_FRONT, dir: 1 },
        }
      : null;
  return {
    key: 'main',
    depth: item.depth - DOOR_T,
    height: item.height ?? DEFAULT_HEIGHT,
    length: Math.abs(item.to - item.from),
    sections: [],
  };
}
// default interior: one section per door (else per ~0.50 m), a rail under a shelf; widths end exactly on the run length
function starterSections(length, height, n, prefix = 'k') {
  n = Math.max(1, Math.min(n || Math.round(length / 0.5), Math.floor(length / MIN_W + 1e-9)));
  const w = r3(length / n),
    z = r3(Math.min(2.0, height - 0.5));
  return Array.from({ length: n }, (_, i) => ({
    id: prefix + (i + 1),
    w: i < n - 1 ? w : r3(length - w * (n - 1)),
    parts: [
      { type: 'rail', z: r3(z - 0.1) },
      { type: 'shelf', z },
    ],
  }));
}
// fields to set on an item that has no sections: { sections } (hinged wardrobe) or { sides } (walk-in closet: every side that is not a run yet becomes one, bays kept), null when nothing to start
export function starter(item, bb) {
  if (
    !item ||
    (runsOf(item, bb).length &&
      !(
        item.type === 'walkInCloset' &&
        Object.values(item.sides || {}).some((s) => s && !isRunSide(s))
      ))
  )
    return null;
  if (item.type === 'wardrobe')
    return Array.isArray(item.sections)
      ? null
      : {
          sections: starterSections(
            Math.abs(item.to - item.from),
            item.height ?? DEFAULT_HEIGHT,
            item.doors,
          ),
        };
  if (item.type !== 'walkInCloset' || !bb) return null;
  const sd = item.sides || {},
    out = {},
    D = Math.min(item.unitDepth ?? 0.5, 0.5);
  for (const k of ['east', 'north', 'west']) {
    const v = sd[k];
    if (isRunSide(v)) out[k] = v;
    else if (k === 'east' && Array.isArray(v)) {
      out.east = {
        depth: D,
        height: DEFAULT_HEIGHT,
        sections: v.map((b, i) => ({
          id: 'e' + (i + 1),
          w: 1,
          to: b.to,
          parts: [
            { type: 'rail', z: 2.15 },
            ...(b.type === 'double' ? [{ type: 'rail', z: 1.12 }] : []),
            { type: 'shelf', z: 2.25 },
          ],
        })),
      };
    } else if (k === 'west' && Array.isArray(v) && v[0])
      out.west = {
        depth: v[0].depth,
        height: DEFAULT_HEIGHT,
        sections: ['w1', 'w2'].map((id) => ({
          id,
          w: 1,
          parts: Array.from({ length: 7 }, (_, i) => ({ type: 'shelf', z: r3(0.08 + i * 0.36) })),
        })),
      };
    else if (k === 'north' && v)
      out.north = {
        depth: D,
        height: DEFAULT_HEIGHT,
        sections: starterSections(bb[2] - bb[0], DEFAULT_HEIGHT, 0, 'n').map((s) => ({
          ...s,
          parts: [
            { type: 'shelf', z: 0.08 },
            { type: 'shelf', z: 0.32 },
            { type: 'rail', z: 2.15 },
            { type: 'shelf', z: 2.25 },
          ],
        })),
      };
  }
  if (!Object.keys(out).length)
    out.north = {
      depth: 0.3,
      height: DEFAULT_HEIGHT,
      sections: starterSections(bb[2] - bb[0], DEFAULT_HEIGHT, 0, 'n'),
    };
  for (const r of runsOf({ ...item, sides: out }, bb)) {
    if (sd[r.key] && isRunSide(sd[r.key])) continue;
    const secs = out[r.key].sections,
      n = secs.length,
      a0 = r.frame.a0;
    let ws = secs.every((s) => s.to !== undefined)
      ? secs.map((s, i) => s.to - (i ? secs[i - 1].to : a0))
      : null;
    if (ws) ws[n - 1] = r.length - (secs[n - 2] ? secs[n - 2].to - a0 : 0);
    if (!ws || ws.some((w) => w < MIN_W)) ws = secs.map(() => r.length / n);
    secs.forEach((s, i) => {
      s.w = i < n - 1 ? r3(ws[i]) : r3(r.length - secs.slice(0, -1).reduce((p, q) => p + q.w, 0));
      delete s.to;
    });
  }
  return { sides: out };
}
const isRunSide = (s) => s && !Array.isArray(s) && Array.isArray(s.sections);
