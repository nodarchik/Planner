// Living room, bedroom and terrace built-ins: TV wall, beauty table + organiser, terrace sofa.
import * as THREE from 'three';
import { M, P } from '../materials.js';
import { C, merged, pillow } from '../primitives.js';
import { lamp } from '../lighting.js';
import { planar, tvTex } from '../textures.js';
import { book, vase } from '../furniture/decor.js';
import { framed, group } from './util.js';

export const living = {
  // fluted walnut panel with LED edges, floating console and TV centred on it
  tvWall(it) {
    const { F, L, sp } = framed(it),
      c = L / 2,
      n = Math.round(L / 0.05),
      w = L / n,
      flipU = it.side === 'N' || it.side === 'E';
    group(it, () => {
      F.B(0, 0, L, 0.035, 0, 2.7, M.walnut);
      const geos = [];
      for (let i = 0; i < n; i++)
        geos.push(
          F.geo(
            new THREE.CylinderGeometry(
              w / 2,
              w / 2,
              2.7,
              12,
              1,
              true,
              -Math.PI / 2,
              Math.PI,
            ).translate(w / 2 + i * w, 1.35, 0.035),
          ),
        );
      merged(geos, M.walnut, { clampMesh: true });
      F.B(-0.02, 0, 0, 0.06, 0, 2.7, M.led, { cast: false });
      F.B(L, 0, L + 0.02, 0.06, 0, 2.7, M.led, { cast: false });
      F.B(-0.02, 0, L + 0.02, 0.06, 2.62, 2.64, M.led, { cast: false });
    }); // top strip sits under the 2.64 ceiling soffit
    group(
      it,
      () => {
        F.cab({
          u1: c - 0.85,
          u2: c + 0.85,
          d0: 0.06,
          d1: 0.44,
          h1: 0.24,
          h2: 0.52,
          cols: [
            [1, 1],
            [1, 1],
            [1, 1],
          ],
          fm: M.walnut,
        });
        F.B(c - 0.8, 0.1, c + 0.8, 0.4, 0.22, 0.225, M.led, { cast: false });
        F.B(c - 0.72, 0.06, c + 0.72, 0.09, 0.98, 1.8, M.blackMetal);
        F.B(
          c - 0.7,
          0.09,
          c + 0.7,
          0.093,
          1.0,
          1.78,
          P({
            color: 0x050506,
            roughness: 0.08,
            clearcoat: 1,
            emissive: 0xffffff,
            emissiveMap: planar(tvTex, sp.a0 + c - 0.7, 1.0, 1.4, 0.78, flipU),
            emissiveIntensity: 0,
            nightIntensity: 1.6,
          }),
          { cast: false },
        );
        F.RB(c - 0.5, 0.26, c + 0.5, 0.37, 0.52, 0.58, 0.02, M.blackMetal);
        vase(...F.P(c - 0.71, 0.26), 0.52, 0.9, M.stoneware);
        book(
          ...F.P(c + 0.66, 0.26),
          0.52,
          0.22,
          0.16,
          0.035,
          M.book1,
          0.1 + (sp.axis === 'y' ? Math.PI / 2 : 0),
        );
        lamp(...F.P(c, 0.52), 1.3, 'tvGlow');
      },
      'TV + console',
    );
  },
  beautyTable(it) {
    const { F, L, D } = framed(it);
    group(it, () => {
      F.RB(0, 0, L, D, 0.72, 0.75, 0.008, M.walnut);
      F.cab({
        u1: 0.02,
        u2: L - 0.02,
        d1: D - 0.02,
        h1: 0.6,
        h2: 0.72,
        cols: [
          [1, 1],
          [1, 1],
        ],
        fm: M.lacquerCream,
      });
      [0.06, L - 0.06].forEach((u) => F.C(u, D - 0.04, 0.012, 0, 0.6, M.brass, { seg: 12 }));
      F.add(new THREE.CircleGeometry(0.36, 96), M.mirror, L / 2, 1.45, 0.005, {
        uv: false,
        rotY: F.face,
      });
      F.add(new THREE.TorusGeometry(0.365, 0.014, 16, 96), M.led, L / 2, 1.45, 0.006, {
        uv: false,
        rotY: F.face,
      });
      vase(...F.P(L - 0.25, 0.18), 0.75, 0.5, M.stoneware);
      lamp(...F.P(L / 2, 0.28), 1.4, 'mirrorLight');
    });
  },
  // drawers below, two open shelves above
  beautyOrganiser(it) {
    const { F, L, D } = framed(it);
    group(it, () => {
      F.cab({ u1: 0, u2: L, d1: D, h1: 0.08, h2: 0.72, cols: [[1, 3]], fm: M.lacquerCream });
      F.RB(-0.02, 0, L + 0.02, D + 0.02, 0.72, 0.75, 0.008, M.walnut);
      [1.0, 1.25].forEach((h) => F.B(0, 0, L, 0.24, h, h + 0.02, M.oakFurn));
      F.B(0, 0, 0.02, 0.24, 0.75, 1.27, M.oakFurn);
      F.B(L - 0.02, 0, L, 0.24, 0.75, 1.27, M.oakFurn);
      [
        [0.07, 0.13, 0.75, 0.16, M.ceramic],
        [0.16, 0.16, 0.75, 0.11, M.brass],
        [0.25, 0.12, 0.75, 0.2, M.glassTint],
        [0.33, 0.15, 0.75, 0.09, M.blackGlass],
        [0.08, 0.12, 1.02, 0.13, M.glassTint],
        [0.2, 0.13, 1.02, 0.08, M.ceramic],
        [0.31, 0.12, 1.02, 0.15, M.paper],
        [0.13, 0.12, 1.27, 0.1, M.brass],
        [0.28, 0.12, 1.27, 0.17, M.ceramic],
      ].forEach(([u, d, h, t, m]) => {
        const [x, y] = F.P(u, d);
        C(x, y, 0.028, h, h + t, m, { seg: 14 });
      });
    });
  },
  terraceSofa(it) {
    const { F, L, D } = framed(it),
      cush = [
        [0.05, L / 2 + 0.02],
        [L / 2 + 0.03, L - 0.05],
      ];
    group(it, () => {
      F.RB(0, 0, L, D, 0, 0.38, 0.03, M.oakFurn);
      F.RB(0, 0, L, 0.2, 0.38, 0.78, 0.03, M.oakFurn);
      cush.forEach(([a, b]) => F.RB(a, 0.2, b, D - 0.02, 0.38, 0.52, 0.05, M.linenOut, { seg: 5 }));
      cush.forEach(([a, b]) => F.RB(a, 0.2, b, 0.38, 0.52, 0.86, 0.05, M.linenOut, { seg: 5 }));
      [
        [0.4, M.velvetTerra],
        [L - 0.3, M.velvetSage],
      ].forEach(([u, m]) => {
        const [x, y] = F.P(u, 0.44);
        pillow(x, y, 0.66, 0.4, 0.14, 0.4, m, 1.2, F.face);
      });
    });
  },
};
