// In-page plan editor. Every edit changes the plan data, then the affected item (or everything) is rebuilt from it.
// Edits are kept per device as a patch against the published plan; undo/redo, export/import and a pasteable change summary.
import * as THREE from 'three';
import { EDIT_HINT, resetHint, setHint } from './hint.js';
import {
  V2,
  V3,
  camera,
  controls,
  markShadows,
  renderer,
  scene,
  stage,
  state,
  world,
} from '../scene.js';
import { M } from '../materials.js';
import { DESIGNS } from '../catalog.js';
import {
  PUBLISHED,
  plan,
  setPlan,
  wallAxis,
  wallRect,
  frameSpec,
  KIND,
  withDefaults,
} from '../plan/plan.js';
import { wallSpec, footprints, ROT_WALL } from '../plan/footprints.js';
import { planGeom } from '../plan/geom.js';
import {
  applyPatch,
  baseOf,
  describe,
  diffPlan,
  dropStale,
  isEmpty,
  KEEP_META,
} from '../plan/patch.js';
import { showPanel, showToast } from './toast.js';
import { download } from './download.js';
import { openPicker } from './picker.js';
import { PRODUCTS, ensureProducts } from '../plan/products.js';
import { HEX } from '../tint.js';
import { buildAll, rebuildItem } from '../build.js';
import { itemGroups, itemObjects } from '../items/index.js';
import { rebuildPT, setPhoto } from '../pathtracer.js';
import { renderParts } from './style.js';
import { validateBindings } from './bindings.js';
import {
  active as syncActive,
  catchUp,
  hold,
  isHeld,
  keepCopy,
  markGood,
  release,
  save as syncSave,
  setApplier,
} from '../plan/sync.js';
import { VIEWER } from '../plan/access.js';
import { PROJECT, importQuestion, storageKey } from '../plan/project.js';
import { itemName, msg, t } from '../i18n.js';
import { typeName } from '../plan/lists.js';

const PKEY = storageKey('plan-patch-v1'),
  BKEY = storageKey('plan-base-v1'),
  VKEY = storageKey('plan-variants-v1'),
  GRID = 0.05,
  SNAP = 0.08;
try {
  if (!VIEWER)
    Object.keys(localStorage)
      .filter((k) => /^palace1-(pos|style-v2|types|layout)/.test(k))
      .forEach((k) => localStorage.removeItem(k));
} catch (e) {}
const $ = (id) => document.getElementById(id),
  selPanel = $('selpanel'),
  bar = $('editbar');
const undoStack = [],
  redoStack = [],
  snapshot = () => JSON.stringify(plan);
const pushUndo = (s) => {
  undoStack.push(s);
  if (undoStack.length > 100) undoStack.shift();
};
const itemOf = (id) => plan.items.find((i) => i.id === id),
  wallOf = (id) => plan.walls.find((w) => w.id === id);
const r2 = (v) => Math.round(v * 100) / 100;

/* ---------- persistence, undo, redo ---------- */
export function hasEdits() {
  if (VIEWER) return false; // a client link: no edits are loaded, made or stored (also edit, restore, setMove)
  try {
    return localStorage.getItem(PKEY) !== null;
  } catch (e) {
    return false;
  }
}
// applies the saved edits; returns what may be written and shown only once the plan has been built
export function loadEdits() {
  if (VIEWER) return;
  const raw = localStorage.getItem(PKEY);
  if (!raw) return;
  let patch = JSON.parse(raw),
    base = null;
  try {
    base = JSON.parse(localStorage.getItem(BKEY));
  } catch (e) {}
  let dropped = 0;
  if (base) ({ patch, dropped } = dropStale(PUBLISHED, patch, base));
  setPlan(withDefaults(applyPatch(PUBLISHED, patch))); // throws when the saved patch cannot be applied; main.js recovers
  return () => loaded(patch, dropped, base);
}
function loaded(patch, dropped, base) {
  if (dropped)
    try {
      saveLocal(patch);
    } catch (e) {}
  markGood();
  if (dropped) {
    syncSave(isEmpty(patch) ? null : patch);
    showToast(
      dropped > 1
        ? t('Plan file changed: {0} saved edits on this device were dropped.', dropped)
        : t('Plan file changed: {0} saved edit on this device was dropped.', dropped),
      { id: 'stalenote' },
    );
  } else if (!base) {
    const n = describe(PUBLISHED, plan).length;
    if (n)
      showToast(
        n > 1
          ? t(
              '{0} saved edits on this device override the plan file. Edit plan → Reset to published drops them.',
              n,
            )
          : t(
              '{0} saved edit on this device overrides the plan file. Edit plan → Reset to published drops it.',
              n,
            ),
        { id: 'legacynote' },
      );
  }
}
function discardEdits() {
  try {
    localStorage.removeItem(PKEY);
    localStorage.removeItem(BKEY);
  } catch (e) {}
}
const LOAD_FAILED = msg(
    'Your saved edits could not be loaded, so this is the published plan. Changes you make now are not saved.',
  ),
  APPLY_FAILED = msg(
    'Changes from another device could not be applied. Syncing has stopped, and changes you make now are not saved.',
  );
// every distinct patch kept in this browser, by name; null when there is none
function savedCopies() {
  const keys = [
    [localStorage.getItem(storageKey('plan-unsent')) ? 'unsent' : 'current', PKEY],
    ['backup', PKEY + '-backup'],
    ['lastWorking', PKEY + '-good'],
  ];
  for (let i = 1, k = PKEY + '-held'; localStorage.getItem(k) !== null; k = `${PKEY}-held-${++i}`)
    keys.push([`keptByStartOver${i}`, k]);
  const out = {},
    seen = new Set();
  for (const [name, key] of keys) {
    let v = localStorage.getItem(key);
    if (v === null) continue;
    try {
      v = JSON.parse(v);
    } catch (e) {} // unreadable: kept as text
    const id = JSON.stringify(v);
    if (seen.has(id)) continue;
    seen.add(id);
    out[name] = v;
  }
  return seen.size ? JSON.stringify(out, null, 1) : null;
}
// saved edits could not be loaded or applied: leave them as they are, everywhere, and offer a way out
export function holdEdits(text = LOAD_FAILED) {
  hold();
  const save = () => download(`${PROJECT}-saved-edits.json`, savedCopies()),
    any = !!savedCopies();
  showPanel(
    any
      ? `${t(text)} ${t('Download saved edits gives you the copies kept in this browser.')}`
      : t(text),
    [
      [t('Try again'), () => location.reload()],
      ...(any ? [[t('Download saved edits'), save]] : []),
      [t('Start over'), startOver],
    ],
    { id: 'holdnote', cls: 'toast-error', chip: t('Not saved · Show') },
  );
}
async function startOver() {
  if (
    !confirm(
      syncActive()
        ? t(
            'Start over? This resets the plan on all devices. A copy of the saved edits stays in this browser.',
          )
        : t(
            'Start over? This resets the plan on this device. A copy of the saved edits stays in this browser.',
          ),
    )
  )
    return;
  const raw = localStorage.getItem(PKEY);
  if (raw !== null) keepCopy(raw); // throws = nothing is cleared
  $('holdnote')?.remove();
  await catchUp();
  release();
  sel = null;
  restore(JSON.stringify(PUBLISHED));
  undoStack.length = redoStack.length = 0;
  updateBar();
}
// the patch and the published values it replaced, stored together
function saveLocal(p) {
  if (isEmpty(p)) discardEdits();
  else {
    localStorage.setItem(PKEY, JSON.stringify(p));
    localStorage.setItem(BKEY, JSON.stringify(baseOf(PUBLISHED, p)));
  }
}
function persist() {
  if (isHeld()) return updateBar();
  let p;
  try {
    p = diffPlan(PUBLISHED, plan);
    if (isEmpty(p)) p = null;
    saveLocal(p || {});
  } catch (e) {}
  if (p !== undefined) syncSave(p);
  updateBar();
}
// edits from another session (sync.js): replaces the plan without a new save; false = the patch could not be built and the plan is unchanged
function applyRemote(patch, ren) {
  const before = snapshot();
  try {
    setPlan(withDefaults(applyPatch(PUBLISHED, patch || {})));
    buildAll();
    undoStack.length = redoStack.length = 0;
    if (ren && sel?.kind === 'item' && ren[sel.id]) sel = { ...sel, id: ren[sel.id] };
    try {
      patch ? localStorage.setItem(PKEY, JSON.stringify(patch)) : localStorage.removeItem(PKEY);
      localStorage.removeItem(BKEY);
    } catch (e) {}
    markGood();
    reselect();
    updateBar();
    return true;
  } catch (e) {
    console.error(e);
    try {
      setPlan(JSON.parse(before));
      buildAll();
      reselect();
    } catch (e2) {
      console.error(e2);
    }
    return false;
  }
}
setApplier(applyRemote, () => holdEdits(APPLY_FAILED));
function updateBar() {
  const n = describe(PUBLISHED, plan).length;
  $('changeCount').textContent = !n
    ? t('no changes')
    : n > 1
      ? t('{0} changes vs published', n)
      : t('{0} change vs published', n);
  $('undoBtn').disabled = !undoStack.length;
  $('redoBtn').disabled = !redoStack.length;
  if ($('chatundo')) $('chatundo').disabled = !undoStack.length;
}
// run a change: opts.item = rebuild only that item, opts.none = already applied to the scene, otherwise rebuild everything
const badProducts = () =>
  plan.items
    .filter((i) => i.type === 'product' && !PRODUCTS.has(i.product))
    .map((i) => `${i.id}: ${i.product}`)
    .join(', ');
