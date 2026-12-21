// External assets: CC0 models (Draco GLB) and scanned detail maps. Everything has a procedural fallback, so the app works while they load or if they fail.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { rebuildPT } from './pathtracer.js';
import { markShadows } from './scene.js';
import { fastSync } from './fast.js';
import { disposeObject } from './dispose.js';
import { M, textured } from './materials.js';
import { chevronFromScan, replaceScannedTexture } from './textures.js';

const BASE = import.meta.env.BASE_URL;
const OFF = !!import.meta.env.VITE_NO_ASSETS; // single-file build: no external files, procedural fallbacks only
let pending = 0;
const idle = [];
window.__assetsReady = true; // read by tools/shot.py
const begin = () => {
  pending++;
  window.__assetsReady = false;
};
const end = () => {
  if (--pending === 0) {
    window.__assetsReady = true;
    fastSync();
    rebuildPT();
    idle.splice(0).forEach((f) => f());
  }
};
export const whenIdle = (fn) => (pending ? idle.push(fn) : fn());

// natural size in metres [width, depth, height] and the yaw that turns the model's front to the catalog front (−y in plan)
export const MODELS = {
  modern_coffee_table_01: { name: 'Modern coffee table', size: [1.2, 0.6, 0.39] },
  modern_arm_chair_01: { name: 'Modern armchair', size: [0.82, 0.99, 1.02] },
  potted_plant_01: { name: 'Potted plant, tall', size: [0.59, 0.64, 1.35] },
  potted_plant_02: { name: 'Potted plant, bushy', size: [0.7, 0.66, 0.84] },
  potted_plant_04: { name: 'Succulent', size: [0.17, 0.19, 0.27] },
  side_table_01: { name: 'Side table', size: [0.55, 0.45, 0.55] },
  dining_chair_02: { name: 'Dining chair', size: [0.43, 0.58, 0.97] },
  bar_chair_round_01: { name: 'Bar chair', size: [0.48, 0.49, 0.75] },
  ceramic_vase_01: { name: 'Ceramic vase', size: [0.2, 0.21, 0.4] },
  ceramic_vase_03: { name: 'Ceramic vase, slim', size: [0.11, 0.11, 0.41] },
  book_encyclopedia_set_01: { name: 'Book set', size: [0.55, 0.16, 0.24] },
  wooden_bowl_01: { name: 'Wooden bowl', size: [0.31, 0.31, 0.09] },
  modern_ceiling_lamp_01: { name: 'Ceiling lamp', size: [0.43, 0.43, 0.95] },
};
const draco = new DRACOLoader().setDecoderPath(BASE + 'draco/'),
  gltf = new GLTFLoader().setDRACOLoader(draco),
  cache = new Map();
