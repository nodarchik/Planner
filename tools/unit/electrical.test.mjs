import test from 'node:test';
import assert from 'node:assert/strict';
import {
  doorSwitch,
  doorSwitches,
  attach,
  nearestFace,
  entities,
  inventory,
  lightSym,
  links,
  NORMAL,
} from '../../src/plan/electrical.js';
import { planGeom } from '../../src/plan/geom.js';
import { miniPlan } from './fixtures.mjs';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);
// the mini door: x 2-3 in the wall y 0-0.1, leaf swings south
const withLeaf = (leaf) => {
  const plan = miniPlan();
  plan.walls[0].openings[0].leaf = leaf;
  return plan;
};
const sw = (plan) =>
  doorSwitch(plan.walls[0], { ...plan.walls[0].openings[0], a: 2, b: 3 }, planGeom(plan));

test('door switch: hinge at the start puts the switch on the latch side, east of the opening', () => {
  const s = sw(withLeaf({ hinge: 'start', swing: 'S' }));
  near(s.at, 3.16);
  near(s.face, 0.1); // the face the leaf swings towards
  assert.equal(s.side, 'S');
  assert.equal(s.h, 1.05);
});

test('door switch: hinge at the end puts it west of the opening', () => {
  near(sw(withLeaf({ hinge: 'end', swing: 'S' })).at, 1.84);
});

test('door switch: leaf.switch:false removes it, and so does a door with no leaf', () => {
  assert.equal(sw(withLeaf({ hinge: 'start', swing: 'S', switch: false })), null);
  assert.equal(sw(withLeaf(undefined)), null);
  assert.equal(doorSwitches(withLeaf({ hinge: 'start', swing: 'S', switch: false })).length, 0);
});

test('door switch: dropped when it would not fit on the wall beside the opening', () => {
  const plan = miniPlan();
  Object.assign(plan.walls[0].openings[0], {
    at: 5.3,
    w: 0.6,
    leaf: { hinge: 'start', swing: 'S' },
  });
  assert.equal(doorSwitches(plan).length, 0);
});

test('doorSwitches lists id, wall and opening index', () => {
  const [d] = doorSwitches(withLeaf({ hinge: 'start', swing: 'S' }));
  assert.equal(d.id, 'door:wn:0');
  assert.equal(d.wall, 'wn');
  assert.equal(d.oi, 0);
});

test('attach: point on the wall face and the outward normal, all four sides', () => {
  const plan = miniPlan({
    walls: [
      { id: 'n', from: [0, 0], to: [6, 0], t: 0.1, grow: 'N', openings: [] },
      { id: 's', from: [0, 5], to: [6, 5], t: 0.1, grow: 'S', openings: [] },
      { id: 'e', from: [8, 0], to: [8, 5], t: 0.1, grow: 'E', openings: [] },
      { id: 'w', from: [-2, 0], to: [-2, 5], t: 0.1, grow: 'W', openings: [] },
    ],
  });
  const G = planGeom(plan),
    at = (wall, side) => attach(G, { wall, side, from: 1.5 });
  assert.deepEqual([at('n', 'S').x, at('n', 'S').y], [1.5, 0]);
  assert.deepEqual([at('s', 'N').x, at('s', 'N').y], [1.5, 5]);
  assert.deepEqual([at('e', 'W').x, at('e', 'W').y], [8, 1.5]);
  assert.deepEqual([at('w', 'E').x, at('w', 'E').y], [-2, 1.5]);
  for (const [w, s] of [
    ['n', 'S'],
    ['s', 'N'],
    ['e', 'W'],
    ['w', 'E'],
  ]) {
    assert.equal(at(w, s).nx, NORMAL[s][0]);
    assert.equal(at(w, s).ny, NORMAL[s][1]);
  }
});

test('nearestFace: finds the wall face a point is close to, on the room side', () => {
  const f = nearestFace(miniPlan(), 1, 0.3);
  assert.equal(f.wall, 'wn');
  assert.equal(f.side, 'S');
  near(f.from, 1);
  near(f.dist, 0.2);
});

test('nearestFace: null when too far, and skips the span of an opening', () => {
  const plan = miniPlan();
  assert.equal(nearestFace(plan, 1, 2), null);
  assert.equal(nearestFace(plan, 2.5, 0.2), null); // in the doorway
});

test('lightSym guesses from the id, height and lumens', () => {
  assert.equal(lightSym({ id: 'x', sym: 'strip' }), 'strip');
  assert.equal(lightSym({ id: 'main-chandelier' }), 'pendant');
  assert.equal(lightSym({ id: 'x', type: 'sconce' }), 'wall');
  assert.equal(lightSym({ id: 'x', h: 2.7, lm: 400 }), 'down');
  assert.equal(lightSym({ id: 'x', h: 2.7, lm: 900 }), 'ceiling');
});

test('inventory counts sockets, switches and lights per room and in total, including door switches', () => {
  const plan = withLeaf({ hinge: 'start', swing: 'S' });
  plan.items = [
    { id: 'so1', type: 'socket', wall: 'wn', side: 'S', from: 0.5, kind: 'double' },
    { id: 'so2', type: 'socket', wall: 'wn', side: 'S', from: 0.8 },
    { id: 'sw1', type: 'switch', wall: 'wn', side: 'S', from: 4, ctrl: ['l1'] },
    { id: 'l1', type: 'light', pos: [3, 2], lm: 800, h: 2.7 },
  ];
  const ents = entities(plan),
    inv = inventory(plan, ents);
  assert.equal(inv.total.sockets, 2);
  assert.equal(inv.total.socketKinds.double, 2);
  assert.equal(inv.total.switches, 2); // sw1 + the door switch
  assert.equal(inv.total.lights, 1);
  assert.equal(inv.total.lm, 800);
  assert.equal(inv.rooms.find((r) => r.id === 'a').sockets, 2);
  assert.equal(links(ents).length, 1);
});

test('entities: text in number fields never reaches the drawing', () => {
  const bad = '"><img src=x>';
  const plan = miniPlan();
  plan.items.push({ id: 'l1', type: 'light', sym: bad, pos: [1, 1], h: bad, lm: bad, k: bad });
  const e = entities(plan).find((q) => q.id === 'l1');
  assert.equal(e.h, 0);
  assert.equal(e.lm, 0);
  assert.equal(e.k, undefined);
});
