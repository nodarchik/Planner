// Wardrobe mode: planner docked beside the 3D view (front elevation, parts, totals, A4 print); every change goes through edit(); data and rules in plan/wardrobe.js.
import { camera, controls, state, V3, world } from '../scene.js';
import { Box3 } from 'three';
import { bbox, frameSpec, plan, roomById } from '../plan/plan.js';
import { pointInPoly } from '../plan/geom.js';
import {
  BASKET_H,
  BENCH_H,
  BOARD,
  DRAWER_H,
  HOOK_H,
  MIN_W,
  RAIL_H,
  SHELF_T,
  SHOE_H,
  TRAY_H,
  findings,
  fitLast,
  fitWidths,
  inner,
  partH,
  partsList,
  runsOf,
  starter,
  stubRun,
  sumRows,
  totals,
  TOL,
} from '../plan/wardrobe.js';
import { edit, redo, setMove, undo } from './editor.js';
import { applyCut } from './toolbar.js';
import { WARDROBE_HINT, resetHint, setHint } from './hint.js';
import { setPhoto } from '../pathtracer.js';
import { rebuildItem } from '../build.js';
import { DISCLAIMER_SHORT } from '../plan/disclaimer.js';
import { itemName, msg, roomName, t } from '../i18n.js';

const $ = (id) => document.getElementById(id),
  esc = (s) =>
    String(s).replace(
      /[&<>"]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
    );
const m2 = (v) => v.toFixed(2),
  r3 = (v) => +v.toFixed(3),
  r1 = (v) => +v.toFixed(1),
  num = (v) => parseFloat(String(v).replace(',', '.')),
  snapTo = (v, g) => r3(Math.round(v / g) * g);
export const RUN_LABELS = [msg('run:East'), msg('run:North'), msg('run:West')];
const NAME = {
  shelf: msg('Shelf'),
  rail: msg('Hanging rail'),
  drawer: msg('Drawer'),
  tray: msg('Tray'),
  shoe: msg('Shoe shelf'),
  basket: msg('Basket'),
  bench: msg('Bench'),
  hooks: msg('Coat hooks'),
  divider: msg('Side panel / divider'),
  top: msg('Top board'),
};
const SIZED = ['drawer', 'tray', 'basket'],
  DEF_H = { drawer: DRAWER_H, tray: TRAY_H, basket: BASKET_H, bench: BENCH_H, hooks: HOOK_H },
  SHOE_STEP = SHOE_H + 0.12;
const PALETTE = [
  ['shelf', msg('Shelf')],
  ['rail', msg('Rail')],
  ['drawer', msg('Drawer')],
  ['tray', msg('Tray')],
  ['shoe', msg('Shoe shelf')],
  ['basket', msg('Basket')],
  ['bench', msg('Bench')],
  ['hooks', msg('Hooks')],
];
const hiddenLeaves = new Set();
let near0 = 0.05;
let hideSpec = null,
  clip = null,
  root = null,
  svg = null,
  itemId = null,
  runKey = null,
  secI = 0,
  partI = null,
  scope = 'run',
  drag = null,
  prev = null,
  scale = 0.2,
  pageStyle = null,
  lastSize = '';

const itemOf = (id) => plan.items.find((i) => i.id === id);
const bbOf = (it) => (it?.type === 'walkInCloset' ? bbox(roomById(it.room).poly) : undefined);
const ORDER = ['east', 'north', 'west'],
  runsOfItem = (it) =>
    it ? runsOf(it, bbOf(it)).sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key)) : [];
const runNow = () => {
  const it = itemOf(itemId),
    rs = runsOfItem(it);
  return rs.find((r) => r.key === runKey) || rs[0] || (it && stubRun(it, bbOf(it)));
}; // an item without sections gets a stand-in run (camera, Start interior)
const wardrobes = () =>
  plan.items.filter(
    (it) => it.type === 'wardrobe' || it.type === 'walkInCloset' || runsOfItem(it).length,
  );
const frameOf = (it, run) => (it.type === 'walkInCloset' ? run.frame : frameSpec(it));
// 3D camera looks along L (towards the wall); flipped = the run's u axis runs right to left on screen
function orient(fr) {
  const n = fr.axis === 'x' ? [0, fr.dir] : [fr.dir, 0],
    L = [-n[0], -n[1]],
    right = [-L[1], L[0]],
    u = fr.axis === 'x' ? [1, 0] : [0, 1];
  return { n, L, right, flip: u[0] * right[0] + u[1] * right[1] < 0 };
}
const roomOf = (it, run) => {
  const fr = frameOf(it, run),
    P =
      fr.axis === 'x'
        ? [fr.a0 + run.length / 2, fr.back + fr.dir * (run.depth + 0.3)]
        : [fr.back + fr.dir * (run.depth + 0.3), fr.a0 + run.length / 2];
  const room = plan.rooms.find((r) => pointInPoly(r.poly, P[0], P[1]));
  return room ? roomName(plan.meta, room) : '';
};
// door leaves standing between the camera and the run are hidden while the mode is open
function showLeaves() {
  hiddenLeaves.forEach((o) => {
    o.visible = true;
  });
  hiddenLeaves.clear();
}
function hideLeaves() {
  showLeaves();
  const s = hideSpec;
  if (!s || !state.wardrobe) return;
  const b = new Box3(),
    c = new V3();
  world.children.forEach((o) => {
    if (!o.userData.leaf || !o.visible) return;
    b.setFromObject(o).getCenter(c);
    const dx = c.x - s.mid[0],
      dz = c.z - s.mid[1],
      ahead = dx * s.n[0] + dz * s.n[1],
      lat = dx * s.right[0] + dz * s.right[1];
    if (ahead > 0.05 && ahead < s.dist + 0.1 && Math.abs(lat) < s.half) {
      o.visible = false;
      hiddenLeaves.add(o);
    }
  });
  state.dirty = true;
}
// near plane clips everything between the camera and a plane clipD in front of the run (walls, opposite units); tied to the live camera so orbiting keeps the run
function setNear() {
  if (!clip) return;
  const d = clip.pt.clone().sub(camera.position).dot(camera.getWorldDirection(clipDir)),
    near = Math.max(0.05, d - clip.d);
  if (Math.abs(near - camera.near) > 0.002) {
    camera.near = near;
    camera.updateProjectionMatrix();
    state.dirty = true;
  }
}
const clipDir = new V3(),
  freeRect = () => {
    const narrow = innerWidth < 800,
      bar = document.querySelector('.bar'),
      top = bar ? bar.getBoundingClientRect().bottom : 0,
      r = root.getBoundingClientRect();
    return narrow
      ? [0, top, innerWidth, innerHeight - r.height]
      : [0, top, innerWidth - r.width, innerHeight];
  };
const label = (it) => itemName(plan.meta, it.label || it.name || it.id);
const roomText = (id) => {
  const r = roomById(id);
  return r ? roomName(plan.meta, r) : '';
};
const runTitle = (k) => t(`run:${k[0].toUpperCase() + k.slice(1)}`);
const secName = (run, i) => run.sections[i]?.id ?? `#${i + 1}`;