export function edit(fn, opts = {}) {
  if (VIEWER) return;
  pushUndo(snapshot());
  redoStack.length = 0;
  const nb = JSON.stringify(plan.meta.bindings),
    nbad = badProducts();
  fn();
  const bad = badProducts();
  if (bad && bad !== nbad)
    throw new Error(`unknown product id (${bad}); find a valid id with find_products`);
  if (JSON.stringify(plan.meta.bindings) !== nb) validateBindings();
  persist(); // strict check only when the edit touched the bindings
  if (opts.none) return markGood();
  if (opts.item) rebuildItem(opts.item);
  else buildAll();
  reselect();
  markGood();
}
// like edit(), for changes that may be invalid: on any error the plan is put back and the message is returned
export function tryEdit(fn) {
  const before = snapshot();
  try {
    edit(fn);
    return null;
  } catch (e) {
    if (undoStack[undoStack.length - 1] === before) undoStack.pop();
    try {
      restore(before);
    } catch (e2) {
      console.error(e2);
    }
    return String((e && e.message) || e);
  }
}
function restore(json) {
  if (VIEWER) return;
  setPlan(JSON.parse(json));
  persist();
  buildAll();
  reselect();
  markGood();
}
let drag = null;
export function undo() {
  if (drag?.op || !undoStack.length) return;
  redoStack.push(snapshot());
  restore(undoStack.pop());
}
export function redo() {
  if (drag?.op || !redoStack.length) return;
  pushUndo(snapshot());
  restore(redoStack.pop());
}
// reset every edit back to the published plan (one undo step); false when there is nothing to reset
export function resetPlan() {
  if (isEmpty(diffPlan(PUBLISHED, plan))) return false;
  pushUndo(snapshot());
  redoStack.length = 0;
  sel = null;
  restore(JSON.stringify(PUBLISHED));
  return true;
}
// undo / redo up to `steps` times, or reset; returns how many steps ran and what changed
export function history(action, steps = 1) {
  const before = JSON.parse(snapshot());
  let n = 0;
  if (action === 'reset') n = +resetPlan();
  else {
    const from = action === 'undo' ? undoStack : redoStack,
      to = action === 'undo' ? redoStack : undoStack;
    let cur = snapshot();
    while (n < steps && from.length) {
      to.push(cur);
      cur = from.pop();
      n++;
    }
    if (n) restore(cur);
  } // move the stacks, rebuild once
  return {
    steps: n,
    lines: describe(before, plan),
    left: { undo: undoStack.length, redo: redoStack.length },
  };
}

/* ---------- selection ---------- */
let sel = null;
const boxes = []; // sel = { kind: 'item' | 'wall', id }
const objectsOf = (s) =>
  s.kind === 'item'
    ? itemObjects.get(s.id) || []
    : world.children.filter((o) => o.userData.wall === s.id);
function drawBoxes() {
  boxes.splice(0).forEach((b) => {
    scene.remove(b);
    b.geometry.dispose();
    b.material.dispose();
  });
  state.dirty = true;
  if (!sel) return;
  for (const o of objectsOf(sel)) {
    if (o.isLight) continue;
    const b = new THREE.BoxHelper(o, sel.kind === 'wall' ? 0xc4552f : 0x2f6fd8);
    b.material.depthTest = false;
    b.material.transparent = true;
    b.renderOrder = 10;
    scene.add(b);
    boxes.push(b);
  }
}
export function select(s) {
  sel = s;
  state.sel = s;
  selPanel.hidden = !s;
  drawBoxes();
  if (s) renderPanel();
  else {
    $('selfields').textContent = '';
    $('selparts').textContent = '';
  }
  rebuildPT();
}
export function reselect() {
  if (sel && !(sel.kind === 'item' ? itemOf(sel.id) : wallOf(sel.id))) sel = null;
  select(sel);
}

addEventListener('modelswap', () => drawBoxes()); // a model replaced its placeholder: selection outlines follow

/* ---------- picking ---------- */
const ray = new THREE.Raycaster(),
  ndc = new V2(),
  dragPlane = new THREE.Plane(new V3(0, 1, 0), 0),
  hitP = new V3();
function aim(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
}
function pick(ev) {
  aim(ev);
  for (const h of ray.intersectObject(world, true)) {
    if (!h.object.isMesh || h.object.material === M.sheer) continue;
    let o = h.object,
      vis = true;
    for (let p = o; p; p = p.parent) if (!p.visible) vis = false;
    if (!vis) continue;
    while (o.parent && o.parent !== world) o = o.parent;
    if (o.userData.item) return { kind: 'item', id: o.userData.item, point: h.point };
    if (o.userData.wall) return { kind: 'wall', id: o.userData.wall, point: h.point };
  }
  return null;
}

/* ---------- what dragging does to each kind of item ---------- */
function mover(it) {
  if (it.pos)
    return {
      free: true,
      move: (dx, dy) => {
        it.pos = [r2(it.pos[0] + dx), r2(it.pos[1] + dy)];
        if (it.lookAt) it.lookAt = [r2(it.lookAt[0] + dx), r2(it.lookAt[1] + dy)];
      },
    };
  if (it.center)
    return {
      free: true,
      move: (dx, dy) => {
        it.center = [r2(it.center[0] + dx), r2(it.center[1] + dy)];
      },
    };
  if (it.rect)
    return {
      free: true,
      move: (dx, dy) => {
        it.rect = [
          r2(it.rect[0] + dx),
          r2(it.rect[1] + dy),
          r2(it.rect[2] + dx),
          r2(it.rect[3] + dy),
        ];
      },
    };
  if (it.anchor) {
    const ax = it.anchor.side === 'N' || it.anchor.side === 'S' ? 'x' : 'y';
    return {
      axis: ax,
      move: (dx, dy) => {
        it.anchor.offset = r2(it.anchor.offset + (ax === 'x' ? dx : dy));
      },
    };
  }
  if (it.from !== undefined && it.to !== undefined && (it.wall || it.axis)) {
    const sd = it.side || it.face,
      ax = it.axis || (sd === 'N' || sd === 'S' ? 'x' : 'y');
    return {
      axis: ax,
      move: (dx, dy) => {
        const d = ax === 'x' ? dx : dy;
        it.from = r2(it.from + d);
        it.to = r2(it.to + d);
        for (const k of ['rail', 'towel', 'seats']) if (it[k]) it[k] = it[k].map((v) => r2(v + d));
        if (it.at !== undefined) it.at = r2(it.at + d);
      },
    };
  }
  if (it.at !== undefined && it.wall) {
    const ax = it.side === 'N' || it.side === 'S' ? 'x' : 'y';
    return {
      axis: ax,
      move: (dx, dy) => {
        const d = ax === 'x' ? dx : dy;
        it.at = r2(it.at + d);
        if (it.rail) it.rail = it.rail.map((v) => r2(v + d));
      },
    };
  }
  return null;
}
// moving a wall along its normal: junction endpoints, room outlines and ceiling trays on its faces follow; attached items follow through their wall reference
function moveWall(w, d) {
  const ax = wallAxis(w),
    [x1, y1, x2, y2] = wallRect(w),
    k = ax === 'x' ? 1 : 0,
    faces = ax === 'x' ? [y1, y2] : [x1, x2],
    lo = (ax === 'x' ? x1 : y1) - 0.3,
    hi = (ax === 'x' ? x2 : y2) + 0.3;
  const on = (p) => faces.some((f) => Math.abs(p[k] - f) < 1e-6) && p[1 - k] > lo && p[1 - k] < hi;
  for (const o of plan.walls) {
    if (o === w || wallAxis(o) === ax) continue;
    for (const e of ['from', 'to']) if (on(o[e])) o[e][k] = r2(o[e][k] + d);
  } // collinear walls stay
  for (const r of plan.rooms) {
    const n = r.poly.length,
      mv = r.poly.map(
        (p, i) =>
          on(p) &&
          [r.poly[(i + n - 1) % n], r.poly[(i + 1) % n]].every((q) => q[k] !== p[k] || on(q)),
      ); // a corner whose edge along the face leaves the wall stays
    r.poly.forEach((p, i) => {
      if (mv[i]) p[k] = r2(p[k] + d);
    });
    const c = r.ceiling && r.ceiling.rect;
    if (c)
      for (const i of ax === 'x' ? [1, 3] : [0, 2])
        if (faces.some((f) => Math.abs(c[i] - f) < 1e-6)) c[i] = r2(c[i] + d);
  }
  w.from[k] = r2(w.from[k] + d);
  w.to[k] = r2(w.to[k] + d);
}

