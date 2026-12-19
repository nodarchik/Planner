// Built-in storage: wardrobes, laundry tower, walk-in closet, sliding door, bookshelf, built-in desk.
import * as THREE from 'three';
import { M } from '../materials.js';
import { C, RB, S } from '../primitives.js';
import { lamp } from '../lighting.js';
import { rand } from '../textures.js';
import { vase } from '../furniture/decor.js';
import { H, bbox, roomById } from '../plan/plan.js';
import { frame } from '../plan/frame.js';
import { framed, group, mat } from './util.js';
import { hang, buildRun } from './wardrobe.js';
import { runsOf } from '../plan/wardrobe.js';
import { state } from '../scene.js';

// door fronts follow the sections: lower zone skips open bays, the zone above doorSplit covers every section; neighbouring closed sections share one cab() run
function sectionDoors(F, it, run, D, pl, Ht, fm) {
  const secs = run.sections,
    edge = secs.reduce((a, s) => [...a, a[a.length - 1] + s.w], [0]),
    sp = it.doorSplit > pl && it.doorSplit < Ht ? it.doorSplit : null,
    zones =
      sp != null
        ? [
            [pl, sp, (s) => !s.open],
            [sp, Ht, () => true],
          ]
        : [[pl, Ht, (s) => !s.open]];
  for (const [h1, h2, ok] of zones)
    for (let i = 0, j; i < secs.length; i = j) {
      j = i;
      if (!ok(secs[i])) {
        j++;
        continue;
      }
      const cols = [];
      for (; j < secs.length && ok(secs[j]); j++) {
        const k = Math.max(1, Math.ceil(secs[j].w / 0.62 - 1e-6));
        for (let c = 0; c < k; c++) cols.push([secs[j].w / k, 1]);
      }
      F.cab({ u1: edge[i], u2: edge[j], d0: run.depth, d1: D, h1, h2, cols, fm, pull: it.pull });
    }
}

