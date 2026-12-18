import * as THREE from 'three';
import { H, bbox, plan } from './plan/plan.js';
import { MOBILE, V3, markShadows, scene, state, world } from './scene.js';
import { fastLights } from './fast.js';
import { isWindowless, kelvin, kindOf, pointCd, stripNits } from './lights.js';

/* ================= sun position ================= */
// Solar azimuth (degrees clockwise from true north) and elevation for a site, day of year and local clock hour (NOAA approximation).
export function solar({ lat, lon, tz }, doy, hour) {
  const R = Math.PI / 180,
    g = ((2 * Math.PI) / 365) * (doy - 1 + (hour - 12) / 24);
  const eot =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));
  const decl =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const ha = ((hour * 60 + eot + 4 * lon - 60 * tz) / 4 - 180) * R,
    la = lat * R;
  const el = Math.asin(
    Math.sin(la) * Math.sin(decl) + Math.cos(la) * Math.cos(decl) * Math.cos(ha),
  );
  const az =
    Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(la) - Math.tan(decl) * Math.cos(la)) + Math.PI;
  return { az: (((az / R) % 360) + 360) % 360, el: el / R };
}
const DOY = [15, 46, 75, 105, 135, 172, 196, 227, 264, 288, 319, 355]; // mid-month, solstices and September equinox on their day
// world direction towards the sun; meta.north = compass bearing of plan north (−y), 0 until the building orientation is measured
export function sunDirection(month, hour) {
  const { az, el } = solar(plan.meta.site, DOY[month - 1], hour),
    t = ((az - (plan.meta.north || 0)) * Math.PI) / 180,
    e = (el * Math.PI) / 180;
  return {
    az,
    el,
    dir: new V3(Math.sin(t) * Math.cos(e), Math.sin(e), -Math.cos(t) * Math.cos(e)),
  };
}

/* ================= sky (equirectangular, shared by raster + path tracer) ================= */
const SUN_DIR = new V3(0, 1, 0),
  SKY_W = 512,
  SKY_H = 256;
const COS_PHI = Float32Array.from({ length: SKY_W }, (_, i) =>
  Math.cos(((i + 0.5) / SKY_W - 0.5) * 2 * Math.PI),
);
const SIN_PHI = Float32Array.from({ length: SKY_W }, (_, i) =>
  Math.sin(((i + 0.5) / SKY_W - 0.5) * 2 * Math.PI),
);
function makeSky(night) {
  const W = SKY_W,
    Hh = SKY_H,
    data = new Float32Array(W * Hh * 4),
    up = Math.max(0, Math.min(1, SUN_DIR.y * 4)); // sun glow fades out at the horizon
  const sx = SUN_DIR.x,
    sy = SUN_DIR.y,
    sz = SUN_DIR.z;
  for (let j = 0; j < Hh; j++) {
    const e = ((j + 0.5) / Hh - 0.5) * Math.PI,
      ce = Math.cos(e),
      se = Math.sin(e),
      base = j * W * 4;
    if (!night) {
      if (e > 0) {
        const t = Math.pow(e / (Math.PI / 2), 0.45),
          r0 = 1.15 * (1 - t) + 0.42 * t,
          g0 = 1.12 * (1 - t) + 0.56 * t,
          b0 = 1.06 * (1 - t) + 0.82 * t;
        for (let i = 0; i < W; i++) {
          const dot = COS_PHI[i] * ce * sx + se * sy + SIN_PHI[i] * ce * sz;
          let r = r0,
            g = g0,
            b = b0;
          if (up > 0 && dot > 0) {
            const s10 = Math.pow(dot, 10),
              s300 = Math.pow(dot, 300);
            r += up * (4.0 * s300 + 0.35 * s10);
            g += up * (3.6 * s300 + 0.28 * s10);
            b += up * (3.0 * s300 + 0.18 * s10);
          }
          const k = base + i * 4;
          data[k] = r;
          data[k + 1] = g;
          data[k + 2] = b;
          data[k + 3] = 1;
        }
      } else {
        const t = Math.min(1, -e * 6),
          r = 1.1 * (1 - t) + 0.42 * t,
          g = 1.07 * (1 - t) + 0.39 * t,
          b = 1.02 * (1 - t) + 0.35 * t;
        for (let i = 0; i < W; i++) {
          const k = base + i * 4;
          data[k] = r;
          data[k + 1] = g;
          data[k + 2] = b;
          data[k + 3] = 1;
        }
      }
    } else {
      let r, g, b;
      if (e > 0) {
        const t = Math.pow(e / (Math.PI / 2), 0.5);
        r = 0.045 * (1 - t) + 0.006 * t;
        g = 0.04 * (1 - t) + 0.009 * t;
        b = 0.045 * (1 - t) + 0.02 * t;
      } else {
        const t = Math.min(1, -e * 6);
        r = 0.04 * (1 - t) + 0.01 * t;
        g = 0.035 * (1 - t) + 0.009 * t;
        b = 0.03 * (1 - t) + 0.008 * t;
      }
      for (let i = 0; i < W; i++) {
        const k = base + i * 4;
        data[k] = r;
        data[k + 1] = g;
        data[k + 2] = b;
        data[k + 3] = 1;
      }
    }
  }
  const t = new THREE.DataTexture(data, W, Hh, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/* ================= lights ================= */
export const sun = new THREE.DirectionalLight(0xfff1de, 3.2);
const TARGET = new V3(...plan.meta.sunTarget);
sun.target.position.copy(TARGET);
sun.castShadow = true;
sun.shadow.mapSize.set(MOBILE ? 2048 : 4096, MOBILE ? 2048 : 4096);
sun.shadow.bias = -0.00015;
sun.shadow.normalBias = 0.012;
Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 5, far: 50 }); // refitted to the apartment by fitShadow(); light-space x follows the plan's x axis (camera up = plan y) so the box fits tight
sun.shadow.camera.up.set(0, 0, 1);
scene.add(sun, sun.target);