// the opening of wall w under plan coordinate c along it (index), or -1
const openingAt = (w, c) =>
  (w.openings || []).findIndex((o) => typeof o.at === 'number' && c >= o.at && c <= o.at + o.w);
// new `at` for opening o of wall w after sliding by d from at0: grid-snapped, kept inside the wall and clear of its neighbours (0.05 m)
const opOf = (w, o) => w && (o.oid ? w.openings.find((q) => q.id === o.oid) : w.openings[o.i]);
function slideOpening(w, o, d, free, at0) {
  const r = wallRect(w),
    ax = wallAxis(w),
    s = ax === 'x' ? r[0] : r[1],
    e = ax === 'x' ? r[2] : r[3],
    m = 0.05;
  let lo = s + m,
    hi = e - m - o.w;
  for (const q of w.openings) {
    if (q === o || typeof q.at !== 'number') continue;
    if (q.at + q.w <= at0 + 1e-6) lo = Math.max(lo, q.at + q.w + m);
    else if (q.at >= at0 + o.w - 1e-6) hi = Math.min(hi, q.at - m - o.w);
  }
  lo = Math.min(lo, at0);
  hi = Math.max(hi, at0);
  const v = at0 + d;
  return r2(Math.min(hi, Math.max(lo, free ? v : Math.round(v / GRID) * GRID)));
}

/* ---------- panel: every field of the selected item or wall is editable ---------- */
const SIDES = ['N', 'S', 'E', 'W'],
  HIDE = new Set(['id', 'type', 'look', 'finish', 'bullnose', 'exterior']);
const ENUM = {
  side: SIDES,
  face: SIDES,
  along: SIDES,
  grow: SIDES,
  swing: SIDES,
  hinge: ['start', 'end'],
  axis: ['x', 'y'],
  plant: ['fig', 'snake', 'olive'],
  image: ['art1', 'art2'],
};
function fields(obj, path = [], out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (HIDE.has(k)) continue;
    const p = [...path, k];
    if (typeof v === 'number') out.push({ p, v, kind: 'num' });
    else if (typeof v === 'boolean') out.push({ p, v, kind: 'bool' });
    else if (typeof v === 'string')
      out.push({ p, v, kind: k === 'wall' ? 'wall' : ENUM[k] ? 'enum' : 'text', opts: ENUM[k] });
    else if (Array.isArray(v) && v.every((e) => typeof e === 'number'))
      out.push({ p, v, kind: 'nums' });
    else if (Array.isArray(v) && v.every((e) => e && typeof e === 'object' && !Array.isArray(e)))
      v.forEach((e, i) => fields(e, [...p, i], out));
    else if (v && typeof v === 'object' && !Array.isArray(v)) fields(v, p, out);
    else out.push({ p, v, kind: 'json' });
  }
  return out;
}
// readable names of the plan's keys; the keys in the file stay as they are
const FIELD_LABELS = {
  wall: msg('Wall'),
  side: msg('Wall side'),
  offset: msg('Offset along wall (m)'),
  from: msg('Start (m)'),
  to: msg('End (m)'),
  name: msg('Name'),
  label: msg('Label'),
  room: msg('Room'),
  anchor: msg('Placement by wall'),
  size: msg('Size (m)'),
  materials: msg('Materials'),
  accent: msg('Accent material'),
  duvet: msg('Duvet material'),
  throw: msg('Throw material'),
  color: msg('Colour'),
  pos: msg('Position (m)'),
  h: msg('Height from floor (m)'),
  image: msg('Picture'),
  depth: msg('Depth (m)'),
  rect: msg('Rectangle (m)'),
  material: msg('Material'),
  radius: msg('Corner radius (m)'),
  variant: msg('Design'),
  rot: msg('Rotation (°)'),
  pot: msg('Pot'),
  plant: msg('Plant'),
  scale: msg('Scale'),
  model: msg('3D model'),
  coversWall: msg('Hides mouldings, margin (m)'),
  height: msg('Height (m)'),
  solid: msg('Takes floor space'),
  parts: msg('Part'),
  shape: msg('Shape'),
  lm: msg('Brightness (lm)'),
  k: msg('Light colour (K)'),
  doors: msg('Doors'),
  sections: msg('Section'),
  w: msg('Width (m)'),
  z: msg('Underside height (m)'),
  sym: msg('Plan symbol'),
  glb: msg('3D body file'),
  path: msg('File'),
  fit: msg('Fit'),
  lift: msg('Lift (m)'),
  metal: msg('Metal'),
  mirrorLights: msg('Mirror lights'),
  underLight: msg('Light under cabinet'),
  basins: msg('Number of basins'),
  basin: msg('Basin'),
  tap: msg('Tap'),
  drawers: msg('Drawers'),
  topT: msg('Top thickness (m)'),
  sides: msg('Sides'),
  east: msg('East'),
  north: msg('North'),
  west: msg('West'),
  gap: msg('Gap (m)'),
  seats: msg('Seats'),
  top: msg('Top board'),
  doorSplit: msg('Door split height (m)'),
  open: msg('Open'),
  sideOpen: msg('Open side'),
  product: msg('Product'),
  chaise: msg('Chaise side'),
  width: msg('Width (m)'),
  ctrl: msg('Controls lights'),
  plate: msg('Show plate in 3D'),
  kind: msg('Kind'),
  note: msg('Note'),
  gang: msg('Gangs'),
  way: msg('Way'),
  t: msg('Thickness (m)'),
  grow: msg('Thickness direction'),
  exterior: msg('Outer wall'),
  openings: msg('Opening'),
  at: msg('Position along wall (m)'),
  leaf: msg('Door leaf'),
  hinge: msg('Hinge side'),
  swing: msg('Swing side'),
  handle: msg('Handle'),
  end: msg('End'),
  switch: msg('Light switch'),
  price: msg('Price (GEL)'),
  qty: msg('Quantity'),
  shop: msg('Shop'),
  bought: msg('Bought'),
  extended: msg('Extended'),
  lookAt: msg('Faces point'),
  face: msg('Faces'),
  along: msg('Along wall'),
  axis: msg('Axis'),
  back: msg('Back line (m)'),
  pull: msg('Handle pull'),
  plinth: msg('Plinth (m)'),
  inlay: msg('Inlay (m)'),
  front: msg('Front'),
  resize: msg('Resize factors'),
  towers: msg('Tall units (m)'),
  text: msg('Text'),
};
const fieldLabel = (p) =>
  p
    .map((k) => (typeof k === 'number' ? k + 1 : FIELD_LABELS[k] ? t(FIELD_LABELS[k]) : k))
    .join(' · ');
