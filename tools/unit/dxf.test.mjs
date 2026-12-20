import test from 'node:test';
import assert from 'node:assert/strict';
import { toDxf } from '../../src/plan/dxf.js';
import { drawing, LAYERS } from '../../src/plan/plan2d.js';
import { realPlan } from './fixtures.mjs';

// parse into groups, sections, entities [{type, g:[[code,value]]}]
function parse(txt) {
  const l = txt.split('\n'),
    groups = [];
  for (let i = 0; i + 1 < l.length; i += 2) groups.push([+l[i], l[i + 1]]);
  const sections = {};
  let cur = null,
    ent = null;
  for (const [c, v] of groups) {
    if (c === 0 && v === 'SECTION') cur = { name: null, ents: [] };
    else if (cur && cur.name === null && c === 2) ((cur.name = v), (sections[v] = cur));
    else if (c === 0 && v === 'ENDSEC') ((cur = null), (ent = null));
    else if (cur && c === 0) cur.ents.push((ent = { type: v, g: [] }));
    else if (ent) ent.g.push([c, v]);
  }
  return { groups, sections };
}
const get = (e, c) => e.g.filter(([k]) => k === c).map(([, v]) => v),
  one = (e, c) => get(e, c)[0];
const plan = realPlan(),
  dr = drawing(plan, {}),
  txt = toDxf(dr),
  { groups, sections } = parse(txt),
  ents = sections.ENTITIES.ents;

test('sections are present, closed and the file ends with EOF', () => {
  for (const s of ['HEADER', 'TABLES', 'BLOCKS', 'ENTITIES', 'OBJECTS']) assert.ok(sections[s], s);
  const n = (v) => groups.filter(([c, x]) => c === 0 && x === v).length;
  assert.equal(n('SECTION'), n('ENDSEC'));
  assert.deepEqual(groups.at(-1), [0, 'EOF']);
  assert.ok(txt.includes('$ACADVER\n1\nAC1015'));
  assert.ok(/\$INSUNITS\n70\n6\n/.test(txt));
});

test('every entity is on a known layer; counts match the drawing (dimensions exploded)', () => {
  const layers = new Set(['0', ...LAYERS]);
  for (const e of ents) assert.ok(layers.has(one(e, 8)), one(e, 8));
  const cnt = (type, layer) => ents.filter((e) => e.type === type && one(e, 8) === layer).length;
  for (const L of LAYERS) {
    const p = dr.layers[L],
      k = (t) => p.filter((x) => x.t === t).length;
    assert.equal(cnt('LINE', L), k('line') + 5 * k('dim'), L);
    assert.equal(cnt('LWPOLYLINE', L), k('poly'), L);
    assert.equal(cnt('ARC', L), k('arc'), L);
    assert.equal(cnt('TEXT', L), k('text') + k('dim'), L);
  }
});

test('coordinates are finite, handles unique, y flipped', () => {
  for (const [c, v] of groups)
    if ((c >= 10 && c <= 59) || c === 90) assert.ok(Number.isFinite(+v), `${c} ${v}`);
  const h = groups
    .filter(([c]) => c === 5)
    .map(([, v]) => v)
    .slice(1); // first one is $HANDSEED itself
  assert.equal(new Set(h).size, h.length);
  const seed = parseInt(txt.match(/\$HANDSEED\n5\n(\w+)/)[1], 16);
  assert.ok(h.every((x) => parseInt(x, 16) < seed));
  const w = dr.layers.WALLS[0],
    e = ents.find((x) => x.type === 'LWPOLYLINE'),
    ys = get(e, 20).map(Number);
  assert.deepEqual(
    ys,
    w.pts.map((q) => -q[1]),
  );
});

