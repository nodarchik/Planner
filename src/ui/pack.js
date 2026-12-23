// Client pack: one print-ready document (Save as PDF) built from the drawings and tables the modes print, plus the files.
import { renderer, state } from '../scene.js';
import { composer } from '../post.js';
import { setPhoto } from '../pathtracer.js';
import { plan } from '../plan/plan.js';
import { VIEWER } from '../plan/access.js';
import { ensureProducts } from '../plan/products.js';
import { COLUMNS } from '../plan/lists.js';
import { COLUMNS as NOTE_COLUMNS, notesRows } from '../plan/notes.js';
import { DISCLAIMER } from '../plan/disclaimer.js';
import { download } from './download.js';
import { showToast } from './toast.js';
import { lang, noteText, planName, t } from '../i18n.js';

// added last, the named sizes after the default one: Chrome lets a later unnamed @page override them
const PAGE_STYLE = ['', ' pk-a4', ' pk-a3']
  .map((n) => `@page${n}{size:${n === ' pk-a3' ? 'A3' : 'A4'} landscape;margin:10mm}`)
  .join('');
const esc = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );
let dlg, pageStyle, sheets, wardrobe, electrical, back;

// the drawing modules, loaded once; a client link never opens their modes, only prints them
async function load() {
  await ensureProducts();
  [{ sheets }, wardrobe, electrical] = await Promise.all([
    import('./lists.js'),
    import('./wardrobe.js'),
    import('./electrical.js'),
  ]);
}

// a column of numbers has its heading on the right too
const table = (cols, rows) => {
  const num = (c) => (rows.some((r) => typeof r[c.key] === 'number') ? ' class="num"' : '');
  return `<table><thead><tr>${cols.map((c) => `<th${num(c)}>${esc(t(c.title))}</th>`).join('')}</tr></thead><tbody>${rows
    .map(
      (r) =>
        `<tr>${cols
          .map((c) => {
            const v = r[c.key];
            if (typeof v !== 'number') return `<td>${esc(v ?? '')}</td>`;
            return `<td class="num">${c.m ? v.toFixed(2) : v}</td>`;
          })
          .join('')}</tr>`,
    )
    .join('')}</tbody></table>`;
};
const section = (title, body, size = 'a4') =>
  `<section class="pk-page pk-${size}"><h2 class="pk-title">${esc(title)}</h2>${body}</section>`;

// the current view as a picture; the render goes first so the canvas is still filled
function snapshot() {
  if (state.photo) setPhoto(false);
  composer.render();
  return renderer.domElement.toDataURL('image/jpeg', 0.9);
}

function electricalPages() {
  const e = electrical.printSheet();
  if (e.empty) return '';
  const [x, y, w, h] = e.box,
    k = e.mm / 20;
  const ui = (body) =>
      `<div id="elecui" class="${lang === 'ka' ? 'ka' : ''}" style="--ew:${w * k};--eh:${h * k}">${body}</div>`,
    page = (size, body) => `<section class="pk-page pk-${size} pk-elec">${body}</section>`,
    view = `<div id="eview"><svg id="esvg" class="dims-on" viewBox="${x} ${y} ${w} ${h}"><g id="ezoom">${e.svg}</g></svg></div>`,
    side = `<div id="eside"><div id="etitle">${e.title}</div><div id="elegend">${e.legend}</div></div>`,
    sched = `<div id="esched">${e.schedule}</div>`;
  if (!e.split)
    return page(e.paper.toLowerCase(), ui(`<div id="emain">${view}${side}</div>${sched}`));
  return (
    page('a3', ui(`<div id="emain">${view}</div><p class="pk-cap">${esc(e.caption)}</p>`)) +
    page('a4', ui(side + sched))
  );
}

// a budget without a single price is only zeros
const priced = () => sheets.rows('budget').some((r) => r.unit != null);

// { budget, notes }: the two parts that are left out unless asked for
function html(opts) {
  const date = new Date().toISOString().slice(0, 10),
    name = planName(plan.meta),
    parts = [
      `<section class="pk-page pk-a4 pk-cover"><h1>${esc(name)}</h1><p>${date}</p><img src="${snapshot()}" alt=""></section>`,
    ];
  const floor = sheets.plan();
  parts.push(`<section class="pk-page pk-${floor.paper.toLowerCase()}">${floor.html}</section>`);
  parts.push(electricalPages());
  for (const it of plan.items) parts.push(wardrobe.printHtml(it.id));
  const furniture = sheets.rows('furniture');
  // the client has no use for type codes and ids
  const cols = COLUMNS.furniture.filter((c) => c.key !== 'type' && c.key !== 'id');
  if (furniture.length) parts.push(section(t('Furniture'), table(cols, furniture)));
  if (plan.rooms.length)
    parts.push(
      section(
        t('Surfaces'),
        `<table>${sheets.surfaceTotals()}</table><h3>${esc(t('Surfaces per room'))}</h3><table>${sheets.surfaceRooms()}</table>`,
      ),
    );
  if (opts.budget && !VIEWER && priced())
    parts.push(`<div class="pk-page pk-a4">${sheets.shopping()}</div>`);
  const notes =
    opts.notes && !VIEWER
      ? notesRows(plan, { openOnly: true }).map((r) => ({ ...r, text: noteText(r.text) }))
      : [];
  // only open notes are listed, so number, room and text are enough; the last page shares their sheet when it fits
  const noteCols = NOTE_COLUMNS.filter((c) => ['n', 'roomName', 'text'].includes(c.key));
  parts.push(
    `<section class="pk-page pk-a4">${notes.length ? `<h2 class="pk-title">${esc(t('Open notes'))}</h2>${table(noteCols, notes)}` : ''}<div class="pk-disc"><h2 class="pk-title">${esc(t('Please read'))}</h2>${DISCLAIMER.map((s) => `<p>${esc(t(s))}</p>`).join('')}</div></section>`,
  );
  return parts.join('');
}

