import { Box3 } from 'three';
import {
  CUT,
  H,
  MOBILE,
  V3,
  camera,
  controls,
  frame,
  loader,
  markShadows,
  renderer,
  scene,
  state,
  world,
} from './scene.js';
import { buildTextures } from './textures.js';
import { buildMaterials, textured } from './materials.js';
import { upgradeMaterials, upgradePhotos, whenIdle } from './assets.js';
import { PUBLISHED, bbox, plan, setPlan } from './plan/plan.js';
import { ensureProducts } from './plan/products.js';
import { buildAll, refreshOverlays } from './build.js';
import { hasTints } from './tint.js';
import { composer, lod, setMoving } from './post.js';
import { labels } from './ui/dims.js';
import { applySun, loadSky } from './ui/toolbar.js';
import { setView } from './ui/views.js';
import { step as walkStep } from './ui/walk.js';
import './ui/lazy.js';
import { nudge } from './ui/electrical3d.js';
import { orbitKeyStep } from './ui/bindings.js';
import { discardEdits, hasEdits, loadEdits, reselect } from './ui/editor.js';
import { discardBroken, pullServer, start as syncStart } from './plan/sync.js';
import { loadStyle } from './ui/style.js';
import { showToast } from './ui/toast.js';
import './products-hook.js';
import { initFast } from './fast.js';
import { focalFov, photoTick, rebuildPT } from './pathtracer.js';

// extent of the ceilings: the camera counts as inside (wide lens, ceiling shown) within it
const ROOF = bbox(
  plan.ceilings.flatMap((c) => [
    [c.rect[0], c.rect[1]],
    [c.rect[2], c.rect[3]],
  ]),
);

async function build() {
  const serverP = pullServer();
  await frame();
  await buildTextures();
  buildMaterials();
  loader.textContent = 'Building apartment…';
  await frame();
  const init = () => {
    loadStyle();
    buildAll();
    applySun(false);
    setView('overview', true);
    initFast();
    markShadows();
  };
  await serverP;
  const saved = hasEdits();
  try {
    loadEdits();
    if (plan.items.some((i) => i.type === 'product')) await ensureProducts();
    init();
  } catch (err) {
    // a saved edit that cannot be built or shown: drop it and start from the published plan
    if (!saved) throw err;
    console.error('stored edits could not be built; using the published plan', err);
    discardBroken();
    discardEdits();
    setPlan(PUBLISHED);
    init();
    showToast('Saved edits were discarded because they could not be built. Click to close.', {
      id: 'discardnote',
      cls: 'toast-error',
    });
  }
  loader.hidden = true;
  syncStart();
  upgradeMaterials(textured);
  upgradePhotos();
  whenIdle(() => {
    if (hasTints()) {
      buildAll();
      reselect();
    }
  });
  loadSky();
  whenIdle(refreshOverlays); // scanned detail maps and models arrive after the first frame
}

window.__wallTop = () => {
  const b = new Box3();
  let t = 0;
  world.updateMatrixWorld(true);
  world.children.forEach((o) => {
    if (o.userData.wall)
      o.traverse((m) => {
        if (m.isMesh && m.visible && m.userData.clamp) t = Math.max(t, b.setFromObject(m).max.y);
      });
  });
  return t;
}; // test hook: top of the visible wall pieces the cut clamps
window.__sceneTriangles = () => {
  let n = 0;
  scene.traverse((o) => {
    if (o.isMesh && o.geometry)
      n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
  });
  return Math.round(n);
}; // budget check

window.__perf = { renderer, scene, camera, state, buildAll }; // test hook: tools/perf_probe.py

/* ================= loop ================= */
const v = new V3(),
  reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let idle = 99,
  last = 0; // frames since the camera last moved; time of the last frame
const isInside = () =>
  camera.position.y < H - 0.05 &&
  camera.position.x > ROOF[0] &&
  camera.position.x < ROOF[2] &&
  camera.position.z > ROOF[1] &&
  camera.position.z < ROOF[3];
