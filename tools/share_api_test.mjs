// Client links: api/share.js and what a share token may do on every function, with a stubbed Blob module (no storage, no Claude API).
import { createHandler as shareHandler } from '../api/share.js';
import { createHandler as planHandler } from '../api/plan.js';
import { createHandler as photoHandler } from '../api/photo.js';
import { createHandler as chatHandler } from '../api/chat.js';
import { HISTORY } from '../api/history.js';
import { PROJECTS } from '../api/project.js';

process.env.VERCEL_ENV = 'development'; // local unless a case says otherwise

let fails = 0;
const check = (name, ok, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? ' — ' + extra : ''));
  if (!ok) fails++;
};
const blobs = new Map();
const b = {
  async get(p) {
    return blobs.has(p)
      ? { statusCode: 200, stream: new Response(blobs.get(p)).body, blob: { etag: '"e"' } }
      : null;
  },
  async put(p, body) {
    blobs.set(p, body);
    return { etag: '"e"' };
  },
  async del(p) {
    blobs.delete(p);
  },
  BlobPreconditionFailedError: class extends Error {},
  BlobStoreNotFoundError: class extends Error {},
};
const call = async (handler, method, { query = {}, headers = {}, body } = {}) => {
  const out = { headers: {} };
  await handler(
    { method, query, headers, body },
    {
      setHeader(k, v) {
        out.headers[k] = v;
      },
      status(c) {
        out.code = c;
        return this;
      },
      json(j) {
        out.json = j;
        return this;
      },
      send() {
        return this;
      },
    },
  );
  return out;
};
const share = shareHandler(b),
  plan = planHandler(b),
  history = planHandler(b, HISTORY),
  photo = photoHandler(b),
  chat = chatHandler(() => {
    throw new Error('no client call expected');
  });
const logged = [];
for (const k of ['log', 'warn', 'error']) {
  const real = console[k].bind(console);
  console[k] = (...a) => {
    if (!String(a[0]).startsWith('ok ') && !String(a[0]).startsWith('FAIL'))
      logged.push(a.join(' '));
    real(...a);
  };
}

process.env.BLOB_READ_WRITE_TOKEN = 'test';
process.env.CHAT_PASSWORD = 'test-password';
process.env.VERCEL_ENV = 'development';
const pw = { 'x-chat-password': 'test-password' },
  tok = (t) => ({ 'x-share-token': t });

let r = await call(share, 'POST');
check('POST without the password gives 401', r.code === 401 && !blobs.size);
r = await call(share, 'POST', { headers: { 'x-chat-password': 'no' } });
check('POST with a wrong password gives 401', r.code === 401 && !blobs.size);
r = await call(share, 'GET', { headers: pw });
check('GET gives 405', r.code === 405);
r = await call(share, 'POST', { headers: pw, query: { p: '../x' } });
check('invalid apartment id gives 400', r.code === 400 && !blobs.size);
r = await call(share, 'POST', { headers: pw, query: { p: 'demo' } });
const token = r.json.token;
check(
  'POST returns a token of at least 32 bytes',
  r.code === 200 && Buffer.from(token, 'base64url').length >= 32,
);
const stored = blobs.get('share/demo.json');
check(
  'only the hash is stored',
  !!stored && !stored.includes(token) && /^\{"hash":"[a-f0-9]{64}"\}$/.test(stored),
);

r = await call(plan, 'GET', { query: { p: 'demo' }, headers: tok(token) });
check('token reads the plan of its apartment', r.code === 200 && r.json.rev === 0);
r = await call(plan, 'GET', { headers: tok(token) });
check('token for another apartment: plan GET gives 401', r.code === 401);
r = await call(plan, 'GET', { query: { p: 'demo' }, headers: tok(token + 'x') });
check('wrong token gives 401', r.code === 401);
r = await call(plan, 'GET', { query: { p: 'demo' }, headers: tok('') });
check('empty token gives 401', r.code === 401);
r = await call(plan, 'PUT', {
  query: { p: 'demo' },
  headers: tok(token),
  body: { rev: 0, patch: {} },
});
check('plan PUT with only a token gives 401', r.code === 401 && !blobs.has('plan/demo.json'));
r = await call(history, 'GET', { query: { p: 'demo' }, headers: tok(token) });
check('token cannot read chats', r.code === 401);
r = await call(history, 'PUT', {
  query: { p: 'demo' },
  headers: tok(token),
  body: { rev: 0, data: null },
});
check('token cannot write chats', r.code === 401);
r = await call(share, 'POST', { query: { p: 'demo' }, headers: tok(token) });
check('token cannot make a new link', r.code === 401 && blobs.get('share/demo.json') === stored);
r = await call(share, 'DELETE', { query: { p: 'demo' }, headers: tok(token) });
check('token cannot revoke the link', r.code === 401 && blobs.has('share/demo.json'));
r = await call(chat, 'POST', {
  headers: tok(token),
  body: { messages: [{ role: 'user', content: 'x' }] },
});
check('token cannot use the assistant', r.code === 401);

