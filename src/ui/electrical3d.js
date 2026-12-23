// 3D overlay of the electrical points: markers, drop lines and switch links from the same entities as the 2D drawing; labels via dims.js.
import * as THREE from 'three';
import { H, camera, controls, scene, state } from '../scene.js';
import { nightLights } from '../lighting.js';
import { plan } from '../plan/plan.js';
import { pointInPoly } from '../plan/geom.js';
import { entities, links, r2 } from '../plan/electrical.js';
import { addLabel, labels } from './dims.js';
import { noteText as tn, t } from '../i18n.js';

export const elecGroup = new THREE.Group();
scene.add(elecGroup);
elecGroup.visible = false;
const COLOR = {
    socket: 0x1e6fd9,
    ip44: 0x14a3a3,
    tvdata: 0x8a3ffc,
    switch: 0xe07a10,
    light: 0xf2c200,
  },
  mats = {},
  geo = {
    socket: new THREE.BoxGeometry(0.08, 0.08, 0.03),
    sw: new THREE.SphereGeometry(0.035, 12, 8),
    disc: new THREE.CircleGeometry(0.09, 20),
  };
const mat = (cls, M = THREE.MeshBasicMaterial, o = {}, dim = false) =>
  (mats[cls + M.name + dim] ||= Object.assign(
    new M({
      color: COLOR[cls],
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      ...(dim ? { transparent: true, opacity: 0.15 } : {}),
      ...o,
    }),
    { userData: { noFast: true, shared: true } },
  ));
let mine = [],
  items = [],
  cur = null,
  last = null; // items: markers and lines with their room, dimmed when another room is current
const noPick = (o) => {
  o.raycast = () => {};
  o.renderOrder = 999;
  return o;
};

function fixedLamps() {
  const v = new THREE.Vector3(),
    out = [];
  for (const l of nightLights) {
    let o = null;
    for (let p = l; p && !o; p = p.parent) o = p.userData?.item || null;
    const it = o && plan.items.find((i) => i.id === o);
    if (it && (it.type === 'light' || it.type === 'sconce')) continue;
    l.getWorldPosition(v);
    out.push({ x: r2(v.x), y: r2(v.z), h: v.y, lm: l.userData.lm || 0, k: l.userData.k, owner: o });
  }
  return out;
}
export { fixedLamps };