// SKY.day lights the rooms (procedural, tuned for the interiors, sun at the computed position). SKY.back is what is seen outside:
// the scanned HDRI turned so its sun sits at the computed azimuth, or the procedural sky until it has loaded.
let nightSky = null;
export const SKY = {
  day: null,
  back: null,
  get night() {
    return (nightSky ||= makeSky(true));
  },
  sunUp: true,
  info: null,
};
let hdr = null,
  hdrOut = null,
  hdrTex = null; // { data: Uint16Array (half floats, exposure-matched, sun clamped), w, h, sunCol }
export function useHDRI(tex) {
  const src = tex.image.data,
    w = tex.image.width,
    h = tex.image.height,
    f = THREE.DataUtils,
    lum = new Float32Array(w * h);
  let sum = 0,
    n = 0,
    best = -1,
    sunCol = 0;
  for (let i = 0; i < w * h; i++) {
    const l =
      0.2126 * f.fromHalfFloat(src[i * 4]) +
      0.7152 * f.fromHalfFloat(src[i * 4 + 1]) +
      0.0722 * f.fromHalfFloat(src[i * 4 + 2]);
    lum[i] = l;
    if (l > best) {
      best = l;
      sunCol = i % w;
    }
  }
  const rows = tex.flipY ? [h / 2, h] : [0, h / 2]; // upper hemisphere
  for (let j = rows[0]; j < rows[1]; j++)
    for (let i = 0; i < w; i += 4) {
      sum += Math.min(lum[j * w + i], 20);
      n++;
    }
  const k = 0.95 / (sum / n),
    cap = 6,
    data = new Uint16Array(src.length); // exposure close to the procedural sky; the sun disc is clamped
  for (let i = 0; i < w * h; i++) {
    for (let c = 0; c < 3; c++)
      data[i * 4 + c] = f.toHalfFloat(Math.min(cap, f.fromHalfFloat(src[i * 4 + c]) * k));
    data[i * 4 + 3] = src[i * 4 + 3];
  }
  hdr = { data, w, h, sunCol, flipY: tex.flipY };
  hdrOut = new Uint16Array(data.length);
  hdrTex?.dispose();
  hdrTex = new THREE.DataTexture(hdrOut, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  hdrTex.flipY = tex.flipY;
  hdrTex.mapping = THREE.EquirectangularReflectionMapping;
  hdrTex.magFilter = hdrTex.minFilter = THREE.LinearFilter;
  hdrTex.colorSpace = THREE.LinearSRGBColorSpace;
}
// fit the sun's orthographic shadow frustum to the apartment box (room extents + margin, floor to just above the ceiling) as seen along the sun
export function fitShadow() {
  const [x0, y0, x1, y1] = bbox(plan.rooms.flatMap((r) => r.poly)),
    m = 0.5,
    z = SUN_DIR,
    x = new V3(0, 0, 1).cross(z).normalize(),
    y = z.clone().cross(x),
    v = new V3(),
    c = sun.shadow.camera;
  let l = 1e9,
    r = -1e9,
    b = 1e9,
    t = -1e9,
    n = 1e9,
    f = -1e9;
  for (const px of [x0 - m, x1 + m])
    for (const pz of [y0 - m, y1 + m])
      for (const py of [-0.3, H + 0.4]) {
        v.set(px, py, pz).sub(sun.position);
        const sx = v.dot(x),
          sy = v.dot(y),
          sd = -v.dot(z);
        l = Math.min(l, sx);
        r = Math.max(r, sx);
        b = Math.min(b, sy);
        t = Math.max(t, sy);
        n = Math.min(n, sd);
        f = Math.max(f, sd);
      }
  Object.assign(c, {
    left: l,
    right: r,
    bottom: b,
    top: t,
    near: Math.max(0.1, n - 1),
    far: f + 1,
  });
  c.updateProjectionMatrix();
  sun.shadow.bias = -0.0068 / (c.far - c.near); // ~7 mm of depth offset whatever the frustum depth
  markShadows();
}
export function setSun(month, hour) {
  const s = sunDirection(month, hour),
    up = s.el > 0;
  SKY.info = s;
  SKY.sunUp = up;
  SUN_DIR.copy(up ? s.dir : new V3(s.dir.x, 0.001, s.dir.z).normalize());
  sun.position.copy(TARGET).addScaledVector(SUN_DIR, 25);
  fitShadow();
  const k = Math.max(0, Math.min(1, Math.sin((s.el * Math.PI) / 180) * 2.6));
  sun.intensity = 3.2 * k;
  sun.color.setRGB(1, 0.86 + 0.085 * k, 0.62 + 0.25 * k);
  const oldDay = SKY.day,
    oldBack = SKY.back;
  SKY.day = makeSky(false);
  SKY.back = SKY.day;
  if (hdr && up) {
    const { data, w, h, sunCol } = hdr,
      phi = Math.atan2(SUN_DIR.z, SUN_DIR.x),
      col = Math.round((phi / (2 * Math.PI) + 0.5) * w),
      sh = (((col - sunCol) % w) + w) % w;
    for (let j = 0; j < h; j++) {
      const r = j * w * 4;
      hdrOut.set(data.subarray(r, r + (w - sh) * 4), r + sh * 4);
      hdrOut.set(data.subarray(r + (w - sh) * 4, r + w * 4), r);
    }
    hdrTex.needsUpdate = true;
    SKY.back = hdrTex;
  }
  if (oldDay) oldDay.dispose();
  if (oldBack && oldBack !== oldDay && oldBack !== hdrTex) oldBack.dispose();
  return s;
}
export const nightLights = [];
// lamp(x, y, h, kind | { lm, k }, n = 1): kind from meta.lights.kinds, n multiplies the lumens (fixtures or metres of strip)
export function lamp(x, y, h, spec, n = 1) {
  const { lm, k } = typeof spec === 'string' ? kindOf(spec) : spec,
    l = new THREE.PointLight(kelvin(k || 2700), pointCd(lm * n), 0, 2);
  l.position.set(x, h, y);
  l.visible = false;
  l.userData.lm = lm * n;
  l.userData.k = k || 2700;
  (state.CUR === world ? scene : state.CUR).add(l);
  nightLights.push(l);
  return l;
}
// LED cove as an area light (Photo night only; the raster view keeps the emissive tube): a straight strip from (x1, y1) to (x2, y2) at height h facing down
export const coveLights = [];
export function coveLight(x1, y1, x2, y2, h) {
  const len = Math.hypot(x2 - x1, y2 - y1),
    { lm, k } = kindOf('coveStrip'),
    W = 0.05,
    l = new THREE.RectAreaLight(kelvin(k || 3000), stripNits(lm * len, len * W), len, W);
  const ex = new V3((x2 - x1) / len, 0, (y2 - y1) / len),
    up = new V3(0, 1, 0);
  l.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ex, up.clone().cross(ex), up));
  l.position.set((x1 + x2) / 2, h, (y1 + y2) / 2);
  l.visible = false;
  scene.add(l);
  coveLights.push(l);
  return l;
}
// lamps are on at night, and by day in Photo renders for rooms without daylight
const wp = new V3();
// Photo by day is exposed for window light (x6), so these lamps are scaled down to match what the night exposure shows
const DAY_LAMP = 0.2,
  DAY_WB_K = 5200; // day Photo: windowless-room lamps are white-balanced (they are the only light there)
export function syncLights() {
  for (const l of nightLights) {
    l.getWorldPosition(wp);
    l.visible = state.night || (state.photo && isWindowless(wp.x, wp.z));
    l.intensity = pointCd(l.userData.lm) * (state.night || !state.photo ? 1 : DAY_LAMP);
    l.color.copy(kelvin(state.photo && !state.night ? DAY_WB_K : l.userData.k));
  }
  for (const l of coveLights) l.visible = state.night && state.photo;
  fastLights();
}
