// Electrical drawing data: wall fittings, lights, door switches, nearest wall face, distances, counts. Pure (no DOM, no three.js).
import { wallRect, wallAxis, openingsOf, pointInPoly, planGeom } from './geom.js';

export const SOCKET_KINDS = ['single', 'double', 'ip44', 'tv', 'data'],
  LIGHT_SYMS = ['ceiling', 'down', 'pendant', 'strip', 'track', 'wall'];
export const NORMAL = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
export const DOOR_H = 1.05,
  r2 = (v) => Math.round(v * 100) / 100;

// symbol of a light item: sym, else guessed from the id, height and lumens
export function lightSym(it) {
  if (it.sym) return it.sym;
  if (it.type === 'sconce') return 'wall';
  const s = String(it.id).toLowerCase();
  if (/pendant|chandelier/.test(s)) return 'pendant';
  if (/rail|track/.test(s)) return 'track';
  if (/strip|led|line/.test(s)) return 'strip';
  return it.h >= 2.5 && (it.lm ?? 0) <= 500 ? 'down' : 'ceiling';
}

// automatic light switch of a door (the same numbers build the 3D plate): { at (centre along the wall), face, side, h } or null
export function doorSwitch(w, o, G) {
  const lf = o.leaf;
  if (!lf || lf.switch === false) return null;
  const axis = wallAxis(w),
    [x1, y1, x2, y2] = wallRect(w),
    latch = lf.hinge === 'start' ? o.b + 0.12 : o.a - 0.2;
  if (latch < (axis === 'x' ? x1 : y1) + 0.05 || latch + 0.08 > (axis === 'x' ? x2 : y2) - 0.05)
    return null;
  return { at: latch + 0.04, face: G.faceCoord(w.id, lf.swing), side: lf.swing, h: DOOR_H };
}
export function doorSwitches(plan, G = planGeom(plan)) {
  const out = [];
  for (const w of plan.walls)
    openingsOf(w).forEach((o, i) => {
      const d = doorSwitch(w, o, G);
      if (d) out.push({ ...d, wall: w.id, oi: i, id: `door:${w.id}:${i}` });
    });
  return out;
}

// where a wall fitting (socket, switch, sconce centre) sits: point on the wall face + outward normal
export function attach(G, it, from = it.from) {
  const side = it.side || it.face,
    sp = G.frameSpec({ ...it, from }),
    n = NORMAL[side],
    x = sp.axis === 'x';
  return { x: x ? from : sp.back, y: x ? sp.back : from, nx: n[0], ny: n[1], side, axis: sp.axis };
}
const roomIndex = (plan, x, y) => plan.rooms.findIndex((r) => pointInPoly(r.poly, x, y));
export const roomAt = (plan, x, y) => plan.rooms[roomIndex(plan, x, y)] || null;
// the room a wall fitting faces: first room found in front of it (cabinet niches are outside every room outline), and how far in front that was
const PROBES = [0.05, 0.3, 0.6, 1, 1.5];
const frontRoom = (plan, a) => {
  for (const d of PROBES) {
    const i = roomIndex(plan, a.x + a.nx * d, a.y + a.ny * d);
    if (i >= 0) return { room: plan.rooms[i], d };
  }
  return null;
};
const roomOfAttach = (plan, a) => frontRoom(plan, a)?.room || null;

// nearest wall face (of a room) within `max` of (x, y), clear of openings: { wall, side, from, dist } or null
export function nearestFace(plan, x, y, max = 0.4) {
  let best = null;
  const faces = [
    ...plan.walls.map((w) => ({ id: w.id, r: wallRect(w), w })),
    ...plan.blocks.map((b) => ({ id: b.id, r: b.rect, w: null })),
  ];
  for (const {
    id,
    r: [x1, y1, x2, y2],
    w,
  } of faces)
    for (const side of ['N', 'S', 'E', 'W']) {
      const hz = side === 'N' || side === 'S',
        face = side === 'N' ? y1 : side === 'S' ? y2 : side === 'W' ? x1 : x2,
        lo = hz ? x1 : y1,
        hi = hz ? x2 : y2,
        u = hz ? x : y,
        d = Math.abs((hz ? y : x) - face);
      const uc = Math.min(hi - 0.06, Math.max(lo + 0.06, u)),
        dist = Math.hypot(u - uc, d);
      if (dist > max || (best && dist >= best.dist)) continue;
      const n = NORMAL[side],
        px = hz ? uc : face + n[0] * 0.06,
        py = hz ? face + n[1] * 0.06 : uc;
      if (roomIndex(plan, px, py) < 0) continue;
      if (w && openingsOf(w).some((o) => uc > o.a - 0.05 && uc < o.b + 0.05)) continue;
      best = { wall: id, side, from: uc, dist };
    }
  return best;
}
// does a fitting at `from` on this wall face sit clear of the wall's openings (0.05 m)?
export const clearOfOpenings = (plan, wallId, from) => {
  const w = plan.walls.find((q) => q.id === wallId);
  return !w || !openingsOf(w).some((o) => from > o.a - 0.05 && from < o.b + 0.05);
};

