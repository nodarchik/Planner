// Overlays computed from the plan: room labels with areas, room sizes and dimension lines, furniture labels with measured sizes.
import * as THREE from 'three';
import { V3, scene, state } from '../scene.js';
import { H, plan, bbox, area, fmt } from '../plan/plan.js';
import { itemGroups } from '../items/index.js';
import { productLabel } from '../plan/products.js';
import { faceTo } from '../catalog.js';
import { itemName, roomName, shortName, t } from '../i18n.js';

export const labelsEl = document.getElementById('labels'),
  labels = [];
export const dimGroup = new THREE.Group();
scene.add(dimGroup);
dimGroup.visible = false;
state.syncDims = () => {
  dimGroup.visible = state.showDims && !state.photo;
};
const dimMat = new THREE.LineBasicMaterial({ color: 0x2f6fd8 });
dimMat.userData.shared = true;

export function addLabel(x, y, h, parts, cls, group) {
  const d = document.createElement('div');
  d.className = 'lbl ' + (cls || '');
  for (const part of parts)
    d.appendChild(typeof part === 'string' ? document.createTextNode(part) : part);
  labelsEl.appendChild(d);
  const L = { el: d, p: new V3(x, h, y), group };
  labels.push(L);
  return L;
}
const elTag = (tag, text) => {
  const e = document.createElement(tag);
  e.textContent = text;
  return e;
};
export function clearOverlays() {
  labels.splice(0).forEach((l) => l.el.remove());
  dimGroup.children.forEach((c) => c.geometry?.dispose());
  dimGroup.clear();
}
function fillTable(id, cols, rows, captionText) {
  const tbl = document.getElementById(id);
  tbl.replaceChildren();
  const cap = elTag('caption', captionText);
  cap.className = 'sr-only';
  tbl.appendChild(cap);
  const thead = document.createElement('thead'),
    htr = document.createElement('tr');
  cols.forEach((c) => {
    const th = elTag('th', c);
    th.scope = 'col';
    htr.appendChild(th);
  });
  thead.appendChild(htr);
  tbl.appendChild(thead);
  const tbody = document.createElement('tbody');
  for (const [a, b] of rows) {
    const tr = document.createElement('tr'),
      th = elTag('th', a),
      td = elTag('td', b);
    th.scope = 'row';
    tr.append(th, td);
    tbody.appendChild(tr);
  }
  tbl.appendChild(tbody);
}

