// Lists mode: furniture, wardrobe parts and electrical counts as tables with CSV download. A tab is one entry of TABS.
import { state } from '../scene.js';
import { plan } from '../plan/plan.js';
import { PROJECT } from '../plan/project.js';
import { VIEWER } from '../plan/access.js';
import { setPhoto } from '../pathtracer.js';
import { applyCut } from './toolbar.js';
import { edit, setMove } from './editor.js';
import { LISTS_HINT, resetHint, setHint } from './hint.js';
import { builtSizes } from './dims.js';
import { fixedLamps } from './electrical3d.js';
import { ensureProducts } from '../plan/products.js';
import { COLUMNS, electricalRows, furnitureRows, toCsv, wardrobeRows } from '../plan/lists.js';
import { BUDGET_COLUMNS, budgetCsvRows, budgetRows, budgetTotals, money } from '../plan/budget.js';
import {
  PART_NAMES,
  SURFACE_COLUMNS,
  finishName,
  finishTotals,
  roomSurfaces,
  surfaceCsvRows,
  wasteOf,
} from '../plan/surfaces.js';
import { PRODUCTS } from '../plan/products.js';
import { drawing } from '../plan/plan2d.js';
import { toDxf } from '../plan/dxf.js';
import { paperMm, sizeMm, toSvg } from './plan2d.js';
import { download } from './download.js';
import { showToast } from './toast.js';
import { COLUMNS as NOTE_COLUMNS, notesRows } from '../plan/notes.js';
import { cancelPlace, mountNotes, notesDraw, showNote } from './notes.js';
import { DISCLAIMER_SHORT } from '../plan/disclaimer.js';
import { lang, msg, planName, t } from '../i18n.js';

// name, label, file, rows(): add a tab by adding one line
const TABS = [
  {
    id: 'furniture',
    label: msg('Furniture'),
    file: `${PROJECT}-furniture.csv`,
    rows: () => furnitureRows(plan, builtSizes()),
  },
  {
    id: 'wardrobe',
    label: msg('Wardrobe parts'),
    file: `${PROJECT}-wardrobe-parts.csv`,
    rows: () => wardrobeRows(plan),
  },
  {
    id: 'electrical',
    label: msg('Electrical'),
    file: `${PROJECT}-electrical.csv`,
    rows: () => electricalRows(plan, fixedLamps()),
  },
  {
    id: 'budget',
    label: msg('Budget'),
    file: `${PROJECT}-budget.csv`,
    rows: () => budgetRows(plan, PRODUCTS),
    cols: BUDGET_COLUMNS,
    csvRows: budgetCsvRows,
  },
  {
    id: 'surfaces',
    label: msg('Surfaces'),
    file: `${PROJECT}-surfaces.csv`,
    rows: () => roomSurfaces(plan),
    cols: SURFACE_COLUMNS,
    csvRows: (r) => surfaceCsvRows(r, wasteOf(plan)),
  },
  {
    id: 'notes',
    label: msg('Notes'),
    file: `${PROJECT}-notes.csv`,
    rows: () => notesRows(plan),
    cols: NOTE_COLUMNS,
  },
  { id: 'plan2d', label: msg('2D plan'), file: `${PROJECT}-plan.svg`, view: true },
];
const $ = (id) => document.getElementById(id),
  tabOf = (id) => TABS.find((x) => x.id === id) || TABS[0],
  cell = (c, v) => (v == null ? '' : c.m && typeof v === 'number' ? v.toFixed(2) : String(v));
const esc = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );
let root,
  pageStyle,
  toBuyOnly = false,
  tab = TABS[0].id,
  planFur = true,
  planDims = true,
  planNotes = false;