/* ---------- edits (all through edit(): undo, persistence, rebuild of this item) ---------- */
function mut(fn) {
  const id = itemId,
    key = runKey,
    find = () => runsOfItem(itemOf(id)).find((r) => r.key === key);
  if (!find()) return false; // no undo step when the run is gone
  edit(
    () => {
      const r = find();
      if (r) fn(r.sections, r, itemOf(id));
    },
    { item: id },
  );
  return true;
}
const secOf = (secs, i) => (secs[i].parts ||= []);
function freshSecId(it, key) {
  const rs = runsOfItem(it),
    ids = new Set(rs.flatMap((r) => r.sections.map((s) => s.id).filter(Boolean))),
    own = rs
      .find((r) => r.key === key)
      ?.sections.map((s) => s.id)
      .find(Boolean),
    pre = (own?.match(/^\D+/) || [key[0]])[0];
  let n = 1;
  while (ids.has(pre + n)) n++;
  return pre + n;
}
// lowest free underside z (m) for a part of this type at or above `from`, null when it does not fit under the top board
function spot(run, sec, type, h, from) {
  const ext = (p) =>
      p.type === 'rail'
        ? [p.z - RAIL_H / 2, p.z + RAIL_H / 2]
        : [p.z, p.z + (p.type === 'shoe' ? SHOE_STEP : partH(p))],
    ps = (sec.parts || []).map(ext);
  const own =
    type === 'rail' ? RAIL_H : type === 'shoe' ? SHOE_STEP : type === 'shelf' ? SHELF_T : h;
  let z = from;
  for (let k = 0; k < 80; k++) {
    const lo = type === 'rail' ? z - own / 2 : z,
      hit = ps.find(([a, b]) => lo < b - 1e-6 && a < lo + own - 1e-6);
    if (!hit) break;
    z =
      type === 'rail'
        ? r3(hit[1] + own / 2)
        : type === 'shelf'
          ? r3(Math.ceil(hit[1] / 0.05 - 1e-6) * 0.05)
          : r3(hit[1]);
  }
  const top = run.height - BOARD,
    fits =
      type === 'rail'
        ? z - RAIL_H / 2 >= -1e-6 && z + RAIL_H / 2 <= top + 1e-6
        : z >= 0 && z + (type === 'shoe' ? SHOE_H : own) <= top + 1e-6;
  return fits ? r3(z) : null;
}
function addPart(type, from, h) {
  const run = runNow(),
    sec = run.sections[secI];
  if (!sec) return false;
  h ??= DEF_H[type];
  if (from === undefined) {
    const ps = sec.parts || [];
    if (type === 'shelf')
      from = Math.max(
        0.05,
        Math.ceil(
          Math.max(
            0,
            ...ps
              .filter((p) => p.type !== 'rail' && p.z < 2)
              .map((p) => p.z + (p.type === 'shoe' ? SHOE_H : partH(p))),
          ) /
            0.05 -
            1e-6,
        ) * 0.05,
      );
    else if (type === 'rail') {
      const sh = Math.min(
        Infinity,
        ...ps.filter((p) => p.type === 'shelf' && p.z >= 1.5).map((p) => p.z),
      );
      from = Math.min(2.15, sh - 0.1, run.height - BOARD - RAIL_H);
    } else from = type === 'shoe' ? 0.08 : type === 'bench' ? 0.45 : type === 'hooks' ? 1.5 : 0.04;
  }
  const z = spot(run, sec, type, h, from);
  if (z === null) {
    say(t('No free space for that part in this section'));
    return false;
  }
  partI = (sec.parts || []).length;
  mut((secs) => {
    secOf(secs, secI).push(
      type === 'rail' || type === 'shelf' || type === 'shoe' || h === DEF_H[type]
        ? { type, z }
        : { type, z, h },
    );
  });
  return true;
}
function duplicate() {
  const run = runNow(),
    p = run.sections[secI]?.parts?.[partI];
  if (!p) return false;
  const z = spot(
    run,
    run.sections[secI],
    p.type,
    partH(p),
    p.type === 'rail' ? p.z + RAIL_H : p.z + partH(p),
  );
  if (z === null) {
    say(t('No free space above for a copy'));
    return false;
  }
  partI = (run.sections[secI].parts || []).length;
  mut((secs) => {
    secOf(secs, secI).push({ ...structuredClone(p), z });
  });
  return true;
}
function remove() {
  if (partI === null || !runNow().sections[secI]?.parts?.[partI]) return false;
  const k = partI,
    si = secI;
  partI = null;
  mut((secs) => {
    secs[si].parts.splice(k, 1);
  });
  return true;
}
function clampZ(run, p, z) {
  const lo = p.type === 'rail' ? RAIL_H / 2 : 0,
    hi = run.height - BOARD - (p.type === 'rail' ? RAIL_H / 2 : partH(p));
  return r3(Math.min(Math.max(z, lo), Math.max(lo, hi)));
}
function commitMove(si, pi, z) {
  const run = runNow(),
    p = run?.sections[si]?.parts?.[pi];
  if (!p) return false;
  const nz = clampZ(run, p, z);
  if (nz === p.z) return false;
  return mut((secs) => {
    secs[si].parts[pi].z = nz;
  });
}
function setSplit(v) {
  const it = itemOf(itemId);
  if (it?.type !== 'wardrobe') return sync();
  const nv = v > 0 ? r3(Math.min(Math.max(v, 0.3), (it.height ?? 2.6) - 0.3)) : null;
  if ((it.doorSplit ?? null) === nv) return sync();
  mut((s, r, item) => {
    if (nv === null) delete item.doorSplit;
    else item.doorSplit = nv;
  });
}
function toggleSideOpen(on) {
  const run = runNow(),
    si = secI;
  if (itemOf(itemId)?.type !== 'wardrobe' || !run.sections[si]) return sync();
  mut((secs) => {
    if (on) secs[si].sideOpen = true;
    else delete secs[si].sideOpen;
  });
}
function toggleOpen(on) {
  if (itemOf(itemId)?.type !== 'wardrobe' || !runNow().sections[secI]) return sync();
  const si = secI;
  mut((secs) => {
    if (on) secs[si].open = true;
    else delete secs[si].open;
  });
}
// creates the default interior of an item without sections (one undoable edit)
function startInterior() {
  const id = itemId,
    it = itemOf(id),
    p = it && starter(it, bbOf(it));
  if (!p) return false;
  edit(
    () => {
      Object.assign(itemOf(id), structuredClone(p));
    },
    { item: id },
  );
  secI = 0;
  partI = null;
  sync();
  return true;
}
function setField(k, v) {
  if (!state.wardrobe) return;
  if (k === 'split') return setSplit(v);
  if (!(v > 0 || (k === 'z' && v >= 0))) return sync();
  const si = secI,
    pi = partI,
    run = runNow();
  if (k === 'z' && pi !== null) {
    if (!commitMove(si, pi, v)) sync();
  } else if (k === 'h' && pi !== null) {
    const p = run.sections[si].parts[pi],
      nh = r3(Math.min(Math.max(v, 0.02), run.height - BOARD - p.z));
    if (nh === partH(p)) return sync();
    mut((secs) => {
      secs[si].parts[pi].h = nh;
    });
  } else if (k === 'w') setW(v);
  else if (k === 'depth' || k === 'height') {
    const it = itemOf(itemId);
    if (it.type !== 'walkInCloset') return sync();
    const nv = r3(k === 'depth' ? Math.min(Math.max(v, 0.1), 0.5) : Math.min(Math.max(v, 1), 2.8)),
      key = runKey,
      bb = bbOf(it);
    if (nv === run[k]) return sync();
    if (k === 'depth' && key === 'north') {
      const copy = structuredClone(it);
      copy.sides.north.depth = nv;
      if (runsOf(copy, bb).some((r) => r.key !== 'north' && fitLast(r) === null)) {
        say(t('That depth would make the east or west run too short'));
        return sync();
      }
    } // the north depth sets the east and west lengths
    mut(() => {
      it.sides[key][k] = nv;
      if (k === 'depth' && key === 'north')
        runsOf(it, bb).forEach((r) => {
          if (r.key !== 'north' && r.sections.length)
            r.sections[r.sections.length - 1].w = fitLast(r);
        });
    });
  }
}
function setW(v) {
  const run = runNow(),
    n = run.sections.length,
    i = secI;
  if (n < 2 || !(v > 0)) return sync();
  const j = i < n - 1 ? i + 1 : i - 1,
    a = run.sections[i].w,
    b = run.sections[j].w,
    w = r3(Math.min(Math.max(v, MIN_W), a + b - MIN_W));
  if (w === r3(a)) return sync();
  mut((secs) => {
    secs[i].w = w;
    secs[j].w = r3(a + b - w);
  });
}
function commitDiv(i, dx) {
  const run = runNow(),
    A = run?.sections[i],
    B = run?.sections[i + 1];
  if (!A || !B) return false;
  const d = Math.min(Math.max(snapTo(dx, 0.01), MIN_W - A.w), B.w - MIN_W),
    wa = r3(A.w + d),
    wb = r3(B.w - d);
  if (wa === r3(A.w)) return false;
  return mut((secs) => {
    secs[i].w = wa;
    secs[i + 1].w = wb;
  });
}
function fit() {
  const run = runNow(),
    w = run && fitWidths(run);
  if (!w) {
    say(t('Widths cannot be fitted: a section would be under 0.30'));
    return false;
  }
  return mut((secs) => {
    secs.forEach((s, i) => {
      s.w = w[i];
    });
  });
}
function split() {
  const run = runNow(),
    s = run.sections[secI];
  if (!s || s.w / 2 < MIN_W - 1e-9) return false;
  const i = secI,
    id = freshSecId(itemOf(itemId), runKey),
    half = r3(s.w / 2);
  mut((secs) => {
    const a = secs[i],
      b = { ...structuredClone(a), id, w: r3(a.w - half) };
    a.w = half;
    secs.splice(i + 1, 0, b);
  });
  return true;
}
function merge() {
  const run = runNow(),
    i = secI;
  if (i >= run.sections.length - 1) return false;
  partI = null;
  mut((secs) => {
    secs[i].w = r3(secs[i].w + secs[i + 1].w);
    secs.splice(i + 1, 1);
  });
  return true;
}
function copyAll() {
  const run = runNow(),
    i = secI;
  if (run.sections.length < 2) return false;
  partI = null;
  mut((secs) => {
    secs.forEach((s, k) => {
      if (k !== i) s.parts = structuredClone(secs[i].parts || []);
    });
  });
  return true;
}

