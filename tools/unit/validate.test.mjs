import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const run = (plan) => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'val-')), 'plan.json');
  fs.writeFileSync(file, JSON.stringify(plan));
  return spawnSync(process.execPath, ['tools/validate.mjs', file], { encoding: 'utf8' });
};

test('a bed without materials is an error, not a crash in the browser', () => {
  const plan = JSON.parse(fs.readFileSync('src/plan/demo.json', 'utf8'));
  assert.equal(run(plan).status, 0);
  delete plan.items.find((i) => i.type === 'bed').materials;
  const r = run(plan);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /item demo-bed: bed needs "materials"/);
});
