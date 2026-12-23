// A new apartment from room sizes: rectangular rooms plus doors and windows become a complete plan file. Pure.
import { openingsOf, pointInPoly, solids, wallRect, wallAxis } from './geom.js';
import { runChecks } from './checks.js';
import { t } from '../i18n.js';

export const OPENING_W = { door: 0.9, window: 1.4, balconyDoor: 0.9, arch: 1.2 };
export const SIDES = ['N', 'S', 'E', 'W'];
const OPPOSITE = { N: 'S', S: 'N', E: 'W', W: 'E' };
const TOL = 0.001, // sizes are typed to the millimetre
  r3 = (v) => Math.round(v * 1000) / 1000 || 0,
  num = (v) => typeof v === 'number' && Number.isFinite(v);

// a room id from its place in the list, used by errors and by the plan
const roomId = (i) => `room-${i + 1}`;
const rectOf = (r) => [r3(r.x), r3(r.y), r3(r.x + r.w), r3(r.y + r.d)];
const inter = (a, b) => [
  Math.min(a[2], b[2]) - Math.max(a[0], b[0]),
  Math.min(a[3], b[3]) - Math.max(a[1], b[1]),
];
const hits = (rect, rects) => rects.some((q) => inter(rect, q).every((v) => v > TOL));

// one side of a rectangle: the line it lies on and its span along it
const sideOf = ([x1, y1, x2, y2], s) =>
  s === 'N' || s === 'S'
    ? { horiz: true, at: s === 'N' ? y1 : y2, a: x1, b: x2 }
    : { horiz: false, at: s === 'W' ? x1 : x2, a: y1, b: y2 };
// distance from side s of p to the facing side of q; null when they do not face each other that way
function gap(p, q, s) {
  const u = sideOf(p, s),
    v = sideOf(q, OPPOSITE[s]);
  if (Math.min(u.b, v.b) - Math.max(u.a, v.a) <= TOL) return null;
  const g = r3(s === 'S' || s === 'E' ? v.at - u.at : u.at - v.at);
  return g > -TOL ? g : null;
}

function checkInput(input, errors) {
  const err = (where, text) => errors.push({ where, text });
  const { name, ceiling, outer, inner } = input;
  if (!String(name || '').trim()) err('name', t('Type a name.'));
  if (!num(ceiling) || ceiling < 2.5 || ceiling > 6)
    err('ceiling', t('Ceiling height must be between 2.50 and 6.00 m.'));
  for (const [k, v] of [
    ['outer', outer],
    ['inner', inner],
  ])
    if (!num(v) || v < 0.05 || v > 0.6)
      err(k, t('Wall thickness must be between 0.05 and 0.60 m.'));
  if (!input.rooms?.length) err('rooms', t('Add at least one room.'));
  (input.rooms || []).forEach((r, i) => {
    const where = `room:${i}`;
    if (!String(r.name || '').trim()) err(where, t('Type the room name.'));
    if (![r.x, r.y, r.w, r.d].every(num)) err(where, t('Type x, y, width and depth.'));
    else if (r.w < 0.5 || r.d < 0.5 || r.w > 50 || r.d > 50)
      err(where, t('Width and depth must be between 0.50 and 50 m.'));
  });
}

// rooms must not overlap, and facing sides must be one wall apart or clearly apart
function checkRooms(input, rects, errors) {
  const { outer, inner } = input,
    name = (i) => input.rooms[i].name;
  for (let j = 1; j < rects.length; j++)
    for (let i = 0; i < j; i++) {
      if (inter(rects[i], rects[j]).every((v) => v > TOL)) {
        errors.push({ where: `room:${j}`, text: t('Overlaps {0}.', name(i)) });
        continue;
      }
      for (const s of SIDES) {
        const g = gap(rects[i], rects[j], s);
        if (g === null || [outer, inner].some((w) => Math.abs(g - w) <= TOL)) continue;
        if (g < 2 * outer - TOL)
          errors.push({
            where: `room:${j}`,
            text: t(
              'The gap to {0} is {1} m. Leave {2} m (inner wall) or {3} m (outer wall).',
              name(i),
              g.toFixed(2),
              inner.toFixed(2),
              outer.toFixed(2),
            ),
          });
      }
    }
}

