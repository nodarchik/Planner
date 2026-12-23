// Unit checks of the assistant's pure helpers (history rewrites, item rooms) without a browser. Usage: node tools/chat_unit_test.mjs  (exit 1 on failure)
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { itemRooms, roomNear } from '../src/plan/rooms.js';

let fails = 0;
const check = (name, ok, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra === '' ? '' : ' — ' + extra));
  if (!ok) fails++;
};
// chathistory.js reads import.meta.env and the toast module; load a patched copy
const src = readFileSync(new URL('../src/ui/chathistory.js', import.meta.url), 'utf8')
  .replace(/^import .*toast.*$/m, 'const showToast = () => {}, toggleBadge = () => {};')
  .replace('../plan/project.js', new URL('../src/plan/project.js', import.meta.url).href)
  .replace('../i18n.js', new URL('../src/i18n.js', import.meta.url).href)
  .replaceAll('import.meta.env', '({})');
const tmp = join(mkdtempSync(join(tmpdir(), 'chh-')), 'chathistory.mjs');
writeFileSync(tmp, src);
const { compactOld, dropPlanCopies, COMPACT_MIN } = await import(tmp);
const plan = JSON.parse(readFileSync(new URL('../src/plan/palace1.json', import.meta.url), 'utf8'));

// 1. a context block that nests a room block goes whole, no stray closing tag
const ctx = '[[CONTEXT]]\nlists\n[[ROOM bed1]]\nItems\n[[/ROOM]]\n[[/CONTEXT]]\n\nRequest: x',
  room = '[[ROOM bath]]\nItems\n[[/ROOM]]\n\nRequest: y';
const gone = dropPlanCopies([
  { role: 'user', content: ctx },
  { role: 'assistant', content: [{ type: 'text', text: 'ok' }] },
  { role: 'user', content: room },
  { role: 'assistant', content: [{ type: 'text', text: 'ok' }] },
  { role: 'user', content: 'plain' },
]);
const flat = JSON.stringify(gone);
check(
  'plan copies are replaced without a stray closing tag',
  !/\[\[\/?(CONTEXT|ROOM)/.test(flat) &&
    gone[0].content.endsWith('Request: x') &&
    gone[2].content.endsWith('Request: y'),
  gone[0].content,
);

// 2. nearest room for items that fit no polygon
const m = itemRooms(plan),
  other = [...m].filter(([, v]) => v.room === 'other').map(([id]) => id);
check(
  'items left in other have no room outline within 1 m',
  other.every((id) => {
    const at = m.get(id).at;
    return !at || roomNear(plan, at[0], at[1]) === null;
  }),
  other.join(),
);
check(
  'items outside every polygon but near one get that room (laundry, wardrobe-corridor, robot-parking are not in other)',
  !other.some((id) => ['laundry', 'wardrobe-corridor', 'robot-parking'].includes(id)),
  other.join(),
);
check('roomNear: a far point has no room', roomNear(plan, 100, 100) === null);

// 4. batch compaction: below the threshold nothing changes, above it everything at once, then stable
const use = (id, name, content) => [
  { role: 'assistant', content: [{ type: 'tool_use', id, name, input: {} }] },
  { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] },
  { role: 'assistant', content: [{ type: 'text', text: 'done' }] },
];
const checks = (n) =>
  JSON.stringify({
    applied: 1,
    new_checks_not_passing: Array.from({ length: n }, (_, i) => ({
      id: 'c' + i,
      text: 'x'.repeat(40),
    })),
  });
const conv = (n) =>
  [].concat(
    ...[0, 1, 2, 3].map((t) => [
      { role: 'user', content: 'turn ' + t },
      ...use('a' + t, 'apply_changes', checks(n)),
    ]),
  );
const small = conv(5),
  big = conv(60);
const s1 = compactOld(small),
  s2 = compactOld(s1);
check(
  'below the threshold two sends leave the history byte-identical',
  JSON.stringify(s1) === JSON.stringify(small) && JSON.stringify(s2) === JSON.stringify(small),
);
const b1 = compactOld(big),
  b2 = compactOld(b1);
check(
  'above the threshold old turns are compacted once',
  JSON.stringify(big).length - JSON.stringify(b1).length >= COMPACT_MIN &&
    JSON.stringify(b1).includes('entries omitted]') &&
    !JSON.stringify(b1.slice(0, 6)).includes('"c1"') &&
    JSON.stringify(b1.slice(-6)) === JSON.stringify(big.slice(-6)),
);
check('and the next send leaves it byte-identical', JSON.stringify(b2) === JSON.stringify(b1));
process.exitCode = fails ? 1 : 0;