const OPT_NAME = { art1: 'arch print', art2: 'hills print' }; // the English shown for a value
const OPTS = new Set([
  'N',
  'S',
  'E',
  'W',
  'start',
  'end',
  'fig',
  'snake',
  'olive',
  'L',
  'R',
  'art1',
  'art2',
]);
export const OPT_LABELS = [
  msg('opt:N'),
  msg('opt:S'),
  msg('opt:E'),
  msg('opt:W'),
  msg('opt:start'),
  msg('opt:end'),
  msg('opt:fig'),
  msg('opt:snake'),
  msg('opt:olive'),
  msg('opt:arch print'),
  msg('opt:hills print'),
  msg('opt:L'),
  msg('opt:R'),
  msg('opt:opening'),
  msg('opt:door'),
  msg('opt:window'),
  msg('opt:balconyDoor'),
  msg('opt:arch'),
];
const getAt = (o, p) => p.reduce((a, k) => a[k], o);
function setAt(o, p, v) {
  const last = p[p.length - 1],
    host = p.slice(0, -1).reduce((a, k) => a[k], o);
  host[last] = v;
}
// budget keys every item can take: [key, empty value, field kind]
const BUDGET_KEYS = new Set(['price', 'qty', 'shop', 'bought']);
const BUDGET_FIELDS = [
  ['price', '', 'num'],
  ['qty', 1, 'num'],
  ['shop', '', 'text'],
  ['bought', false, 'bool'],
];
function renderPanel() {
  const isItem = sel.kind === 'item',
    obj = isItem ? itemOf(sel.id) : wallOf(sel.id),
    box = $('selfields');
  if (!obj) return;
  $('selname').textContent = isItem
    ? itemName(plan.meta, obj.label || obj.name || '') || typeName(obj.type)
    : t('Wall');
  $('selpos').textContent = `${sel.id}${isItem ? ' · ' + typeName(obj.type) : ''}`;
  box.textContent = '';
  const prod = isItem && obj.type === 'product' ? PRODUCTS.get(obj.product) : null,
    list = fields(obj)
      .filter((f) => !(isItem && obj.type === 'product' && f.p[0] === 'product'))
      .map((f) =>
        isItem && obj.type === 'product' && f.p[0] === 'color'
          ? { ...f, kind: 'color' }
          : isItem && obj.type === 'product' && f.p[0] === 'chaise'
            ? { ...f, kind: 'enum', opts: ['L', 'R'] }
            : f,
      ),
    catalog = isItem && DESIGNS[obj.type];
  if (isItem && obj.type === 'product') {
    if (!('rot' in obj) && !obj.lookAt) list.push({ p: ['rot'], v: 0, kind: 'num' });
    if (!('color' in obj)) list.push({ p: ['color'], v: '', kind: 'color' });
    if (prod && prod.kind === 'cornerSofa' && !('chaise' in obj))
      list.push({ p: ['chaise'], v: 'R', kind: 'enum', opts: ['L', 'R'] });
    if (prod && (prod.wMax || prod.dMax || prod.hMax) && !('extended' in obj))
      list.push({ p: ['extended'], v: false, kind: 'bool' });
  }
  if (isItem && ROT_WALL.has(obj.type) && !('rot' in obj))
    list.push({ p: ['rot'], v: 0, kind: 'num' });
  if (catalog) {
    if (!('variant' in obj)) list.unshift({ p: ['variant'], v: 0, kind: 'num' });
    if (!('rot' in obj) && !obj.lookAt) list.push({ p: ['rot'], v: 0, kind: 'num' });
  }
  if (isItem)
    for (const [k, v, kind] of BUDGET_FIELDS) if (!(k in obj)) list.push({ p: [k], v, kind });
  if (isItem && obj.type === 'product') {
    const row = document.createElement('div');
    row.className = 'fld';
    const nm = document.createElement('span');
    nm.textContent = t('product');
    const bx = document.createElement('div'),
      title = document.createElement('b'),
      ch = document.createElement('button');
    title.textContent = prod ? prod.title : t('unknown product {0}', obj.product);
    ch.type = 'button';
    ch.textContent = t('Change…');
    ch.id = 'prodChange';
    ch.onclick = () =>
      openPicker((id) =>
        edit(
          () => {
            obj.product = id;
            delete obj.label;
            delete obj.chaise;
            delete obj.extended;
          },
          { item: obj.id },
        ),
      );
    bx.append(title, ch);
    row.append(nm, bx);
    box.appendChild(row);
  }
  const apply = (p, v) =>
    edit(
      () => {
        setAt(obj, p, v);
        if (p[0] === 'rot') delete obj.lookAt;
      },
      isItem ? (BUDGET_KEYS.has(p[0]) ? { none: true } : { item: sel.id }) : {}, // budget keys change no geometry
    );
  const clearKey = (k) => edit(() => delete obj[k], { none: true });
  for (const f of list) {
    const fname = f.p.join('.'),
      row = document.createElement(f.kind === 'nums' ? 'div' : 'label');
    row.className = 'fld';
    const name = document.createElement('span');
    row.dataset.key = fname;
    name.textContent = fieldLabel(f.p);
    row.appendChild(name);
    if (f.kind === 'nums') {
      const lid = 'fld-' + fname.replace(/[^a-zA-Z0-9_-]/g, '-');
      name.id = lid;
      row.setAttribute('role', 'group');
      row.setAttribute('aria-labelledby', lid);
    }
    const stopNonEsc = (ev) => {
      if (ev.key !== 'Escape') ev.stopPropagation();
    };
    const mk = (type, val, on, parent = row) => {
      const i = document.createElement('input');
      i.type = type;
      if (type === 'number') {
        i.step = '0.01';
        i.inputMode = 'decimal';
      }
      i.value = val;
      i.onchange = () => on(i);
      i.onkeydown = stopNonEsc;
      parent.appendChild(i);
      return i;
    };
    if (catalog && f.p.join() === 'variant') {
      const s = document.createElement('select');
      catalog.items.forEach((d, i) => {
        const name = d.base ? t('{0} (3D model)', t(d.base)) : t(d.name);
        s.add(new Option(`${name} · ${t(d.info)}`, i));
      });
      s.value = f.v;
      s.onchange = () => apply(f.p, +s.value);
      row.appendChild(s);
    } else if (f.kind === 'num')
      mk('number', f.v, (i) => {
        const v = parseFloat(i.value);
        if (isItem && f.p[0] === 'price' && isNaN(v)) return clearKey('price');
        if (isItem && f.p[0] === 'price' && v < 0) return void (i.value = f.v);
        if (isNaN(v)) return;
        const n = f.p[0] === 'qty' ? Math.max(1, Math.round(v)) : v;
        if (isItem && BUDGET_KEYS.has(f.p[0])) i.value = n;
        apply(f.p, n);
      });
    else if (f.kind === 'nums') {
      const w = document.createElement('span');
      w.className = 'nums';
      row.appendChild(w);
      const axes = f.v.length === 3 ? ['x', 'y', 'z'] : ['x', 'y', 'x2', 'y2'];
      f.v.forEach((n, k) => {
        const i = mk(
          'number',
          n,
          (el) => {
            const v = parseFloat(el.value);
            if (!isNaN(v)) {
              const a = [...getAt(obj, f.p)];
              a[k] = v;
              apply(f.p, a);
            }
          },
          w,
        );
        i.setAttribute('aria-label', `${fieldLabel(f.p)} ${axes[k] || k + 1}`);
      });
    } else if (f.kind === 'bool') {
      const i = document.createElement('input');
      i.type = 'checkbox';
      i.checked = f.v;
      i.onchange = () =>
        isItem && f.p[0] === 'bought' && !i.checked ? clearKey('bought') : apply(f.p, i.checked);
      row.appendChild(i);
    } else if (f.kind === 'wall' || f.kind === 'enum') {
      const s = document.createElement('select');
      (f.kind === 'wall' ? [...plan.walls, ...plan.blocks].map((w) => w.id) : f.opts).forEach((o) =>
        s.add(new Option(f.kind === 'enum' && OPTS.has(o) ? t(`opt:${OPT_NAME[o] || o}`) : o, o)),
      );
      s.value = f.v;
      s.onchange = () => apply(f.p, s.value);
      row.appendChild(s);
    } else if (f.kind === 'color') {
      const i = mk('text', f.v, (el) => {
        const v = el.value.trim();
        if (v && !HEX.test(v)) {
          el.value = f.v;
          el.setCustomValidity('#rrggbb');
          el.reportValidity();
          return;
        }
        el.setCustomValidity('');
        edit(
          () => {
            if (v) obj.color = v;
            else delete obj.color;
          },
          { item: obj.id },
        );
      });
      i.placeholder = t('#rrggbb (catalog colour)');
    } else if (f.kind === 'text')
      mk('text', f.v, (i) =>
        isItem && f.p[0] === 'shop' && !i.value ? clearKey('shop') : apply(f.p, i.value),
      );
    else {
      const area = document.createElement('textarea');
      area.rows = 2;
      area.value = JSON.stringify(f.v);
      area.onkeydown = stopNonEsc;
      area.onchange = () => {
        try {
          apply(f.p, JSON.parse(area.value));
        } catch (e) {
          area.value = JSON.stringify(f.v);
        }
      };
      row.appendChild(area);
    }
    box.appendChild(row);
  }
  $('selactions').hidden = !isItem;
  $('selparts').textContent = '';
  if (isItem) {
    const g = (itemGroups.get(sel.id) || [])[0];
    if (g) {
      renderParts(g, sel.id);
      renderSize(g, obj);
    }
    $('sizebox').hidden = !g;
    $('rotL').disabled = $('rotR').disabled = !(
      catalog ||
      obj.type === 'product' ||
      ROT_WALL.has(obj.type) ||
      (obj.type === 'bed' && obj.pos)
    );
  } else {
    $('sizebox').hidden = true;
    renderWallControls(obj);
  }
}
function renderWallControls(w) {
  const openings = Array.isArray(w?.openings) ? w.openings : [];
  if (!openings.length) return;
  const flipSwing = { N: 'S', S: 'N', E: 'W', W: 'E' };
  const host = $('selparts');
  openings.forEach((op, idx) => {
    const leaf = op.leaf && typeof op.leaf === 'object' ? op.leaf : op;
    if (!leaf.hinge && !leaf.swing && typeof op.at !== 'number') return;
    const grp = document.createElement('div');
    grp.className = 'part';
    const h = document.createElement('h3');
    h.textContent = `${op.id || `${t(`opt:${op.type || 'opening'}`)} #${idx + 1}`}${typeof op.at === 'number' ? ` · ${op.at.toFixed(2)} ${t('m')}` : ''}`;
    const chips = document.createElement('div');
    chips.className = 'chips';
    const addBtn = (label, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.onclick = () => edit(fn);
      chips.appendChild(b);
    };
    if (leaf.hinge)
      addBtn(t('Flip hinge ({0})', t(`opt:${leaf.hinge}`)), () => {
        leaf.hinge = leaf.hinge === 'start' ? 'end' : 'start';
      });
    if (leaf.swing)
      addBtn(t('Flip swing ({0})', t(`opt:${leaf.swing}`)), () => {
        leaf.swing = flipSwing[leaf.swing] || leaf.swing;
      });
    if (typeof op.at === 'number') {
      addBtn(t('−5 cm'), () => {
        op.at = r2(Math.max(0.05, op.at - 0.05));
      });
      addBtn(t('+5 cm'), () => {
        op.at = r2(op.at + 0.05);
      });
    }
    grp.append(h, chips);
    host.appendChild(grp);
  });
}
// W × D × H in metres for any built item: width/depth run along/out from the wall for wall items; native keys (to, depth, height, size, rect) first, else the "resize" factor of that axis
const wallSw = (it) => {
  const sp = wallSpec(it, { frameSpec });
  return !!sp && sp.axis === 'y';
};
const rectOk = (it) =>
  Array.isArray(it.rect) && it.rect.length === 4 && it.rect.every(Number.isFinite);
