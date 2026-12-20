import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  finishName,
  floorAreas,
  finishTotals,
  roomArea,
  roomSurfaces,
  wasteOf,
} from '../../src/plan/surfaces.js';
import { area } from '../../src/plan/geom.js';
import { roomRuns } from '../../src/plan/runs.js';
import { realPlan } from './fixtures.mjs';

const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-3, `${msg || ''} ${a} vs ${b}`);
const get = (rows, part, finish) =>
  rows
    .filter((r) => r.part === part && (!finish || r.finish === finish))
    .reduce((s, r) => s + (r.m2 ?? r.m), 0);

// 4 x 3 room, H 2.5, door 0.9 wide in the south wall, window 1.2 wide in the north wall, oak floor with a tiled 1 x 3 strip
const box = () => ({
  meta: { ceiling: 2.5 },
  floors: [
    { rect: [0, 0, 4, 3], material: 'oakFloor', finish: 'chevron' },
    { rect: [0, 0, 1, 3], material: 'oregonCream', top: 0.008 },
  ],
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
      skirting: true,
      wallFinish: 'oregonCream',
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
      openings: [{ type: 'door', at: 1, w: 0.9 }],
    },
    { id: 'w', from: [0, 0], to: [0, 3], t: 0.1, grow: 'W' },
    { id: 'e', from: [4, 0], to: [4, 3], t: 0.1, grow: 'E' },
  ],
  blocks: [],
  items: [],
});

test('synthetic 4 x 3 room with a door and a window', () => {
  const rows = roomSurfaces(box());
  // walls: 14 * 2.5 = 35, minus door 0.9 * 2.1 = 1.89, minus window 1.2 * 1.5 = 1.8 -> 31.31
  close(get(rows, 'Walls', 'oregonCream'), 35 - 1.89 - 1.8);
  // floor: strip 1 * 3 = 3 tiled, 3 * 3 = 9 oak
  close(get(rows, 'Floor', 'oregonCream'), 3);
  close(get(rows, 'Floor', 'oakFloor'), 9);
  close(get(rows, 'Ceiling'), 12);
  // skirting: 14 - door 0.9 = 13.1 (the window does not cut it)
  close(get(rows, 'Skirting'), 13.1);
  const t = finishTotals(rows, 10).list.find((f) => f.finish === 'oregonCream');
  // net 31.31 + 3 = 34.31; with 10 % = 37.741; tiles ceil(37.741 / (0.6 * 1.2)) = ceil(52.42) = 53
  close(t.net, 34.31);
  close(t.withWaste, 37.741);
  assert.equal(t.tiles, 53);
});

test('real Bathroom walls: groove panels come off the cream tile', () => {
  const rows = roomSurfaces(realPlan()).filter((r) => r.id === 'bath');
  // edges 11.02 m * 2.8 minus the door 0.80 * 2.10; panels: east wall, recess back and sides, north-west
  const panels = 2.26 * 2.8 + 0.73 * 0.3 + 2 * 0.52 * 0.3 + 0.32 * 2.8;
  close(get(rows, 'Walls', 'oregonGroove'), panels);
  close(get(rows, 'Walls', 'oregonCream'), 11.02 * 2.8 - 0.8 * 2.1 - panels);
  assert.equal(get(rows, 'Walls', 'wall'), 0);
});

test('floor finishes of every room add up to its area', () => {
  const plan = realPlan(),
    rows = roomSurfaces(plan);
  for (const r of plan.rooms) {
    const cov = floorAreas(plan, r).covered;
    assert.ok(Math.abs(cov - area(r.poly)) <= 0.02 * area(r.poly), `${r.id} covered ${cov}`);
    close(
      get(
        rows.filter((x) => x.id === r.id),
        'Floor',
      ),
      roomArea(r),
      r.id,
    );
  }
  assert.equal(rows.filter((x) => x.finish === 'uncovered').length, 0);
});

test('per-finish totals add up to the room rows; waste is read from meta.surfaces', () => {
  const plan = realPlan(),
    rows = roomSurfaces(plan),
    t = finishTotals(rows, 10);
  const net = t.list.reduce((s, f) => s + f.net, 0),
    sum = rows.filter((r) => r.part !== 'Skirting').reduce((s, r) => s + r.m2, 0);
  close(net, sum);
  close(t.skirting, get(rows, 'Skirting'));
  assert.equal(wasteOf(plan), 10);
  assert.equal(wasteOf({ meta: { surfaces: { waste: 15 } } }), 15);
  const g10 = t.list.find((f) => f.finish === 'oregonGroove'),
    g15 = finishTotals(rows, 15).list.find((f) => f.finish === 'oregonGroove');
  assert.ok(g15.withWaste > g10.withWaste && g15.tiles >= g10.tiles);
});

test('roomRuns after the move gives the runs of the old shell.js code', () => {
  const plan = realPlan(),
    snap = JSON.parse(readFileSync(new URL('./roomruns.snapshot.json', import.meta.url), 'utf8'));
  for (const r of plan.rooms) {
    const now = roomRuns(plan, r).map((run) => ({ ...run, openings: undefined }));
    assert.deepEqual(JSON.parse(JSON.stringify(now)), snap[r.id], r.id);
  }
});

test('real Guest shower room values are pinned', () => {
  const rows = roomSurfaces(realPlan()).filter((r) => r.id === 'wc');
  close(get(rows, 'Walls', 'oregonGroove'), 6.132, 'groove');
  close(get(rows, 'Walls', 'oregonCream'), 8.204, 'cream');
  close(get(rows, 'Walls', 'wall'), 4.354, 'paint');
});

test('accent paint boxes are their own finish and come off the base paint', () => {
  const rows = roomSurfaces(realPlan());
  close(get(rows, 'Walls', 'wall:#b9ada0'), 8.26, 'bed2 accent');
  close(get(rows, 'Walls', 'wall:#cfc6b9'), 7.84, 'office accent');
  close(
    get(
      rows.filter((r) => r.id === 'bed2'),
      'Walls',
      'wall',
    ),
    35.061,
    'bed2 base',
  );
  close(
    get(
      rows.filter((r) => r.id === 'hall'),
      'Walls',
      'wall:#d2c4b2',
    ),
    21.3745,
    'hall wallColor',
  );
  assert.equal(finishName('wall:#b9ada0'), 'Wall paint #b9ada0');
});

test('real base wall totals', () => {
  const rows = roomSurfaces(realPlan());
  close(get(rows, 'Walls', 'wall'), 192.6085, 'paint');
  close(get(rows, 'Walls', 'oregonCream'), 29.625, 'cream');
  close(get(rows, 'Walls', 'oregonGroove'), 13.887, 'groove');
});

test('a balcony door comes off the wall at 2.4 m', () => {
  const a = box(),
    b = box();
  b.walls[1].openings.push({ type: 'balconyDoor', at: 2.5, w: 0.8 });
  close(get(roomSurfaces(a), 'Walls') - get(roomSurfaces(b), 'Walls'), 0.8 * 2.4);
});
