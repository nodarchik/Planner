import * as THREE from 'three';
import { V2 } from './scene.js';
import { planar, texFor, tvTex } from './textures.js';

/* ================= materials ================= */
export const emissives = [];
const PHYS_KEYS = [
  'clearcoat',
  'clearcoatRoughness',
  'sheen',
  'sheenColor',
  'sheenRoughness',
  'transmission',
  'thickness',
  'ior',
  'specularIntensity',
  'iridescence',
];
export function P(o) {
  const ni = o.nightIntensity;
  delete o.nightIntensity;
  const Ctor = PHYS_KEYS.some((k) => k in o)
    ? THREE.MeshPhysicalMaterial
    : THREE.MeshStandardMaterial;
  const m = new Ctor(Object.assign({ roughness: 0.8, metalness: 0 }, o));
  if (o.emissive !== undefined) {
    m.userData.night = ni ?? 3;
    m.userData.day = o.emissiveIntensity ?? 0;
    emissives.push(m);
  }
  return m;
}
export const textured = []; // { material, set } for every material built on a texture set (scanned maps replace the procedural ones when loaded)
export function T(set, tile, o = {}) {
  const t = texFor(set, tile);
  const ns = o.normalScale ?? 1;
  delete o.normalScale;
  const material = P(
    Object.assign(
      {
        map: t.map,
        normalMap: t.normalMap,
        roughnessMap: t.roughnessMap,
        roughness: 1,
        normalScale: new V2(ns, ns),
      },
      o,
    ),
  );
  textured.push({ material, set });
  return material;
}
export const M = {};
let baseEmissives = 0,
  baseTextured = 0;