/* ---------- selection, wardrobe and run choice, camera ---------- */
function use(id, key) {
  const it = itemOf(id),
    rs = runsOfItem(it);
  if (!it || !wardrobes().includes(it)) return false;
  const was = state.wardrobeOpen,
    next = it.type === 'wardrobe' ? id : null;
  itemId = id;
  runKey = (rs.find((r) => r.key === key) || rs[0] || stubRun(it, bbOf(it)) || { key: 'main' }).key;
  secI = 0;
  partI = null;
  prev = null;
  if (was !== next) {
    state.wardrobeOpen = next;
    if (was && was !== id) rebuildItem(was);
    if (next) rebuildItem(next);
  }
  aim();
  sync();
  return true;
}
function aim(still) {
  const it = itemOf(itemId),
    run = runNow(),
    fr = it && run && frameOf(it, run);
  if (!fr || !root) return;
  const { n, L } = orient(fr),
    P = (u, d) =>
      fr.axis === 'x' ? [fr.a0 + u, fr.back + fr.dir * d] : [fr.back + fr.dir * d, fr.a0 + u],
    front = P(run.length / 2, run.depth);
  let free = 0;
  while (
    free < 6 &&
    plan.rooms.some((r) =>
      pointInPoly(r.poly, front[0] + n[0] * (free + 0.05), front[1] + n[1] * (free + 0.05)),
    )
  )
    free += 0.05;
  const th = Math.tan(((state.fovNow ? state.fovNow() : 62) * Math.PI) / 360),
    tw = th * camera.aspect,
    narrow = innerWidth < 800,
    pr = root.getBoundingClientRect();
  const bar = document.querySelector('.bar'),
    topF = bar ? bar.getBoundingClientRect().bottom / innerHeight : 0,
    fx = narrow ? 1 : 1 - pr.width / innerWidth,
    bot = narrow ? 1 - pr.height / innerHeight : 1,
    fy = bot - topF;
  const need = Math.max(
      ((run.height / 2) * 1.12) / (fy * th),
      ((run.length / 2) * 1.12) / (fx * tw),
    ),
    dist = Math.max(0.8, need),
    clipD = Math.max(0.1, Math.min(free - 0.05, 0.9));
  camera.setViewOffset(
    innerWidth,
    innerHeight,
    (0.5 - fx / 2) * innerWidth,
    (0.5 - (topF + bot) / 2) * innerHeight,
    innerWidth,
    innerHeight,
  ); // run appears centred in the part of the view the panel leaves free
  const y = run.height / 2,
    cam = [front[0] + n[0] * dist, front[1] + n[1] * dist],
    tgt = [cam[0] + L[0] * (dist + run.depth / 2), cam[1] + L[1] * (dist + run.depth / 2)];
  const to = { p: new V3(cam[0], y, cam[1]), t: new V3(tgt[0], y, tgt[1]) };
  hideSpec = {
    front,
    n,
    right: [-L[1], L[0]],
    mid: P(run.length / 2, run.depth),
    half: run.length / 2 + 0.4,
    dist: clipD,
  };
  hideLeaves();
  clip = {
    pt: new V3(front[0], y, front[1]),
    d: clipD,
    run: { P, length: run.length, depth: run.depth, height: run.height },
  };
  setNear();
  if (still) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    camera.position.copy(to.p);
    controls.target.copy(to.t);
    controls.update();
    state.anim = null;
    state.dirty = true;
    return;
  }
  state.anim = {
    from: { p: camera.position.clone(), t: controls.target.clone() },
    to,
    t0: performance.now(),
  };
}
function select(si, pi = null) {
  secI = Math.max(0, Math.min(si, (runNow()?.sections.length || 1) - 1));
  partI = pi;
  sync();
}
const say = (text) => {
  const e = $('wrSay');
  if (e) {
    e.textContent = text;
    clearTimeout(say.t);
    say.t = setTimeout(() => {
      e.textContent = '';
    }, 3500);
  }
};

