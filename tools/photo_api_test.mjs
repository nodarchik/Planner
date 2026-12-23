// Unit check of api/photo.js with a stubbed @vercel/blob (no store, no network). Usage: node tools/photo_api_test.mjs  (exit 1 on failure)
import { Readable } from 'node:stream';
import { createHandler } from '../api/photo.js';

process.env.VERCEL_ENV = 'development'; // local unless a case says otherwise

class BlobStoreNotFoundError extends Error {}
let fails = 0;
const check = (name, ok, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra === '' ? '' : ' — ' + extra));
  if (!ok) fails++;
};
const store = new Map(),
  puts = [],
  dels = [];
let throwOnPut = null;
const stub = {
  BlobStoreNotFoundError,
  async put(path, body, o) {
    if (throwOnPut) throw throwOnPut;
    if (o.access !== 'private' || o.allowOverwrite || o.contentType !== 'image/jpeg')
      throw new Error('bad options');
    puts.push(path);
    store.set(path, body);
    return {};
  },
  async get(path) {
    return store.has(path) ? { statusCode: 200, stream: new Response(store.get(path)).body } : null;
  },
  async del(path) {
    dels.push(path);
    store.delete(path);
  },
};
const handler = createHandler(stub);
const k2Of = (all) => all.find((p) => /^photos\/pin-/.test(p) && store.has(p));
const jpeg = (n = 1000) =>
  Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n, 7)]);
const call = async (method, query = {}, body = null, headers = {}) => {
  const out = { headers: {} },
    req = body === null ? Readable.from([]) : Readable.from([body]);
  Object.assign(req, { method, query, headers });
  await handler(req, {
    setHeader(k, v) {
      out.headers[k.toLowerCase()] = v;
    },
    status(c) {
      out.code = c;
      return this;
    },
    json(j) {
      out.json = j;
      return this;
    },
    send(b) {
      out.body = b;
      return this;
    },
  });
  return out;
};

process.env.BLOB_READ_WRITE_TOKEN = 'test';
const KEY = /^photos\/pin-3\/[a-f0-9]{16}\.jpg$/;
let r = await call('PUT', { id: 'pin-3' }, jpeg());
check('PUT returns a key of the right shape', r.code === 200 && KEY.test(r.json.key), r.json?.key);
const key = r.json.key;
check('PUT stored the bytes under that key', puts[0] === key && store.get(key).length === 1004);
r = await call('PUT', { id: 'pin-3' }, jpeg());
check('two uploads get different keys', r.code === 200 && r.json.key !== key);
r = await call('GET', { key });
check(
  'GET returns the bytes with the private cache header',
  r.code === 200 &&
    Buffer.compare(r.body, jpeg()) === 0 &&
    r.headers['cache-control'] === 'private, max-age=31536000, immutable' &&
    r.headers['content-type'] === 'image/jpeg',
);
r = await call('GET', { key: 'photos/pin-3/0123456789abcdef.jpg' });
check('GET of a missing photo gives 404', r.code === 404);
for (const id of [
  undefined,
  '',
  'chair-1',
  'pin-',
  'pin-A',
  '../x',
  'pin-1/../x',
  'pin-' + 'a'.repeat(41),
  ['pin-1', 'pin-2'],
]) {
  r = await call('PUT', { id }, jpeg());
  check('PUT with bad id ' + JSON.stringify(id) + ' gives 400', r.code === 400);
}
for (const k of [
  'photos/pin-1/../../plan/palace1.json',
  'photos/pin-1/0123456789abcdef.png',
  'photos/pin-1/0123456789abcde.jpg',
  'photos/pin-1/0123456789ABCDEF.jpg',
  'plan/palace1.json',
  '/photos/pin-1/0123456789abcdef.jpg',
  'photos/pin-1/0123456789abcdef.jpg/../x.jpg',
  'photos/pin-1//0123456789abcdef.jpg',
  undefined,
]) {
  const g = await call('GET', { key: k }),
    d = await call('DELETE', { key: k });
  check(
    'GET and DELETE with bad key ' + JSON.stringify(k) + ' give 400',
    g.code === 400 && d.code === 400,
  );
}
r = await call('PUT', { id: 'pin-3' }, Buffer.from('<html>not a jpeg</html>'));
check('non-JPEG body gives 415', r.code === 415);
r = await call('PUT', { id: 'pin-3' }, Buffer.from([0xff, 0xd8]));
check('too short body gives 415', r.code === 415);
r = await call('PUT', { id: 'pin-3' }, jpeg(1.5 * 1024 * 1024));
check('over 1.5 MB gives 413', r.code === 413);
r = await call('PUT', { id: 'pin-3' }, jpeg(10), { 'content-length': String(2 * 1024 * 1024) });
check('content-length over 1.5 MB gives 413', r.code === 413);
r = await call('PUT', { id: 'pin-3' }, jpeg(1.5 * 1024 * 1024 - 4));
check('exactly 1.5 MB is accepted', r.code === 200);
check(
  'nothing outside photos/ was written',
  puts.every((p) => KEY.test(p)),
);
r = await call('POST', {}, jpeg());
check('POST gives 405', r.code === 405);
r = await call('DELETE', { key });
check('DELETE removes that photo', r.code === 200 && dels[0] === key && !store.has(key));

