// Dimensioned 2D floor plan as plain geometry (plan metres, no DOM): renders to SVG (ui/plan2d.js) and later to DXF.
import { area, bbox, openingsOf, planGeom, pointInPoly, wallAxis, wallRect } from './geom.js';
import { footprints } from './footprints.js';
import { wallEdges } from './surfaces.js';
import { pinNumber, pins } from './notes.js';

export const LAYERS = ['WALLS', 'OPENINGS', 'DOORS', 'FURNITURE', 'DIMS', 'TEXT', 'BALCONY'];
export const NORMAL = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
// text heights in plan metres: 2.5 mm and 3.5 mm at 1:50
export const DIM_H = 0.125,
  NAME_H = 0.175,
  NOTE_R = 0.2; // note circle radius, m
const f = (v) => +v.toFixed(3),
  EPS = 1e-6;

// pieces of a wall left after its openings, and what each opening draws: { ax, pieces:[rect], marks:[...] } (shared with the Electrical plan)
export function wallGeom(w) {
  const [x1, y1, x2, y2] = wallRect(w),
    ax = wallAxis(w),
    s = ax === 'x' ? x1 : y1,
    e = ax === 'x' ? x2 : y2,
    ops = openingsOf(w).sort((p, q) => p.a - q.a),
    pieces = [],
    marks = [];
  let c = s;
  const piece = (a, b) => {
    if (b - a > 1e-6) pieces.push(ax === 'x' ? [a, y1, b, y2] : [x1, a, x2, b]);
  };
  for (const o of ops) {
    piece(c, o.a);
    c = Math.max(c, o.b);
  }
  piece(c, e);
  const th = ax === 'x' ? y2 - y1 : x2 - x1,
    k0 = ax === 'x' ? y1 : x1,
    ks = (qs) => qs.map((q) => f(k0 + th * q));
  for (const o of ops) {
    if (o.type === 'window') marks.push({ o, ax, ks: ks([1 / 3, 2 / 3]) });
    else if (o.type === 'balconyDoor') marks.push({ o, ax, ks: ks([0.25, 0.5, 0.75]) });
    else if (o.type === 'arch') marks.push({ o, ax, ks: ks([0, 1]), dash: true });
    else if (o.leaf) {
      const lf = o.leaf,
        n = NORMAL[lf.swing],
        hv = lf.hinge === 'start' ? o.a : o.b,
        dir = lf.hinge === 'start' ? 1 : -1,
        face = lf.swing === 'N' ? y1 : lf.swing === 'S' ? y2 : lf.swing === 'W' ? x1 : x2,
        H = ax === 'x' ? [hv, face] : [face, hv],
        tv = ax === 'x' ? [dir, 0] : [0, dir];
      marks.push({
        o,
        ax,
        leaf: {
          H,
          n,
          tv,
          tip: [H[0] + n[0] * o.w, H[1] + n[1] * o.w],
          cl: ax === 'x' ? [hv + dir * o.w, face] : [face, hv + dir * o.w],
          sw: n[0] * tv[1] - n[1] * tv[0] > 0 ? 1 : 0,
        },
      });
    }
  }
  return { ax, pieces, marks };
}

// drawing extent [x0, y0, x1, y1]: all rooms, walls and balconies plus 0.3 m (what the Electrical plan uses)
export function coreExtent(plan) {
  const b = [1e9, 1e9, -1e9, -1e9],
    add = (x1, y1, x2, y2) => {
      b[0] = Math.min(b[0], x1);
      b[1] = Math.min(b[1], y1);
      b[2] = Math.max(b[2], x2);
      b[3] = Math.max(b[3], y2);
    };
  plan.rooms.forEach((r) => add(...bbox(r.poly)));
  plan.walls.forEach((w) => add(...wallRect(w)));
  plan.balconies.forEach((q) =>
    add(Math.min(q.inner, q.outer), q.from, Math.max(q.inner, q.outer), q.to),
  );
  return [f(b[0] - 0.3), f(b[1] - 0.3), f(b[2] + 0.3), f(b[3] + 0.3)];
}

