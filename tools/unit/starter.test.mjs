import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Ajv from 'ajv';
import { readFileSync } from 'node:fs';
import { planErrors } from '../../src/plan/validate.js';
import { starter } from '../../src/plan/starter.js';
import { wallRect } from '../../src/plan/geom.js';
import { roomRuns } from '../../src/plan/runs.js';

const base = { name: 'Test flat', ceiling: 2.8, outer: 0.25, inner: 0.1 };
const room = (name, x, y, w, d) => ({ name, x, y, w, d });
const door = (r, to, extra) => ({ type: 'door', room: r, to, ...extra });

const inter = (a, b) =>
  Math.min(
    Math.min(a[2], b[2]) - Math.max(a[0], b[0]),
    Math.min(a[3], b[3]) - Math.max(a[1], b[1]),
  );

// walls share no area; with `corners`, two crossing walls may where both of them end, at most one thickness deep
function noOverlap(plan, corners, note = '') {
  const rects = plan.walls.map(wallRect);
  rects.forEach((a, i) =>
    rects.slice(0, i).forEach((b, j) => {
      if (inter(a, b) < 0.001) return;
      const pair = [
        [plan.walls[i], a],
        [plan.walls[j], b],
      ].map(([w, r]) => {
        const k = w.from[1] === w.to[1] ? 0 : 1, // the axis the wall runs along
          lo = Math.max(a[k], b[k]),
          hi = Math.min(a[k + 2], b[k + 2]);
        return { k, atEnd: lo <= r[k] + 0.001 || hi >= r[k + 2] - 0.001 };
      });
      const corner = pair[0].k !== pair[1].k && pair[0].atEnd && pair[1].atEnd;
      assert.ok(corners && corner, `walls ${i} and ${j} overlap ${note}`);
    }),
  );
}

// the strict validator, no walls on each other, and every room side fully backed by a wall
function good(input, corners = false) {
  const { plan, errors, warnings } = starter({ ...base, ...input });
  assert.deepEqual(errors, []);
  const dir = mkdtempSync(path.join(tmpdir(), 'starter-'));
  try {
    writeFileSync(path.join(dir, 'p.json'), JSON.stringify(plan));
    execFileSync('node', ['tools/validate.mjs', path.join(dir, 'p.json'), '--strict'], {
      stdio: 'pipe',
    });
  } finally {
    rmSync(dir, { recursive: true });
  }
  noOverlap(plan, corners);
  for (const r of plan.rooms) {
    const [[x1, y1], , [x2, y2]] = r.poly,
      backed = roomRuns(plan, r).reduce((s, q) => s + Math.abs(q.b - q.a), 0);
    assert.ok(backed > 2 * (x2 - x1 + (y2 - y1)) - 0.01, `${r.name} is closed by walls`);
  }
  return { plan, warnings };
}

test('one room with a door and a window', () => {
  const { plan, warnings } = good({
    rooms: [room('Room', 0, 0, 4, 3)],
    openings: [door(0, 'S'), { type: 'window', room: 0, to: 'N', at: 1, w: 1.5 }],
  });
  assert.equal(plan.walls.length, 4);
  assert.deepEqual(warnings, []);
  const south = plan.walls.find((w) => w.grow === 'S');
  assert.deepEqual(
    [south.from, south.to],
    [
      [-0.25, 3],
      [4.25, 3],
    ],
  );
  assert.equal(south.openings[0].id, 'door-entrance');
  assert.equal(south.openings[0].at, 1.55); // centred
  assert.equal(south.openings[0].leaf.swing, 'N');
});

test('three rooms in a row share one wall each', () => {
  const { plan, warnings } = good({
    rooms: [room('A', 0, 0, 3, 4), room('B', 3.1, 0, 3, 4), room('C', 6.2, 0, 3, 4)],
    openings: [door(0, 'W'), door(1, 0), door(2, 1)],
  });
  const shared = plan.walls.filter((w) => !w.exterior);
  assert.deepEqual(
    shared.map((w) => [w.from, w.to, w.t]),
    [
      [[3, 0], [3, 4], 0.1],
      [[6.1, 0], [6.1, 4], 0.1],
    ],
  );
  assert.equal(plan.walls.length, 6); // the north and south walls run straight through
  assert.deepEqual(warnings, []);
});

test('an L-shaped set', () => {
  good({
    rooms: [room('A', 0, 0, 4, 3), room('B', 4.1, 0, 3, 3), room('C', 0, 3.1, 4, 3)],
    openings: [door(0, 'W'), door(1, 0), door(2, 0)],
  });
});

test('shared walls: part of a side, four rooms in a square, an outer-thickness wall', () => {
  const { plan } = good({
    rooms: [
      room('A', 0, 0, 3, 3),
      room('B', 3.1, 0, 3, 3),
      room('C', 0, 3.1, 3, 3),
      room('D', 3.1, 3.1, 3, 3),
    ],
    openings: [door(0, 'N'), door(1, 0), door(2, 0), door(3, 1)],
  });
  assert.equal(plan.walls.filter((w) => !w.exterior && w.grow === 'E').length, 1);
  good({
    rooms: [room('Long', 0, 0, 7, 3), room('Small', 1, 3.25, 2, 2)],
    openings: [door(0, 'W'), door(1, 0)],
  });
});

test('warnings: no entrance, a room without a door', () => {
  const { warnings } = starter({
    ...base,
    rooms: [room('A', 0, 0, 3, 3), room('B', 3.1, 0, 3, 3)],
    openings: [],
  });
  assert.equal(warnings[0].where, 'openings');
  const w = starter({
    ...base,
    rooms: [room('A', 0, 0, 3, 3), room('B', 3.1, 0, 3, 3)],
    openings: [door(0, 'S')],
  }).warnings;
  assert.deepEqual(
    w.map((x) => x.where),
    ['room:1'],
  );
});

