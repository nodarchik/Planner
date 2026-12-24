// The apartment as data. Everything specific to one apartment lives in its plan file; boot.js picks it.
// `plan` is the working copy the editor mutates; PUBLISHED is the file as committed.
import { bbox, planGeom } from './geom.js';

export let PUBLISHED;
export const plan = {};
export let H, CUT; // live bindings: refreshGeom re-reads them
let G;
export const refreshGeom = () => {
  G = planGeom(plan);
  H = plan.meta.ceiling;
  CUT = plan.meta.cut;
}; // call after walls, blocks or rooms change
export function setPlan(next) {
  for (const k of Object.keys(plan)) delete plan[k];
  Object.assign(plan, structuredClone(next));
  refreshGeom();
}
// optional meta keys: the values a plan file that lacks them gets
export function withDefaults(data) {
  const [x0, y0, x1, y1] = bbox(data.rooms.flatMap((r) => r.poly)),
    defaults = {
      sun: { month: 9, hour: 16.5 },
      sunTarget: [(x0 + x1) / 2, 0, (y0 + y1) / 2],
      site: { lat: 41.7151, lon: 44.8271, tz: 4 }, // Tbilisi
      north: null,
    };
  if (Object.keys(defaults).every((k) => k in data.meta)) return data;
  return { ...data, meta: { ...defaults, ...data.meta } };
}
export function initPlan(data) {
  PUBLISHED = withDefaults(data);
  setPlan(PUBLISHED);
}
export const rectOf = (id) => G.rectOf(id),
  roomById = (id) => G.roomById(id),
  faceCoord = (id, side) => G.faceCoord(id, side),
  frameSpec = (it) => G.frameSpec(it),
  alongRoom = (room, side) => G.alongRoom(room, side),
  frameRect = (sp, u1, d1, u2, d2) => G.frameRect(sp, u1, d1, u2, d2);
export { wallRect, wallAxis, bbox, area, fmt, openingsOf, KIND, PASSABLE } from './geom.js';
