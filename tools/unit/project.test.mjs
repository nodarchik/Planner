import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sameApartment,
  importQuestion,
  setProject,
  storageKey,
  validId,
  withProject,
} from '../../src/plan/project.js';
import { withDefaults } from '../../src/plan/plan.js';
import { realPlan } from './fixtures.mjs';

test('apartment id rule', () => {
  for (const id of ['palace1', 'demo', 'a', '1-b', 'a'.repeat(40)]) assert.ok(validId(id), id);
  for (const id of ['', '-a', 'A', 'a_b', 'a.b', 'a/b', '../x', 'a'.repeat(41), undefined, ['a']])
    assert.ok(!validId(id), String(id));
});

test('palace1 keeps its storage keys and api URLs', () => {
  for (const name of [
    'plan-patch-v1',
    'plan-base-v1',
    'plan-variants-v1',
    'plan-unsent',
    'plan-rev',
    'plan-synced',
    'plan-unbuilt',
    'chat-history-v1',
    'chat-rev',
    'chat-unsent',
    'chat-current',
    'chat-index-v1',
    'style-v3',
    'sun-v1',
  ])
    assert.equal(storageKey(name), 'palace1-' + name);
  assert.equal(withProject('/api/plan'), '/api/plan');
});

test('another apartment has its own keys and api URLs', () => {
  setProject('demo');
  assert.equal(storageKey('plan-patch-v1'), 'planner:demo:plan-patch-v1');
  assert.equal(withProject('/api/plan'), '/api/plan?p=demo');
  assert.equal(withProject('/api/history?id=x'), '/api/history?id=x&p=demo');
  setProject('palace1');
});

test('defaults fill missing meta keys and leave a complete plan as it is', () => {
  const plan = realPlan();
  assert.equal(withDefaults(plan), plan);
  const bare = withDefaults({
    meta: {},
    rooms: [
      {
        poly: [
          [0, 0],
          [4, 2],
        ],
      },
    ],
  });
  assert.deepEqual(bare.meta.sunTarget, [2, 0, 1]);
  assert.equal(bare.meta.north, null);
  assert.ok(bare.meta.sun.month && bare.meta.site.lat);
});

test('import asks before a file that is not the open apartment replaces it', () => {
  const plan = realPlan(),
    renamed = { ...plan, meta: { ...plan.meta, name: 'Other' } },
    fewer = { ...plan, rooms: plan.rooms.slice(1) };
  assert.ok(sameApartment(structuredClone(plan), [plan]));
  assert.ok(sameApartment(fewer, [plan, fewer]));
  assert.ok(!sameApartment(renamed, [plan]));
  assert.ok(!sameApartment(fewer, [plan]));
  assert.ok(!sameApartment({ rooms: plan.rooms }, [plan]));
  assert.equal(importQuestion(structuredClone(plan), [plan]), null);
  const q = importQuestion(renamed, [plan]);
  assert.ok(q.includes('"Other"') && q.includes(`"${plan.meta.name}"`) && /Replace/.test(q), q);
  assert.ok(importQuestion(fewer, [plan]).includes('Replace'));
});