export function pruneMaterials(root, onDispose) {
  const used = new Set();
  root?.traverse((o) => {
    const ms = o.material;
    if (ms) (Array.isArray(ms) ? ms : [ms]).forEach((m) => used.add(m));
  });
  for (let i = emissives.length - 1; i >= baseEmissives; i--) {
    const m = emissives[i];
    if (!m.userData?.shared && !used.has(m)) {
      emissives.splice(i, 1);
      onDispose?.(m);
    }
  }
  for (let i = textured.length - 1; i >= baseTextured; i--) {
    const m = textured[i].material;
    if (!m.userData?.shared && !used.has(m)) {
      textured.splice(i, 1);
      onDispose?.(m);
    }
  }
}
export function buildMaterials() {
  Object.assign(M, {
    wall: T('plaster', 2, { normalScale: 0.35 }),
    ceiling: T('plaster', 2, { normalScale: 0.2 }),
    skirting: P({ color: 0xefe8df, roughness: 0.45 }),
    oakFloor: T('oak', 1.6, { normalScale: 0.6 }),
    chevron: T('chevron', 2.4, { normalScale: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.5 }),
    plasterArt: T('plaster', 0.6, { color: 0xf1e8db, normalScale: 4 }),
    blush: P({ color: 0xf2b8bf, roughness: 0.7, sheen: 0.5, sheenColor: 0xffe0e4 }),
    trav: T('trav', 1.2, { normalScale: 0.5 }),
    travSmall: T('trav', 0.8, { normalScale: 0.5 }),
    marble: T('marble', 1.4, { clearcoat: 0.7, clearcoatRoughness: 0.06 }),
    micro: T('micro', 2.4, { normalScale: 0.4 }),
    tile: T('tile', 1.2, { normalScale: 0.5 }),
    marfil: T('marfil', 1.2, { normalScale: 0.3 }),
    fluted: T('fluted', 1.2, { normalScale: 1 }), // cream fluted relief tile 60 x 120 cm, 10 vertical flutes (scan = 1 tile)
    travertine60: T('travertine60', 1.2, { normalScale: 0.3 }), // light cream travertine-look tile 60 x 120 cm (scan = 2 tiles side by side)
    onyxWave: T('onyxWave', 3.3, { normalScale: 1 }), // onyx wave relief tile 33.3 x 55 cm, portrait (scan = 3 x 2 tiles, 0.999 x 1.10 m)
    linBeige: T('linBeige', 1.2, { normalScale: 1 }), // Pamesa RLV.LIN BEIGE MT 60 x 120 ribbed relief tile, vertical ribs, matt (scan = 1 tile)
    oregonCream: T('oregonCream', 1.2, { normalScale: 0.5 }), // KERATILE Oregon Cream MT 60 x 120, plain matt cream limestone (scan = 2 tiles side by side)
    oregonGroove: T('oregonGroove', 1.2, { normalScale: 1 }), // KERATILE Oregon Groove Cream 60 x 120, fine irregular grooves, portrait (scan = 2 tiles side by side)
    pulpis: P({ color: 0xbcac9a, roughness: 0.65 }), // CL KER Pulpis Beige Matt 60 x 120; flat colour until the photo map loads (and in the single-file build)
    woodTile: P({ color: 0xad7a48, roughness: 0.5 }), // wood-look porcelain planks; this flat colour stays until the photo map loads (and in the single-file build)
    concrete: T('micro', 3, { color: 0xd8d2c8, normalScale: 0.6 }),
    deck: T('deck', 2.0, { normalScale: 0.8, envMapIntensity: 0.5 }),
    boucle: T('boucle', 0.16, {
      color: 0xf0e9de,
      sheen: 1,
      sheenColor: 0xffffff,
      sheenRoughness: 0.7,
      normalScale: 1.4,
    }),
    boucleMatte: T('boucle', 0.16, { color: 0xf0e9de, normalScale: 1.4 }),
    boucleOat: T('boucle', 0.16, {
      color: 0xd9ccb8,
      sheen: 1,
      sheenColor: 0xfff4e4,
      sheenRoughness: 0.7,
      normalScale: 1.4,
    }),
    linenWhite: T('linen', 0.1, {
      color: 0xf5f2ec,
      sheen: 0.6,
      sheenColor: 0xffffff,
      sheenRoughness: 0.5,
      side: THREE.DoubleSide,
    }),
    linenSand: T('linen', 0.1, {
      color: 0xdcc3a0,
      sheen: 0.6,
      sheenColor: 0xfff1dc,
      sheenRoughness: 0.5,
      side: THREE.DoubleSide,
    }),
    linenSage: T('linen', 0.1, {
      color: 0x9da88c,
      sheen: 0.6,
      sheenColor: 0xe6f0d6,
      sheenRoughness: 0.5,
      side: THREE.DoubleSide,
    }),
    garment: T('linen', 0.1, {
      color: 0xffffff,
      vertexColors: true,
      side: THREE.DoubleSide,
      normalScale: 0.5,
    }), // wardrobe garments, tinted per vertex (src/furniture/garments.js)
    hanger: P({ color: 0xffffff, vertexColors: true, roughness: 0.5 }),
    linenOut: T('linen', 0.14, { color: 0xe6ddcf, sheen: 0.4, sheenRoughness: 0.6 }),
    velvetTerra: T('velvet', 0.25, {
      color: 0xae4f2c,
      sheen: 1,
      sheenColor: 0xff9e74,
      sheenRoughness: 0.32,
      normalScale: 0.5,
    }),
    velvetSage: T('velvet', 0.25, {
      color: 0x75845f,
      sheen: 1,
      sheenColor: 0xcfe0b4,
      sheenRoughness: 0.32,
      normalScale: 0.5,
    }),
    velvetToffee: T('velvet', 0.25, {
      color: 0x94562f,
      sheen: 1,
      sheenColor: 0xffc08a,
      sheenRoughness: 0.32,
      normalScale: 0.5,
    }),
    velvetChoco: T('velvet', 0.25, {
      color: 0x4b2d22,
      sheen: 1,
      sheenColor: 0xb07a5c,
      sheenRoughness: 0.35,
      normalScale: 0.5,
    }),
    walnut: T('wood', 0.7, { color: 0x7a5236 }),
    oakFurn: T('wood', 0.7, { color: 0xd2a676 }),
    lacquerCream: P({ color: 0xe8dfd2, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12 }),
    lacquerChoco: P({ color: 0x4a2f24, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12 }),
    carcass: P({ color: 0x1d1916, roughness: 0.8 }),
    brass: P({ color: 0xd8b273, metalness: 1, roughness: 0.22, envMapIntensity: 1.2 }),
    steel: P({ color: 0xcfcfcf, metalness: 1, roughness: 0.22, envMapIntensity: 1.2 }),
    steelDark: P({ color: 0x8c8c8c, metalness: 1, roughness: 0.3, envMapIntensity: 1.2 }),
    blackMetal: P({ color: 0x1a1918, metalness: 0.85, roughness: 0.32, envMapIntensity: 1.2 }),
    frame: P({ color: 0x302c28, metalness: 0.8, roughness: 0.35, envMapIntensity: 1.2 }),
    glass: P({
      color: 0xffffff,
      roughness: 0.04,
      metalness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      envMapIntensity: 1.4,
    }),
    glassShower: P({
      color: 0xffffff,
      roughness: 0.04,
      metalness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      envMapIntensity: 1.4,
    }),
    glassWin: P({
      color: 0xffffff,
      roughness: 0.04,
      metalness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      envMapIntensity: 1.4,
    }),
    glassRail: P({
      color: 0xe2ecea,
      roughness: 0.04,
      metalness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      envMapIntensity: 1.4,
    }),
    glassTint: P({
      color: 0xdfe6df,
      roughness: 0.05,
      metalness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      envMapIntensity: 1.4,
    }),
    opal: P({
      color: 0xfff8ef,
      roughness: 0.45,
      emissive: 0xffd6a2,
      emissiveIntensity: 0,
      nightIntensity: 2.2,
    }),
    ceramic: P({ color: 0xf6f3ee, roughness: 0.14, clearcoat: 0.6, clearcoatRoughness: 0.05 }),
    stoneware: T('micro', 0.4, { color: 0xd7cbbd, normalScale: 0.8 }),
    stonewareDark: T('micro', 0.4, { color: 0x6b5a4d, normalScale: 0.8 }),
    solidWhite: P({ color: 0xf6f4f0, roughness: 0.55 }),
    quartz: P({ color: 0xece5d8, roughness: 0.3, clearcoat: 0.15, clearcoatRoughness: 0.3 }), // engineered quartz, warm white
    resin: P({ color: 0xf4f2ee, roughness: 0.28, clearcoat: 0.4, clearcoatRoughness: 0.2 }),
    water: P({
      color: 0xd8eef0,
      roughness: 0.05,
      clearcoat: 1,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
    mirror: P({ color: 0xf2f2f2, metalness: 1, roughness: 0.015 }),
    blackGlass: P({ color: 0x08080a, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.02 }),
    screen: P({
      color: 0x050506,
      roughness: 0.08,
      clearcoat: 1,
      emissive: 0xffffff,
      emissiveMap: planar(tvTex, 7.51, 1.01, 1.38, 0.76),
      emissiveIntensity: 0,
      nightIntensity: 1.6,
    }),
    led: P({ color: 0xfff1db, emissive: 0xffc98a, emissiveIntensity: 0, nightIntensity: 2.5 }),
    leaf: P({
      color: 0x3f5e33,
      roughness: 0.5,
      side: THREE.DoubleSide,
      sheen: 0.3,
      sheenColor: 0x9fcf80,
    }),
    leafOlive: P({
      color: 0x7a8a68,
      roughness: 0.6,
      side: THREE.DoubleSide,
      sheen: 0.4,
      sheenColor: 0xd8e6c8,
    }),
    leafSnake: P({ color: 0x2f4b2c, roughness: 0.35, side: THREE.DoubleSide, clearcoat: 0.3 }),
    bark: T('wood', 0.25, { color: 0x6c5b4b, normalScale: 2 }),
    soil: P({ color: 0x33271f, roughness: 1 }),
    pebble: P({ color: 0xbdb3a6, roughness: 0.7 }),
    rug: T('wool', 0.25, { color: 0xd5c2a6, normalScale: 1.2 }),
    rugDark: T('wool', 0.25, { color: 0x8f6a4c, normalScale: 1.2 }),
    sheer: P({
      color: 0xf6f2ea,
      roughness: 0.95,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      sheen: 0.6,
      sheenColor: 0xffffff,
      depthWrite: false,
    }),
    paper: P({ color: 0xf1ebe0, roughness: 0.9 }),
    book1: P({ color: 0x8c3b2a, roughness: 0.7 }),
    book2: P({ color: 0x2d3b36, roughness: 0.7 }),
    book3: P({ color: 0xd8c9a8, roughness: 0.7 }),
    fruit: P({ color: 0xe0761f, roughness: 0.45, clearcoat: 0.3 }),
    towel: T('boucle', 0.08, {
      color: 0xeee6da,
      sheen: 0.6,
      sheenRoughness: 0.8,
      normalScale: 1.6,
    }),
    rubber: P({ color: 0x151515, roughness: 0.9 }),
    plastic: P({ color: 0x1c1c1d, roughness: 0.55 }),
    display: P({
      color: 0x050506,
      roughness: 0.05,
      clearcoat: 1,
      emissive: 0x7fb0ff,
      emissiveIntensity: 0.06,
      nightIntensity: 0.6,
    }),
    rattan: T('linen', 0.045, {
      color: 0xb88d5c,
      roughness: 1,
      normalScale: 3,
      side: THREE.DoubleSide,
    }),
    rattanDark: T('wood', 0.3, { color: 0x8a6440 }),
    laptop: P({
      color: 0x0c0f16,
      roughness: 0.1,
      emissive: 0x9db8e8,
      emissiveIntensity: 0.12,
      nightIntensity: 0.5,
    }),
  });
  Object.values(M).forEach((m) => {
    m.userData.shared = true;
  });
  baseEmissives = emissives.length;
  baseTextured = textured.length;
}
