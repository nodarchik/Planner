import test from 'node:test';
import assert from 'node:assert/strict';
import { footprints, wallTurn } from '../../src/plan/footprints.js';
import { planGeom, bbox } from '../../src/plan/geom.js';
import { loadProductsData, productSize, cornerSofaRects } from '../../src/plan/products.js';
import { miniPlan, realPlan } from './fixtures.mjs';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);
const nearAll = (a, b) => a.forEach((v, i) => near(v, b[i]));
const fp = (plan, id) => footprints(plan, planGeom(plan)).find((f) => f.id === id);

loadProductsData({ products: [{ id: 1, title: 'Corner', kind: 'cornerSofa', w: 3, d: 1.8 }] });

test('a coffee table keeps its size at rot 0 and swaps width and depth at rot 90', () => {
  const at = (rot) =>
    fp(miniPlan({ items: [{ id: 'c', type: 'coffee', pos: [5, 5], rot }] }), 'c').rects[0];
  nearAll(at(0), [4.6, 4.775, 5.4, 5.225]);
  nearAll(at(90), [4.775, 4.6, 5.225, 5.4]);
});

test('resize scales a free item about its centre', () => {
  const r = fp(
    miniPlan({ items: [{ id: 'c', type: 'coffee', pos: [5, 5], resize: [2, 1, 1] }] }),
    'c',
  ).rects[0];
  nearAll(r, [4.2, 4.775, 5.8, 5.225]);
});

test('kinds: a chair is a seat, a nightstand is solid and 0.45 square', () => {
  const plan = miniPlan({
    items: [
      { id: 'ch', type: 'chair', pos: [1, 1] },
      { id: 'ns', type: 'nightstand', pos: [3, 1] },
    ],
  });
  assert.equal(fp(plan, 'ch').kind, 'seat');
  assert.equal(fp(plan, 'ns').kind, 'solid');
  nearAll(fp(plan, 'ns').rects[0], [2.775, 0.775, 3.225, 1.225]);
});

test('a bed anchored to a wall covers width x (length + 0.17) out from the wall face', () => {
  const plan = miniPlan({
    items: [
      {
        id: 'bed',
        type: 'bed',
        size: [1.6, 2],
        anchor: { wall: 'wn', side: 'S', offset: 3, gap: 0 },
      },
    ],
  });
  nearAll(fp(plan, 'bed').rects[0], [2.2, 0.1, 3.8, 2.27]);
});

test('a deep wall item gets a rect from the wall face; shallow ones (< 0.2) leave no footprint', () => {
  const plan = miniPlan({
    items: [
      { id: 'cab', type: 'cabinet', wall: 'wn', side: 'S', from: 1, to: 2, depth: 0.5 },
      { id: 'shelf', type: 'cabinet', wall: 'wn', side: 'S', from: 4, to: 5, depth: 0.1 },
    ],
  });
  nearAll(fp(plan, 'cab').rects[0], [1, 0.1, 2, 0.6]);
  assert.equal(fp(plan, 'shelf'), undefined);
});

test('wall item resize keeps its back on the wall and stays centred along it', () => {
  const plan = miniPlan({
    items: [
      {
        id: 'cab',
        type: 'cabinet',
        wall: 'wn',
        side: 'S',
        from: 1,
        to: 2,
        depth: 0.5,
        resize: [2, 1, 1.5],
      },
    ],
  });
  nearAll(fp(plan, 'cab').rects[0], [0.5, 0.1, 2.5, 0.85]);
});

test('a rotated bathtub keeps its back edge on the wall face', () => {
  const plan = miniPlan({
    items: [
      { id: 'tub', type: 'bathtub', wall: 'wn', side: 'S', from: 1, to: 2.7, depth: 0.7, rot: 30 },
    ],
  });
  const tn = wallTurn(plan.items[0], planGeom(plan));
  assert.ok(tn);
  near(fp(plan, 'tub').rects[0][1], 0.1, 1e-9);
});

// local rect (a along width, b along depth) → plan bbox, turning rot degrees clockwise about (x, y)
const turned = (r, [x, y], rot, [sa = 1, sb = 1] = []) => {
  const t = (rot * Math.PI) / 180,
    pts = [
      [r.a0, r.b0],
      [r.a1, r.b0],
      [r.a1, r.b1],
      [r.a0, r.b1],
    ].map(([a, b]) => {
      [a, b] = [a * sa, b * sb];
      return [x + a * Math.cos(t) - b * Math.sin(t), y + a * Math.sin(t) + b * Math.cos(t)];
    });
  return bbox(pts);
};

for (const chaise of ['R', 'L'])
  for (const rot of [0, 90, 180, 270])
    for (const rs of [undefined, [1.25, 1, 1.5]])
      test(`corner sofa footprint: chaise ${chaise}, rot ${rot}${rs ? ', resize ' + rs : ''}`, () => {
        const it = {
            id: 's',
            type: 'product',
            product: 1,
            chaise,
            pos: [5, 5],
            rot,
            ...(rs ? { resize: rs } : {}),
          },
          got = fp(miniPlan({ items: [it] }), 's').rects,
          want = cornerSofaRects(it, productSize(it)).map((r) =>
            turned(r, [5, 5], rot, rs ? [rs[0], rs[2]] : []),
          );
        assert.equal(got.length, 2);
        got.forEach((g, i) => nearAll(g, want[i]));
      });

test('real plan: every footprint rect is finite and ordered (x1 < x2, y1 < y2)', () => {
  const plan = realPlan();
  for (const f of footprints(plan, planGeom(plan)))
    for (const [x1, y1, x2, y2] of f.rects) {
      assert.ok([x1, y1, x2, y2].every(Number.isFinite), f.id);
      assert.ok(x1 < x2 && y1 < y2, f.id);
    }
});