export const storage = {
  wardrobe(it) {
    const { F, L, D } = framed(it),
      Ht = it.height,
      n = it.doors,
      pl = it.plinth || 0,
      ins = it.inlay,
      k = L / n,
      run = runsOf(it)[0];
    group(it, () => {
      if (run) buildRun(F, run, { id: it.id }); // interior behind the doors; wardrobeOpen = this id leaves the doors out
      const bySec =
          run && ((it.doorSplit > pl && it.doorSplit < Ht) || run.sections.some((s) => s.open)),
        fm = mat(it.front, 'lacquerCream');
      if (bySec && state.wardrobeOpen !== it.id)
        sectionDoors(F, it, run, D, pl, Ht, fm); // one door per section (a pair when wider than 0.62), open bays left out, split into lower and upper doors at doorSplit
      else if (!(run && state.wardrobeOpen === it.id))
        F.cab({
          u1: 0,
          u2: L,
          d0: run ? run.depth : 0,
          d1: D,
          h1: pl,
          h2: Ht,
          cols: Array.from({ length: n }, () => [1, 1]),
          fm,
          pull: it.pull,
        });
      if (it.top !== false) F.B(0, 0, L, D, Ht, Ht + 0.03, M.oakFurn);
      if (pl) {
        F.B(0, 0, L, D - 0.05, 0, pl, M.carcass);
        F.B(0.04, D - 0.052, L - 0.04, D - 0.048, pl - 0.025, pl - 0.015, M.led, { cast: false });
      } // recessed lit plinth
      if (ins)
        for (let i = 0; i < n; i++) {
          const a = i * k + ins,
            b = (i + 1) * k - ins,
            z1 = pl + ins,
            z2 = Ht - ins,
            w = 0.012; // brass inlay frame on each door
          [
            [a, z1, b, z1 + w],
            [a, z2 - w, b, z2],
            [a, z1, a + w, z2],
            [b - w, z1, b, z2],
          ].forEach(([u1, h1, u2, h2]) => F.B(u1, D, u2, D + 0.003, h1, h2, M.brass));
        }
    });
  },
  // washer below, dryer above, storage cabinet on top
  laundryTower(it) {
    const { F, L, D } = framed(it),
      Ht = it.height ?? 2.6;
    group(it, () => {
      F.B(0, 0, 0.02, D, 0, Ht, M.oakFurn);
      F.B(L - 0.02, 0, L, D, 0, Ht, M.oakFurn);
      F.B(0.02, 0, L - 0.02, D, 0, 0.04, M.oakFurn);
      [
        [0.05, 0.9],
        [0.93, 1.78],
      ].forEach(([h1, h2], i) => {
        const hc = (h1 + h2) / 2 - 0.04;
        F.RB(0.04, 0.02, L - 0.04, D - 0.03, h1, h2, 0.02, M.ceramic);
        F.B(0.08, D - 0.03, L - 0.08, D - 0.022, h2 - 0.11, h2 - 0.03, M.blackGlass, {
          cast: false,
        });
        F.B(L - 0.24, D - 0.023, L - 0.12, D - 0.021, h2 - 0.09, h2 - 0.05, M.display, {
          cast: false,
        });
        F.add(new THREE.TorusGeometry(0.17, 0.028, 14, 48), M.steel, L / 2, hc, D - 0.022, {
          uv: false,
          rotY: F.face,
        });
        F.add(
          new THREE.CircleGeometry(0.16, 48),
          i ? M.glassTint : M.blackGlass,
          L / 2,
          hc,
          D - 0.021,
          { uv: false, rotY: F.face, cast: false },
        );
      });
      F.B(0.02, 0, L - 0.02, D, 1.8, 1.83, M.oakFurn);
      F.cab({
        u1: 0.03,
        u2: L - 0.03,
        d1: D - 0.02,
        h1: 1.84,
        h2: Ht,
        cols: [
          [1, 1],
          [1, 1],
        ],
        fm: M.lacquerCream,
      });
      F.B(0.02, 0, L - 0.02, D, Ht, Ht + 0.02, M.oakFurn);
    });
  },
  // open hanging and shelving along three sides of a room: north = end unit, east = hanging bays, west = shallow shelves
  walkInCloset(it) {
    const bb = bbox(roomById(it.room).poly),
      [x1, y1, x2, y2] = bb,
      D = it.unitDepth ?? 0,
      W = x2 - x1,
      len = y2 - y1,
      sd = it.sides || {},
      oak = M.oakFurn,
      runs = Object.fromEntries(runsOf(it, bb).map((r) => [r.key, r]));
    for (const k of Object.keys(sd))
      if (!['east', 'north', 'west'].includes(k))
        throw new Error(`walkInCloset: side "${k}" is not supported (use east, north, west)`);
    const Fe = frame({ axis: 'y', a0: y1, back: x2, dir: -1 }),
      Fn = frame({ axis: 'x', a0: x1, back: y1 + 0.02, dir: 1 }),
      Fw = frame({ axis: 'y', a0: y1, back: x1, dir: 1 });
    const ws = Array.isArray(sd.west) ? sd.west[0] : null,
      Dw = ws ? ws.depth : runs.west ? runs.west.depth : 0,
      wf = ws ? ws.from : 0,
      De = runs.east ? runs.east.depth : sd.east ? D : 0,
      Dn = runs.north ? runs.north.depth : 0;
    const cloth = [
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
    group(it, () => {
      Object.values(runs).forEach((r) => buildRun(frame(r.frame), r, { id: it.id, key: r.key }));
      if (sd.east && !runs.east) {
        const divs = [0.02 + D, ...sd.east.slice(0, -1).map((b) => b.to - y1), len - 0.04];
        divs.forEach((v) => Fe.B(v, 0, v + 0.025, D, 0, 2.6, oak));
        Fe.B(0.02, 0, len - 0.015, D, 2.25, 2.28, oak);
        Fe.B(0.02, 0, len - 0.015, D, 2.57, 2.6, oak);
        sd.east.forEach((bay, i) => {
          const a = divs[i] + 0.025,
            b = divs[i + 1];
          if (bay.type === 'double') {
            hang(Fe, D, a, b, 2.15, 0.85, cloth, true);
            hang(Fe, D, a, b, 1.12, 0.8, cloth, true);
          } else hang(Fe, D, a, b, 2.15, 1.45, cloth, true);
        });
      }
      if (ws) {
        const mid = (wf + len - 0.05) / 2;
        [wf, mid, len - 0.05].forEach((v) => Fw.B(v, 0, v + 0.025, Dw, 0, 2.6, oak));
        for (let i = 0; i < 7; i++) {
          const h = 0.08 + i * 0.36;
          Fw.B(wf, 0, len - 0.025, Dw, h, h + 0.025, oak);
          let u = wf + 0.06;
          while (u < len - 0.1) {
            const w = 0.18 + rand() * 0.14;
            if (u + w > mid - 0.03 && u < mid + 0.05) {
              u = mid + 0.05;
              continue;
            }
            if (u + w > len - 0.07) break;
            Fw.RB(
              u,
              0.02,
              u + w,
              Dw - 0.02,
              h + 0.025,
              h + 0.025 + (i < 2 ? 0.12 : 0.1 + rand() * 0.1),
              0.015,
              cloth[(i * 5 + Math.floor((y1 + u) * 11)) % cloth.length],
            );
            u += w + 0.03;
          }
        }
        Fw.B(wf + 0.02, Dw - 0.01, len - 0.05, Dw, 2.5, 2.52, M.led, { cast: false });
      }
      if (sd.north && !runs.north) {
        Fn.B(0, 0, W, D, 2.25, 2.28, oak);
        Fn.B(0, 0, W, D, 2.57, 2.6, oak);
        hang(Fn, D, Dw, W, 2.15, 0.95, cloth, false);
        [0.08, 0.32].forEach((h) => {
          Fn.B(Dw, 0, W, D - 0.02, h, h + 0.025, oak);
          for (let k = 0; k < 4; k++)
            Fn.RB(
              Dw + 0.08 + k * 0.24,
              0.03,
              Dw + 0.26 + k * 0.24,
              D - 0.05,
              h + 0.025,
              h + 0.12,
              0.02,
              [M.carcass, M.paper, M.rattanDark, M.velvetChoco][k],
            );
        });
        Fn.RB(0.31, 0.02, 0.71, D - 0.03, 2.28, 2.5, 0.02, M.linenSand);
      }
      if (sd.east && !runs.east) {
        [0.5, 1.6, 2.4].forEach((u) =>
          Fe.RB(u, 0.02, u + 0.4, D - 0.03, 2.28, 2.5, 0.02, M.linenSand),
        );
        Fe.B(0.05 + D, D - 0.01, len - 0.05, D, 2.2, 2.24, M.led, { cast: false });
      }
      if (it.pendant) {
        const [px, py] = it.pendant;
        S(px, py, 2.5, 0.14, M.opal, { cast: false });
        C(px, py, 0.003, 2.62, H, M.blackMetal, { seg: 6 });
        lamp(px, py, 2.3, 'closetPendant');
      }
      RB(
        x1 + Dw + 0.08,
        y1 + (runs.north ? Dn + 0.02 : sd.north ? D : 0) + 0.15,
        x2 - De - 0.05,
        y2 - 0.07,
        0,
        0.012,
        0.15,
        M.rug,
        { cast: false },
      );
    });
  },
  // arched leaf sliding on a brass rail in front of an arched opening
  slidingDoor(it) {
    const { F } = framed({ ...it, from: it.at, to: it.at + it.w }),
      w = it.w,
      hs = 2.05,
      r = 0.3;
    group(it, () => {
      const sh = new THREE.Shape();
      sh.moveTo(0, 0);
      sh.lineTo(w, 0);
      sh.lineTo(w, hs);
      sh.absarc(w - r, hs, r, 0, Math.PI / 2, false);
      sh.lineTo(r, hs + r);
      sh.absarc(r, hs, r, Math.PI / 2, Math.PI, false);
      sh.lineTo(0, 0);
      F.mesh(
        new THREE.ExtrudeGeometry(sh, {
          depth: 0.035,
          bevelEnabled: false,
          curveSegments: 24,
        }).translate(0, 0.01, 0.012),
        M.lacquerCream,
      );
      F.B(0.1, 0.05, w - 0.1, 0.054, 0.2, 0.23, M.skirting);
      F.B(0.1, 0.05, w - 0.1, 0.054, 1.9, 1.93, M.skirting);
      F.B(0.1, 0.05, 0.13, 0.054, 0.23, 1.9, M.skirting);
      F.B(w - 0.13, 0.05, w - 0.1, 0.054, 0.23, 1.9, M.skirting);
      F.B(0.05, 0.05, 0.07, 0.08, 0.85, 1.35, M.brass);
      F.B(it.rail[0] - it.at, 0.01, it.rail[1] - it.at, 0.05, 2.4, 2.43, M.brass);
    });
  },
  bookshelf(it) {
    const { F, L, D } = framed(it),
      Ht = it.height,
      oak = M.oakFurn,
      c = L / 2;
    group(it, () => {
      F.B(0, 0, L, D, 0, 0.04, oak);
      F.B(0, 0, 0.03, D, 0, Ht, oak);
      F.B(L - 0.03, 0, L, D, 0, Ht, oak);
      F.B(c - 0.025, 0, c + 0.005, D, 0, Ht, oak);
      const hs = [];
      for (let h = 0.45; h < Ht - 0.3; h += 0.4) hs.push(+h.toFixed(2));
      [...hs, Ht - 0.03].forEach((h) => F.B(0, 0, L, D, h, h + 0.03, oak));
      const bm = [M.book1, M.book2, M.book3, M.paper];
      hs.slice(0, 4).forEach((hh0, r) => {
        const h = hh0 + 0.03;
        let u = 0.06;
        while (u < L - 0.11) {
          const w = 0.025 + rand() * 0.03,
            hh = 0.22 + rand() * 0.1;
          if (u + w > c - 0.065 && u < c + 0.035) {
            u = c + 0.035;
            continue;
          }
          F.B(u, 0.04, u + w, D - 0.06, h, h + hh, bm[(r + Math.floor(F.abs(u) * 37)) % 4]);
          u += w + 0.004;
        }
      });
      vase(...F.P(1.18, 0.17), hs[hs.length - 1] + 0.03, 0.6, M.stonewareDark);
    });
  },
  // wall-to-wall desk: drawer units at both ends, open shelves and cabinets above, a monitor per seat
  builtInDesk(it) {
    const { F, L, D, sp } = framed(it),
      oak = M.oakFurn,
      cream = M.lacquerCream;
    group(it, () => {
      F.B(0, 0, 0.04, D, 0, 2.6, oak);
      F.B(L - 0.04, 0, L, D, 0, 2.6, oak);
      F.B(0.04, 0, L - 0.04, D, 0.72, 0.76, oak);
      F.B(0.04, 0, L - 0.04, 0.03, 0.76, 1.55, oak);
      F.cab({
        u1: 0.06,
        u2: 0.56,
        d0: 0.03,
        d1: D - 0.05,
        h1: 0.06,
        h2: 0.72,
        cols: [[1, 3]],
        fm: cream,
      });
      F.cab({
        u1: L - 0.56,
        u2: L - 0.06,
        d0: 0.03,
        d1: D - 0.05,
        h1: 0.06,
        h2: 0.72,
        cols: [[1, 3]],
        fm: cream,
      });
      F.B(0.04, 0, L - 0.04, 0.33, 1.55, 1.58, oak);
      F.B(0.04, 0, L - 0.04, 0.33, 1.95, 1.98, oak);
      F.cab({
        u1: 0.04,
        u2: L - 0.04,
        d1: 0.35,
        h1: 2.0,
        h2: 2.6,
        cols: [
          [1, 1],
          [1, 1],
          [1, 1],
          [1, 1],
        ],
        fm: cream,
        pull: 'edge-bottom',
      });
      F.B(0.06, 0.3, L - 0.06, 0.33, 1.535, 1.55, M.led, { cast: false });
      [
        [1.07, M.book1],
        [1.27, M.book3],
        [2.32, M.book2],
      ].forEach(([u, m]) => {
        for (let k = 0; k < 6; k++)
          F.B(
            u + k * 0.035,
            0.05,
            u + k * 0.035 + 0.03,
            0.28,
            1.58,
            1.8 + (k % 3) * 0.03,
            [m, M.paper, M.book3][k % 3],
          );
      });
      vase(...F.P(0.42, 0.18), 1.58, 0.5, M.stoneware);
      vase(...F.P(1.92, 0.18), 1.98, 0.6, M.stonewareDark);
      const us = it.seats.map((x) => x - sp.a0);
      us.forEach((u) => {
        F.B(u - 0.3, 0.18, u + 0.3, 0.21, 1.0, 1.36, M.blackMetal);
        F.B(u - 0.28, 0.21, u + 0.28, 0.211, 1.02, 1.34, M.laptop, { cast: false });
        F.B(u - 0.03, 0.13, u + 0.03, 0.2, 0.76, 1.0, M.blackMetal);
        F.B(u - 0.12, 0.08, u + 0.12, 0.25, 0.76, 0.77, M.blackMetal);
        F.B(u - 0.22, 0.37, u + 0.22, 0.51, 0.76, 0.775, M.carcass);
      });
      [L / 4, (3 * L) / 4].forEach((u) => lamp(...F.P(u, 0.33), 1.45, 'deskStrip', L / 2));
    });
  },
};