export function setupOverlays() {
  const h = H + 0.12;
  const line = (pts) =>
    dimGroup.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts.map(([x, y]) => new V3(x, h, y))),
        dimMat,
      ),
    );
  function dim(x1, y1, x2, y2, txt) {
    const hz = Math.abs(x2 - x1) > Math.abs(y2 - y1);
    line([
      [x1, y1],
      [x2, y2],
    ]);
    [
      [x1, y1],
      [x2, y2],
    ].forEach(([x, y]) =>
      line(
        hz
          ? [
              [x, y - 0.12],
              [x, y + 0.12],
            ]
          : [
              [x - 0.12, y],
              [x + 0.12, y],
            ],
      ),
    );
    addLabel((x1 + x2) / 2, (y1 + y2) / 2, h, [txt], 'dim', 'dim');
  }
  const rows = [];
  for (const r of plan.rooms) {
    const [x1, y1, x2, y2] = bbox(r.poly),
      w = x2 - x1,
      d = y2 - y1,
      a = r.area ?? area(r.poly),
      size = `${fmt(w)} × ${fmt(d)}`;
    if (r.labelAt)
      addLabel(
        r.labelAt[0],
        r.labelAt[1],
        0.05,
        [elTag('b', shortName(plan.meta, r)), `≈${a.toFixed(1)} ${t('m²')}`],
        '',
        'room',
      );
    addLabel(
      (x1 + x2) / 2,
      (y1 + y2) / 2,
      0.6,
      [elTag('b', roomName(plan.meta, r)), `${size} ${t('m')}`],
      'dim',
      'dim',
    );
    dim(x1, y1 + Math.min(0.3, d / 3), x2, y1 + Math.min(0.3, d / 3), fmt(w));
    dim(x1 + Math.min(0.2, w / 3), y1, x1 + Math.min(0.2, w / 3), y2, fmt(d));
    rows.push([roomName(plan.meta, r), `${size} · ${a.toFixed(1)} ${t('m²')}`]);
  }
  fillTable(
    'roomSizeTable',
    [t('Room'), t('Size · area')],
    rows,
    t('Rooms by length, width and area'),
  );
  state.rebuildElec3d?.();
  state.rebuildNotes3d?.();
}
// Box3 of everything built for an item, or null when nothing is built
function builtBox(id) {
  const groups = itemGroups.get(id) || [];
  if (!groups.length) return null;
  const bb = new THREE.Box3();
  groups.forEach((g) => bb.expandByObject(g));
  return { bb, groups };
}
// how far the item is turned from the plan axes (three.js yaw), so width is measured along its own front
function yawOf(it) {
  const w = it.type === 'kitchenL' ? it.north : it,
    side = w.side || it.anchor?.side,
    turn = (-(it.rot || 0) * Math.PI) / 180;
  if (w.wall || w.axis || it.anchor) {
    const across = side ? side === 'E' || side === 'W' : w.axis === 'y';
    return (across ? Math.PI / 2 : 0) + (it.anchor ? 0 : turn);
  }
  return it.lookAt ? faceTo(...it.pos, ...it.lookAt) : turn;
}
// [width, depth, height] of the built groups in the item's own frame
function ownSize(groups, yaw) {
  const undo = new THREE.Matrix4().makeRotationY(-yaw),
    m = new THREE.Matrix4(),
    all = new THREE.Box3(),
    part = new THREE.Box3();
  for (const g of groups) {
    g.updateWorldMatrix(true, true);
    g.traverse((o) => {
      if (!o.geometry) return;
      const src = o.isInstancedMesh ? o : o.geometry;
      if (!src.boundingBox) src.computeBoundingBox();
      all.union(part.copy(src.boundingBox).applyMatrix4(m.multiplyMatrices(undo, o.matrixWorld)));
    });
  }
  const s = all.getSize(new V3());
  return [s.x, s.z, s.y];
}
// a free `parts` thing with no rotation, or a slender one (strip, track), has no front: its longer side is the width
function sizeOf(it, groups) {
  const [w, d, h] = ownSize(groups, yawOf(it)),
    noFront = it.type === 'parts' && !it.wall && (!it.rot || Math.min(w, d) <= 0.12);
  return noFront && d > w ? [d, w, h] : [w, d, h];
}
// id -> [w, d, h] in metres measured from the built groups (the Lists mode and the Furniture table use the same numbers)
export function builtSizes() {
  const m = new Map();
  for (const it of plan.items) {
    const b = builtBox(it.id);
    if (!b) continue;
    m.set(it.id, sizeOf(it, b.groups));
  }
  return m;
}
// call after the items are built: one label per item that has a "label", size measured from what was built
export function furnitureLabels() {
  const rows = [];
  for (const it of plan.items) {
    const named = it.label || productLabel(it);
    if (!named) continue;
    const label = itemName(plan.meta, named);
    const b = builtBox(it.id);
    if (!b) continue;
    const { bb, groups } = b;
    const c = bb.getCenter(new V3()),
      size = sizeOf(it, groups).map(fmt).join(' × ');
    const L = addLabel(c.x, c.z, bb.max.y + 0.05, [label, elTag('i', size)], 'furn', 'furn');
    L.top = bb.max.y + 0.05;
    L.grp = groups[0];
    L.local = groups[0].worldToLocal(L.p.clone());
    rows.push([label, size]);
  }
  fillTable('furnTable', [t('Item'), t('W × D × H (m)')], rows, t('Furniture dimensions'));
}
export function refreshFurnitureLabels() {
  for (let i = labels.length - 1; i >= 0; i--)
    if (labels[i].group === 'furn') {
      labels[i].el.remove();
      labels.splice(i, 1);
    }
  furnitureLabels();
}