const r3 = (v) => Math.round(v * 1000) / 1000,
  clampSc = (v) => +Math.min(4, Math.max(0.2, v)).toFixed(4);
function meas(it, g) {
  const s = g.userData.size.toArray(),
    sc = it.resize || [1, 1, 1],
    sw = wallSw(it),
    iw = sw ? 2 : 0,
    id = sw ? 0 : 2;
  return { s, sc, iw, id };
}
function dims(it, g) {
  const { s, sc, iw, id } = meas(it, g),
    v = { W: s[iw] * sc[iw], D: s[id] * sc[id], H: s[1] * sc[1] };
  if (it.type === 'bed' && Array.isArray(it.size)) {
    v.W = it.size[0];
    v.D = it.size[1];
  } else if (rectOk(it)) {
    v.W = it.rect[2] - it.rect[0];
    v.D = it.rect[3] - it.rect[1];
  }
  return { v, s, sc, iw, id };
}
// the plan key that sets one axis, if the builder takes one: get/set its value, undo puts the old raw value back; exact = the key is the size itself
function native(it, k) {
  const wall = !!wallSpec(it, { frameSpec });
  if (it.glb) return null; // a glb body has its own fixed size: only resize overrides it
  if (it.type === 'bed' && Array.isArray(it.size) && k !== 'H') {
    const j = k === 'W' ? 0 : 1;
    return {
      exact: true,
      get: () => it.size[j],
      set: (v) => {
        it.size[j] = r2(v);
      },
    };
  }
  if (rectOk(it) && k !== 'H') {
    const a = k === 'W' ? 0 : 1;
    return {
      exact: true,
      get: () => it.rect[a + 2] - it.rect[a],
      set: (v) => {
        const c = (it.rect[a] + it.rect[a + 2]) / 2;
        it.rect[a] = r2(c - v / 2);
        it.rect[a + 2] = r2(c + v / 2);
      },
    };
  }
  if (k === 'W' && wall) {
    const o = it.to,
      sg = Math.sign(it.to - it.from) || 1;
    return {
      get: () => Math.abs(o - it.from),
      set: (v) => {
        it.to = r3(it.from + sg * v);
      },
      undo: () => {
        it.to = o;
      },
    };
  }
  const key = k === 'D' && wall ? 'depth' : k === 'H' ? 'height' : null;
  if (key && it[key] !== undefined) {
    const o = it[key];
    return {
      get: () => o,
      set: (v) => {
        it[key] = r3(v);
      },
      undo: () => {
        it[key] = o;
      },
    };
  }
  return null;
}
function renderSize(g, it) {
  const { v } = dims(it, g);
  ['W', 'D', 'H'].forEach((k) => {
    $('sz' + k).value = v[k].toFixed(2);
  });
}
const storeScale = (it, sc) => {
  if (sc.every((n) => n === 1)) delete it.resize;
  else it.resize = sc.map((n) => +n.toFixed(4));
};
['W', 'D', 'H'].forEach((k) => {
  const el = $('sz' + k);
  el.onkeydown = (ev) => {
    if (ev.key !== 'Escape') ev.stopPropagation();
  };
  el.onchange = () => {
    if (!sel || sel.kind !== 'item') return;
    const it = itemOf(sel.id),
      g = (itemGroups.get(sel.id) || [])[0],
      val = parseFloat(el.value);
    if (!g || !(val > 0.04)) return;
    const cur = dims(it, g).v,
      r = val / cur[k],
      base = meas(it, g),
      tried = [],
      idx = { W: base.iw, D: base.id, H: 1 };
    edit(
      () => {
        const sc = it.resize ? [...it.resize] : [1, 1, 1];
        for (const a of $('szLock').checked ? ['W', 'D', 'H'] : [k]) {
          const t = a === k ? val : cur[a] * r,
            i = idx[a];
          if (!(t > 0) || !isFinite(t) || !(base.s[i] > 0)) continue; // a size of 0 cannot be scaled
          const n = native(it, a);
          if (n) {
            n.set(n.exact ? t : (n.get() * t) / base.s[i]);
            sc[i] = 1;
          } else sc[i] = clampSc(t / base.s[i]);
          if (!n || !n.exact) tried.push({ n, i, t });
        }
        storeScale(it, sc);
      },
      { item: it.id },
    );
    if (it.glb) return; // the glb swap lands later and sets the size: base.s already is the model's
    for (let pass = 0; pass < 2; pass++) {
      // measure the rebuilt item: a key the builder ignores or pads, or a body that changed, falls back to resize
      const g2 = (itemGroups.get(it.id) || [])[0];
      if (!g2) return;
      const m = meas(it, g2),
        sc = it.resize ? [...it.resize] : [1, 1, 1];
      let miss = false;
      for (const f of tried) {
        if (Math.abs(m.s[f.i] * sc[f.i] - f.t) <= 0.005) continue;
        miss = true;
        if (f.n) {
          f.n.undo();
          f.n = null;
          sc[f.i] = clampSc(f.t / base.s[f.i]);
        } else sc[f.i] = clampSc(f.t / m.s[f.i]);
      }
      if (!miss) return;
      storeScale(it, sc);
      persist();
      rebuildItem(it.id);
      reselect();
      markGood();
    }
  };
});
$('szReset').onclick = () => {
  if (sel && sel.kind === 'item' && itemOf(sel.id).resize)
    edit(
      () => {
        delete itemOf(sel.id).resize;
      },
      { item: sel.id },
    );
};

