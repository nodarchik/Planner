// Build pipeline: everything in the scene comes from the plan. buildAll() after structural edits, rebuildItem() after an item edit.
import * as THREE from 'three';
import { clampables, markShadows, movables, scene, state, world } from './scene.js';
import { emissives, pruneMaterials, textured } from './materials.js';
import { disposeMaterial, disposeObject } from './dispose.js';
import { coveLights, fitShadow, nightLights, syncLights } from './lighting.js';
import { plan, refreshGeom, frameSpec, frameRect } from './plan/plan.js';
import { wallSpec, wallTurn } from './plan/footprints.js';
import { buildArchitecture } from './arch/shell.js';
import { buildItem, buildItems, itemGroups, itemObjects } from './items/index.js';
import { applyLook, syncPreset } from './ui/style.js';
import { clearTints } from './tint.js';
import { applyCut } from './ui/toolbar.js';
import {
  clearOverlays,
  furnitureLabels,
  refreshFurnitureLabels,
  setupOverlays,
} from './ui/dims.js';
import { renderPlanNotes } from './ui/panels.js';
import { applyBindings } from './ui/bindings.js';
import { fastSync } from './fast.js';
import { mergeStatic } from './merge.js';
import { ptMats, rebuildPT } from './pathtracer.js';

const inScene = (o) => {
  for (; o; o = o.parent) if (o === scene) return true;
  return false;
};
function prune() {
  // forget meshes and lights that are no longer in the scene
  for (let i = clampables.length - 1; i >= 0; i--)
    if (!inScene(clampables[i].me)) clampables.splice(i, 1);
  for (let i = nightLights.length - 1; i >= 0; i--)
    if (!inScene(nightLights[i])) nightLights.splice(i, 1);
  for (let i = movables.length - 1; i >= 0; i--) if (!inScene(movables[i])) movables.splice(i, 1);
}
function finish(root) {
  emissives.forEach((m) => (m.emissiveIntensity = state.night ? m.userData.night : m.userData.day));
  world.updateMatrixWorld(true);
  root.traverse((o) => {
    if (o.isMesh && !o.userData.clamp && o.userData.minY === undefined) {
      const bb = new THREE.Box3().setFromObject(o);
      o.userData.minY = bb.min.y;
      o.userData.maxY = bb.max.y;
    }
  });
  syncLights();
  fastSync();
  state.elecDraw?.();
  state.wardrobeDraw?.();
  state.listsDraw?.();
  if (state.cutOn) applyCut(true);
}
function dress(it) {
  // per-item look and resize factors [x, height, y] stored in the plan
  for (const g of itemGroups.get(it.id) || []) {
    applyLook(g, it.look);
    if (it.resize) {
      g.scale.set(...it.resize);
      g.position.y = g.userData.minY0 * (1 - it.resize[1]);
      const sp = wallSpec(it, { frameSpec });
      if (sp) {
        const k = sp.axis === 'x' ? 'z' : 'x';
        g.position[k] -= ((1 - it.resize[k === 'z' ? 2 : 0]) * sp.dir * g.userData.size[k]) / 2;
      }
    }
    const tn = wallTurn(it, { frameSpec, frameRect });
    if (tn) {
      const c = Math.cos(tn.th),
        s = Math.sin(tn.th);
      g.rotation.y = tn.th;
      const dx = tn.cx - g.position.x,
        dz = tn.cy - g.position.z;
      g.position.x = tn.cx - (dx * c + dz * s) + tn.sx;
      g.position.z = tn.cy - (-dx * s + dz * c) + tn.sy;
    }
  } // wall items keep the back face where it was; rot turns them about the footprint centre
}
export function buildAll() {
  applyBindings(); // validates meta.bindings first: a bad list throws before the scene is touched
  nightLights.forEach((l) => l.parent && l.parent.remove(l));
  coveLights.forEach((l) => l.parent && l.parent.remove(l));
  coveLights.length = 0;
  disposeObject(world, textured);
  world.clear();
  clearTints();
  pruneMaterials(world, (m) => disposeMaterial(m, textured));
  clampables.length = 0;
  movables.length = 0;
  nightLights.length = 0;
  refreshGeom();
  state.planVer++;
  state.ceiling = buildArchitecture();
  state.lastCeil = null;
  mergeStatic(world, 'wall');
  mergeStatic(world, '*');
  buildItems();
  plan.items.forEach(dress);
  syncPreset();
  finish(world);
  clearOverlays();
  setupOverlays();
  furnitureLabels();
  renderPlanNotes();
  fitShadow();
  rebuildPT();
}
export function refreshOverlays() {
  refreshFurnitureLabels();
}
export function removeItemObjects(id) {
  for (const o of itemObjects.get(id) || []) {
    disposeObject(o, textured);
    o.parent && o.parent.remove(o);
  }
  itemObjects.delete(id);
  itemGroups.delete(id);
  prune();
  markShadows();
}
export function rebuildItem(id, quiet) {
  state.planVer++;
  removeItemObjects(id);
  const it = plan.items.find((i) => i.id === id);
  if (!it) {
    pruneMaterials(world, (m) => disposeMaterial(m, textured));
    state.wardrobeDraw?.();
    return [];
  }
  const groups = buildItem(it);
  dress(it);
  pruneMaterials(world, (m) => disposeMaterial(m, textured));
  finish(world);
  markShadows();
  if (state.photo) ptMats(true); // new materials: clearcoat etc. off in Photo
  if (!quiet) {
    clearOverlays();
    setupOverlays();
    furnitureLabels();
    renderPlanNotes();
    rebuildPT();
  }
  return groups;
}