const rectPoly = ([a, b, c, d]) => [
  [a, b],
  [c, b],
  [c, d],
  [a, d],
];
const ovl = (p, q) =>
  Math.max(0, Math.min(p[2], q[2]) - Math.max(p[0], q[0])) *
  Math.max(0, Math.min(p[3], q[3]) - Math.max(p[1], q[1]));
// text width estimate: 0.65 x height per character (a little over the 0.6 average, so boxes stay clear of the real glyphs)
const TW = 0.65;
export const textW = (s, h) => s.length * h * TW;
// box of a text primitive { at (baseline point), s, h, rot }
export function textBox(p) {
  const w = textW(p.s, p.h);
  return p.rot
    ? [p.at[0] - p.h, p.at[1] - w / 2, p.at[0], p.at[1] + w / 2]
    : [p.at[0] - w / 2, p.at[1] - p.h, p.at[0] + w / 2, p.at[1]];
}
// segments of a dimension: line, two extension lines (0.05 off the point, 0.05 past the line), two ticks
export function dimSegments(d) {
  const horiz = Math.abs(d.a[1] - d.b[1]) < EPS,
    sgn = d.off < 0 ? -1 : 1,
    pa = horiz ? [d.a[0], d.a[1] + d.off] : [d.a[0] + d.off, d.a[1]],
    pb = horiz ? [d.b[0], d.b[1] + d.off] : [d.b[0] + d.off, d.b[1]],
    ext = (p, q) =>
      horiz
        ? [
            [p[0], f(p[1] + sgn * 0.05)],
            [q[0], f(q[1] + sgn * 0.05)],
          ]
        : [
            [f(p[0] + sgn * 0.05), p[1]],
            [f(q[0] + sgn * 0.05), q[1]],
          ],
    tick = (q) => [
      [f(q[0] - 0.06), f(q[1] + 0.06)],
      [f(q[0] + 0.06), f(q[1] - 0.06)],
    ];
  return [[pa, pb], ext(d.a, pa), ext(d.b, pb), tick(pa), tick(pb)];
}

// every text box of a drawing: room names and dimension texts
export const textBoxes = (dr) => [
  ...dr.layers.TEXT.map(textBox),
  ...dr.layers.DIMS.filter((d) => d.t === 'dim').map((d) =>
    textBox({ at: d.text.at, s: d.label, h: DIM_H, rot: d.text.rot }),
  ),
];
const textPrim = (s, h, cx, cy, rot) => ({
  at: [f(rot ? cx + h / 2 : cx), f(rot ? cy : cy + h / 2)],
  rot,
  anchor: 'middle',
});

// a dimension between two points on one axis (text is placed later)
const mkDim = (a, b, off) => ({
  t: 'dim',
  a: a.map(f),
  b: b.map(f),
  off: f(off),
  label: (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])).toFixed(2),
});
// box of the line and extension lines of a dimension
const lineBox = (d) => {
  const horiz = Math.abs(d.a[1] - d.b[1]) < EPS,
    p = horiz
      ? [Math.min(d.a[0], d.b[0]), d.a[1] + d.off, Math.max(d.a[0], d.b[0]), d.a[1] + d.off]
      : [d.a[0] + d.off, Math.min(d.a[1], d.b[1]), d.a[0] + d.off, Math.max(d.a[1], d.b[1])];
  return [p[0] - 0.03, p[1] - 0.03, p[2] + 0.03, p[3] + 0.03];
};