process.env.CHAT_PASSWORD = 'test-password';
const n0 = puts.length;
r = await call('PUT', { id: 'pin-3' }, jpeg());
check('PUT needs the password when set', r.code === 401 && puts.length === n0);
const k2 = puts.at(-1);
r = await call('GET', { key: k2 });
check('GET needs the password when set', r.code === 401);
r = await call('DELETE', { key: k2 });
check('DELETE needs the password when set', r.code === 401 && store.has(k2));
const pw = { 'x-chat-password': 'test-password' };
r = await call('PUT', { id: 'pin-3' }, jpeg(), pw);
check('PUT with the password works', r.code === 200);
r = await call('GET', { key: r.json.key }, null, pw);
check('GET with the password works', r.code === 200);
r = await call('DELETE', { key: k2 }, null, pw);
check('DELETE with the password works', r.code === 200);
r = await call('GET', { key: k2 }, null, { 'x-chat-password': 'p' });
check('wrong password of another length gives 401', r.code === 401);

delete process.env.CHAT_PASSWORD;
process.env.VERCEL_ENV = 'production';
r = await call('PUT', { id: 'pin-3' }, jpeg());
check(
  'production without CHAT_PASSWORD gives 503',
  r.code === 503 && /CHAT_PASSWORD/.test(r.json.error),
);
r = await call('GET', { key });
check('production without CHAT_PASSWORD: GET gives 503', r.code === 503);
process.env.VERCEL_ENV = 'development';

// attack cases
r = await call('GET', { key: 'photos/pin-1/0123456789abcdef.jpg\n' });
check('key with a newline suffix gives 400', r.code === 400);
r = await call('PUT', { id: 'pin-1%2f..%2fplan' }, jpeg());
check('id with %2f gives 400', r.code === 400);
r = await call('PUT', { id: 'pin-1\n' }, jpeg());
check('id with a newline gives 400', r.code === 400);
{
  const n0 = puts.length;
  r = await call('PUT', { id: 'pin-3' }, jpeg(2 * 1024 * 1024), { 'content-length': '500' });
  check(
    'lying content-length with a big streamed body gives 413',
    r.code === 413 && puts.length === n0,
  );
  const out = {};
  await handler(
    { method: 'PUT', query: { id: 'pin-3' }, headers: {}, body: jpeg(2 * 1024 * 1024) },
    {
      setHeader() {},
      status(c) {
        out.code = c;
        return this;
      },
      json() {
        return this;
      },
    },
  );
  check('pre-parsed oversize Buffer body gives 413', out.code === 413 && puts.length === n0);
  out.code = 0;
  await handler(
    { method: 'PUT', query: { id: 'pin-3' }, headers: {}, body: 'x'.repeat(2 * 1024 * 1024) },
    {
      setHeader() {},
      status(c) {
        out.code = c;
        return this;
      },
      json() {
        return this;
      },
    },
  );
  check('pre-parsed oversize string body gives 413', out.code === 413 && puts.length === n0);
}
r = await call('PUT', { id: ['pin-1', 'pin-2'] }, jpeg());
check('repeated id parameter gives 400', r.code === 400);
r = await call('GET', { key: [key, key] });
check('repeated key parameter gives 400', r.code === 400);

// no password on a deployed environment: everything is refused
process.env.VERCEL_ENV = 'preview';
{
  const n0 = puts.length;
  r = await call('PUT', { id: 'pin-3' }, jpeg());
  check(
    'preview without CHAT_PASSWORD: PUT gives 503 naming the password',
    r.code === 503 && /CHAT_PASSWORD/.test(r.json.error) && puts.length === n0,
  );
  r = await call('DELETE', { key });
  check('preview without CHAT_PASSWORD: DELETE gives 503', r.code === 503);
  r = await call('GET', { key: puts.at(-1) });
  check('preview without CHAT_PASSWORD: GET gives 503', r.code === 503);
  process.env.CHAT_PASSWORD = 'test-password';
  r = await call('PUT', { id: 'pin-3' }, jpeg(), { 'x-chat-password': 'test-password' });
  check('preview with CHAT_PASSWORD: PUT works', r.code === 200);
  delete process.env.CHAT_PASSWORD;
}
process.env.VERCEL_ENV = 'development';

throwOnPut = new BlobStoreNotFoundError();
r = await call('PUT', { id: 'pin-3' }, jpeg());
check('missing store gives 503', r.code === 503 && r.json.error === 'storage not configured');
throwOnPut = new Error('boom');
r = await call('PUT', { id: 'pin-3' }, jpeg());
check('other storage errors give 500', r.code === 500);
throwOnPut = null;
delete process.env.BLOB_READ_WRITE_TOKEN;
r = await call('PUT', { id: 'pin-3' }, jpeg());
check(
  'no token or store id gives 503',
  r.code === 503 && r.json.error === 'storage not configured',
);
delete process.env.CHAT_PASSWORD;
process.env.VERCEL_ENV = 'development';
process.env.BLOB_READ_WRITE_TOKEN = 'test';
// per apartment: its own folder, and no reading another apartment's photos
r = await call('PUT', { id: 'pin-3', p: 'demo' }, jpeg());
const dk = r.json.key;
check(
  'PUT for another apartment uses its folder',
  /^photos\/demo\/pin-3\/[a-f0-9]{16}\.jpg$/.test(dk),
);
r = await call('GET', { key: dk, p: 'demo' });
check('GET with the same apartment returns it', r.code === 200);
r = await call('GET', { key: dk });
check('palace1 cannot read it', r.code === 400);
r = await call('GET', { key: k2Of(puts), p: 'demo' });
check('another apartment cannot read a palace1 photo', r.code === 400);
r = await call('PUT', { id: 'pin-3', p: '../x' }, jpeg());
check('invalid apartment id gives 400', r.code === 400);
r = await call('DELETE', { key: dk, p: 'demo' });
check('DELETE for that apartment removes it', r.code === 200 && !store.has(dk));
process.exitCode = fails ? 1 : 0;
