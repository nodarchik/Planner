import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { M } from '../materials.js';
import { C, RB, S, add, lathe, sector, tube } from '../primitives.js';

export function shellChair(x, y, cx, cy, m = M.velvetTerra, base = M.brass) {
  const phi = Math.atan2(y - cy, x - cx);
  lathe(
    [
      [0, 0],
      [0.2, 0],
      [0.2, 0.01],
      [0.04, 0.03],
      [0.022, 0.1],
      [0.02, 0.41],
      [0, 0.41],
    ],
    x,
    y,
    0,
    base,
  );
  lathe(
    [
      [0, 0.4],
      [0.22, 0.4],
      [0.238, 0.415],
      [0.24, 0.445],
      [0.225, 0.475],
      [0, 0.48],
    ],
    x,
    y,
    0,
    m,
  );
  sector(x, y, 0.195, 0.24, phi - 1.15, phi + 1.15, 0.44, 0.82, m, 0.018);
}
export function barStool(x, y) {
  // 0.65 m seat for a 0.90 m bar, with footrest
  C(x, y, 0.2, 0, 0.015, M.blackMetal);
  C(x, y, 0.022, 0.015, 0.62, M.blackMetal, { seg: 16 });
  add(new THREE.TorusGeometry(0.17, 0.01, 8, 40).rotateX(Math.PI / 2), M.brass, x, 0.3, y, {
    uv: false,
  });
  lathe(
    [
      [0, 0.62],
      [0.19, 0.62],
      [0.2, 0.635],
      [0.2, 0.66],
      [0.18, 0.68],
      [0, 0.685],
    ],
    x,
    y,
    0,
    M.velvetTerra,
  );
}
export function taskChair(x, y, face) {
  // swivel chair, face = plan angle the sitter looks toward
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2,
      ex = x + Math.cos(a) * 0.3,
      ey = y + Math.sin(a) * 0.3;
    tube(
      [
        [x, 0.09, y],
        [ex, 0.07, ey],
      ],
      0.014,
      M.blackMetal,
      { seg: 4, rs: 8 },
    );
    S(ex, ey, 0.03, 0.028, M.rubber);
  }
  C(x, y, 0.03, 0.09, 0.43, M.steel, { seg: 20 });
  RB(x - 0.23, y - 0.23, x + 0.23, y + 0.23, 0.43, 0.52, 0.05, M.boucleOat, { seg: 5 });
  const bx = x - Math.cos(face) * 0.24,
    by = y - Math.sin(face) * 0.24,
    g = new RoundedBoxGeometry(0.44, 0.42, 0.07, 5, 0.03);
  g.rotateX(-0.18);
  g.rotateY(-face - Math.PI / 2);
  add(g, M.boucleOat, bx, 0.8, by);
  tube(
    [
      [x - Math.cos(face) * 0.2, 0.5, y - Math.sin(face) * 0.2],
      [bx - Math.cos(face) * 0.02, 0.62, by - Math.sin(face) * 0.02],
    ],
    0.012,
    M.blackMetal,
    { seg: 6 },
  );
}
