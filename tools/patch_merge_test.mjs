// Unit check of mergePatch (src/plan/patch.js). Usage: node tools/patch_merge_test.mjs  (exit 1 on failure)
import { mergePatch } from '../src/plan/patch.js';
let bad = 0;
const check = (name, ok, extra) => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ' - ' + JSON.stringify(extra)));
  if (!ok) bad++;
};
const L = (o = {}) => ({ set: {}, unset: {}, add: [], remove: [], ...o });
const items = (o) => ({ items: L(o) });
const sent = items({ set: { x: { p: 1, q: 1 } } });

let r = mergePatch(
  items({ set: { x: { p: 1, q: 2 }, y: { z: 5 } } }),
  items({ set: { x: { p: 9, q: 1 } } }),
  sent,
);
check(
  'disjoint fields on one item: client p, server q and y',
  r.conflicts === 0 &&
    r.patch.items.set.x.p === 9 &&
    r.patch.items.set.x.q === 2 &&
    r.patch.items.set.y.z === 5,
  r,
);

r = mergePatch(items({ set: { x: { p: 2, q: 1 } } }), items({ set: { x: { p: 9, q: 1 } } }), sent);
check(
  'same field both sides: client wins, 1 conflict',
  r.conflicts === 1 && r.patch.items.set.x.p === 9,
  r,
);

r = mergePatch(items({ set: { x: { p: 1, q: 1 } } }), items({ set: { x: { p: 9, q: 1 } } }), sent);
check(
  'same value change on one side only is no conflict',
  r.conflicts === 0 && r.patch.items.set.x.p === 9,
  r,
);

r = mergePatch(
  items({ set: { y: { z: 5 } }, add: [{ id: 'n1', a: 1 }] }),
  items({ set: { x: { p: 1, q: 1 } } }),
  sent,
);
check(
  'server-only changes kept (a field the server dropped and the client left alone is dropped)',
  r.conflicts === 0 &&
    r.patch.items.set.y.z === 5 &&
    r.patch.items.add.length === 1 &&
    !r.patch.items.set.x,
  r,
);

r = mergePatch(
  items({ add: [{ id: 'sA', v: 1 }] }),
  items({ set: { x: { p: 1, q: 1 } }, add: [{ id: 'cA', v: 2 }] }),
  sent,
);
check(
  'client add and server add of different ids: both',
  r.patch.items.add
    .map((i) => i.id)
    .sort()
    .join() === 'cA,sA' && r.conflicts === 0,
  r,
);

r = mergePatch(
  items({ add: [{ id: 'chair-2', v: 1 }] }),
  items({ add: [{ id: 'chair-2', v: 2 }] }),
  sent,
  { items: [{ id: 'chair' }] },
);
check(
  'same id added on both sides, different: both kept, client item renamed',
  r.patch.items.add.length === 2 &&
    r.patch.items.add.find((i) => i.id === 'chair-2').v === 1 &&
    r.patch.items.add.find((i) => i.id === 'chair-3').v === 2 &&
    r.renamed.length === 1 &&
    r.renamed[0].from === 'chair-2' &&
    r.renamed[0].to === 'chair-3' &&
    r.conflicts === 0,
  r,
);
r = mergePatch(
  items({
    add: [
      { id: 'chair-2', v: 1 },
      { id: 'chair-3', v: 5 },
    ],
  }),
  items({
    add: [
      { id: 'chair-2', v: 2 },
      { id: 'chair-4', v: 6 },
    ],
  }),
  sent,
);
check(
  'rename picks the next id free across server and local ids',
  r.renamed[0].to === 'chair-5' && r.patch.items.add.length === 4,
  r,
);
r = mergePatch(
  items({ add: [{ id: 'chair-2', v: 1 }] }),
  items({ add: [{ id: 'chair-2', v: 1 }] }),
  sent,
);
check(
  'identical add on both sides: one copy, no rename, no conflict',
  r.patch.items.add.length === 1 && !r.renamed.length && r.conflicts === 0,
  r,
);
r = mergePatch(
  items({ add: [{ id: 'lamp-2', v: 1 }] }),
  items({
    add: [
      { id: 'lamp-2', v: 2 },
      { id: 'sw-1', type: 'switch', ctrl: ['lamp-2', 'other'] },
    ],
    set: { sw0: { ctrl: ['lamp-2'] } },
  }),
  sent,
);
check(
  'ctrl references to a renamed item are rewritten in the client items and edits',
  r.patch.items.add.find((i) => i.id === 'sw-1').ctrl.join() === 'lamp-3,other' &&
    r.patch.items.set.sw0.ctrl.join() === 'lamp-3' &&
    r.patch.items.add.find((i) => i.id === 'lamp-2').v === 1,
  r,
);
r = mergePatch(
  items({ add: [{ id: 'lamp-2', v: 1, ctrl: ['lamp-2'] }] }),
  items({
    add: [
      { id: 'lamp-2', v: 2 },
      { id: 'lamp-3', v: 3 },
    ],
  }),
  sent,
);
check(
  'the server own refs to the old id are left alone',
  r.patch.items.add.find((i) => i.id === 'lamp-2').ctrl.join() === 'lamp-2',
  r,
);
r = mergePatch(
  items({ set: { x: { p: 1, q: 2 } } }),
  items({ set: { x: { p: 1, q: 1 } } }),
  items({ set: { x: { p: 1, q: 1 } } }),
);
check(
  'undo-style: local back at the ancestor keeps the server change',
  r.patch.items.set.x.q === 2 && r.conflicts === 0,
  r,
);
r = mergePatch(items({ set: { x: { p: 1, q: 2 } } }), items({ set: { x: { p: 1 } } }), sent);
check(
  'undo-style: client reverted a field it had set (sent had it): the revert wins',
  !('q' in r.patch.items.set.x) && r.patch.items.set.x.p === 1,
  r,
);
r = mergePatch(
  items({ add: [{ id: 'n', v: 1 }] }),
  items({ add: [] }),
  items({ add: [{ id: 'n', v: 1 }] }),
);
check(
  'undo-style: client removed an item it had added, server also has it: removed',
  !(r.patch.items?.add || []).length,
  r,
);

