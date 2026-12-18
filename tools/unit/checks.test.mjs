import test from 'node:test';
import assert from 'node:assert/strict';
import { runChecks, summary } from '../../src/plan/checks.js';
import { miniPlan } from './fixtures.mjs';

const pl = (id, rect) => ({ id, type: 'herbPlanter', rect });
const hits = (plan, check) => runChecks(plan).filter((c) => c.check === check);
const overlap = (a, b) => hits(miniPlan({ items: [pl('p', a), pl('q', b)] }), 'Overlaps q');

test('overlap of exactly the 0.03 threshold is not reported, a bit more is a warning', () => {
  assert.equal(overlap([0, 1, 0.03, 2], [0, 1, 5, 2]).length, 0);
  const [w] = overlap([0, 1, 0.05, 2], [0, 1, 5, 2]);
  assert.equal(w.severity, 'warn');
  assert.equal(w.value, '0.05');
});

test('overlap above 0.10 is an error; the smaller side counts', () => {
  const [e] = overlap([0, 1, 0.15, 3], [0, 1, 5, 2]); // 0.15 wide, 1.0 tall: min is 0.15
  assert.equal(e.severity, 'error');
});

test('an item cutting into a wall is an error, touching the wall is fine', () => {
  const run = (rect) => hits(miniPlan({ items: [pl('p', rect)] }), 'Overlaps a wall');
  assert.equal(run([1, 0.1, 1.5, 0.5]).length, 0);
  assert.equal(run([1, 0.05, 1.5, 0.5])[0]?.severity, 'error');
});

// a door at x 2-3 in the wall y 0-0.1, hinge at x 2, swinging south 90 degrees (sampled at radii 0.35 / 0.65 / 0.95 x 1 m)
const swing = (rect) => hits(miniPlan({ items: [pl('p', rect)] }), 'Door swing')[0];

test('door swing: an item inside the arc is reported, just outside it is not', () => {
  assert.equal(swing([2.4, 0.55, 2.5, 0.65]).severity, 'error'); // on the 45 degree sample at r 0.65
  assert.match(swing([2.4, 0.55, 2.5, 0.65]).value, /hits p/);
  assert.equal(swing([3.2, 1.2, 3.6, 1.6]).severity, 'ok'); // clear of every sample point
  assert.equal(swing([3.2, 1.2, 3.6, 1.6]).value, 'free');
});

test('door swing: a door with no leaf is not checked', () => {
  const plan = miniPlan();
  delete plan.walls[0].openings[0].leaf;
  assert.equal(hits(plan, 'Door swing').length, 0);
});

// a wc against the wall, y 0.1-0.5, with a blocker `gap` m in front of it
const wcPlan = (gap, accepted) =>
  miniPlan({
    meta: accepted ? { accepted } : {},
    items: [
      { id: 'wc1', type: 'wc', wall: 'wn', side: 'S', from: 4, to: 4.4, depth: 0.4 },
      pl('block', [3.8, 0.5 + gap, 4.6, 1.5]),
    ],
  });
const front = (plan) => hits(plan, 'Front clear').find((c) => c.item === 'wc1');
const ACC = [{ item: 'wc1', check: 'Front clear', value: 0.5, note: 'ok by owner' }];

test('front clearance below the standard is a warning with the measured value', () => {
  const c = front(wcPlan(0.5));
  assert.equal(c.severity, 'warn');
  assert.equal(c.value, '0.50');
  assert.equal(front(wcPlan(0.7)).severity, 'ok');
});

test('an accepted finding stays accepted at its stored value and when better', () => {
  assert.equal(front(wcPlan(0.5, ACC)).severity, 'accepted');
  assert.equal(front(wcPlan(0.55, ACC)).severity, 'accepted');
  assert.equal(front(wcPlan(0.5, ACC)).accepted, 'ok by owner');
});

test('an accepted finding fails again when it gets worse', () => {
  assert.equal(front(wcPlan(0.4, ACC)).severity, 'warn');
});

test('summary counts every severity', () => {
  const s = summary(runChecks(wcPlan(0.5, ACC)));
  assert.equal(s.accepted, 1);
  assert.equal(s.error + s.warn + s.ok + s.accepted, runChecks(wcPlan(0.5, ACC)).length);
});