// candidate text spots of a dimension, best first: { box, text:{at,rot,anchor}, leader? }
function dimCands(d) {
  const horiz = Math.abs(d.a[1] - d.b[1]) < EPS,
    h = DIM_H,
    w = textW(d.label, h),
    u0 = horiz ? Math.min(d.a[0], d.b[0]) : Math.min(d.a[1], d.b[1]),
    u1 = horiz ? Math.max(d.a[0], d.b[0]) : Math.max(d.a[1], d.b[1]),
    L = u1 - u0,
    mid = (u0 + u1) / 2,
    line = (horiz ? d.a[1] : d.a[0]) + d.off,
    away = d.off < 0 ? -1 : 1,
    gap = 0.04,
    out = [];
  const make = (cu, cv, du, dv, across, leader) => {
    const wv = line + away * cv,
      cx = horiz ? cu : wv,
      cy = horiz ? wv : cu,
      bw = horiz ? du : dv,
      bh = horiz ? dv : du,
      rot = horiz === across ? -90 : 0;
    const c = {
      box: [cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2],
      text: textPrim(d.label, h, cx, cy, rot),
    };
    if (leader) {
      // from the segment middle on the line to the edge of the text box that faces the line
      const q0 = horiz ? [mid, line] : [line, mid],
        edge = horiz
          ? cy > line
            ? cy - bh / 2
            : cy + bh / 2
          : cx > line
            ? cx - bw / 2
            : cx + bw / 2,
        q1 = horiz
          ? [Math.min(Math.max(mid, cx - bw / 2), cx + bw / 2), edge]
          : [edge, Math.min(Math.max(mid, cy - bh / 2), cy + bh / 2)];
      c.leader = { t: 'line', a: q0.map(f), b: q1.map(f) };
    }
    out.push(c);
  };
  const sides = [-1, 1]; // toward the measured points, away from them
  if (w + 0.04 <= L) for (const s of sides) make(mid, s * (gap + h / 2), w, h, false);
  if (h + 0.02 <= L) for (const s of sides) make(mid, s * (gap + w / 2), h, w, true);
  for (const s of sides)
    for (const sh of [1, -1])
      make(mid + sh * (L / 2 + w / 2 + 0.04), s * (gap + h / 2), w, h, false);
  for (const dist of [0.3, 0.5, 0.75])
    for (const s of sides)
      for (const sh of [0, 0.3, -0.3, 0.6, -0.6])
        make(mid + sh, s * (dist + h / 2), w, h, false, true);
  return out;
}

const inflate = (b, e) => [b[0] - e, b[1] - e, b[2] + e, b[3] + e];

// the outer face coordinate of the wall or block carrying a run's face
function outerFace(plan, run) {
  const horiz = run.axis === 'x';
  let best = run.at - run.inSign * 0.1;
  const rects = [...plan.walls.map(wallRect), ...plan.blocks.map((b) => b.rect)];
  for (const r of rects) {
    const [x1, y1, x2, y2] = r,
      face = horiz ? (run.inSign > 0 ? y2 : y1) : run.inSign > 0 ? x2 : x1,
      lo = horiz ? x1 : y1,
      hi = horiz ? x2 : y2;
    if (Math.abs(face - run.at) > EPS || Math.min(hi, run.b) - Math.max(lo, run.a) < EPS) continue;
    best = horiz ? (run.inSign > 0 ? y1 : y2) : run.inSign > 0 ? x1 : x2;
  }
  return best;
}