/* ---------- actions ---------- */
function rotate(deg) {
  if (!sel || sel.kind !== 'item') return;
  const it = itemOf(sel.id);
  if (!(
    DESIGNS[it.type] ||
    it.type === 'product' ||
    ROT_WALL.has(it.type) ||
    (it.type === 'bed' && it.pos)
  ))
    return;
  edit(
    () => {
      let r = it.rot || 0;
      if (it.lookAt) {
        r = Math.round(
          (Math.atan2(it.lookAt[0] - it.pos[0], it.lookAt[1] - it.pos[1]) * 180) / Math.PI,
        );
        delete it.lookAt;
      }
      it.rot = (((r + deg) % 360) + 360) % 360;
    },
    { item: it.id },
  );
}
export const freshId = (base) => {
  let n = 2,
    id = base;
  while (plan.items.some((i) => i.id === id)) id = `${base}-${n++}`;
  return id;
};
function duplicate() {
  if (!sel || sel.kind !== 'item') return;
  const src = itemOf(sel.id),
    it = structuredClone(src),
    mv = mover(it);
  it.id = freshId(src.id.replace(/-\d+$/, ''));
  if (mv) mv.move(mv.axis === 'y' ? 0 : 0.3, mv.axis === 'x' ? 0 : 0.3);
  edit(() => plan.items.push(it), { item: it.id });
  select({ kind: 'item', id: it.id });
}
function remove() {
  if (!sel || sel.kind !== 'item') return;
  const id = sel.id;
  sel = null;
  edit(
    () => {
      plan.items.splice(
        plan.items.findIndex((i) => i.id === id),
        1,
      );
    },
    { item: id },
  );
}
export const ADD_LABELS = [
  msg('add:nightstand'),
  msg('add:planter · fig'),
  msg('add:planter · snake'),
  msg('add:planter · olive'),
  msg('add:rug'),
  msg('add:vanity stool'),
  msg('add:table decor + pendants'),
  msg('add:bed'),
];
const ADD = {
  nightstand: { type: 'nightstand' },
  'planter · fig': { type: 'planter', plant: 'fig', scale: 1 },
  'planter · snake': { type: 'planter', plant: 'snake', scale: 1 },
  'planter · olive': { type: 'planter', plant: 'olive', scale: 1 },
  rug: { type: 'rug', material: 'rug', radius: 0.05, h: [0, 0.012] },
  'vanity stool': { type: 'vanityStool' },
  'table decor + pendants': { type: 'tableDecor' },
  bed: {
    type: 'bed',
    name: 'Bed',
    size: [1.6, 2.0],
    rot: 0,
    materials: { accent: 'velvetTerra', duvet: 'linenSand', throw: 'velvetSage' },
  },
};
{
  const s = $('addType');
  Object.entries(DESIGNS).forEach(([k, d]) => s.add(new Option(t(d.label), 'catalog:' + k)));
  Object.keys(ADD).forEach((k) => s.add(new Option(t(`add:${k}`), k)));
  s.add(new Option(t('Shop product…'), 'shop'));
}
function addProduct(product) {
  const it = {
    id: freshId('product'),
    type: 'product',
    product,
    pos: [r2(controls.target.x), r2(controls.target.z)],
    rot: 0,
  };
  edit(() => plan.items.push(it), { item: it.id });
  select({ kind: 'item', id: it.id });
}
function addItem() {
  const key = $('addType').value,
    x = r2(controls.target.x),
    y = r2(controls.target.z);
  let it;
  if (key === 'shop') {
    openPicker(addProduct);
    return;
  }
  if (key.startsWith('catalog:')) it = { type: key.slice(8), variant: 0, pos: [x, y] };
  else {
    it = structuredClone(ADD[key]);
    if (it.type === 'rug') it.rect = [x - 0.8, y - 0.5, x + 0.8, y + 0.5];
    else it.pos = [x, y];
  }
  it.id = freshId(it.type.toLowerCase());
  edit(() => plan.items.push(it), { item: it.id });
  select({ kind: 'item', id: it.id });
}
let copyTick = 0;
async function copyChanges() {
  const lines = describe(PUBLISHED, plan),
    text = lines.length ? lines.join('\n') : 'no changes';
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch (e) {}
  const out = $('changeText');
  out.hidden = false;
  out.value = text;
  if (!ok) out.select();
  const base = ok ? t('copied') : t('select and copy');
  $('changeCount').textContent = copyTick++ % 2 ? base + '\u00A0' : base;
}
$('rotL').onclick = (ev) => rotate(ev.shiftKey ? -15 : -90);
$('rotR').onclick = (ev) => rotate(ev.shiftKey ? 15 : 90);
$('dupBtn').onclick = duplicate;
$('delBtn').onclick = remove;
$('selDone').onclick = () => {
  select(null);
  $('move')?.focus();
};
$('addBtn').onclick = addItem;
$('shopBtn').onclick = () => openPicker(addProduct);
$('undoBtn').onclick = undo;
$('redoBtn').onclick = redo;
$('resetPlan').onclick = () => {
  if (isHeld()) return startOver();
  if (isEmpty(diffPlan(PUBLISHED, plan))) return;
  if (
    syncActive() &&
    !confirm(t('Reset to the published plan? This resets the plan on all devices.'))
  )
    return;
  resetPlan();
};
$('exportPlan').onclick = () => download(`${PROJECT}.json`, JSON.stringify(plan, null, 1));
$('importPlan').onclick = () => $('importFile').click();
$('importFile').onchange = async (ev) => {
  const f = ev.target.files[0];
  if (!f) return;
  try {
    const next = JSON.parse(await f.text());
    if (!next.items || !next.walls || !next.rooms) throw new Error(t('not a plan file'));
    const question = importQuestion(next, [plan, PUBLISHED]);
    if (question && !confirm(question)) {
      ev.target.value = '';
      return;
    }
    if (next.items.some((i) => i.type === 'product')) await ensureProducts();
    for (const k of KEEP_META)
      if (PUBLISHED.meta[k] && next.meta && !(k in next.meta)) next.meta[k] = PUBLISHED.meta[k];
    const before = snapshot();
    try {
      pushUndo(before);
      restore(JSON.stringify(withDefaults(next)));
    } catch (e) {
      undoStack.pop();
      restore(before);
      throw e;
    }
  } catch (e) {
    alert(t('Import failed: {0}', e.message));
  }
  ev.target.value = '';
};
$('copyChanges').onclick = copyChanges;

/* ---------- layout variant slots ---------- */
function loadVariants() {
  try {
    return JSON.parse(localStorage.getItem(VKEY) || '{}') || {};
  } catch (e) {
    return {};
  }
}
function saveVariants(v) {
  try {
    localStorage.setItem(VKEY, JSON.stringify(v));
  } catch (e) {}
}
function refreshSlotOptions() {
  const s = $('planSlot');
  if (!s) return;
  const v = loadVariants();
  for (const o of s.options)
    if (o.value)
      o.textContent = v[o.value]
        ? t('Variant {0} (saved)', o.value.toUpperCase())
        : t('Variant {0}', o.value.toUpperCase());
}
function storeSlot(slot) {
  if (VIEWER) return;
  const v = loadVariants();
  v[slot] = { patch: diffPlan(PUBLISHED, plan), savedAt: Date.now() };
  saveVariants(v);
  refreshSlotOptions();
  $('changeCount').textContent = t('saved Variant {0}', slot.toUpperCase());
}
refreshSlotOptions();
if ($('saveSlot'))
  $('saveSlot').onclick = () => {
    const s = $('planSlot'),
      slot = (s && s.value) || 'a';
    if (s) s.value = slot;
    storeSlot(slot);
  };
if ($('planSlot'))
  $('planSlot').onchange = async () => {
    const slot = $('planSlot').value;
    if (!slot) return;
    const v = loadVariants();
    if (!v[slot]) {
      storeSlot(slot);
      return;
    }
    const before = snapshot();
    try {
      const next = withDefaults(applyPatch(PUBLISHED, v[slot].patch));
      if (next.items.some((i) => i.type === 'product')) await ensureProducts();
      pushUndo(before);
      redoStack.length = 0;
      sel = null;
      restore(JSON.stringify(next));
      $('changeCount').textContent = t('loaded Variant {0}', slot.toUpperCase());
    } catch (e) {
      if (undoStack[undoStack.length - 1] === before) undoStack.pop();
      alert(t('Could not load variant: {0}', e.message));
    }
  };

window.__editor = {
  model: (id) => {
    const g = (itemGroups.get(id) || [])[0];
    return g && g.userData.model;
  },
  footprint: (id) => {
    const f = footprints(plan, planGeom(plan)).find((f) => f.id === id);
    return f && f.rects[0];
  },
  box: (id) => {
    const bb = new THREE.Box3();
    (itemGroups.get(id) || []).forEach((g) => bb.expandByObject(g));
    return [...bb.min.toArray(), ...bb.max.toArray()];
  },
  plan,
  screen: (x, y, z) => {
    const p = new V3(x, z, y).project(camera);
    return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight];
  }, // test hook: plan point (x, y, height) to page pixels
  select,
  edit,
  tryEdit,
  undo,
  redo,
  moveWall,
  describe: () => describe(PUBLISHED, plan),
}; // for tools/ scripts and the console

/* ---------- shared 3D guides & tape measure (pre-allocated to avoid buffer/VAO churn) ---------- */
function makeGuideLine(color, order) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const m = new THREE.LineBasicMaterial({
    color,
    depthTest: false,
    transparent: true,
    opacity: 0.88,
  });
  const l = new THREE.Line(g, m);
  l.renderOrder = order;
  l.frustumCulled = false;
  l.visible = false;
  l.userData.shared = true;
  return l;
}
function setGuideLine(line, x1, y1, z1, x2, y2, z2) {
  const p = line.geometry.attributes.position;
  p.setXYZ(0, x1, y1, z1);
  p.setXYZ(1, x2, y2, z2);
  p.needsUpdate = true;
  line.geometry.computeBoundingSphere();
  line.visible = true;
}
const guideX = makeGuideLine(0x1f56b5, 12),
  guideZ = makeGuideLine(0x1f56b5, 12);