const rooms = [room('A', 0, 0, 3, 3), room('B', 3.1, 0, 3, 3)];
const fails = (input, where, text) => {
  const { errors } = starter({ ...base, rooms, openings: [], ...input });
  const e = errors.find((x) => x.where === where && text.test(x.text));
  assert.ok(e, `${where} ${text}: ${JSON.stringify(errors)}`);
};

test('errors: the fields', () => {
  fails({ name: ' ' }, 'name', /name/);
  fails({ ceiling: 2 }, 'ceiling', /Ceiling/);
  fails({ outer: 0 }, 'outer', /thickness/);
  fails({ inner: NaN }, 'inner', /thickness/);
  fails({ rooms: [] }, 'rooms', /at least one/);
  fails({ rooms: [room('', 0, 0, 3, 3)] }, 'room:0', /room name/);
  fails({ rooms: [room('A', 0, 0, NaN, 3)] }, 'room:0', /x, y/);
  fails({ rooms: [room('A', 0, 0, 0.2, 3)] }, 'room:0', /between/);
});

test('errors: rooms that overlap or leave a gap that is not a wall', () => {
  fails({ rooms: [rooms[0], room('B', 2, 1, 3, 3)] }, 'room:1', /Overlaps A/);
  fails({ rooms: [rooms[0], room('B', 3, 0, 3, 3)] }, 'room:1', /gap to A is 0\.00/);
  fails({ rooms: [rooms[0], room('B', 3.4, 0, 3, 3)] }, 'room:1', /gap to A is 0\.40/);
  assert.equal(
    starter({ ...base, rooms: [rooms[0], room('B', 3.6, 0, 3, 3)], openings: [] }).errors.length,
    0,
  );
});

test('errors: doors and windows that do not fit', () => {
  const one = (o) => ({ openings: [o] });
  fails(one({ type: 'hole', room: 0, to: 'N' }), 'opening:0', /what it is/);
  fails(one(door(7, 'N')), 'opening:0', /Choose the room\./);
  fails(one(door(0, 'Q')), 'opening:0', /room or the side/);
  fails(one(door(0, 0)), 'opening:0', /room or the side/);
  fails(
    { rooms: [rooms[0], room('B', 6, 0, 3, 3)], ...one(door(0, 1)) },
    'opening:0',
    /no common wall/,
  );
  fails(one(door(0, 'N', { w: 0.1 })), 'opening:0', /at least/);
  fails(one(door(0, 'N', { w: 4 })), 'opening:0', /3\.00 m long/);
  fails(one(door(0, 'N', { at: 2.5 })), 'opening:0', /0 to 2\.10/);
  fails(
    { openings: [door(0, 'N', { at: 1 }), door(0, 'N', { at: 1.5 })] },
    'opening:1',
    /another door/,
  );
  // a side shared with a neighbour on only part of its length
  fails(
    {
      rooms: [room('Long', 0, 0, 7, 3), room('Small', 1, 3.1, 2, 2)],
      ...one(door(0, 'S', { at: 2.5 })),
    },
    'opening:0',
    /two different walls/,
  );
  // a 1.2 m door into a room 0.6 m deep
  fails(
    { rooms: [room('Niche', 0, 0, 3, 0.6)], ...one(door(0, 'S', { w: 1.2 })) },
    'opening:0',
    /hits a wall/,
  );
});

test('random rooms: every accepted plan passes validate and no wall has length <= 0', () => {
  const schema = JSON.parse(readFileSync('src/plan/schema.json', 'utf8')),
    check = new Ajv({ allErrors: true, strict: false }).compile(schema);
  let seed = 1;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647,
    pick = (a) => a[Math.floor(rnd() * a.length)];
  let accepted = 0;
  while (accepted < 500) {
    const list = [room('A', 0, 0, pick([3, 4, 5]), pick([3, 4]))];
    for (let i = pick([1, 2, 3]); i > 0; i--) {
      const o = pick(list),
        [w, d] = [pick([1, 2, 3, 4]), pick([1, 2, 3, 4])],
        gap = pick([0.1, 0.25, 0.6]),
        off = pick([0, 0.01, 0.05, 0.1, 0.2, 0.25, 0.3, 1, -0.01, -0.1, -0.2, -0.25, -0.35]),
        [x, y] = pick([
          [o.x + o.w + gap, o.y + off],
          [o.x + off, o.y + o.d + gap],
          [o.x - w - gap, o.y + off],
          [o.x + off, o.y - d - gap],
        ]);
      list.push(room(`R${list.length}`, +x.toFixed(3), +y.toFixed(3), w, d));
    }
    const { plan, errors } = starter({ ...base, rooms: list, openings: [] });
    if (errors.length) continue;
    accepted++;
    const at = JSON.stringify(list);
    check(plan);
    assert.deepEqual(planErrors(plan, check.errors, new Set()), [], at);
    for (const w of plan.walls)
      assert.ok(w.to[0] - w.from[0] + w.to[1] - w.from[1] > 0.001, `${w.id} ${at}`);
    noOverlap(plan, true, at);
  }
});

test('a neighbour a few centimetres off gives no notch', () => {
  for (const off of [0.01, 0.1, 0.2, 0.25]) {
    const input = {
      rooms: [room('A', 0, 0, 4, 4), room('B', 4.1, off, 3, 3)],
      openings: [door(0, 'W')],
    };
    good(input, true); // the two outer corners may share up to a wall thickness
  }
});
