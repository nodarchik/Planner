// Kitchen: L-shaped run with towers, wall cabinets, bar, small appliances.
import { M, P } from '../materials.js';
import { lamp } from '../lighting.js';
import { hobTex, planar } from '../textures.js';
import { H, faceCoord, frameSpec } from '../plan/plan.js';
import { frame } from '../plan/frame.js';
import { framed, group } from './util.js';

export const kitchen = {
  // north leg along one wall (hob), west leg along the adjoining wall (sink) ending in full-height towers
  kitchenL(it) {
    const D = it.depth,
      DT = D + 0.04,
      n = it.north,
      w = it.west,
      ch = M.lacquerChoco;
    const spn = frameSpec(n),
      Fn = frame(spn),
      Ln = spn.len;
    const a0 = faceCoord(n.wall, n.side),
      Fw = frame(frameSpec({ ...w, from: a0, to: w.to })),
      Tw = w.to - a0,
      sum = it.towers.reduce((p, c) => p + c, 0);
    group(it, () => {
      Fn.cab({ u1: 0.02, u2: DT, d1: D, h1: 0.1, h2: 0.88, cols: [[1, 1]], fm: ch });
      Fn.cab({
        u1: DT + 0.02,
        u2: Ln - 0.02,
        d1: D,
        h1: 0.1,
        h2: 0.88,
        cols: [
          [0.6, 1],
          [0.43, 3],
        ],
        fm: ch,
        skip: (c) => !c,
      }); // the oven door has its own pull
      Fw.cab({
        u1: DT + 0.02,
        u2: Tw - 0.02,
        d1: D,
        h1: 0.1,
        h2: 0.88,
        cols: [
          [0.6, 1],
          [0.6, 1],
          [0.45, 3],
        ],
        fm: ch,
      });
      Fn.B(0.02, 0.02, Ln - 0.04, D - 0.06, 0, 0.1, M.carcass);
      Fw.B(D - 0.06, 0.02, Tw - 0.04, D - 0.06, 0, 0.1, M.carcass);
      Fn.B(0, 0, Ln, DT, 0.88, 0.92, M.trav);
      Fw.B(DT, 0, Tw, DT, 0.88, 0.92, M.trav);
      Fn.B(0, 0, Ln, 0.02, 0.92, 1.5, M.trav);
      Fw.B(0.02, 0, Tw, 0.02, 0.92, 1.5, M.trav);
      const hr = Fn.rect(0.66, 0.05, 1.3, 0.57),
        hob = P({
          color: 0xffffff,
          map: planar(hobTex, hr[0], hr[1], hr[2] - hr[0], hr[3] - hr[1]),
          roughness: 0.06,
          clearcoat: 1,
          clearcoatRoughness: 0.02,
        });
      Fn.B(0.69, 0.06, 1.27, 0.54, 0.92, 0.926, hob);
      Fn.B(0.695, D, 1.265, D + 0.015, 0.3, 0.845, M.blackGlass);
      Fn.B(0.73, D + 0.015, 1.23, D + 0.032, 0.79, 0.802, M.brass);
      Fw.B(0.72, 0.1, 1.2, 0.48, 0.918, 0.9215, M.steelDark);
      Fw.C(0.96, 0.29, 0.025, 0.92, 0.9218, M.blackMetal, { cast: false });
      Fw.C(0.96, 0.04, 0.028, 0.92, 0.97, M.brass);
      Fw.tube(
        [
          [0.96, 0.96, 0.04],
          [0.96, 1.2, 0.06],
          [0.96, 1.3, 0.16],
          [0.96, 1.25, 0.27],
          [0.96, 1.12, 0.3],
        ],
        0.011,
        M.brass,
        { seg: 48 },
      );
      Fw.B(0.66, D - 0.04, Tw - 0.04, D - 0.02, 0.02, 0.03, M.led, { cast: false });
      Fn.B(0.04, D - 0.04, Ln - 0.04, D - 0.02, 0.02, 0.03, M.led, { cast: false });
      let t = Tw;
      it.towers.forEach((tw, i) => {
        const u1 = t + (i ? 0.02 : 0),
          u2 = t + tw;
        t = u2;
        Fw.cab({
          u1,
          u2,
          d1: DT,
          h1: 0.1,
          h2: 2.6,
          cols: [[1, i ? 3 : 2]],
          fm: ch,
          skip: i ? (c, r) => r < 2 : null,
        });
        if (i) {
          Fw.B(u1 + 0.03, DT, u2 - 0.03, DT + 0.015, 0.86, 1.46, M.blackGlass);
          Fw.B(u1 + 0.07, DT + 0.015, u2 - 0.07, DT + 0.032, 1.42, 1.432, M.brass);
        }
      });
      Fw.B(Tw + 0.02, 0.02, Tw + sum - 0.02, D - 0.06, 0, 0.1, M.carcass);
    });
    group(
      it,
      () => {
        Fw.cab({
          u1: 0.02,
          u2: Tw - 0.02,
          d1: 0.35,
          h1: 1.5,
          h2: 2.6,
          cols: [
            [1, 1],
            [1, 1],
            [1, 1],
            [1, 1],
          ],
          fm: M.lacquerCream,
          pull: 'edge-bottom',
        });
        Fn.cab({
          u1: 0.37,
          u2: Ln - 0.02,
          d1: 0.35,
          h1: 1.5,
          h2: 2.6,
          cols: [
            [0.3, 1],
            [0.6, 1],
            [0.4, 1],
          ],
          fm: M.lacquerCream,
          pull: 'edge-bottom',
        });
        Fw.B(0.02, 0.32, Tw - 0.04, 0.36, 1.49, 1.5, M.led, { cast: false });
        Fn.B(0.37, 0.31, Ln - 0.04, 0.35, 1.49, 1.5, M.led, { cast: false });
      },
      'Wall cabinets',
    );
  },
  coffeeMachine(it) {
    const { F, L } = framed(it),
      h = it.h;
    group(it, () => {
      F.RB(0, 0.03, L, 0.43, h, h + 0.39, 0.02, M.steel);
      F.B(0.04, 0.43, L - 0.04, 0.434, h + 0.27, h + 0.35, M.display);
      F.B(0.04, 0.28, L - 0.04, 0.48, h, h + 0.03, M.steelDark);
    });
  },
  airFryer(it) {
    const { F, L } = framed(it),
      h = it.h;
    group(it, () => {
      F.RB(0, 0.1, L, 0.42, h, h + 0.32, 0.05, M.plastic, { seg: 5 });
      F.RB(0.015, 0.37, L - 0.015, 0.435, h + 0.015, h + 0.18, 0.02, M.plastic);
      F.B(0.09, 0.435, L - 0.09, 0.465, h + 0.08, h + 0.14, M.blackMetal);
    });
  },
  // bar: shallow drawers on the kitchen (front) side, knee recess under the top on the back side for stools
  kitchenBar(it) {
    const { F, L, D } = framed(it);
    group(it, () => {
      F.cab({
        u1: 0.04,
        u2: L - 0.06,
        d0: 0.2,
        d1: D - 0.02,
        h1: 0.1,
        h2: 0.88,
        cols: [
          [0.55, 3],
          [0.55, 1],
          [0.55, 3],
        ],
        fm: M.lacquerChoco,
      });
      F.B(0.06, 0.22, L - 0.08, D - 0.04, 0, 0.1, M.carcass);
      F.B(0, 0.2, L - 0.04, 0.22, 0, 0.88, M.walnut);
      F.B(0, 0, L, D, 0.88, 0.92, M.trav);
      F.B(L - 0.04, 0, L, D, 0, 0.88, M.trav);
      F.B(0, 0.2, 0.04, D, 0, 0.88, M.lacquerChoco);
      F.RB(0.7, 0.1, 1.05, 0.4, 0.92, 0.94, 0.01, M.oakFurn);
      F.lathe(
        [
          [0, 0],
          [0.07, 0],
          [0.14, 0.05],
          [0.16, 0.09],
          [0, 0.02],
        ],
        1.45,
        0.25,
        0.92,
        M.stoneware,
      );
      [
        [1.43, 0.29],
        [1.47, 0.21],
        [1.39, 0.25],
      ].forEach(([u, d]) => F.S(u, d, 0.99, 0.037, M.fruit));
      [0.55, 1.35].forEach((u) => {
        F.S(u, 0.25, 1.75, 0.1, M.opal, { cast: false });
        F.C(u, 0.25, 0.02, 1.84, 1.87, M.brass);
        F.C(u, 0.25, 0.003, 1.87, H, M.blackMetal, { seg: 6 });
        F.C(u, 0.25, 0.04, H - 0.015, H, M.brass);
      });
      lamp(...F.P(0.95, 0.25), 1.55, 'pendant', 2);
    });
  },
};
