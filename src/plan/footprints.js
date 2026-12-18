// Floor footprints of plan items, from data only (no geometry is built). Used by the checks.
// Each entry: { id, name, type, kind: 'solid' | 'seat' | 'zone', rects: [[x1, y1, x2, y2], ...], front?: [dx, dy] }
import { bbox } from './geom.js';
import { runsOf } from './wardrobe.js';
import { SEAT_KINDS, TUCK_KINDS, productSize, cornerSofaRects } from './products.js';

// catalog footprints: [width, depth] in the item's own frame, centred on its position
const SIZE = {
  sofa: [
    [2.2, 0.9],
    [2.1, 0.92],
    [1.9, 0.85],
    [2.3, 1.05],
    [2.2, 0.9],
    [2.3, 1.2],
    [2.2, 0.9],
  ],
  coffee: [
    [0.8, 0.45],
    [0.7, 0.7],
    [1.0, 0.55],
    [0.9, 0.5],
    [0.75, 0.6],
    [0.8, 0.6],
    [1.2, 0.6],
  ],
  dining: [
    [0.9, 0.9],
    [0.85, 0.85],
    [1.0, 1.0],
    [0.9, 0.9],
    [0.9, 0.9],
    [1.4, 0.8],
  ],
  chair: [[0.48, 0.5]],
  armchair: [[0.78, 0.76]],
  stool: [[0.4, 0.4]],
  sidetable: [[0.45, 0.45]],
  floorlamp: [[0.4, 0.4]],
  desk: [
    [0.9, 0.6],
    [1.4, 0.7],
  ],
  deskchair: [[0.56, 0.56]],
};
const SEATS = new Set(['chair', 'stool', 'deskchair', 'vanityStool']);
const sq = ([x, y], s) => [x - s / 2, y - s / 2, x + s / 2, y + s / 2];

// frame of an item attached to a wall (or an axis line), else null; G needs frameSpec
export const wallSpec = (it, G) =>
  (it.wall || it.axis) && Number.isFinite(it.from) && Number.isFinite(it.to) && it.type !== 'bed'
    ? G.frameSpec(it)
    : null;

// wall items that may be turned about the centre of their footprint by `rot` (degrees clockwise from above): { th (three.js rotation.y), cx, cy } or null
export const ROT_WALL = new Set(['bathtub']);
export function wallTurn(it, G) {
  if (!ROT_WALL.has(it.type) || !it.rot) return null;
  const sp = wallSpec(it, G);
  if (!sp) return null;
  const rs = it.resize || [1, 1, 1],
    su = rs[sp.axis === 'x' ? 0 : 2],
    sd = rs[sp.axis === 'x' ? 2 : 0],
    [x1, y1, x2, y2] = G.frameRect(
      sp,
      (sp.len * (1 - su)) / 2,
      0,
      (sp.len * (1 + su)) / 2,
      sp.depth * sd,
    );
  const th = (-it.rot * Math.PI) / 180,
    c = Math.cos(th),
    sn = Math.sin(th),
    cx = (x1 + x2) / 2,
    cy = (y1 + y2) / 2,
    k = sp.axis === 'x' ? 1 : 0;
  const lo = Math.min(
      ...[
        [x1, y1],
        [x2, y1],
        [x2, y2],
        [x1, y2],
      ]
        .map(
          ([x, y]) =>
            (k ? cy - (x - cx) * sn + (y - cy) * c : cx + (x - cx) * c + (y - cy) * sn) - sp.back,
        )
        .map((v) => v * sp.dir),
    ),
    push = -lo * sp.dir; // push: shift out from the wall so the turned box's back edge stays on the wall face
  return { th, cx, cy, sx: k ? 0 : push, sy: k ? push : 0 };
}

