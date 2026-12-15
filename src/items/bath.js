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
const metalOf = it => (it.metal === 'black' ? M.blackMetal : M.brass);
const BASIN = [[0, 0], [.16, 0], [.19, .04], [.19, .13], [.18, .13], [.16, .05], [0, .03]], SMALL = [[0, 0], [.12, 0], [.14, .04], [.14, .11], [.13, .11], [.11, .04], [0, .03]];
// oval tub profiles (radius 1 = ellipse edge, height): outer shell bottom to rim, inner basin top to floor
const OVAL_OUT = [[0, 0], [.6, 0], [.7, .008], [.76, .035], [.86, .2], [.94, .38], [.985, .53], [1, .575], [.995, .583], [.98, .583]], OVAL_IN = [[1, .583], [.99, .57], [.93, .46], [.85, .3], [.76, .19], [.62, .13], [.36, .105], [0, .1]];
export const bath = {
  bathtub(it) { const { F, L, D, sp } = framed(it), brass = metalOf(it);
    if (it.shape === 'oval') { const a = (L - .04) / 2, b = (D - .03) / 2, t = .019, u = L / 2, d = .03 + b; // freestanding oval, 3 cm off the wall, even 19 mm rim
      glbSwap(it, group(it, () => { body(it, () => { F.lathe(OVAL_OUT, u, d, .008, M.solidWhite, { su: a, sd: b, seg: 72 }); F.lathe(OVAL_IN, u, d, .008, M.solidWhite, { su: a - t, sd: b - t, seg: 72 });
        const sh = new THREE.Shape(); sh.absellipse(0, 0, a, b, 0, Math.PI * 2); const hole = new THREE.Path(); hole.absellipse(0, 0, a - t, b - t, 0, Math.PI * 2, true); sh.holes.push(hole);
        F.mesh(new THREE.ShapeGeometry(sh, 72).rotateX(-Math.PI / 2).translate(u, .591, d), M.solidWhite); });
        F.C(.3, .03, .014, 0, .012, brass); F.C(.3, .03, .011, 0, .88, brass); F.tube([[.3, .88, .03], [.3, .93, .1], [.3, .85, .27], [.3, .72, .3]], .011, brass); }), sp);
      return; }
    glbSwap(it, group(it, () => { body(it, () => { F.RB(0, 0, L, D, 0, .58, .01, M.trav); F.RB(.08, .08, L - .08, D - .08, .3, .585, .2, M.resin, { seg: 5 });
      const g = sp.axis === 'y' ? new THREE.PlaneGeometry(D - .25, L - .25) : new THREE.PlaneGeometry(L - .25, D - .25); g.rotateX(-Math.PI / 2); F.add(g, M.water, L / 2, .5, D / 2, { uv: false, cast: false }); });
      F.C(.14, .09, .02, .58, .9, brass); F.tube([[.14, .9, .09], [.14, .95, .15], [.14, .9, .23]], .012, brass); }), sp); },
  nicheShelves(it) { const [x1, y1, x2, y2] = it.rect;
    group(it, () => { [.62, 1.02, 1.42].forEach(h => B(x1 + .01, y1 + .02, x2 - .01, y2 - .02, h, h + .025, M.oakFurn));
      [[.11, .15, .645], [.11, .32, .645], [.17, .23, 1.045]].forEach(([dx, dy, h]) => add(new THREE.CylinderGeometry(.06, .06, .22, 20).rotateZ(Math.PI / 2), M.towel, x1 + dx, h + .06, y1 + dy, { uv: false }));
      vase(x1 + .16, y1 + .24, 1.445, .3, M.stoneware); }); },
  // variant "niche": walk-in tray between walls with one fixed glass screen · variant "strip": full length of one room side behind a glass wall with a door at each end
  shower(it) { const brass = metalOf(it), glass = M.glassShower;
    if (it.variant === 'strip') { const sp = alongRoom(it.room, it.along), F = frame(sp), L = sp.len, D = it.width, c = L / 2;
      group(it, () => { F.B(0, 0, L, D, 0, .025, M.micro, { cast: false }); F.B(.07, .04, L - .06, .08, .025, .027, M.steelDark, { cast: false });
        F.B(0, D - .005, .54, D + .007, .025, 2.0, glass, { cast: false }); F.B(.56, D + .012, L - .56, D + .024, .025, 2.0, glass, { cast: false }); F.B(L - .54, D - .005, L, D + .007, .025, 2.0, glass, { cast: false });
        F.B(0, D - .02, L, D + .03, 1.98, 2.0, brass); [.55, L - .55].forEach(u => F.B(u - .01, D - .02, u + .01, D + .03, .025, 2.0, brass));
        F.B(.46, D + .007, .48, D + .027, .85, 1.35, brass); F.B(L - .48, D + .007, L - .46, D + .027, .85, 1.35, brass);
        F.C(c - .005, D / 2, .14, 2.15, 2.17, brass); F.B(c - .025, 0, c + .015, D / 2, 2.15, 2.17, brass); F.B(c - .105, 0, c + .095, .02, 1.0, 1.2, brass); F.B(L - .44, 0, L - .10, .03, 1.1, 1.12, M.trav); });
      return; }
    const { F, L, D } = framed(it), [s0, s1] = [it.screen.from, it.screen.to];
    group(it, () => { F.B(0, 0, L, D, 0, .012, M.micro, { cast: false }); F.B(.03, D - .13, L - .03, D - .09, .012, .014, M.steelDark, { cast: false });
      F.B(0, s0, .012, s1, .012, 2.05, glass, { cast: false }); F.B(-.005, s0, .017, s1, 2.03, 2.05, brass); F.B(-.005, s1 - .02, .017, s1, .012, 2.05, brass);
      F.C(L / 2, .55, .14, 2.2, 2.22, brass); F.B(L / 2 - .02, 0, L / 2 + .02, .55, 2.2, 2.22, brass); F.B(L - .02, .65, L - .002, .85, 1.0, 1.2, brass); F.B(L - .07, .9, L - .002, 1.25, 1.1, 1.12, M.trav); }); },
  wc(it) { const { F, L, D, sp } = framed(it);
    glbSwap(it, group(it, () => { body(it, () => { F.RB(0, 0, L, D, .30, .44, .16, M.ceramic, { seg: 6 }); F.RB(.005, .03, L - .005, D - .01, .44, .455, .15, M.ceramic, { seg: 6 }); }); F.B(.10, 0, L - .10, .01, .9, 1.06, metalOf(it)); }), sp); },
  // floating vanity with stone top; one mirror, basin and tap per basin
  // keys: topT stone thickness (default .02), drawers:"grid" = 2 x 2 handle-less fronts, tap:"wall", mirrorLights "sides" | "backlit"
  vanity(it) { const { F, L, D, sp } = framed(it), n = it.basins, sunk = it.basin === 'inset' && n === 1, at = i => n === 1 ? L / 2 : .32 + i * (L - .64) / (n - 1);
    const brass = metalOf(it), topT = it.topT ?? .02, ch = .85 - topT - .01, grid = it.drawers === 'grid', wallTap = it.tap === 'wall', d1 = D - .04; // ch: cabinet top, d1: front edge of the basin opening
    glbSwap(it, group(it, () => { body(it, () => { (sunk ? [[0, L / 2 - .275, ch], [L / 2 - .275, L / 2 + .275, Math.min(.70, ch)], [L / 2 + .275, L, ch]] : [[0, L, ch]]).forEach(([a, b, h]) => F.RB(a, .005, b, D - .04, .45, h, .015, M.walnut));
        const front = (a, b) => { const z0 = .453, z1 = ch - .003, zm = (z0 + z1) / 2; // fronts with 3 mm gaps; the grid splits each into 2 x 2
          if (!grid) return F.RB(a, D - .04, b, D - .02, z0, z1, .004, M.walnut);
          const um = (a + b) / 2; [[a, um - .0015], [um + .0015, b]].forEach(([u0, u1]) => [[z0, zm - .0015], [zm + .0015, z1]].forEach(([w0, w1]) => F.RB(u0, D - .04, u1, D - .02, w0, w1, .004, M.walnut))); };
        for (let i = 0; i < n; i++) front(i * L / n + (i ? .0015 : .003), (i + 1) * L / n - (i < n - 1 ? .0015 : .003));
        if (sunk) { const u0 = L / 2 - .275, u1 = L / 2 + .275, d0 = .12; // stone top in strips around the 0.55 x 0.32 opening
          [[0, 0, L, d0], [0, d1, L, D], [0, d0, u0, d1], [u1, d0, L, d1]].forEach(q => F.B(...q, .85 - topT, .85, M.quartz)); } else F.B(0, 0, L, D, .85 - topT, .85, M.quartz); // one front per basin, 3 mm gaps
      for (let i = 0; i < n; i++) { const u = at(i);
        if (sunk) { const u0 = u - .275, u1 = u + .275, d0 = .12, t = .012; // white bowl 0.12 deep lining the opening, rim just under the top, drain, deck tap
          F.RB(u0, d0, u1, d1, .73, .745, .01, M.ceramic); [[u0, d0, u1, d0 + t], [u0, d1 - t, u1, d1], [u0, d0, u0 + t, d1], [u1 - t, d0, u1, d1]].forEach(q => F.B(...q, .73, .848, M.ceramic));
          F.C(u, (d0 + d1) / 2, .022, .745, .748, brass); if (!wallTap) F.tube([[u, .85, .06], [u, 1.0, .06], [u, 1.08, .09], [u, 1.07, .18]], .01, brass); }
        else { F.lathe(BASIN, u, .23, .85, M.ceramic, { sd: .85, su: 1 }); if (!wallTap) F.tube([[u, 1.1, .005], [u, 1.1, .09], [u, 1.08, .12]], .01, brass); }
        if (wallTap) { [-.11, .11].forEach(o => F.mesh(new THREE.CylinderGeometry(.022, .022, .035, 24).rotateX(Math.PI / 2).translate(u + o, 1.0, .0175), brass, { uv: false })); F.tube([[u, .99, 0], [u, .99, .19], [u, .955, .2]], .009, brass); } // two round controls and a spout out of the wall
        if (!grid) F.pulls(D - .02, [{ kind: 'bar', u, h: .74, len: .256 }]); } });
      const sides = it.mirrorLights === 'sides', back = it.mirrorLights === 'backlit', inset = sides ? .12 : .06; // sides: mirror shortened, a lit brass bar at each end
      // backlit: frameless mirror, LED line along its top and bottom edge
      for (let i = 0; i < (it.mirror === 'single' ? 1 : n); i++) { const [a, b] = it.mirror === 'single' ? [inset, L - inset] : [at(i) - .27, at(i) + .27]; // mirror: 'single' = one over all basins
        if (back) { F.B(a, .005, b, .04, 1.22, 1.92, M.mirror); [[1.208, 1.22], [1.92, 1.932]].forEach(([z0, z1]) => F.B(a, .005, b, .03, z0, z1, M.led, { cast: false })); continue; }
        F.B(a, .005, b, .04, 1.15, 1.95, M.mirror); if (!sides) F.B(a - .02, .035, b + .02, .045, 1.13, 1.97, M.led, { cast: false }); }
      F.B(.02, .01, .04, D - .04, .42, .44, M.led, { cast: false });
      if (it.underLight) F.B(.08, D - .2, L - .08, D - .17, .447, .45, M.led, { cast: false }); // night glow under the cabinet, set back from the front edge
      if (sides) [.07, L - .07].forEach((u, i) => { F.B(u - .02, .005, u + .02, .04, 1.3, 1.8, brass); F.B(u - .012, .04, u + .012, .046, 1.31, 1.79, M.led, { cast: false }); lamp(...F.P(u + (i ? -.25 : .25), .5), 1.55, 'mirrorBar'); });
      else if (back) [1.17, 1.97].forEach(h => lamp(...F.P(L / 2, .12), h, 'mirrorGlow'));
      else lamp(...F.P(L / 2 - .005, .27), 1.6, 'mirrorLight'); }), sp); },
  basinUnit(it) { const { F, L, D, sp } = framed(it), u = L / 2 + .005, brass = metalOf(it);
    group(it, () => { F.RB(0, 0, L, D, .62, .85, .015, M.walnut); F.lathe(SMALL, u, D / 2, .85, M.ceramic); F.tube([[u, 1.06, 0], [u, 1.06, .07], [u, 1.04, .09]], .009, brass);
      F.add(new THREE.CircleGeometry(.22, 64), M.mirror, u, 1.55, .005, { uv: false, rotY: F.face }); F.add(new THREE.TorusGeometry(.225, .012, 12, 64), M.led, u, 1.55, .006, { uv: false, rotY: F.face });
      if (it.towel) { const [t0, t1] = it.towel.map(v => v - sp.a0); [t0 + .05, t1 - .05].forEach(v => F.C(v, .015, .015, 1.6, 1.62, brass, { seg: 10 })); F.RB(t0, 0, t1, .04, 1.0, 1.58, .02, M.towel); } }); },
  towelRadiator(it) { const { F, L } = framed(it), brass = metalOf(it);
    group(it, () => { [0, L].forEach(u => F.C(u, .03, .012, .3, 1.5, brass, { seg: 10 }));
      for (let i = 0; i < 7; i++) F.mesh(new THREE.CylinderGeometry(.01, .01, L, 8).rotateZ(Math.PI / 2).translate(L / 2, .38 + i * .18, .03), brass, { uv: false });
      F.RB(.05, .01, L - .05, .07, .95, 1.45, .02, M.towel); }); }
};
