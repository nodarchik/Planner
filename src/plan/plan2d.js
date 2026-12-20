// Dimensioned 2D floor plan as plain geometry (plan metres, no DOM): renders to SVG (ui/plan2d.js) and later to DXF.
import { area, bbox, openingsOf, planGeom, pointInPoly, wallAxis, wallRect } from './geom.js';
import { footprints } from './footprints.js';
import { wallEdges } from './surfaces.js';

export const LAYERS = ['WALLS', 'OPENINGS', 'DOORS', 'FURNITURE', 'DIMS', 'TEXT', 'BALCONY'];
export const NORMAL = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
// text heights in plan metres: 2.5 mm and 3.5 mm at 1:50
export const DIM_H = 0.125,
  NAME_H = 0.175;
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
const textW = (s, h) => s.length * h * 0.62;

// where a dimension's text goes: { at, rot, anchor, box }
export function dimText(d) {
  const h = DIM_H,
    [ax, ay] = d.a,
    [bx, by] = d.b,
    horiz = Math.abs(ay - by) < EPS,
    sgn = d.off < 0 ? -1 : 1,
    w = textW(d.label, h),
    gap = 0.04;
  if (horiz) {
    const ly = ay + d.off,
      mid = (ax + bx) / 2,
      cx = d.out ? Math.max(ax, bx) + 0.08 + w / 2 : mid,
      cy = ly - sgn * (gap + h / 2);
    return {
      at: [f(cx), f(cy + h / 2)],
      rot: 0,
      anchor: 'middle',
      box: [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2],
    };
  }
  const lx = ax + d.off,
    mid = (ay + by) / 2,
    cy = d.out ? Math.max(ay, by) + 0.08 + w / 2 : mid,
    cx = lx - sgn * (gap + h / 2);
  return {
    at: [f(cx + h / 2), f(cy)],
    rot: -90,
    anchor: 'middle',
    box: [cx - h / 2, cy - w / 2, cx + h / 2, cy + w / 2],
  };
}
// box of the whole dimension (line and text), for overlap tests
const dimBox = (d) => {
  const horiz = Math.abs(d.a[1] - d.b[1]) < EPS,
    t = dimText(d).box,
    p = horiz
      ? [
          Math.min(d.a[0], d.b[0]),
          d.a[1] + d.off - 0.03,
          Math.max(d.a[0], d.b[0]),
          d.a[1] + d.off + 0.03,
        ]
      : [
          d.a[0] + d.off - 0.03,
          Math.min(d.a[1], d.b[1]),
          d.a[0] + d.off + 0.03,
          Math.max(d.a[1], d.b[1]),
        ];
  return [Math.min(p[0], t[0]), Math.min(p[1], t[1]), Math.max(p[2], t[2]), Math.max(p[3], t[3])];
};
// a dimension between two points on one axis; text goes outside the extension lines when the span is under 0.25 m
const mkDim = (a, b, off) => {
  const len = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  const d = { t: 'dim', a: a.map(f), b: b.map(f), off: f(off), label: len.toFixed(2) };
  if (len < 0.25) d.out = true;
  return d;
};
// make a and b run in increasing order so `out` text lands past the far end
const ordered = (a, b) => (a[0] + a[1] <= b[0] + b[1] ? [a, b] : [b, a]);

// opening chains: one dimension run per wall face of a room, openings counted once; [{ dims, boxes }]
function chains(plan) {
  const swingsIn = (run, o) => {
    const n = o.leaf ? NORMAL[o.leaf.swing] : null;
    if (!n) return false;
    const rn = run.axis === 'x' ? [0, run.inSign] : [run.inSign, 0];
    return n[0] * rn[0] + n[1] * rn[1] > 0;
  };
  // an opening belongs to one room: the one it does not swing into, else the first
  const chosen = [];
  for (const room of plan.rooms) {
    if (room.outdoor) continue;
    for (const run of wallEdges(plan, room))
      for (const o of run.openings) {
        if (o.a < run.a - EPS || o.b > run.b + EPS) continue;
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
  }
  const groups = new Map();
  for (const c of chosen) {
    const gk = `${c.room.id}|${c.run.axis}|${c.run.at}|${c.run.inSign}`;
    if (!groups.has(gk)) groups.set(gk, { run: c.run, ops: [] });
    groups.get(gk).ops.push(c.o);
  }
  const out = [];
  for (const { run, ops } of groups.values()) {
    ops.sort((p, q) => p.a - q.a);
    const horiz = run.axis === 'x',
      off = run.inSign * 0.3,
      pts = [run.a];
    for (const o of ops) pts.push(o.a, o.b);
    pts.push(run.b);
    const dims = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      if (pts[i + 1] - pts[i] < 0.005) continue;
      const a = horiz ? [pts[i], run.at] : [run.at, pts[i]],
        b = horiz ? [pts[i + 1], run.at] : [run.at, pts[i + 1]];
      dims.push(mkDim(...ordered(a, b), off));
    }
    out.push({ dims });
  }
  return out;
}