/* ---------- the elevation (SVG, 1 unit = 1 mm; o: cw, ch box in px, fs text px, flip, sel, finds, print, id) ---------- */
function elevation(run, o) {
  const len = run.length * 1000,
    H = run.height * 1000,
    n = run.sections.length,
    flip = !!o.flip,
    fs = o.fs;
  let sc = o.sc || 0.1,
    U = fs / sc;
  for (let k = 0; k < (o.sc ? 0 : 6); k++) {
    U = fs / sc;
    sc = Math.min(o.cw / (len + 9.4 * U), o.ch / (H + 6.6 * U));
  }
  U = fs / sc;
  const X = (u) => (flip ? len - u : u),
    Y = (z) => H - z,
    rect = (u1, u2, z1, z2, cls, x = '') =>
      `<rect class="${cls}" ${x} x="${r1(Math.min(X(u1), X(u2)))}" y="${r1(Y(z2))}" width="${r1(Math.abs(u2 - u1))}" height="${r1(z2 - z1)}"/>`;
  const vw = len + 9.4 * U,
    vh = H + 6.6 * U,
    x0 = -5.6 * U,
    y0 = -5 * U,
    pid = `wrH${o.id}`,
    bid = `wrB${o.id}`,
    cum = [0];
  run.sections.forEach((s) => cum.push(cum[cum.length - 1] + s.w * 1000));
  const T = (x, y, s, cls = '', a = '') =>
    `<text class="${cls}" x="${r1(x)}" y="${r1(y)}" ${a}>${s}</text>`;
  const tick = (x, y) => `M${r1(x)},${r1(y - 0.35 * U)}V${r1(y + 0.35 * U)}`,
    vt = (x, y) => `M${r1(x - 0.35 * U)},${r1(y)}H${r1(x + 0.35 * U)}`;
  const bgs = [],
    vis = [],
    hits = [],
    dim = [],
    free = [];
  run.sections.forEach((s, i) => {
    const [lo, hi] = inner(run, i).map((v) => v * 1000),
      a = X(lo),
      b = X(hi),
      xl = Math.min(a, b),
      xr = Math.max(a, b),
      w = xr - xl,
      parts = s.parts || [],
      on = o.sel && o.sel.sec === i,
      mid = (xl + xr) / 2,
      wide = w * sc >= 3.4 * fs;
    bgs.push(
      `<rect class="wr-sec${on ? ' on' : ''}${s.open ? ' open' : ''}" data-k="sec" data-s="${i}" x="${r1(xl)}" y="${BOARD * 1000}" width="${r1(w)}" height="${r1(H - BOARD * 1000)}"/>`,
    );
    const ext = (p) =>
      p.type === 'rail'
        ? [p.z * 1000 - RAIL_H * 500, p.z * 1000 + RAIL_H * 500]
        : [p.z * 1000, (p.z + (p.type === 'shoe' ? SHOE_H : partH(p))) * 1000];
    parts.forEach((p, j) => {
      const z = p.z * 1000,
        [z1, z2] = ext(p),
        isel = on && o.sel.part === j,
        cls = `wr-p wr-${esc(p.type)}${isel ? ' sel' : ''}`;
      if (p.type === 'shelf')
        vis.push(
          `<rect class="${cls}" x="${r1(xl)}" y="${r1(Y(z2))}" width="${r1(w)}" height="${r1(Math.max(z2 - z1, 1.5 / sc))}"/>`,
        );
      else if (p.type === 'rail') {
        const below = Math.max(
          0,
          ...parts
            .filter((q) => q.type !== 'rail' && q.z < p.z)
            .map((q) => (q.z + partH(q)) * 1000),
        );
        vis.push(
          `<rect class="wr-hang" x="${r1(xl)}" y="${r1(Y(z))}" width="${r1(w)}" height="${r1(Math.max(0, z - below))}" fill="url(#${pid})"/><line class="${cls}" x1="${r1(xl + 0.3 * U)}" x2="${r1(xr - 0.3 * U)}" y1="${r1(Y(z))}" y2="${r1(Y(z))}"/>`,
        );
        let h = '';
        for (let x = xl + 1.2 * U; x < xr - 0.8 * U; x += 1.5 * U)
          h += `M${r1(x - 0.6 * U)},${r1(Y(z) + 1.5 * U)}L${r1(x)},${r1(Y(z) + 0.35 * U)}L${r1(x + 0.6 * U)},${r1(Y(z) + 1.5 * U)}Z`;
        vis.push(`<path class="wr-hanger" d="${h}"/>`);
      } else if (p.type === 'drawer')
        vis.push(
          `<rect class="${cls}" x="${r1(xl)}" y="${r1(Y(z2))}" width="${r1(w)}" height="${r1(z2 - z1)}"/><line class="wr-pull" x1="${r1(mid - Math.min(w * 0.18, 90))}" x2="${r1(mid + Math.min(w * 0.18, 90))}" y1="${r1(Y(z2 - (z2 - z1) * 0.3))}" y2="${r1(Y(z2 - (z2 - z1) * 0.3))}"/>`,
        );
      else if (p.type === 'tray')
        vis.push(
          `<path class="${cls}" d="M${r1(xl + 8)},${r1(Y(z2))}V${r1(Y(z1))}H${r1(xr - 8)}V${r1(Y(z2))}"/><line class="wr-dash" x1="${r1(xl + 8)}" x2="${r1(xr - 8)}" y1="${r1(Y(z2))}" y2="${r1(Y(z2))}"/>`,
        );
      else if (p.type === 'shoe')
        vis.push(
          `<path class="${cls}" d="M${r1(xl)},${r1(Y(z1))}L${r1(xr)},${r1(Y(z1 + 45))}M${r1(xr)},${r1(Y(z1 + 45))}V${r1(Y(z1 + 95))}"/>`,
        );
      else if (p.type === 'bench')
        vis.push(
          `<rect class="${cls}" x="${r1(xl)}" y="${r1(Y(z2))}" width="${r1(w)}" height="${r1(z2 - z1)}"/><rect class="wr-cush" x="${r1(xl + 8)}" y="${r1(Y(z2 + 460))}" width="${r1(w - 16)}" height="400" rx="${r1(0.5 * U)}"/>`,
        );
      else if (p.type === 'hooks') {
        const c = Math.max(1, Math.round((w / 1000 - 0.1) / 0.15));
        let h = '';
        for (let k = 0; k < c; k++)
          h += `<circle class="wr-hook" cx="${r1(mid + (k - (c - 1) / 2) * 145)}" cy="${r1(Y(z + 10))}" r="${r1(0.45 * U)}"/>`;
        vis.push(`<g class="${cls}">${h}</g>`);
      } else if (p.type === 'basket')
        vis.push(
          `<rect class="${cls}" x="${r1(xl)}" y="${r1(Y(z2))}" width="${r1(w)}" height="${r1(z2 - z1)}" fill="url(#${bid})"/>`,
        );
      if (isel || o.finds.some((f) => f.section === i && f.part === j)) {
        const bad = o.finds.some((f) => f.section === i && f.part === j),
          q = 3 / sc;
        vis.push(
          `<rect class="${bad ? 'wr-bad' : 'wr-selbox'}" x="${r1(xl - q)}" y="${r1(Y(z2) - q)}" width="${r1(w + 2 * q)}" height="${r1(z2 - z1 + 2 * q)}"/>`,
        );
      }
      if (o.print && wide) {
        const at = m2(p.z),
          c = 'wr-pz';
        vis.push(
          p.type === 'rail'
            ? T(xl + 0.5 * U, Y(z) - 0.35 * U, at, c)
            : p.type === 'shelf' || p.type === 'shoe'
              ? T(xr - 0.4 * U, Y(z2) - 0.25 * U, at, c, 'text-anchor="end"')
              : T(mid, Y((z1 + z2) / 2) + 0.3 * U, at, c, 'text-anchor="middle"'),
        );
      }
      if (!o.print) {
        const hh = Math.max(z2 - z1, 12 / sc),
          cz = (z1 + z2) / 2;
        hits.push(
          `<rect class="wr-hit" data-k="part" data-s="${i}" data-p="${j}" x="${r1(xl)}" y="${r1(Y(cz + hh / 2))}" width="${r1(w)}" height="${r1(hh)}"/>`,
        );
      }
    });
    if (o.finds.some((f) => f.section === i && f.part === undefined))
      vis.push(
        `<rect class="wr-bad" x="${r1(xl)}" y="${BOARD * 1000}" width="${r1(w)}" height="${r1(H - BOARD * 1000)}"/>`,
      );
    if (on && !o.print && wide) {
      const iv = parts.map(ext).sort((p, q) => p[0] - q[0]);
      let c = 0;
      const gap = (g0, g1) => {
        if (g1 - g0 > 20 && (g1 - g0) * sc >= 1.5 * fs)
          free.push(
            T(
              mid,
              Y((g0 + g1) / 2) + 0.3 * U,
              m2((g1 - g0) / 1000),
              'wr-free',
              'text-anchor="middle"',
            ),
          );
      };
      for (const [a0, b0] of iv) {
        if (a0 > c) gap(c, a0);
        c = Math.max(c, b0);
      }
      gap(c, H - BOARD * 1000);
    }
    if (s.open && wide)
      vis.push(
        T(
          mid,
          Y(Math.min(1250, (run.split ?? run.height) * 1000 - 300)),
          t('open bay'),
          'wr-openlbl',
          'text-anchor="middle"',
        ),
      );
    const wk = w * sc >= 3.4 * fs ? 1 : w * sc >= 2.5 * fs ? 0.8 : 0,
      ua = cum[i],
      ub = cum[i + 1],
      xa = X(ua),
      xb = X(ub);
    dim.push(
      `<path class="wr-d" d="M${r1(xa)},${r1(-1.2 * U)}H${r1(xb)}${tick(xa, -1.2 * U)}${tick(xb, -1.2 * U)}"/>`,
    );
    if (wk)
      dim.push(
        T(
          (xa + xb) / 2,
          -1.5 * U,
          m2(s.w),
          `wr-dt${on ? ' on' : ''}`,
          `text-anchor="middle"${wk < 1 ? ` style="font-size:${wk}em"` : ''}`,
        ),
      );
  });
  const zs = (s) => (s?.sideOpen ? (run.split ?? run.height) * 1000 : 0);
  vis.push(
    rect(0, 25, zs(run.sections[0]), H, 'wr-panel'),
    rect(len - 25, len, zs(run.sections[n - 1]), H, 'wr-panel'),
    rect(0, len, H - 25, H, 'wr-panel'),
  );
  for (let i = 1; i < n; i++) vis.push(rect(cum[i] - 12.5, cum[i] + 12.5, 0, H, 'wr-panel'));
  if (run.split != null)
    vis.push(
      `<line class="wr-split" x1="0" x2="${len}" y1="${r1(Y(run.split * 1000))}" y2="${r1(Y(run.split * 1000))}"/>`,
      T(
        len - 0.6 * U,
        Y(run.split * 1000) - 0.4 * U,
        t('door split {0}', m2(run.split)),
        'wr-openlbl',
        'text-anchor="end"',
      ),
    );
  const hdl = [],
    hw = Math.max(6 / sc, 12.5);
  if (!o.print)
    for (let i = 1; i < n; i++) {
      const x = X(cum[i]);
      hdl.push(
        `<rect class="wr-hdl" data-k="div" data-i="${i - 1}" x="${r1(x - hw)}" y="0" width="${r1(2 * hw)}" height="${r1(H)}"/><rect class="wr-grip" x="${r1(x - 0.3 * U)}" y="${r1(H / 2 - 1.3 * U)}" width="${r1(0.6 * U)}" height="${r1(2.6 * U)}" rx="${r1(0.3 * U)}"/>`,
      );
    }
  // total length and height, floor
  dim.push(
    `<path class="wr-d" d="M${r1(X(0))},${r1(-3.6 * U)}H${r1(X(len))}${tick(0, -3.6 * U)}${tick(len, -3.6 * U)}M${r1(X(0))},${r1(-3.9 * U)}V0M${r1(X(len))},${r1(-3.9 * U)}V0"/>`,
    T(len / 2, -3.9 * U, m2(run.length), 'wr-dt tot', 'text-anchor="middle"'),
  );
  dim.push(
    `<path class="wr-d" d="M${r1(len + 2 * U)},0V${r1(H)}${vt(len + 2 * U, 0)}${vt(len + 2 * U, H)}M${r1(len)},0H${r1(len + 2.4 * U)}"/>`,
    T(
      len + 3.3 * U,
      H / 2,
      m2(run.height),
      'wr-dt tot',
      `text-anchor="middle" transform="rotate(-90 ${r1(len + 3.3 * U)} ${r1(H / 2)})"`,
    ),
  );
  const p = o.sel && run.sections[o.sel.sec]?.parts?.[o.sel.part];
  if (p && !o.print) {
    const z = p.z * 1000,
      [lo, hi] = inner(run, o.sel.sec).map((v) => v * 1000),
      xl = Math.min(X(lo), X(hi));
    dim.push(
      `<path class="wr-d sel" d="M${r1(xl)},${r1(Y(z))}H${r1(-1.4 * U)}M${r1(-1.4 * U)},${r1(H)}V${r1(Y(z))}${vt(-1.4 * U, H)}${vt(-1.4 * U, Y(z))}"/>`,
      T(-1.9 * U, Y(z) - 0.3 * U, m2(p.z), 'wr-dt on', 'text-anchor="end"'),
    );
  }
  const floor = `<rect class="wr-floorh" x="${r1(-1 * U)}" y="${H}" width="${r1(len + 2 * U)}" height="${r1(0.7 * U)}" fill="url(#${pid})"/><line class="wr-floor" x1="${r1(-1 * U)}" x2="${r1(len + 1 * U)}" y1="${H}" y2="${H}"/>`;
  const defs = `<defs><pattern id="${pid}" width="${r1(0.7 * U)}" height="${r1(0.7 * U)}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${r1(0.7 * U)}" class="wr-hl"/></pattern><pattern id="${bid}" width="${r1(0.7 * U)}" height="${r1(0.7 * U)}" patternUnits="userSpaceOnUse"><path d="M0,0H${r1(0.7 * U)}M0,0V${r1(0.7 * U)}" class="wr-hl"/></pattern></defs>`;
  const body = `${defs}${bgs.join('')}<g class="v">${floor}${vis.join('')}${free.join('')}${dim.join('')}</g>${hits.join('')}${hdl.join('')}${o.finds.some((f) => f.section === undefined) ? `<rect class="wr-bad v" x="0" y="0" width="${len}" height="${H}"/>` : ''}`;
  return {
    html: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r1(x0)} ${r1(y0)} ${r1(vw)} ${r1(vh)}" width="${r1(vw * sc)}" height="${r1(vh * sc)}" style="font-size:${r1(U)}px" role="img" aria-label="${t('Front view, {0} by {1} m', m2(run.length), m2(run.height))}">${body}</svg>`,
    sc,
  };
}