// the walls: one per shared stretch, outer walls everywhere else, straight runs joined
function buildWalls({ outer, inner }, rects) {
  const thick = Math.max(outer, inner),
    segs = [];
  rects.forEach((p, i) => {
    for (const s of SIDES) {
      const side = sideOf(p, s),
        shared = [];
      rects.forEach((q, j) => {
        if (i === j) return;
        const g = gap(p, q, s);
        if (g === null || ![outer, inner].some((w) => Math.abs(g - w) <= TOL)) return;
        const o = sideOf(q, OPPOSITE[s]);
        shared.push({ a: Math.max(side.a, o.a), b: Math.min(side.b, o.b), t: g });
      });
      shared.sort((u, v) => u.a - v.a);
      const seg = (a, b, t, exterior) =>
        segs.push({ horiz: side.horiz, at: side.at, grow: s, a: r3(a), b: r3(b), t, exterior });
      let c = side.a,
        before = false; // a shared stretch ends at c
      for (const q of [...shared, { a: side.b, b: side.b }]) {
        const junction = before && q.t !== undefined && q.a - c <= thick + TOL; // another wall ends here
        if (q.a - c > 0.005 && !junction) seg(c, q.a, outer, true);
        // the room to the north or west builds the shared wall
        if (q.t !== undefined && (s === 'E' || s === 'S')) seg(q.a, q.b, q.t, false);
        c = q.b;
        before = q.t !== undefined;
      }
    }
  });
  const rectFor = (w, a, b) => {
    const k = w.grow === 'N' || w.grow === 'W' ? w.at - w.t : w.at;
    return w.horiz ? [a, k, b, k + w.t] : [k, a, k + w.t, b];
  };
  // vertical walls first: a horizontal wall is not joined across one of them
  const out = [];
  for (const horiz of [false, true]) {
    const list = segs
      .filter((w) => w.horiz === horiz)
      .sort((u, v) => u.grow.localeCompare(v.grow) || u.at - v.at || u.a - v.a);
    let cur = null;
    for (const w of list) {
      const same = cur && cur.grow === w.grow && Math.abs(cur.at - w.at) <= TOL;
      if (same && w.a - cur.b <= thick + TOL) {
        const between = rectFor(cur, cur.b, w.a),
          open =
            w.a - cur.b <= TOL ||
            (!hits(between, rects) &&
              !out.some((v) => !v.horiz && hits(between, [rectFor(v, v.a, v.b)])));
        if (open && cur.t === w.t && cur.exterior === w.exterior) {
          cur.b = Math.max(cur.b, w.b);
          continue;
        }
        if (open && !cur.exterior && !w.exterior) cur.b = w.a;
      }
      cur = { ...w };
      out.push(cur);
    }
  }
  // horizontal outer walls reach over the corner, as far as no room is in the way
  for (const w of out.filter((v) => v.horiz && v.exterior))
    for (const end of ['a', 'b']) {
      const dir = end === 'a' ? -1 : 1;
      let len = w.t;
      const others = out.filter((v) => v.horiz && v !== w).map((v) => rectFor(v, v.a, v.b));
      for (const q of [...rects, ...others]) {
        const band = rectFor(w, ...[w[end], w[end] + dir * w.t].sort((u, v) => u - v));
        if (inter(band, q).every((v) => v > TOL))
          len = Math.min(len, Math.max(0, dir > 0 ? q[0] - w[end] : w[end] - q[2]));
      }
      w[end] = r3(w[end] + dir * len);
    }
  // where a corner of a vertical wall runs into a horizontal one, the vertical wall stops there
  for (const v of out.filter((w) => !w.horiz))
    for (const h of out.filter((w) => w.horiz)) {
      const [x, y] = inter(rectFor(v, v.a, v.b), rectFor(h, h.a, h.b));
      if (x < v.t - TOL || y <= TOL) continue; // only where the whole thickness is covered
      const [, y1, , y2] = rectFor(h, h.a, h.b);
      if (y1 <= v.a + TOL) v.a = r3(y2);
      else if (y2 >= v.b - TOL) v.b = r3(y1);
    }
  return out
    .filter((w) => w.b - w.a > TOL)
    .map((w, i) => ({
      id: `w-${i + 1}`,
      from: w.horiz ? [w.a, w.at] : [w.at, w.a],
      to: w.horiz ? [w.b, w.at] : [w.at, w.b],
      t: w.t,
      grow: w.grow,
      ...(w.exterior ? { exterior: true } : {}),
      openings: [],
    }));
}