export function footprints(plan, G) {
  const out = [],
    put = (it, rects, extra = {}) =>
      out.push({
        id: it.id,
        name: it.label || it.name || it.type,
        type: it.type,
        kind: SEATS.has(it.type) ? 'seat' : 'solid',
        rects,
        ...extra,
      });
  const done = new Set(),
    dirOf = (sp) => (sp.axis === 'x' ? [0, sp.dir] : [sp.dir, 0]);
  for (const it of plan.items) {
    const t = it.type;
    if (SIZE[t]) {
      const rs = it.resize || [1, 1, 1],
        v = SIZE[t][Math.min(it.variant || 0, SIZE[t].length - 1)].map((n, i) => n * rs[i * 2]),
        [x, y] = it.pos,
        W = ((it.opts && it.opts.W) || v[0] / rs[0]) * rs[0];
      const round = !it.resize && Math.abs(W - v[1]) < 0.1; // near-square pieces occupy the same floor at any angle; a rotated bounding box would overstate them
      const th = round
          ? 0
          : it.lookAt
            ? Math.atan2(-(it.lookAt[0] - x), -(it.lookAt[1] - y))
            : (-(it.rot || 0) * Math.PI) / 180,
        c = Math.cos(th),
        s = Math.sin(th);
      const world = (lx, ly) => [x + lx * c + ly * s, y - lx * s + ly * c];
      const box = (a, b, e, f) => {
        const p = [world(a, b), world(e, b), world(e, f), world(a, f)];
        return bbox(p);
      };
      const rects = [box(-W / 2, -v[1] / 2, W / 2, v[1] / 2)];
      if (t === 'sofa' && (it.variant === 4 || it.variant === 6))
        rects.push(
          it.variant === 6
            ? box(W / 2 - 0.9, -1.65, W / 2, -0.45)
            : box(-W / 2, -1.65, -W / 2 + 0.9, -0.45),
        );
      done.add(it.id);
      put(
        it,
        rects,
        t === 'desk' ? { front: world(0, 1).map((p, i) => Math.round(p - [x, y][i])) } : {},
      );
      continue;
    }
    if (t === 'bed') {
      const [w, l] = it.size,
        an = it.anchor;
      if (!an) {
        put(it, [sq(it.pos, Math.max(w, l))]);
        continue;
      }
      const sp = G.frameSpec({
        wall: an.wall,
        side: an.side,
        offset: an.gap || 0,
        from: an.offset - w / 2,
        to: an.offset + w / 2,
      });
      put(it, [G.frameRect(sp, 0, 0, w, l + 0.17)], { bed: { sp, w, l } });
      continue;
    }
    if (t === 'parts') {
      if (it.solid === false || !Array.isArray(it.parts)) continue;
      const [x, y] = it.pos,
        th = (-(it.rot || 0) * Math.PI) / 180,
        c = Math.cos(th),
        s = Math.sin(th),
        pts = [],
        rs = it.resize || [1, 1, 1],
        ext = [1e9, 1e9, -1e9, -1e9];
      for (const p of it.parts)
        if (p.pos && p.size) {
          const r = p.shape === 'cyl' || p.shape === 'sphere',
            hw = r ? p.size[0] : p.size[0] / 2,
            hd = r ? p.size[0] : p.size[1] / 2;
          ext[0] = Math.min(ext[0], p.pos[0] - hw);
          ext[1] = Math.min(ext[1], p.pos[1] - hd);
          ext[2] = Math.max(ext[2], p.pos[0] + hw);
          ext[3] = Math.max(ext[3], p.pos[1] + hd);
        }
      const px = (ext[0] + ext[2]) / 2,
        py = (ext[1] + ext[3]) / 2; // drawn scale pivot: bbox centre of all parts
      for (const p of it.parts) {
        if (
          !p.pos ||
          !p.size ||
          (p.pos[2] || 0) + (p.size[2] ?? p.size[1] ?? 2 * p.size[0]) + (it.h || 0) < 0.05
        )
          continue;
        const round = p.shape === 'cyl' || p.shape === 'sphere',
          hw = round ? p.size[0] : p.size[0] / 2,
          hd = round ? p.size[0] : p.size[1] / 2,
          a = (-((p.rot && p.rot[2]) || 0) * Math.PI) / 180,
          ca = Math.cos(a),
          sa = Math.sin(a);
        for (const [u, v] of [
          [-hw, -hd],
          [hw, -hd],
          [hw, hd],
          [-hw, hd],
        ]) {
          let lx = p.pos[0] + u * ca + v * sa,
            ly = p.pos[1] - u * sa + v * ca;
          if (it.resize) {
            lx = px + (lx - px) * rs[0];
            ly = py + (ly - py) * rs[2];
          }
          pts.push([x + lx * c + ly * s, y - lx * s + ly * c]);
        }
      }
      if (pts.length) put(it, [bbox(pts)]);
      done.add(it.id);
      continue;
    }
    if (t === 'product') {
      const s0 = productSize(it);
      if (!s0) continue;
      const s = it.resize ? { ...s0, w: s0.w * it.resize[0], d: s0.d * it.resize[2] } : s0;
      const [x, y] = it.pos,
        th = it.lookAt
          ? Math.atan2(-(it.lookAt[0] - x), -(it.lookAt[1] - y))
          : (-(it.rot || 0) * Math.PI) / 180,
        c = Math.cos(th),
        sn = Math.sin(th);
      const toWorld = ([a, b]) => [x + a * c + b * sn, y - a * sn + b * c];
      const rects =
        s.kind === 'cornerSofa'
          ? cornerSofaRects(it, s0).map((r) =>
              bbox(
                [
                  [r.a0, r.b0],
                  [r.a1, r.b0],
                  [r.a1, r.b1],
                  [r.a0, r.b1],
                ].map(([a, b]) => toWorld([a * (it.resize?.[0] ?? 1), b * (it.resize?.[2] ?? 1)])),
              ),
            )
          : [
              bbox(
                [
                  [-1, -1],
                  [1, -1],
                  [1, 1],
                  [-1, 1],
                ].map(([a, b]) => toWorld([(a * s.w) / 2, (b * s.d) / 2])),
              ),
            ];
      done.add(it.id);
      out.push({
        id: it.id,
        name: it.label || s.p.title,
        type: t,
        kind: SEAT_KINDS.has(s.kind) ? 'seat' : 'solid',
        rects,
        ...(TUCK_KINDS.has(s.kind) ? { tuck: true } : {}),
      });
      continue;
    }
    if (t === 'nightstand') {
      put(it, [sq(it.pos, 0.45)]);
      continue;
    }
    if (t === 'vanityStool') {
      put(it, [sq(it.pos, 0.36)]);
      continue;
    }
    if (t === 'planter') {
      put(it, [sq(it.pos, it.plant === 'olive' ? 0.6 : 2 * (it.pot ? it.pot[0] : 0.2))]);
      continue;
    }
    if (t === 'herbPlanter') {
      put(it, [it.rect]);
      continue;
    }
    if (t === 'kitchenL') {
      const DT = it.depth + 0.04,
        spn = G.frameSpec(it.north),
        a0 = G.faceCoord(it.north.wall, it.north.side),
        sum = it.towers.reduce((p, c) => p + c, 0);
      const spw = G.frameSpec({ ...it.west, from: a0, to: it.west.to + sum });
      out.push({
        id: it.id,
        name: it.label || it.name,
        type: t,
        kind: 'solid',
        rects: [G.frameRect(spn, 0, 0, spn.len, DT), G.frameRect(spw, 0, 0, spw.len, DT)],
        fronts: [
          { rect: G.frameRect(spn, DT, 0, spn.len, DT), dir: dirOf(spn) },
          { rect: G.frameRect(spw, DT, 0, spw.len, DT), dir: dirOf(spw) },
        ],
      });
      continue;
    }
    if (t === 'walkInCloset') {
      const bb = bbox(G.roomById(it.room).poly),
        [x1, y1, x2, y2] = bb,
        D = it.unitDepth ?? 0,
        sd = it.sides || {},
        ws = Array.isArray(sd.west) ? sd.west[0] : null,
        rects = [],
        rn = Object.fromEntries(runsOf(it, bb).map((r) => [r.key, r]));
      const De = rn.east ? rn.east.depth : sd.east ? D : 0,
        Dw = ws ? ws.depth : rn.west ? rn.west.depth : 0,
        Dn = rn.north ? rn.north.depth : 0;
      for (const r of Object.values(rn)) {
        const f = r.frame,
          a = f.a0,
          b = a + r.length,
          c = f.back,
          e = c + f.dir * r.depth;
        rects.push(
          f.axis === 'x'
            ? [a, Math.min(c, e), b, Math.max(c, e)]
            : [Math.min(c, e), a, Math.max(c, e), b],
        );
      }
      if (sd.east && !rn.east) rects.push([x2 - D, y1 + 0.02, x2, y2 - 0.015]);
      if (sd.north && !rn.north) rects.push([x1, y1 + 0.02, x2, y1 + 0.02 + D]);
      if (ws) rects.push([x1, y1 + ws.from, x1 + ws.depth, y2 - 0.025]);
      put(it, rects, {
        closet: { D: De, Dw, ...(rn.north ? { Dn } : {}), aisle: x2 - De - x1 - Dw },
      });
      continue;
    }
    if (t === 'shower' && it.variant === 'strip') {
      const sp = G.alongRoom(it.room, it.along);
      out.push({
        id: it.id,
        name: it.label || it.name,
        type: t,
        kind: 'zone',
        rects: [G.frameRect(sp, 0, 0, sp.len, it.width)],
      });
      continue;
    }
    if (t === 'tvWall') {
      const sp = G.frameSpec(it),
        c = sp.len / 2;
      put(it, [G.frameRect(sp, c - 0.85, 0, c + 0.85, 0.44)]);
      continue;
    }
    if (
      it.depth !== undefined &&
      it.from !== undefined &&
      (it.wall || it.axis) &&
      it.depth >= 0.2 &&
      !['wallArt', 'wallPanel'].includes(t)
    ) {
      done.add(it.id);
      const sp = G.frameSpec(it),
        rs = it.resize || [1, 1, 1],
        su = rs[sp.axis === 'x' ? 0 : 2],
        sd = rs[sp.axis === 'x' ? 2 : 0];
      let rect = G.frameRect(
        sp,
        (sp.len * (1 - su)) / 2,
        0,
        (sp.len * (1 + su)) / 2,
        sp.depth * sd,
      );
      const tn = wallTurn(it, G);
      if (tn) {
        const c = Math.cos(tn.th),
          sn = Math.sin(tn.th);
        rect = bbox(
          [
            [rect[0], rect[1]],
            [rect[2], rect[1]],
            [rect[2], rect[3]],
            [rect[0], rect[3]],
          ].map(([x, y]) => [
            tn.cx + (x - tn.cx) * c + (y - tn.cy) * sn + tn.sx,
            tn.cy - (x - tn.cx) * sn + (y - tn.cy) * c + tn.sy,
          ]),
        );
      }
      out.push({
        id: it.id,
        name: it.label || it.name || t,
        type: t,
        kind: t === 'shower' ? 'zone' : 'solid',
        rects: [rect],
        front: dirOf(sp),
        sp,
        doors: it.doors,
      });
    }
    // everything else (rugs, lights, curtains, wall décor, countertop appliances, niche shelves, sliding door) does not occupy floor
  }
  const byId = new Map(plan.items.map((i) => [i.id, i])); // resize for the remaining types: scale about the centre of the footprint
  for (const f of out) {
    const it = byId.get(f.id),
      rs = it && it.resize;
    if (!rs || done.has(f.id) || it.type === 'bed') continue;
    const [a, b, c, d] = bbox(
        f.rects.flatMap(([x1, y1, x2, y2]) => [
          [x1, y1],
          [x2, y2],
        ]),
      ),
      cx = (a + c) / 2,
      cy = (b + d) / 2;
    const sp = wallSpec(it, G),
      ax = sp ? (sp.axis === 'x' ? 0 : 1) : 0,
      su = sp ? rs[ax * 2] : rs[0],
      sd = sp ? rs[2 - ax * 2] : rs[2]; // wall items: width along the wall, depth out from it, back edge fixed
    const k = sp ? 1 - ax : 1,
      pv = sp ? (sp.dir > 0 ? (ax ? a : b) : ax ? c : d) : cy; // pivot of the out axis (the back edge for wall items)
    f.rects = f.rects.map(([x1, y1, x2, y2]) => {
      const r = [x1, y1, x2, y2];
      if (!sp)
        return [
          cx + (x1 - cx) * rs[0],
          cy + (y1 - cy) * rs[2],
          cx + (x2 - cx) * rs[0],
          cy + (y2 - cy) * rs[2],
        ];
      const al = ax === 0 ? cx : cy;
      r[ax] = al + (r[ax] - al) * su;
      r[ax + 2] = al + (r[ax + 2] - al) * su;
      r[k] = pv + (r[k] - pv) * sd;
      r[k + 2] = pv + (r[k + 2] - pv) * sd;
      return r;
    });
  }
  return out;
}
