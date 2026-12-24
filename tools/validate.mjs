// npm run validate — schema check + reference checks for a plan file (argument, default src/plan/palace1.json)
import fs from 'fs';
import Ajv from 'ajv';
import { planErrors } from '../src/plan/validate.js';
const file = process.argv.slice(2).find((a) => !a.startsWith('--')) || 'src/plan/palace1.json';
const plan = JSON.parse(fs.readFileSync(file, 'utf8')),
  schema = JSON.parse(fs.readFileSync('src/plan/schema.json', 'utf8'));
const comforterData = JSON.parse(fs.readFileSync('src/plan/comforter.json', 'utf8'));
const check = new Ajv({ allErrors: true, strict: false }).compile(schema);
check(plan);
const errors = planErrors(plan, check.errors, new Set(comforterData.products.map((p) => p.id)));
if (errors.length) {
  console.error(errors.map((e) => '✗ ' + e).join('\n'));
  process.exit(1);
}
console.log(
  `plan OK — ${plan.rooms.length} rooms, ${plan.walls.length} walls, ${plan.items.length} items`,
);

// geometric checks: listed; errors and warnings fail the run only with --strict; findings in meta.accepted do not
const { loadProductsData } = await import('../src/plan/products.js');
loadProductsData(comforterData);
const { runChecks, summary } = await import('../src/plan/checks.js');
const list = runChecks(plan),
  s = summary(list);
for (const c of list)
  if (c.severity !== 'ok' || process.argv.includes('--all'))
    console.log(
      `${c.severity === 'error' ? '✗' : c.severity === 'warn' ? '!' : c.severity === 'accepted' ? '~' : '✓'} ${c.item.padEnd(20)} ${c.check.padEnd(38)} ${String(c.value).padEnd(16)} required ${c.required}${c.note ? '   (' + c.note + ')' : ''}${c.accepted ? '   [accepted: ' + c.accepted + ']' : ''}`,
    );
console.log(
  `checks: ${s.error} errors, ${s.warn} warnings, ${s.ok} passed, ${s.accepted} accepted`,
);
if ((s.error || s.warn) && process.argv.includes('--strict')) process.exitCode = 1;