r = mergePatch(
  items({ set: { x: { p: 3, q: 1 } } }),
  items({ set: { x: { p: 1, q: 1 } }, remove: ['gone'] }),
  sent,
);
check(
  'client remove vs server set of another item: removal kept',
  r.patch.items.remove.join() === 'gone' && r.patch.items.set.x.p === 3,
  r,
);
r = mergePatch(items({ remove: ['x'] }), items({ set: { x: { p: 9, q: 1 } } }), sent);
check(
  'client edit of an item the server removed: server removal wins, no set',
  r.patch.items.remove.join() === 'x' && !r.patch.items.set.x,
  r,
);
r = mergePatch(items({ set: { x: { p: 3 } } }), items({ remove: ['x'] }), items({}));
check(
  'client removes an item the server edited: removal wins',
  r.patch.items.remove.join() === 'x' && !r.patch.items.set.x,
  r,
);

const pub = { meta: { a: 1, b: 1, c: 1 } };
r = mergePatch(
  { meta: { a: 1, b: 2, c: 1 } },
  { meta: { a: 5, b: 1, c: 1 } },
  { meta: { a: 1, b: 1, c: 1 } },
  pub,
);
check(
  'meta merges per key',
  r.patch.meta.a === 5 && r.patch.meta.b === 2 && r.patch.meta.c === 1 && r.conflicts === 0,
  r,
);
r = mergePatch(
  { meta: { a: 1, b: 2, c: 1 } },
  { meta: { a: 1, b: 7, c: 1 } },
  { meta: { a: 1, b: 1, c: 1 } },
  pub,
);
check(
  'meta same key both sides: client wins, 1 conflict',
  r.patch.meta.b === 7 && r.conflicts === 1,
  r,
);
r = mergePatch({ meta: { a: 1, b: 2, c: 1 } }, { meta: { a: 5, b: 1, c: 1 } }, null, pub);
check(
  'meta, sent null (no earlier meta): only changed-from-server keys count',
  r.patch.meta.a === 5,
  r,
);

r = mergePatch({ views: [1], floors: [2] }, { views: [3] }, { views: [1] });
check(
  'whole keys: client changed wins, other kept',
  JSON.stringify(r.patch.views) === '[3]' && JSON.stringify(r.patch.floors) === '[2]',
  r,
);

r = mergePatch(items({ set: { x: { p: 2, q: 2 } } }), items({ set: { x: { p: 9 } } }), null);
check(
  'unknown sent: client value wins per field, server rest kept, conflict counted',
  r.patch.items.set.x.p === 9 && r.patch.items.set.x.q === 2 && r.conflicts === 1,
  r,
);
r = mergePatch(items({ set: { y: { z: 1 } } }), null, undefined);
check('unknown sent and empty local: server kept', r.patch.items.set.y.z === 1, r);

