// Electrical plan: editable 2D SVG drawing of sockets, switches and lights (all edits via edit()); printable A3 1:50; see docs/electrical.md.
import { state } from '../scene.js';
import { plan } from '../plan/plan.js';
import { bbox, planGeom, pointInPoly } from '../plan/geom.js';
import { footprints } from '../plan/footprints.js';
import { coreExtent, wallGeom, wide } from '../plan/plan2d.js';
import {
  LIGHT_SYMS,
  attach,
  SOCKET_KINDS,
  clearOfOpenings,
  endDistance,
  entities,
  inventory,
  links,
  nearestFace,
  r2,
} from '../plan/electrical.js';
import { edit, freshId, redo, setMove, undo } from './editor.js';
import { applyCut } from './toolbar.js';
import { ELEC_HINT, resetHint, setHint } from './hint.js';
import { setPhoto } from '../pathtracer.js';
import { showToast } from './toast.js';
import { DISCLAIMER_SHORT } from '../plan/disclaimer.js';
import {
  lang,
  markLang,
  msg,
  noteText as tn,
  roomName as namedRoom,
  t,
  planName,
} from '../i18n.js';
import { count3d, fixedLamps, info3d, setRoomOnly, setShow3d } from './electrical3d.js';

const roomName = (r) => namedRoom(plan.meta, r);
const $ = (id) => document.getElementById(id),
  f = (v) => +v.toFixed(3),
  esc = (s) =>
    String(s).replace(
      /[&<>"]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
    );
const ANG = { S: 0, N: 180, E: -90, W: 90 },
  KIND_NAME = {
    single: msg('Socket, single'),
    double: msg('Socket, double'),
    ip44: msg('Socket, IP44 (wet area / outdoor)'),
    tv: msg('TV / aerial socket'),
    data: msg('Data (network) socket'),
  };
const SYM_NAME = {
  ceiling: msg('Ceiling light'),
  down: msg('Recessed downlight'),
  pendant: msg('Pendant / chandelier'),
  strip: msg('LED strip'),
  track: msg('Track light (spots)'),
  wall: msg('Wall light'),
  fixed: msg('Built-in lamp (made by an item, not editable here)'),
};
const SWITCH_TYPES = {
  g1: [msg('1-gang switch'), 1, 1],
  g2: [msg('2-gang switch'), 2, 1],
  g3: [msg('3-gang switch'), 3, 1],
  w1: [msg('Two-way switch'), 1, 2],
};
const LAYERS = [
  ['sockets', msg('Sockets')],
  ['switches', msg('Switches')],
  ['lights', msg('Lights')],
  ['fur', msg('Furniture')],
  ['dims', msg('Dimensions')],
];
let root = null,
  svg = null,
  zg = null,
  ext = [0, 0, 1, 1],
  tool = 'select',
  sub = 'double',
  sel = null,
  linking = false,
  ents = [],
  pageStyle = null,
  down = null,
  drag = null,
  pend = 0;
const view = { s: 1, tx: 0, ty: 0 },
  layers = { sockets: true, switches: true, lights: true, fur: true, dims: false };
const itemOf = (id) => plan.items.find((i) => i.id === id),
  entOf = (id) => ents.find((e) => e.id === id);

/* ---------- symbols: local frame, wall face at y = 0, the room towards +y ---------- */
const stem = (r, a) =>
  `<path class="s" d="M${f(r * Math.cos(a))},${f(r * Math.sin(a))}L${f((r + 0.07) * Math.cos(a))},${f((r + 0.07) * Math.sin(a))}"/>`;
const X = (r) => `<path class="s" d="M${-r},${-r}L${r},${r}M${-r},${r}L${r},${-r}"/>`;
const SYM = {
  socket: (k) =>
    `<path class="${k === 'ip44' ? 'sf' : 's'}" d="M-.1,0A.1,.1 0 0 0 .1,0Z"/>${k === 'double' ? stem(0.1, Math.PI / 4) + stem(0.1, (3 * Math.PI) / 4) : stem(0.1, Math.PI / 2)}${k === 'tv' ? '<path class="s" d="M-.04,.02L.04,.02L0,.08Z"/>' : k === 'data' ? '<rect class="s" x="-.03" y=".025" width=".06" height=".05"/>' : ''}`,
  switch: (g = 1, way = 1) => {
    const a = Array.from({ length: g }, (_, i) => Math.PI / 4 + (i - (g - 1) / 2) * 0.45),
      t = (q) =>
        `<path class="s" d="M${f(0.04 * Math.cos(q))},${f(0.075 + 0.04 * Math.sin(q))}L${f(0.14 * Math.cos(q))},${f(0.075 + 0.14 * Math.sin(q))}"/>`;
    return `<circle class="s" cx="0" cy=".075" r=".04"/>${a.map(t).join('')}${way === 2 ? a.map((q) => t(Math.PI - q)).join('') : ''}`;
  },
  ceiling: () => `<circle class="s" r=".12"/>${X(0.085)}`,
  down: () => `<circle class="s" r=".07"/>${X(0.05)}`,
  pendant: () => `<circle class="s" r=".1"/>${X(0.07)}<circle class="t" r=".155"/>`,
  wall: (att) =>
    att
      ? '<circle class="s" cx="0" cy=".09" r=".09"/><path class="sf" d="M-.09,.09A.09,.09 0 0 1 .09,.09Z"/>'
      : '<circle class="s" r=".09"/><path class="sf" d="M-.09,0A.09,.09 0 0 1 .09,0Z"/>',
  strip: () => '<circle class="s" r=".04"/>',
  track: () => '<circle class="sf" r=".05"/>',
  fixed: () => '<circle class="fx" r=".06"/><path class="fx" d="M-.04,0H.04M0,-.04V.04"/>',
};
const symOf = (e) =>
  e.cat === 'socket'
    ? SYM.socket(e.kind)
    : e.cat === 'switch'
      ? SYM.switch(e.gang, e.way)
      : e.sym === 'wall'
        ? SYM.wall(!!e.a)
        : (Object.hasOwn(SYM, e.sym) ? SYM[e.sym] : SYM.ceiling)();

const current = () => {
  ents = entities(plan, fixedLamps());
  return ents;
};

/* ---------- the drawing ---------- */
// the walls' extent, grown to the labels of the last build(): call it after build()
let labelBoxes = [];
function extent() {
  const [x0, y0, x1, y1] = labelBoxes.reduce(
    (a, [bx0, by0, bx1, by1]) => [
      Math.min(a[0], bx0 - 0.05),
      Math.min(a[1], by0 - 0.05),
      Math.max(a[2], bx1 + 0.05),
      Math.max(a[3], by1 + 0.05),
    ],
    coreExtent(plan).map(Number),
  );
  return [x0, y0, f(x1 - x0), f(y1 - y0)];
}
function wallSvg(w, rects) {
  const g = wallGeom(w);
  rects.push(...g.pieces);
  const line = (...v) => {
    const [a, b, k] = v.map(Number), // plan values: numbers only in the markup
      cls = v[3] || 'w1';
    return `<path class="${cls}" d="M${g.ax === 'x' ? `${a},${k}L${b},${k}` : `${k},${a}L${k},${b}`}"/>`;
  };
  let out = '';
  for (const m of g.marks) {
    if (m.leaf) {
      const [H, tip, cl] = [m.leaf.H, m.leaf.tip, m.leaf.cl].map((p) => p.map(Number)),
        sw = m.leaf.sw,
        w = Number(m.o.w);
      out += `<path class="w1" d="M${H}L${tip}"/><path class="w1 arc" d="M${tip}A${w},${w} 0 0 ${sw} ${cl}"/>`;
    } else out += m.ks.map((k) => line(m.o.a, m.o.b, k, m.dash ? 'w1 dash' : 'w1')).join('');
  }
  return out;
}
// where a room's name goes: inside the poly, clear of walls, symbols and labels (boxes), as near the middle as fits
function nameSpot(poly, w, hgt, boxes) {
  const [x1, y1, x2, y2] = bbox(poly),
    edge = (x, y) =>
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
  const cx = (x1 + x2) / 2,
    cy = (y1 + y2) / 2;
  let best = [cx, cy, false],
    bs = -1e9;
  for (let x = x1; x < x2; x += 0.1)
    for (let y = y1; y < y2; y += 0.1) {
      const b = [x - w / 2, y - 0.1, x + w / 2, y - 0.1 + hgt],
        pts = [
          [b[0], b[1]],
          [b[2], b[1]],
          [b[0], b[3]],
          [b[2], b[3]],
          [x, y],
        ];
      if (!pts.every((q) => pointInPoly(poly, q[0], q[1]))) continue;
      const m = Math.min(...pts.map((q) => edge(q[0], q[1])));
      if (m < 0.06) continue;
      const sc =
        -boxes.reduce((t, q) => t + ovl(q, b), 0) * 1000 - Math.hypot(x - cx, y - cy) * 0.2;
      if (sc > bs) {
        bs = sc;
        best = [x, y, true];
      }
    }
  return best;
}
const ovl = (p, q) =>
  Math.max(0, Math.min(p[2], q[2]) - Math.max(p[0], q[0])) *
  Math.max(0, Math.min(p[3], q[3]) - Math.max(p[1], q[1]));
// runs of strip / track light points: the line through them (a lone point gets a short horizontal one)
function runs(list) {
  const out = [],
    used = new Set();
  for (const a of list) {
    if (used.has(a)) continue;
    const run = [a];
    used.add(a);
    for (let grew = true; grew;) {
      grew = false;
      for (const b of list) {
        if (used.has(b) || b.sym !== a.sym) continue;
        if (
          run.some(
            (r) =>
              (Math.abs(r.y - b.y) < 0.01 && Math.abs(r.x - b.x) <= 1) ||
              (Math.abs(r.x - b.x) < 0.01 && Math.abs(r.y - b.y) <= 1),
          )
        ) {
          run.push(b);
          used.add(b);
          grew = true;
        }
      }
    }
    out.push(run);
  }
  return out.map((run) => {
    const hz = run.length < 2 || run.every((r) => Math.abs(r.y - run[0].y) < 0.01),
      k = hz ? 'x' : 'y',
      v = run.map((r) => r[k]).sort((p, q) => p - q),
      gap = v.length > 1 ? (v[v.length - 1] - v[0]) / (v.length - 1) : 0.5,
      h = Math.min(0.5, gap / 2);
    return hz
      ? [v[0] - h, run[0].y, v[v.length - 1] + h, run[0].y, run[0].sym]
      : [run[0].x, v[0] - h, run[0].x, v[v.length - 1] + h, run[0].sym];
  });
}
function build(ents) {
  const G = planGeom(plan),
    P = { fur: '', sockets: '', switches: '', lights: '' },
    rects = [],
    placed = [];
  const mkbox = (cx, cy, w, h) => [
    cx - w / 2 - 0.02,
    cy - h / 2 - 0.02,
    cx + w / 2 + 0.02,
    cy + h / 2 + 0.02,
  ];
  let out = plan.balconies
    .map(
      (q) =>
        `<rect class="balc" x="${Math.min(q.inner, q.outer)}" y="${Number(q.from)}" width="${f(Math.abs(q.outer - q.inner))}" height="${f(q.to - q.from)}"/>`,
    )
    .join('');
  out += plan.rooms
    .map(
      (r) =>
        `<polygon class="room" points="${r.poly.map((p) => p.map(Number).join(',')).join(' ')}"/>`,
    )
    .join('');
  try {
    for (const fp of footprints(plan, G))
      for (const [a, b, c, d] of fp.rects)
        P.fur += `<rect class="fur" x="${f(a)}" y="${f(b)}" width="${f(c - a)}" height="${f(d - b)}"/>`;
  } catch (e) {
    console.warn('electrical: footprints', e);
  }
  let wl = '';
  for (const w of plan.walls) wl += wallSvg(w, rects);
  plan.blocks.forEach((b) => rects.push(b.rect));
  const rc = rects.map(
    ([a, b, c, d]) => `x="${f(a)}" y="${f(b)}" width="${f(c - a)}" height="${f(d - b)}"`,
  );
  out +=
    rc.map((r) => `<rect class="pk" ${r}/>`).join('') +
    rc.map((r) => `<rect class="pf" ${r}/>`).join('') +
    wl;
  const names = () =>
    plan.rooms
      .map((r) => {
        const nm = roomName(r),
          sp = nm.lastIndexOf(' ', nm.length / 2 + 3),
          two =
            nm.indexOf(' ') > 0
              ? [
                  nm.slice(0, sp > 0 ? sp : nm.indexOf(' ')),
                  nm.slice((sp > 0 ? sp : nm.indexOf(' ')) + 1),
                ]
              : [nm];
        let ln = [nm],
          [x, y, ok] = nameSpot(r.poly, nm.length * 0.09 * wide(nm), 0.15, placed);
        if (!ok && two.length > 1) {
          ln = two;
          [x, y] = nameSpot(
            r.poly,
            Math.max(...two.map((l) => l.length)) * 0.09 * wide(nm),
            0.3,
            placed,
          );
        }
        return `<text class="rname" x="${f(x)}" y="${f(y)}">${ln.map((l, i) => `<tspan x="${f(x)}" dy="${i ? 0.17 : 0}">${esc(l)}</tspan>`).join('')}</text>`;
      })
      .join('');
  // links, strips and tracks
  const lk = links(ents)
    .map(({ from: a, to: b }) => {
      const sx = a.x + (a.a?.nx || 0) * 0.075,
        sy = a.y + (a.a?.ny || 0) * 0.075,
        dx = b.x - sx,
        dy = b.y - sy;
      return `<path class="lnk" d="M${f(sx)},${f(sy)}Q${f((sx + b.x) / 2 - dy * 0.15)},${f((sy + b.y) / 2 + dx * 0.15)} ${f(b.x)},${f(b.y)}"/>`;
    })
    .join('');
  const rl = runs(
    ents.filter((e) => e.cat === 'light' && !e.fixed && (e.sym === 'strip' || e.sym === 'track')),
  )
    .map(
      ([a, b, c, d, s]) =>
        `<path class="${s === 'track' ? 'trk' : 'strp'}" d="M${f(a)},${f(b)}L${f(c)},${f(d)}"/>`,
    )
    .join('');
  P.lights += rl;
  for (const m of rl.matchAll(/d="M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)"/g))
    placed.push(
      [
        Math.min(m[1], m[3]) - 0.06,
        Math.min(m[2], m[4]) - 0.06,
        +Math.max(m[1], m[3]) + 0.06,
        +Math.max(m[2], m[4]) + 0.06,
      ].map(Number),
    );
  // symbols first (so labels keep clear of them), then labels
  labelBoxes = [];
  const lab = [];
  for (const e of ents) {
    const at = e.a,
      on = sel === e.id,
      cls = `esym ${e.cat}${e.fixed ? ' fixed' : ''}${e.auto ? ' auto' : ''}${on ? ' sel' : ''}`,
      hl = `<circle class="halo" cx="0" cy="${at ? 0.09 : 0}" r=".27"/>`,
      tt = e.fixed
        ? `<title>${esc(`${e.owner || 'built-in'} · ${Math.round(e.lm)} lm`)}</title>`
        : '';
    const g = at
      ? `<g class="${cls}" data-id="${esc(e.id)}" transform="translate(${f(e.x)} ${f(e.y)}) rotate(${ANG[e.side]})">${tt}${on ? hl : ''}${symOf(e)}<circle class="hit" cy=".08" r=".2"/></g>`
      : `<g class="${cls}" data-id="${esc(e.id)}" transform="translate(${f(e.x)} ${f(e.y)})">${tt}${on ? hl : ''}${symOf(e)}<circle class="hit" r=".18"/></g>`;
    P[e.cat === 'socket' ? 'sockets' : e.cat === 'switch' ? 'switches' : 'lights'] += g;
    placed.push(
      at ? mkbox(e.x + at.nx * 0.08, e.y + at.ny * 0.08, 0.34, 0.34) : mkbox(e.x, e.y, 0.36, 0.36),
    );
    if (!e.fixed && !(e.cat === 'light' && e.h >= 2.5)) lab.push(e);
  } // built-in and ceiling-level lights get no label
  const text = (e) =>
    `${e.kind === 'tv' ? `${t('prefix:TV')} ` : e.kind === 'data' ? `${t('prefix:D')} ` : ''}${t('h')} ${e.h.toFixed(2)}${e.note ? ` · ${tn(e.note)}` : e.cat === 'light' && (e.sym === 'pendant' || e.sym === 'wall') ? ` · ${tn(e.sym)}` : ''}${e.auto ? ` · ${t('auto (door)')}` : ''}`;
  // fittings within 0.15 m of each other on one wall share one stacked label
  const units = [],
    used = new Set();
  for (const e of lab) {
    if (used.has(e)) continue;
    used.add(e);
    const u = [e];
    if (e.a)
      for (let grew = true; grew;) {
        grew = false;
        for (const o of lab) {
          if (used.has(o) || !o.a || o.wall !== e.wall || o.side !== e.side) continue;
          if (u.some((q) => Math.hypot(q.x - o.x, q.y - o.y) <= 0.15)) {
            u.push(o);
            used.add(o);
            grew = true;
          }
        }
      }
    units.push(u.sort((p, q) => p.x - q.x || p.y - q.y));
  }
  const LH = 0.16,
    hzOf = (e) => !e.a || e.side === 'N' || e.side === 'S';
  for (const u of units) {
    const e = u[0],
      px = u.reduce((t, q) => t + q.x, 0) / u.length,
      py = u.reduce((t, q) => t + q.y, 0) / u.length,
      lines = u.map(text),
      w = Math.max(...lines.map((l) => l.length * wide(l))) * 0.062,
      hgt = lines.length * LH,
      n = e.a ? [e.a.nx, e.a.ny] : null,
      poly = plan.rooms.find((r) => r.id === e.room)?.poly;
    const niche = poly && n && !pointInPoly(poly, px + n[0] * 0.12, py + n[1] * 0.12),
      cands = [];
    for (const off of [0.14, 0.22, 0.32, 0.45, 0.6, 0.8])
      for (const sh of [0, 0.15, -0.15, 0.3, -0.3, 0.5, -0.5, 0.75, -0.75, 1, -1, 1.3, -1.3]) {
        if (n && hzOf(e)) {
          const cy = py + n[1] * (off + hgt / 2);
          for (const [an, x0] of [
            ['middle', px + sh - w / 2],
            ['start', px - 0.12 + sh],
            ['end', px + 0.12 + sh - w],
          ])
            cands.push({ b: [x0, cy - hgt / 2, x0 + w, cy + hgt / 2], an, off, sh });
        } else if (n) {
          const cx = px + n[0] * (off + w / 2);
          cands.push({
            b: [cx - w / 2, py + sh - hgt / 2, cx + w / 2, py + sh + hgt / 2],
            an: n[0] > 0 ? 'start' : 'end',
            off,
            sh,
          });
        } else {
          for (const [dx, dy, an] of [
            [0, 1, 'middle'],
            [0, -1, 'middle'],
            [1, 0, 'start'],
            [-1, 0, 'end'],
          ]) {
            const cx = px + dx * (0.16 + off - 0.14 + (dx ? w / 2 : 0)) + (dx ? 0 : sh),
              cy = py + dy * (0.16 + off - 0.14 + (dy ? hgt / 2 : 0)) + (dx ? sh * 0.3 : 0);
            cands.push({ b: [cx - w / 2, cy - hgt / 2, cx + w / 2, cy + hgt / 2], an, off, sh });
          }
        }
      }
    let best = null;
    for (const c of cands) {
      const b = c.b,
        pts = [
          [b[0], b[1]],
          [b[2], b[1]],
          [b[0], b[3]],
          [b[2], b[3]],
          [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2],
        ],
        ok = !poly || niche || pts.every((q) => pointInPoly(poly, q[0], q[1])),
        sc =
          (ok ? 0 : 1e4) +
          rects.reduce((t, r) => t + ovl(r, b), 0) * 1500 +
          placed.reduce((t, q) => t + ovl(q, b), 0) * 1500 +
          Math.abs(c.sh) * 0.8 +
          c.off * 1.5;
      if (!best || sc < best.sc) best = { ...c, sc };
    }
    placed.push(best.b);
    labelBoxes.push(best.b);
    const b = best.b,
      key = e.cat === 'light' ? 'lights' : e.cat === 'socket' ? 'sockets' : 'switches',
      x = best.an === 'middle' ? (b[0] + b[2]) / 2 : best.an === 'start' ? b[0] : b[2];
    const nx = Math.max(b[0], Math.min(b[2], px)),
      ny = Math.max(b[1], Math.min(b[3], py)),
      sx = px + (n ? n[0] * 0.1 : 0),
      sy = py + (n ? n[1] * 0.1 : 0);
    if (Math.hypot(nx - sx, ny - sy) > 0.12)
      P[key] += `<path class="ldr" d="M${f(sx)},${f(sy)}L${f(nx)},${f(ny)}"/>`;
    P[key] +=
      `<text class="lab" x="${f(x)}" y="${f(b[1] + 0.12)}" text-anchor="${best.an}">${lines.map((l, i) => `<tspan x="${f(x)}" dy="${i ? LH : 0}">${esc(l)}</tspan>`).join('')}</text>`;
  }
  // distance to the nearer wall end, along the wall: the selection always, every fitting in print or with the Dimensions layer
  for (const e of ents) {
    if (!e.a || e.cat === 'light') continue;
    const r = endDistance(plan, e.a, e.wall);
    if (!r) continue;
    const a = e.a,
      hz = a.axis === 'x',
      u0 = hz ? a.x : a.y,
      s = Math.sign(r.end - u0) || 1,
      k = hz ? a.y + a.ny * 0.06 : a.x + a.nx * 0.06,
      p1 = u0 + s * 0.11,
      p2 = r.end,
      len = Math.abs(p2 - p1);
    if (len < 0.05) continue;
    const m = (p1 + p2) / 2,
      tx = hz ? m : k + a.nx * 0.04,
      ty = hz ? k + a.ny * 0.04 + (a.ny > 0 ? 0.09 : 0) : m,
      tk = 0.03,
      d = hz
        ? `M${f(p1)},${f(k - tk)}V${f(k + tk)}M${f(p1)},${f(k)}H${f(p2)}M${f(p2)},${f(k - tk)}V${f(k + tk)}`
        : `M${f(k - tk)},${f(p1)}H${f(k + tk)}M${f(k)},${f(p1)}V${f(p2)}M${f(k - tk)},${f(p2)}H${f(k + tk)}`;
    const txt = `<text class="dm" x="${f(tx)}" y="${f(ty)}" text-anchor="middle"${hz ? '' : ` transform="rotate(-90 ${f(tx)} ${f(ty)})"`}>${r.d.toFixed(2)}</text>`;
    P[e.cat === 'socket' ? 'sockets' : 'switches'] +=
      `<g class="${sel === e.id ? 'dimsel' : 'dimall'}"><path class="dl" d="${d}"/>${txt}</g>`;
  }
  return `${out}<g class="lay lay-fur">${P.fur}</g>${names()}<g class="lay lay-switches">${lk}</g>${['sockets', 'switches', 'lights'].map((l) => `<g class="lay lay-${l}">${P[l]}</g>`).join('')}`;
}

/* ---------- legend, title block, schedule ---------- */
function legend(ents) {
  const has = (cat, fn) => ents.some((e) => e.cat === cat && fn(e)),
    row = (inner, text) =>
      `<div class="elg"><svg viewBox="-.22 -.06 .44 .36" width="34" height="28"><path class="wl" d="M-.22,0H.22"/>${inner}</svg><span>${esc(text)}</span></div>`,
    rows = [];
  for (const k of SOCKET_KINDS)
    if (has('socket', (e) => e.kind === k)) rows.push(row(SYM.socket(k), t(KIND_NAME[k])));
  for (const [, [name, g, w]] of Object.entries(SWITCH_TYPES))
    if (has('switch', (e) => e.gang === g && e.way === w))
      rows.push(row(SYM.switch(g, w), t(name)));
  for (const s of [...LIGHT_SYMS, 'fixed'])
    if (has('light', (e) => e.sym === s))
      rows.push(
        s === 'wall'
          ? row(SYM.wall(true), t(SYM_NAME[s]))
          : `<div class="elg"><svg viewBox="-.22 -.2 .44 .4" width="34" height="28">${SYM[s]()}</svg><span>${esc(t(SYM_NAME[s]))}</span></div>`,
      );
  rows.push(
    '<div class="elg"><svg viewBox="-.22 -.06 .44 .12" width="34" height="14"><path class="lnk" d="M-.2,0H.2"/></svg><span>' +
      esc(t('Switch to light link')) +
      '</span></div>',
  );
  return `<h3>${t('Legend')}</h3><div class="elgs">${rows.join('')}</div><p>${esc(t('h = mounting height in metres above finished floor (centre). Small figures along a wall = distance to the nearer wall end or door frame (m). Switches marked "auto (door)" sit beside the door leaf.'))}</p>`;
}
function scheduleHtml(inv, trim = false) {
  let cols = [
      [msg('Sgl'), msg('Single'), (r) => r.socketKinds.single],
      [msg('Dbl'), msg('Double'), (r) => r.socketKinds.double],
      [msg('IP44'), msg('IP44'), (r) => r.socketKinds.ip44],
      [msg('TV'), msg('TV'), (r) => r.socketKinds.tv],
      [msg('Data'), msg('Data'), (r) => r.socketKinds.data],
      [msg('Sw'), msg('Switches'), (r) => r.switches],
      ...[...LIGHT_SYMS, 'fixed'].map((s) => {
        const n = {
          ceiling: msg('Ceiling'),
          down: msg('Recessed'),
          pendant: msg('Pendant'),
          strip: msg('LED'),
          track: msg('Track'),
          wall: msg('light:Wall'),
          fixed: msg('Built-in'),
        }[s];
        return [
          {
            ceiling: msg('Ceil'),
            down: msg('Down'),
            pendant: msg('Pend'),
            strip: msg('Strip'),
            track: msg('Track'),
            wall: msg('light:Wall'),
          }[s] || msg('Built'),
          n,
          (r) => r.lightSyms[s],
        ];
      }),
      [msg('lm'), msg('Lumens'), (r) => Math.round(r.lm)],
    ],
    cell = (v) => `<td>${v || ''}</td>`;
  if (trim) cols = cols.filter((c) => c[2](inv.total)); // the client pack drops empty columns
  return `<h3>${t('Schedule')}</h3><div class="escroll"><table><thead><tr><th>${t('Room')}</th>${cols.map((c) => `<th><span class="ab">${t(c[0])}</span><span class="fu">${t(c[1])}</span></th>`).join('')}</tr></thead><tbody>${inv.rooms.map((r) => `<tr><th>${esc(r.id ? roomName(r) : t('Outside rooms'))}</th>${cols.map((c) => cell(c[2](r))).join('')}</tr>`).join('')}</tbody>
    <tfoot><tr><th>${t('Total')}</th>${cols.map((c) => cell(c[2](inv.total))).join('')}</tr></tfoot></table></div><p><span class="escr">${esc(t('Sgl/Dbl = single/double sockets, Sw = switch plates.'))} </span>${esc(t('Switches count wall plates. Lights: ceiling, recessed, pendant, strip, track and wall points; "Built-in" are lamps made inside other items (mirror bars, shelf lighting, ...).'))}</p>`;
}
const titleHtml = (
  inv,
  half,
  paper = 'A3',
) => `<table class="tb"><tr><th colspan="2">${esc(t('{0} — electrical plan', planName(plan.meta)))}</th></tr><tr><td>${t('Date')}</td><td>${new Date().toISOString().slice(0, 10)}</td></tr><tr><td>${t('Scale')}</td><td>${half ? t('1:100 (A3 landscape)') : paper === 'A4' ? t('1:50 (A4 landscape)') : t('1:50 (A3 landscape)')}</td></tr>
  <tr><td>${t('Heights')}</td><td>${t('metres above finished floor')}</td></tr><tr><td>${t('Totals')}</td><td>${t('{0} sockets · {1} switches · {2} light points', inv.total.sockets, inv.total.switches, inv.total.lights)}</td></tr><tr><td colspan="2">${esc(t(DISCLAIMER_SHORT))}</td></tr></table>`;

// the drawing, legend, schedule and title of the printed sheet, for the client pack
export function printSheet() {
  const es = current(),
    inv = inventory(plan, es),
    keep = sel;
  sel = null;
  const drawn = build(es),
    box = extent(),
    [w, h] = [box[2] * 20, box[3] * 20],
    half = w > 400 || h > 264, // too big for A3 even alone with its caption
    // beside the legend (75 mm) on A4 or A3; else the drawing has the sheet and the rest follows
    paper = !half && w <= 200 && h <= 188 ? 'A4' : 'A3',
    split = !half && (w > 312 || h > 264),
    sheet = {
      box,
      mm: half ? 10 : 20, // paper mm per metre
      paper,
      split,
      caption: `${planName(plan.meta)} · ${t('1:50 (A3 landscape)')} · ${t(DISCLAIMER_SHORT)}`,
      svg: drawn.replace(/<title>[^<]*<\/title>/g, ''), // ids stay off paper
      legend: legend(es),
      schedule: scheduleHtml(inv, true),
      title: titleHtml(inv, half, paper),
      empty: !es.length,
    };
  sel = keep;
  return sheet;
}

/* ---------- selection panel ---------- */
const opt = (list, cur) =>
  list
    .map(
      ([v, t]) =>
        `<option value="${v}"${String(v) === String(cur) ? ' selected' : ''}>${esc(t)}</option>`,
    )
    .join('');
const num = (k, label, v, step = 0.01) =>
  `<label>${label}<input type="number" data-k="${k}" step="${step}" value="${esc(v ?? '')}"></label>`;
const plateBox = (it) =>
  `<label>${t('3D plate')}<input type="checkbox" data-k="plate"${it.plate === false ? '' : ' checked'}></label>`;
const nm = (id) => {
  const e = ents.find((q) => q.id === id),
    it = itemOf(id),
    n =
      e && e.cat === 'light' && e.room
        ? `${roomName(plan.rooms.find((r) => r.id === e.room))} · ${t(SYM_NAME[e.sym])}`
        : (it && it.label) || id;
  return `<span title="${esc(id)}">${esc(n)}</span>`;
};
function panel() {
  const el = $('esel'),
    e = sel && entOf(sel);
  if (!e) {
    el.innerHTML = `<p class="muted">${esc(t('Click a symbol to edit it. Tools: + Socket / + Switch (click within 0.40 m of a wall) / + Light (click in a room). Drag a symbol to move it. Delete removes it. Wheel zooms, drag on empty space pans.'))}</p>`;
    return;
  }
  const it = itemOf(e.id),
    wall = e.wall
      ? `${e.wall} · ${e.side}${e.a ? ` · ${t('along')} ${(e.a.axis === 'x' ? e.a.x : e.a.y).toFixed(2)}` : ''}`
      : `${e.x.toFixed(2)}, ${e.y.toFixed(2)}`;
  let h = `<h3>${esc(t(e.fixed ? msg('Built-in lamp') : e.auto ? msg('Door switch (auto)') : e.cat === 'socket' ? msg('Socket') : e.cat === 'switch' ? msg('Switch') : msg('Light')))}</h3><div class="muted">${e.fixed ? esc(t('made by {0} · {1} lm', '\u0001', Math.round(e.lm))).replace('\u0001', e.owner ? nm(e.owner) : esc(t('the room'))) : esc(e.id)}<br>${esc(wall)}</div>`;
  if (e.auto)
    h += `<p class="muted">${esc(t('Placed by the door leaf. Delete sets leaf.switch to false on this opening.'))}</p>`;
  else if (e.fixed)
    h += `<p class="muted">${esc(t('Edit it in Edit plan (its owner item). It can be a target of a switch link.'))}</p>`;
  else if (e.cat === 'socket')
    h += `<label>${t('Kind')}<select data-k="kind">${opt(
      SOCKET_KINDS.map((k) => [k, t(KIND_NAME[k])]),
      e.kind,
    )}</select></label>${num('h', t('Height (m)'), e.h)}<label>${t('Note')}<input type="text" data-k="note" value="${esc(e.note || '')}"></label>${plateBox(it)}`;
  else if (e.cat === 'switch')
    h += `<label>${t('Gangs')}<select data-k="gang">${opt(
      [
        [1, '1'],
        [2, '2'],
        [3, '3'],
      ],
      e.gang,
    )}</select></label><label>${t('Ways')}<select data-k="way">${opt(
      [
        [1, t('one-way')],
        [2, t('two-way')],
      ],
      e.way,
    )}</select></label>${num('h', t('Height (m)'), e.h)}
    ${plateBox(it)}<button type="button" id="elink" aria-pressed="${linking}">${t(linking ? msg('Linking: click lights, Esc ends') : msg('Link lights'))}</button><div class="muted">${esc(t('Controls'))}: ${e.ctrl.length ? e.ctrl.map(nm).join(', ') : esc(t('nothing linked'))}</div>`;
  else if (it && it.type === 'light')
    h += `<label>${t('Symbol')}<select data-k="sym">${opt(
      LIGHT_SYMS.map((s) => [s, t(SYM_NAME[s])]),
      e.sym,
    )}</select></label>${num('lm', t('Lumens'), e.lm, 10)}${num('k', t('Kelvin'), e.k ?? 3000, 100)}${num('h', t('Height (m)'), e.h)}`;
  else h += `<p class="muted">${esc(t('Wall light (sconce): edit it in Edit plan.'))}</p>`;
  if (!e.fixed) h += `<button type="button" id="edel">${t('Delete')}</button>`;
  el.innerHTML = h;
}

/* ---------- drawing the page ---------- */
const queue = () => {
  if (!pend)
    pend = requestAnimationFrame(() => {
      pend = 0;
      draw();
    });
};
function draw() {
  if (!root || root.hidden) return;
  if (pend) {
    cancelAnimationFrame(pend);
    pend = 0;
  }
  const es = current(),
    inv = inventory(plan, es);
  if (sel && !entOf(sel)) sel = null;
  const drawn = build(es);
  ext = extent();
  svg.setAttribute('viewBox', ext.join(' '));
  root.style.setProperty('--ew', ext[2]);
  root.style.setProperty('--eh', ext[3]);
  zg.innerHTML = drawn;
  applyView();
  panel();
  $('elegend').innerHTML = legend(es);
  $('esched').innerHTML = scheduleHtml(inv);
  $('etitle').innerHTML = titleHtml(inv);
  svg.dataset.tool = tool;
  svg.classList.toggle('linking', linking);
}
const applyView = () => {
  zg.style.transform = `translate(${f(view.tx)}px,${f(view.ty)}px) scale(${f(view.s)})`;
};
const fit = () => {
  view.s = 1;
  view.tx = view.ty = 0;
  applyView();
};
const toUser = (ev) => {
  const p = svg.createSVGPoint();
  p.x = ev.clientX;
  p.y = ev.clientY;
  return p.matrixTransform(svg.getScreenCTM().inverse());
};
const toPlan = (ev) => {
  const u = toUser(ev);
  return [(u.x - view.tx) / view.s, (u.y - view.ty) / view.s];
};
const snap = (v, free) => (free ? r2(v) : Math.round(v / 0.05) * 0.05);

/* ---------- editing ---------- */
function snapFrom(wall, from, free) {
  const a = r2(snap(from, free));
  if (clearOfOpenings(plan, wall, a)) return a;
  const b = r2(from);
  return clearOfOpenings(plan, wall, b) ? b : null;
}
function place(type, x, y, o = {}, free = false) {
  let it;
  if (type === 'light') {
    if (!plan.rooms.some((r) => pointInPoly(r.poly, x, y)))
      return fail(t('Click inside a room to place a light.'));
    it = {
      id: freshId('light'),
      type: 'light',
      pos: [r2(snap(x, free)), r2(snap(y, free))],
      h: 2.74,
      lm: 400,
      k: 3000,
      sym: tool === 'light' && LIGHT_SYMS.includes(sub) ? sub : 'ceiling',
    };
  } else {
    const nf = nearestFace(plan, x, y, 0.4);
    if (!nf) return fail(t('Click within 0.40 m of a wall, clear of doors and windows.'));
    const from = snapFrom(nf.wall, nf.from, free);
    if (from === null) return fail(t('That spot is inside an opening.'));
    it = {
      id: freshId(type),
      type,
      wall: nf.wall,
      side: nf.side,
      from,
      h: type === 'socket' ? 0.3 : 1.05,
    };
    if (type === 'socket')
      it.kind = tool === 'socket' && SOCKET_KINDS.includes(sub) ? sub : 'double';
    else {
      const sw = tool === 'switch' && SWITCH_TYPES[sub] ? SWITCH_TYPES[sub] : SWITCH_TYPES.g1;
      if (sw[1] > 1) it.gang = sw[1];
      if (sw[2] > 1) it.way = sw[2];
    }
  }
  Object.assign(it, o);
  edit(() => plan.items.push(it), { item: it.id });
  sel = it.id;
  draw();
  return it.id;
}
const fail = (msg) => {
  showToast(msg, { id: 'elecnote', ms: 2500 });
  $('ehint').textContent = msg;
  return null;
};
function remove(id) {
  const e = entOf(id);
  if (!e) return false;
  if (e.fixed) {
    fail(t('Built-in lamps belong to another item: remove them in Edit plan.'));
    return false;
  }
  if (e.auto) {
    const w = plan.walls.find((q) => q.id === e.wall);
    edit(() => {
      w.openings[e.oi].leaf.switch = false;
    });
  } else
    edit(
      () => {
        plan.items.splice(
          plan.items.findIndex((i) => i.id === id),
          1,
        );
        for (const sw of plan.items)
          if (sw.ctrl?.includes(id)) {
            sw.ctrl = sw.ctrl.filter((c) => c !== id);
            if (!sw.ctrl.length) delete sw.ctrl;
          }
      },
      { item: id },
    ); // links to it go too
  if (sel === id) sel = null;
  draw();
  return true;
}
function setField(id, k, raw) {
  const it = itemOf(id);
  if (!it) return;
  let v = raw;
  if (['h', 'lm', 'k'].includes(k)) {
    v = parseFloat(raw);
    if (!isFinite(v)) return;
    v =
      k === 'h'
        ? Math.max(0, Math.min(3, v))
        : k === 'k'
          ? Math.max(1000, Math.min(12000, v))
          : Math.max(1, v);
  }
  if (['gang', 'way'].includes(k)) v = +raw;
  if (k === 'plate') {
    edit(
      () => {
        if (raw) delete it.plate;
        else it.plate = false;
      },
      { item: id },
    );
    draw();
    return;
  }
  edit(
    () => {
      if (v === '' || ((k === 'gang' || k === 'way') && v === 1)) delete it[k];
      else it[k] = v;
    },
    { item: id },
  );
  draw();
}
function toggleLink(swId, target) {
  const e = entOf(target),
    id = e && (e.fixed ? e.owner : e.id),
    it = itemOf(swId);
  if (!it || !id || e.cat !== 'light') return;
  edit(
    () => {
      const c = new Set(it.ctrl || []);
      c.has(id) ? c.delete(id) : c.add(id);
      if (c.size) it.ctrl = [...c];
      else delete it.ctrl;
    },
    { none: true },
  );
  draw();
}
function startDrag(e) {
  const it = itemOf(e.id);
  if (!it || e.auto || e.fixed || it.type === 'sconce') return null;
  return {
    id: e.id,
    it,
    light: it.type === 'light',
    now: null,
    el: zg.querySelector(`[data-id="${CSS.escape(e.id)}"]`),
  };
}
// the live plan is untouched during a drag: only the symbol moves; edit() runs once on drop
function moveDrag(pt, free) {
  const d = drag,
    it = d.it;
  if (d.light) {
    d.now = { pos: [r2(snap(pt[0], free)), r2(snap(pt[1], free))] };
    d.el?.setAttribute('transform', `translate(${d.now.pos[0]} ${d.now.pos[1]})`);
    return;
  }
  const nf = nearestFace(plan, pt[0], pt[1], 0.6);
  if (!nf) return;
  const from = snapFrom(nf.wall, nf.from, free);
  if (from === null) return;
  const a = attach(planGeom(plan), { ...it, wall: nf.wall, side: nf.side, from });
  d.now = { wall: nf.wall, side: nf.side, from };
  d.el?.setAttribute('transform', `translate(${f(a.x)} ${f(a.y)}) rotate(${ANG[a.side]})`);
}
function endDrag(commit) {
  const d = drag;
  drag = null;
  if (!d) return;
  const it = d.it,
    now = d.now;
  if (
    commit &&
    now &&
    JSON.stringify(d.light ? { pos: it.pos } : { wall: it.wall, side: it.side, from: it.from }) !==
      JSON.stringify(now)
  )
    edit(() => Object.assign(it, now), { item: d.id });
  draw();
}

/* ---------- pointer, wheel, keys ---------- */
function onDown(ev) {
  if (ev.button !== 0) return;
  const t = ev.target.closest('[data-id]'),
    id = t && t.dataset.id,
    pt = toPlan(ev);
  down = { x: ev.clientX, y: ev.clientY, id, moved: false, tx: view.tx, ty: view.ty, pt };
  svg.setPointerCapture(ev.pointerId);
  if (linking && id) {
    const sw = entOf(sel);
    if (sw && sw.cat === 'switch' && id !== sel) {
      toggleLink(sel, id);
      down.handled = true;
    }
    return;
  }
  if (tool === 'select' && id && id !== sel) {
    sel = id;
    draw();
  }
}
function onMove(ev) {
  if (!down) return;
  const dx = ev.clientX - down.x,
    dy = ev.clientY - down.y;
  if (!down.moved && Math.hypot(dx, dy) > 4) down.moved = true;
  if (!down.moved || down.handled) return;
  if (!drag && !down.pan && tool === 'select' && down.id && !linking) {
    const e = entOf(down.id);
    drag = e && startDrag(e);
    if (!drag) down.pan = true;
  }
  if (drag) {
    moveDrag(toPlan(ev), ev.shiftKey);
    return;
  }
  const k = svg.getScreenCTM().a;
  view.tx = down.tx + dx / k;
  view.ty = down.ty + dy / k;
  applyView();
}
function onUp(ev) {
  const d = down;
  down = null;
  if (!d) return;
  try {
    svg.releasePointerCapture(ev.pointerId);
  } catch (e) {
    /* already released */
  }
  if (drag) {
    endDrag(true);
    return;
  }
  if (d.moved || d.handled) return;
  if (tool === 'select') {
    if (!d.id && sel) {
      sel = null;
      draw();
    } else if (d.id && d.id !== sel) {
      sel = d.id;
      draw();
    }
    return;
  }
  const [x, y] = toPlan(ev);
  place(tool, x, y, {}, ev.shiftKey);
}
function onWheel(ev) {
  ev.preventDefault();
  const u = toUser(ev),
    k = Math.exp(-ev.deltaY * 0.0015),
    s = Math.min(30, Math.max(0.8, view.s * k)),
    px = (u.x - view.tx) / view.s,
    py = (u.y - view.ty) / view.s;
  view.s = s;
  view.tx = u.x - px * s;
  view.ty = u.y - py * s;
  applyView();
}
function onKey(ev) {
  if (!state.elec || ev.isComposing || ev.keyCode === 229) return;
  const tag = document.activeElement?.tagName || '',
    typing =
      tag === 'SELECT' ||
      tag === 'TEXTAREA' ||
      (tag === 'INPUT' && /^(text|number)$/.test(document.activeElement.type));
  if (ev.key === 'Escape') {
    ev.preventDefault();
    if (typing) document.activeElement.blur();
    else if (linking) {
      linking = false;
      draw();
    } else close();
    return;
  }
  if (typing) return;
  const mod = ev.ctrlKey || ev.metaKey;
  if (mod && ev.key.toLowerCase() === 'z') {
    ev.preventDefault();
    ev.shiftKey ? redo() : undo();
    draw();
    return;
  }
  if (mod && ev.key.toLowerCase() === 'y') {
    ev.preventDefault();
    redo();
    draw();
    return;
  }
  if ((ev.key === 'Delete' || ev.key === 'Backspace') && sel) {
    ev.preventDefault();
    remove(sel);
  }
}

/* ---------- toolbar and mounting ---------- */
const subs = () => ({
  socket: SOCKET_KINDS.map((k) => [k, t(KIND_NAME[k])]),
  switch: Object.entries(SWITCH_TYPES).map(([k, v]) => [k, t(v[0])]),
  light: LIGHT_SYMS.map((s) => [s, t(SYM_NAME[s])]),
});
function setTool(tl) {
  tool = tl;
  linking = false;
  root
    .querySelectorAll('[data-tool]')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === tl));
  const s = $('esub'),
    SUBS = subs();
  s.hidden = tl === 'select';
  if (tl !== 'select') {
    s.innerHTML = opt(SUBS[tl], null);
    sub = SUBS[tl][tl === 'socket' ? 1 : 0][0];
    s.value = sub;
  }
  $('ehint').textContent = `${t(
    {
      select: msg(
        'Click a symbol · drag to move · Delete removes · wheel zooms · drag empty space pans',
      ),
      socket: msg('Click near a wall to add a socket'),
      switch: msg('Click near a wall to add a switch'),
      light: msg('Click in a room to add a light'),
    }[tl],
  )} · ${t('Esc closes')}`;
  draw();
}
function mount() {
  root = document.createElement('div');
  root.id = 'elecui';
  root.hidden = true;
  const B = (id, k) => `<button type="button" id="${id}">${t(k)}</button>`;
  root.innerHTML = `<div id="etool" aria-label="${t('Electrical plan tools')}"><b>${t('Electrical plan')}</b>
    <div class="seg" role="group" aria-label="${t('Language')}"><button type="button" data-lang="ka">KA</button><button type="button" data-lang="en">EN</button></div>
    <div class="seg" role="group" aria-label="${t('Tool')}">${[
      ['select', msg('Select')],
      ['socket', msg('+ Socket')],
      ['switch', msg('+ Switch')],
      ['light', msg('+ Light')],
    ]
      .map(
        ([k, n]) =>
          `<button type="button" data-tool="${k}" aria-pressed="${k === 'select'}">${t(n)}</button>`,
      )
      .join('')}</div>
    <select id="esub" class="sel" aria-label="${t('Type to add')}" hidden></select>
    ${LAYERS.map(([k, n]) => `<label class="lay-chk"><input type="checkbox" data-layer="${k}"${layers[k] ? ' checked' : ''}> <span>${t(n)}</span></label>`).join('')}
    ${B('eundo', msg('Undo'))}${B('eredo', msg('Redo'))}${B('efit', msg('Fit'))}${B('eprint', msg('Print'))}${B('e3d', msg('3D view'))}<button type="button" id="eclose" title="Esc">${t('✕ Close')}</button>
    <span class="status" id="ehint" role="status" aria-live="polite"></span></div>
    <div id="emain"><div id="eview"><svg id="esvg" xmlns="http://www.w3.org/2000/svg"><g id="ezoom"></g></svg></div>
    <aside id="eside"><section id="esel"></section><section id="elegend"></section><section id="etitle"></section><section id="esched"></section></aside></div>`;
  document.body.append(root);
  svg = $('esvg');
  zg = $('ezoom');
  svg.addEventListener('pointerdown', onDown);
  svg.addEventListener('pointermove', onMove);
  svg.addEventListener('pointerup', onUp);
  svg.addEventListener('pointercancel', () => {
    down = null;
    endDrag(false);
  });
  svg.addEventListener('wheel', onWheel, { passive: false });
  root.querySelectorAll('[data-tool]').forEach((b) => {
    b.onclick = () => setTool(b.dataset.tool);
  });
  $('esub').onchange = (e) => {
    sub = e.target.value;
  };
  root.querySelectorAll('[data-layer]').forEach((c) => {
    c.onchange = () => {
      layers[c.dataset.layer] = c.checked;
      syncLayers();
    };
  });
  $('eundo').onclick = () => {
    undo();
    draw();
  };
  $('eredo').onclick = () => {
    redo();
    draw();
  };
  $('efit').onclick = fit;
  $('eclose').onclick = () => close();
  // ids stay off paper: the hover titles go before printing and come back after
  addEventListener('beforeprint', () => svg.querySelectorAll('title').forEach((n) => n.remove()));
  addEventListener('afterprint', draw);
  $('eprint').onclick = () => {
    sel = null;
    linking = false;
    draw();
    window.print();
  };
  $('esel').addEventListener('change', (ev) => {
    const k = ev.target.dataset?.k;
    if (k && sel) {
      const id = sel;
      ev.target.blur();
      setField(id, k, ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value);
    }
  });
  $('esel').addEventListener('click', (ev) => {
    if (ev.target.id === 'edel') remove(sel);
    else if (ev.target.id === 'elink') {
      linking = !linking;
      draw();
    }
  });
  $('e3d').onclick = () => {
    close();
    setShow3d(true);
  };
  addEventListener('keydown', onKey);
  syncLayers();
  root.classList.toggle('ka', lang === 'ka');
  markLang(root);
}
function syncLayers() {
  for (const [k] of LAYERS) svg.classList.toggle(`no-${k}`, !layers[k]);
  svg.classList.toggle('dims-on', layers.dims);
}