function template(id, path = `assets/models/${id}.glb`) {
  if (OFF) return Promise.reject(new Error('assets are disabled in this build'));
  if (!cache.has(path)) {
    begin();
    cache.set(
      path,
      gltf
        .loadAsync(BASE + path)
        .then((g) => {
          g.scene.traverse((o) => {
            if (o.geometry) o.geometry.userData.shared = true;
            if (o.material)
              [].concat(o.material).forEach((m) => {
                m.userData.shared = true;
              });
          });
          return g.scene;
        })
        .finally(end),
    );
  }
  return cache.get(path);
}
// a fresh instance standing on y = 0, centred on its footprint, front towards −z; width (m) rescales it uniformly
export async function instance(id, width, o = {}) {
  // o.path: other glb file, o.rot: yaw degrees, o.size [w, d, h]: exact box (per-axis scale)
  const src = await template(id, o.path),
    obj = src.clone(true);
  if (o.rot) obj.rotation.y = (o.rot * Math.PI) / 180;
  const box = new THREE.Box3().setFromObject(obj),
    c = box.getCenter(new THREE.Vector3()),
    wrap = new THREE.Group();
  obj.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
  wrap.add(obj);
  wrap.rotation.y = Math.PI;
  const k = width ? width / (box.max.x - box.min.x) : 1,
    out = new THREE.Group();
  wrap.scale.setScalar(k);
  if (o.size)
    wrap.scale.set(
      o.size[0] / (box.max.x - box.min.x),
      o.size[2] / (box.max.y - box.min.y),
      o.size[1] / (box.max.z - box.min.z),
    );
  out.add(wrap);
  out.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return out;
}
// replace the placeholder content of a group with a model once it has loaded; the group keeps its position, rotation and name
export function swapIn(g, id, opts = {}) {
  instance(id, opts.width, opts)
    .then((obj) => {
      if (!g.parent) return; // the item was rebuilt or deleted meanwhile
      disposeObject(g, textured);
      g.clear();
      if (opts.pos) g.position.set(opts.pos[0], 0, opts.pos[1]);
      obj.position.y = opts.h || 0;
      g.add(obj);
      if (opts.it) {
        const { x, y, z } = g.position,
          ry = g.rotation.y;
        g.position.set(0, 0, 0);
        g.rotation.y = 0;
        g.scale.set(1, 1, 1);
        g.updateMatrixWorld(true); // product: size and base in the local frame, fit stretch dropped
        const b0 = new THREE.Box3().setFromObject(obj);
        g.userData.size = b0.getSize(new THREE.Vector3());
        g.userData.minY0 = b0.min.y;
        g.rotation.y = ry;
        const rs = opts.it.resize || [1, 1, 1];
        g.scale.set(...rs);
        g.position.set(x, opts.it.resize ? b0.min.y * (1 - rs[1]) : y, z);
      }
      g.updateMatrixWorld(true);
      if (!opts.it) {
        const bb = new THREE.Box3().setFromObject(obj);
        g.userData.size = bb.getSize(new THREE.Vector3());
        g.userData.minY0 = bb.min.y;
      }
      g.userData.model = id;
      g.traverse((o) => {
        if (o.isMesh) {
          const b = new THREE.Box3().setFromObject(o);
          o.userData.minY = b.min.y;
          o.userData.maxY = b.max.y;
        }
      });
      markShadows();
      fastSync();
      window.dispatchEvent(new CustomEvent('modelswap', { detail: g }));
    })
    .catch((err) => {
      if (!OFF) console.warn(`model ${id} not loaded; keeping the placeholder`, err);
    });
}
// scanned colour (mean matched to the procedural map), normal and roughness maps for the procedural texture sets (sizes in metres per tile)
const SCANS = {
  plaster: 2.0,
  boucle: 0.31,
  linen: 0.27,
  velvet: 0.28,
  micro: 2.0,
  wood: 1.83,
  trav: 1.2,
  oak: 1.7,
  deck: 1.8,
  wool: 0.273,
  marfil: 1.2,
  onyxWave: [0.999, 1.1],
  linBeige: [0.6, 1.2],
  fluted: [0.6, 1.2],
  travertine60: 1.2,
  oregonCream: 1.2,
  oregonGroove: 1.2,
};
const SLOTS = { boucle: ['nor', 'rough'], oak: ['map'] }; // files that exist per set (default: all three)
const TURN = { deck: Math.PI / 2 }; // planks of the scan run across, the procedural ones along
export function upgradeMaterials(registry) {
  if (OFF) return;
  const tl = new THREE.TextureLoader();
  for (const [set, size] of Object.entries(SCANS)) {
    const [sw, sh] = [].concat(size, size);
    const mats = registry.filter((r) => r.set === set).map((r) => r.material);
    if (!mats.length) continue;
    for (const [file, slot] of [
      ['map', 'map'],
      ['nor', 'normalMap'],
      ['rough', 'roughnessMap'],
    ]) {
      if (SLOTS[set] && !SLOTS[set].includes(file)) continue;
      begin();
      tl.load(
        `${BASE}assets/textures/${set}_${file}.webp`,
        (t) => {
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.repeat.set(1 / sw, 1 / sh);
          t.anisotropy = 4;
          t.userData = { shared: true };
          if (slot === 'map') t.colorSpace = THREE.SRGBColorSpace;
          if (TURN[set]) {
            t.center.set(0.5, 0.5);
            t.rotation = TURN[set];
          }
          mats.forEach((m) => {
            m[slot] = t;
            m.needsUpdate = true;
          });
          replaceScannedTexture(set, slot, t);
          if (set === 'oak') {
            begin();
            chevronFromScan(t.image)
              .then((c) => {
                registry
                  .filter((r) => r.set === 'chevron')
                  .forEach((r) => {
                    r.material.map = c;
                    r.material.needsUpdate = true;
                  });
                replaceScannedTexture('chevron', 'map', c);
              })
              .catch((e) => console.warn('chevron scan not applied', e))
              .finally(end);
          }
          end();
        },
        undefined,
        () => {
          console.warn(`scan ${set}_${file} not loaded; keeping the procedural map`);
          end();
        },
      );
    }
  }
}
// photo maps without a procedural set: material key → file and metres per repeat [along, up]
const PHOTOS = {
  woodTile: { file: 'woodtile_map.webp', size: [0.74, 1.2] },
  pulpis: { file: 'pulpis_map.webp', size: [1.2, 2.4] },
};
export function upgradePhotos() {
  if (OFF) return;
  const tl = new THREE.TextureLoader();
  for (const [
    key,
    {
      file,
      size: [w, h],
    },
  ] of Object.entries(PHOTOS)) {
    begin();
    tl.load(
      `${BASE}assets/textures/${file}`,
      (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(1 / w, 1 / h);
        t.anisotropy = 8;
        t.colorSpace = THREE.SRGBColorSpace;
        t.userData = { shared: true };
        M[key].map = t;
        M[key].color.set(0xffffff);
        M[key].needsUpdate = true;
        end();
      },
      undefined,
      () => {
        console.warn(`photo map ${file} not loaded; keeping the flat colour`);
        end();
      },
    );
  }
}
export function loadSkyHDR() {
  if (OFF) return Promise.reject(new Error('assets are disabled in this build'));
  begin();
  return new RGBELoader().loadAsync(`${BASE}assets/hdri/sky_2k.hdr`).finally(end);
}
