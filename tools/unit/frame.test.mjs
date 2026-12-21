import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import * as THREE from 'three';

register('./stub-loader.mjs', import.meta.url);
let frame;
before(async () => ({ frame } = await import('../../src/plan/frame.js')));

const near = (a, b, m = '') => assert.ok(Math.abs(a - b) < 1e-5, `${m} ${a} vs ${b}`); // float32 vertices
// the four wall directions: [name, frame args]
const CASES = [
  ['north wall, item faces south', { axis: 'x', a0: 1, back: 0, dir: 1 }],
  ['south wall, item faces north', { axis: 'x', a0: 1, back: 5, dir: -1 }],
  ['west wall, item faces east', { axis: 'y', a0: 2, back: 0, dir: 1 }],
  ['east wall, item faces west', { axis: 'y', a0: 2, back: 8, dir: -1 }],
];

for (const [name, args] of CASES) {
  test(`P maps local (u, d) to the plan and back: ${name}`, () => {
    const f = frame(args);
    for (const [u, d] of [
      [0, 0],
      [0.7, 0.3],
      [1.5, 0.45],
    ]) {
      const [x, y] = f.P(u, d);
      const [uu, dd] =
        args.axis === 'x'
          ? [x - args.a0, (y - args.back) * args.dir]
          : [y - args.a0, (x - args.back) * args.dir];
      near(uu, u, 'u');
      near(dd, d, 'd');
    }
  });

  test(`rect covers the same corners as P: ${name}`, () => {
    const f = frame(args),
      r = f.rect(0.2, 0.1, 1.2, 0.5),
      a = f.P(0.2, 0.1),
      b = f.P(1.2, 0.5);
    near(r[0], Math.min(a[0], b[0]));
    near(r[1], Math.min(a[1], b[1]));
    near(r[2], Math.max(a[0], b[0]));
    near(r[3], Math.max(a[1], b[1]));
  });

  test(`geo moves a local (u, h, d) vertex to world (x, h, z): ${name}`, () => {
    const f = frame(args),
      g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0.7, 1.1, 0.3, 1, 0, 0, 0, 0, 1], 3),
    );
    f.geo(g);
    const [x, z] = f.P(0.7, 0.3);
    near(g.attributes.position.getX(0), x);
    near(g.attributes.position.getY(0), 1.1);
    near(g.attributes.position.getZ(0), z);
  });
}

test('face turns a +Z-facing model to the front on every wall', () => {
  const rot = (f) => f.face;
  assert.equal(rot(frame(CASES[0][1])), 0);
  assert.equal(rot(frame(CASES[1][1])), Math.PI);
  assert.equal(rot(frame(CASES[2][1])), Math.PI / 2);
  assert.equal(rot(frame(CASES[3][1])), -Math.PI / 2);
});