/* ---------- panel ---------- */
const allFinds = () => {
  const it = itemOf(itemId);
  return it ? findings(it, bbOf(it)) : [];
};
function finds() {
  const run = runNow();
  return run ? allFinds().filter((f) => f.run === run.key) : [];
}
function model() {
  const run = runNow(),
    secs = run.sections.map((s) => ({ ...s, parts: (s.parts || []).map((p) => ({ ...p })) }));
  if (prev?.kind === 'part' && secs[prev.sec]?.parts[prev.idx])
    secs[prev.sec].parts[prev.idx].z = prev.z;
  if (prev?.kind === 'div' && secs[prev.i] && secs[prev.i + 1]) {
    secs[prev.i].w = prev.a;
    secs[prev.i + 1].w = prev.b;
  }
  return { ...run, sections: secs };
}
function drawSvg() {
  const box = $('wrDraw'),
    run = runNow(),
    it = itemOf(itemId);
  if (!box || !run) return;
  const cw = box.clientWidth - 16,
    ch = box.clientHeight - 12;
  if (cw < 50 || ch < 50) return;
  const e = elevation(model(), {
    cw,
    ch,
    fs: 11,
    flip: orient(frameOf(it, run)).flip,
    sel: { sec: secI, part: partI },
    finds: finds(),
    id: 'S',
  });
  scale = e.sc;
  box.innerHTML = e.html;
}
const fieldVal = (id, v) => {
  const el = $(id);
  if (el && document.activeElement !== el) el.value = v === null ? '' : m2(v);
};
function syncItems(it, rs) {
  const sel = $('wrItem'),
    want = wardrobes(),
    rm = (w) => {
      const r = runsOfItem(w)[0] || stubRun(w, bbOf(w));
      return w.room ? roomText(w.room) : r && roomOf(w, r);
    };
  if (sel.options.length !== want.length || want.some((w, i) => sel.options[i].value !== w.id))
    sel.innerHTML = want
      .map(
        (w) =>
          `<option value="${esc(w.id)}">${esc(label(w))}${rm(w) ? ' · ' + esc(rm(w)) : ''}</option>`,
      )
      .join('');
  sel.value = it.id;
  const tabs = $('wrRuns');
  tabs.hidden = rs.length < 2;
  tabs.innerHTML = rs
    .map(
      (r) =>
        `<button type="button" data-run="${r.key}" aria-pressed="${r.key === runKey}">${runTitle(r.key)}</button>`,
    )
    .join('');
}
function sync() {
  if (!state.wardrobe) return;
  hideLeaves();
  const it = itemOf(itemId);
  if (!it || !wardrobes().includes(it)) {
    const w = wardrobes()[0];
    if (!w) return close();
    use(w.id);
    return;
  }
  const rs = runsOfItem(it),
    run = runNow(),
    none = !rs.length;
  runKey = run.key;
  root.classList.toggle('wr-none', none);
  $('wrEmpty').hidden = !none;
  $('wrPrint').disabled = none;
  if (none) {
    $('wrDraw').innerHTML = '';
    $('wrFind').innerHTML = '';
    $('wrFit').hidden = true;
    syncItems(it, rs);
    return;
  }
  if (!run.sections.length) {
    $('wrDraw').innerHTML = '';
    $('wrFind').innerHTML = `<li class="error">${t('This run has no sections')}</li>`;
    $('wrFit').hidden = true;
    return;
  }
  secI = Math.max(0, Math.min(secI, run.sections.length - 1));
  const part = Number.isInteger(partI) ? run.sections[secI].parts?.[partI] : null;
  if (!part) partI = null;
  syncItems(it, rs);
  const n = run.sections.length,
    cl = it.type === 'walkInCloset',
    p = part || null;
  $('wrPart')
    .querySelectorAll('input,button')
    .forEach((b) => {
      b.disabled = !p;
    });
  $('wrHRow').hidden = !p || !SIZED.includes(p.type);
  fieldVal('wrZ', p ? p.z : null);
  fieldVal('wrH', p && SIZED.includes(p.type) ? partH(p) : null);
  $('wrPartName').textContent = p
    ? t('{0} · section {1}', t(NAME[p.type]), secName(run, secI))
    : t('No part selected');
  const hinged = it.type === 'wardrobe';
  $('wrOpen').checked = !!run.sections[secI].open;
  $('wrOpen').disabled = !hinged;
  const edge = secI === 0 || secI === n - 1;
  $('wrSideRow').hidden = !hinged || !edge;
  $('wrSide').checked = !!run.sections[secI].sideOpen;
  $('wrOpenRow').hidden = !hinged;
  $('wrSplitRow').hidden = !hinged;
  fieldVal('wrSplitZ', hinged ? (it.doorSplit ?? null) : null);
  fieldVal('wrW', run.sections[secI].w);
  $('wrW').disabled = n < 2;
  $('wrSplit').disabled = run.sections[secI].w / 2 < MIN_W - 1e-9;
  $('wrMerge').disabled = secI >= n - 1;
  $('wrCopyAll').disabled = n < 2;
  $('wrSecName').textContent = t('Section {0} of {1}', secName(run, secI), n);
  fieldVal('wrDepth', cl ? run.depth : it.depth);
  fieldVal('wrHeight', run.height);
  $('wrDepth').disabled = $('wrHeight').disabled = !cl;
  $('wrDepth').title = cl
    ? t('Run depth, 0.50 m at most')
    : t('Depth of the wardrobe item (set in Edit plan)');
  $('wrHeight').title = cl ? '' : t('Height of the wardrobe item (set in Edit plan)');
  drawSvg();
  const fl = allFinds(),
    runOf = (k) => rs.find((r) => r.key === k) || run;
  $('wrFind').innerHTML = fl.length
    ? fl
        .map(
          (f, k) =>
            `<li class="${f.level}" data-f="${k}">${esc((rs.length > 1 ? t('{0} run', runTitle(f.run)) + ' · ' : '') + (f.section === undefined ? t('Run') : t('Section {0}', secName(runOf(f.run), f.section))))}: ${esc(f.text)}</li>`,
        )
        .join('')
    : `<li class="ok">${t('No findings')}</li>`;
  $('wrFind').fl = fl;
  $('wrFit').hidden = Math.abs(run.sections.reduce((p, s) => p + s.w, 0) - run.length) <= TOL;
  const rows =
      scope === 'run' && rs.length > 1
        ? partsList(it, bbOf(it)).filter((r) => r.run === run.key)
        : partsList(it, bbOf(it)),
    tot = totals(
      scope === 'run' && rs.length > 1 ? { ...it, sides: { [run.key]: it.sides[run.key] } } : it,
      bbOf(it),
    );
  $('wrScope').hidden = rs.length < 2;
  $('wrScope')
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.scope === scope));
  $('wrTot').innerHTML = totCells(tot);
  $('wrRows').innerHTML = `<thead>${partsHead()}</thead><tbody>${sumRows(rows)
    .map(
      (r) =>
        `<tr><td>${esc(t(NAME[r.type] || r.type))}</td><td>${rowSize(r)}</td><td>${r.count}</td></tr>`,
    )
    .join('')}</tbody>`;
}
const partsHead = () =>
  `<tr><th>${t('Part')}</th><th>${t('W × D × H, m')}</th><th>${t('Count')}</th></tr>`;
