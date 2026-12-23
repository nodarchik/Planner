// Vercel function: photos of pinned notes. Private Blob "photos/<pin id>/<16 hex>.jpg" (another apartment, ?p=<id>: "photos/<id>/<pin id>/..."): PUT ?id=<pin id> (JPEG body) returns {key}, GET / DELETE ?key=. Same store and password rules as api/history.js: with CHAT_PASSWORD set every method needs x-chat-password; in production without it the photos are off.
import * as blob from '@vercel/blob';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { projectOf, query } from './plan.js';
import { DEFAULT_ID } from '../src/plan/project.js';

const MAX = 1.5 * 1024 * 1024,
  ID = /^pin-[a-z0-9-]{1,40}$/,
  KEY = /^pin-[a-z0-9-]{1,40}\/[a-f0-9]{16}\.jpg$/,
  NOT_CONFIGURED = 'storage not configured';
const bad = (res, code, error) => res.status(code).json({ error });
const sha = (v) =>
    createHash('sha256')
      .update(String(v ?? ''))
      .digest(),
  pwOk = (h) => timingSafeEqual(sha(h), sha(process.env.CHAT_PASSWORD));
// the raw body, stopped at MAX + 1 bytes (no body parser: the type is image/jpeg)
async function readBody(req) {
  if (typeof req[Symbol.asyncIterator] !== 'function') {
    const b = typeof req.body === 'string' ? Buffer.from(req.body, 'latin1') : req.body;
    return Buffer.isBuffer(b) ? (b.length <= MAX ? b : null) : Buffer.alloc(0);
  }
  const parts = [];
  let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > MAX) return null;
    parts.push(c);
  }
  return Buffer.concat(parts);
}

export function createHandler(b) {
  return async function handler(req, res) {
    res.setHeader?.('cache-control', 'no-store');
    res.setHeader?.('x-content-type-options', 'nosniff');
    res.setHeader?.('x-frame-options', 'DENY');
    res.setHeader?.('referrer-policy', 'strict-origin-when-cross-origin');
    if (!['GET', 'PUT', 'DELETE'].includes(req.method))
      return bad(res, 405, 'GET, PUT or DELETE only');
    if (process.env.VERCEL_ENV === 'production' && !process.env.CHAT_PASSWORD)
      return bad(
        res,
        503,
        'Photos are off until CHAT_PASSWORD is set in the Vercel project; set it and redeploy.',
      );
    if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID)
      return bad(res, 503, NOT_CONFIGURED);
    if (
      req.method !== 'GET' &&
      !process.env.CHAT_PASSWORD &&
      process.env.VERCEL_ENV &&
      process.env.VERCEL_ENV !== 'development'
    )
      return bad(res, 503, 'Photos need CHAT_PASSWORD set (password not set): uploads are off.');
    try {
      if (process.env.CHAT_PASSWORD && !pwOk(req.headers['x-chat-password']))
        return bad(res, 401, 'password required');
      const q = query(req),
        p = projectOf(req);
      if (!p) return bad(res, 400, 'invalid apartment id');
      const dir = p === DEFAULT_ID ? 'photos/' : `photos/${p}/`;
      if (req.method === 'PUT') {
        if (typeof q.id !== 'string' || !ID.test(q.id)) return bad(res, 400, 'invalid pin id');
        if (Number(req.headers['content-length']) > MAX) return bad(res, 413, 'photo too large');
        const body = await readBody(req);
        if (!body) return bad(res, 413, 'photo too large');
        if (body.length < 3 || body[0] !== 0xff || body[1] !== 0xd8 || body[2] !== 0xff)
          return bad(res, 415, 'JPEG only');
        const key = `${dir}${q.id}/${randomBytes(8).toString('hex')}.jpg`;
        await b.put(key, body, {
          access: 'private',
          contentType: 'image/jpeg',
          addRandomSuffix: false,
          allowOverwrite: false,
        });
        return res.status(200).json({ key });
      }
      if (typeof q.key !== 'string' || !q.key.startsWith(dir) || !KEY.test(q.key.slice(dir.length)))
        return bad(res, 400, 'invalid key');
      if (req.method === 'DELETE') {
        await b.del(q.key);
        return res.status(200).json({ ok: true });
      }
      const r = await b.get(q.key, { access: 'private', useCache: false });
      if (!r || r.statusCode !== 200) return bad(res, 404, 'no such photo');
      res.setHeader?.('content-type', 'image/jpeg');
      res.setHeader?.('cache-control', 'private, max-age=31536000, immutable');
      return res.status(200).send(Buffer.from(await new Response(r.stream).arrayBuffer()));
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
