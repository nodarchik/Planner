// Draws one run of wardrobe sections (data: src/plan/wardrobe.js) in a wall frame (src/plan/frame.js): u along the run from its start, d out from the wall.
import * as THREE from 'three';
import { M } from '../materials.js';
import { rand, reseed } from '../textures.js';
import { garmentRail } from '../furniture/garments.js';
import { tinted } from '../tint.js';
import { BOARD, SHOE_PITCH, inner, partH } from '../plan/wardrobe.js';

// brass rod + garments on hangers (src/furniture/garments.js); deep runs: one rod along the wall, garments side-on; shallow runs: a rod per 0.48 m out from the wall, garments face-out
// fromFront: face-out garments sit 0.10 behind the unit front, otherwise 0.06 off the back
export function hang(F, D, ua, ub, h, len, cloth, fromFront) {
  const side = D >= 0.44,
    rod = (g) => F.mesh(g, M.brass, { uv: false });
  if (side)
    rod(
      new THREE.CylinderGeometry(0.0115, 0.0115, ub - ua, 12)
        .rotateZ(Math.PI / 2)
        .translate((ua + ub) / 2, h, D / 2),
    );
  else {
    const n = Math.max(1, Math.floor((ub - ua) / 0.48)),
      step = (ub - ua) / n;
    for (let i = 0; i < n; i++)
      rod(
        new THREE.CylinderGeometry(0.007, 0.007, D - 0.08, 8)
          .rotateX(Math.PI / 2)
          .translate(ua + step * (i + 0.5), h, (D - 0.08) / 2 + 0.02),
      );
  }
  const { garments, hangers } = garmentRail({ D, ua, ub, h, len, side, fromFront, rand });
  if (garments) F.mesh(garments, M.garment);
  if (hangers) F.mesh(hangers, M.hanger, { cast: false });
}

const TILT = 0.14,
  LIP = 0.015; // shoe shelf slope (rad, front lower) and front lip thickness
const cloths = () => [
  M.linenWhite,
  M.linenSand,
  M.velvetChoco,
  M.boucleOat,
  M.linenSage,
  M.velvetTerra,
  M.book2,
  M.paper,
  M.velvetSage,
  M.rugDark,
];
const folds = () => [M.linenWhite, M.linenSand, M.boucleOat, M.linenSage, M.paper]; // muted stacks
const boxes = () => [M.carcass, M.paper, M.rattanDark, M.velvetChoco];