// the wall that carries the span a-b of one side of a room
function wallAt(walls, rect, s, a, b) {
  const side = sideOf(rect, s);
  return walls.find((w) => {
    const [x1, y1, x2, y2] = wallRect(w),
      face = { N: y2, S: y1, W: x2, E: x1 }[s],
      [lo, hi] = side.horiz ? [x1, x2] : [y1, y2];
    return (
      wallAxis(w) === (side.horiz ? 'x' : 'y') &&
      Math.abs(face - side.at) <= TOL &&
      a >= lo - TOL &&
      b <= hi + TOL
    );
  });
}
// does a door leaf of width o.w hit a wall while it opens to 90 degrees
function swingHits(wall, o, hinge, swing, fixed) {
  const along = hinge === 'start' ? o.at : o.at + o.w,
    cl = hinge === 'start' ? 1 : -1,
    [x1, y1, x2, y2] = wallRect(wall),
    face = { N: y1, S: y2, W: x1, E: x2 }[swing],
    sw = swing === 'S' || swing === 'E' ? 1 : -1,
    vertical = wallAxis(wall) === 'y';
  for (let a = 0; a <= 90; a += 7.5)
    for (const k of [0.35, 0.65, 0.95]) {
      const ca = Math.cos((a * Math.PI) / 180) * k * o.w,
        sa = Math.sin((a * Math.PI) / 180) * k * o.w,
        x = vertical ? face + sw * sa : along + cl * ca,
        y = vertical ? along + cl * ca : face + sw * sa;
      if (fixed.some((r) => x > r[0] && x < r[2] && y > r[1] && y < r[3])) return true;
    }
  return false;
}

