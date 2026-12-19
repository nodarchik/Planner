import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { M } from '../materials.js';
import { B, C, RB, add, drape, lathe, pillow } from '../primitives.js';
import { mushroomLamp } from './decor.js';

export function bed(cx, headY, w, l, dir, accent, duvetMat, throwMat) {
  const y1 = dir > 0 ? headY + 0.08 : headY - 0.08 - l,
    y2 = dir > 0 ? headY + 0.08 + l : headY - 0.08;
  // channel-tufted upholstered headboard on the wall
  const hb0 = dir > 0 ? headY : headY - 0.09,
    hb1 = dir > 0 ? headY + 0.09 : headY;
  B(cx - w / 2 - 0.14, hb0, cx + w / 2 + 0.14, (hb0 + hb1) / 2, 0.12, 1.18, M.carcass);
  const n = 9,
    cw = (w + 0.28) / n;
  for (let i = 0; i < n; i++) {
    const x0 = cx - w / 2 - 0.14 + i * cw;
    const g = new RoundedBoxGeometry(cw - 0.004, 1.06, 0.085, 5, 0.04);
    add(g, accent, x0 + cw / 2, 0.12 + 0.53, (hb0 + hb1) / 2 + (dir > 0 ? 0.005 : -0.005));
  }
  // floating platform (walnut) with LED underglow
  B(cx - w / 2 + 0.14, y1 + 0.14, cx + w / 2 - 0.14, y2 - 0.14, 0.0, 0.12, M.carcass);
  B(cx - w / 2 + 0.15, y1 + 0.15, cx + w / 2 - 0.15, y2 - 0.15, 0.002, 0.006, M.led, {
    cast: false,
  });
  RB(cx - w / 2, y1, cx + w / 2, y2, 0.12, 0.3, 0.025, M.walnut);
  RB(cx - w / 2 + 0.03, y1 + 0.03, cx + w / 2 - 0.03, y2 - 0.03, 0.3, 0.54, 0.07, M.linenWhite, {
    seg: 5,
  });
  // duvet + folded throw
  const dy1 = dir > 0 ? y1 + 0.55 : y1,
    dy2 = dir > 0 ? y2 : y2 - 0.55;
  drape(cx - w / 2 + 0.02, dy1, cx + w / 2 - 0.02, dy2, 0.565, 0.36, 0.3, dir, duvetMat);
  RB(
    cx - w / 2 - 0.015,
    dir > 0 ? dy1 - 0.03 : dy2 - 0.22,
    cx + w / 2 + 0.015,
    dir > 0 ? dy1 + 0.22 : dy2 + 0.03,
    0.55,
    0.595,
    0.02,
    M.linenWhite,
    { seg: 5 },
  );
  const ty1 = dir > 0 ? y2 - 0.62 : y1,
    ty2 = dir > 0 ? y2 : y1 + 0.62;
  drape(cx - w / 2 - 0.01, ty1, cx + w / 2 + 0.01, ty2, 0.6, 0.42, 0.34, dir, throwMat);
  // pillows
  const py = dir > 0 ? y1 + 0.2 : y2 - 0.2,
    lean = dir > 0 ? 1.05 : -1.05;
  pillow(cx - w / 4 + 0.02, py, 0.75, 0.7, 0.18, 0.48, M.linenWhite, lean);
  pillow(cx + w / 4 - 0.02, py, 0.75, 0.7, 0.18, 0.48, M.linenWhite, lean);
  const py2 = dir > 0 ? y1 + 0.34 : y2 - 0.34;
  pillow(cx - w / 4 + 0.04, py2, 0.72, 0.55, 0.15, 0.42, M.linenSand, lean * 0.9);
  pillow(cx + w / 4 - 0.04, py2, 0.72, 0.55, 0.15, 0.42, M.linenSand, lean * 0.9);
  pillow(cx, dir > 0 ? y1 + 0.5 : y2 - 0.5, 0.66, 0.5, 0.13, 0.28, accent, lean * 0.8);
  return { y1, y2 };
}
export function nightstand(x, y) {
  lathe(
    [
      [0, 0],
      [0.2, 0],
      [0.215, 0.01],
      [0.22, 0.46],
      [0.21, 0.48],
      [0, 0.48],
    ],
    x,
    y,
    0,
    M.walnut,
  );
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    C(x + Math.cos(a) * 0.218, y + Math.sin(a) * 0.218, 0.012, 0.02, 0.46, M.walnut, { seg: 10 });
  }
  C(x, y, 0.225, 0.48, 0.5, M.travSmall);
  mushroomLamp(x, y, 0.5);
}