function mount() {
  root = document.createElement('aside');
  root.id = 'lsui';
  root.hidden = true;
  root.setAttribute('aria-label', t('Lists'));
  root.innerHTML = `<div class="ls-head"><b>${t('Lists')}</b><span class="ls-sp"></span><button type="button" id="lsPrint" hidden>${t('Print shopping list')}</button><button type="button" id="lsCsv">${t('Download CSV')}</button><button type="button" id="lsDxf" hidden>${t('Download DXF')}</button><button type="button" id="lsClose" aria-label="${t('Close Lists')}" title="${t('Close (Esc)')}">✕</button><div class="seg" id="lsTabs" role="group" aria-label="${t('List')}">${TABS.map((x) => `<button type="button" data-tab="${x.id}" aria-pressed="false">${t(x.label)}</button>`).join('')}</div></div><div class="ls-scroll"><div id="lsSum" hidden></div><table id="lsTable"></table><div id="lsPlan" hidden></div><div id="lsNotes" hidden></div></div>`;
  document.body.append(root);
  $('lsTabs').onclick = (ev) => {
    const b = ev.target.closest('button');
    if (b) setTab(b.dataset.tab);
  };
  $('lsCsv').onclick = () =>
    tabOf(tab).view
      ? download(tabOf(tab).file, planSvg(), 'image/svg+xml')
      : download(tabOf(tab).file, csv(tab), 'text/csv;charset=utf-8');
  $('lsDxf').onclick = () =>
    download(`${PROJECT}-plan.dxf`, toDxf(planDrawing()), 'application/dxf');
  $('lsPrint').onclick = () => print();
  $('lsSum').onchange = (ev) => {
    if (ev.target.id === 'lsWaste') return wasteEdit(ev.target);
    if (['lsFur', 'lsDims', 'lsNotesOn'].includes(ev.target.id)) {
      planFur = $('lsFur').checked;
      planDims = $('lsDims').checked;
      planNotes = $('lsNotesOn').checked;
      return planDraw();
    }
    if (ev.target.id !== 'lsToBuy') return;
    toBuyOnly = ev.target.checked;
    refresh();
  };
  $('lsTable').onchange = (ev) => budgetEdit(ev.target);
  mountNotes($('lsNotes'));
  addEventListener('afterprint', printDone);
  $('lsClose').onclick = () => close();
  addEventListener('keydown', (ev) => {
    if (state.lists && ev.key === 'Escape' && !ev.defaultPrevented) {
      ev.preventDefault();
      // Esc in a field commits it (blur fires change); the next Esc closes
      if (ev.target.matches?.('#lsui input:not([type=checkbox]), #lsui textarea')) ev.target.blur();
      else close();
    }
  });
}
const rows = (id) => tabOf(id).rows(),
  csv = (id) => {
    const x = tabOf(id),
      r = rows(id);
    return toCsv(x.cols || COLUMNS[x.id], x.csvRows ? x.csvRows(r) : r);
  };

/* ---------- Budget tab ---------- */
const gel = (v) => `${money(v)} GEL`,
  shown = (r) => !(toBuyOnly && r.bought);