// puts each door or window on its wall; returns the links between rooms
function addOpenings(input, rects, walls, errors) {
  const links = [],
    rows = {}, // opening id -> input row
    doors = []; // { wall, o, room, hingeAsked }
  let entrance = false,
    n = 0;
  (input.openings || []).forEach((q, i) => {
    const fail = (text) => errors.push({ where: `opening:${i}`, text });
    if (!Object.hasOwn(OPENING_W, q.type)) return fail(t('Choose what it is.'));
    const rect = rects[q.room];
    if (!rect) return fail(t('Choose the room.'));
    const width = q.w ?? OPENING_W[q.type];
    if (!num(width) || width < 0.3) return fail(t('The width must be at least 0.30 m.'));
    let s = q.to,
      lo,
      hi;
    if (typeof q.to === 'number') {
      const other = rects[q.to];
      if (!other || q.to === q.room) return fail(t('Choose the room or the side.'));
      s = SIDES.find((k) => {
        const g = gap(rect, other, k);
        return g !== null && [input.outer, input.inner].some((w) => Math.abs(g - w) <= TOL);
      });
      if (!s)
        return fail(
          t('{0} and {1} have no common wall.', input.rooms[q.room].name, input.rooms[q.to].name),
        );
      const u = sideOf(rect, s),
        v = sideOf(other, OPPOSITE[s]);
      lo = Math.max(u.a, v.a);
      hi = Math.min(u.b, v.b);
    } else if (SIDES.includes(s)) ({ a: lo, b: hi } = sideOf(rect, s));
    else return fail(t('Choose the room or the side.'));
    const span = r3(hi - lo),
      at = r3(lo + (q.at ?? (span - width) / 2));
    if (width > span + TOL)
      return fail(t('Does not fit: this wall is {0} m long.', span.toFixed(2)));
    if (at < lo - TOL || at + width > hi + TOL)
      return fail(t('Does not fit: the position can be 0 to {0} m.', r3(span - width).toFixed(2)));
    const wall = wallAt(walls, rect, s, at, at + width);
    if (!wall) return fail(t('It crosses two different walls. Move it or make it narrower.'));
    const ops = openingsOf(wall);
    if (ops.some((o) => Math.min(o.b, at + width) - Math.max(o.a, at) > TOL))
      return fail(t('Overlaps another door or window.'));
    const o = { type: q.type, at, w: r3(width) };
    o.id = `${q.type === 'balconyDoor' ? 'balcony' : q.type}-${++n}`;
    const behind = typeof q.to === 'number' ? q.to : otherRoom(input, rects, q.room, s, at, width);
    if (q.type === 'door') {
      if (behind === null && !entrance) {
        entrance = true;
        o.id = 'door-entrance';
      }
      doors.push({ wall, o, s, lo, hi, q, fail });
    }
    wall.openings.push(o);
    rows[o.id] = i;
    if (q.type === 'door' || q.type === 'arch') links.push([q.room, behind, o.id]);
  });
  // leaves last: every wall must have its openings before a swing is tried
  const fixed = solids({ walls, blocks: [] }, false);
  for (const { wall, o, s, lo, hi, q, fail } of doors) {
    const swing = OPPOSITE[s], // into the chosen room
      near = o.at - lo <= hi - (o.at + o.w) ? ['start', 'end'] : ['end', 'start'],
      tries = q.hinge === 'start' || q.hinge === 'end' ? [q.hinge] : near,
      hinge = tries.find((h) => !swingHits(wall, o, h, swing, fixed));
    if (!hinge) fail(t('The door hits a wall when it opens into this room.'));
    o.leaf = { hinge: hinge || tries[0], swing, open: 90, material: 'wall' };
  }
  return { links, rows };
}
// the room on the other side of an opening, null = outside
function otherRoom(input, rects, i, s, at, width) {
  const side = sideOf(rects[i], s),
    d = (s === 'S' || s === 'E' ? 1 : -1) * (Math.max(input.outer, input.inner) + 0.05),
    mid = at + width / 2,
    p = side.horiz ? [mid, side.at + d] : [side.at + d, mid];
  const j = rects.findIndex(([x1, y1, x2, y2]) =>
    pointInPoly(
      [
        [x1, y1],
        [x2, y1],
        [x2, y2],
        [x1, y2],
      ],
      ...p,
    ),
  );
  return j < 0 ? null : j;
}

const STYLE = {
  preset: 'nordic',
  wallTint: '#e6e0d6',
  ceilingTint: '#f4f1e9',
  trimTint: '#f1ebdd',
};

function views(input, rects) {
  const xs = rects.flatMap((r) => [r[0], r[2]]),
    ys = rects.flatMap((r) => [r[1], r[3]]),
    cx = r3((Math.min(...xs) + Math.max(...xs)) / 2),
    cy = r3((Math.min(...ys) + Math.max(...ys)) / 2),
    size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 4);
  const out = {
    overview: {
      label: 'Overview',
      cam: [cx, r3(size * 1.1 + 2), r3(cy + size * 0.95)],
      target: [cx, 0, cy],
    },
    top: { label: 'Top plan', cam: [cx, r3(size * 1.7 + 3), r3(cy + 0.01)], target: [cx, 0, cy] },
  };
  rects.slice(0, 6).forEach(([x1, y1, x2, y2], i) => {
    const in_ = (v) => Math.min(0.3, v / 4);
    out[roomId(i)] = {
      label: input.rooms[i].name.trim(),
      cam: [r3(x1 + in_(x2 - x1)), 1.6, r3(y2 - in_(y2 - y1))],
      target: [r3(x1 + (x2 - x1) * 0.7), 0.9, r3(y1 + (y2 - y1) * 0.25)],
    };
  });
  return out;
}

/** input: { name, nameKa?, ceiling, outer, inner, rooms: [{ name, ka?, x, y, w, d }],
 *  openings: [{ type, room (index), to (index or N/S/E/W), at? (m from the wall's west or north end; none = centred), w?, hinge? ('start'|'end') }] }
 *  Returns { plan, errors, warnings }: plan is null when the rooms are wrong; use it only when errors is empty. */
