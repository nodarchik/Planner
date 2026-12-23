// Vercel function: the shared assistant chats. One private Blob per chat, "chat/<id>.json" = {rev, data} (?id=, id "main" or none = "chat/palace1.json"), plus "chat/index.json" (?index=1) = the chat list; another apartment (?p=<id>) keeps its own under "chat/<id>/"; same rev and storage rules as api/plan.js; with CHAT_PASSWORD set, GET needs it too (the history is private).
import * as blob from '@vercel/blob';
import { createHandler, projectOf, query } from './plan.js';
import { DEFAULT_ID } from '../src/plan/project.js';

const ID = /^[a-z0-9-]{8,40}$/;
export const chatPath = (req) => {
  const q = query(req),
    p = projectOf(req),
    id = q.id === undefined ? 'main' : q.id;
  if (!p) return null;
  const dir = p === DEFAULT_ID ? 'chat' : `chat/${p}`;
  if (q.index !== undefined) return q.index === '1' ? `${dir}/index.json` : null;
  return id === 'main'
    ? `${dir}/${p === DEFAULT_ID ? 'palace1' : 'main'}.json`
    : typeof id === 'string' && ID.test(id)
      ? `${dir}/${id}.json`
      : null;
};
export const HISTORY = {
  pathFor: chatPath,
  max: 2 * 1024 * 1024,
  keys: ['data'],
  what: 'history',
  off: 'Saved chats are',
  protectGet: true,
  shape: '{rev, data}',
  valid: (b) => b.data === null || (typeof b.data === 'object' && !Array.isArray(b.data)),
};

export default createHandler(blob, HISTORY);
