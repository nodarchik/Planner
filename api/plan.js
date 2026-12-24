// Vercel function: the shared plan edits. One private Blob per apartment "plan/<id>.json" (?p=<id>, none = palace1) = {rev, patch, base}; GET reads it, PUT replaces it if the client's rev is current.
// Needs a Blob store on the project (BLOB_READ_WRITE_TOKEN, or BLOB_STORE_ID + OIDC). If CHAT_PASSWORD is set, GET and PUT must send it as x-chat-password; a deployed environment without it refuses everything. GET also takes the share token of the apartment (api/share.js).
import * as blob from '@vercel/blob';
import { allowed, locked, offMessage } from './_auth.js';
import { DEFAULT_ID, validId } from '../src/plan/project.js';

export const query = (req) =>
  req.query ||
  (req.url ? Object.fromEntries(new URL(req.url, 'http://localhost').searchParams) : {});
// the apartment of a request: palace1 without ?p=, null for an id that is not allowed
export const projectOf = (req) => {
  const { p } = query(req);
  return p === undefined ? DEFAULT_ID : validId(p) ? p : null;
};

const PLAN = {
  pathFor: (req) => {
    const p = projectOf(req);
    return p && `plan/${p}.json`;
  },
  max: 256 * 1024,
  keys: ['patch', 'base'],
  what: 'plan',
  off: 'The shared plan is',
  shared: true, // GET also takes a share token
  shape: '{rev, patch, base}',
  valid: (b) =>
    (b.patch === null || (typeof b.patch === 'object' && !Array.isArray(b.patch))) &&
    (b.base == null || typeof b.base === 'string'),
}; // cfg of one rev-checked blob; api/history.js passes its own
const bad = (res, code, error) => res.status(code).json({ error });
const NOT_CONFIGURED = 'storage not configured';

export function createHandler(b, cfg = PLAN) {
  const { max: MAX, keys } = cfg,
    pathOf = cfg.pathFor,
    fields = (o) => Object.fromEntries(keys.map((k) => [k, o[k] ?? null]));
  async function read(PATH) {
    const r = await b.get(PATH, { access: 'private', useCache: false });
    if (!r || r.statusCode !== 200) return { rev: 0, ...fields({}), etag: null };
    const data = JSON.parse(await new Response(r.stream).text());
    return { rev: data.rev | 0, ...fields(data), etag: r.blob.etag.replace(/^W\//, '') }; // the CDN sends a weak W/".." etag for compressed bodies; ifMatch needs the strong one
  }
  const pub = (o) => ({ rev: o.rev, ...fields(o) });
  return async function handler(req, res) {
    res.setHeader?.('cache-control', 'no-store');
    res.setHeader?.('x-content-type-options', 'nosniff');
    res.setHeader?.('x-frame-options', 'DENY');
    res.setHeader?.('referrer-policy', 'strict-origin-when-cross-origin');
    if (req.method !== 'GET' && req.method !== 'PUT') return bad(res, 405, 'GET or PUT only');
    if (locked()) return bad(res, 503, offMessage(cfg.off));
    if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID)
      return bad(res, 503, NOT_CONFIGURED);
    const PATH = pathOf(req);
    if (!PATH)
      return bad(
        res,
        400,
        cfg.badPath || (projectOf(req) ? 'invalid chat id' : 'invalid apartment id'),
      );
    try {
      if (!(await allowed(req, cfg.shared ? { b, p: projectOf(req) } : {})))
        return bad(res, 401, 'password required');
      if (req.method === 'GET') return res.status(200).json(pub(await read(PATH)));
      let body;
      try {
        body = req.body;
        if (typeof body === 'string') body = JSON.parse(body);
      } catch (e) {
        return bad(res, 400, 'invalid JSON');
      }
      if (
        Buffer.byteLength(JSON.stringify(body ?? null)) > MAX ||
        Number(req.headers['content-length']) > MAX
      )
        return bad(res, 413, cfg.what + ' too large');
      if (
        !body ||
        typeof body !== 'object' ||
        !Number.isInteger(body.rev) ||
        body.rev < 0 ||
        !cfg.valid(body)
      )
        return bad(res, 400, 'body must be ' + cfg.shape);
      const cur = await read(PATH);
      if (cur.rev !== body.rev) return res.status(409).json(pub(cur));
      const next = { rev: cur.rev + 1, ...fields(body) };
      try {
        await b.put(PATH, JSON.stringify(next), {
          access: 'private',
          contentType: 'application/json',
          allowOverwrite: true,
          addRandomSuffix: false,
          cacheControlMaxAge: 60,
          ...(cur.etag ? { ifMatch: cur.etag } : {}),
        });
      } catch (e) {
        if (e instanceof b.BlobPreconditionFailedError)
          return res.status(409).json(pub(await read(PATH)));
        throw e;
      }
      return res.status(200).json(next);
    } catch (e) {
      if (
        e instanceof b.BlobStoreNotFoundError ||
        /no blob credentials|no read-write token/i.test(String(e && e.message))
      )
        return bad(res, 503, NOT_CONFIGURED);
      return bad(res, 500, 'Unexpected storage error');
    }
  };
}

export default createHandler(blob);