// what the apartment says about its own prices (meta.notes.prices), as a line above the budget
function priceNote() {
  const text = (lang === 'ka' && plan.meta.ka?.notes?.prices) || plan.meta.notes?.prices;
  return text ? `<p class="ls-note">${esc(text)}</p>` : '';
}
function budgetDraw() {
  const rs = rows('budget'),
    groups = [];
  $('lsSum').innerHTML =
    `${priceNote()}<div class="ls-tot"><span>${t('Total')} <b id="lsTotal"></b></span><span>${t('Bought')} <b id="lsBought"></b></span><span>${t('To buy')} <b id="lsToBuyAmt"></b></span></div><div class="ls-miss"><span id="lsMissing"></span><label><input type="checkbox" id="lsToBuy"> ${t('To buy only')}</label></div>`;
  $('lsToBuy').checked = toBuyOnly;
  for (const r of rs) {
    if (groups.at(-1)?.room !== r.room) groups.push({ room: r.room, rows: [] });
    groups.at(-1).rows.push(r);
  }
  $('lsTable').innerHTML =
    `<caption class="sr-only">${t('Budget')}</caption><thead><tr>${[msg('Item'), msg('Shop'), msg('Price, GEL'), msg('Qty'), msg('Total, GEL'), msg('Bought')].map((c) => `<th scope="col">${t(c)}</th>`).join('')}</tr></thead>${groups
      .map(
        (g) =>
          `<tbody data-room="${esc(g.room)}"><tr class="ls-room"><th colspan="4" scope="colgroup">${esc(g.room)}</th><td class="num" data-sub></td><td></td></tr>${g.rows
            .map(
              (r) =>
                `<tr data-id="${esc(r.id)}"><td>${esc(r.label)}</td><td class="ls-shop">${esc(r.shop)}</td><td><input type="number" min="0" step="any" inputmode="decimal" data-f="price" aria-label="${esc(t('Price of {0}', r.label))}" placeholder="${r.source === 'shop' ? esc(r.unit) : ''}" value="${r.source === 'item' ? r.unit : ''}"></td><td><input type="number" min="1" step="1" data-f="qty" aria-label="${esc(t('Quantity of {0}', r.label))}" value="${r.qty}"></td><td class="num" data-tot></td><td><input type="checkbox" data-f="bought" aria-label="${esc(t('{0} bought', r.label))}"${r.bought ? ' checked' : ''}></td></tr>`,
            )
            .join('')}</tbody>`,
      )
      .join('')}`;
  if (VIEWER) for (const i of $('lsTable').querySelectorAll('input')) i.disabled = true; // read only
  refresh();
}
// totals, subtotals, "no price" marks and the filter, without rebuilding the rows (keeps focus while tabbing)
function refresh() {
  const rs = rows('budget'),
    sums = budgetTotals(rs),
    by = new Map(rs.map((r) => [r.id, r]));
  $('lsTotal').textContent = gel(sums.total);
  $('lsBought').textContent = gel(sums.bought);
  $('lsToBuyAmt').textContent = gel(sums.toBuy);
  $('lsMissing').textContent = !sums.missing
    ? t('All items have a price')
    : sums.missing > 1
      ? t('{0} items without a price', sums.missing)
      : t('{0} item without a price', sums.missing);
  for (const tr of $('lsTable').querySelectorAll('tr[data-id]')) {
    const r = by.get(tr.dataset.id);
    if (!r) continue;
    tr.hidden = !shown(r);
    tr.classList.toggle('ls-none', r.total == null);
    tr.querySelector('[data-tot]').textContent = r.total == null ? t('no price') : money(r.total);
  }
  for (const g of $('lsTable').querySelectorAll('tbody[data-room]')) {
    const name = g.dataset.room,
      mine = rs.filter((r) => r.room === name),
      sum = mine.filter(shown).reduce((a, r) => a + (r.total || 0), 0);
    g.hidden = !mine.some(shown);
    g.querySelector('[data-sub]').textContent = money(Math.round(sum * 100) / 100);
  }
}
// one field of a Budget row -> the item key, through the editor's edit() (undo, summary, sync, persistence)
function budgetEdit(el) {
  if (VIEWER) return;
  const id = el.closest('tr[data-id]')?.dataset.id,
    it = plan.items.find((i) => i.id === id),
    f = el.dataset.f;
  if (!it || !f) return;
  let old = {
      price: it.price,
      qty: it.qty > 1 ? it.qty : undefined,
      bought: it.bought || undefined,
    }[f],
    show = () => {
      if (f === 'bought') el.checked = !!old;
      else el.value = old ?? (f === 'qty' ? 1 : '');
    };
  let v;
  if (f === 'bought') v = el.checked || undefined;
  else if (f === 'qty') {
    const n = Math.round(parseFloat(el.value));
    if (el.validity.badInput || !(n >= 1)) return show(); // invalid or empty: keep the old quantity
    v = n > 1 ? n : undefined;
  } else if (el.validity.badInput)
    return show(); // text, "1 200": keep the old price
  else if (el.value.trim() === '') v = undefined;
  else {
    const n = parseFloat(el.value);
    if (!(n >= 0)) return show();
    v = n;
  }
  if (v === old) return show();
  edit(
    () => {
      if (v === undefined) delete it[f];
      else it[f] = v;
    },
    { none: true },
  );
  old = v;
  show();
  refresh();
}
/* ---------- Surfaces tab ---------- */
const SURF_NOTES = [
  msg(
    'Walls behind furniture, cabinets, mirrors and the bath are counted in full. Openings (doors, windows, arches) come off at their real height; reveals are not counted.',
  ),
  msg(
    'Decor tile panels count as their own finish and come off the wall finish. Wall edges with no wall (open to the next room) are not counted.',
  ),
  msg(
    'Floor: where floor areas overlap, the one on top counts; balconies use their stored area. Ceiling = room area (trays ignored).',
  ),
  msg(
    'Free-standing column faces are not counted (about 2.4 m²). Arches are counted as rectangles.',
  ),
  msg(
    'Tiles = area with waste ÷ tile area (0.60 × 1.20 m), rounded up. Boxes are not computed: the pack size is unknown.',
  ),
];
const m2 = (v) => (typeof v === 'number' ? v.toFixed(2) : '');
function surfacesDraw() {
  $('lsSum').innerHTML =
    `<label class="ls-waste">${t('Waste')} <input type="number" id="lsWaste" min="0" max="100" step="any" inputmode="decimal" value="${wasteOf(plan)}"> %</label><table id="lsTotals"></table>${SURF_NOTES.map((n) => `<p class="ls-note">${esc(t(n))}</p>`).join('')}`;
  $('lsWaste').disabled = VIEWER;
  surfaceTotals();
  $('lsTable').innerHTML = surfaceRoomsHtml();
}
function surfaceRoomsHtml() {
  const groups = [];
  for (const r of rows('surfaces')) {
    if (groups.at(-1)?.room !== r.room) groups.push({ room: r.room, rows: [] });
    groups.at(-1).rows.push(r);
  }
  return `<caption class="sr-only">${t('Surfaces per room')}</caption><thead><tr>${[msg('Part'), msg('Finish'), msg('Area, m²'), msg('Length, m')].map((c, i) => `<th scope="col"${i > 1 ? ' class="num"' : ''}>${t(c)}</th>`).join('')}</tr></thead>${groups
    .map(
      (g) =>
        `<tbody><tr class="ls-room"><th colspan="4" scope="colgroup">${esc(g.room)}</th></tr>${g.rows
          .map(
            (r) =>
              `<tr><td>${t(PART_NAMES[r.part])}</td><td>${esc(finishName(r.finish))}</td><td class="num">${m2(r.m2)}</td><td class="num">${m2(r.m)}</td></tr>`,
          )
          .join('')}</tbody>`,
    )
    .join('')}`;
}
// totals table: rebuilt when the waste changes, the waste field itself stays
function surfaceTotals() {
  $('lsTotals').innerHTML = surfaceTotalsHtml();
}
function surfaceTotalsHtml() {
  const sums = finishTotals(rows('surfaces'), wasteOf(plan));
  return `<caption>${t('All rooms, per finish (waste {0} %)', wasteOf(plan))}</caption><thead><tr>${[msg('Finish'), msg('Net, m²'), msg('Waste, m²'), msg('To order, m²'), msg('Tiles')].map((c, i) => `<th scope="col"${i ? ' class="num"' : ''}>${t(c)}</th>`).join('')}</tr></thead><tbody>${sums.list
    .map(
      (f) =>
        `<tr><td>${esc(finishName(f.finish))}</td><td class="num">${m2(f.net)}</td><td class="num">${m2(f.waste)}</td><td class="num">${m2(f.withWaste)}</td><td class="num">${f.tiles ?? ''}</td></tr>`,
    )
    .join(
      '',
    )}<tr><td>${t('Skirting, m')}</td><td class="num">${m2(sums.skirting)}</td><td></td><td></td><td></td></tr></tbody>`;
}
// waste % -> meta.surfaces.waste through the editor's edit(); invalid input keeps the old value
function wasteEdit(el) {
  if (VIEWER) return;
  const old = plan.meta.surfaces?.waste,
    n = parseFloat(el.value);
  let v;
  if (el.validity.badInput) v = old;
  else if (el.value.trim() === '') v = undefined;
  else v = n >= 0 && n <= 100 ? n : old;
  if (v !== old)
    edit(
      () => {
        if (v === undefined) {
          delete plan.meta.surfaces.waste;
          if (!Object.keys(plan.meta.surfaces).length) delete plan.meta.surfaces;
        } else plan.meta.surfaces = { ...plan.meta.surfaces, waste: v };
      },
      { none: true },
    );
  el.value = wasteOf(plan);
  surfaceTotals();
}
/* ---------- 2D plan tab ---------- */
const planDrawing = () => drawing(plan, { furniture: planFur, dims: planDims, notes: planNotes }),
  planSvg = () => {
    const dr = planDrawing();
    return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(sizeMm(toSvg(dr), dr))}`;
  };
function planDraw() {
  $('lsSum').innerHTML =
    `<div class="ls-miss"><span>${t('A3 landscape, scale 1:50, dimensions in metres')}</span><label><input type="checkbox" id="lsFur"${planFur ? ' checked' : ''}> ${t('Furniture')}</label><label><input type="checkbox" id="lsDims"${planDims ? ' checked' : ''}> ${t('Dimensions')}</label><label><input type="checkbox" id="lsNotesOn"${planNotes ? ' checked' : ''}> ${t('Notes')}</label></div>`;
  $('lsPlan').replaceChildren(toSvg(planDrawing()));
}
// printable areas in mm (landscape, 10 mm margins)
const PAPER = { A4: [277, 188], A3: [400, 276] };
// the plan SVG at 1:50 with a title block and a 1 m scale bar; 1:100 when too big for A3.
// Lists prints A3 with the block at the bottom right; the client pack (fit) centres the drawing and uses A4 when it is enough
function planPrintHtml(dr = planDrawing(), fit = false) {
  const [w50, h50] = paperMm(dr),
    half = w50 > 400 || h50 > 276,
    k = half ? 0.5 : 1,
    w = +(w50 * k).toFixed(2),
    h = +(h50 * k).toFixed(2),
    date = new Date().toISOString().slice(0, 10),
    holder = document.createElement('div');
  // beside the drawing (74 mm block) or under it (40 mm block)
  const inside = ([pw, ph]) => (w <= pw - 74 && h <= ph) || (w <= pw && h <= ph - 40),
    paper = fit && inside(PAPER.A4) ? 'A4' : 'A3',
    below = fit && w > PAPER[paper][0] - 74;
  const svg = sizeMm(toSvg(dr), dr);
  svg.setAttribute('width', `${w}mm`);
  svg.setAttribute('height', `${h}mm`);
  holder.append(svg);
  const scale = half
    ? t('Scale 1:100 · A3')
    : paper === 'A4'
      ? t('Scale 1:50 · A4')
      : t('Scale 1:50 · A3');
  const html = `<section class="lsp-plan${fit ? ` pk-fit${below ? ' pk-below' : ''}` : ''}"${fit ? ` style="width:${PAPER[paper][0]}mm;height:${PAPER[paper][1]}mm"` : ''}><div class="lsp-svg" style="width:${w}mm;height:${h}mm">${holder.innerHTML}</div><div class="lsp-title"><b>${esc(planName(plan.meta))} · ${t('floor plan')}</b><span>${scale}</span><span>${date}</span><span>${t('Dimensions in metres')}</span><i class="lsp-bar" title="1 m"${half ? ' style="width:10mm"' : ''}></i><span class="lsp-1m">${t('0 — 1 m')}</span><span>${t(DISCLAIMER_SHORT)}</span></div></section>`;
  return fit ? { html, paper } : html;
}
// A4 portrait shopping list: rooms as sections, tick box, totals (shows the current filter)
function printHtml(all) {
  const rs = rows('budget').filter((r) => all || shown(r)),
    sums = budgetTotals(rs),
    rooms = [...new Set(rs.map((r) => r.room))];
  return `<section class="lsp-page"><header><h1>${t('Shopping list')}</h1><span>${esc(planName(plan.meta))}</span></header>${priceNote()}${rooms
    .map((room) => {
      const mine = rs.filter((r) => r.room === room);
      return `<h2>${esc(room)}</h2><table><thead><tr><th class="tk"></th><th>${t('Item')}</th><th>${t('Shop')}</th><th class="num">${t('Qty')}</th><th class="num">${t('Price')}</th><th class="num">${t('Total')}</th></tr></thead><tbody>${mine
        .map(
          (r) =>
            `<tr><td class="tk">${r.bought ? '☑' : '☐'}</td><td>${esc(r.label)}</td><td>${esc(r.shop)}</td><td class="num">${r.qty}</td><td class="num">${r.unit == null ? t('no price') : money(r.unit)}</td><td class="num">${r.total == null ? '' : money(r.total)}</td></tr>`,
        )
        .join(
          '',
        )}<tr class="sub"><td colspan="5">${esc(room)}</td><td class="num">${money(sums.byRoom[room] || 0)}</td></tr></tbody></table>`;
    })
    .join(
      '',
    )}<p class="lsp-tot"><b>${toBuyOnly && !all ? t('To buy') : t('Total')} ${gel(sums.total)}</b> · ${t('bought {0}', gel(sums.bought))} · ${t('to buy {0}', gel(sums.toBuy))}${sums.missing ? ` · ${t('{0} without a price', sums.missing)}` : ''}</p></section>`;
}
function print() {
  const isPlan = tabOf(tab).view;
  let box = $('lsprint');
  if (!box) {
    box = Object.assign(document.createElement('div'), { id: 'lsprint' });
    document.body.append(box);
  }
  box.innerHTML = isPlan ? planPrintHtml() : printHtml();
  document.body.classList.add('ls-printing');
  pageStyle?.remove();
  pageStyle = Object.assign(document.createElement('style'), {
    textContent: isPlan
      ? '@page{size:A3 landscape;margin:10mm}'
      : '@page{size:A4 portrait;margin:12mm}',
  });
  document.head.append(pageStyle);
  window.print();
}
function printDone() {
  document.body.classList.remove('ls-printing');
  pageStyle?.remove();
  pageStyle = null;
  const b = $('lsprint');
  if (b) b.innerHTML = '';
}

function drawNow() {
  const cols = COLUMNS[tab],
    tbl = $('lsTable');
  const isBudget = tab === 'budget',
    isSurf = tab === 'surfaces',
    isPlan = tab === 'plan2d',
    isNotes = tab === 'notes';
  $('lsNotes').hidden = !isNotes;
  $('lsSum').hidden = !(isBudget || isSurf || isPlan);
  $('lsPrint').hidden = !(isBudget || isPlan);
  $('lsPrint').textContent = isPlan ? t('Print / save PDF (A3, 1:50)') : t('Print shopping list');
  $('lsDxf').hidden = !isPlan;
  $('lsCsv').textContent = isPlan ? t('Download SVG') : t('Download CSV');
  $('lsPlan').hidden = !isPlan;
  tbl.hidden = isPlan || isNotes;
  if (isNotes) {
    $('lsSum').hidden = true;
    notesDraw();
    for (const b of root.querySelectorAll('[data-tab]'))
      b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
    return;
  }
  if (isBudget || isSurf || isPlan) {
    isPlan ? planDraw() : isBudget ? budgetDraw() : surfacesDraw();
    for (const b of root.querySelectorAll('[data-tab]'))
      b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
    return;
  }
  tbl.innerHTML = `<caption class="sr-only">${t(tabOf(tab).label)}</caption><thead><tr>${cols.map((c) => `<th scope="col">${esc(t(c.title))}</th>`).join('')}</tr></thead><tbody>${rows(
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
// build.js calls this bare: a bad transient plan must not abort buildAll
function draw() {
  try {
    drawNow();
  } catch (e) {
    console.error(e);
  }
}
function setTab(id) {
  tab = tabOf(id).id;
  if (state.lists) draw();
  return tab;
}
export async function open() {
  if (state.lists) return;
  try {
    await ensureProducts();
  } catch (e) {
    console.error(e);
    showToast(t('Could not load the Lists data. Check your connection and try again.'), {
      id: 'lazyfail',
      ms: 5000,
    });
    return;
  }
  if (state.lists) return;
  state.leaveWalk?.();
  state.leaveElec?.();
  state.leaveWardrobe?.();
  if (state.photo) setPhoto(false);
  applyCut(false);
  setMove(false);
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
  cancelPlace();
  root.hidden = true;
  $('lists').setAttribute('aria-pressed', 'false');
  resetHint();
  state.dirty = true;
}
$('lists').onclick = () => (state.lists ? close() : open());
// a badge or a note row: open Lists on the Notes tab and highlight the note
state.openNote = async (id) => {
  await open();
  setTab('notes');
  showNote(id);
};

// the parts of these tabs that the client pack prints and offers as files
export const sheets = {
  rows: (id) => rows(id),
  csv: (id) => ({ name: tabOf(id).file, text: csv(id) }),
  dxf: () => ({
    name: `${PROJECT}-plan.dxf`,
    text: toDxf(drawing(plan, { furniture: true, dims: true })),
  }),
  plan: () => planPrintHtml(drawing(plan, { furniture: true, dims: true }), true),
  shopping: () => printHtml(true),
  surfaceTotals: surfaceTotalsHtml,
  surfaceRooms: surfaceRoomsHtml,
};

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
  totals: () => budgetTotals(rows('budget')),
  surfaceTotals: () => finishTotals(rows('surfaces'), wasteOf(plan)),
  print,
  printDone,
};