r = mergePatch(
  items({ set: { x: { p: 1, q: 1 } } }),
  items({ set: { x: { q: 1 } }, unset: { x: ['p'] } }),
  sent,
);
check(
  'client unset wins over unchanged server value',
  JSON.stringify(r.patch.items.unset) === '{"x":["p"]}' &&
    r.patch.items.set.x.q === 1 &&
    !('p' in r.patch.items.set.x),
  r,
);
// photos of a note merge by key
{
  const ph = (...k) => k.map((key) => ({ key, w: 1, h: 1 })),
    P = (a) => items({ set: { 'pin-1': { photos: a } } }),
    keys = (r) => (r.patch.items?.set?.['pin-1']?.photos || []).map((q) => q.key).join(),
    base = P(ph('a'));
  let q = mergePatch(P(ph('a', 'b')), P(ph('a', 'c')), base);
  check(
    'photos: both add, union, server first, no conflict',
    keys(q) === 'a,b,c' && q.conflicts === 0,
    q,
  );
  q = mergePatch(P(ph('a', 'b')), P(ph()), base);
  check('photos: server adds, client removes one: removal stays', keys(q) === 'b', q);
  q = mergePatch(P(ph()), P(ph('a', 'c')), base);
  check('photos: server removes, client adds: removal stays', keys(q) === 'c', q);
  q = mergePatch(P(ph()), P(ph()), base);
  check(
    'photos: both remove the same, nothing left',
    !keys(q) && q.patch.items.unset['pin-1'].includes('photos'),
    q,
  );
  q = mergePatch(P(ph('b')), P(ph('a', 'c')), undefined);
  check('photos: no base, union', keys(q) === 'b,a,c', q);
}
// photos of a note that travels in "add" (notes are never in the published plan)
{
  const ph = (...k) => k.map((key) => ({ key, w: 1, h: 1 })),
    A = (o) => items({ add: [{ id: 'pin-1', type: 'pin', pos: [1, 1], text: 't', ...o }] }),
    keys = (r) =>
      (r.patch.items.add.find((i) => i.id === 'pin-1')?.photos || []).map((q) => q.key).join(),
    one = (r) => r.patch.items.add.length === 1;
  const base = A({ photos: ph('a') });
  let q = mergePatch(A({ photos: ph('a', 'b') }), A({ photos: ph('a', 'c') }), base);
  check(
    'add path: both add a different photo, with base',
    keys(q) === 'a,b,c' && q.conflicts === 0 && one(q),
    q,
  );
  q = mergePatch(A({ photos: ph('a', 'b') }), A({ photos: ph('a', 'c') }), undefined);
  check(
    'add path: both add a different photo, no base',
    keys(q) === 'a,b,c' && q.conflicts === 0 && one(q),
    q,
  );
  q = mergePatch(A({ photos: ph('a', 'b') }), A({}), base);
  check(
    'add path: server adds, client removes all: only the server addition stays',
    keys(q) === 'b' && q.conflicts === 0,
    q,
  );
  q = mergePatch(A({}), A({}), base);
  check('add path: both remove the same, no photos', keys(q) === '' && q.conflicts === 0, q);
  q = mergePatch(A({ photos: 'oops' }), A({ photos: ph('a', 'c') }), base);
  check(
    'add path: non-array photos on the server counts as none',
    keys(q) === 'c' && q.conflicts === 0,
    q,
  );
  q = mergePatch(A({ photos: ph('a', 'b') }), A({ photos: 5 }), base);
  check('add path: non-array photos on the client counts as none', keys(q) === 'b', q);
  q = mergePatch(A({ text: 'srv', photos: ph('a', 'b') }), A({ photos: ph('a', 'c') }), base);
  check(
    'add path: client changed only photos, server text kept',
    q.patch.items.add[0].text === 'srv' && keys(q) === 'a,b,c' && q.conflicts === 0,
    q,
  );
  q = mergePatch(
    A({ text: 'srv', photos: ph('a') }),
    A({ text: 'me', photos: ph('a', 'c') }),
    base,
  );
  check(
    'add path: text changed on both sides is one conflict',
    q.conflicts === 1 && q.patch.items.add[0].text === 'me' && keys(q) === 'a,c',
    q,
  );
}
process.exitCode = bad ? 1 : 0;
