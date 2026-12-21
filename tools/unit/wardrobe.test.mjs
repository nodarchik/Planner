import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runsOf,
  findings,
  fitWidths,
  fitLast,
  partsList,
  sumRows,
  totals,
  inner,
  BOARD,
} from '../../src/plan/wardrobe.js';
import { realPlan } from './fixtures.mjs';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);
const wardrobe = (widths, extra = {}) => ({
  type: 'wardrobe',
  from: 0,
  to: 1.8,
  depth: 0.6,
  height: 2.6,
  sections: widths.map((w) => ({ w, parts: [] })),
  ...extra,
});
const sum = (ws) => ws.reduce((p, v) => p + v, 0);

test('runsOf: a wardrobe is one run, length from from/to, depth minus the door', () => {
  const [run] = runsOf(wardrobe([0.6, 0.6, 0.6]));
  assert.equal(run.length, 1.8);
  assert.equal(run.sections.length, 3);
  near(run.depth, 0.6 - 0.021);
  assert.equal(runsOf({ type: 'rug' }).length, 0);
  assert.equal(runsOf(null).length, 0);
});

test('findings: section widths that do not add up to the run are an error', () => {
  const f = findings(wardrobe([0.6, 0.6, 0.5]));
  assert.equal(f.length, 1);
  assert.equal(f[0].level, 'error');
  assert.match(f[0].text, /add up to 1\.700, the run is 1\.800/);
  assert.equal(findings(wardrobe([0.6, 0.6, 0.6])).length, 0);
});

test('findings: a difference within 5 mm is tolerated', () => {
  assert.equal(findings(wardrobe([0.6, 0.6, 0.596])).length, 0);
});

test('Fit widths: the last section takes the difference', () => {
  const run = runsOf(wardrobe([0.6, 0.6, 0.5]))[0],
    ws = fitWidths(run);
  assert.deepEqual(ws, [0.6, 0.6, 0.6]);
  near(sum(ws), run.length);
});

test('Fit widths: scales all sections when the last would get too narrow, null when impossible', () => {
  const run = runsOf(wardrobe([0.8, 0.8, 0.8]))[0]; // sum 2.4 vs 1.8: last would be 0.2 < 0.30
  assert.equal(fitLast(run), null);
  const ws = fitWidths(run);
  near(sum(ws), 1.8, 1e-9);
  ws.forEach((w) => near(w, 0.6, 1e-3));
  assert.equal(fitWidths(runsOf(wardrobe([0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]))[0]), null); // 7 sections in 1.8 m: 0.26 each
});

test('after Fit widths the width finding is gone', () => {
  const item = wardrobe([0.6, 0.6, 0.5]),
    ws = fitWidths(runsOf(item)[0]);
  item.sections.forEach((s, i) => (s.w = ws[i]));
  assert.equal(findings(item).length, 0);
});

test('findings: a part above the top board, an unknown type and a missing height', () => {
  const item = wardrobe([1.8]);
  item.sections[0].parts = [{ type: 'shelf', z: 2.7 }, { type: 'sofa', z: 1 }, { type: 'shelf' }];
  const f = findings(item);
  assert.equal(f.filter((x) => x.level === 'error').length, 3);
  assert.ok(f.some((x) => /outside the space/.test(x.text)));
  assert.ok(f.some((x) => /unknown part type/.test(x.text)));
  assert.ok(f.some((x) => /no height/.test(x.text)));
});

test('findings: a rail with too little hanging space warns, a high rail does not', () => {
  const low = wardrobe([1.8]),
    ok = wardrobe([1.8]);
  low.sections[0].parts = [
    { type: 'rail', z: 1.2 },
    { type: 'shelf', z: 0.6 },
  ];
  ok.sections[0].parts = [
    { type: 'rail', z: 1.9 },
    { type: 'shelf', z: 0.6 },
  ];
  assert.ok(findings(low).some((x) => /hanging space/.test(x.text)));
  assert.ok(!findings(ok).some((x) => /hanging space/.test(x.text)));
});

test('partsList: one divider more than sections, plus a top per section', () => {
  const rows = partsList(wardrobe([0.9, 0.9]));
  assert.equal(rows.filter((r) => r.type === 'divider').length, 3);
  assert.equal(rows.filter((r) => r.type === 'top').length, 2);
  const merged = sumRows(rows);
  assert.equal(merged.find((r) => r.type === 'divider').count, 3);
});

test('totals: rails, shelves, drawers and shoe pairs from the section widths', () => {
  const item = wardrobe([0.9, 0.9]);
  item.sections[0].parts = [
    { type: 'rail', z: 1.9 },
    { type: 'drawer', z: 0.1 },
  ];
  item.sections[1].parts = [
    { type: 'shelf', z: 1 },
    { type: 'shoe', z: 0.1 },
  ];
  const t = totals(item),
    [lo, hi] = inner(runsOf(item)[0], 0),
    [lo1, hi1] = inner(runsOf(item)[0], 1);
  near(t.hangingM, hi - lo, 1e-3);
  near(t.shelfM, hi1 - lo1, 1e-3);
  assert.equal(t.drawers, 1);
  assert.equal(t.shoePairs, Math.floor((hi1 - lo1) / 0.22 + 1e-9));
});

test('inner span of a section: end panels inside the run, middle panels centred on the border', () => {
  const run = runsOf(wardrobe([0.9, 0.9]))[0];
  assert.deepEqual(
    inner(run, 0).map((v) => +v.toFixed(4)),
    [BOARD, +(0.9 - BOARD / 2).toFixed(4)],
  );
  assert.deepEqual(
    inner(run, 1).map((v) => +v.toFixed(4)),
    [+(0.9 + BOARD / 2).toFixed(4), +(1.8 - BOARD).toFixed(4)],
  );
});

test('real plan: no wardrobe item has section widths that miss its run length', () => {
  for (const it of realPlan().items.filter((i) => Array.isArray(i.sections)))
    assert.ok(!findings(it).some((f) => /add up to/.test(f.text)), it.id);
});
