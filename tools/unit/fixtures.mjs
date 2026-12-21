// Shared helpers for the unit tests: the real plan and a tiny hand-made one.
import { readFileSync } from 'node:fs';

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
export const realPlan = () => json('../../src/plan/palace1.json');
export const comforter = () => json('../../src/plan/comforter.json');

// one horizontal wall y 0-0.1 (rooms o above, a below), a 1 m door at x 2-3 with a leaf; items are added per test
export function miniPlan(extra = {}) {
  return {
    meta: {},
    slabs: [],
    balconies: [],
    rooms: [
      {
        id: 'a',
        poly: [
          [0, 0.1],
          [6, 0.1],
          [6, 4],
          [0, 4],
        ],
      },
      {
        id: 'o',
        poly: [
          [0, -3],
          [6, -3],
          [6, 0],
          [0, 0],
        ],
      },
    ],
    walls: [
      {
        id: 'wn',
        from: [0, 0],
        to: [6, 0],
        t: 0.1,
        grow: 'S',
        openings: [
          { id: 'd1', type: 'door', at: 2, w: 1, leaf: { hinge: 'start', swing: 'S', open: 90 } },
        ],
      },
    ],
    blocks: [],
    items: [],
    ...extra,
  };
}
