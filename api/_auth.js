// Password and environment checks shared by the functions (the leading _ keeps this file from being a route).
import { createHash, timingSafeEqual } from 'node:crypto';

export const sha = (v) =>
  createHash('sha256')
    .update(String(v ?? ''))
    .digest();
// only an explicit VERCEL_ENV=development is local; anything else, a missing value too, is deployed
export const deployed = () => process.env.VERCEL_ENV !== 'development';
export const MIN_PASSWORD = 12;
// deployed without a password, or with a short one: every function refuses with 503
export const locked = () => deployed() && (process.env.CHAT_PASSWORD || '').length < MIN_PASSWORD;
export const offMessage = (what) =>
  process.env.CHAT_PASSWORD
    ? `${what} off because CHAT_PASSWORD is too short for a deployed site: set one of at least ${MIN_PASSWORD} characters in the Vercel project and redeploy.`
    : `${what} off until CHAT_PASSWORD is set in the Vercel project; set it and redeploy.`;
export const sharePath = (p) => `share/${p}.json`;
// is this the share token of that apartment (only its hash is stored)
async function shareOk(b, token, p) {
  if (typeof token !== 'string' || !token || !p) return false;
  const r = await b.get(sharePath(p), { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) return false;
  const { hash } = JSON.parse(await new Response(r.stream).text());
  return /^[a-f0-9]{64}$/.test(hash) && timingSafeEqual(sha(token), Buffer.from(hash, 'hex'));
}
// who may do this: the password, or for a read the share token of apartment p (given with the blob module b). A request that brings only a token is never treated as open.
export async function allowed(req, { b, p } = {}) {
  const token = req.headers?.['x-share-token'];
  if (token !== undefined && req.headers['x-chat-password'] === undefined)
    return req.method === 'GET' && !!b && (await shareOk(b, token, p));
  return passwordOk(req);
}
// no password set (local only, see locked) = open
const passwordOk = (req) =>
  !process.env.CHAT_PASSWORD ||
  timingSafeEqual(sha(req.headers?.['x-chat-password']), sha(process.env.CHAT_PASSWORD));
