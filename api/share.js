// Vercel function: the client link of one apartment (?p=<id>, none = palace1). With the password, POST makes a new token (the old one stops working) and returns it once, DELETE revokes it. Only the hash is stored, in the private Blob "share/<id>.json".
import * as blob from '@vercel/blob';
import { randomBytes } from 'node:crypto';
import { allowed, locked, offMessage, sha, sharePath } from './_auth.js';
import { projectOf } from './plan.js';

const bad = (res, code, error) => res.status(code).json({ error });
const NOT_CONFIGURED = 'storage not configured';

export function createHandler(b) {
  return async function handler(req, res) {
    res.setHeader?.('cache-control', 'no-store');
    res.setHeader?.('x-content-type-options', 'nosniff');
    res.setHeader?.('x-frame-options', 'DENY');
    res.setHeader?.('referrer-policy', 'strict-origin-when-cross-origin');
    if (req.method !== 'POST' && req.method !== 'DELETE')
      return bad(res, 405, 'POST or DELETE only');
    if (locked()) return bad(res, 503, offMessage('Client links are'));
    if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID)
      return bad(res, 503, NOT_CONFIGURED);
    try {
      if (!(await allowed(req))) return bad(res, 401, 'password required');
      const p = projectOf(req);
      if (!p) return bad(res, 400, 'invalid apartment id');
      if (req.method === 'DELETE') {
        await b.del(sharePath(p));
        return res.status(200).json({ ok: true });
      }
      const token = randomBytes(32).toString('base64url');
      await b.put(sharePath(p), JSON.stringify({ hash: sha(token).toString('hex') }), {
        access: 'private',
        contentType: 'application/json',
        allowOverwrite: true,
        addRandomSuffix: false,
        cacheControlMaxAge: 60,
      });
      return res.status(200).json({ token });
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
