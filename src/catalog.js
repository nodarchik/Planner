import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { movables } from './scene.js';
import { MODELS, swapIn } from './assets.js';
import { lamp } from './lighting.js';
import { M } from './materials.js';
import {
  B,
  C,
  RB,
  S,
  add,
  beginG,
  drape,
  endGRaw,
  lathe,
  pillow,
  pillowGeo,
  sector,
  tube,
} from './primitives.js';
import { cab } from './furniture/storage.js';
import { book, vase } from './furniture/decor.js';
import { barStool, shellChair, taskChair } from './furniture/chairs.js';
import { msg } from './i18n.js';

/* ================= furniture designs (Swap designs mode) ================= */
// every design is built around (0,0) in plan; the sitter / front faces -y (north) at rotation 0
export const faceTo = (x, y, tx, ty) => Math.atan2(-(tx - x), -(ty - y));
const legs4 = (x1, y1, x2, y2, h, r, m, inset = 0.06, rt) =>
  [
    [x1 + inset, y1 + inset],
    [x2 - inset, y1 + inset],
    [x1 + inset, y2 - inset],
    [x2 - inset, y2 - inset],
  ].forEach(([x, y]) => C(x, y, r, 0, h, m, { seg: 14, rt: rt ?? r }));
function cylAlong(axis, x, y, h, r, len, m) {
  const g = new THREE.CylinderGeometry(r, r, len, 28);
  axis === 'x' ? g.rotateZ(Math.PI / 2) : g.rotateX(Math.PI / 2);
  return add(g, m, x, h, y);
}
export const DESIGNS = {
  sofa: {
    label: msg('Sofa'),
    items: [
      {
        name: msg('Bouclé modern'),
        info: msg('2.20 × 0.90 · 3 seats'),
        opts: ['W'],
        build: (o) => {
          const W = o.W || 2.2,
            x1 = -W / 2,
            x2 = W / 2,
            y1 = -0.45,
            y2 = 0.45;
          B(x1 + 0.07, y1 + 0.07, x2 - 0.07, y2 - 0.07, 0, 0.08, M.carcass);
          RB(x1, y1, x2, y2, 0.08, 0.36, 0.04, M.boucle);
          RB(x1, y1, x1 + 0.18, y2, 0.08, 0.62, 0.06, M.boucle, { seg: 5 });
          RB(x2 - 0.18, y1, x2, y2, 0.08, 0.62, 0.06, M.boucle, { seg: 5 });
          const n = W >= 2 ? 3 : 2,
            w = (W - 0.36) / n;
          for (let i = 0; i < n; i++) {
            const a = x1 + 0.18 + i * w + 0.01,
              b = a + w - 0.02;
            RB(a, y1 + 0.02, b, y2 - 0.28, 0.34, 0.5, 0.06, M.boucle, { seg: 5 });
            RB(a, y2 - 0.27, b, y2 - 0.02, 0.34, 0.84, 0.07, M.boucle, { seg: 5 });
          }
          pillow(x1 + 0.44, 0.09, 0.64, 0.44, 0.15, 0.44, M.velvetTerra, 1.2, Math.PI);
          pillow(x2 - 0.44, 0.09, 0.64, 0.44, 0.15, 0.44, M.velvetSage, 1.2, Math.PI);
          drape(x2 - 0.18, y1 + 0.1, x2 + 0.01, y1 + 0.55, 0.64, 0.14, 0.05, 1, M.velvetChoco);
        },
      },
      {
        name: msg('Chesterfield'),
        info: msg('2.10 × 0.92 · tufted velvet'),
        opts: ['W'],
        build: (o) => {
          const W = o.W || 2.1,
            x1 = -W / 2,
            x2 = W / 2,
            y1 = -0.46,
            y2 = 0.46;
          [
            [x1 + 0.08, y1 + 0.08],
            [x2 - 0.08, y1 + 0.08],
            [x1 + 0.08, y2 - 0.08],
            [x2 - 0.08, y2 - 0.08],
          ].forEach(([x, y]) =>
            lathe(
              [
                [0, 0],
                [0.03, 0],
                [0.045, 0.04],
                [0.035, 0.09],
                [0, 0.09],
              ],
              x,
              y,
              0,
              M.walnut,
            ),
          );
          RB(x1, y1, x2, y2, 0.09, 0.42, 0.02, M.velvetChoco);
          [x1 + 0.11, x2 - 0.11].forEach((x) => {
            RB(x - 0.11, y1, x + 0.11, y2, 0.09, 0.62, 0.02, M.velvetChoco);
            cylAlong('y', x, 0, 0.64, 0.13, y2 - y1, M.velvetChoco);
          });
          RB(x1 + 0.2, y2 - 0.22, x2 - 0.2, y2, 0.42, 0.78, 0.02, M.velvetChoco);
          cylAlong('x', 0, y2 - 0.12, 0.78, 0.11, W - 0.3, M.velvetChoco);
          for (let r = 0; r < 2; r++)
            for (let i = 0; i < 9; i++)
              S(
                x1 + 0.3 + (i * (W - 0.6)) / 8 + (r ? (W - 0.6) / 16 : 0),
                y2 - 0.225,
                0.52 + r * 0.14,
                0.012,
                M.velvetChoco,
              );
          RB(x1 + 0.22, y1 + 0.03, x2 - 0.22, y2 - 0.22, 0.42, 0.56, 0.05, M.velvetChoco, {
            seg: 5,
          });
          pillow(x1 + 0.5, 0.1, 0.66, 0.42, 0.14, 0.42, M.linenSand, 1.2, Math.PI);
        },
      },
      {
        name: msg('Mid-century'),
        info: msg('1.90 × 0.85 · on walnut legs'),
        opts: ['W'],
        build: (o) => {
          const W = o.W || 1.9,
            x1 = -W / 2,
            x2 = W / 2,
            y1 = -0.425,
            y2 = 0.425;
          [
            [x1 + 0.08, y1 + 0.08],
            [x2 - 0.08, y1 + 0.08],
            [x1 + 0.08, y2 - 0.08],
            [x2 - 0.08, y2 - 0.08],
            [0, y1 + 0.08],
            [0, y2 - 0.08],
          ].forEach(([x, y]) => C(x, y, 0.022, 0, 0.2, M.walnut, { rt: 0.014, seg: 12 }));
          B(x1, y1, x2, y2, 0.2, 0.24, M.walnut);
          RB(x1 + 0.02, y1 + 0.02, x2 - 0.02, y2 - 0.02, 0.24, 0.38, 0.02, M.linenSand);
          RB(x1, y1, x1 + 0.09, y2, 0.24, 0.6, 0.02, M.linenSand);
          RB(x2 - 0.09, y1, x2, y2, 0.24, 0.6, 0.02, M.linenSand);
          const w = (W - 0.2) / 2;
          for (let i = 0; i < 2; i++) {
            const a = x1 + 0.1 + i * w + 0.005,
              b = a + w - 0.01;
            RB(a, y1 + 0.03, b, y2 - 0.22, 0.38, 0.5, 0.03, M.linenSand, { seg: 4 });
            RB(a, y2 - 0.21, b, y2 - 0.03, 0.4, 0.82, 0.03, M.linenSand, { seg: 4 });
            [0.55, 0.7].forEach((h) => S((a + b) / 2, y2 - 0.215, h, 0.012, M.linenSand));
          }
          pillow(x1 + 0.4, 0.05, 0.62, 0.4, 0.13, 0.4, M.velvetTerra, 1.25, Math.PI);
        },
      },
      {
        name: msg('Cloud modular'),
        info: msg('2.30 × 1.05 · deep & low'),
        opts: ['W'],
        build: (o) => {
          const W = o.W || 2.3,
            x1 = -W / 2,
            x2 = W / 2,
            y1 = -0.525,
            y2 = 0.525;
          RB(x1, y1, x2, y2, 0, 0.28, 0.1, M.boucle, { seg: 5 });
          [x1 + 0.16, x2 - 0.16].forEach((x) => {
            const g = pillowGeo(0.34, 0.58, 1.0, 0.5);
            add(g, M.boucle, x, 0.32, 0);
          });
          const w = (W - 0.34) / 3;
          for (let i = 0; i < 3; i++) {
            add(
              pillowGeo(w - 0.02, 0.24, 0.78, 0.6),
              M.boucle,
              x1 + 0.17 + w * i + w / 2,
              0.38,
              y1 + 0.41,
            );
            pillow(
              x1 + 0.17 + w * i + w / 2,
              y2 - 0.17,
              0.58,
              w - 0.04,
              0.26,
              0.5,
              M.boucle,
              1.35,
              Math.PI,
            );
          }
          pillow(x1 + 0.55, -0.05, 0.62, 0.4, 0.14, 0.4, M.velvetSage, 1.2, Math.PI);
        },
      },
      {
        name: msg('Corner chaise (L)'),
        info: msg('2.20 × 2.10 · chaise on the left'),
        build: (o) => {
          const x1 = -1.1,
            x2 = 1.1,
            y1 = -0.45,
            y2 = 0.45,
            cy1 = -1.65,
            cx2 = -0.2;
          B(x1 + 0.07, y1 + 0.07, x2 - 0.07, y2 - 0.07, 0, 0.08, M.carcass);
          B(x1 + 0.07, cy1 + 0.07, cx2 - 0.07, y1 + 0.07, 0, 0.08, M.carcass);
          RB(x1, y1, x2, y2, 0.08, 0.36, 0.04, M.boucle);
          RB(x1, cy1, cx2, y1 + 0.02, 0.08, 0.36, 0.04, M.boucle);
          RB(x2 - 0.18, y1, x2, y2, 0.08, 0.62, 0.06, M.boucle, { seg: 5 });
          RB(x1 + 0.02, y2 - 0.27, x1 + 0.27, y2 - 0.02, 0.34, 0.84, 0.07, M.boucle, { seg: 5 });
          RB(x1 + 0.29, y2 - 0.27, 0.07, y2 - 0.02, 0.34, 0.84, 0.07, M.boucle, { seg: 5 });
          RB(0.09, y2 - 0.27, x2 - 0.2, y2 - 0.02, 0.34, 0.84, 0.07, M.boucle, { seg: 5 });
          RB(x1 + 0.02, cy1 + 0.05, x1 + 0.27, -0.6, 0.34, 0.84, 0.07, M.boucle, { seg: 5 });
          RB(x1 + 0.02, -0.58, x1 + 0.27, y2 - 0.29, 0.34, 0.84, 0.07, M.boucle, { seg: 5 });
          RB(x1 + 0.29, cy1 + 0.02, cx2 - 0.02, y1 - 0.01, 0.34, 0.5, 0.06, M.boucle, { seg: 5 });
          [
            [x1 + 0.29, 0.12],
            [0.14, x2 - 0.2],
          ].forEach(([a, b]) =>
            RB(a, y1 + 0.01, b, y2 - 0.29, 0.34, 0.5, 0.06, M.boucle, { seg: 5 }),
          );
          pillow(-0.35, 0.05, 0.64, 0.46, 0.15, 0.46, M.velvetTerra, 1.2, Math.PI);
          pillow(-0.65, 0.0, 0.64, 0.46, 0.15, 0.46, M.velvetSage, 1.2, Math.PI * 0.75);
          pillow(-0.68, -1.15, 0.64, 0.42, 0.15, 0.42, M.velvetToffee, 1.2, Math.PI / 2);
        },
      },
      {
        name: msg('Curved'),
        info: msg('2.30 wide · arc back'),
        build: () => {
          const cy = -1.7,
            A = 0.62,
            a1 = Math.PI / 2 - A,
            a2 = Math.PI / 2 + A;
          sector(0, cy, 1.25, 1.95, a1 + 0.02, a2 - 0.02, 0, 0.08, M.carcass, 0.01);
          sector(0, cy, 1.15, 2.05, a1, a2, 0.08, 0.34, M.boucleOat, 0.05);
          sector(0, cy, 1.18, 1.8, a1 + 0.1, a2 - 0.1, 0.33, 0.5, M.boucleOat, 0.06);
          sector(0, cy, 1.76, 2.03, a1, a2, 0.33, 0.84, M.boucleOat, 0.075);
          [-0.3, 0, 0.3].forEach((d, i) => {
            const a = Math.PI / 2 + d,
              r = 1.7;
            pillow(
              r * Math.cos(a),
              cy + r * Math.sin(a),
              0.64,
              0.42,
              0.15,
              0.42,
              [M.velvetTerra, M.linenSand, M.velvetSage][i],
              1.2,
              Math.atan2(-Math.cos(a), -Math.sin(a)),
            );
          });
        },
      },
      {
        name: msg('Corner chaise (R)'),
        info: msg('2.20 × 2.10 · chaise on the right'),
        opts: ['W'],
        build: (o) => {
          const X = (v) => -v,
            R = (a, b, c, d, h1, h2, r, m, o) =>
              RB(Math.min(X(a), X(b)), c, Math.max(X(a), X(b)), d, h1, h2, r, m, o),
            BB = (a, b, c, d, h1, h2, m) => B(X(a), b, X(c), d, h1, h2, m);
          const W = o.W || 2.2,
            x1 = -W / 2,
            x2 = W / 2,
            y1 = -0.45,
            y2 = 0.45,
            cy1 = -1.65,
            cx2 = x1 + 0.9;
          BB(x1 + 0.07, y1 + 0.07, x2 - 0.07, y2 - 0.07, 0, 0.08, M.carcass);
          BB(x1 + 0.07, cy1 + 0.07, cx2 - 0.07, y1 + 0.07, 0, 0.08, M.carcass);
          R(x1, x2, y1, y2, 0.08, 0.36, 0.04, M.boucle);
          R(x1, cx2, cy1, y1 + 0.02, 0.08, 0.36, 0.04, M.boucle);
          R(x2 - 0.18, x2, y1, y2, 0.08, 0.62, 0.06, M.boucle, { seg: 5 });
          R(x1 + 0.02, x1 + 0.27, y2 - 0.27, y2 - 0.02, 0.34, 0.84, 0.07, M.boucle, { seg: 5 });
          {
            const a = x1 + 0.29,
              b = x2 - 0.2,
              n = Math.max(2, Math.round((b - a) / 0.66)),
              w = (b - a) / n;
            for (let i = 0; i < n; i++) {
              const p = a + i * w + (i ? 0.01 : 0),
                q = a + (i + 1) * w - (i < n - 1 ? 0.01 : 0);
              R(p, q, y2 - 0.27, y2 - 0.02, 0.34, 0.84, 0.07, M.boucle, { seg: 5 });
              R(p, q, y1 + 0.01, y2 - 0.29, 0.34, 0.5, 0.06, M.boucle, { seg: 5 });
            }
          }
          R(x1 + 0.02, x1 + 0.27, cy1 + 0.05, -0.6, 0.34, 0.84, 0.07, M.boucle, { seg: 5 });
          R(x1 + 0.02, x1 + 0.27, -0.58, y2 - 0.29, 0.34, 0.84, 0.07, M.boucle, { seg: 5 });
          R(x1 + 0.29, cx2 - 0.02, cy1 + 0.02, y1 - 0.01, 0.34, 0.5, 0.06, M.boucle, { seg: 5 });
          pillow(-(x1 + 1.45), 0.05, 0.64, 0.46, 0.15, 0.46, M.velvetTerra, 1.2, Math.PI);
          pillow(-(x1 + 1.75), 0.0, 0.64, 0.46, 0.15, 0.46, M.velvetSage, 1.2, -Math.PI * 0.75);
          pillow(-(x1 + 0.42), -1.15, 0.64, 0.42, 0.15, 0.42, M.velvetToffee, 1.2, -Math.PI / 2);
        },
      },
    ],
  },
  coffee: {
    label: msg('Coffee table'),
    items: [
      {
        name: msg('Travertine slab'),
        info: '0.80 × 0.45 × 0.38',
        build: () => {
          B(-0.34, -0.165, 0.34, 0.165, 0.01, 0.3, M.walnut);
          RB(-0.4, -0.225, 0.4, 0.225, 0.3, 0.38, 0.012, M.trav);
          book(-0.2, -0.05, 0.38, 0.22, 0.16, 0.03, M.book2, 0.2);
          S(0.22, 0.01, 0.43, 0.045, M.stonewareDark);
        },
      },
      {
        name: msg('Round marble'),
        info: 'Ø0.70 × 0.38',
        build: () => {
          lathe(
            [
              [0, 0],
              [0.2, 0],
              [0.21, 0.02],
              [0.12, 0.08],
              [0.08, 0.3],
              [0, 0.3],
            ],
            0,
            0,
            0,
            M.brass,
          );
          lathe(
            [
              [0, 0.3],
              [0.35, 0.3],
              [0.35, 0.38],
              [0, 0.38],
            ],
            0,
            0,
            0,
            M.marble,
            { seg: 96 },
          );
          vase(0.1, 0.05, 0.38, 0.6, M.ceramic);
        },
      },
      {
        name: msg('Oval walnut'),
        info: '1.00 × 0.55 × 0.36',
        build: () => {
          lathe(
            [
              [0, 0.32],
              [0.5, 0.32],
              [0.5, 0.36],
              [0, 0.36],
            ],
            0,
            0,
            0,
            M.walnut,
            { sz: 0.55, seg: 96 },
          );
          [
            [-0.32, -0.12],
            [0.32, -0.12],
            [0, 0.17],
          ].forEach(([x, y]) => C(x, y, 0.025, 0, 0.32, M.walnut, { rt: 0.018, seg: 12 }));
          book(-0.15, 0, 0.36, 0.2, 0.15, 0.03, M.book1, 0.3);
        },
      },
      {
        name: msg('Glass & brass'),
        info: '0.90 × 0.50 × 0.40',
        build: () => {
          const x = 0.45,
            y = 0.25;
          [
            [-x, -y],
            [x, -y],
            [-x, y],
            [x, y],
          ].forEach(([a, b]) => B(a - 0.01, b - 0.01, a + 0.01, b + 0.01, 0, 0.4, M.brass));
          [-y, y].forEach((b) => {
            B(-x, b - 0.01, x, b + 0.01, 0.38, 0.4, M.brass);
            B(-x, b - 0.01, x, b + 0.01, 0.08, 0.1, M.brass);
          });
          [-x, x].forEach((a) => {
            B(a - 0.01, -y, a + 0.01, y, 0.38, 0.4, M.brass);
          });
          B(-x + 0.01, -y + 0.01, x - 0.01, y - 0.01, 0.39, 0.402, M.glassTint, { cast: false });
          B(-x + 0.01, -y + 0.01, x - 0.01, y - 0.01, 0.09, 0.11, M.oakFurn);
          S(0.15, 0.05, 0.44, 0.04, M.stonewareDark);
        },
      },
      {
        name: msg('Nesting pair'),
        info: 'Ø0.55 + Ø0.40',
        build: () => {
          [
            [-0.12, 0, 0.275, 0.42],
            [0.24, 0.12, 0.2, 0.34],
          ].forEach(([x, y, r, h]) => {
            C(x, y, r, h - 0.025, h, M.oakFurn, { seg: 64 });
            [0, 2.09, 4.19].forEach((a) =>
              C(
                x + Math.cos(a) * (r - 0.06),
                y + Math.sin(a) * (r - 0.06),
                0.012,
                0,
                h - 0.025,
                M.blackMetal,
                { seg: 8 },
              ),
            );
          });
        },
      },
      {
        name: msg('Bouclé ottoman'),
        info: '0.80 × 0.60 × 0.42',
        build: () => {
          RB(-0.4, -0.3, 0.4, 0.3, 0.03, 0.42, 0.1, M.boucleOat, { seg: 6 });
          RB(-0.18, -0.12, 0.18, 0.12, 0.42, 0.44, 0.02, M.walnut);
          S(0, 0, 0.48, 0.04, M.brass);
        },
      },
      {
        name: msg('Rect travertine 1.20'),
        info: '1.20 × 0.60 × 0.38',
        build: () => {
          B(-0.5, -0.22, -0.38, 0.22, 0.01, 0.3, M.walnut);
          B(0.38, -0.22, 0.5, 0.22, 0.01, 0.3, M.walnut);
          RB(-0.6, -0.3, 0.6, 0.3, 0.3, 0.38, 0.012, M.trav);
          book(-0.3, -0.05, 0.38, 0.24, 0.17, 0.035, M.book2, 0.2);
          book(-0.3, -0.05, 0.415, 0.2, 0.14, 0.03, M.book3, 0.1);
          S(0.3, 0.02, 0.44, 0.05, M.stonewareDark);
          lathe(
            [
              [0, 0],
              [0.05, 0],
              [0.06, 0.1],
              [0.04, 0.2],
              [0, 0.21],
            ],
            0.05,
            0.1,
            0.38,
            M.stoneware,
          );
        },
      },
    ],
  },
  dining: {
    label: msg('Dining table'),
    items: [
      {
        name: msg('Tulip, travertine'),
        info: msg('Ø0.90 · seats 4'),
        build: () => {
          lathe(
            [
              [0, 0],
              [0.27, 0],
              [0.275, 0.015],
              [0.2, 0.03],
              [0.07, 0.1],
              [0.05, 0.4],
              [0.09, 0.64],
              [0.2, 0.7],
              [0, 0.7],
            ],
            0,
            0,
            0,
            M.resin,
          );
          lathe(
            [
              [0, 0.7],
              [0.43, 0.7],
              [0.45, 0.715],
              [0.45, 0.735],
              [0.44, 0.75],
              [0, 0.75],
            ],
            0,
            0,
            0,
            M.trav,
            { seg: 96 },
          );
        },
      },
      {
        name: msg('Square oak'),
        info: msg('0.85 × 0.85 · seats 4'),
        build: () => {
          RB(-0.425, -0.425, 0.425, 0.425, 0.72, 0.75, 0.008, M.oakFurn);
          legs4(-0.425, -0.425, 0.425, 0.425, 0.72, 0.025, M.oakFurn, 0.05);
          B(-0.37, -0.38, 0.37, -0.36, 0.64, 0.72, M.oakFurn);
          B(-0.37, 0.36, 0.37, 0.38, 0.64, 0.72, M.oakFurn);
        },
      },
      {
        name: msg('Marble pedestal'),
        info: msg('Ø1.00 · seats 4–5'),
        build: () => {
          lathe(
            [
              [0, 0],
              [0.3, 0],
              [0.3, 0.02],
              [0.14, 0.06],
              [0.11, 0.72],
              [0, 0.72],
            ],
            0,
            0,
            0,
            M.marble,
          );
          lathe(
            [
              [0, 0.72],
              [0.5, 0.72],
              [0.5, 0.75],
              [0, 0.75],
            ],
            0,
            0,
            0,
            M.marble,
            { seg: 96 },
          );
        },
      },
      {
        name: msg('Walnut X-base'),
        info: msg('0.90 × 0.90 · seats 4'),
        build: () => {
          RB(-0.45, -0.45, 0.45, 0.45, 0.72, 0.76, 0.01, M.walnut);
          [Math.PI / 4, -Math.PI / 4].forEach((a) => {
            const g = new THREE.BoxGeometry(1.1, 0.05, 0.06);
            g.rotateY(a);
            add(g, M.walnut, 0, 0.03, 0);
          });
          C(0, 0, 0.06, 0.05, 0.72, M.walnut, { seg: 24 });
        },
      },
      {
        name: msg('Round oak trestle'),
        info: msg('Ø0.90 · 3 legs'),
        build: () => {
          lathe(
            [
              [0, 0.72],
              [0.45, 0.72],
              [0.45, 0.75],
              [0, 0.75],
            ],
            0,
            0,
            0,
            M.oakFurn,
            { seg: 96 },
          );
          [0, 2.09, 4.19].forEach((a) => {
            tube(
              [
                [Math.cos(a) * 0.14, 0.7, Math.sin(a) * 0.14],
                [Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36],
              ],
              0.022,
              M.oakFurn,
              { seg: 4, rs: 10 },
            );
          });
        },
      },
      {
        name: msg('Rect travertine 1.40'),
        info: msg('1.40 × 0.80 · seats 4–6'),
        build: () => {
          RB(-0.7, -0.4, 0.7, 0.4, 0.71, 0.75, 0.008, M.trav);
          [
            [-0.62, -0.32],
            [0.62, -0.32],
            [-0.62, 0.32],
            [0.62, 0.32],
          ].forEach(([x, y]) => B(x - 0.025, y - 0.025, x + 0.025, y + 0.025, 0, 0.71, M.walnut));
          B(-0.62, -0.33, 0.62, -0.31, 0.64, 0.71, M.walnut);
          B(-0.62, 0.31, 0.62, 0.33, 0.64, 0.71, M.walnut);
        },
      },
    ],
  },
  chair: {
    label: msg('Dining chair'),
    items: [
      {
        name: msg('Shell velvet'),
        info: msg('Ø0.48 · swivel base'),
        build: () => shellChair(0, 0, 0, -1),
      },
      {
        name: msg('Wishbone'),
        info: msg('0.55 × 0.51 · oak + cord'),
        build: () => {
          legs4(-0.25, -0.23, 0.25, 0.23, 0.45, 0.016, M.oakFurn, 0.03);
          RB(-0.25, -0.24, 0.25, 0.2, 0.43, 0.46, 0.01, M.rattan);
          const pts = [];
          for (let i = 0; i <= 20; i++) {
            const a = (Math.PI * i) / 20;
            pts.push([Math.cos(a) * 0.25, 0.72, 0.02 + Math.sin(a) * 0.2]);
          }
          tube(pts, 0.014, M.oakFurn, { seg: 40, rs: 8 });
          tube(
            [
              [0, 0.46, 0.2],
              [0, 0.58, 0.19],
              [-0.06, 0.7, 0.21],
            ],
            0.012,
            M.oakFurn,
            { seg: 8 },
          );
          tube(
            [
              [0, 0.58, 0.19],
              [0.06, 0.7, 0.21],
            ],
            0.012,
            M.oakFurn,
            { seg: 8 },
          );
          [-0.25, 0.25].forEach((x) => C(x, 0.02, 0.016, 0.46, 0.72, M.oakFurn, { seg: 10 }));
        },
      },
      {
        name: msg('Parsons'),
        info: msg('0.47 × 0.55 · upholstered'),
        build: () => {
          legs4(-0.23, -0.25, 0.23, 0.27, 0.38, 0.018, M.walnut, 0.03);
          RB(-0.235, -0.27, 0.235, 0.23, 0.38, 0.48, 0.03, M.linenSand);
          RB(-0.235, 0.2, 0.235, 0.27, 0.38, 0.94, 0.03, M.linenSand);
        },
      },
      {
        name: msg('Cantilever'),
        info: msg('0.48 × 0.58 · chrome'),
        build: () => {
          [-0.21, 0.21].forEach((x) =>
            tube(
              [
                [x, 0.45, -0.24],
                [x, 0.45, 0.14],
                [x, 0.03, 0.18],
                [x, 0.01, -0.26],
                [x, 0.03, -0.3],
              ],
              0.011,
              M.steel,
              { seg: 40, rs: 8 },
            ),
          );
          RB(-0.23, -0.26, 0.23, 0.18, 0.44, 0.5, 0.03, M.velvetChoco);
          const g = new RoundedBoxGeometry(0.46, 0.38, 0.05, 4, 0.02);
          g.rotateX(-0.12);
          add(g, M.velvetChoco, 0, 0.72, 0.2);
          [-0.21, 0.21].forEach((x) =>
            tube(
              [
                [x, 0.48, 0.16],
                [x, 0.9, 0.22],
              ],
              0.011,
              M.steel,
              { seg: 8, rs: 8 },
            ),
          );
        },
      },
      {
        name: msg('Rattan bistro'),
        info: msg('0.50 × 0.52 · woven'),
        build: () => {
          legs4(-0.23, -0.24, 0.23, 0.22, 0.45, 0.014, M.rattanDark, 0.03);
          C(0, -0.01, 0.24, 0.42, 0.46, M.rattan, { seg: 40 });
          sector(0, 0, 0.2, 0.24, Math.PI * 0.25, Math.PI * 0.75, 0.46, 0.82, M.rattan, 0.012);
          tube(
            [
              [-0.2, 0.82, 0.13],
              [0, 0.86, 0.24],
              [0.2, 0.82, 0.13],
            ],
            0.014,
            M.rattanDark,
            { seg: 24 },
          );
        },
      },
    ],
  },
  armchair: {
    label: msg('Armchair'),
    items: [
      {
        name: msg('Bouclé tub'),
        info: '0.78 × 0.74',
        build: () => {
          lathe(
            [
              [0, 0],
              [0.37, 0],
              [0.39, 0.02],
              [0.39, 0.38],
              [0, 0.38],
            ],
            0,
            0,
            0,
            M.boucle,
            { sz: 0.95 },
          );
          sector(0, 0, 0.26, 0.39, Math.PI * 0.02, Math.PI * 0.98, 0.36, 0.72, M.boucle, 0.05);
          lathe(
            [
              [0, 0.38],
              [0.3, 0.38],
              [0.31, 0.44],
              [0.28, 0.47],
              [0, 0.47],
            ],
            0,
            -0.03,
            0,
            M.boucleOat,
          );
          pillow(0, 0.1, 0.58, 0.36, 0.13, 0.3, M.velvetTerra, 1.2, Math.PI);
        },
      },
      {
        name: msg('Wingback'),
        info: msg('0.80 × 0.82 · velvet'),
        build: () => {
          legs4(-0.36, -0.36, 0.36, 0.38, 0.14, 0.022, M.walnut, 0.05, 0.015);
          RB(-0.36, -0.38, 0.36, 0.32, 0.14, 0.44, 0.03, M.velvetSage);
          RB(-0.33, -0.36, 0.33, 0.2, 0.44, 0.54, 0.04, M.velvetSage);
          RB(-0.36, 0.24, 0.36, 0.4, 0.14, 1.08, 0.04, M.velvetSage);
          [-0.33, 0.33].forEach((x) => {
            RB(x - 0.05, -0.12, x + 0.05, 0.38, 0.44, 0.92, 0.04, M.velvetSage);
            RB(x - 0.05, -0.38, x + 0.05, -0.1, 0.44, 0.62, 0.04, M.velvetSage);
          });
        },
      },
      {
        name: msg('Mid-century lounge'),
        info: msg('0.74 × 0.80 · walnut frame'),
        build: () => {
          [-0.33, 0.33].forEach((x) =>
            tube(
              [
                [x, 0.02, -0.36],
                [x, 0.46, -0.3],
                [x, 0.52, -0.05],
                [x, 0.5, 0.2],
                [x, 0.02, 0.36],
              ],
              0.022,
              M.walnut,
              { seg: 30, rs: 10 },
            ),
          );
          RB(-0.31, -0.34, 0.31, 0.22, 0.3, 0.42, 0.04, M.velvetToffee);
          const g = new RoundedBoxGeometry(0.62, 0.52, 0.1, 4, 0.04);
          g.rotateX(-0.3);
          add(g, M.velvetToffee, 0, 0.66, 0.28);
        },
      },
      {
        name: msg('Barrel swivel'),
        info: 'Ø0.76',
        build: () => {
          C(0, 0, 0.25, 0, 0.03, M.brass, { seg: 40 });
          C(0, 0, 0.05, 0.03, 0.14, M.brass, { seg: 20 });
          lathe(
            [
              [0, 0.14],
              [0.36, 0.14],
              [0.38, 0.16],
              [0.38, 0.4],
              [0, 0.4],
            ],
            0,
            0,
            0,
            M.velvetTerra,
          );
          sector(
            0,
            0,
            0.26,
            0.38,
            Math.PI * -0.05,
            Math.PI * 1.05,
            0.38,
            0.74,
            M.velvetTerra,
            0.06,
          );
          lathe(
            [
              [0, 0.4],
              [0.29, 0.4],
              [0.3, 0.46],
              [0.27, 0.49],
              [0, 0.49],
            ],
            0,
            -0.02,
            0,
            M.velvetTerra,
          );
        },
      },
      {
        name: msg('Rattan lounge'),
        info: '0.80 × 0.78',
        build: () => {
          legs4(-0.34, -0.34, 0.34, 0.34, 0.16, 0.02, M.rattanDark, 0.04);
          RB(-0.36, -0.36, 0.36, 0.34, 0.16, 0.26, 0.03, M.rattanDark);
          sector(0, -0.05, 0.32, 0.38, Math.PI * 0.05, Math.PI * 0.95, 0.26, 0.9, M.rattan, 0.015);
          RB(-0.32, -0.34, 0.32, 0.22, 0.26, 0.4, 0.05, M.linenOut, { seg: 5 });
          pillow(0, 0.12, 0.56, 0.42, 0.14, 0.34, M.linenOut, 1.2, Math.PI);
        },
      },
    ],
  },
  stool: {
    label: msg('Bar stool'),
    items: [
      { name: msg('Velvet pedestal'), info: msg('Ø0.40 · seat 0.65'), build: () => barStool(0, 0) },
      {
        name: msg('Oak saddle'),
        info: msg('0.40 × 0.36 · seat 0.65'),
        build: () => {
          [
            [-0.15, -0.13],
            [0.15, -0.13],
            [-0.15, 0.13],
            [0.15, 0.13],
          ].forEach(([x, y]) =>
            tube(
              [
                [x * 0.7, 0.63, y * 0.7],
                [x, 0, y],
              ],
              0.016,
              M.oakFurn,
              { seg: 4, rs: 8 },
            ),
          );
          B(-0.14, -0.12, 0.14, 0.12, 0.25, 0.27, M.oakFurn, { clamp: false });
          RB(-0.19, -0.17, 0.19, 0.17, 0.62, 0.66, 0.03, M.oakFurn);
        },
      },
      {
        name: msg('Low-back stool'),
        info: msg('Ø0.42 · seat 0.65'),
        build: () => {
          C(0, 0, 0.2, 0, 0.015, M.blackMetal);
          C(0, 0, 0.022, 0.015, 0.62, M.blackMetal, { seg: 16 });
          add(new THREE.TorusGeometry(0.17, 0.01, 8, 40).rotateX(Math.PI / 2), M.brass, 0, 0.3, 0, {
            uv: false,
          });
          lathe(
            [
              [0, 0.62],
              [0.2, 0.62],
              [0.21, 0.64],
              [0.2, 0.68],
              [0, 0.69],
            ],
            0,
            0,
            0,
            M.boucleOat,
          );
          sector(0, 0, 0.17, 0.21, Math.PI * 0.15, Math.PI * 0.85, 0.66, 0.84, M.boucleOat, 0.015);
        },
      },
      {
        name: msg('Cane seat'),
        info: msg('0.38 × 0.38 · seat 0.65'),
        build: () => {
          legs4(-0.17, -0.17, 0.17, 0.17, 0.63, 0.016, M.rattanDark, 0.02);
          B(-0.15, -0.15, 0.15, 0.15, 0.28, 0.3, M.rattanDark, { clamp: false });
          C(0, 0, 0.19, 0.62, 0.66, M.rattan, { seg: 40 });
        },
      },
      {
        name: msg('Hairpin metal'),
        info: msg('Ø0.36 · seat 0.65'),
        build: () => {
          [0, 2.09, 4.19].forEach((a) =>
            tube(
              [
                [Math.cos(a) * 0.08, 0.63, Math.sin(a) * 0.08],
                [Math.cos(a) * 0.19, 0, Math.sin(a) * 0.19],
              ],
              0.009,
              M.blackMetal,
              { seg: 4, rs: 8 },
            ),
          );
          C(0, 0, 0.18, 0.62, 0.66, M.walnut, { seg: 40 });
        },
      },
    ],
  },
  sidetable: {
    label: msg('Side table'),
    items: [
      {
        name: msg('Travertine drum'),
        info: 'Ø0.45 × 0.50',
        build: () => {
          lathe(
            [
              [0, 0],
              [0.18, 0],
              [0.12, 0.22],
              [0.12, 0.46],
              [0.225, 0.48],
              [0.225, 0.5],
              [0, 0.5],
            ],
            0,
            0,
            0,
            M.trav,
          );
          vase(0, 0, 0.5, 0.45, M.stonewareDark);
        },
      },
    ],
  },
  floorlamp: {
    label: msg('Floor lamp'),
    items: [
      {
        name: msg('Linen drum lamp'),
        info: 'Ø0.45 × 1.60',
        build: () => {
          C(0, 0, 0.15, 0, 0.025, M.blackMetal);
          C(0, 0, 0.012, 0.025, 1.25, M.brass, { seg: 10 });
          lathe(
            [
              [0.18, 1.25],
              [0.2, 1.25],
              [0.18, 1.55],
              [0.16, 1.55],
            ],
            0,
            0,
            0,
            M.opal,
            { seg: 48 },
          );
          lamp(0, 0, 1.35, 'floorLamp');
        },
      },
    ],
  },
  desk: {
    label: msg('Desk'),
    items: [
      {
        name: msg('Oak writing desk'),
        info: '0.90 × 0.60 × 0.75',
        build: () => {
          RB(-0.45, -0.3, 0.45, 0.3, 0.72, 0.75, 0.008, M.oakFurn);
          legs4(-0.45, -0.3, 0.45, 0.3, 0.72, 0.02, M.blackMetal, 0.04);
          cab({
            axis: 'x',
            a1: -0.43,
            a2: 0.43,
            back: -0.28,
            front: 0.28,
            h1: 0.64,
            h2: 0.72,
            cols: [
              [1, 1],
              [1, 1],
            ],
            fm: M.lacquerCream,
          });
          B(-0.16, -0.13, 0.16, 0.09, 0.75, 0.765, M.steel);
          {
            const g = new THREE.BoxGeometry(0.32, 0.21, 0.007);
            const m = add(g, M.blackMetal, 0, 0.87, -0.14);
            m.rotation.x = -0.28;
          }
          C(0.33, -0.2, 0.06, 0.75, 0.765, M.brass);
          tube(
            [
              [0.33, 0.765, -0.2],
              [0.31, 1.08, -0.18],
              [0.22, 1.18, -0.08],
            ],
            0.008,
            M.brass,
            { seg: 16 },
          );
          lathe(
            [
              [0, 0],
              [0.03, 0],
              [0.07, -0.06],
              [0.075, -0.07],
              [0, -0.06],
            ],
            0.2,
            -0.06,
            1.18,
            M.opal,
          );
          lamp(0.2, -0.06, 1.08, 'tableLamp');
          book(-0.33, -0.1, 0.75, 0.2, 0.15, 0.03, M.book1, 0.2);
        },
      },
      {
        name: msg('Long oak desk + monitor'),
        info: '1.40 × 0.70 × 0.75',
        build: () => {
          RB(-0.7, -0.35, 0.7, 0.35, 0.72, 0.75, 0.008, M.oakFurn);
          [
            [-0.66, -0.31],
            [0.66, -0.31],
            [-0.66, 0.31],
            [0.66, 0.31],
          ].forEach(([x, y]) => B(x - 0.02, y - 0.02, x + 0.02, y + 0.02, 0, 0.72, M.blackMetal));
          cab({
            axis: 'x',
            a1: 0.2,
            a2: 0.66,
            back: -0.33,
            front: 0.33,
            h1: 0.5,
            h2: 0.72,
            cols: [[1, 2]],
            fm: M.lacquerCream,
          });
          B(-0.35, -0.24, 0.35, -0.21, 0.77, 1.15, M.blackMetal);
          B(-0.34, -0.212, 0.34, -0.209, 0.79, 1.13, M.screen, { cast: false });
          B(-0.04, -0.26, 0.04, -0.2, 0.75, 0.79, M.blackMetal);
          B(-0.22, -0.02, 0.22, 0.12, 0.75, 0.765, M.plastic);
          RB(0.3, -0.05, 0.42, 0.1, 0.75, 0.77, 0.01, M.plastic);
          C(-0.55, -0.2, 0.06, 0.75, 0.765, M.brass);
          tube(
            [
              [-0.55, 0.765, -0.2],
              [-0.57, 1.1, -0.18],
              [-0.45, 1.2, -0.08],
            ],
            0.008,
            M.brass,
            { seg: 16 },
          );
          lathe(
            [
              [0, 0],
              [0.03, 0],
              [0.07, -0.06],
              [0.075, -0.07],
              [0, -0.06],
            ],
            -0.42,
            -0.06,
            1.2,
            M.opal,
          );
          lamp(-0.42, -0.06, 1.1, 'tableLamp');
          book(0.5, -0.2, 0.75, 0.2, 0.15, 0.04, M.book2, 0.1);
        },
      },
    ],
  },
  deskchair: {
    label: msg('Desk chair'),
    items: [
      { name: msg('Swivel task chair'), info: 'Ø0.60', build: () => taskChair(0, 0, -Math.PI / 2) },
    ],
  },
};
// model designs: a procedural design of the same type stands in until the GLB has loaded
export const MODEL_NAMES = [
  msg('Modern coffee table'),
  msg('Modern armchair'),
  msg('Side table'),
  msg('Dining chair'),
  msg('Bar chair'),
];
const MODEL_DESIGNS = {
  coffee: [['modern_coffee_table_01', 6]],
  armchair: [['modern_arm_chair_01', 3]],
  sidetable: [['side_table_01', 0]],
  chair: [['dining_chair_02', 1]],
  stool: [['bar_chair_round_01', 0]],
};
for (const [type, list] of Object.entries(MODEL_DESIGNS))
  for (const [id, standIn] of list) {
    const m = MODELS[id];
    DESIGNS[type].items.push({
      name: m.name + ' (3D model)',
      base: m.name,
      info: `${m.size[0].toFixed(2)} × ${m.size[1].toFixed(2)} × ${m.size[2].toFixed(2)}`,
      model: id,
      build: DESIGNS[type].items[standIn].build,
    });
  }
function makeTyped(type, d, opts) {
  const design = DESIGNS[type].items[d];
  beginG(DESIGNS[type].label);
  design.build(opts || {});
  const g = endGRaw();
  g.userData.type = type;
  g.userData.design = d;
  if (design.model) swapIn(g, design.model);
  return g;
}
export function typed(type, d, x, y, face = 0, opts) {
  const g = makeTyped(type, d, opts);
  g.position.set(x, 0, y);
  g.rotation.y = face;
  g.userData.home = { x, z: y, r: face };
  movables.push(g);
  return g;
}