// distance along the wall from a fitting to the nearer end of its run (room corner or opening edge): { d, to: 'corner' | 'opening', end } or null
export function endDistance(plan, a, wallId) {
  const hz = a.axis === 'x',
    u0 = hz ? a.x : a.y,
    fr = frontRoom(plan, a);
  if (!fr) return null;
  const off = fr.d,
    at = (u) => (hz ? [u, a.y + a.ny * off] : [a.x + a.nx * off, u]);
  const poly = fr.room.poly,
    inside = (u) => pointInPoly(poly, ...at(u)),
    w = plan.walls.find((q) => q.id === wallId),
    ops = w ? openingsOf(w) : [],
    res = [];
  for (const s of [-1, 1]) {
    let lo = u0;
    while (Math.abs(lo - u0) < 40 && inside(lo + s * 0.05)) lo += s * 0.05;
    let hi = lo + s * 0.05;
    for (let i = 0; i < 8; i++) {
      const m = (lo + hi) / 2;
      if (inside(m)) lo = m;
      else hi = m;
    }
    let lim = lo;
    let to = 'corner';
    for (const o of ops) {
      const e = s > 0 ? o.a : o.b;
      if ((e - u0) * s > 0 && (e - lim) * s < 0) {
        lim = e;
        to = 'opening';
      }
    }
    res.push({ d: Math.abs(lim - u0), to, end: lim });
  }
  const b = res[0].d <= res[1].d ? res[0] : res[1];
  return { d: r2(b.d), to: b.to, end: b.end };
}

// every fitting and light of the drawing; `fixed` = built lamps [{ x, y, h, lm, k, owner }] that no `light` / `sconce` item makes
// plan values can be any JSON: heights and counts become numbers
const toNum = (v, d) => (v != null && Number.isFinite(+v) ? +v : d);

export function entities(plan, fixed = []) {
  const G = planGeom(plan),
    out = [],
    sconceLm = plan.meta.lights?.kinds?.sconce?.lm ?? 400;
  const put = (e, x, y, a) => {
    const r = a ? roomOfAttach(plan, a) : roomAt(plan, x, y);
    out.push({ ...e, x, y, room: r ? r.id : null });
  };
  for (const it of plan.items) {
    if (it.type === 'socket' || it.type === 'switch') {
      const a = attach(G, it);
      put(
        {
          id: it.id,
          cat: it.type,
          kind: it.kind || 'double',
          gang: Math.min(toNum(it.gang, 1) || 1, 3),
          way: toNum(it.way, 1) || 1,
          h: toNum(it.h, it.type === 'socket' ? 0.3 : DOOR_H),
          note: it.note,
          ctrl: it.ctrl || [],
          wall: it.wall,
          side: a.side,
          a,
          auto: false,
        },
        a.x,
        a.y,
        a,
      );
    } else if (it.type === 'light')
      put(
        {
          id: it.id,
          cat: 'light',
          sym: lightSym(it),
          h: toNum(it.h, 0),
          lm: toNum(it.lm, 0),
          k: toNum(it.k, undefined),
        },
        it.pos[0],
        it.pos[1],
      );
    else if (it.type === 'sconce') {
      const a = attach(G, it, (it.from + it.to) / 2);
      put(
        {
          id: it.id,
          cat: 'light',
          sym: 'wall',
          h: (toNum(it.h[0], 0) + toNum(it.h[1], 0)) / 2,
          lm: sconceLm,
          wall: it.wall,
          side: a.side,
          a,
        },
        a.x,
        a.y,
        a,
      );
    }
  }
  for (const d of doorSwitches(plan, G)) {
    const hz = d.side === 'N' || d.side === 'S',
      a = {
        x: hz ? d.at : d.face,
        y: hz ? d.face : d.at,
        nx: NORMAL[d.side][0],
        ny: NORMAL[d.side][1],
        side: d.side,
        axis: hz ? 'x' : 'y',
      };
    put(
      {
        id: d.id,
        cat: 'switch',
        kind: null,
        gang: 1,
        way: 1,
        h: d.h,
        ctrl: [],
        wall: d.wall,
        side: d.side,
        a,
        auto: true,
        oi: d.oi,
      },
      a.x,
      a.y,
      a,
    );
  }
  fixed.forEach((f, i) =>
    put(
      {
        id: `fixed:${i}`,
        cat: 'light',
        sym: 'fixed',
        h: f.h,
        lm: f.lm,
        k: f.k,
        owner: f.owner,
        fixed: true,
      },
      f.x,
      f.y,
    ),
  );
  return out;
}

// switch → controlled light entities (ctrl ids are light item ids or owner ids of built lamps)
export function links(ents) {
  const by = new Map();
  for (const e of ents)
    if (e.cat === 'light') {
      for (const k of [e.id, e.owner]) if (k) (by.get(k) || by.set(k, []).get(k)).push(e);
    }
  return ents
    .filter((e) => e.cat === 'switch' && e.ctrl.length)
    .flatMap((s) =>
      s.ctrl.flatMap((id) => (by.get(id) || []).map((l) => ({ from: s, to: l, ctrl: id }))),
    );
}

// counts per room and in total
export function inventory(plan, ents) {
  const blank = () => ({
      sockets: 0,
      socketKinds: {},
      switches: 0,
      lights: 0,
      lightSyms: {},
      lm: 0,
    }),
    rows = new Map(plan.rooms.map((r) => [r.id, { id: r.id, name: r.name || r.id, ...blank() }])),
    total = blank();
  rows.set(null, { id: null, name: 'Outside rooms', ...blank() });
  for (const e of ents) {
    const r = rows.get(e.room) || rows.get(null);
    for (const t of [r, total]) {
      if (e.cat === 'socket') {
        t.sockets++;
        t.socketKinds[e.kind] = (t.socketKinds[e.kind] || 0) + 1;
      } else if (e.cat === 'switch') t.switches++;
      else {
        t.lights++;
        t.lightSyms[e.sym] = (t.lightSyms[e.sym] || 0) + 1;
        t.lm += e.lm || 0;
      }
    }
  }
  return { rooms: [...rows.values()].filter((r) => r.sockets || r.switches || r.lights), total };
}
