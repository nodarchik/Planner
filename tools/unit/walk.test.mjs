import test from 'node:test';
import assert from 'node:assert/strict';
import { moveCircle, overlaps, walkSolids } from '../../src/plan/walk.js';
import { miniPlan } from './fixtures.mjs';

const R = 0.25;
const wall = [0, 0, 5, 0.1];
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);

test('moveCircle stops at a wall', () => {
  const p = moveCircle([2, 1], [0, -2], R, [wall]);
  near(p[1], 0.1 + R);
  near(p[0], 2);
});

test('moveCircle slides along a wall when walking diagonally into it', () => {
  const p = moveCircle([1, 1], [1, -1], R, [wall]);
  near(p[1], 0.1 + R);
  assert.ok(p[0] > 1.9, 'keeps moving along the wall');
});

test('moveCircle passes a doorway wider than the circle and not a narrower one', () => {
  const wide = [
    [0, 0, 2, 0.1],
    [3, 0, 5, 0.1],
  ];
  assert.ok(moveCircle([2.5, 1], [0, -2], R, wide)[1] < -0.9);
  const narrow = [
    [0, 0, 2.3, 0.1],
    [2.7, 0, 5, 0.1],
  ];
  assert.ok(moveCircle([2.5, 1], [0, -2], R, narrow)[1] > 0.1, 'stays on the near side');
});

test('moveCircle does not tunnel through a thin wall in one big step', () => {
  const p = moveCircle([2, 1], [0, -3], R, [[0, 0, 5, 0.02]]);
  assert.ok(p[1] > 0);
});

test('overlaps: touching is allowed, cutting in is not', () => {
  assert.ok(!overlaps([2, 0.1 + R], R, [wall]));
  assert.ok(overlaps([2, 0.1 + R - 0.05], R, [wall]));
});

test('walkSolids from a plan: the door gap is open, the wall pieces are not', () => {
  const rects = walkSolids(miniPlan());
  near(moveCircle([2.5, 1], [0, -1.5], R, rects)[1], -0.5);
  assert.ok(moveCircle([1, 1], [0, -1.5], R, rects)[1] > 0.1);
});

test('walkSolids: solid furniture blocks, a chair does not', () => {
  const plan = miniPlan({
    items: [
      { id: 'ns', type: 'nightstand', pos: [4, 2] },
      { id: 'ch', type: 'chair', pos: [1, 2] },
    ],
  });
  const rects = walkSolids(plan);
  assert.ok(moveCircle([4, 3], [0, -2], R, rects)[1] > 2.2);
  assert.ok(moveCircle([1, 3], [0, -2], R, rects)[1] < 2.2);
});

test('a balcony edge cannot be left, on the outer side or at either end', () => {
  const plan = miniPlan({ balconies: [{ id: 'b', inner: 6, outer: 7.5, from: 0.2, to: 3 }] });
  const rects = walkSolids(plan);
  near(moveCircle([6.5, 1.5], [3, 0], R, rects)[0], 7.5 - R);
  near(moveCircle([6.5, 1], [0, -3], R, rects)[1], 0.2 + R);
  near(moveCircle([6.5, 2], [0, 3], R, rects)[1], 3 - R);
});