const totCells = (sum) =>
  [
    [t('Hanging'), t('{0} m', m2(sum.hangingM))],
    [t('Shelves'), t('{0} m', m2(sum.shelfM))],
    [t('Drawers'), sum.drawers],
    [t('Trays'), sum.trays],
    [t('Baskets'), sum.baskets],
    [t('Shoe pairs'), sum.shoePairs],
    ...(sum.benches ? [[t('Benches'), sum.benches]] : []),
    ...(sum.hooks ? [[t('Hook rails'), sum.hooks]] : []),
  ]
    .map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`)
    .join('');
const rowSize = (r) =>
  r.type === 'rail' || r.type === 'hooks'
    ? t('length {0}', m2(r.w))
    : `${m2(r.w)} × ${m2(r.d)} × ${m2(r.h)}`;
const listText = () => {
  const it = itemOf(itemId),
    rs = runsOfItem(it),
    run = runNow(),
    rows = sumRows(
      scope === 'run' && rs.length > 1
        ? partsList(it, bbOf(it)).filter((r) => r.run === run.key)
        : partsList(it, bbOf(it)),
    );
  return [
    [t('Part'), t('W'), t('D'), t('H'), t('Count')].join('\t'),
    ...rows.map(
      (r) =>
        `${t(NAME[r.type] || r.type)}\t${m2(r.w)}\t${r.type === 'rail' || r.type === 'hooks' ? '' : m2(r.d)}\t${r.type === 'rail' || r.type === 'hooks' ? '' : m2(r.h)}\t${r.count}`,
    ),
  ].join('\n');
};
async function copyList() {
  const text = listText();
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch (e) {
    const area = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(area);
    area.select();
    try {
      ok = document.execCommand('copy');
    } catch (e2) {}
    area.remove();
  }
  say(ok ? t('List copied') : t('Could not copy'));
  return text;
}

/* ---------- pointer drags ---------- */
function down(ev) {
  if (ev.button || drag) return;
  const hit = ev.target.closest?.('[data-k]'),
    run = runNow();
  if (!hit || !run) return;
  const k = hit.dataset.k;
  if (k === 'sec') {
    select(+hit.dataset.s);
    return;
  }
  if (k === 'part') {
    const si = +hit.dataset.s,
      pi = +hit.dataset.p;
    if (!run.sections[si]?.parts?.[pi]) return;
    secI = si;
    partI = pi;
    drag = {
      kind: 'part',
      sec: si,
      idx: pi,
      z0: run.sections[si].parts[pi].z,
      y0: ev.clientY,
      moved: false,
      id: ev.pointerId,
    };
  } else if (run.sections[+hit.dataset.i + 1])
    drag = {
      kind: 'div',
      i: +hit.dataset.i,
      x0: ev.clientX,
      a0: run.sections[+hit.dataset.i].w,
      b0: run.sections[+hit.dataset.i + 1].w,
      moved: false,
      id: ev.pointerId,
    };
  if (!drag) return;
  svg.setPointerCapture?.(ev.pointerId);
  sync();
}
function move(ev) {
  if (!drag || ev.pointerId !== drag.id) return;
  const run = runNow(),
    it = itemOf(itemId);
  if (
    !run ||
    !run.sections[drag.sec ?? drag.i] ||
    (drag.kind === 'part' ? !run.sections[drag.sec].parts?.[drag.idx] : !run.sections[drag.i + 1])
  )
    return up(null, true);
  const flip = orient(frameOf(it, run)).flip;
  if (drag.kind === 'part') {
    // a drag under 2 cm keeps the value
    const dz = -(ev.clientY - drag.y0) / scale / 1000;
    if (!drag.moved && Math.abs(ev.clientY - drag.y0) < 3) return;
    drag.moved = true;
    const p = run.sections[drag.sec].parts[drag.idx],
      z =
        !ev.altKey && Math.abs(dz) < 0.02
          ? drag.z0
          : clampZ(run, p, snapTo(drag.z0 + dz, ev.altKey ? 0.01 : 0.05));
    prev = { kind: 'part', sec: drag.sec, idx: drag.idx, z };
    fieldVal('wrZ', z);
  } else {
    const dx = ((ev.clientX - drag.x0) / scale / 1000) * (flip ? -1 : 1);
    if (!drag.moved && Math.abs(ev.clientX - drag.x0) < 3) return;
    drag.moved = true;
    const d = Math.min(Math.max(snapTo(dx, 0.01), MIN_W - drag.a0), drag.b0 - MIN_W);
    prev = { kind: 'div', i: drag.i, a: r3(drag.a0 + d), b: r3(drag.b0 - d) };
  }
  drawSvg();
}
function up(ev, cancel) {
  if (!drag || (ev && ev.pointerId !== drag.id)) return;
  const d = drag,
    p = prev;
  drag = null;
  prev = null;
  try {
    svg.releasePointerCapture?.(d.id);
  } catch (e) {}
  let done = false;
  if (!cancel && d.moved && p)
    done = p.kind === 'part' ? commitMove(p.sec, p.idx, p.z) : commitDiv(p.i, p.a - d.a0);
  if (!done) sync();
}
function onKey(ev) {
  if (!state.wardrobe || ev.isComposing) return;
  const inField = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '');
  if (ev.key === 'Escape') {
    if (
      ev.keyCode === 229 ||
      document.querySelector('dialog:modal') ||
      (/INPUT|SELECT|TEXTAREA/.test(ev.target?.tagName || '') && !root.contains(ev.target))
    )
      return;
    ev.preventDefault();
    ev.stopPropagation();
    if (drag) up(null, true);
    else close();
    return;
  }
  if ((ev.key === 'Delete' || ev.key === 'Backspace') && !inField && partI !== null && !drag) {
    ev.preventDefault();
    ev.stopPropagation();
    remove();
    return;
  }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && !inField) {
    ev.preventDefault();
    ev.stopPropagation();
    ev.shiftKey ? redo() : undo();
  }
}

/* ---------- print: A4 landscape, one page per run, then totals and the parts list ---------- */
const PX = 96 / 25.4; // CSS px per mm of paper
// the largest of 1:20, 1:25, 1:50 at which the run fits an A4 landscape page under the header
function printScale(run) {
  const U = 11 / PX; // label size in paper mm
  return (
    [20, 25, 50].find(
      (n) => (run.length * 1000) / n + 9.4 * U <= 272 && (run.height * 1000) / n + 6.6 * U <= 160,
    ) || 50
  );
}
export function printHtml(id = itemId) {
  const it = itemOf(id);
  if (!it || !runsOfItem(it).length) return '';
  const bb = bbOf(it),
    rs = runsOfItem(it),
    date = new Date().toISOString().slice(0, 10),
    room = it.room ? roomText(it.room) : roomOf(it, rs[0]),
    head = (k) =>
      `<header><h1>${esc(label(it))}</h1><p>${esc(room || '')} · ${date}${k ? ` · ${esc(k)}` : ''}</p></header>`,
    note = `<p class="wrp-note">${esc(t(DISCLAIMER_SHORT))}</p>`;
  const pages = rs.map((r, i) => {
    const n = printScale(r),
      e = elevation(r, {
        sc: PX / n,
        fs: 11,
        flip: orient(frameOf(it, r)).flip,
        sel: null,
        finds: [],
        print: true,
        id: `P${i}-${it.id}`,
      });
    return `<section class="wrp-page">${head(
      `${
        rs.length > 1
          ? t('{0} run, depth {1}', runTitle(r.key), m2(r.depth))
          : t('depth {0}', m2(r.depth))
      } · ${t('Scale 1:{0} · A4', n)}`,
    )}<div class="wrp-el">${e.html}</div>${note}</section>`;
  });
  const tot = totals(it, bb),
    rows = sumRows(partsList(it, bb));
  pages.push(`<section class="wrp-page">${head(t('Totals and parts'))}<div class="wr-tot">${totCells(tot)}</div>
    <div class="wrp-cols">${(rows.length > 14 ? [rows.slice(0, Math.ceil(rows.length / 2)), rows.slice(Math.ceil(rows.length / 2))] : [rows]).map((rs) => `<table class="wr-rows"><thead>${partsHead()}</thead><tbody>${rs.map((r) => `<tr><td>${esc(t(NAME[r.type] || r.type))}</td><td>${rowSize(r)}</td><td>${r.count}</td></tr>`).join('')}</tbody></table>`).join('')}</div></section>`);
  return pages.join('');
}
function printPrepare() {
  let box = $('wrprint');
  if (!box) {
    box = Object.assign(document.createElement('div'), { id: 'wrprint' });
    document.body.append(box);
  }
  box.innerHTML = printHtml();
  document.body.classList.add('wr-printing');
  (pageStyle ||= Object.assign(document.createElement('style'), {
    textContent: '@page{size:A4 landscape;margin:10mm}',
  })).isConnected || document.head.append(pageStyle);
  return box;
}
function printDone() {
  document.body.classList.remove('wr-printing');
  pageStyle?.remove();
  const b = $('wrprint');
  if (b) b.innerHTML = '';
}
addEventListener('afterprint', printDone);

/* ---------- open / close ---------- */
function mount() {
  root = document.createElement('aside');
  root.id = 'wrui';
  root.hidden = true;
  root.setAttribute('aria-label', t('Wardrobe planner'));
  const nf = (id, t, extra = '') =>
    `<label>${t}<input id="${id}" type="text" inputmode="decimal" autocomplete="off" ${extra}></label>`;
  root.innerHTML = `<div class="wr-head"><b>${t('Wardrobe')}</b><select id="wrItem" class="sel" aria-label="${t('Wardrobe')}"></select><div class="seg" id="wrRuns" role="group" aria-label="${t('Run')}"></div><span class="wr-sp"></span>
    <button type="button" id="wrUndoB">${t('Undo')}</button><button type="button" id="wrRedoB">${t('Redo')}</button><button type="button" id="wrPrint">${t('Print')}</button><button type="button" id="wrClose" aria-label="${t('Close wardrobe planner')}" title="${t('Close (Esc)')}">✕</button></div>
    <div class="wr-scroll"><div id="wrEmpty" hidden><p>${t('This wardrobe has no interior yet.')}</p><button type="button" id="wrStart">${t('Start interior')}</button></div><div id="wrDraw" aria-label="${t('Front view of the wardrobe')}"></div>
    <p class="wr-hint">${t('Click a section or part · drag a part up or down (Alt = 1 cm) · drag a divider sideways · Esc closes')}<span id="wrSay" role="status" aria-live="polite"></span></p><ul id="wrFind" class="wr-find"></ul><button type="button" id="wrFit" hidden title="${t('Make the section widths add up to the run length')}">${t('Fit widths')}</button>
    <div class="wr-ctl"><div class="wr-grp"><h3>${t('Add to section')}</h3><div class="wr-pal" id="wrPal">${PALETTE.map(([k, n]) => `<button type="button" data-add="${k}">${t(n)}</button>`).join('')}</div></div>
    <div class="wr-grp" id="wrPart"><h3 id="wrPartName"></h3><div class="wr-flds">${nf('wrZ', t('Height z'), `aria-label="${t('Part height z, metres')}"`)}<span id="wrHRow">${nf('wrH', t('Size h'), `aria-label="${t('Part height h, metres')}"`)}</span></div><div class="wr-pal"><button type="button" id="wrDup">${t('Duplicate')}</button><button type="button" id="wrDel">${t('Delete')}</button></div></div>
    <div class="wr-grp"><h3 id="wrSecName"></h3><div class="wr-flds">${nf('wrW', t('Width w'), `aria-label="${t('Section width, metres')}"`)}</div><div class="wr-pal"><button type="button" id="wrSplit">${t('Split')}</button><button type="button" id="wrMerge">${t('Merge with right')}</button><button type="button" id="wrCopyAll">${t('Copy interior to all')}</button></div><label id="wrOpenRow" class="wr-chk"><input type="checkbox" id="wrOpen"> ${t('Open bay (no door)')}</label><label id="wrSideRow" class="wr-chk"><input type="checkbox" id="wrSide"> ${t('Open side (no end panel below the split)')}</label></div>
    <div class="wr-grp"><h3>${t('Run')}</h3><div class="wr-flds">${nf('wrDepth', t('Depth'), `aria-label="${t('Run depth, metres')}"`)}${nf('wrHeight', t('Height'), `aria-label="${t('Run height, metres')}"`)}<span id="wrSplitRow">${nf('wrSplitZ', t('Door split'), `aria-label="${t('Door split height, metres, empty = no split')}" title="${t('Hinged wardrobe: doors split into lower and upper at this height (empty = none)')}"`)}</span></div></div></div>
    <div class="wr-sum"><div class="wr-sumh"><h3>${t('Totals')}</h3><div class="seg" id="wrScope" role="group" aria-label="${t('List scope')}"><button type="button" data-scope="run">${t('This run')}</button><button type="button" data-scope="all">${t('Whole wardrobe')}</button></div><button type="button" id="wrCopy">${t('Copy list')}</button></div>
    <div class="wr-tot" id="wrTot"></div><table class="wr-rows" id="wrRows"></table></div></div>`;
  document.body.append(root);
  svg = $('wrDraw');
  root.addEventListener('change', (ev) => {
    if (!state.wardrobe) return;
    const id = ev.target.id,
      k = { wrZ: 'z', wrH: 'h', wrW: 'w', wrDepth: 'depth', wrHeight: 'height', wrSplitZ: 'split' }[
        id
      ];
    if (id === 'wrOpen') toggleOpen(ev.target.checked);
    else if (id === 'wrSide') toggleSideOpen(ev.target.checked);
    else if (k) setField(k, num(ev.target.value));
    else if (id === 'wrItem') use(ev.target.value);
  });
  root.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') ev.target.blur();
  });
  root.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'),
      li = ev.target.closest('li[data-f]');
    if (li) {
      const f = $('wrFind').fl[+li.dataset.f];
      if (f) {
        if (f.run !== runKey) {
          runKey = f.run;
          aim();
        }
        if (f.section !== undefined) select(f.section, f.part ?? null);
        else sync();
      }
      return;
    }
    if (!b) return;
    if (b.dataset.add) addPart(b.dataset.add);
    else if (b.dataset.run) {
      runKey = b.dataset.run;
      secI = 0;
      partI = null;
      aim();
      sync();
    } else if (b.dataset.scope) {
      scope = b.dataset.scope;
      sync();
    }
  });
  $('wrDup').onclick = duplicate;
  $('wrDel').onclick = remove;
  $('wrFit').onclick = fit;
  $('wrSplit').onclick = split;
  $('wrMerge').onclick = merge;
  $('wrCopyAll').onclick = copyAll;
  $('wrCopy').onclick = copyList;
  $('wrStart').onclick = startInterior;
  $('wrUndoB').onclick = () => {
    undo();
  };
  $('wrRedoB').onclick = () => {
    redo();
  };
  $('wrClose').onclick = () => close();
  $('wrPrint').onclick = () => {
    if (!runsOfItem(itemOf(itemId)).length) return;
    printPrepare();
    window.print();
  };
  svg.addEventListener('pointerdown', down);
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerup', (ev) => up(ev));
  svg.addEventListener('pointercancel', (ev) => up(ev, true));
  svg.addEventListener('lostpointercapture', (ev) => {
    if (drag && ev.pointerId === drag.id) up(ev, true);
  });
  new ResizeObserver(() => {
    const s = `${svg.clientWidth}x${svg.clientHeight}`;
    if (s !== lastSize) {
      lastSize = s;
      if (state.wardrobe) drawSvg();
    }
  }).observe(svg);
  let rt = 0;
  addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      if (state.wardrobe) aim();
    }, 120);
  });
}
export function open(id, key) {
  if (state.wardrobe) {
    if (id) use(id, key);
    return state.wardrobe;
  }
  const list = wardrobes();
  if (!list.length) return false;
  const pre = state.sel?.kind === 'item' ? state.sel.id : null;
  state.leaveWalk?.();
  state.leaveElec?.();
  state.leaveLists?.();
  if (state.photo) setPhoto(false);
  applyCut(false);
  setMove(false);
  if (!root) mount();
  state.wardrobe = true;
  near0 = camera.near;
  controls.addEventListener('change', setNear);
  state.leaveWardrobe = close;
  state.wardrobeDraw = () => {
    try {
      sync();
    } catch (e) {
      console.error(e);
    }
  };
  root.hidden = false;
  document.body.classList.add('wardrobe');
  $('wardrobe').setAttribute('aria-pressed', 'true');
  setHint(WARDROBE_HINT);
  addEventListener('keydown', onKey, true);
  use(
    id ||
      (list.some((w) => w.id === pre)
        ? pre
        : import.meta.env.VITE_SHIP_PALACE1 && list.some((w) => w.id === 'closet-b1')
          ? 'closet-b1'
          : list[0].id),
    key,
  );
  return true;
}
export function close() {
  if (!state.wardrobe) return;
  if (drag) up(null, true);
  state.wardrobe = false;
  state.wardrobeDraw = null;
  state.leaveWardrobe = null;
  removeEventListener('keydown', onKey, true);
  showLeaves();
  hideSpec = null;
  clip = null;
  controls.removeEventListener('change', setNear);
  camera.near = near0;
  camera.updateProjectionMatrix();
  const was = state.wardrobeOpen;
  state.wardrobeOpen = null;
  if (was && itemOf(was)) rebuildItem(was);
  root.hidden = true;
  camera.clearViewOffset();
  document.body.classList.remove('wardrobe');
  printDone();
  $('wardrobe').setAttribute('aria-pressed', 'false');
  resetHint();
  state.dirty = true;
}
$('wardrobe').onclick = () => (state.wardrobe ? close() : open());

// test hook, like window.__elec; every call goes through the same code as the UI
const snap = () => {
  const it = itemOf(itemId),
    run = it && runNow(),
    rs = runsOfItem(it);
  if (!run) return null;
  return {
    item: itemId,
    empty: !rs.length,
    run: run.key,
    length: run.length,
    scope,
    sections: structuredClone(run.sections),
    selected: { section: secI, part: partI },
    totals: totals(
      scope === 'run' && rs.length > 1 ? { ...it, sides: { [run.key]: it.sides[run.key] } } : it,
      bbOf(it),
    ),
    rows: sumRows(
      scope === 'run' && rs.length > 1
        ? partsList(it, bbOf(it)).filter((r) => r.run === run.key)
        : partsList(it, bbOf(it)),
    ),
    findings: allFinds(),
  };
};
window.__wardrobe = {
  start: startInterior,
  toggleOpen,
  toggleSideOpen,
  leavesHidden: () => hiddenLeaves.size,
  open: (id, key) => open(id, key),
  close,
  isOpen: () => state.wardrobe,
  state: snap,
  select,
  add: (type) => addPart(type),
  movePart: commitMove,
  remove,
  resizeDivider: commitDiv,
  split,
  merge,
  setW,
  fit,
  duplicate,
  copyAll,
  setField,
  run: (key) => {
    runKey = key;
    secI = 0;
    partI = null;
    aim();
    sync();
  },
  scope: (s) => {
    scope = s;
    sync();
  },
  printPrepare,
  printDone,
  listText,
  cam: () => ({
    fov: camera.fov,
    near: camera.near,
    view: camera.view && { ...camera.view },
    free: root && freeRect(),
    corners:
      clip &&
      (camera.updateMatrixWorld(),
      [
        [0, 0],
        [clip.run.length, 0],
        [0, clip.run.height],
        [clip.run.length, clip.run.height],
      ].map(([u, z]) => {
        const q = clip.run.P(u, clip.run.depth),
          v = new V3(q[0], z, q[1]).project(camera);
        return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
      })),
    p: camera.position.toArray(),
    t: controls.target.toArray(),
    anim: !!state.anim,
  }),
  get scale() {
    return scale;
  },
};
