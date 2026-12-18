import { M, textured } from '../materials.js';
import * as THREE from 'three';
import { beginG, endG } from '../primitives.js';
import { state, markShadows } from '../scene.js';
import { instance } from '../assets.js';
import { fastSync } from '../fast.js';
import { disposeObject } from '../dispose.js';
import { frameSpec } from '../plan/plan.js';
import { frame } from '../plan/frame.js';

// frame + length + depth for a wall-attached item
export function framed(it) {
  const sp = frameSpec(it);
  return { F: frame(sp), L: sp.len, D: sp.depth, sp };
}
export const mat = (name, fallback) => M[name || fallback];
export const group = (it, fn, name) => {
  beginG(name || it.name || it.type);
  fn();
  const g = state.CUR;
  endG();
  return g;
};
export const body = (it, fn) => {
  const g = state.CUR,
    n = g.children.length;
  fn();
  if (it.glb)
    g.children.slice(n).forEach((c) => {
      c.userData.glbBody = true;
    });
}; // marks what a glb model replaces
const warned = new Set();
// it.glb: swap the marked body meshes of a wall-attached item for a model, placed in the wall frame (back on the wall, front out); the parametric build stays if the file is missing
export const glbPathOk = (p) =>
  typeof p === 'string' && /^assets\/[\w/.-]+\.glb$/.test(p) && !p.split('/').includes('..');
const pos = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0,
  num = (v) => (Number.isFinite(v) ? v : 0);
export function glbSwap(it, g, sp) {
  const o = it.glb;
  if (!o || !glbPathOk(o.path)) return;
  const p0 = g.position.clone(); // p0: position before dress applies resize
  const bodies = g.children.filter((c) => c.userData.glbBody);
  if (!bodies.length) return;
  g.updateMatrixWorld(true);
  const bb = new THREE.Box3();
  bodies.forEach((c) => bb.expandByObject(c));
  const sz = bb.getSize(new THREE.Vector3()),
    alongX = sp.axis === 'x';
  const wl = alongX ? [bb.min.x, bb.max.x] : [bb.min.z, bb.max.z],
    wd = (alongX ? [bb.min.z, bb.max.z] : [bb.min.x, bb.max.x])
      .map((v) => (v - sp.back) * sp.dir)
      .sort((a, b) => a - b);
  const okSize = Array.isArray(o.size) && o.size.length === 3 && o.size.every(pos),
    size = okSize ? o.size : [alongX ? sz.x : sz.z, alongX ? sz.z : sz.x, sz.y],
    lift = o.lift === undefined ? bb.min.y : num(o.lift),
    u = (wl[0] + wl[1]) / 2,
    d0 = wd[0];
  instance(o.path, o.fit === 'width' ? size[0] : 0, {
    path: o.path,
    rot: num(o.rot),
    size: o.fit === 'width' ? null : size,
  })
    .then((obj) => {
      if (!g.parent) return;
      const rsc = g.scale.clone(),
        rpos = g.position.clone(),
        rrot = g.rotation.y;
      g.scale.set(1, 1, 1);
      g.position.copy(p0);
      g.rotation.y = 0; // measure and place unscaled, then put resize back
      const m = new THREE.Box3().setFromObject(obj),
        dm = m.max.z - m.min.z,
        d = d0 + dm / 2,
        [x, z] = alongX ? [u, sp.back + sp.dir * d] : [sp.back + sp.dir * d, u];
      bodies.forEach((c) => {
        g.remove(c);
        disposeObject(c, textured);
      });
      obj.position.set(x - g.position.x, lift, z - g.position.z);
      obj.rotation.y =
        (alongX ? (sp.dir > 0 ? 0 : Math.PI) : sp.dir > 0 ? Math.PI / 2 : -Math.PI / 2) + Math.PI;
      g.add(obj);
      g.updateMatrixWorld(true);
      const all = new THREE.Box3().setFromObject(g);
      g.userData.size = all.getSize(new THREE.Vector3());
      g.userData.minY0 = all.min.y;
      g.userData.model = o.path;
      g.scale.copy(rsc);
      g.position.copy(rpos);
      g.rotation.y = rrot;
      if (it.resize) g.position.y = all.min.y * (1 - rsc.y);
      g.updateMatrixWorld(true); // base height kept
      g.traverse((c) => {
        if (c.isMesh) {
          const b = new THREE.Box3().setFromObject(c);
          c.userData.minY = b.min.y;
          c.userData.maxY = b.max.y;
        }
      });
      markShadows();
      fastSync();
      window.dispatchEvent(new CustomEvent('modelswap', { detail: g }));
    })
    .catch((err) => {
      if (!warned.has(o.path) && !import.meta.env.VITE_NO_ASSETS) {
        warned.add(o.path);
        console.warn(`model ${o.path} not loaded; keeping the parametric body`, err);
      }
    });
}
