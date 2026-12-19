// Hall: sculptural stone console, plaster artwork, brass sconce.
import * as THREE from 'three';
import { M } from '../materials.js';
import { lamp } from '../lighting.js';
import { framed, group } from './util.js';

export const hall = {
  stoneConsole(it) {
    const { F, L: W, D } = framed(it),
      stone = M.stoneware;
    group(it, () => {
      F.RB(0, 0.015, W, D, 0.8, 0.855, 0.012, stone);
      F.RB(0, 0.03, 0.32, D - 0.03, 0, 0.185, 0.01, stone);
      F.RB(0.02, 0.04, 0.3, D - 0.04, 0.195, 0.375, 0.01, stone);
      const sp = new THREE.Shape(),
        e = W - 0.12;
      sp.moveTo(0, 0.385);
      sp.lineTo(0, 0.8);
      sp.lineTo(e, 0.8);
      sp.lineTo(e, 0.72);
      sp.absarc(e, 0.385, 0.335, Math.PI / 2, Math.PI, false);
      sp.lineTo(0, 0.385);
      F.mesh(
        new THREE.ExtrudeGeometry(sp, {
          depth: D - 0.06,
          bevelEnabled: false,
          curveSegments: 32,
        }).translate(0, 0, 0.025),
        stone,
      );
      F.B(0, 0, 0.32, 0.02, 0.185, 0.195, M.walnut);
      F.B(0, 0, 0.32, 0.02, 0.375, 0.385, M.walnut);
      const vu = W - 0.22,
        vd = 0.16;
      F.lathe(
        [
          [0, 0],
          [0.05, 0],
          [0.055, 0.02],
          [0.05, 0.16],
          [0.045, 0.17],
          [0, 0.17],
        ],
        vu,
        vd,
        0.855,
        M.glass,
      );
      [
        [0, 0, 0.1],
        [0.03, 0.05, 0.09],
        [0.02, -0.05, 0.09],
        [-0.05, 0.02, 0.085],
        [-0.04, -0.03, 0.08],
        [-0.02, 0.06, 0.075],
      ].forEach(([dd, du, z]) => F.S(vu + du, vd - dd, 0.855 + 0.17 + z, 0.045, M.blush));
      F.RB(0.12, 0.07, 0.4, 0.23, 0.855, 0.865, 0.005, M.blackMetal);
    });
  },
  plasterArt(it) {
    const { F, L } = framed(it),
      [h1, h2] = it.h;
    group(it, () => {
      F.B(0, 0, L, 0.045, h1, h2, M.plasterArt);
      F.B(-0.02, 0, L + 0.02, 0.05, h1 - 0.02, h1, M.walnut);
      F.B(-0.02, 0, L + 0.02, 0.05, h2, h2 + 0.02, M.walnut);
      F.B(-0.02, 0, 0, 0.05, h1, h2, M.walnut);
      F.B(L, 0, L + 0.02, 0.05, h1, h2, M.walnut);
    });
  },
  sconce(it) {
    const { F, L } = framed(it),
      [h1, h2] = it.h;
    group(it, () => {
      F.RB(0, 0, L, 0.05, h1, h2, 0.02, M.brass);
      F.B(0.02, 0.048, L - 0.02, 0.055, h1 + 0.04, h2 - 0.04, M.opal, { cast: false });
      lamp(...F.P(L / 2, 0.21), (h1 + h2) / 2, 'sconce');
    });
  },
};
