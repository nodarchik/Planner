// Room of every plan item (from its footprint, position or wall frame) and the room at a point; used by the assistant's plan index. Pure data, also used in Node.
import { area, bbox, planGeom, pointInPoly } from './geom.js';
import { footprints } from './footprints.js';

const r2 = (v) => Math.round(v * 100) / 100,
  centre = (r) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
// smallest room containing the point, else the balcony it lies on, else null
export function roomAt(plan, x, y) {
  let best = null,
    a = Infinity;
  for (const r of plan.rooms)
    if (pointInPoly(r.poly, x, y)) {
      const s = area(r.poly);
      if (s < a) {
        best = r.id;
        a = s;
      }
    }
  if (best) return best;
  const b = (plan.balconies || []).find(
    (b) =>
      x >= Math.min(b.inner, b.outer) &&
      x <= Math.max(b.inner, b.outer) &&
      y >= b.from &&
      y <= b.to,
  );
  return b ? b.id : null;
}
// distance from a point to the outline of a polygon
const toPoly = (poly, x, y) =>
  Math.min(
    ...poly.map((a, i) => {
      const b = poly[(i + 1) % poly.length],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        t = Math.max(
          0,
          Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)),
        );
      return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
    }),
  );
// the room whose outline is nearest to the point, within `max` metres, else null
export function roomNear(plan, x, y, max = 1) {
  let best = null,
    d = max;
  for (const r of plan.rooms) {
    const e = toPoly(r.poly, x, y);
    if (e <= d) {
      best = r.id;
      d = e;
    }
  }
  return best;
}
export const roomIds = (plan) => [
  ...new Set([...plan.rooms.map((r) => r.id), ...(plan.balconies || []).map((b) => b.id), 'other']),
];
// Map id → { room, box: [x1, y1, x2, y2] | null (floor footprint), at: [x, y] | null (reference point) }; room 'other' when nothing fits
export function itemRooms(plan) {
  let G = null;
  const fps = new Map();
  try {
    G = planGeom(plan);
    for (const f of footprints(plan, G)) fps.set(f.id, f);
  } catch (e) {}
  return new Map(
    plan.items.map((it) => {
      const rects = (fps.get(it.id) || {}).rects || [];
      let box = null,
        pt = null;
      if (rects.length) {
        box = bbox(
          rects.flatMap((r) => [
            [r[0], r[1]],
            [r[2], r[3]],
          ]),
        );
        pt = centre(
          rects.reduce((a, b) =>
            (b[2] - b[0]) * (b[3] - b[1]) > (a[2] - a[0]) * (a[3] - a[1]) ? b : a,
          ),
        );
      } else if (Array.isArray(it.pos)) pt = [it.pos[0], it.pos[1]];
      else if (Array.isArray(it.rect)) pt = centre(it.rect);
      else if (G && (it.wall || it.axis) && it.from !== undefined) {
        try {
          const sp = G.frameSpec(it);
          pt = centre(G.frameRect(sp, 0, 0, sp.len, sp.depth || 0.3));
        } catch (e) {}
      }
      let room = pt && (roomAt(plan, pt[0], pt[1]) || roomNear(plan, pt[0], pt[1]));
      if (!room && it.room && plan.rooms.some((r) => r.id === it.room)) room = it.room;
      return [it.id, { room: room || 'other', box: box && box.map(r2), at: pt && pt.map(r2) }];
    }),
  );
}