scene.add(guideX, guideZ);
// outline of the opening that follows the pointer while the scene rebuild waits for the pointer to rest
const opGhost = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
  new THREE.LineBasicMaterial({ color: 0xc4552f, depthTest: false, transparent: true }),
);
opGhost.renderOrder = 12;
opGhost.frustumCulled = false;
opGhost.visible = false;
opGhost.userData.shared = true;
scene.add(opGhost);
function showGhost(w, q) {
  const r = wallRect(w),
    k = KIND[q.type] || {},
    sill = k.sill || 0,
    head = k.head || 2.1,
    x = wallAxis(w) === 'x';
  opGhost.scale.set(x ? q.w : r[2] - r[0] + 0.06, head - sill, x ? r[3] - r[1] + 0.06 : q.w);
  opGhost.position.set(
    x ? q.at + q.w / 2 : (r[0] + r[2]) / 2,
    (head + sill) / 2,
    x ? (r[1] + r[3]) / 2 : q.at + q.w / 2,
  );
  opGhost.visible = true;
  state.dirty = true;
}
const measureGroup = new THREE.Group();
measureGroup.visible = false;
measureGroup.userData.shared = true;
const measureLine = makeGuideLine(0xab3d18, 13);
const markerGeo = new THREE.SphereGeometry(0.035, 12, 8),
  markerMat = new THREE.MeshBasicMaterial({ color: 0xab3d18, depthTest: false });
const m0 = new THREE.Mesh(markerGeo, markerMat),
  m1 = new THREE.Mesh(markerGeo, markerMat);
m0.renderOrder = m1.renderOrder = 13;
m0.frustumCulled = m1.frustumCulled = false;
m0.userData.shared = m1.userData.shared = true;
measureGroup.add(measureLine, m0, m1);
scene.add(measureGroup);
let measureMode = false,
  measureStart = null;
function setMeasure(on) {
  measureMode = !!on;
  measureStart = null;
  if ($('measureBtn')) $('measureBtn').setAttribute('aria-pressed', String(measureMode));
  if (!measureMode) {
    measureGroup.visible = false;
    updateBar();
  } else $('changeCount').textContent = t('Measure: click 1st point…');
  renderer.domElement.style.cursor = measureMode ? 'crosshair' : '';
  state.dirty = true;
}
if ($('measureBtn')) $('measureBtn').onclick = () => setMeasure(!measureMode);
function pickPoint(ev) {
  aim(ev);
  for (const h of ray.intersectObject(world, true)) {
    if (!h.object.isMesh || h.object.material === M.sheer) continue;
    let o = h.object,
      vis = true;
    for (let p = o; p; p = p.parent) if (!p.visible) vis = false;
    if (vis) return h.point.clone();
  }
  dragPlane.set(new V3(0, 1, 0), 0);
  return ray.ray.intersectPlane(dragPlane, hitP) ? hitP.clone() : null;
}

