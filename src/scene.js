// Shared scene objects and mutable app state. Every other module imports from here; nothing is an implicit global.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// r160 scenes lack the rotation fields the path tracer reads
if (!('backgroundRotation' in THREE.Scene.prototype)) {
  THREE.Scene.prototype.backgroundRotation = new THREE.Euler();
  THREE.Scene.prototype.environmentRotation = new THREE.Euler();
}
import { plan } from './plan/plan.js';
import { planName, t } from './i18n.js';

export { H, CUT } from './plan/plan.js';
export const V2 = THREE.Vector2,
  V3 = THREE.Vector3;
export const statusEl = document.getElementById('status');
export const loader = document.getElementById('loader');
export const frame = () => new Promise((r) => requestAnimationFrame(() => r()));

/* ================= renderer ================= */
export const stage = document.getElementById('stage');
export const renderer = new THREE.WebGLRenderer({
  antialias: false,
  powerPreference: 'high-performance',
});
export const MOBILE = matchMedia('(max-width: 700px), (pointer: coarse)').matches;
export const DPR = Math.min(devicePixelRatio, MOBILE ? 1.3 : 1.75);
renderer.setPixelRatio(DPR);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // sun shadows are re-rendered only when markShadows() says the scene or sun changed
export const markShadows = () => {
  renderer.shadowMap.needsUpdate = true;
  state.dirty = true;
};
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.domElement.setAttribute('role', 'img');
renderer.domElement.setAttribute(
  'aria-label',
  t('Interactive 3D model of {0} apartment', planName(plan.meta)),
);
stage.appendChild(renderer.domElement);

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 200);
camera.filmGauge = 36; // full-frame mm; PhysicalCamera wraps this lazily in pathtracer.js
export const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.addEventListener('change', () => {
  state.dirty = true;
});

// root group for everything in the apartment; movables = named furniture groups (drag, resize, restyle)
export const world = new THREE.Group();
scene.add(world);
export const clampables = [];
export const movables = [];

// mutable state shared between modules
export const state = {
  CUR: world,
  ceiling: null,
  night: false,
  cutOn: false,
  showRooms: true,
  showDims: false,
  showFurn: false,
  wardrobeOpen: null, // id of the hinged wardrobe drawn without doors
  showElec: false, // 3D overlay of the electrical points (ui/electrical3d.js)
  elecRoomOnly: false, // overlay shows only the room the viewer is in
  showNotes: false, // numbered badges of the pinned notes (ui/notes3d.js)
  noteSel: null, // id of the highlighted note
  anim: null,
  pt: null,
  photo: false,
  fast: false, // Fast mode (src/fast.js): no reflections, shadows, AO, bloom or lamps
  focal: 0, // Photo lens in mm, 0 = automatic FOV
  fstop: 0, // Photo aperture, 0 = no depth of field
  ptDirty: false,
  photoRendering: false,
  photoFov: null,
  lastCeil: null,
  moveMode: false,
  leaveMove: null,
  walk: false,
  elec: false, // Electrical plan overlay (ui/electrical.js)
  elecDraw: null, // set while the Electrical plan is open: redraws it after every rebuild
  leaveElec: null, // Walk, Photo, Cut and Edit plan switching on call it
  wardrobe: false, // Wardrobe planner docked beside the 3D view (ui/wardrobe.js)
  wardrobeDraw: null, // set while the planner is open: redraws it after every rebuild
  leaveWardrobe: null, // Walk, Photo, Cut, Edit plan and Electrical switching on call it
  lists: false, // Lists panel (ui/lists.js)
  leaveLists: null, // every other mode switching on calls it
  teleport: null,
  resumeWalk: null, // set by ui/walk.js: Photo calls it on exit when it was started from Walk
  leaveWalk: null, // set by ui/walk.js: Photo, Cut and Edit plan switching on call it
  planVer: 0, // bumped on every rebuild; walk collision data follows it
  sel: null,
  dirty: true,
};