const key = 'photos/demo/pin-1/0123456789abcdef.jpg';
blobs.set(key, 'jpg');
blobs.set('photos/pin-1/0123456789abcdef.jpg', 'jpg');
r = await call(photo, 'GET', { query: { p: 'demo', key }, headers: tok(token) });
check('token reads a photo of its apartment', r.code === 200);
r = await call(photo, 'GET', {
  query: { key: 'photos/pin-1/0123456789abcdef.jpg' },
  headers: tok(token),
});
check('token for another apartment: photo GET gives 401', r.code === 401);
r = await call(photo, 'GET', {
  query: { p: 'demo', key: 'photos/pin-1/0123456789abcdef.jpg' },
  headers: tok(token),
});
check('token cannot reach another folder', r.code === 400);
r = await call(photo, 'DELETE', { query: { p: 'demo', key }, headers: tok(token) });
check('photo DELETE with only a token gives 401', r.code === 401 && blobs.has(key));
r = await call(photo, 'PUT', {
  query: { p: 'demo', id: 'pin-1' },
  headers: tok(token),
  body: Buffer.from([0xff, 0xd8, 0xff]),
});
check('photo PUT with only a token gives 401', r.code === 401);

const project = planHandler(b, PROJECTS),
  data = { meta: { name: 'Flat' }, rooms: [], walls: [], items: [] };
r = await call(project, 'PUT', { query: { p: 'flat-7' }, headers: pw, body: { rev: 0, data } });
check(
  'project: PUT with the password stores it',
  r.code === 200 && blobs.has('projects/flat-7.json'),
);
r = await call(project, 'PUT', { query: { p: 'flat-7' }, headers: pw, body: { rev: 0, data } });
check('project: a stale rev gives 409', r.code === 409 && r.json.rev === 1);
r = await call(project, 'GET', { query: { p: 'flat-7' } });
check('project: GET without a password gives 401', r.code === 401);
r = await call(project, 'GET', { query: { p: 'flat-7' }, headers: { 'x-chat-password': 'no' } });
check('project: a wrong password gives 401', r.code === 401);
r = await call(project, 'GET', { query: { p: 'flat-7' }, headers: tok(token) });
check('project: a token of another apartment gives 401', r.code === 401);
r = await call(share, 'POST', { query: { p: 'flat-7' }, headers: pw });
const own = r.json.token;
r = await call(project, 'GET', { query: { p: 'flat-7' }, headers: tok(own) });
check('project: its own token reads it', r.code === 200 && r.json.data.meta.name === 'Flat');
r = await call(project, 'PUT', {
  query: { p: 'flat-7' },
  headers: tok(own),
  body: { rev: 1, data },
});
check('project: PUT with only a token gives 401', r.code === 401);
await call(share, 'DELETE', { query: { p: 'flat-7' }, headers: pw });
r = await call(project, 'GET', { query: { p: 'flat-7' }, headers: tok(own) });
check('project: a revoked token gives 401', r.code === 401);
r = await call(project, 'GET', { query: { p: 'none' }, headers: pw });
check('project: unknown id is empty', r.code === 200 && r.json.data === null);
for (const query of [{}, { p: 'palace1' }, { p: 'demo' }, { p: '../x' }]) {
  r = await call(project, 'PUT', { query, headers: pw, body: { rev: 0, data } });
  check(`project: ${JSON.stringify(query)} is refused`, r.code === 400);
}
check(
  'project: only one plan was stored',
  [...blobs.keys()].filter((k) => k.startsWith('projects/')).length === 1,
);
// a deployment that ships only demo: palace1 is stored privately under its own id
process.env.PLANS = 'demo';
r = await call(project, 'PUT', { query: { p: 'palace1' }, headers: pw, body: { rev: 0, data } });
check(
  'project: PLANS=demo stores palace1 under its own id',
  r.code === 200 && blobs.has('projects/palace1.json'),
);
r = await call(project, 'GET', { query: { p: 'palace1' }, headers: pw });
check('project: PLANS=demo reads palace1 back', r.code === 200 && r.json.data !== null);
r = await call(project, 'PUT', { query: { p: 'demo' }, headers: pw, body: { rev: 0, data } });
check('project: PLANS=demo still refuses demo', r.code === 400);
delete process.env.PLANS;
blobs.delete('projects/palace1.json');
r = await call(project, 'PUT', {
  query: { p: 'flat-7' },
  headers: pw,
  body: { rev: 1, data: { meta: {} } },
});
check('project: data that is not a plan gives 400', r.code === 400);
process.env.VERCEL_ENV = 'preview';
delete process.env.CHAT_PASSWORD;
for (const method of ['GET', 'PUT']) {
  r = await call(project, method, {
    query: { p: 'flat-7' },
    headers: tok(own),
    body: { rev: 1, data },
  });
  check(`project: deployed without CHAT_PASSWORD, ${method} gives 503`, r.code === 503);
}
process.env.VERCEL_ENV = 'development';
process.env.CHAT_PASSWORD = 'test-password';

