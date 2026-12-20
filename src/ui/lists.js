// Lists mode: furniture, wardrobe parts and electrical counts as tables with CSV download. A tab is one entry of TABS.
import { state } from '../scene.js';
import { plan } from '../plan/plan.js';
import { setPhoto } from '../pathtracer.js';
import { applyCut } from './toolbar.js';
import { setMove } from './editor.js';
import { LISTS_HINT, resetHint, setHint } from './hint.js';
import { builtSizes } from './dims.js';
import { fixedLamps } from './electrical3d.js';
import { ensureProducts } from '../plan/products.js';
import { COLUMNS, electricalRows, furnitureRows, toCsv, wardrobeRows } from '../plan/lists.js';
import { download } from './download.js';

// name, label, file, rows(): add a tab by adding one line
const TABS = [
  {
    id: 'furniture',
    label: 'Furniture',
    file: 'palace1-furniture.csv',
    rows: () => furnitureRows(plan, builtSizes()),
  },
  {
    id: 'wardrobe',
    label: 'Wardrobe parts',
    file: 'palace1-wardrobe-parts.csv',
    rows: () => wardrobeRows(plan),
  },
  {
    id: 'electrical',
    label: 'Electrical',
    file: 'palace1-electrical.csv',
    rows: () => electricalRows(plan, fixedLamps()),
  },
];
const $ = (id) => document.getElementById(id),
  tabOf = (id) => TABS.find((t) => t.id === id) || TABS[0],
  cell = (c, v) => (v == null ? '' : c.m && typeof v === 'number' ? v.toFixed(2) : String(v));
let root,
  tab = TABS[0].id;

function mount() {
  root = document.createElement('aside');
  root.id = 'lsui';
  root.hidden = true;
  root.setAttribute('aria-label', 'Lists');
  root.innerHTML = `<div class="ls-head"><b>Lists</b><div class="seg" id="lsTabs" role="group" aria-label="List">${TABS.map((t) => `<button type="button" data-tab="${t.id}" aria-pressed="false">${t.label}</button>`).join('')}</div><span class="ls-sp"></span><button type="button" id="lsCsv">Download CSV</button><button type="button" id="lsClose" aria-label="Close Lists" title="Close (Esc)">✕</button></div><div class="ls-scroll"><table id="lsTable"></table></div>`;
  document.body.append(root);
  $('lsTabs').onclick = (ev) => {
    const b = ev.target.closest('button');
    if (b) setTab(b.dataset.tab);
  };
  $('lsCsv').onclick = () => download(tabOf(tab).file, csv(tab), 'text/csv;charset=utf-8');
  $('lsClose').onclick = () => close();
  addEventListener('keydown', (ev) => {
    if (state.lists && ev.key === 'Escape') {
      ev.preventDefault();
      close();
    }
  });
}
const rows = (id) => tabOf(id).rows(),
  csv = (id) => toCsv(COLUMNS[tabOf(id).id], rows(id));
function draw() {
  const cols = COLUMNS[tab],
    tbl = $('lsTable'),
    esc = (s) =>
      s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  tbl.innerHTML = `<caption class="sr-only">${tabOf(tab).label}</caption><thead><tr>${cols.map((c) => `<th scope="col">${esc(c.title)}</th>`).join('')}</tr></thead><tbody>${rows(
    tab,
  )
    .map(
      (r) =>
        `<tr>${cols.map((c) => `<td${typeof r[c.key] === 'number' ? ' class="num"' : ''}>${esc(cell(c, r[c.key]))}</td>`).join('')}</tr>`,
    )
    .join('')}</tbody>`;
  for (const b of root.querySelectorAll('[data-tab]'))
    b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
}
function setTab(id) {
  tab = tabOf(id).id;
  if (state.lists) draw();
  return tab;
}
export async function open() {
  if (state.lists) return;
  state.leaveWalk?.();
  state.leaveElec?.();
  state.leaveWardrobe?.();
  if (state.photo) setPhoto(false);
  applyCut(false);
  setMove(false);
  await ensureProducts();
  if (state.lists) return;
  if (!root) mount();
  state.lists = true;
  state.leaveLists = close;
  state.listsDraw = draw;
  root.hidden = false;
  $('lists').setAttribute('aria-pressed', 'true');
  setHint(LISTS_HINT);
  draw();
}
export function close() {
  if (!state.lists) return;
  state.lists = false;
  state.leaveLists = null;
  state.listsDraw = null;
  root.hidden = true;
  $('lists').setAttribute('aria-pressed', 'false');
  resetHint();
  state.dirty = true;
}
$('lists').onclick = () => (state.lists ? close() : open());

// test hook, like window.__elec
window.__lists = {
  open,
  close,
  get on() {
    return state.lists;
  },
  tab: (name) => setTab(name),
  rows: (name) => rows(name),
  csv: (name) => csv(name),
};
