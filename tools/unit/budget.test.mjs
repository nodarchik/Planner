import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetRows, budgetTotals, money } from '../../src/plan/budget.js';
import { loadProductsData, PRODUCTS } from '../../src/plan/products.js';
import { furnitureRows } from '../../src/plan/lists.js';
import { miniPlan, realPlan, comforter } from './fixtures.mjs';

const prods = new Map([
  [1, { id: 1, title: 'Sofa A', kind: 'sofa', w: 2, d: 1, h: 0.8, price: 1000, salePrice: 800 }],
  [2, { id: 2, title: 'Chair B', kind: 'chair', w: 0.5, d: 0.5, h: 0.9, price: 300 }],
]);
const plan = () =>
  miniPlan({
    items: [
      { id: 'p1', type: 'product', product: 1, pos: [1, 1] },
      { id: 'p2', type: 'product', product: 2, pos: [2, 1], price: 250, qty: 4 },
      { id: 'p3', type: 'product', product: 1, pos: [3, 1], price: 0 },
      { id: 'n1', type: 'sofa', label: 'Old sofa', pos: [4, 1], price: 99.5, bought: true },
      { id: 'n2', type: 'sofa', label: 'No price', pos: [5, 1] },
      { id: 'n3', type: 'sofa', pos: [5, 2] },
    ],
  });

test('budgetRows: own price beats shop, salePrice beats price, qty multiplies', () => {
  const rows = budgetRows(plan(), prods),
    by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.deepEqual([by.p1.unit, by.p1.source, by.p1.total], [800, 'shop', 800]);
  assert.deepEqual([by.p2.unit, by.p2.source, by.p2.qty, by.p2.total], [250, 'item', 4, 1000]);
  assert.deepEqual([by.p3.unit, by.p3.source], [0, 'item']);
  assert.deepEqual([by.n1.total, by.n1.bought, by.n2.bought], [99.5, true, false]);
  assert.equal(by.n2.total, null);
  assert.equal(by.n2.source, null);
  assert.ok(!by.n3, 'no label and no price stays out');
});

test('budgetRows: a shop price without sale falls back to price; bad qty is 1', () => {
  const p = miniPlan({ items: [{ id: 'a', type: 'product', product: 2, qty: 0 }] });
  const [r] = budgetRows(p, prods);
  assert.deepEqual([r.unit, r.qty, r.total], [300, 1, 300]);
});

test('budgetTotals: rooms add up, bought / to buy / missing', () => {
  const rows = budgetRows(plan(), prods),
    t = budgetTotals(rows);
  assert.equal(t.total, 800 + 1000 + 0 + 99.5);
  assert.equal(t.bought, 99.5);
  assert.equal(t.toBuy, 1800);
  assert.equal(t.missing, 1);
  assert.equal(
    Object.values(t.byRoom).reduce((a, b) => a + b, 0),
    t.total,
  );
});

test('money: separator, no decimals when whole', () => {
  assert.equal(money(1200), '1,200');
  assert.equal(money(49.5), '49.5');
  assert.equal(money(1234.567), '1,234.57');
});

test('real plan: rows cover the furniture list, room totals add up to the grand total', () => {
  loadProductsData(comforter());
  const p = realPlan(),
    rows = budgetRows(p, PRODUCTS),
    t = budgetTotals(rows),
    ids = new Set(rows.map((r) => r.id));
  for (const f of furnitureRows(p)) assert.ok(ids.has(f.id), f.id);
  assert.equal(
    Math.round(Object.values(t.byRoom).reduce((a, b) => a + b, 0) * 100),
    Math.round(t.total * 100),
  );
  assert.equal(t.missing, rows.filter((r) => r.total == null).length);
  assert.ok(rows.every((r) => r.room));
});