state.fovNow = () => {
  const inside = isInside();
  return state.photo
    ? state.focal
      ? focalFov(state.focal, camera.aspect)
      : (state.photoFov ?? camera.fov)
    : state.wardrobe
      ? 42 + (innerWidth < 600 ? 14 : 0) // normal outside view: aim() backs the camera away and near clips the walls
      : (inside || state.walk ? 62 : 42) + (innerWidth < 600 ? 14 : 0);
};
state.syncCeiling = () => {
  if (!state.ceiling) return;
  const inside = isInside();
  state.ceiling.visible = inside;
  state.lastCeil = inside;
};
function tick(now) {
  requestAnimationFrame(tick);
  window.__frames = (window.__frames || 0) + 1;
  if (document.hidden || state.elec) return;
  if (state.photo) {
    last = now;
    if (state.photoRendering && state.pt) {
      const inside = isInside();
      if (state.ceiling) {
        state.ceiling.visible = inside;
        state.lastCeil = inside;
      }
      // night inside .5 (was .75, set by eye when the denoiser still darkened the picture: at .75 a sixth of the living room clipped)
      renderer.toneMappingExposure =
        (state.night ? 1.25 : 1.0) * (inside ? (state.night ? 0.5 : 6) : state.night ? 1.3 : 0.5);
      photoTick(); // also re-uploads the scene when it changed (state.ptDirty)
    }
    return;
  }
  if (state.anim) {
    if (reducedMotion.matches) {
      camera.position.copy(state.anim.to.p);
      controls.target.copy(state.anim.to.t);
      state.anim = null;
    } else {
      const k = Math.min(1, (now - state.anim.t0) / 900),
        e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      camera.position.lerpVectors(state.anim.from.p, state.anim.to.p, e);
      controls.target.lerpVectors(state.anim.from.t, state.anim.to.t, e);
      if (k >= 1) state.anim = null;
    }
  }
  const dt = (now - last) / 1000;
  last = now;
  const keysMoved = !state.walk && orbitKeyStep(dt);
  const moved0 = state.walk ? walkStep(dt) : controls.update() || keysMoved || !!state.anim;
  const inside = isInside(),
    fov = state.fovNow();
  if (Math.abs(camera.fov - fov) > 0.01) {
    if (reducedMotion.matches) camera.fov = fov;
    else {
      camera.fov += (fov - camera.fov) * 0.15;
      if (Math.abs(camera.fov - fov) < 0.05) camera.fov = fov;
    }
    camera.updateProjectionMatrix();
  }
  const dirty = state.dirty;
  state.dirty = false;
  idle = moved0 || dirty || camera.fov !== fov ? 0 : idle + 1;
  if (!MOBILE) setMoving(idle < 8);
  window.__settled = !state.anim && camera.fov === fov && !lod.on; // camera at rest: read by tools/shot.py
  if (state.ceiling) {
    state.ceiling.visible = inside;
    if (state.lastCeil !== inside) {
      state.lastCeil = inside;
      markShadows();
      rebuildPT();
    }
  }
  if (!state.walk && window.__settled && idle > 30) return;
  renderer.toneMappingExposure = state.night ? 1.25 : 1.0;
  composer.render();
  const w = innerWidth,
    h = innerHeight;
  state.elecTick?.();
  const nudged = [];
  for (const l of labels) {
    const on =
      l.group === 'room'
        ? state.showRooms && camera.position.y > H
        : l.group === 'furn'
          ? state.showFurn && !!l.grp
          : l.group === 'note'
            ? state.showNotes && !state.photo
            : l.group === 'elec'
              ? state.showElec &&
                camera.position.distanceTo(l.p) < 6 &&
                (!state.elecRoom || l.room === state.elecRoom)
              : state.showDims;
    if (l.grp) {
      if (!l.grp.visible || !l.grp.parent) {
        l.el.hidden = true;
        continue;
      }
      l.p.copy(l.local);
      l.grp.localToWorld(l.p);
    }
    if (l.top) l.p.y = state.cutOn ? Math.min(l.top, CUT + 0.02) : l.top;
    if (!on) {
      l.el.hidden = true;
      continue;
    }
    v.copy(l.p).project(camera);
    if (v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) {
      l.el.hidden = true;
      continue;
    }
    l.el.hidden = false;
    const px = ((v.x + 1) / 2) * w,
      py = ((1 - v.y) / 2) * h;
    l.el.style.translate = `${px.toFixed(2)}px ${(l.group === 'elec' ? nudge(l, px, py, nudged) : py).toFixed(2)}px`;
  }
}
build()
  .then(() => requestAnimationFrame(tick))
  .catch((err) => {
    console.error(err);
    loader.textContent = 'Could not build the 3D scene: ' + err.message;
  });
