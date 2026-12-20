import test from 'node:test';
import assert from 'node:assert/strict';
import { drawing, coreExtent, wallGeom, textBoxes, LAYERS } from '../../src/plan/plan2d.js';
import { area, bbox, wallRect } from '../../src/plan/geom.js';
import { realPlan } from './fixtures.mjs';

// 4 x 3 room, walls 0.1 thick outside; door 0.9 in the south wall hinged at its start, swinging north (into the room); window 1.2 in the north wall
const box = () => ({
  meta: { name: 'Box' },
  floors: [],
  balconies: [],
  rooms: [
    {
      id: 'r',
      name: 'Box',
      poly: [
        [0, 0],
        [4, 0],
        [4, 3],
        [0, 3],
      ],
    },
  ],
  walls: [
    {
      id: 'n',
      from: [0, 0],
      to: [4, 0],
      t: 0.1,
      grow: 'N',
      openings: [{ type: 'window', at: 1, w: 1.2 }],
    },
    {
      id: 's',
      from: [0, 3],
      to: [4, 3],
      t: 0.1,
      grow: 'S',
      openings: [{ type: 'door', at: 1, w: 0.9, leaf: { hinge: 'start', swing: 'N', open: 90 } }],
    },
    { id: 'w', from: [0, 0], to: [0, 3], t: 0.1, grow: 'W' },
    { id: 'e', from: [4, 0], to: [4, 3], t: 0.1, grow: 'E' },
  ],
  blocks: [],
  items: [],
});
const dimsOf = (d) => d.layers.DIMS;
const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m || ''} ${a} vs ${b}`);

test('all seven layers exist', () => {
  assert.deepEqual(Object.keys(drawing(box()).layers), LAYERS);
});

test('wall outline is cut at the openings', () => {
  const g = wallGeom(box().walls[0]);
  assert.deepEqual(g.pieces, [
    [0, -0.1, 1, 0],
    [2.2, -0.1, 4, 0],
  ]);
  const d = drawing(box());
  assert.equal(d.layers.WALLS.length, 2 + 2 + 2); // n: 2 pieces, s: 2, w, e
});

test('a door gives a leaf and an arc of its width with the right hinge', () => {
  const d = drawing(box()),
    leaf = d.layers.DOORS.find((p) => p.t === 'line'),
    arc = d.layers.DOORS.find((p) => p.t === 'arc');
  assert.deepEqual(
    leaf.a,
    [1, 3.1]
      .map((v, i) => (i ? 3.1 : v))
      .slice(0, 1)
      .concat(3),
  ); // hinge at x 1, on the inner face y 3
  assert.deepEqual(leaf.b, [1, 2.1]); // 90 degrees, swings north
  close(arc.r, 0.9);
  assert.deepEqual(arc.c, [1, 3]);
  close(Math.abs(arc.a1 - arc.a0), 90);
  // hinge at the end: the arc centre moves to x 1.9
  const w = box();
  w.walls[1].openings[0].leaf.hinge = 'end';
  assert.deepEqual(drawing(w).layers.DOORS.find((p) => p.t === 'arc').c, [1.9, 3]);
  // open 45 degrees
  w.walls[1].openings[0].leaf.open = 45;
  const a = drawing(w).layers.DOORS.find((p) => p.t === 'arc');
  close(Math.abs(a.a1 - a.a0), 45);
});

test('the room gets two inner dimensions 4.00 and 3.00', () => {
  const labels = dimsOf(drawing(box())).map((p) => p.label);
  assert.ok(labels.includes('4.00') && labels.includes('3.00'), labels.join());
});

test('opening chain labels add up to the wall length (outer walls: chain outside)', () => {
  const d = drawing(box());
  // the outer faces are y -0.1 (north) and y 3.1 (south); the chains lie 0.3 m outside them
  for (const [y, sgn] of [
    [-0.1, -1],
    [3.1, 1],
  ]) {
    const chain = dimsOf(d).filter(
      (p) => p.a[1] === y && p.b[1] === y && p.off * sgn >= 0.3 && p.off * sgn < 0.5,
    );
    assert.equal(chain.length, 3, `y ${y}`);
    close(
      chain.reduce((s, p) => s + +p.label, 0),
      4,
      `sum y ${y}`,
    );
  }
});

test('real plan: chains add up, no segment under 0.10 m', () => {
  const d = drawing(realPlan()),
    chain = dimsOf(d).filter((p) => Math.abs(p.off) >= 0.29 && Math.abs(p.off) < 3);
  assert.ok(chain.length > 20);
  for (const p of chain) assert.ok(+p.label >= 0.1 - 1e-9, p.label);
});

const ov = (p, q) =>
  Math.min(p[2], q[2]) - Math.max(p[0], q[0]) > 1e-6 &&
  Math.min(p[3], q[3]) - Math.max(p[1], q[1]) > 1e-6;
test('real plan: no two texts overlap and no text touches a wall', () => {
  for (const opts of [{}, { furniture: false }, { dims: false }]) {
    const d = drawing(realPlan(), opts),
      tb = textBoxes(d),
      walls = d.layers.WALLS.map((q) => [q.pts[0][0], q.pts[0][1], q.pts[2][0], q.pts[2][1]]);
    for (let i = 0; i < tb.length; i++) {
      for (let j = i + 1; j < tb.length; j++)
        assert.ok(!ov(tb[i], tb[j]), `texts ${i} ${j} ${JSON.stringify(opts)}`);
      for (const w of walls) assert.ok(!ov(tb[i], w), `text ${i} on a wall`);
    }
  }
});

test('dims off and furniture off drop their groups', () => {
  const d = drawing(box(), { dims: false, furniture: false });
  assert.equal(d.layers.DIMS.length, 0);
  assert.equal(d.layers.FURNITURE.length, 0);
});

test('real plan: names, one width dimension per opening, no NaN', () => {
  const plan = realPlan(),
    d = drawing(plan),
    text = (id) =>
      d.layers.TEXT.filter((t) => t.room === id)
        .map((t) => t.s)
        .join(' ');
  for (const r of plan.rooms) {
    assert.ok(text(r.id).startsWith(r.name.split(' ')[0]), r.name);
    assert.ok(text(r.id).includes(`${(r.area ?? area(r.poly)).toFixed(2)} m²`), `${r.name} area`);
    assert.equal(
      text(r.id).replace(/\s+/g, ' '),
      `${r.name} ${(r.area ?? area(r.poly)).toFixed(2)} m²`,
    );
  }
  const chain = dimsOf(d).filter((p) => Math.abs(p.off) >= 0.29);
  for (const w of plan.walls)
    for (const o of w.openings || []) {
      const i = w.from[1] === w.to[1] ? 0 : 1,
        [x1, y1, x2, y2] = wallRect(w),
        lo = [x1, y1][1 - i] - 0.01,
        hi = [x2, y2][1 - i] + 0.01;
      const hit = chain.filter((p) => {
        const c = p.a[1 - i];
        return (
          c >= lo &&
          c <= hi &&
          Math.abs(Math.min(p.a[i], p.b[i]) - o.at) < 1e-6 &&
          Math.abs(Math.max(p.a[i], p.b[i]) - (o.at + o.w)) < 1e-6
        );
      });
      assert.equal(hit.length, 1, `${w.id} at ${o.at}`);
      assert.equal(hit[0].label, o.w.toFixed(2));
    }
  assert.ok(!JSON.stringify(d).includes('NaN'));
});

test('extent: with dimensions off it is the Electrical plan extent', () => {
  const plan = realPlan(),
    b = [1e9, 1e9, -1e9, -1e9],
    add = ([x1, y1, x2, y2]) => {
      b[0] = Math.min(b[0], x1);
      b[1] = Math.min(b[1], y1);
      b[2] = Math.max(b[2], x2);
      b[3] = Math.max(b[3], y2);
    };
  plan.rooms.forEach((r) => add(bbox(r.poly)));
  plan.walls.forEach((w) => add(wallRect(w)));
  plan.balconies.forEach((q) =>
    add([Math.min(q.inner, q.outer), q.from, Math.max(q.inner, q.outer), q.to]),
  );
  const f = (v) => +v.toFixed(3),
    old = [f(b[0] - 0.3), f(b[1] - 0.3), f(b[2] - b[0] + 0.6), f(b[3] - b[1] + 0.6)],
    [x0, y0, x1, y1] = drawing(plan, { dims: false }).extent;
  assert.deepEqual([x0, y0, f(x1 - x0), f(y1 - y0)], old);
  assert.deepEqual(coreExtent(plan), drawing(plan, { dims: false }).extent);
  const e = drawing(plan).extent;
  assert.ok(e[0] <= x0 && e[1] <= y0 && e[2] >= x1 && e[3] >= y1);
  assert.ok((e[2] - e[0]) * 20 <= 400 && (e[3] - e[1]) * 20 <= 270, 'fits A3 at 1:50');
});
