// Free-standing and simple items: beds, nightstands, rugs, plants, curtains, art, lights.
import * as THREE from 'three';
import { state } from '../scene.js';
import { MODELS, swapIn } from '../assets.js';
import { M } from '../materials.js';
import { RB, beginG, endG, lathe } from '../primitives.js';
import { lamp } from '../lighting.js';
import { itemLight } from '../lights.js';
import { art1Tex, art2Tex } from '../textures.js';
import { bed, nightstand } from '../furniture/bed.js';
import { fig, olive, pot, snake } from '../furniture/plants.js';
import { artAt, curtain, diningDecor, livingRug } from '../furniture/decor.js';
import { faceCoord, frameSpec } from '../plan/plan.js';
import { framed, group, mat } from './util.js';

const PLANTS = { fig, olive, snake },
  artTex = (k) => (k === 'art2' ? art2Tex : art1Tex);

export const loose = {
  curtain(it) {
    const sp = frameSpec(it),
      [h1, h2] = it.h || [0.02, 2.74];
    curtain(sp.axis, sp.back, it.from, it.to, h1, h2, mat(it.material, 'sheer'));
  },
  // headboard against a wall (anchor) or free (pos = centre of the headboard, rot in degrees)
  bed(it) {
    const [w, l] = it.size,
      m = it.materials,
      args = [w, l, 1, M[m.accent], M[m.duvet], M[m.throw]],
      an = it.anchor;
    beginG(it.name || 'Bed');
    if (an && (an.side === 'S' || an.side === 'N')) {
      const s = an.side === 'S' ? 1 : -1;
      args[2] = s;
      bed(an.offset, faceCoord(an.wall, an.side) + s * (an.gap || 0), ...args);
      endG();
      return;
    }
    bed(0, 0, ...args);
    const g = state.CUR;
    endG();
    if (an) {
      const east = an.side === 'E',
        face = faceCoord(an.wall, an.side) + (east ? 1 : -1) * (an.gap || 0);
      g.rotation.y = east ? Math.PI / 2 : -Math.PI / 2;
      g.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(g);
      g.position.x += east ? face - bb.min.x : face - bb.max.x;
      g.position.z += an.offset - (bb.min.z + bb.max.z) / 2;
    } else {
      const r = (-(it.rot || 0) * Math.PI) / 180,
        cx = g.position.x,
        cz = g.position.z; // rotate about the headboard centre (local origin)
      g.rotation.y = r;
      g.position.set(
        it.pos[0] + cx * Math.cos(r) + cz * Math.sin(r),
        0,
        it.pos[1] - cx * Math.sin(r) + cz * Math.cos(r),
      );
    }
    g.userData.home = { x: g.position.x, z: g.position.z, r: g.rotation.y };
  },
  nightstand(it) {
    group(it, () => nightstand(...it.pos), it.name || 'Nightstand');
  },
  wallArt(it) {
    const { F, L } = framed(it),
      [h1, h2] = it.h,
      dp = it.depth || 0.035,
      flipU = it.side === 'N' || it.side === 'E';
    group(it, () => {
      F.B(0, 0, L, dp, h1, h2, M.oakFurn);
      F.B(0.03, dp, L - 0.03, dp + 0.002, h1 + 0.03, h2 - 0.03, M.paper);
      F.B(
        0.09,
        dp + 0.002,
        L - 0.09,
        dp + 0.003,
        h1 + 0.09,
        h2 - 0.09,
        artAt(artTex(it.image), it.from + 0.09, h1 + 0.09, L - 0.18, h2 - h1 - 0.18, flipU),
      );
    });
  },
  rug(it) {
    const [h1, h2] = it.h || [0, 0.012];
    group(it, () =>
      RB(...it.rect, h1, h2, it.radius ?? 0.05, mat(it.material, 'rug'), { cast: false }),
    );
  },
  organicRug(it) {
    livingRug(...it.center, it.rx, it.ry);
  },
  light(it) {
    lamp(it.pos[0], it.pos[1], it.h, itemLight(it));
  },
  wallPanel(it) {
    const { F, L } = framed(it);
    F.B(0, 0, L, it.depth, it.h[0], it.h[1], mat(it.material, 'lacquerCream'));
  },
  // wall fittings (positions come from site measurements, PLAN.md Phase 9): from = centre along the wall for socket / switch
  socket(it) {
    if (it.plate === false) return;
    const { F } = framed({ ...it, to: it.from }),
      h = it.h ?? 0.3;
    F.B(-0.04, 0, 0.04, 0.008, h - 0.04, h + 0.04, M.lacquerCream, { cast: false });
    F.C(0, 0.008, 0.018, h - 0.0005, h + 0.0005, M.ceramic, { cast: false });
  },
  switch(it) {
    if (it.plate === false) return;
    const { F } = framed({ ...it, to: it.from }),
      h = it.h ?? 1.05;
    F.B(-0.04, 0, 0.04, 0.008, h - 0.04, h + 0.04, M.lacquerCream, { cast: false });
    F.B(-0.02, 0.008, 0.02, 0.012, h - 0.02, h + 0.02, M.ceramic, { cast: false });
  },
  acUnit(it) {
    const { F, L } = framed(it),
      h = it.h ?? 2.3;
    group(
      it,
      () => {
        F.RB(0, 0, L, 0.21, h, h + 0.29, 0.04, M.ceramic);
        F.B(0.04, 0.19, L - 0.04, 0.215, h + 0.02, h + 0.06, M.plastic);
      },
      it.name || 'AC unit',
    );
  },
  radiator(it) {
    const { F, L } = framed(it),
      [h1, h2] = it.h || [0.15, 0.75];
    group(
      it,
      () => {
        F.RB(0, 0.03, L, 0.1, h1, h2, 0.01, M.ceramic);
        for (let u = 0.04; u < L - 0.02; u += 0.05)
          F.B(u, 0.1, u + 0.012, 0.104, h1 + 0.03, h2 - 0.03, M.ceramic, { cast: false });
      },
      it.name || 'Radiator',
    );
  },
  // procedural plant; with "model" the procedural one is the placeholder until the GLB arrives
  planter(it) {
    const [x, y] = it.pos;
    beginG(it.name || 'Planter');
    if (it.pot) pot(x, y, it.pot[0], it.pot[1], it.pot[2], M[it.pot[3]]);
    PLANTS[it.plant](x, y, it.scale ?? 1);
    const g = state.CUR;
    endG();
    if (it.model) swapIn(g, it.model, { width: it.width, pos: it.pos });
  },
  // any model from src/assets.js placed directly: pos, rot (degrees), h = height of its base (e.g. a table top), optional width to rescale
  model(it) {
    const m = MODELS[it.model];
    if (!m) throw new Error(`plan: item ${it.id} uses unknown model "${it.model}"`);
    const [x, y] = it.pos,
      h = it.h || 0,
      k = it.width ? it.width / m.size[0] : 1;
    beginG(it.name || m.name);
    RB(
      x - (m.size[0] * k) / 2,
      y - (m.size[1] * k) / 2,
      x + (m.size[0] * k) / 2,
      y + (m.size[1] * k) / 2,
      h,
      h + m.size[2] * k,
      0.01,
      M.carcass,
    );
    const g = state.CUR;
    endG();
    g.position.set(x, 0, y);
    g.children.forEach((c) => c.position.set(0, c.position.y, 0));
    g.rotation.y = (-(it.rot || 0) * Math.PI) / 180;
    swapIn(g, it.model, { width: it.width, h });
  },
  tableDecor(it) {
    diningDecor(...it.pos);
  },
  vanityStool(it) {
    const [x, y] = it.pos;
    group(it, () => {
      lathe(
        [
          [0, 0],
          [0.17, 0],
          [0.17, 0.01],
          [0.03, 0.03],
          [0.025, 0.36],
          [0, 0.36],
        ],
        x,
        y,
        0,
        M.brass,
      );
      lathe(
        [
          [0, 0.36],
          [0.17, 0.36],
          [0.18, 0.38],
          [0.18, 0.43],
          [0.16, 0.46],
          [0, 0.465],
        ],
        x,
        y,
        0,
        M.velvetTerra,
      );
    });
  },
  herbPlanter(it) {
    const [x1, y1, x2, y2] = it.rect,
      alongX = x2 - x1 >= y2 - y1,
      len = alongX ? x2 - x1 : y2 - y1,
      n = Math.floor((len - 0.24) / 0.27) + 1;
    const at = (t) => (alongX ? [x1 + t, y1 + 0.16] : [x1 + 0.16, y1 + t]);
    group(it, () => {
      RB(x1, y1, x2, y2, 0, 0.62, 0.02, M.concrete);
      for (let i = 0; i < n; i++) pot(...at(0.15 + i * 0.27), 0.09, 0.07, 0.2, M.stoneware);
      snake(...at(0.4), 0.5);
      snake(...at(1.2), 0.45);
    });
  },
};
