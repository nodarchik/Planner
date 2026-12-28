// Floor, wall and ceiling areas per room and finish, openings subtracted, tile counts. Pure data, also used in Node.
import { area, bbox } from './geom.js';
import { roomRuns, cut } from './runs.js';
import { msg, roomName, t } from '../i18n.js';

export const DEFAULT_WASTE = 10;
export const WALL = 'wall',
  CEILING = 'ceiling',
  NO_FLOOR = 'uncovered';
// tile size in m (w, h) of the tile materials; boxes are not computed (pack size unknown)
export const TILE = {
  tile: [0.6, 1.2],
  marfil: [0.6, 1.2],
  oregonCream: [0.6, 1.2],
  oregonGroove: [0.6, 1.2],
};
const NAMES = {
  [WALL]: msg('Wall paint'),
  [CEILING]: msg('Ceiling paint'),
  [NO_FLOOR]: msg('No floor rect'),
  skirting: msg('col:skirting'),
  tile: msg('Cream ceramic tile'),
  oakFloor: msg('Oak planks'),
  chevron: msg('Oak chevron'),
  oregonCream: msg('Cream tile'),
  oregonGroove: msg('Grooved cream tile'),
  marfil: msg('Marfil tile'),
  deck: msg('Deck boards'),
  oakFurn: msg('Light oak'),
};
export const PART_NAMES = {
  Floor: msg('Floor'),
  Walls: msg('Walls'),
  Ceiling: msg('part:Ceiling'),
  Skirting: msg('Skirting'),
};
// base or accent paint: one finish per colour ("wall:#rrggbb"), plain "wall" without a colour
export const paint = (c) => (c ? `${WALL}:${c.toLowerCase()}` : WALL);
export const finishName = (k) =>
  NAMES[k]
    ? t(NAMES[k])
    : k.startsWith(`${WALL}:`)
      ? t('Wall paint {0}', k.slice(WALL.length + 1))
      : t(`mat:${k}`);
export const wasteOf = (plan) => {
  const w = plan.meta?.surfaces?.waste;
  return typeof w === 'number' && Number.isFinite(w) && w >= 0 ? w : DEFAULT_WASTE;
};
const EPS = 1e-6,
  ARCH_TOP = 2.45, // soft.js default head of an arch
  PANEL_T = 0.02, // thickest box that counts as a decor panel
  r4 = (v) => Math.round(v * 1e4) / 1e4;

// area of a polygon clipped to a rectangle (Sutherland-Hodgman; any polygon, the rectangle is convex)
function clipArea(poly, [x1, y1, x2, y2]) {
  const edges = [(p) => p[0] >= x1, (p) => p[0] <= x2, (p) => p[1] >= y1, (p) => p[1] <= y2];
  const cross = [
    (p, q) => [x1, p[1] + ((q[1] - p[1]) * (x1 - p[0])) / (q[0] - p[0])],
    (p, q) => [x2, p[1] + ((q[1] - p[1]) * (x2 - p[0])) / (q[0] - p[0])],
    (p, q) => [p[0] + ((q[0] - p[0]) * (y1 - p[1])) / (q[1] - p[1]), y1],
    (p, q) => [p[0] + ((q[0] - p[0]) * (y2 - p[1])) / (q[1] - p[1]), y2],
  ];
  let out = poly;
  for (let k = 0; k < 4 && out.length; k++) {
    const inp = out;
    out = [];
    for (let i = 0; i < inp.length; i++) {
      const p = inp[i],
        q = inp[(i + 1) % inp.length],
        pi = edges[k](p),
        qi = edges[k](q);
      if (pi) out.push(p);
      if (pi !== qi) out.push(cross[k](p, q));
    }
  }
  return out.length > 2 ? area(out) : 0;
}

// the room area as the Room table shows it
export const roomArea = (r) => r.area ?? area(r.poly);

