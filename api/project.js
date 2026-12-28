// Vercel function: the plan of a private apartment. One private Blob "projects/<id>.json" = {rev, data} (data = the whole plan file), same rev and storage rules as api/plan.js. PUT needs the password, GET the password or the apartment's share token. The built-in ids this deployment ships (PLANS, default all) are refused.
import * as blob from '@vercel/blob';
import { createHandler, projectOf } from './plan.js';
import { BUILTIN } from '../src/plan/project.js';

// the same PLANS as the build (vite.config.js): a built-in plan left out of it may be stored privately under its own id
const shipped = (id) =>
  BUILTIN.includes(id) &&
  (process.env.PLANS || BUILTIN.join())
    .split(',')
    .map((s) => s.trim())
    .includes(id);
const own = (req) => {
  const p = projectOf(req);
  return p && !shipped(p) ? p : null;
};
export const PROJECTS = {
  pathFor: (req) => own(req) && `projects/${own(req)}.json`,
  badPath: 'invalid or built-in apartment id',
  max: 1024 * 1024,
  keys: ['data'],
  what: 'project',
  off: 'Private apartments are',
  shared: true,
  shape: '{rev, data}',
  valid: (b) =>
    b.data === null ||
    (typeof b.data?.meta === 'object' &&
      ['rooms', 'walls', 'items'].every((k) => Array.isArray(b.data[k]))),
};

export default createHandler(blob, PROJECTS);
