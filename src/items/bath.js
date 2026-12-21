// Bathroom and shower-room fixtures.
import * as THREE from 'three';
import { M } from '../materials.js';
import { B, add } from '../primitives.js';
import { lamp } from '../lighting.js';
import { vase } from '../furniture/decor.js';
import { alongRoom } from '../plan/plan.js';
import { frame } from '../plan/frame.js';
import { framed, group, body, glbSwap } from './util.js';

// metal finish of fixtures: brass (default) or matte black via item key metal:"black"
const metalOf = (it) => (it.metal === 'black' ? M.blackMetal : M.brass);
const BASIN = [
    [0, 0],
    [0.16, 0],
    [0.19, 0.04],
    [0.19, 0.13],
    [0.18, 0.13],
    [0.16, 0.05],
    [0, 0.03],
  ],
  SMALL = [
    [0, 0],
    [0.12, 0],
    [0.14, 0.04],
    [0.14, 0.11],
    [0.13, 0.11],
    [0.11, 0.04],
    [0, 0.03],
  ];
// oval tub profiles (radius 1 = ellipse edge, height): outer shell bottom to rim, inner basin top to floor
const OVAL_OUT = [
    [0, 0],
    [0.6, 0],
    [0.7, 0.008],
    [0.76, 0.035],
    [0.86, 0.2],
    [0.94, 0.38],
    [0.985, 0.53],
    [1, 0.575],
    [0.995, 0.583],
    [0.98, 0.583],
  ],
  OVAL_IN = [
    [1, 0.583],
    [0.99, 0.57],
    [0.93, 0.46],
    [0.85, 0.3],
    [0.76, 0.19],
    [0.62, 0.13],
    [0.36, 0.105],
    [0, 0.1],
  ];
