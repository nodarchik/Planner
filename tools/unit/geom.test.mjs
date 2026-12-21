import test from 'node:test';
import assert from 'node:assert/strict';
import { wallRect, solids, pointInPoly, planGeom, area, bbox } from '../../src/plan/geom.js';
import { realPlan, miniPlan } from './fixtures.mjs';

const near = (a, b, m = '') => assert.ok(Math.abs(a - b) < 1e-9, `${m} ${a} vs ${b}`);
const nearAll = (a, b) => a.forEach((v, i) => near(v, b[i], `[${i}]`));

test('wallRect grows towards N, S, E and W from the reference face', () => {
  nearAll(wallRect({ from: [1, 5], to: [4, 5], t: 0.2, grow: 'N' }), [1, 4.8, 4, 5]);
  nearAll(wallRect({ from: [1, 5], to: [4, 5], t: 0.2, grow: 'S' }), [1, 5, 4, 5.2]);
  nearAll(wallRect({ from: [2, 1], to: [2, 6], t: 0.3, grow: 'E' }), [2, 1, 2.3, 6]);
  nearAll(wallRect({ from: [2, 1], to: [2, 6], t: 0.3, grow: 'W' }), [1.7, 1, 2, 6]);
});

test('solids: a door cuts the wall in two, an arch too, a window does not', () => {
  const plan = miniPlan();
  let s = solids(plan, false);
  assert.equal(s.length, 2);
  nearAll(s[0], [0, 0, 2, 0.1]);
  nearAll(s[1], [3, 0, 6, 0.1]);
  plan.walls[0].openings[0].type = 'window';
  assert.equal(solids(plan, false).length, 1);
  plan.walls[0].openings[0].type = 'arch';
  assert.equal(solids(plan, false).length, 2);
});

test('solids: blocks are solid, balcony edges only when asked', () => {
  const plan = miniPlan({
    blocks: [{ id: 'b', rect: [1, 1, 1.3, 1.3] }],
    balconies: [{ id: 'bal', inner: 6, outer: 7.5, from: 0, to: 3 }],
  });
  assert.ok(solids(plan, false).some((r) => r[0] === 1 && r[2] === 1.3));
  assert.equal(solids(plan, false).length, 3);
  const withEdges = solids(plan, true);
  assert.equal(withEdges.length, 6);
  nearAll(
    withEdges.find((r) => r[0] === 7.5),
    [7.5, 0, 7.6, 3],
  );
});

test('pointInPoly: inside, outside and an L-shaped notch', () => {
  const L = [
    [0, 0],
    [4, 0],
    [4, 2],
    [2, 2],
    [2, 4],
    [0, 4],
  ];
  assert.ok(pointInPoly(L, 1, 3));
  assert.ok(pointInPoly(L, 3, 1));
  assert.ok(!pointInPoly(L, 3, 3));
  assert.ok(!pointInPoly(L, -1, 1));
});

test('area and bbox of a rectangle', () => {
  const r = [
    [1, 1],
    [4, 1],
    [4, 3],
    [1, 3],
  ];
  near(area(r), 6);
  assert.deepEqual(bbox(r), [1, 1, 4, 3]);
});

test('frameSpec + frameRect: an item against each of the four wall faces', () => {
  const plan = miniPlan({
    walls: [
      { id: 'n', from: [0, 0], to: [6, 0], t: 0.1, grow: 'N', openings: [] },
      { id: 's', from: [0, 5], to: [6, 5], t: 0.1, grow: 'S', openings: [] },
      { id: 'e', from: [8, 0], to: [8, 5], t: 0.1, grow: 'E', openings: [] },
      { id: 'w', from: [-2, 0], to: [-2, 5], t: 0.1, grow: 'W', openings: [] },
    ],
  });
  const G = planGeom(plan);
  const rect = (wall, side) =>
    G.frameRect(G.frameSpec({ wall, side, from: 1, to: 2, depth: 0.4 }), 0, 0, 1, 0.4);
  nearAll(rect('n', 'S'), [1, 0, 2, 0.4]); // N wall grows north: its south face is y 0
  nearAll(rect('s', 'N'), [1, 4.6, 2, 5]);
  nearAll(rect('e', 'W'), [7.6, 1, 8, 2]);
  nearAll(rect('w', 'E'), [-2, 1, -1.6, 2]);
});

test('frameSpec: explicit axis + back + face and an offset move the back plane', () => {
  const G = planGeom(miniPlan());
  const sp = G.frameSpec({ axis: 'y', back: 3, face: 'W', from: 0, to: 2, depth: 0.5 });
  assert.equal(sp.dir, -1);
  nearAll(G.frameRect(sp, 0, 0, 2, 0.5), [2.5, 0, 3, 2]);
  const off = G.frameSpec({ wall: 'wn', side: 'S', offset: 0.2, from: 0, to: 1, depth: 0.3 });
  near(off.back, 0.3);
});

test('planGeom throws on an unknown wall or room id', () => {
  const G = planGeom(miniPlan());
  assert.throws(() => G.rectOf('nope'), /unknown wall or block/);
  assert.throws(() => G.roomById('nope'), /unknown room/);
});

test('real plan: room polygons are closed and axis-aligned (balconies may skew by under 0.1)', () => {
  const plan = realPlan();
  for (const r of plan.rooms) {
    const tol = r.id.startsWith('balcony') ? 0.1 : 0;
    assert.ok(r.poly.length >= 4, r.id);
    assert.ok(area(r.poly) > 0, r.id);
    r.poly.forEach((p, i) => {
      const q = r.poly[(i + 1) % r.poly.length];
      const skew = Math.min(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]));
      assert.ok(skew <= tol + 1e-9, `${r.id}: edge ${i} is ${skew} off axis`);
    });
  }
});

test('real plan: every wall is axis-aligned, non-zero, runs east/south and grows across itself', () => {
  for (const w of realPlan().walls) {
    const horiz = w.from[1] === w.to[1];
    assert.notEqual(horiz, w.from[0] === w.to[0], w.id);
    assert.ok(horiz ? w.to[0] > w.from[0] : w.to[1] > w.from[1], w.id);
    assert.ok((horiz ? 'NS' : 'EW').includes(w.grow), w.id);
  }
});