// no password (local dev): a token is still checked, and still cannot write
delete process.env.CHAT_PASSWORD;
r = await call(plan, 'PUT', {
  query: { p: 'demo' },
  headers: tok(token),
  body: { rev: 0, patch: {} },
});
check('local without password: a token alone still cannot write', r.code === 401);
r = await call(plan, 'GET', { query: { p: 'demo' }, headers: tok('bad') });
check('local without password: a wrong token is refused', r.code === 401);
process.env.CHAT_PASSWORD = 'test-password';

r = await call(share, 'POST', { query: { p: 'demo' }, headers: pw });
const token2 = r.json.token;
check('a new link replaces the old one', r.code === 200 && token2 !== token);
r = await call(plan, 'GET', { query: { p: 'demo' }, headers: tok(token) });
check('the old token is refused', r.code === 401);
r = await call(plan, 'GET', { query: { p: 'demo' }, headers: tok(token2) });
check('the new token works', r.code === 200);
r = await call(share, 'DELETE', { query: { p: 'demo' }, headers: pw });
check('DELETE revokes', r.code === 200 && !blobs.has('share/demo.json'));
r = await call(plan, 'GET', { query: { p: 'demo' }, headers: tok(token2) });
check('revoked token: plan GET gives 401', r.code === 401);
r = await call(photo, 'GET', { query: { p: 'demo', key }, headers: tok(token2) });
check('revoked token: photo GET gives 401', r.code === 401);

// a write for a made-up id without the password creates nothing on a deployed environment
process.env.VERCEL_ENV = 'production';
const before = blobs.size;
for (const [env, code] of [
  ['set', 401],
  ['unset', 503],
]) {
  if (env === 'unset') delete process.env.CHAT_PASSWORD;
  else process.env.CHAT_PASSWORD = 'test-password';
  for (const [name, h, method] of [
    ['plan PUT', plan, 'PUT'],
    ['history PUT', history, 'PUT'],
    ['photo PUT', photo, 'PUT'],
    ['project PUT', project, 'PUT'],
    ['share POST', share, 'POST'],
  ]) {
    r = await call(h, method, {
      query: { p: 'made-up', key },
      body: { rev: 0, patch: {}, data },
    });
    check(
      `made-up id, password ${env}: ${name} gives ${code} and stores nothing`,
      r.code === code && blobs.size === before,
      String(r.code),
    );
  }
}
process.env.CHAT_PASSWORD = 'test-password';
process.env.VERCEL_ENV = 'development';

// deployed without CHAT_PASSWORD: everything is refused, token or not
r = await call(share, 'POST', { query: { p: 'demo' }, headers: pw });
const token3 = r.json.token;
delete process.env.CHAT_PASSWORD;
for (const env of ['production', 'preview']) {
  process.env.VERCEL_ENV = env;
  for (const [name, h, method] of [
    ['share POST', share, 'POST'],
    ['share DELETE', share, 'DELETE'],
    ['plan GET', plan, 'GET'],
    ['photo GET', photo, 'GET'],
  ]) {
    r = await call(h, method, { query: { p: 'demo', key }, headers: tok(token3) });
    check(
      `${env} without CHAT_PASSWORD: ${name} gives 503`,
      r.code === 503 && /CHAT_PASSWORD/.test(r.json.error),
    );
  }
}
process.env.VERCEL_ENV = 'development';
check(
  'no token in any log line',
  !logged.some((l) => [token, token2, token3].some((t) => l.includes(t))),
);
process.exitCode = fails ? 1 : 0;