// find the spot for a box of size w x h near (cx, cy) with the least overlap with `avoid` [[box, weight]], inside `poly`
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
  const { furniture = true, dims = true } = opts,
    L = Object.fromEntries(LAYERS.map((k) => [k, []]));
  const G = planGeom(plan);

  // walls: the rects of every wall piece and block; windows, balcony doors, arches and door leaves
  for (const w of plan.walls) {
    const g = wallGeom(w);
    for (const r of g.pieces)
      L.WALLS.push({ t: 'poly', pts: rectPoly(r).map((p) => p.map(f)), closed: true });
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
  for (const b of plan.blocks) L.WALLS.push({ t: 'poly', pts: rectPoly(b.rect), closed: true });
  for (const q of plan.balconies)
    L.BALCONY.push({
      t: 'poly',
      pts: rectPoly([Math.min(q.inner, q.outer), q.from, Math.max(q.inner, q.outer), q.to]),
      closed: true,
    });
  if (furniture) {
    try {
      for (const fp of footprints(plan, G))
        for (const r of fp.rects)
          L.FURNITURE.push({ t: 'poly', pts: rectPoly(r).map((p) => p.map(f)), closed: true });
    } catch (e) {
      console.warn('plan2d: footprints', e);
    }
  }

  // placed boxes the room names and inner dimensions keep clear of
  const placed = [],
    fur = L.FURNITURE.map((p) => [
      Math.min(...p.pts.map((q) => q[0])),
      Math.min(...p.pts.map((q) => q[1])),
      Math.max(...p.pts.map((q) => q[0])),
      Math.max(...p.pts.map((q) => q[1])),
    ]);
  if (dims) {
    for (const c of chains(plan))
      for (const d of c.dims) {
        L.DIMS.push(d);
        placed.push(dimBox(d));
      }
  }
  const avoid = () => [...placed.map((b) => [b, 4]), ...fur.map((b) => [b, 1])];

  if (dims) {
    // one horizontal and one vertical clear dimension per room (bbox of its polygon), kept off the name and other dimensions
    for (const r of plan.rooms) {
      if (r.outdoor) continue;
      const [x1, y1, x2, y2] = bbox(r.poly);
      for (const horiz of [true, false]) {
        const lo = horiz ? y1 : x1,
          hi = horiz ? y2 : x2,
          best = { sc: -1e9, d: null };
        for (let c = lo + 0.5; c <= hi - 0.5 + EPS; c += 0.1) {
          const a = horiz ? [x1, c] : [c, y1],
            b = horiz ? [x2, c] : [c, y2],
            d = mkDim(a, b, 0),
            box = dimBox(d),
            mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
            ok = [a, b, mid].every((q) => pointInPoly(r.poly, q[0], q[1]));
          const sc =
            -(ok ? 0 : 50) -
            [...avoid()].reduce((t, [q, k]) => t + ovl(q, box) * k, 0) * 1000 -
            Math.abs(c - (lo + 0.5)) * 0.01;
          if (sc > best.sc) {
            best.sc = sc;
            best.d = d;
          }
        }
        if (best.d) {
          L.DIMS.push(best.d);
          placed.push(dimBox(best.d));
        }
      }
    }
  }
  // room names with areas
  for (const r of plan.rooms) {
    const nm = r.name || r.id,
      a = (r.area ?? area(r.poly)).toFixed(2) + ' m²',
      sp = nm.lastIndexOf(' ', nm.length / 2 + 3),
      two = sp > 0 ? [nm.slice(0, sp), nm.slice(sp + 1)] : [nm];
    const lines = [nm, a],
      w = Math.max(...lines.map((s, i) => textW(s, i ? DIM_H : NAME_H))),
      h = NAME_H + DIM_H + 0.08;
    let ls = lines,
      [x, y] = spot(r.poly, w, h, avoid());
    // a narrow room: split the name over two lines
    const [bx1, , bx2] = bbox(r.poly);
    if (w > bx2 - bx1 - 0.2 && two.length > 1) {
      ls = [...two, a];
      const w2 = Math.max(...ls.map((s, i) => textW(s, i === ls.length - 1 ? DIM_H : NAME_H)));
      [x, y] = spot(r.poly, w2, NAME_H * 2 + DIM_H + 0.12, avoid());
    }
    const hs = ls.map((_, i) => (i === ls.length - 1 ? DIM_H : NAME_H)),
      tot = hs.reduce((s, v) => s + v + 0.04, -0.04);
    let yy = y - tot / 2,
      bw = 0;
    ls.forEach((s, i) => {
      yy += hs[i];
      L.TEXT.push({
        t: 'text',
        at: [f(x), f(yy)],
        s,
        h: hs[i],
        rot: 0,
        anchor: 'middle',
        room: r.id,
      });
      bw = Math.max(bw, textW(s, hs[i]));
      yy += 0.04;
    });
    placed.push([x - bw / 2, y - tot / 2, x + bw / 2, y + tot / 2]);
  }

  if (dims) {
    // overall dimensions on the north and west sides: interior, then with the balconies
    const ind = plan.rooms.filter((r) => !r.outdoor).map((r) => bbox(r.poly)),
      all = plan.rooms.map((r) => bbox(r.poly)),
      mm = (bs) => [
        Math.min(...bs.map((b) => b[0])),
        Math.min(...bs.map((b) => b[1])),
        Math.max(...bs.map((b) => b[2])),
        Math.max(...bs.map((b) => b[3])),
      ],
      I = mm(ind),
      A = mm(all),
      top = Math.min(I[1], A[1]),
      left = Math.min(I[0], A[0]);
    L.DIMS.push(mkDim([I[0], I[1]], [I[2], I[1]], top - I[1] - 0.6));
    L.DIMS.push(mkDim([A[0], A[1]], [A[2], A[1]], top - A[1] - 1.2));
    L.DIMS.push(mkDim([I[0], I[1]], [I[0], I[3]], left - I[0] - 0.6));
    if (Math.abs(A[3] - A[1] - (I[3] - I[1])) > 0.005)
      L.DIMS.push(mkDim([A[0], A[1]], [A[0], A[3]], left - A[0] - 1.2));
  }

  const [x0, y0, x1, y1] = coreExtent(plan);
  return { extent: dims ? [f(x0 - 1), f(y0 - 1), x1, y1] : [x0, y0, x1, y1], layers: L };
}
