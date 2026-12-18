// Draw-call saver: static meshes of one item group that share a material and flags become one mesh (never across items).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CUT, clampables } from './scene.js';

const OK_KEYS = new Set(['hideInCut', 'clampMesh', 'mkey', 'clamp']);
const plain = (o) => o.type === 'Group' && !o.name && !Object.keys(o.userData).length;
// a clamped box wholly below or above the cut line is a plain mesh; one crossing it merges only with boxes of the same h1/h2 (cut scales it about its centre height)
function crossing(o, c) {
  const p = o.position,
    r = o.rotation;
  return (
    o.parent &&
    Math.abs(p.y - (c.h1 + c.h2) / 2) < 1e-6 &&
    o.scale.y === 1 &&
    r.x === 0 &&
    r.z === 0 &&
    o.scale.x === o.scale.z
  );
}
function eligible(o, root, lim, tag) {
  if (o.type !== 'Mesh' || !o.visible || o.renderOrder || o.layers.mask !== 1) return 0;
  const m = o.material,
    g = o.geometry;
  if (!m || Array.isArray(m) || m.transparent || g.userData?.shared) return 0;
  if (o.userData.clampMesh) return 0;
  for (const k in o.userData) if (!OK_KEYS.has(k) && k !== tag) return 0;
  if (
    tag === '*'
      ? o.parent !== root || o.userData.wall !== undefined
      : tag && o.userData[tag] === undefined
  )
    return 0;
  for (const a of Object.values(g.attributes)) if (a.isInterleavedBufferAttribute) return 0;
  for (let p = o.parent; p !== root; p = p.parent) if (!p || !plain(p) || !p.visible) return 0;
  if (!o.userData.clamp) return 1;
  const c = lim.get(o);
  if (!c) return 0;
  if (c.h2 <= CUT || c.h1 >= CUT) return 1;
  return o.parent === root && crossing(o, c) ? 2 : 0;
}
// `tag`: merge only direct children carrying that userData key (a wall id), per value of the key; '*' = direct children without a wall id (floors, slabs)
export function mergeStatic(root, tag) {
  root.updateMatrixWorld(true);
  const lim = new Map(clampables.map((q) => [q.me, q])),
    gone = new Set(),
    inv = new THREE.Matrix4().copy(root.matrixWorld).invert(),
    rel = new THREE.Matrix4(),
    box = new THREE.Box3(),
    buckets = new Map();
  root.traverse((o) => {
    if (o === root) return;
    const mode = eligible(o, root, lim, tag);
    if (!mode) return;
    rel.multiplyMatrices(inv, o.matrixWorld);
    if (rel.determinant() <= 0) return;
    const lc = o.userData.clamp ? lim.get(o) : null,
      up = !(mode === 2) && box.setFromObject(o).min.y >= CUT;
    if (lc && mode === 1 && lc.h1 >= CUT !== up) return; // the cut loop tests local h1/h2 for clamped boxes: keep those whose world height disagrees
    const g = o.geometry,
      c = mode === 2 ? lim.get(o) : null,
      sig =
        Object.entries(g.attributes)
          .map(([n, a]) => n + a.itemSize + (a.normalized ? 'n' : ''))
          .sort()
          .join() + (g.index ? 'i' : ''),
      key = [
        o.material.uuid,
        o.userData.mkey,
        o.castShadow,
        o.receiveShadow,
        o.userData.hideInCut,
        up,
        o.frustumCulled,
        c ? c.h1 + ':' + c.h2 : '',
        tag && tag !== '*' ? o.userData[tag] : '',
        sig,
      ].join('|');
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = []));
    b.push({ o, m: rel.clone(), c });
  });
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const c = list[0].c,
      mid = c ? (c.h1 + c.h2) / 2 : 0,
      geos = list.map(({ o, m }) => {
        const g = o.geometry.clone().applyMatrix4(m);
        return c ? g.translate(0, -mid, 0) : g;
      }),
      geo = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!geo) continue;
    const s = list[0].o,
      me = new THREE.Mesh(geo, s.material);
    me.castShadow = s.castShadow;
    me.receiveShadow = s.receiveShadow;
    me.frustumCulled = s.frustumCulled;
    me.userData.hideInCut = !!s.userData.hideInCut;
    me.userData.clampMesh = false;
    me.userData.mkey = s.userData.mkey;
    if (tag && tag !== '*') me.userData[tag] = s.userData[tag];
    for (const { o } of list) {
      gone.add(o);
      o.parent.remove(o);
      o.geometry.dispose();
    }
    root.add(me);
    if (c) {
      me.position.y = mid;
      me.userData.clamp = true;
      clampables.push({ me, h1: c.h1, h2: c.h2 });
    }
  }
  for (let i = clampables.length - 1; i >= 0; i--)
    if (gone.has(clampables[i].me)) clampables.splice(i, 1);
  const empty = [];
  if (!tag)
    root.traverse((o) => {
      if (o !== root && plain(o) && !o.children.length) empty.push(o);
    });
  for (const o of empty) o.parent.remove(o);
}