// chains of openings: { dims, outer } per wall face; outer-wall openings go in one chain per facade outside the building
function chains(plan, solids) {
  const indoor = plan.rooms.filter((r) => !r.outdoor);
  const swingsIn = (run, o) => {
    const n = o.leaf ? NORMAL[o.leaf.swing] : null;
    if (!n) return false;
    const rn = run.axis === 'x' ? [0, run.inSign] : [run.inSign, 0];
    return n[0] * rn[0] + n[1] * rn[1] > 0;
  };
  const probe = (run, p) => {
    const q = run.axis === 'x' ? [p, run.at - run.inSign * 0.45] : [run.at - run.inSign * 0.45, p];
    return !indoor.some((r) => pointInPoly(r.poly, q[0], q[1]));
  };
  const sideOf = (run) =>
    run.axis === 'x' ? (run.inSign > 0 ? 'N' : 'S') : run.inSign > 0 ? 'W' : 'E';
  const chosen = [],
    outRuns = [],
    facade = new Map(); // side|at -> { runs, ops }
  for (const room of indoor)
    for (const run of wallEdges(plan, room)) {
      const outsideRun = probe(run, (run.a + run.b) / 2);
      for (const o of run.openings) {
        if (o.a < run.a - EPS || o.b > run.b + EPS) continue;
        if (probe(run, (o.a + o.b) / 2)) {
          const k = `${sideOf(run)}|${run.at.toFixed(2)}`;
          if (!facade.has(k)) facade.set(k, { side: sideOf(run), runs: [], ops: [] });
          const g = facade.get(k);
          if (!g.runs.includes(run)) g.runs.push(run);
          if (!g.ops.some((q) => q.a === o.a && q.b === o.b)) g.ops.push(o);
          continue;
        }
        const c = { run, o, room, bad: swingsIn(run, o) },
          twin = chosen.findIndex(
            (q) =>
              q.run.axis === run.axis &&
              q.o.type === o.type &&
              Math.abs(q.o.a - o.a) < EPS &&
              Math.abs(q.o.b - o.b) < EPS &&
              q.run.inSign !== run.inSign &&
              Math.abs(q.run.at - run.at) < 0.6,
          );
        if (twin < 0) chosen.push(c);
        else if (chosen[twin].bad && !c.bad) chosen[twin] = c;
      }
      if (outsideRun) outRuns.push(run);
    }
  for (const run of outRuns) {
    const g = facade.get(`${sideOf(run)}|${run.at.toFixed(2)}`);
    if (g && !g.runs.includes(run)) g.runs.push(run);
  }
  // segments of one chain: corner, openings, corner; wall slivers under 0.10 m are left out
  const segs = (a, b, ops) => {
    const pts = [a];
    for (const o of ops.sort((p, q) => p.a - q.a)) pts.push(o.a, o.b);
    pts.push(b);
    const out = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const len = pts[i + 1] - pts[i];
      if (len >= 0.1 || (i % 2 === 1 && len > 0.005)) out.push([pts[i], pts[i + 1]]);
    }
    return out;
  };
  const inner = [],
    groups = new Map();
  for (const c of chosen) {
    const gk = `${c.room.id}|${c.run.axis}|${c.run.at}|${c.run.inSign}`;
    if (!groups.has(gk)) groups.set(gk, { run: c.run, ops: [] });
    groups.get(gk).ops.push(c.o);
  }
  for (const { run, ops } of groups.values()) {
    const horiz = run.axis === 'x';
    inner.push({
      dims: segs(run.a, run.b, ops).map(([p, q]) =>
        mkDim(
          horiz ? [p, run.at] : [run.at, p],
          horiz ? [q, run.at] : [run.at, q],
          run.inSign * 0.3,
        ),
      ),
      from: run.a,
      to: run.b,
    });
  }
  const outer = [];
  for (const g of facade.values()) {
    if (!g.ops.length) continue;
    const run0 = g.runs[0],
      horiz = run0.axis === 'x',
      a = Math.min(...g.runs.map((r) => r.a)),
      b = Math.max(...g.runs.map((r) => r.b)),
      out = -run0.inSign, // outward direction along the perpendicular axis
      face = outerFace(plan, run0);
    // beyond the face: how far any wall or block within the span reaches outward
    let reach = face;
    for (const r of solids) {
      const lo = horiz ? r[0] : r[1],
        hi = horiz ? r[2] : r[3];
      if (Math.min(hi, b) - Math.max(lo, a) < EPS) continue;
      const far = horiz ? (out > 0 ? r[3] : r[1]) : out > 0 ? r[2] : r[0];
      if ((far - face) * out > (reach - face) * out) reach = far;
    }
    const off = reach - face + out * 0.3;
    outer.push({
      dims: segs(a, b, g.ops).map(([p, q]) =>
        mkDim(horiz ? [p, face] : [face, p], horiz ? [q, face] : [face, q], off),
      ),
      from: a,
      to: b,
      side: g.side,
    });
  }
  return [...inner, ...outer];
}

