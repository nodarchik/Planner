import test from 'node:test';
import assert from 'node:assert/strict';
import {
  loadProductsData,
  productSize,
  cornerSofaRects,
  ALIKANTE,
  KIND_H,
} from '../../src/plan/products.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
loadProductsData({
  products: [
    { id: 1, title: 'Corner', kind: 'cornerSofa', w: 3, d: 1.8 },
    { id: 634, title: 'Alikante', kind: 'cornerSofa', w: 3.2, d: 1.7 },
    { id: 2, title: 'Table', kind: 'table', w: 1.4, wMax: 2, d: 0.8, h: 0.74 },
    { id: 3, title: 'Chair', kind: 'chair', w: 0.5, d: 0.5 },
  ],
});

test('productSize: unknown id gives null', () => {
  assert.equal(productSize({ product: 999 }), null);
});

test('productSize: own height wins, else the kind default; extended uses the larger width', () => {
  assert.equal(productSize({ product: 2 }).h, 0.74);
  assert.equal(productSize({ product: 3 }).h, KIND_H.chair);
  assert.equal(productSize({ product: 2 }).w, 1.4);
  assert.equal(productSize({ product: 2, extended: true }).w, 2);
  assert.equal(productSize({ product: 3, extended: true }).w, 0.5); // no wMax: stays
});

test('loadProductsData keeps the first catalog when called again', () => {
  const m = loadProductsData({ products: [{ id: 77, title: 'x', kind: 'chair', w: 1, d: 1 }] });
  assert.ok(!m.has(77));
});

test('cornerSofaRects chaise R: back block along the south, chaise at the east end', () => {
  const s = productSize({ product: 1 }),
    [back, chaise] = cornerSofaRects({ product: 1, chaise: 'R' }, s);
  // d 1.8 → back depth min(0.98, 0.99); chaise width clamp(w * 0.3) = 0.9
  assert.deepEqual([back.a0, back.a1], [-1.5, 1.5]);
  near(back.b0, 0.9 - 0.98);
  near(back.b1, 0.9);
  near(chaise.a0, 0.6);
  near(chaise.a1, 1.5);
  near(chaise.b0, -0.9);
  near(chaise.b1, 0.9 - 0.98);
});

test('cornerSofaRects chaise L mirrors R across the middle; no chaise key means R', () => {
  const s = productSize({ product: 1 }),
    R = cornerSofaRects({ product: 1, chaise: 'R' }, s),
    L = cornerSofaRects({ product: 1, chaise: 'L' }, s),
    def = cornerSofaRects({ product: 1 }, s);
  assert.deepEqual(def, R);
  near(L[1].a0, -R[1].a1);
  near(L[1].a1, -R[1].a0);
  assert.deepEqual([L[1].b0, L[1].b1], [R[1].b0, R[1].b1]);
  assert.deepEqual(L[0], R[0]);
});

test('cornerSofaRects Alikante (634) uses its own constants and needs chaise R explicitly', () => {
  const s = productSize({ product: 634 }),
    [back, chaise] = cornerSofaRects({ product: 634, chaise: 'R' }, s);
  near(back.b1 - back.b0, ALIKANTE.backDepth);
  near(chaise.a1 - chaise.a0, 3.2 - ALIKANTE.chaiseStart);
  near(chaise.a1, 1.6);
  const [, left] = cornerSofaRects({ product: 634 }, s);
  near(left.a0, -1.6); // anything but "R" puts the chaise west
});
