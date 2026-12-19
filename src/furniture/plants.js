import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { V3 } from '../scene.js';
import { rand } from '../textures.js';
import { M } from '../materials.js';
import { C, RB, add, lathe, tube } from '../primitives.js';

function leafGeo(L, W, fold = 0.3, bend = 0.25) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(W, L * 0.42, 0, L);
  s.quadraticCurveTo(-W, L * 0.42, 0, 0);
  const g = new THREE.ShapeGeometry(s, 6),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i);
    p.setZ(i, Math.abs(x) * fold - bend * L * Math.pow(y / L, 2));
  }
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}
function placeLeaves(base, n, place) {
  const geos = [],
    m4 = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    e = new THREE.Euler(0, 0, 0, 'YXZ'),
    sc = new V3(),
    pos = new V3(),
    dir = new V3();
  for (let i = 0; i < n; i++) {
    const r = place(i, pos, dir);
    if (r === false) continue;
    const s = r || 1;
    e.set(
      -Math.PI / 2 + 0.25 + rand() * 0.6,
      Math.atan2(-dir.x, -dir.z) + (rand() - 0.5) * 0.6,
      (rand() - 0.5) * 0.8,
    );
    q.setFromEuler(e);
    sc.set(s, s, s);
    m4.compose(pos, q, sc);
    geos.push(base.clone().applyMatrix4(m4));
  }
  return mergeGeometries(geos, false);
}
export function pot(x, y, rTop, rBot, h, m) {
  lathe(
    [
      [0, 0],
      [rBot, 0],
      [rBot + 0.005, 0.01],
      [rTop, h - 0.01],
      [rTop - 0.012, h],
      [rTop - 0.02, h - 0.03],
      [0, h - 0.03],
    ],
    x,
    y,
    0,
    m,
  );
  C(x, y, rTop - 0.02, h - 0.06, h - 0.035, M.soil, { cast: false });
}
export function fig(x, y, s = 1) {
  pot(x, y, 0.2, 0.16, 0.46, M.stoneware);
  const top = 1.85 * s;
  tube(
    [
      [x, 0.4, y],
      [x + 0.03, 1.0 * s, y - 0.02],
      [x - 0.02, top, y + 0.03],
    ],
    0.022,
    M.bark,
    { hideInCut: false },
  );
  const L = leafGeo(0.27, 0.1, 0.25, 0.2);
  add(
    placeLeaves(L, 62, (i, p, d) => {
      const t = rand(),
        hh = (0.95 + 0.9 * t) * s,
        a = rand() * Math.PI * 2,
        r = 0.05 + rand() * 0.28 * (1 - t * 0.4);
      p.set(x + Math.cos(a) * r * 0.4, hh, y + Math.sin(a) * r * 0.4);
      d.set(Math.cos(a), 0, Math.sin(a));
      return 0.8 + rand() * 0.45;
    }),
    M.leaf,
    0,
    0,
    0,
    { uv: false },
  );
}
export function olive(x, y, s = 1) {
  RB(x - 0.3, y - 0.3, x + 0.3, y + 0.3, -0.03, 0.62, 0.03, M.concrete);
  C(x, y, 0.26, 0.56, 0.6, M.pebble, { cast: false, seg: 24 });
  const top = 1.45 * s;
  tube(
    [
      [x, 0.5, y],
      [x + 0.05, 0.9 * s, y + 0.02],
      [x - 0.03, 1.2 * s, y - 0.04],
      [x + 0.02, top, y],
    ],
    0.035,
    M.bark,
  );
  const ctr = new V3(x, top + 0.25, y);
  [
    [0.3, 0.1],
    [-0.25, 0.2],
    [0.05, -0.3],
    [-0.1, 0.28],
  ].forEach(([dx, dy]) =>
    tube(
      [
        [x, top - 0.1, y],
        [x + dx * 0.5, top + 0.1, y + dy * 0.5],
        [x + dx, top + 0.25, y + dy],
      ],
      0.014,
      M.bark,
    ),
  );
  const L = leafGeo(0.075, 0.012, 0.1, 0.05);
  add(
    placeLeaves(L, 1300, (i, p, d) => {
      const th = rand() * Math.PI * 2,
        ph = Math.acos(rand() * 2 - 1),
        r = 0.25 + 0.3 * Math.cbrt(rand());
      d.set(Math.sin(ph) * Math.cos(th), Math.cos(ph) * 0.7, Math.sin(ph) * Math.sin(th));
      p.copy(ctr).addScaledVector(d, r);
      p.y = Math.max(p.y, top - 0.1);
      return 1;
    }),
    M.leafOlive,
    0,
    0,
    0,
    { uv: false },
  );
}
export function snake(x, y, s = 1) {
  pot(x, y, 0.16, 0.13, 0.42, M.stonewareDark);
  const geos = [];
  for (let i = 0; i < 11; i++) {
    const L = (0.55 + rand() * 0.45) * s,
      g = new THREE.PlaneGeometry(0.075, L, 1, 10),
      p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const yy = p.getY(k) + L / 2,
        t = yy / L;
      p.setX(k, p.getX(k) * (1 - Math.pow(t, 3) * 0.9));
      p.setZ(k, 0.06 * t * t + Math.abs(p.getX(k)) * 0.4);
      p.setY(k, yy);
    }
    g.rotateY(rand() * Math.PI * 2);
    g.rotateX((rand() - 0.5) * 0.25);
    g.translate(x + (rand() - 0.5) * 0.14, 0.38, y + (rand() - 0.5) * 0.14);
    g.deleteAttribute('uv');
    geos.push(g);
  }
  add(mergeGeometries(geos), M.leafSnake, 0, 0, 0, { uv: false });
}
