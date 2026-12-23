import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureProducts } from '../../src/plan/products.js';

// plain node rejects the JSON import (no import attribute), which stands in for a failed chunk
test('ensureProducts: a failed load is not cached', async () => {
  const first = ensureProducts();
  await assert.rejects(first);
  const second = ensureProducts();
  assert.notEqual(second, first);
  await assert.rejects(second);
});
