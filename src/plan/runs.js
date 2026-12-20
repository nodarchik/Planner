// Room outline -> wall-backed runs and the cuts along them. Pure (no three.js), shared by the shell builder and the surface lists.
import { wallRect, wallAxis, openingsOf, PASSABLE } from './geom.js';

const EPS = 1e-6;
const solids = (plan) => [
  ...plan.walls.map((w) => ({ rect: wallRect(w), axis: wallAxis(w), wall: w })),
  ...plan.blocks.map((b) => ({ rect: b.rect })),
];

// Room outline → wall-backed runs: [{ axis, at, inSign, a, b, gaps, side, openings }]. An edge only yields a run where a wall or block face lies on it. `gaps` = passable openings, `openings` = all of them.
export function roomRuns(plan, room) {
  const poly = room.poly,
    n = poly.length,
    runs = [],
    all = solids(plan);
  let twice = 0;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = poly[i],
      [x2, y2] = poly[(i + 1) % n];
    twice += x1 * y2 - x2 * y1;
  }
  const cw = twice > 0; // plan y points south, so positive shoelace = clockwise on screen
  for (let i = 0; i < n; i++) {
    const [x1, y1] = poly[i],
      [x2, y2] = poly[(i + 1) % n],
      horiz = Math.abs(y1 - y2) < EPS;
    const at = horiz ? y1 : x1,
      a = horiz ? Math.min(x1, x2) : Math.min(y1, y2),
      b = horiz ? Math.max(x1, x2) : Math.max(y1, y2);
    const inSign = horiz ? (x2 > x1 === cw ? 1 : -1) : y2 > y1 === cw ? -1 : 1;
    for (const s of all) {
      const [sx1, sy1, sx2, sy2] = s.rect,
        face = horiz ? (inSign > 0 ? sy2 : sy1) : inSign > 0 ? sx2 : sx1;
      if (Math.abs(face - at) > EPS) continue;
      const lo = Math.max(a, horiz ? sx1 : sy1),
        hi = Math.min(b, horiz ? sx2 : sy2);
      if (hi - lo < EPS) continue;
      const ops = s.wall && s.axis === (horiz ? 'x' : 'y') ? openingsOf(s.wall) : [];
      runs.push({
        axis: horiz ? 'x' : 'y',
        at,
        inSign,
        a: lo,
        b: hi,
        gaps: ops.filter((o) => PASSABLE.has(o.type)).map((o) => [o.a, o.b]),
        side: horiz ? (inSign > 0 ? 'N' : 'S') : inSign > 0 ? 'W' : 'E',
        openings: ops,
      });
    }
  }
  return runs;
}
// pieces of a–b left after the gaps, dropping pieces not longer than `min`
export const cut = (a, b, gaps, min) => {
  const out = [];
  let c = a;
  [...gaps]
    .sort((p, q) => p[0] - q[0])
    .forEach(([g1, g2]) => {
      if (g1 - c > min) out.push([c, Math.min(g1, b)]);
      c = Math.max(c, g2);
    });
  if (b - c > min) out.push([c, b]);
  return out;
};
