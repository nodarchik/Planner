import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toCsv,
  furnitureRows,
  wardrobeRows,
  electricalRows,
  COLUMNS,
} from '../../src/plan/lists.js';
import { partsList, sumRows } from '../../src/plan/wardrobe.js';
import { bbox } from '../../src/plan/geom.js';
import { entities, inventory } from '../../src/plan/electrical.js';
import { productLabel } from '../../src/plan/products.js';
import { realPlan } from './fixtures.mjs';

test('toCsv: BOM, CRLF, quoting, metres with 2 decimals', () => {
  const cols = [
    { key: 'a', title: 'A, b' },
    { key: 'w', title: 'W', m: true },
  ];
  const t = toCsv(cols, [
    { a: 'say "hi"', w: 1.2 },
    { a: 'two\nlines', w: 2 },
    { a: 'ბაზა', w: null },
  ]);
  assert.equal(t[0], '\uFEFF');
  assert.equal(t.slice(1), '"A, b",W\r\n"say ""hi""",1.20\r\n"two\nlines",2.00\r\nბაზა,\r\n');
});

test('furnitureRows: only labelled items and products, rooms mapped', () => {
  const plan = realPlan(),
    rows = furnitureRows(plan),
    want = plan.items.filter((i) => i.label || productLabel(i)).map((i) => i.id);
  assert.deepEqual(
    rows.map((r) => r.id),
    want,
  );
  assert.ok(rows.length > 5);
  const roomOf = (id) => rows.find((r) => r.id === id)?.room;
  assert.equal(roomOf('bed-b2'), 'Kids room');
  assert.equal(roomOf('vanity-bath'), 'Bathroom');
  for (const r of rows) assert.ok(r.room && r.room !== 'undefined', r.id);
  const names = new Set(plan.rooms.map((x) => x.name));
  assert.ok(rows.some((r) => names.has(r.room)));
  const sized = furnitureRows(plan, new Map([[rows[0].id, [1, 2, 3]]]))[0];
  assert.deepEqual([sized.w, sized.d, sized.h], [1, 2, 3]);
});

test('wardrobeRows: closet-b1 equals the summed parts list', () => {
  const plan = realPlan(),
    it = plan.items.find((i) => i.id === 'closet-b1'),
    bb = bbox(plan.rooms.find((r) => r.id === it.room).poly),
    want = sumRows(partsList(it, bb)),
    got = wardrobeRows(plan).filter((r) => r.id === 'closet-b1');
  assert.deepEqual(
    got.map(({ type, w, d, h, count }) => ({ type, w, d, h, count })),
    want,
  );
  assert.ok(wardrobeRows(plan).some((r) => r.id !== 'closet-b1'));
});

test('electricalRows: total row is the sum of the rooms and matches inventory', () => {
  const plan = realPlan(),
    rows = electricalRows(plan),
    total = rows.at(-1),
    rooms = rows.slice(0, -1);
  assert.equal(total.room, 'Total');
  for (const k of ['sockets', 'switches', 'lights', 'single', 'double'])
    assert.equal(
      rooms.reduce((s, r) => s + r[k], 0),
      total[k],
      k,
    );
  assert.equal(total.lm, 19200);
  assert.equal(
    rooms.reduce((s, r) => s + r.lm, 0),
    total.lm,
  );
  assert.equal(total.sockets, inventory(plan, entities(plan)).total.sockets);
  assert.ok(COLUMNS.electrical.every((c) => c.key in total));
});

test('toCsv: formula-looking text gets a quote, numbers and empties stay plain', () => {
  const cols = [{ key: 'a', title: 'A' }];
  const body = (v) =>
    toCsv(cols, [{ a: v }])
      .slice(1)
      .split('\r\n')[1];
  for (const t of ['=1+1', '+1', '-x', '@sum', '\tx']) assert.ok(body(t).includes("'" + t), t);
  assert.equal(body(-5), '-5');
  assert.equal(body(NaN), '');
  assert.equal(body(undefined), '');
  assert.equal(body('plain'), 'plain');
});