/* ---------- edit mode, dragging with snapping, keyboard ---------- */
export function setMove(on) {
  if (on && VIEWER) return;
  if (on) {
    state.leaveWalk?.();
    state.leaveElec?.();
    state.leaveLists?.();
    state.leaveWardrobe?.();
    if (state.photo) setPhoto(false);
    ensureProducts();
  }
  if (!on) cancelOp();
  state.moveMode = on;
  $('move').setAttribute('aria-pressed', on);
  bar.hidden = !on;
  on ? setHint(EDIT_HINT) : resetHint();
  if (!on) {
    setMeasure(false);
    select(null);
  }
  updateBar();
  renderer.domElement.style.cursor = '';
}
state.leaveMove = () => setMove(false);
$('move').onclick = () => setMove(!state.moveMode);
$('move').hidden = VIEWER;
function snapAxis(lo, hi, d, faces, free) {
  if (free) return { d: r2(d), snap: null };
  let best = null,
    snap = null;
  for (const f of faces)
    for (const e of [lo, hi]) {
      const c = f - (e + d);
      if (Math.abs(c) < SNAP && (best === null || Math.abs(c) < Math.abs(best))) {
        best = c;
        snap = f;
      }
    }
  return best !== null
    ? { d: d + best, snap }
    : { d: Math.round((lo + d) / GRID) * GRID - lo, snap: null };
}
function overlap2d(a, b) {
  const ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]),
    oz = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return [ox, oz];
}
// a press on an unselected wall selects it only if it ends as a click: a drag just orbits
let wallPress = null;
const CLICK_SLOP = 6; // px
stage.addEventListener(
  'pointerdown',
  (ev) => {
    wallPress = null; // a second finger ends the click too
    if (!state.moveMode || ev.button !== 0 || drag) return;
    if (measureMode) {
      const pt = pickPoint(ev);
      if (!pt) return;
      ev.stopPropagation();
      if (!measureStart) {
        measureStart = pt;
        m0.position.copy(pt);
        m0.visible = true;
        m1.visible = false;
        measureLine.visible = false;
        measureGroup.visible = true;
        $('changeCount').textContent = t('Measure: click 2nd point…');
      } else {
        m1.position.copy(pt);
        m1.visible = true;
        setGuideLine(
          measureLine,
          measureStart.x,
          measureStart.y + 0.01,
          measureStart.z,
          pt.x,
          pt.y + 0.01,
          pt.z,
        );
        const dx = Math.abs(pt.x - measureStart.x),
          dz = Math.abs(pt.z - measureStart.z),
          dist = pt.distanceTo(measureStart);
        measureStart = null;
        $('changeCount').textContent = t(
          'Measured: {0} m (Δx {1} · Δz {2} m)',
          dist.toFixed(2),
          dx.toFixed(2),
          dz.toFixed(2),
        );
      }
      state.dirty = true;
      return;
    }
    const h = pick(ev);
    if (!h) return;
    const selected = sel?.kind === h.kind && sel.id === h.id,
      target = { kind: h.kind, id: h.id };
    if (h.kind === 'wall') {
      const w = wallOf(h.id),
        ax = wallAxis(w),
        oi = openingAt(w, ax === 'x' ? h.point.x : h.point.z);
      if (oi >= 0) {
        select(target);
        ev.stopPropagation();
        dragPlane.set(new V3(0, 1, 0), -h.point.y);
        ray.ray.intersectPlane(dragPlane, hitP); // an opening slides, the wall stays
        drag = {
          id: ev.pointerId,
          start: hitP.clone(),
          objs: [],
          op: { wall: w.id, i: oi, oid: w.openings[oi].id, ax, at: w.openings[oi].at },
          built: w.openings[oi].at,
          d: 0,
          moved: false,
        };
        controls.enabled = false;
        renderer.domElement.setPointerCapture(ev.pointerId);
        renderer.domElement.style.cursor = 'grabbing';
        return;
      }
      // a measured wall moves only after an earlier click selected it; until then the drag orbits
      if (!selected) {
        if (ev.isPrimary) wallPress = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, target };
        return;
      }
    }
    select(target);
    ev.stopPropagation();
    const objs = objectsOf(sel),
      bb = new THREE.Box3();
    objs.forEach((o) => {
      if (!o.isLight) bb.expandByObject(o);
    });
    let mv = null,
      axis;
    if (h.kind === 'item') {
      mv = mover(itemOf(h.id));
      if (!mv) return;
      axis = mv.axis || null;
    } else axis = wallAxis(wallOf(h.id)) === 'x' ? 'y' : 'x';
    // faces to snap to and solid obstacles for live collision & clearance readout
    const fx = [],
      fy = [],
      obs = [],
      bb2 = [bb.min.x, bb.min.z, bb.max.x, bb.max.z];
    if (h.kind === 'item') {
      const addOb = (id, rect) => {
        const [ox, oz] = overlap2d(bb2, rect);
        if (ox <= 0.02 || oz <= 0.02) obs.push({ id, rect });
      };
      for (const w of plan.walls) {
        const r = wallRect(w);
        fx.push(r[0], r[2]);
        fy.push(r[1], r[3]);
        addOb(w.id, r);
      }
      for (const b of plan.blocks) {
        fx.push(b.rect[0], b.rect[2]);
        fy.push(b.rect[1], b.rect[3]);
        addOb(b.id, b.rect);
      }
      for (const [id, gs] of itemGroups) {
        if (id === h.id) continue;
        for (const g of gs) {
          const b = new THREE.Box3().setFromObject(g);
          if (
            b.max.z >= bb.min.z - 0.5 &&
            b.min.z <= bb.max.z + 0.5 &&
            b.max.x >= bb.min.x - 0.5 &&
            b.min.x <= bb.max.x + 0.5
          ) {
            fx.push(b.min.x, b.max.x);
            fy.push(b.min.z, b.max.z);
          }
          if (bb.max.y >= 0.08 && bb.min.y <= 1.8 && b.max.y >= 0.08 && b.min.y <= 1.8)
            addOb(id, [b.min.x, b.min.z, b.max.x, b.max.z]);
        }
      }
    }
    dragPlane.set(new V3(0, 1, 0), -h.point.y);
    ray.ray.intersectPlane(dragPlane, hitP);
    drag = {
      id: ev.pointerId,
      start: hitP.clone(),
      objs,
      home: objs.map((o) => o.position.clone()),
      bb,
      mv,
      axis,
      fx,
      fy,
      obs,
      dx: 0,
      dy: 0,
      moved: false,
    };
    controls.enabled = false;
    renderer.domElement.setPointerCapture(ev.pointerId);
    renderer.domElement.style.cursor = 'grabbing';
  },
  { capture: true },
);
renderer.domElement.addEventListener('pointermove', (ev) => {
  const p = wallPress;
  if (p?.id === ev.pointerId && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > CLICK_SLOP)
    wallPress = null;
  if (drag && ev.pointerId === drag.id) {
    aim(ev);
    if (!ray.ray.intersectPlane(dragPlane, hitP)) return;
    if (drag.op) {
      const o = drag.op,
        w = wallOf(o.wall),
        q = opOf(w, o),
        d = o.ax === 'x' ? hitP.x - drag.start.x : hitP.z - drag.start.z;
      if (!q || !state.moveMode) {
        cancelOp();
        return;
      }
      if (Math.abs(d) > 0.02) drag.moved = true;
      const nat = slideOpening(w, q, d, ev.shiftKey, o.at);
      drag.d = r2(nat - o.at); // live preview: plan only, saved on release
      if (q.at !== nat) {
        q.at = nat;
        const d0 = drag;
        showGhost(w, q);
        clearTimeout(d0.tm); // one pending rebuild, run when the pointer has rested
        d0.tm = setTimeout(() => {
          if (drag !== d0) return;
          d0.built = q.at;
          buildAll();
          reselect();
          opGhost.visible = false;
        }, 120);
      }
      $('selpos').textContent =
        `${o.wall} · ${q.id || t('opt:opening')} ${drag.d >= 0 ? '+' : ''}${drag.d.toFixed(2)} ${t('m')}`;
      return;
    }
    let dx = hitP.x - drag.start.x,
      dy = hitP.z - drag.start.z;
    if (Math.hypot(dx, dy) > 0.02) drag.moved = true;
    const sx =
      drag.axis === 'y'
        ? { d: 0, snap: null }
        : snapAxis(drag.bb.min.x, drag.bb.max.x, dx, drag.fx, ev.shiftKey);
    const sz =
      drag.axis === 'x'
        ? { d: 0, snap: null }
        : snapAxis(drag.bb.min.z, drag.bb.max.z, dy, drag.fy, ev.shiftKey);
    dx = sx.d;
    dy = sz.d;
    drag.dx = dx;
    drag.dy = dy;
    drag.objs.forEach((o, i) => {
      o.position.x = drag.home[i].x + dx;
      o.position.z = drag.home[i].z + dy;
    });
    boxes.forEach((b) => b.update());
    if (sx.snap !== null)
      setGuideLine(
        guideX,
        sx.snap,
        0.02,
        drag.bb.min.z + dy - 1.2,
        sx.snap,
        0.02,
        drag.bb.max.z + dy + 1.2,
      );
    else guideX.visible = false;
    if (sz.snap !== null)
      setGuideLine(
        guideZ,
        drag.bb.min.x + dx - 1.2,
        0.02,
        sz.snap,
        drag.bb.max.x + dx + 1.2,
        0.02,
        sz.snap,
      );
    else guideZ.visible = false;
    let hit = '',
      clearMin = Infinity;
    if (drag.obs.length) {
      const cur = [drag.bb.min.x + dx, drag.bb.min.z + dy, drag.bb.max.x + dx, drag.bb.max.z + dy];
      for (const o of drag.obs) {
        const [ox, oz] = overlap2d(cur, o.rect);
        if (ox > 0.03 && oz > 0.03) {
          hit = o.id;
          break;
        }
        const gap = Math.hypot(
          Math.max(0, o.rect[0] - cur[2], cur[0] - o.rect[2]),
          Math.max(0, o.rect[1] - cur[3], cur[1] - o.rect[3]),
        );
        if (gap < clearMin) clearMin = gap;
      }
      boxes.forEach((b) => b.material.color.setHex(hit ? 0xd0342c : 0x2f6fd8));
    }
    markShadows();
    const extra = hit
      ? ` · ${t('overlaps {0}', hit)}`
      : clearMin < 2.5
        ? ` · ${t('clear {0} m', clearMin.toFixed(2))}`
        : '';
    $('selpos').textContent =
      `${sel.id} · ${t('moved {0}, {1} m', dx.toFixed(2), dy.toFixed(2))}${extra}`;
    return;
  }
  if (state.moveMode && ev.pointerType === 'mouse' && !ev.buttons)
    renderer.domElement.style.cursor = measureMode ? 'crosshair' : pick(ev) ? 'grab' : '';
});
// ends an opening drag: original `at` back in the plan (one undo step on commit), scene rebuilt if it shows another position
function stopOp(d, commit) {
  drag = null;
  clearTimeout(d.tm);
  opGhost.visible = false;
  state.dirty = true;
  controls.enabled = true;
  renderer.domElement.style.cursor = measureMode ? 'crosshair' : 'grab';
  try {
    renderer.domElement.releasePointerCapture(d.id);
  } catch (e) {}
  const w = wallOf(d.op.wall),
    q = opOf(w, d.op);
  if (q) q.at = d.op.at;
  if (commit && q && d.moved && d.d)
    edit(() => {
      q.at = r2(d.op.at + d.d);
    });
  else if (d.built !== d.op.at) {
    buildAll();
    reselect();
  } else if (sel) renderPanel();
}
function cancelOp() {
  if (drag?.op) stopOp(drag, false);
}
function endDrag(ev) {
  if (wallPress?.id === ev.pointerId) {
    if (ev.type === 'pointerup') select(wallPress.target);
    wallPress = null;
  }
  if (!drag || ev.pointerId !== drag.id) return;
  const d = drag;
  drag = null;
  controls.enabled = true;
  renderer.domElement.style.cursor = measureMode ? 'crosshair' : 'grab';
  guideX.visible = guideZ.visible = false;
  state.dirty = true;
  try {
    renderer.domElement.releasePointerCapture(ev.pointerId);
  } catch (e) {}
  if (d.op) {
    stopOp(d, true);
    return;
  }
  const dx = r2(d.dx),
    dy = r2(d.dy);
  if (d.moved && (dx || dy)) {
    if (sel.kind === 'item') edit(() => d.mv.move(dx, dy), { item: sel.id });
    else edit(() => moveWall(wallOf(sel.id), d.axis === 'x' ? dx : dy));
  } else {
    d.objs.forEach((o, i) => o.position.copy(d.home[i]));
    boxes.forEach((b) => b.material.color.setHex(sel?.kind === 'wall' ? 0xc4552f : 0x2f6fd8));
    markShadows();
  }
}
renderer.domElement.addEventListener('pointerup', endDrag);
renderer.domElement.addEventListener('pointercancel', (ev) => {
  if (drag?.op) cancelOp();
  else endDrag(ev);
});
addEventListener('blur', cancelOp);
addEventListener('keydown', (ev) => {
  if (
    !state.moveMode ||
    ev.isComposing ||
    ev.keyCode === 229 ||
    document.querySelector('dialog:modal')
  )
    return;
  if (ev.key === 'Escape' && measureMode) {
    ev.preventDefault();
    setMeasure(false);
    return;
  }
  if (ev.key === 'Escape' && drag?.op) {
    ev.preventDefault();
    cancelOp();
    return;
  }
  if (ev.key === 'Escape' && sel) {
    ev.preventDefault();
    select(null);
    $('move')?.focus();
    return;
  }
  const act = document.activeElement,
    tag = act?.tagName || '';
  if (/INPUT|SELECT|TEXTAREA|BUTTON|SUMMARY|A/.test(tag) || act?.isContentEditable) return;
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
    ev.preventDefault();
    ev.shiftKey ? redo() : undo();
    return;
  }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
    ev.preventDefault();
    redo();
    return;
  }
  if (!sel) return;
  if (sel.kind !== 'item') return;
  const st = ev.shiftKey ? 0.1 : 0.01,
    dir = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[
      ev.key
    ],
    it = itemOf(sel.id);
  if (dir) {
    const mv = mover(it);
    if (!mv) return;
    ev.preventDefault();
    const dx = mv.axis === 'y' ? 0 : dir[0],
      dy = mv.axis === 'x' ? 0 : dir[1];
    if (dx || dy) edit(() => mv.move(dx, dy), { item: it.id });
  } else if (ev.key === 'r' || ev.key === 'R') rotate(ev.shiftKey ? 15 : 90);
  else if (ev.key === 'Delete' || ev.key === 'Backspace') {
    ev.preventDefault();
    remove();
  }
});