test('a wall piece and the entrance door keep their plan size', () => {
  // Bedroom 1 west wall, first piece: x -0.25..0, plan y -0.15..1.63 (1.78 long); DXF y is negated
  const box = (e) => {
    const xs = get(e, 10).map(Number),
      ys = get(e, 20).map(Number);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  const piece = ents
    .filter((x) => x.type === 'LWPOLYLINE' && one(x, 8) === 'WALLS')
    .map(box)
    .find(
      (b) => Math.abs(b[0] + 0.25) < 1e-3 && Math.abs(b[2]) < 1e-3 && Math.abs(b[3] - 0.15) < 1e-3,
    );
  assert.ok(piece);
  assert.ok(Math.abs(piece[3] - piece[1] - 1.78) < 1e-3, piece);
  // entrance door (south wall, 0.95): arc radius = leaf width
  const arcs = ents.filter((x) => x.type === 'ARC' && one(x, 8) === 'DOORS');
  assert.ok(arcs.some((a) => Math.abs(+one(a, 40) - 0.95) < 1e-3));
});

test('door arcs sweep the same side after the flip', () => {
  const a = dr.layers.DOORS.find((p) => p.t === 'arc'),
    i = dr.layers.DOORS.filter((p) => p.t === 'arc').indexOf(a),
    e = ents.filter((x) => x.type === 'ARC' && one(x, 8) === 'DOORS')[i],
    mid = (a.a0 + a.a1) / 2,
    s = +one(e, 50),
    t = +one(e, 51),
    span = (((t - s) % 360) + 360) % 360,
    m = (s + span / 2) * (Math.PI / 180),
    pm = (mid * Math.PI) / 180;
  // DXF midpoint direction = plan midpoint direction with y negated
  assert.ok(
    Math.abs(Math.cos(m) - Math.cos(pm)) < 1e-2 && Math.abs(Math.sin(m) + Math.sin(pm)) < 1e-2,
  );
  assert.ok(Math.abs(span - Math.abs(a.a1 - a.a0)) < 1e-2);
});

test('non-ASCII text is escaped', () => {
  assert.ok(/m\\U\+00B2/.test(txt));
  assert.ok([...txt].every((c) => c.charCodeAt(0) < 128));
});

test('hostile text cannot break the group pairs; CIRCLE and NOTES entities are written', () => {
  const layers = Object.fromEntries([...LAYERS, 'NOTES'].map((k) => [k, []]));
  layers.TEXT.push({
    t: 'text',
    at: [1, 1],
    s: 'Room\n0\nSECTION',
    h: 0.2,
    rot: 0,
    anchor: 'middle',
  });
  layers.TEXT.push({
    t: 'text',
    at: [1, 2],
    s: '%%d 50%% \u{1F600} ' + 'x'.repeat(400),
    h: 0.2,
    rot: 0,
    anchor: 'middle',
  });
  layers.TEXT.push({
    t: 'text',
    at: [1, 3],
    s: 'a%b ' + '\u{1F600}'.repeat(300),
    h: 0.2,
    rot: 0,
    anchor: 'middle',
  });
  layers.NOTES.push({ t: 'circle', c: [2, 2], r: 0.2 });
  layers.NOTES.push({ t: 'text', at: [2, 2], s: '7', h: 0.14, rot: 0, anchor: 'middle' });
  const out = toDxf({ extent: [0, 0, 5, 5], layers }),
    p = parse(out);
  const n = (name) => p.groups.filter(([c, v]) => c === 0 && v === name).length;
  assert.equal(n('SECTION'), n('ENDSEC'));
  assert.equal(n('SECTION'), groups.filter(([c, v]) => c === 0 && v === 'SECTION').length);
  const texts = p.sections.ENTITIES.ents.filter((e) => e.type === 'TEXT').map((e) => one(e, 1));
  assert.equal(texts[0], 'Room 0 SECTION');
  assert.ok(texts[1].startsWith('%\\U+0025d 50%\\U+0025 ?'));
  assert.ok(texts[1].length <= 400 && !texts[1].includes('%%'));
  assert.ok(texts[2].startsWith('a%b ?') && !/[\ud800-\udfff]/.test(texts[2]));
  const circle = p.sections.ENTITIES.ents.find((e) => e.type === 'CIRCLE');
  assert.equal(one(circle, 8), 'NOTES');
  assert.equal(one(circle, 40), '0.2');
});