// the spot for a box w x h inside `poly` with the least overlap with `avoid` [[box, weight]], nearest the middle on a tie
function spot(poly, w, h, avoid, step = 0.1) {
  const [x1, y1, x2, y2] = bbox(poly),
    cx = (x1 + x2) / 2,
    cy = (y1 + y2) / 2;
  let best = [cx, cy],
    bs = -1e9;
  for (let x = x1; x <= x2; x += step)
    for (let y = y1; y <= y2; y += step) {
      const b = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      const inside = [
        [b[0], b[1]],
        [b[2], b[1]],
        [b[0], b[3]],
        [b[2], b[3]],
        [x, y],
      ].every((q) => pointInPoly(poly, q[0], q[1]));
      if (!inside) continue;
      const sc =
        -avoid.reduce((t, [q, k]) => t + ovl(q, b) * k, 0) * 1000 - Math.hypot(x - cx, y - cy);
      if (sc > bs) {
        bs = sc;
        best = [x, y];
      }
    }
  return best;
}

export function drawing(plan, opts = {}) {
  const { furniture = true, dims = true, notes = false } = opts,
    L = Object.fromEntries(LAYERS.map((k) => [k, []])),
    G = planGeom(plan),
    solids = [...plan.walls.map(wallRect), ...plan.blocks.map((b) => b.rect)],
    walls = [], // drawn wall pieces and blocks: text keeps off them
    swings = []; // boxes of the door swings: room names keep off them

  for (const w of plan.walls) {
    const g = wallGeom(w);
    for (const r of g.pieces) {
      walls.push(r);
      L.WALLS.push({ t: 'poly', pts: rectPoly(r).map((p) => p.map(f)), closed: true });
    }
    for (const m of g.marks) {
      const o = m.o;
      if (m.leaf) {
        const { H, n, tv } = m.leaf,
          cross = tv[0] * n[1] - tv[1] * n[0],
          th = ((o.leaf.open ?? 90) * Math.PI) / 180,
          tip = [
            H[0] + o.w * (Math.cos(th) * tv[0] + Math.sin(th) * n[0]),
            H[1] + o.w * (Math.cos(th) * tv[1] + Math.sin(th) * n[1]),
          ],
          a0 = (Math.atan2(tv[1], tv[0]) * 180) / Math.PI;
        swings.push([
          Math.min(H[0], tip[0], H[0] + o.w * tv[0]),
          Math.min(H[1], tip[1], H[1] + o.w * tv[1]),
          Math.max(H[0], tip[0], H[0] + o.w * tv[0]),
          Math.max(H[1], tip[1], H[1] + o.w * tv[1]),
        ]);
        L.DOORS.push({ t: 'line', a: H.map(f), b: tip.map(f) });
        L.DOORS.push({
          t: 'arc',
          c: H.map(f),
          r: f(o.w),
          a0: f(a0),
          a1: f(a0 + (cross > 0 ? 1 : -1) * (o.leaf.open ?? 90)),
        });
      } else
        for (const k of m.ks) {
          const a = m.ax === 'x' ? [o.a, k] : [k, o.a],
            b = m.ax === 'x' ? [o.b, k] : [k, o.b];
          L.OPENINGS.push({ t: 'line', a, b, ...(m.dash ? { dash: true } : {}) });
        }
    }
  }
  for (const b of plan.blocks) {
    walls.push(b.rect);
    L.WALLS.push({ t: 'poly', pts: rectPoly(b.rect), closed: true });
  }
  for (const q of plan.balconies)
    L.BALCONY.push({
      t: 'poly',
      pts: rectPoly([Math.min(q.inner, q.outer), q.from, Math.max(q.inner, q.outer), q.to]),
      closed: true,
    });
  const fur = [];
  if (furniture) {
    try {
      for (const fp of footprints(plan, G))
        for (const r of fp.rects) {
          fur.push(r);
          L.FURNITURE.push({ t: 'poly', pts: rectPoly(r).map((p) => p.map(f)), closed: true });
        }
    } catch (e) {
      console.warn('plan2d: footprints', e);
    }
  }

  // placed text boxes and dimension lines
  const texts = [],
    lines = [],
    hit = (b, pad = 0) => {
      const q = inflate(b, pad);
      return (
        texts.reduce((t, x) => t + ovl(x, q), 0) * 1000 +
        walls.reduce((t, x) => t + ovl(x, q), 0) * 1000
      );
    };
  const chainList = dims ? chains(plan, solids) : [];
  for (const c of chainList) for (const d of c.dims) lines.push(lineBox(d));
  // put a dimension's text at the first candidate that touches no text box and no wall
  const putText = (d) => {
    const cands = dimCands(d);
    let best = cands[0],
      bs = Infinity;
    for (const c of cands) {
      const s = hit(c.box, 0.01) + (c.leader ? 0.0001 : 0);
      if (s < bs) {
        bs = s;
        best = c;
      }
      if (s === 0 || s < 1e-9) break;
    }
    d.text = best.text;
    texts.push(best.box);
    L.DIMS.push(d);
    if (best.leader) L.DIMS.push(best.leader);
  };

  // room names with areas: the room centre first, then the free spot nearest to it
  const avoidAll = (extra = []) => [
    ...walls.map((b) => [b, 60]),
    ...texts.map((b) => [b, 60]),
    ...lines.map((b) => [b, 20]),
    ...swings.map((b) => [b, 20]),
    ...extra,
    ...fur.map((b) => [b, 1]),
  ];
  for (const r of plan.rooms) {
    const nm = r.name || r.id,
      a = (r.area ?? area(r.poly)).toFixed(2) + ' m²',
      sp = nm.lastIndexOf(' ', nm.length / 2 + 3),
      two = sp > 0 ? [nm.slice(0, sp), nm.slice(sp + 1)] : [nm],
      [bx1, , bx2] = bbox(r.poly);
    let ls = [nm, a];
    let w = Math.max(textW(nm, NAME_H), textW(a, DIM_H)),
      [x, y] = spot(r.poly, w, NAME_H + DIM_H + 0.08, avoidAll());
    if (w > bx2 - bx1 - 0.6 && two.length > 1) {
      ls = [...two, a];
      w = Math.max(...ls.map((s, i) => textW(s, i === ls.length - 1 ? DIM_H : NAME_H)));
      [x, y] = spot(r.poly, w, NAME_H * 2 + DIM_H + 0.12, avoidAll());
    }
    const hs = ls.map((_, i) => (i === ls.length - 1 ? DIM_H : NAME_H)),
      tot = hs.reduce((s, v) => s + v + 0.04, -0.04);
    let yy = y - tot / 2;
    ls.forEach((s, i) => {
      yy += hs[i];
      const p = { t: 'text', at: [f(x), f(yy)], s, h: hs[i], rot: 0, anchor: 'middle', room: r.id };
      L.TEXT.push(p);
      texts.push(textBox(p));
      yy += 0.04;
    });
  }

  if (dims) {
    // one horizontal and one vertical clear dimension per room: the line that crosses the least furniture
    for (const r of plan.rooms) {
      if (r.outdoor) continue;
      const [x1, y1, x2, y2] = bbox(r.poly);
      for (const horiz of [true, false]) {
        const lo = horiz ? y1 : x1,
          hi = horiz ? y2 : x2,
          opts2 = [];
        for (let c = lo + 0.3; c <= hi - 0.3 + EPS; c += 0.1) {
          const a = horiz ? [x1, c] : [c, y1],
            b = horiz ? [x2, c] : [c, y2],
            d = mkDim(a, b, 0),
            box = lineBox(d),
            ok = [a, b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]].every((q) =>
              pointInPoly(r.poly, q[0], q[1]),
            );
          let cross = 0;
          for (const q of fur) {
            const s = horiz
              ? c > q[1] && c < q[3]
                ? Math.min(x2, q[2]) - Math.max(x1, q[0])
                : 0
              : c > q[0] && c < q[2]
                ? Math.min(y2, q[3]) - Math.max(y1, q[1])
                : 0;
            if (s > 0) cross += s;
          }
          const sc =
            cross +
            (ok ? 0 : 50) +
            texts.reduce((t, x) => t + (ovl(x, inflate(box, 0.05)) > 0 ? 20 : 0), 0) +
            lines.reduce((t, x) => t + (ovl(x, inflate(box, 0.1)) > 0 ? 15 : 0), 0);
          opts2.push({ d, sc });
        }
        opts2.sort((p, q) => p.sc - q.sc);
        if (opts2[0]) {
          const d = opts2[0].d;
          lines.push(lineBox(d));
          putText(d);
        }
      }
    }
    for (const c of chainList) for (const d of c.dims) putText(d);

    // overall dimensions: the building walls on the north and west, then with the balconies on the north
    const B = solids.reduce(
        (m, r) => [
          Math.min(m[0], r[0]),
          Math.min(m[1], r[1]),
          Math.max(m[2], r[2]),
          Math.max(m[3], r[3]),
        ],
        [1e9, 1e9, -1e9, -1e9],
      ),
      A = plan.balconies.reduce(
        (m, q) => [Math.min(m[0], q.inner, q.outer), m[1], Math.max(m[2], q.inner, q.outer), m[3]],
        [...B],
      ),
      front = Math.min(B[1], ...lines.map((b) => b[1])) - 0.6;
    putText(mkDim([B[0], B[1]], [B[2], B[1]], front - B[1]));
    if (A[2] - A[0] > B[2] - B[0] + 0.005)
      putText(mkDim([A[0], B[1]], [A[2], B[1]], front - 0.6 - B[1]));
    putText(mkDim([B[0], B[1]], [B[0], B[3]], Math.min(A[0], B[0]) - 0.6 - B[0]));
  }

  if (notes) {
    L.NOTES = [];
    for (const p of pins(plan))
      if (!p.done && Array.isArray(p.pos)) {
        const [x, y] = p.pos.map(f);
        L.NOTES.push({ t: 'circle', c: [x, y], r: NOTE_R });
        L.NOTES.push({
          t: 'text',
          at: [x, f(y + NAME_H * 0.36)],
          s: String(pinNumber(p.id) ?? '?'),
          h: NAME_H * 0.8,
          rot: 0,
          anchor: 'middle',
        });
      }
  }

  // extent: the plan with the margin of the Electrical plan, grown to hold every dimension and its text
  const [x0, y0, x1, y1] = coreExtent(plan),
    e = [x0, y0, x1, y1];
  for (const d of L.DIMS) {
    if (d.t !== 'dim') continue;
    const tb = textBox({ at: d.text.at, s: d.label, h: DIM_H, rot: d.text.rot });
    for (const [px, py] of [
      d.a,
      d.b,
      [tb[0], tb[1]],
      [tb[2], tb[3]],
      [lineBox(d)[0], lineBox(d)[1]],
      [lineBox(d)[2], lineBox(d)[3]],
    ]) {
      e[0] = Math.min(e[0], px - 0.1);
      e[1] = Math.min(e[1], py - 0.1);
      e[2] = Math.max(e[2], px + 0.1);
      e[3] = Math.max(e[3], py + 0.1);
    }
  }
  return { extent: dims ? e.map(f) : [x0, y0, x1, y1], layers: L };
}