// how to return to the mode that printing has to leave; null when in none
function currentMode() {
  const click = (id) => () => document.getElementById(id).click();
  if (state.walk) return state.resumeWalk;
  if (state.leaveElec) return click('electrical');
  if (state.leaveWardrobe) return click('wardrobe');
  return state.photo ? () => setPhoto(true) : null;
}

export async function prepare(opts = {}) {
  await load();
  back = currentMode();
  state.leaveWalk?.();
  state.leaveElec?.();
  state.leaveWardrobe?.();
  let box = document.getElementById('lsprint');
  if (!box) {
    box = Object.assign(document.createElement('div'), { id: 'lsprint' });
    document.body.append(box);
  }
  box.innerHTML = html(opts);
  await Promise.all([...box.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  document.body.classList.add('ls-printing');
  pageStyle?.remove();
  pageStyle = Object.assign(document.createElement('style'), { textContent: PAGE_STYLE });
  document.head.append(pageStyle);
  return box;
}
export function done() {
  document.body.classList.remove('ls-printing');
  pageStyle?.remove();
  pageStyle = null;
  const box = document.getElementById('lsprint');
  if (box) box.innerHTML = '';
  back?.();
  back = null;
}

const failed = (e) => {
  console.error(e);
  showToast(t('Could not load this panel. Check your connection and try again.'), {
    id: 'lazyfail',
    ms: 5000,
  });
};
async function print(opts) {
  dlg.close();
  try {
    await prepare(opts);
  } catch (e) {
    return failed(e);
  }
  addEventListener('afterprint', done, { once: true });
  window.print();
}

function files(opts) {
  const ids = ['furniture', 'wardrobe', 'electrical', 'surfaces'];
  if (opts.budget) ids.push('budget');
  if (opts.notes) ids.push('notes');
  return ids.filter((id) => sheets.rows(id).length);
}
const choices = () => ({
  budget: !!dlg.querySelector('#pk-budget')?.checked,
  notes: !!dlg.querySelector('#pk-notes')?.checked,
});
const FILE_NAME = {
  furniture: 'Furniture',
  wardrobe: 'Wardrobe parts',
  electrical: 'Electrical',
  surfaces: 'Surfaces',
  budget: 'Budget',
  notes: 'Notes',
};
function drawFiles() {
  const box = dlg.querySelector('.pk-files');
  const button = (label, onClick) =>
    Object.assign(document.createElement('button'), {
      type: 'button',
      textContent: label,
      onclick: onClick,
    });
  box.replaceChildren(
    button('DXF', () => {
      const f = sheets.dxf();
      download(f.name, f.text, 'application/dxf');
    }),
    ...files(choices()).map((id) => {
      const b = button(`CSV · ${t(FILE_NAME[id])}`, () => {
        const f = sheets.csv(id);
        download(f.name, f.text, 'text/csv;charset=utf-8');
      });
      b.dataset.file = id;
      return b;
    }),
  );
}

function mount() {
  dlg = document.createElement('dialog');
  dlg.className = 'sheet pk-dlg';
  dlg.id = 'pack';
  dlg.setAttribute('aria-labelledby', 'pk-title');
  const option = (id, label) =>
    VIEWER ? '' : `<label><input type="checkbox" id="${id}"> ${esc(label)}</label>`;
  dlg.innerHTML = `<div class="sheet-head"><h2 id="pk-title" class="panel-title">${esc(t('Client pack'))}</h2><button type="button" id="pk-close">${esc(t('Close'))}</button></div>
    <p>${esc(t('Cover, 2D plan, electrical plan, wardrobes, furniture and surfaces in one document. Choose "Save as PDF" in the print window.'))}</p>
    ${option('pk-budget', t('Add the budget'))}<p id="pk-noprice" hidden>${esc(t('No prices yet, so the budget is left out. Add them in Lists > Budget.'))}</p>${option('pk-notes', t('Add the open notes'))}
    <button type="button" id="pk-print">${esc(t('Make the document (print / PDF)'))}</button>
    <h3>${esc(t('Files'))}</h3><div class="pk-files"></div>`;
  document.body.append(dlg);
  dlg.querySelector('#pk-close').onclick = () => dlg.close();
  dlg.querySelector('#pk-print').onclick = () => print(choices());
  dlg.onchange = drawFiles;
  dlg.addEventListener('keydown', (e) => e.stopPropagation());
}

export async function open() {
  try {
    await load();
  } catch (e) {
    return failed(e);
  }
  if (!dlg) mount();
  const none = !VIEWER && !priced(),
    budget = dlg.querySelector('#pk-budget');
  if (budget) {
    budget.disabled = none;
    if (none) budget.checked = false;
    dlg.querySelector('#pk-noprice').hidden = !none;
  }
  drawFiles();
  dlg.showModal();
}

// test hook, like window.__lists
window.__pack = { prepare, done };