function clear() {
  elecGroup.children.forEach(
    (c) => c.geometry && !Object.values(geo).includes(c.geometry) && c.geometry.dispose(),
  );
  elecGroup.clear();
  for (const L of mine) {
    L.el.remove();
    const i = labels.indexOf(L);
    if (i >= 0) labels.splice(i, 1);
  }
  mine = [];
  items = [];
  cur = null;
  state.elecRoom = null;
}
function rebuild() {
  clear();
  if (!state.showElec) return;
  const ents = entities(plan, fixedLamps()),
    drop = {},
    hasPos = new Map();
  for (const e of ents) {
    const cls =
        e.cat === 'socket'
          ? e.kind === 'ip44'
            ? 'ip44'
            : e.kind === 'tv' || e.kind === 'data'
              ? 'tvdata'
              : 'socket'
          : e.cat === 'switch'
            ? 'switch'
            : 'light',
      n = e.a ? [e.a.nx, e.a.ny] : [0, 0],
      off = e.cat === 'light' ? 0.08 : e.cat === 'switch' ? 0.03 : 0.02;
    const x = e.x + n[0] * off,
      z = e.y + n[1] * off;
    hasPos.set(e, [x, e.h, z]);
    let m;
    const o = e.cat === 'light' ? { side: THREE.DoubleSide } : {};
    if (e.cat === 'socket') {
      m = new THREE.Mesh(geo.socket, mat(cls));
      m.rotation.y = Math.atan2(n[0], n[1]);
    } else if (e.cat === 'switch') m = new THREE.Mesh(geo.sw, mat(cls));
    else {
      m = new THREE.Mesh(geo.disc, mat(cls, THREE.MeshBasicMaterial, o));
      m.rotation.x = -Math.PI / 2;
      if (e.fixed) m.scale.setScalar(0.55);
    }
    m.position.set(x, e.h, z);
    elecGroup.add(noPick(m));
    items.push({
      obj: m,
      cls,
      room: e.room,
      norm: m.material,
      dim: mat(cls, THREE.MeshBasicMaterial, o, true),
    });
    if (e.a) (drop[`${cls}|${e.room}`] ||= []).push(x, e.h, z, x, 0, z);
    if (e.cat !== 'light')
      mine.push(
        Object.assign(
          addLabel(
            x,
            z,
            e.h + 0.07,
            [
              `${t('h')} ${e.h.toFixed(2)}${e.note ? ` · ${tn(e.note)}` : ''}${e.auto ? ` · ${t('auto (door)')}` : ''}`,
            ],
            'dim elec',
            'elec',
          ),
          { room: e.room },
        ),
      );
  }
  for (const [key, v] of Object.entries(drop)) {
    const [cls, room] = key.split('|'),
      l = noPick(
        new THREE.LineSegments(
          new THREE.BufferGeometry().setAttribute(
            'position',
            new THREE.Float32BufferAttribute(v, 3),
          ),
          mat(cls, THREE.LineBasicMaterial),
        ),
      );
    elecGroup.add(l);
    items.push({
      obj: l,
      room: room === 'null' ? null : room,
      norm: l.material,
      dim: mat(cls, THREE.LineBasicMaterial, {}, true),
    });
  }
  const lk = {};
  for (const { from, to } of links(ents))
    (lk[from.room] ||= []).push(...hasPos.get(from), ...hasPos.get(to));
  for (const [room, v] of Object.entries(lk)) {
    const g = new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.Float32BufferAttribute(v, 3),
      ),
      o = { dashSize: 0.08, gapSize: 0.06 },
      l = noPick(new THREE.LineSegments(g, mat('switch', THREE.LineDashedMaterial, o)));
    l.computeLineDistances();
    elecGroup.add(l);
    items.push({
      obj: l,
      room: room === 'null' ? null : room,
      norm: l.material,
      dim: mat('switch', THREE.LineDashedMaterial, o, true),
    });
  }
  state.elecRoom = null;
  roomTick(true);
}
// the room the viewer is in (walk: the walk position; else orbit target, then camera); markers of other rooms dim, or hide with "This room only". Top and outside views: none (room-only keeps the last room).
function roomTick(force) {
  if (!state.showElec) return;
  let r = null;
  for (const p of state.walk ? [camera.position] : [controls.target, camera.position]) {
    if (p.y < H) r = plan.rooms.find((q) => pointInPoly(q.poly, p.x, p.z));
    if (r) break;
  }
  if (r) last = r.id;
  const only = state.elecRoomOnly,
    id = only ? (r ? r.id : last) : r ? r.id : null;
  if (id === cur && !force) return;
  cur = state.elecRoom = id;
  for (const i of items) {
    const other = id && i.room !== id;
    i.obj.visible = !(only && other);
    const m = other ? i.dim : i.norm;
    if (i.obj.material !== m) i.obj.material = m;
  }
}
state.elecTick = () => roomTick(false);
// screen labels: nudge a label up or down until it clears the ones placed before it this frame
export function nudge(l, px, py, placed) {
  const w = (l.w ||= l.el.offsetWidth || 120),
    h = 16;
  for (let k = 0; k < 9; k++) {
    const y = py + (k ? (k % 2 ? -1 : 1) * Math.ceil(k / 2) * h : 0),
      r = [px - w / 2, y - h / 2, px + w / 2, y + h / 2];
    if (!placed.some((q) => r[0] < q[2] && q[0] < r[2] && r[1] < q[3] && q[1] < r[3])) {
      placed.push(r);
      return y;
    }
  }
  return py;
}
const sync = () => {
  elecGroup.visible = state.showElec && !state.photo;
};
const prev = state.syncDims;
state.syncDims = () => {
  prev?.();
  sync();
};
state.rebuildElec3d = rebuild;
const ROOMKEY = 'palace1-elec-roomonly';
const syncRoomBtn = () => {
  const b = document.getElementById('telecroom');
  if (!b) return;
  b.hidden = !state.showElec;
  b.setAttribute('aria-pressed', String(state.elecRoomOnly));
};
try {
  state.elecRoomOnly = localStorage.getItem(ROOMKEY) === '1';
} catch (e) {
  /* session only */
}
export function setShow3d(on) {
  state.showElec = !!on;
  if (!on) last = null;
  rebuild();
  sync();
  syncRoomBtn();
  state.dirty = true;
  document.getElementById('telec')?.setAttribute('aria-pressed', String(!!on));
}
export function setRoomOnly(on) {
  state.elecRoomOnly = !!on;
  try {
    localStorage.setItem(ROOMKEY, on ? '1' : '0');
  } catch (e) {
    /* session only */
  }
  syncRoomBtn();
  roomTick(true);
  state.dirty = true;
}
export const count3d = () => {
  const c = { room: cur };
  for (const i of items) if (i.cls && i.obj.visible) c[i.cls] = (c[i.cls] || 0) + 1;
  return c;
};
export const info3d = () => ({
  room: cur,
  dimmed: items.filter((i) => i.obj.material === i.dim).length,
  labels: mine.map((L) => ({ room: L.room, hidden: L.el.hidden })),
}); // test hook
