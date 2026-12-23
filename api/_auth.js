// Password and environment checks shared by the functions (the leading _ keeps this file from being a route).
import { createHash, timingSafeEqual } from 'node:crypto';

export const sha = (v) =>
  createHash('sha256')
    .update(String(v ?? ''))
    .digest();
// a deployed environment (production, preview); local dev is not one
export const deployed = () => !!process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'development';
// deployed without a password: every function refuses with 503
export const locked = () => deployed() && !process.env.CHAT_PASSWORD;
export const offMessage = (what) =>
  `${what} off until CHAT_PASSWORD is set in the Vercel project; set it and redeploy.`;
// no password set (local only, see locked) = open
export const passwordOk = (req) =>
  !process.env.CHAT_PASSWORD ||
  timingSafeEqual(sha(req.headers?.['x-chat-password']), sha(process.env.CHAT_PASSWORD));