// room polygon cut by the floor rects: every point belongs to the floor that is painted on top (higher top, later in the list on a tie)
// unscaled area per floor finish of a room (a sliver nothing covers joins the main finish)
function floorSplit(plan, room) {
  const top = (f) => (f.top ?? 0) + (f.finish ? 0.006 : 0),
    order = plan.floors
      .map((f, i) => i)
      .sort((p, q) => top(plan.floors[p]) - top(plan.floors[q]) || p - q),
    [bx1, by1, bx2, by2] = bbox(room.poly),
    uniq = (v) => [...new Set(v.map((n) => +n.toFixed(6)))].sort((p, q) => p - q),
    xs = uniq([bx1, bx2, ...plan.floors.flatMap((f) => [f.rect[0], f.rect[2]])]).filter(
      (x) => x >= bx1 - EPS && x <= bx2 + EPS,
    ),
    ys = uniq([by1, by2, ...plan.floors.flatMap((f) => [f.rect[1], f.rect[3]])]).filter(
      (y) => y >= by1 - EPS && y <= by2 + EPS,
    ),
    out = {};
  for (let i = 0; i + 1 < xs.length; i++)
    for (let j = 0; j + 1 < ys.length; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2,
        cy = (ys[j] + ys[j + 1]) / 2,
        a = clipArea(room.poly, [xs[i], ys[j], xs[i + 1], ys[j + 1]]);
      if (a < EPS) continue;
      let key = NO_FLOOR;
      for (const k of order) {
        const [x1, y1, x2, y2] = plan.floors[k].rect;
        if (cx > x1 && cx < x2 && cy > y1 && cy < y2) key = plan.floors[k].material;
      }
      out[key] = (out[key] || 0) + a;
    }
  const gap = out[NO_FLOOR] || 0,
    others = Object.entries(out).filter(([k]) => k !== NO_FLOOR);
  if (gap && others.length && gap < 0.02 * Object.values(out).reduce((s, v) => s + v, 0)) {
    const big = others.reduce((m, e) => (e[1] > m[1] ? e : m));
    out[big[0]] += gap; // a sliver nothing covers joins the main finish
    delete out[NO_FLOOR];
  }
  return out;
}
const sum = (o) => Object.values(o).reduce((s, v) => s + v, 0);
// the floor area the floor rects cover inside a room polygon, before scaling to the room area (for tests)
export const floorCovered = (plan, room) => sum(floorSplit(plan, room));

export function floorAreas(plan, room) {
  const out = floorSplit(plan, room),
    total = sum(out),
    k = total ? roomArea(room) / total : 1; // a stored area (balconies) wins over the polygon
  return Object.entries(out).map(([finish, a]) => ({ finish, m2: r4(a * k) }));
}

