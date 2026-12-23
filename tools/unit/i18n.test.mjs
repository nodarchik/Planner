// every interface text has a Georgian entry with the same placeholders, and no entry is unused
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ka from '../../src/i18n/ka.js';
import { pickLang, t, useDict } from '../../src/i18n.js';

const root = new URL('../../', import.meta.url),
  read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
const sources = fs
  .readdirSync(new URL('src', root), { recursive: true })
  .filter((f) => f.endsWith('.js') && !f.startsWith('i18n/'))
  .map((f) => read(`src/${f}`));
// texts given to t() or msg() as literals
const CALL = /(?<![\w.$])(?:t|msg)\(\s*('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`[^`$\\]*`)/g;
const used = new Set(sources.flatMap((s) => [...s.matchAll(CALL)].map((m) => eval(m[1]))));

// the texts of index.html; a unit, a brand or a value needs no entry
const SAME = /^(KA|EN|W A S D|18 mm|24 mm|35 mm|50 mm|f\/[\d.]+|Palace 1.*|[^A-Za-z]*)$/;
const html = read('index.html')
  .replace(/<!--[\s\S]*?-->|<(script|style)[\s\S]*?<\/\1>/g, '')
  .replace(/<select id="view"[\s\S]*?<\/select>/, (s) => s.replace(/<option[\s\S]*<\/option>/, ''))
  .replace(/(id="sunInfo">)[^<]*/, '$1')
  .replace(/<td>[^<]*<\/td>/g, '');
const decode = (s) => s.replace(/&amp;/g, '&').trim();
const page = [
  ...[...html.matchAll(/>([^<]+)</g)].map((m) => decode(m[1])),
  ...[...html.matchAll(/\s(?:title|aria-label|placeholder|alt)="([^"]*)"/g)].map((m) =>
    decode(m[1]),
  ),
].filter((s) => !SAME.test(s));

const holes = (s) => (s.match(/\{\d\}/g) || []).sort().join();

test('every t() and msg() text has a Georgian entry', () => {
  assert.deepEqual(
    [...used].filter((k) => !Object.hasOwn(ka, k)),
    [],
  );
});
test('every text of index.html has a Georgian entry', () => {
  assert.deepEqual(
    [...new Set(page)].filter((k) => !Object.hasOwn(ka, k)),
    [],
  );
});
test('entries keep their placeholders and are all used', () => {
  assert.deepEqual(
    Object.entries(ka).filter(([k, v]) => !v || holes(k) !== holes(v)),
    [],
  );
  const known = new Set([...used, ...page]);
  assert.deepEqual(
    Object.keys(ka).filter((k) => !known.has(k) && !k.startsWith('note:')),
    [],
  );
});
test('a saved choice wins over the link, then the browser; missing entries stay English', () => {
  assert.equal(pickLang('en', 'ka', 'ka-GE'), 'en');
  assert.equal(pickLang(null, 'ka', 'en-US'), 'ka');
  assert.equal(pickLang(null, null, 'ka-GE'), 'ka');
  assert.equal(pickLang(null, 'xx', 'ru'), 'en');
  useDict('ka', { 'a {0}': 'ბ {0}' });
  assert.equal(t('a {0}', 2), 'ბ 2');
  assert.equal(t('light:Wall'), 'Wall');
  useDict('en', {});
});