export function buildRun(F, run, { id = '', key = run.key || 'main' } = {}) {
  const { depth: D, height: Ht, sections } = run,
    oak = M.oakFurn,
    cloth = cloths(),
    fold = folds(),
    n = sections.length;
  // panels: end panels inside the run, dividers centred on the borders
  const end = (u1, u2, s) => {
    const lo = s?.sideOpen ? (run.split ?? Ht) : 0;
    if (lo < Ht) F.B(u1, 0, u2, D, lo, Ht, oak);
  }; // sideOpen: end panel only above the door split
  let x = 0;
  end(0, BOARD, sections[0]);
  sections.forEach((s, i) => {
    x += s.w;
    i < n - 1 ? F.B(x - BOARD / 2, 0, x + BOARD / 2, D, 0, Ht, oak) : end(x - BOARD, x, s);
  });
  sections.forEach((s, i) => {
    reseed(`${id}:${key}:${s.id ?? i}`);
    const [lo, hi] = inner(run, i),
      w = hi - lo;
    if (w <= 0) return;
    const parts = [...(s.parts || [])].sort((a, b) => a.z - b.z),
      flat = parts.filter((p) => p.type !== 'rail');
    F.B(lo, 0, hi, D, Ht - BOARD, Ht, oak); // top board
    if (s.open && run.split != null)
      F.B(
        lo + 0.02,
        D - 0.06,
        hi - 0.02,
        D - 0.04,
        run.split - 0.012,
        run.split,
        tinted('led', '#ffb860'),
        { cast: false },
      ); // LED line under the cupboard above an open bay
    for (const p of parts) {
      const h = partH(p),
        z = p.z;
      if (p.type === 'shelf') {
        F.B(lo, 0, hi, D, z, z + BOARD, oak);
        const above = Math.min(Ht - BOARD, ...flat.filter((q) => q.z > z + 1e-6).map((q) => q.z)),
          hung = parts.some((r) => r.type === 'rail' && r.z > z && r.z - z < 1.5),
          free = above - z - BOARD - 0.03;
        if (rand() < 0.5 && free >= 0.25 && !hung && w > 0.35) {
          const sw = Math.min(0.4, w - 0.1),
            u0 = lo + 0.05 + rand() * (w - 0.1 - sw),
            c = Math.min(4, Math.floor((free - 0.02) / 0.045));
          for (let k = 0; k < c; k++)
            F.RB(
              u0 + (k % 2) * 0.01,
              0.04,
              u0 + sw - (k % 2) * 0.01,
              D - 0.06,
              z + BOARD + k * 0.045,
              z + BOARD + (k + 1) * 0.045 - 0.002,
              0.008,
              fold[Math.floor(rand() * fold.length)],
            );
        }
      } else if (p.type === 'rail') {
        const below = Math.max(0, ...flat.filter((q) => q.z < z).map((q) => q.z + partH(q)));
        hang(F, D, lo, hi, z, Math.min(1.45, z - below - 0.1), cloth, true);
      } else if (p.type === 'drawer')
        F.cab({
          u1: lo,
          u2: hi,
          d1: D,
          h1: z,
          h2: z + h,
          cols: [[1, 1]],
          fm: M.lacquerCream,
          cm: oak,
          pull: run.pull,
          pullMat: M.blackMetal,
        });
      else if (p.type === 'tray') {
        const t = 0.012;
        F.B(lo + 0.01, 0.03, hi - 0.01, D - 0.02, z, z + t, oak);
        F.B(lo + 0.01, 0.03, lo + 0.01 + t, D - 0.02, z, z + h, oak);
        F.B(hi - 0.01 - t, 0.03, hi - 0.01, D - 0.02, z, z + h, oak);
        F.B(lo + 0.01, 0.03, hi - 0.01, 0.03 + t, z, z + h, oak);
        F.B(lo + 0.01, D - 0.02 - t, hi - 0.01, D - 0.02, z, z + h * 0.75, oak);
      } else if (p.type === 'basket') {
        const a = lo + 0.02,
          b = hi - 0.02,
          d1 = 0.03,
          d2 = D - 0.03,
          r = 0.006,
          bar = (u1, e1, u2, e2, h1, h2) => F.B(u1, e1, u2, e2, h1, h2, M.steel);
        for (const hh of [z, z + h - r * 2]) {
          bar(a, d1, b, d1 + r, hh, hh + r * 2);
          bar(a, d2 - r, b, d2, hh, hh + r * 2);
          bar(a, d1, a + r, d2, hh, hh + r * 2);
          bar(b - r, d1, b, d2, hh, hh + r * 2);
        }
        for (const u of [lo, hi - 0.012])
          F.B(u, 0.02, u + 0.012, D - 0.02, z - 0.012, z + 0.01, oak); // runners
        for (const [u, d] of [
          [a, d1],
          [b - r, d1],
          [a, d2 - r],
          [b - r, d2 - r],
        ])
          bar(u, d, u + r, d + r, z, z + h);
        for (let u = a + 0.06; u < b - 0.03; u += 0.06) bar(u, d1, u + r, d2, z, z + r);
        for (let d = d1 + 0.06; d < d2 - 0.03; d += 0.06) bar(a, d, b, d + r, z, z + r);
      } else if (p.type === 'bench') {
        const t = 0.04,
          c = Math.max(0.02, h - t);
        F.RB(lo, 0, hi, D, z, z + t, 0.008, oak);
        F.RB(lo + 0.01, 0.01, hi - 0.01, D - 0.03, z + t, z + t + c, 0.025, M.boucleOat);
        F.RB(lo + 0.01, 0, hi - 0.01, 0.04, z + h + 0.06, z + h + 0.46, 0.02, M.boucleOat);
      } // seat board + cushion + back cushion
      else if (p.type === 'hooks') {
        const c = Math.max(1, Math.round((w - 0.1) / 0.15));
        for (let k = 0; k < c; k++) {
          const u = (lo + hi) / 2 + (k - (c - 1) / 2) * 0.145;
          F.RB(u - 0.01, 0.01, u + 0.01, 0.09, z, z + 0.02, 0.005, M.brass);
          F.S(u, 0.09, z + 0.024, 0.014, M.brass);
        }
      } else if (p.type === 'shoe') {
        const L = D - 0.03,
          yc = z + 0.01 + (L / 2) * Math.sin(TILT),
          put = (g, m) => F.mesh(g.rotateX(TILT).translate(0, yc, D / 2), m),
          m = Math.floor(w / SHOE_PITCH + 1e-9),
          st = w / m,
          bx = boxes();
        put(new THREE.BoxGeometry(w, 0.02, L).translate(lo + w / 2, 0, 0), oak);
        put(new THREE.BoxGeometry(w, 0.05, LIP).translate(lo + w / 2, 0.035, L / 2 - LIP / 2), oak);
        for (let k = 0; k < m; k++)
          if (rand() < 0.6)
            put(
              new THREE.BoxGeometry(Math.min(0.17, st - 0.04), 0.08, L - 0.06 - LIP).translate(
                lo + st * (k + 0.5),
                0.05,
                -0.01,
              ),
              bx[Math.floor(rand() * bx.length)],
            );
      }
    }
  });
}