// wall-backed runs of a room with overlapping runs of the same face merged: [{ axis, at, inSign, side, a, b, openings, gaps }]
export function wallEdges(plan, room) {
  const groups = new Map();
  for (const r of roomRuns(plan, room)) {
    const key = `${r.axis}|${r.at}|${r.inSign}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const out = [];
  for (const rs of groups.values()) {
    rs.sort((p, q) => p.a - q.a);
    let cur = null;
    for (const r of rs) {
      if (cur && r.a <= cur.b + EPS) {
        cur.b = Math.max(cur.b, r.b);
        cur.parts.push(r);
      } else out.push((cur = { ...r, parts: [r] }));
    }
  }
  for (const e of out) {
    const seen = new Map();
    for (const p of e.parts) for (const o of p.openings) seen.set(`${o.a}|${o.b}|${o.type}`, o);
    e.openings = [...seen.values()];
    e.gaps = e.openings.filter((o) => o.type !== 'window').map((o) => [o.a, o.b]);
    delete e.parts;
  }
  return out;
}
const openH = (o) => (o.head ?? o.top ?? ARCH_TOP) - (o.sill ?? 0);
// metres of an edge covered by an opening
const overlap = (e, o) => Math.max(0, Math.min(e.b, o.b) - Math.max(e.a, o.a));

// decor panels: thin tile boxes (or painted accent boxes of material `wall` with a colour) of `parts` items standing on a wall face of the room: [{ edge, finish, m2 }]
export function panelsOf(plan, edges, H) {
  const tiles = new Set(Object.keys(TILE));
  for (const r of plan.rooms) {
    if (r.wallFinish) tiles.add(r.wallFinish);
    for (const f of Object.values(r.wallFinishBy || {})) tiles.add(f);
  }
  const found = [];
  for (const it of plan.items)
    if (it.type === 'parts' && (it.rot || 0) % 90 === 0)
      for (const p of it.parts || []) {
        const accent = p.material === WALL && p.color;
        if (!['box', 'rbox'].includes(p.shape) || !(tiles.has(p.material) || accent) || p.rot)
          continue;
        const q = ((((it.rot || 0) / 90) % 4) + 4) % 4,
          [px, py] = p.pos,
          [lx, ly] = [
            [px, py],
            [-py, px],
            [-px, -py],
            [py, -px],
          ][q],
          [sw, sd, sh] = p.size,
          swap = q % 2 === 1,
          w = swap ? sd : sw,
          d = swap ? sw : sd,
          cx = (it.pos?.[0] ?? 0) + lx,
          cy = (it.pos?.[1] ?? 0) + ly,
          z = p.pos[2] || 0;
        if (Math.min(w, d) > PANEL_T || z < -EPS || z + sh > H + 0.01) continue;
        for (const e of edges) {
          const x = e.axis === 'y',
            t = x ? w : d,
            c = x ? cx : cy,
            lo = c - t / 2,
            hi = c + t / 2,
            near = e.inSign > 0 ? lo : hi,
            al = x ? cy : cx,
            len = x ? d : w;
          if (
            t > PANEL_T ||
            Math.abs(near - e.at) > (accent ? 0.03 : 0.005) || // accents stand on the wall cladding
            (c - e.at) * e.inSign <= 0
          )
            continue;
          if (al - len / 2 < e.a - 0.01 || al + len / 2 > e.b + 0.01) continue;
          found.push({ edge: e, finish: accent ? paint(p.color) : p.material, m2: len * sh });
        }
      }
  return found;
}

// rows: { room, id, part: 'Floor'|'Walls'|'Ceiling'|'Skirting', finish, m2 | m }; walls and ceiling are left out for outdoor rooms
export function roomSurfaces(plan) {
  const H = plan.meta.ceiling,
    rows = [];
  for (const room of plan.rooms) {
    const base = { room: roomName(plan.meta, room), id: room.id };
    for (const f of floorAreas(plan, room)) rows.push({ ...base, part: 'Floor', ...f });
    if (room.outdoor) continue;
    const edges = wallEdges(plan, room),
      fin = new Map(),
      add = (k, v) => fin.set(k, (fin.get(k) || 0) + v),
      baseOf = (e) =>
        (room.wallFinishBy?.[e.side] || room.wallFinish) &&
        !(room.wallFinishSkip || []).includes(e.side)
          ? room.wallFinishBy?.[e.side] || room.wallFinish
          : paint(room.wallColor);
    for (const e of edges)
      add(
        baseOf(e),
        (e.b - e.a) * H - e.openings.reduce((s, o) => s + overlap(e, o) * openH(o), 0),
      );
    for (const p of panelsOf(plan, edges, H)) {
      const b = baseOf(p.edge);
      if (p.finish === b) continue;
      add(b, -p.m2);
      add(p.finish, p.m2);
    }
    for (const [finish, m2] of fin)
      if (m2 > EPS) rows.push({ ...base, part: 'Walls', finish, m2: r4(m2) });
    rows.push({ ...base, part: 'Ceiling', finish: CEILING, m2: r4(roomArea(room)) });
    if (room.skirting) {
      let len = 0;
      for (const e of edges) for (const [a, b] of cut(e.a, e.b, e.gaps, 0.1)) len += b - a;
      rows.push({ ...base, part: 'Skirting', finish: 'skirting', m: r4(len) });
    }
  }
  return rows;
}

// per finish over all rooms: net m2 by part, waste m2, tiles; skirting length apart
export function finishTotals(rows, wastePct) {
  const by = new Map();
  let skirting = 0;
  for (const r of rows) {
    if (r.part === 'Skirting') {
      skirting += r.m;
      continue;
    }
    if (!by.has(r.finish)) by.set(r.finish, { finish: r.finish, Floor: 0, Walls: 0, Ceiling: 0 });
    by.get(r.finish)[r.part] += r.m2;
  }
  const list = [...by.values()].map((f) => {
    const net = r4(f.Floor + f.Walls + f.Ceiling),
      withWaste = r4(net * (1 + wastePct / 100)),
      t = TILE[f.finish];
    return {
      finish: f.finish,
      floor: r4(f.Floor),
      walls: r4(f.Walls),
      ceiling: r4(f.Ceiling),
      net,
      waste: r4(withWaste - net),
      withWaste,
      tiles: t ? Math.ceil(Math.round(withWaste * 1e6) / 1e6 / (t[0] * t[1])) : null,
    };
  });
  return { list, skirting: r4(skirting) };
}

export const SURFACE_COLUMNS = [
  { key: 'room', title: msg('Room') },
  { key: 'part', title: msg('Part') },
  { key: 'finish', title: msg('Finish') },
  { key: 'm2', title: msg('Area (m²)'), m: true },
  { key: 'm', title: msg('Length (m)'), m: true },
  { key: 'tiles', title: msg('Tiles') },
];
// CSV rows of the tab: the room rows, then per finish net area, area with waste, tiles
export function surfaceCsvRows(rows, wastePct) {
  const out = rows.map((r) => ({
      ...r,
      part: t(PART_NAMES[r.part]),
      finish: finishName(r.finish),
    })),
    totals = finishTotals(rows, wastePct),
    all = { room: t('All rooms') };
  for (const f of totals.list) {
    const finish = finishName(f.finish);
    out.push({ ...all, part: t('Total net'), finish, m2: f.net });
    out.push({ ...all, part: t('Total with {0}% waste', wastePct), finish, m2: f.withWaste });
    if (f.tiles != null) out.push({ ...all, part: t('Tiles'), finish, tiles: f.tiles });
  }
  out.push({ ...all, part: t('Skirting total'), finish: t('col:skirting'), m: totals.skirting });
  return out;
}