export const bath = {
  bathtub(it) {
    const { F, L, D, sp } = framed(it),
      brass = metalOf(it);
    if (it.shape === 'oval') {
      const a = (L - 0.04) / 2,
        b = (D - 0.03) / 2,
        t = 0.019,
        u = L / 2,
        d = 0.03 + b; // freestanding oval, 3 cm off the wall, even 19 mm rim
      glbSwap(
        it,
        group(it, () => {
          body(it, () => {
            F.lathe(OVAL_OUT, u, d, 0.008, M.solidWhite, { su: a, sd: b, seg: 72 });
            F.lathe(OVAL_IN, u, d, 0.008, M.solidWhite, { su: a - t, sd: b - t, seg: 72 });
            const sh = new THREE.Shape();
            sh.absellipse(0, 0, a, b, 0, Math.PI * 2);
            const hole = new THREE.Path();
            hole.absellipse(0, 0, a - t, b - t, 0, Math.PI * 2, true);
            sh.holes.push(hole);
            F.mesh(
              new THREE.ShapeGeometry(sh, 72).rotateX(-Math.PI / 2).translate(u, 0.591, d),
              M.solidWhite,
            );
          });
          F.C(0.3, 0.03, 0.014, 0, 0.012, brass);
          F.C(0.3, 0.03, 0.011, 0, 0.88, brass);
          F.tube(
            [
              [0.3, 0.88, 0.03],
              [0.3, 0.93, 0.1],
              [0.3, 0.85, 0.27],
              [0.3, 0.72, 0.3],
            ],
            0.011,
            brass,
          );
        }),
        sp,
      );
      return;
    }
    glbSwap(
      it,
      group(it, () => {
        body(it, () => {
          F.RB(0, 0, L, D, 0, 0.58, 0.01, M.trav);
          F.RB(0.08, 0.08, L - 0.08, D - 0.08, 0.3, 0.585, 0.2, M.resin, { seg: 5 });
          const g =
            sp.axis === 'y'
              ? new THREE.PlaneGeometry(D - 0.25, L - 0.25)
              : new THREE.PlaneGeometry(L - 0.25, D - 0.25);
          g.rotateX(-Math.PI / 2);
          F.add(g, M.water, L / 2, 0.5, D / 2, { uv: false, cast: false });
        });
        F.C(0.14, 0.09, 0.02, 0.58, 0.9, brass);
        F.tube(
          [
            [0.14, 0.9, 0.09],
            [0.14, 0.95, 0.15],
            [0.14, 0.9, 0.23],
          ],
          0.012,
          brass,
        );
      }),
      sp,
    );
  },
  nicheShelves(it) {
    const [x1, y1, x2, y2] = it.rect;
    group(it, () => {
      [0.62, 1.02, 1.42].forEach((h) =>
        B(x1 + 0.01, y1 + 0.02, x2 - 0.01, y2 - 0.02, h, h + 0.025, M.oakFurn),
      );
      [
        [0.11, 0.15, 0.645],
        [0.11, 0.32, 0.645],
        [0.17, 0.23, 1.045],
      ].forEach(([dx, dy, h]) =>
        add(
          new THREE.CylinderGeometry(0.06, 0.06, 0.22, 20).rotateZ(Math.PI / 2),
          M.towel,
          x1 + dx,
          h + 0.06,
          y1 + dy,
          { uv: false },
        ),
      );
      vase(x1 + 0.16, y1 + 0.24, 1.445, 0.3, M.stoneware);
    });
  },
  // variant "niche": walk-in tray between walls with one fixed glass screen · variant "strip": full length of one room side behind a glass wall with a door at each end
  shower(it) {
    const brass = metalOf(it),
      glass = M.glassShower;
    if (it.variant === 'strip') {
      const sp = alongRoom(it.room, it.along),
        F = frame(sp),
        L = sp.len,
        D = it.width,
        c = L / 2;
      group(it, () => {
        F.B(0, 0, L, D, 0, 0.025, M.micro, { cast: false });
        F.B(0.07, 0.04, L - 0.06, 0.08, 0.025, 0.027, M.steelDark, { cast: false });
        F.B(0, D - 0.005, 0.54, D + 0.007, 0.025, 2.0, glass, { cast: false });
        F.B(0.56, D + 0.012, L - 0.56, D + 0.024, 0.025, 2.0, glass, { cast: false });
        F.B(L - 0.54, D - 0.005, L, D + 0.007, 0.025, 2.0, glass, { cast: false });
        F.B(0, D - 0.02, L, D + 0.03, 1.98, 2.0, brass);
        [0.55, L - 0.55].forEach((u) =>
          F.B(u - 0.01, D - 0.02, u + 0.01, D + 0.03, 0.025, 2.0, brass),
        );
        F.B(0.46, D + 0.007, 0.48, D + 0.027, 0.85, 1.35, brass);
        F.B(L - 0.48, D + 0.007, L - 0.46, D + 0.027, 0.85, 1.35, brass);
        F.C(c - 0.005, D / 2, 0.14, 2.15, 2.17, brass);
        F.B(c - 0.025, 0, c + 0.015, D / 2, 2.15, 2.17, brass);
        F.B(c - 0.105, 0, c + 0.095, 0.02, 1.0, 1.2, brass);
        F.B(L - 0.44, 0, L - 0.1, 0.03, 1.1, 1.12, M.trav);
      });
      return;
    }
    const { F, L, D } = framed(it),
      [s0, s1] = [it.screen.from, it.screen.to];
    group(it, () => {
      F.B(0, 0, L, D, 0, 0.012, M.micro, { cast: false });
      F.B(0.03, D - 0.13, L - 0.03, D - 0.09, 0.012, 0.014, M.steelDark, { cast: false });
      F.B(0, s0, 0.012, s1, 0.012, 2.05, glass, { cast: false });
      F.B(-0.005, s0, 0.017, s1, 2.03, 2.05, brass);
      F.B(-0.005, s1 - 0.02, 0.017, s1, 0.012, 2.05, brass);
      F.C(L / 2, 0.55, 0.14, 2.2, 2.22, brass);
      F.B(L / 2 - 0.02, 0, L / 2 + 0.02, 0.55, 2.2, 2.22, brass);
      F.B(L - 0.02, 0.65, L - 0.002, 0.85, 1.0, 1.2, brass);
      F.B(L - 0.07, 0.9, L - 0.002, 1.25, 1.1, 1.12, M.trav);
    });
  },
  wc(it) {
    const { F, L, D, sp } = framed(it);
    glbSwap(
      it,
      group(it, () => {
        body(it, () => {
          F.RB(0, 0, L, D, 0.3, 0.44, 0.16, M.ceramic, { seg: 6 });
          F.RB(0.005, 0.03, L - 0.005, D - 0.01, 0.44, 0.455, 0.15, M.ceramic, { seg: 6 });
        });
        F.B(0.1, 0, L - 0.1, 0.01, 0.9, 1.06, metalOf(it));
      }),
      sp,
    );
  },
  // floating vanity with stone top; one mirror, basin and tap per basin
  // keys: topT stone thickness (default .02), drawers:"grid" = 2 x 2 handle-less fronts, tap:"wall", mirrorLights "sides" | "backlit"
  vanity(it) {
    const { F, L, D, sp } = framed(it),
      n = it.basins,
      sunk = it.basin === 'inset' && n === 1,
      at = (i) => (n === 1 ? L / 2 : 0.32 + (i * (L - 0.64)) / (n - 1));
    const brass = metalOf(it),
      topT = it.topT ?? 0.02,
      ch = 0.85 - topT - 0.01,
      grid = it.drawers === 'grid',
      wallTap = it.tap === 'wall',
      d1 = D - 0.04; // ch: cabinet top, d1: front edge of the basin opening
    glbSwap(
      it,
      group(it, () => {
        body(it, () => {
          (sunk
            ? [
                [0, L / 2 - 0.275, ch],
                [L / 2 - 0.275, L / 2 + 0.275, Math.min(0.7, ch)],
                [L / 2 + 0.275, L, ch],
              ]
            : [[0, L, ch]]
          ).forEach(([a, b, h]) => F.RB(a, 0.005, b, D - 0.04, 0.45, h, 0.015, M.walnut));
          const front = (a, b) => {
            const z0 = 0.453,
              z1 = ch - 0.003,
              zm = (z0 + z1) / 2; // fronts with 3 mm gaps; the grid splits each into 2 x 2
            if (!grid) return F.RB(a, D - 0.04, b, D - 0.02, z0, z1, 0.004, M.walnut);
            const um = (a + b) / 2;
            [
              [a, um - 0.0015],
              [um + 0.0015, b],
            ].forEach(([u0, u1]) =>
              [
                [z0, zm - 0.0015],
                [zm + 0.0015, z1],
              ].forEach(([w0, w1]) => F.RB(u0, D - 0.04, u1, D - 0.02, w0, w1, 0.004, M.walnut)),
            );
          };
          for (let i = 0; i < n; i++)
            front(
              (i * L) / n + (i ? 0.0015 : 0.003),
              ((i + 1) * L) / n - (i < n - 1 ? 0.0015 : 0.003),
            );
          if (sunk) {
            const u0 = L / 2 - 0.275,
              u1 = L / 2 + 0.275,
              d0 = 0.12; // stone top in strips around the 0.55 x 0.32 opening
            [
              [0, 0, L, d0],
              [0, d1, L, D],
              [0, d0, u0, d1],
              [u1, d0, L, d1],
            ].forEach((q) => F.B(...q, 0.85 - topT, 0.85, M.quartz));
          } else F.B(0, 0, L, D, 0.85 - topT, 0.85, M.quartz); // one front per basin, 3 mm gaps
          for (let i = 0; i < n; i++) {
            const u = at(i);
            if (sunk) {
              const u0 = u - 0.275,
                u1 = u + 0.275,
                d0 = 0.12,
                t = 0.012; // white bowl 0.12 deep lining the opening, rim just under the top, drain, deck tap
              F.RB(u0, d0, u1, d1, 0.73, 0.745, 0.01, M.ceramic);
              [
                [u0, d0, u1, d0 + t],
                [u0, d1 - t, u1, d1],
                [u0, d0, u0 + t, d1],
                [u1 - t, d0, u1, d1],
              ].forEach((q) => F.B(...q, 0.73, 0.848, M.ceramic));
              F.C(u, (d0 + d1) / 2, 0.022, 0.745, 0.748, brass);
              if (!wallTap)
                F.tube(
                  [
                    [u, 0.85, 0.06],
                    [u, 1.0, 0.06],
                    [u, 1.08, 0.09],
                    [u, 1.07, 0.18],
                  ],
                  0.01,
                  brass,
                );
            } else {
              F.lathe(BASIN, u, 0.23, 0.85, M.ceramic, { sd: 0.85, su: 1 });
              if (!wallTap)
                F.tube(
                  [
                    [u, 1.1, 0.005],
                    [u, 1.1, 0.09],
                    [u, 1.08, 0.12],
                  ],
                  0.01,
                  brass,
                );
            }
            if (wallTap) {
              [-0.11, 0.11].forEach((o) =>
                F.mesh(
                  new THREE.CylinderGeometry(0.022, 0.022, 0.035, 24)
                    .rotateX(Math.PI / 2)
                    .translate(u + o, 1.0, 0.0175),
                  brass,
                  { uv: false },
                ),
              );
              F.tube(
                [
                  [u, 0.99, 0],
                  [u, 0.99, 0.19],
                  [u, 0.955, 0.2],
                ],
                0.009,
                brass,
              );
            } // two round controls and a spout out of the wall
            if (!grid) F.pulls(D - 0.02, [{ kind: 'bar', u, h: 0.74, len: 0.256 }]);
          }
        });
        const sides = it.mirrorLights === 'sides',
          back = it.mirrorLights === 'backlit',
          inset = sides ? 0.12 : 0.06; // sides: mirror shortened, a lit brass bar at each end
        // backlit: frameless mirror, LED line along its top and bottom edge
        for (let i = 0; i < (it.mirror === 'single' ? 1 : n); i++) {
          const [a, b] = it.mirror === 'single' ? [inset, L - inset] : [at(i) - 0.27, at(i) + 0.27]; // mirror: 'single' = one over all basins
          if (back) {
            F.B(a, 0.005, b, 0.04, 1.22, 1.92, M.mirror);
            [
              [1.208, 1.22],
              [1.92, 1.932],
            ].forEach(([z0, z1]) => F.B(a, 0.005, b, 0.03, z0, z1, M.led, { cast: false }));
            continue;
          }
          F.B(a, 0.005, b, 0.04, 1.15, 1.95, M.mirror);
          if (!sides) F.B(a - 0.02, 0.035, b + 0.02, 0.045, 1.13, 1.97, M.led, { cast: false });
        }
        F.B(0.02, 0.01, 0.04, D - 0.04, 0.42, 0.44, M.led, { cast: false });
        if (it.underLight)
          F.B(0.08, D - 0.2, L - 0.08, D - 0.17, 0.447, 0.45, M.led, { cast: false }); // night glow under the cabinet, set back from the front edge
        if (sides)
          [0.07, L - 0.07].forEach((u, i) => {
            F.B(u - 0.02, 0.005, u + 0.02, 0.04, 1.3, 1.8, brass);
            F.B(u - 0.012, 0.04, u + 0.012, 0.046, 1.31, 1.79, M.led, { cast: false });
            lamp(...F.P(u + (i ? -0.25 : 0.25), 0.5), 1.55, 'mirrorBar');
          });
        else if (back) [1.17, 1.97].forEach((h) => lamp(...F.P(L / 2, 0.12), h, 'mirrorGlow'));
        else lamp(...F.P(L / 2 - 0.005, 0.27), 1.6, 'mirrorLight');
      }),
      sp,
    );
  },
  basinUnit(it) {
    const { F, L, D, sp } = framed(it),
      u = L / 2 + 0.005,
      brass = metalOf(it);
    group(it, () => {
      F.RB(0, 0, L, D, 0.62, 0.85, 0.015, M.walnut);
      F.lathe(SMALL, u, D / 2, 0.85, M.ceramic);
      F.tube(
        [
          [u, 1.06, 0],
          [u, 1.06, 0.07],
          [u, 1.04, 0.09],
        ],
        0.009,
        brass,
      );
      F.add(new THREE.CircleGeometry(0.22, 64), M.mirror, u, 1.55, 0.005, {
        uv: false,
        rotY: F.face,
      });
      F.add(new THREE.TorusGeometry(0.225, 0.012, 12, 64), M.led, u, 1.55, 0.006, {
        uv: false,
        rotY: F.face,
      });
      if (it.towel) {
        const [t0, t1] = it.towel.map((v) => v - sp.a0);
        [t0 + 0.05, t1 - 0.05].forEach((v) => F.C(v, 0.015, 0.015, 1.6, 1.62, brass, { seg: 10 }));
        F.RB(t0, 0, t1, 0.04, 1.0, 1.58, 0.02, M.towel);
      }
    });
  },
  towelRadiator(it) {
    const { F, L } = framed(it),
      brass = metalOf(it);
    group(it, () => {
      [0, L].forEach((u) => F.C(u, 0.03, 0.012, 0.3, 1.5, brass, { seg: 10 }));
      for (let i = 0; i < 7; i++)
        F.mesh(
          new THREE.CylinderGeometry(0.01, 0.01, L, 8)
            .rotateZ(Math.PI / 2)
            .translate(L / 2, 0.38 + i * 0.18, 0.03),
          brass,
          { uv: false },
        );
      F.RB(0.05, 0.01, L - 0.05, 0.07, 0.95, 1.45, 0.02, M.towel);
    });
  },
};
