// Plan notes panel: design notes + the automatic checks (replaces the hand-written clearance table). Click a row to outline the item in red.
import * as THREE from 'three';
import { scene, state } from '../scene.js';
import { plan } from '../plan/plan.js';
import { DEFAULT_ID, PROJECT } from '../plan/project.js';
import { VIEWER } from '../plan/access.js';
import { runChecks, summary } from '../plan/checks.js';
import { itemGroups } from '../items/index.js';
import { rebuildPT } from '../pathtracer.js';
import { lang, t } from '../i18n.js';

const marks = [];
function clearMarks() {
  if (!marks.length) return;
  marks.splice(0).forEach((m) => {
    scene.remove(m);
    m.geometry.dispose();
    m.material.dispose();
  });
  state.dirty = true;
}
function highlight(id) {
  clearMarks();
  for (const g of itemGroups.get(id) || []) {
    const b = new THREE.BoxHelper(g, 0xd0342c);
    b.material.depthTest = false;
    b.material.transparent = true;
    b.renderOrder = 11;
    scene.add(b);
    marks.push(b);
  }
  rebuildPT();
}

// palace1's own ids: a build without its plan drops them
const FIXABLE_ITEMS = new Set(
  import.meta.env.VITE_SHIP_PALACE1 ? ['basin-wc', 'w-east@1.69', 'closet-b1'] : [],
);
function resolveWarnings() {
  const ed = window.__editor;
  if (!import.meta.env.VITE_SHIP_PALACE1 || !ed) return;
  const r2 = (v) => Math.round(v * 100) / 100;
  ed.edit(() => {
    const byId = (id) => plan.items.find((i) => i.id === id);
    const basin = byId('basin-wc');
    if (basin && basin.depth > 0.3) basin.depth = 0.3;
    const coffee = byId('coffee-living');
    if (coffee && Array.isArray(coffee.pos) && (coffee.pos[0] > 12.4 || coffee.pos[1] > 1.5)) {
      const nx = Math.min(coffee.pos[0], 12.4),
        ny = Math.min(coffee.pos[1], 1.5);
      const dx = nx - coffee.pos[0],
        dy = ny - coffee.pos[1];
      coffee.pos = [r2(nx), r2(ny)];
      for (const decoId of ['bowl-coffee', 'books-coffee']) {
        const d = byId(decoId);
        if (d && Array.isArray(d.pos)) d.pos = [r2(d.pos[0] + dx), r2(d.pos[1] + dy)];
      }
    }
    const armchair = byId('armchair-living');
    if (armchair && Array.isArray(armchair.pos) && armchair.pos[1] < 3.15) {
      armchair.pos = [armchair.pos[0], 3.15];
    }
    const plant = byId('plant-fig');
    if (plant && Array.isArray(plant.pos) && plant.pos[1] < 3.75) {
      plant.pos = [plant.pos[0], 3.75];
    }
    const closet = byId('closet-b1');
    if (closet && closet.unitDepth > 0.5) closet.unitDepth = 0.5;
    for (const sd of Object.values((closet && closet.sides) || {}))
      if (sd && sd.depth > 0.5) sd.depth = 0.5;
  });
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// checks.js keeps English (meta.accepted matches by it): translated here
function said(text) {
  let m;
  if (text !== 'Overlaps a wall' && (m = /^Overlaps (.+)$/.exec(text)))
    return t('Overlaps {0}', m[1]);
  if ((m = /^Bed side \((\w+)\)$/.exec(text))) return t('Bed side ({0})', t(m[1]));
  if ((m = /^hits (.+)$/.exec(text))) return t('hits {0}', t(m[1]));
  return t(text);
}

function buildChecksTable(items, sevLabel) {
  const tbl = document.createElement('table');
  const cap = el('caption', 'sr-only', sevLabel);
  tbl.appendChild(cap);
  const thead = document.createElement('thead');
  const hr = document.createElement('tr');
  for (const [col, cls] of [
    [t('Item / check'), ''],
    [t('Value / limit'), ''],
  ]) {
    const th = el('th', cls, col);
    th.scope = 'col';
    hr.appendChild(th);
  }
  thead.appendChild(hr);
  tbl.appendChild(thead);
  const tbody = document.createElement('tbody');
  for (const c of items) {
    const tr = el('tr', `chk ${c.severity}`);
    tr.dataset.item = c.item;
    const td1 = document.createElement('td');
    const btn = el('button', 'chk-btn');
    btn.type = 'button';
    btn.appendChild(document.createTextNode(String(c.item ?? '')));
    btn.appendChild(document.createElement('br'));
    btn.appendChild(el('span', '', said(String(c.check ?? ''))));
    btn.onclick = () => highlight(c.item);
    td1.appendChild(btn);
    const td2 = document.createElement('td');
    td2.appendChild(document.createTextNode(said(String(c.value ?? ''))));
    td2.appendChild(document.createElement('br'));
    td2.appendChild(el('span', '', said(String(c.required ?? ''))));
    if (c.accepted)
      td2.appendChild(el('span', '', ` ${t('accepted: {0}', ownText(c.accepted, c.accepted))}`));
    tr.append(td1, td2);
    tr.onclick = (ev) => {
      if (ev.target.closest('button') !== btn) highlight(c.item);
    };
    tbody.appendChild(tr);
  }
  tbl.appendChild(tbody);
  return tbl;
}

const ownText = (key, text = '') =>
  (lang === 'ka' && (key === 'layout' ? plan.meta.ka?.layout : plan.meta.ka?.notes?.[key])) || text;

export function renderPlanNotes() {
  clearMarks();
  const n = plan.meta.notes || {},
    list = runChecks(plan),
    s = summary(list),
    box = document.getElementById('planNotes');
  box.replaceChildren();
  const note = el('div', 'note');
  note.append(
    el('b', '', ownText('layout', plan.meta.layout)),
    el('span', 'why', ownText('why', n.why)),
    el('span', 'met', ownText('metrics', n.metrics)),
  );
  const h = el(
    'h2',
    '',
    t(
      'Checks · {0} errors · {1} warnings · {2} passed · {3} accepted',
      s.error,
      s.warn,
      s.ok,
      s.accepted,
    ),
  );
  const activeChecks = [
    ...list.filter((c) => c.severity === 'error'),
    ...list.filter((c) => c.severity === 'warn'),
    ...list.filter((c) => c.severity === 'accepted'),
  ];
  let fixBtn = null;
  if (
    import.meta.env?.VITE_SHIP_PALACE1 !== false &&
    PROJECT === DEFAULT_ID &&
    !VIEWER &&
    activeChecks.some((c) => FIXABLE_ITEMS.has(c.item))
  ) {
    fixBtn = el('button', 'fix-btn', t('Resolve warnings'));
    fixBtn.id = 'fixWarnings';
    fixBtn.type = 'button';
    fixBtn.onclick = resolveWarnings;
  }
  const det = el('details', 'passed');
  det.append(
    el('summary', '', t('Passed ({0})', s.ok)),
    buildChecksTable(
      list.filter((c) => c.severity === 'ok'),
      t('Passed plan checks'),
    ),
  );
  const p = el(
    'p',
    '',
    t(
      'Computed from the plan data (m): overlaps, clearances, door swings, narrowest point of the route from the entrance. Click a row to outline the item. They do not follow furniture you drag in the page.',
    ),
  );
  box.append(
    ...[
      note,
      h,
      fixBtn,
      buildChecksTable(activeChecks, t('Plan errors and warnings')),
      det,
      p,
    ].filter(Boolean),
  );
}
if (innerWidth < 700) document.getElementById('layouts').open = false;