export function starter(input) {
  const errors = [],
    warnings = [];
  checkInput(input, errors);
  const sizesOk = !errors.some((e) => e.where !== 'name' && !e.where.startsWith('opening'));
  if (!sizesOk) return { plan: null, errors, warnings };
  const rects = input.rooms.map(rectOf);
  checkRooms(input, rects, errors);
  if (errors.some((e) => e.where.startsWith('room'))) return { plan: null, errors, warnings };
  const walls = buildWalls(input, rects),
    { links, rows } = addOpenings(input, rects, walls, errors);
  const name = String(input.name || '').trim(),
    wallRects = walls.map(wallRect),
    thresholds = walls.flatMap((w) => {
      const [x1, y1, x2, y2] = wallRect(w);
      return openingsOf(w)
        .filter((o) => o.type !== 'window')
        .map((o) => (wallAxis(w) === 'x' ? [o.a, y1, o.b, y2] : [x1, o.a, x2, o.b]));
    }),
    all = [...rects, ...wallRects].map((r) => r.map(r3));
  const rooms = input.rooms.map((r, i) => {
    const [x1, y1, x2, y2] = rects[i];
    return {
      id: roomId(i),
      name: r.name.trim(),
      poly: [
        [x1, y1],
        [x2, y1],
        [x2, y2],
        [x1, y2],
      ],
      skirting: true,
      labelAt: [r3((x1 + x2) / 2), r3((y1 + y2) / 2)],
    };
  });
  const v = views(input, rects),
    kaRooms = {},
    kaViews = { overview: 'საერთო ხედი', top: 'გეგმა ზემოდან' };
  input.rooms.forEach((r, i) => {
    const ka = String(r.ka || '').trim();
    if (!ka) return;
    kaRooms[roomId(i)] = ka;
    if (v[roomId(i)]) kaViews[roomId(i)] = ka;
  });
  const nameKa = String(input.nameKa || '').trim();
  const plan = {
    meta: {
      name,
      ka: { ...(nameKa ? { name: nameKa } : {}), rooms: kaRooms, views: kaViews },
      layout: rooms.map((r) => r.name).join(', '),
      ceiling: input.ceiling,
      cut: 1.2,
      style: { ...STYLE },
      notes: {
        why: 'Made from room sizes with New apartment.',
        metrics: input.rooms
          .map((r) => `${r.name.trim()} ${r.w.toFixed(2)} x ${r.d.toFixed(2)}`)
          .join(' · '),
      },
      sun: { month: 9, hour: 16.5 },
      site: { lat: 41.7151, lon: 44.8271, tz: 4 }, // Tbilisi
      north: null,
    },
    slabs: all.map((rect) => ({ rect })),
    floors: [...rects, ...thresholds].map((r) => ({ rect: r.map(r3), material: 'oakFloor' })),
    ceilings: all.map((rect) => ({ rect })),
    balconies: [],
    rooms,
    walls,
    blocks: [],
    items: [],
    views: v,
  };
  if (!errors.length) findWarnings(input, plan, links, rows, warnings);
  return { plan, errors, warnings };
}

// what does not stop the plan but the operator should look at
function findWarnings(input, plan, links, rows, warnings) {
  const warn = (where, text) => warnings.push({ where, text });
  if (!plan.walls.some((w) => w.openings.some((o) => o.id === 'door-entrance')))
    warn('openings', t('There is no entrance door (a door to the outside).'));
  else {
    const seen = new Set(links.filter((l) => l[2] === 'door-entrance').map((l) => l[0]));
    for (let more = true; more;) {
      more = false;
      for (const [a, b] of links)
        if (b !== null && seen.has(a) !== seen.has(b)) {
          seen.add(a).add(b);
          more = true;
        }
    }
    input.rooms.forEach((r, i) => {
      if (!seen.has(i)) warn(`room:${i}`, t('No door or arch leads here from the entrance.'));
    });
  }
  for (const c of runChecks(plan))
    if (c.severity === 'error' || c.severity === 'warn')
      warn(
        c.item in rows ? `opening:${rows[c.item]}` : 'openings',
        `${t(c.check)}: ${c.value} (${t('required')} ${c.required})`,
      );
}