export function open() {
  if (state.elec) return;
  state.leaveWalk?.();
  state.leaveWardrobe?.();
  state.leaveLists?.();
  if (state.photo) setPhoto(false);
  applyCut(false);
  setMove(false);
  if (!root) mount();
  state.elec = true;
  root.hidden = false;
  document.body.classList.add('electrical');
  (pageStyle ||= Object.assign(document.createElement('style'), {
    textContent: '@page{size:A3 landscape;margin:10mm}',
  })).isConnected || document.head.append(pageStyle);
  $('electrical').setAttribute('aria-pressed', 'true');
  setHint(ELEC_HINT);
  state.elecDraw = queue;
  state.leaveElec = close;
  sel = null;
  linking = false;
  fit();
  setTool('select');
}
export function close() {
  if (!state.elec) return;
  if (drag) endDrag(false);
  state.elec = false;
  state.elecDraw = null;
  state.leaveElec = null;
  root.hidden = true;
  document.body.classList.remove('electrical');
  pageStyle?.remove();
  $('electrical').setAttribute('aria-pressed', 'false');
  resetHint();
  state.dirty = true;
}
$('electrical').onclick = () => (state.elec ? close() : open());

// test hook, like window.__walk
window.__elec = {
  open,
  close,
  get on() {
    return state.elec;
  },
  get sel() {
    return sel;
  },
  get tool() {
    return tool;
  },
  setTool: (t) => setTool(t),
  select: (id) => {
    sel = id;
    if (state.elec) draw();
    return sel;
  },
  counts: () => {
    const es = current(),
      inv = inventory(plan, es);
    return { total: inv.total, rooms: Object.fromEntries(inv.rooms.map((r) => [r.id, r])) };
  },
  add: (type, x, y, o) => place(type, x, y, o || {}, true),
  remove,
  entities: () =>
    current().map((e) => ({
      id: e.id,
      cat: e.cat,
      kind: e.kind,
      sym: e.sym,
      room: e.room,
      x: e.x,
      y: e.y,
      h: e.h,
      auto: !!e.auto,
      fixed: !!e.fixed,
    })),
  info3d,
  show3d: (on) => {
    setShow3d(on);
    return count3d();
  },
  roomOnly: (on) => {
    setRoomOnly(on);
    return count3d();
  },
  count3d,
  lang: () => lang,
  screen: (x, y) => {
    const p = svg.createSVGPoint();
    p.x = x * view.s + view.tx;
    p.y = y * view.s + view.ty;
    const q = p.matrixTransform(svg.getScreenCTM());
    return [q.x, q.y];
  },
  draw,
  view,
};
