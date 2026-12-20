import test from 'node:test';
import assert from 'node:assert/strict';
import { nextPinId, notesRows, pinNumber, COLUMNS } from '../../src/plan/notes.js';
import { toCsv } from '../../src/plan/lists.js';
import { drawing } from '../../src/plan/plan2d.js';
import { toDxf } from '../../src/plan/dxf.js';
import { realPlan } from './fixtures.mjs';

const withPins = () => {
  const plan = realPlan();
  plan.items.push(
    { id: 'pin-2', type: 'pin', pos: [1.5, 1.5], text: 'Move the socket, "10 cm" left' },
    { id: 'pin-5', type: 'pin', pos: [6.2, 1.0], text: 'Tile edge', done: true, photos: [] },
    { id: 'pin-3', type: 'pin', pos: [12, 2], text: 'Studio', photos: [{ key: 'k', w: 1, h: 1 }] },
  );
  return plan;
};

test('pinNumber and nextPinId: max + 1, stable when a note is deleted', () => {
  assert.equal(pinNumber('pin-12'), 12);
  assert.equal(pinNumber('chair-1'), null);
  const plan = withPins();
  assert.equal(nextPinId(realPlan()), 'pin-1');
  assert.equal(nextPinId(plan), 'pin-6');
  plan.items = plan.items.filter((i) => i.id !== 'pin-3');
  assert.equal(nextPinId(plan), 'pin-6');
  plan.items = plan.items.filter((i) => i.id !== 'pin-5');
  assert.equal(nextPinId(plan), 'pin-3');
});

test('notesRows: room, grouping order, open filter', () => {
  const plan = withPins(),
    rows = notesRows(plan);
  assert.equal(rows.length, 3);
  const rank = (r) => plan.rooms.findIndex((q) => q.id === r.room);
  assert.deepEqual(
    rows.map(rank),
    [...rows.map(rank)].sort((a, b) => a - b),
  );
  const p2 = rows.find((r) => r.id === 'pin-2');
  assert.equal(p2.room, plan.rooms.find((r) => r.id === p2.room).id);
  assert.equal(p2.n, 2);
  assert.equal(rows.find((r) => r.id === 'pin-3').photoCount, 1);
  assert.deepEqual(
    notesRows(plan, { openOnly: true }).map((r) => r.id),
    rows.filter((r) => !r.done).map((r) => r.id),
  );
});

test('notes CSV: header and one line per note, quotes escaped', () => {
  const plan = withPins(),
    rows = notesRows(plan),
    lines = toCsv(COLUMNS, rows)
      .replace(/^\uFEFF/, '')
      .split('\r\n');
  assert.equal(lines[0], 'Number,Room,Note,Done,Photos,X (m),Y (m)');
  assert.equal(lines.length, rows.length + 2);
  assert.ok(lines.some((l) => l.includes('"Move the socket, ""10 cm"" left"')));
});

test('2D plan: NOTES layer holds open notes only, off by default', () => {
  const plan = withPins();
  assert.equal(drawing(plan, {}).layers.NOTES, undefined);
  const L = drawing(plan, { notes: true }).layers.NOTES;
  assert.equal(L.filter((e) => e.t === 'circle').length, 2);
  assert.deepEqual(
    L.filter((e) => e.t === 'text')
      .map((e) => e.s)
      .sort(),
    ['2', '3'],
  );
  const c = L.find((e) => e.t === 'circle');
  assert.ok(Array.isArray(c.c) && c.r > 0);
});

test('DXF: NOTES layer with CIRCLE and TEXT entities', () => {
  const plan = withPins(),
    txt = toDxf(drawing(plan, { notes: true })),
    lines = txt.split('\n');
  const onNotes = (type) => {
    let n = 0;
    for (let i = 0; i + 1 < lines.length; i += 2)
      if (lines[i] === '0' && lines[i + 1] === type) {
        let j = i + 2;
        while (lines[j] !== '8' && lines[j] !== '0') j += 2;
        if (lines[j] === '8' && lines[j + 1] === 'NOTES') n++;
      }
    return n;
  };
  assert.equal(onNotes('CIRCLE'), 2);
  assert.equal(onNotes('TEXT'), 2);
  assert.ok(!toDxf(drawing(plan, {})).includes('NOTES'));
});

test('notesRows: photos that is not an array counts as none', () => {
  const plan = withPins();
  plan.items.find((i) => i.id === 'pin-2').photos = 'oops';
  plan.items.find((i) => i.id === 'pin-5').photos = { a: 1 };
  const rows = notesRows(plan);
  assert.equal(rows.find((r) => r.id === 'pin-2').photoCount, 0);
  assert.equal(rows.find((r) => r.id === 'pin-5').photoCount, 0);
});
