// "New apartment" (operator only): room sizes and openings in, a live 2D preview, then a stored plan or a file.
import { OPENING_W, SIDES, starter } from '../plan/starter.js';
import { drawing } from '../plan/plan2d.js';
import { toSvg } from './plan2d.js';
import { BUILTIN, validId } from '../plan/project.js';
import { askPassword, authHeaders } from '../plan/access.js';
import { download } from './download.js';
import { planErrors } from '../plan/validate.js';
import { msg, t } from '../i18n.js';

const SIDE_NAME = {
  N: msg('North side (top)'),
  S: msg('South side (bottom)'),
  E: msg('East side (right)'),
  W: msg('West side (left)'),
};
const TYPE_NAME = {
  door: msg('type:Door'),
  window: msg('type:Window'),
  balconyDoor: msg('type:Balcony door'),
  arch: msg('type:Open arch'),
};
const PLACE = {
  right: msg('right of {0}'),
  below: msg('below {0}'),
  left: msg('left of {0}'),
  above: msg('above {0}'),
};

let dlg, rooms, openings, idTouched, tried;
const $ = (s) => dlg.querySelector(s);

const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props))
    if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v);
  e.append(...kids);
  return e;
};
const field = (label, input) => el('label', {}, el('span', {}, label), input);
const text = (name, props = {}) =>
  el('input', { name, type: 'text', autocomplete: 'off', ...props });
const number = (name, props = {}) =>
  el('input', { name, type: 'number', step: '0.01', inputmode: 'decimal', ...props });
const select = (name, options) =>
  el('select', { name }, ...options.map(([v, l]) => new Option(l, v)));
const val = (row, name) => row.querySelector(`[name="${name}"]`).value.trim();
const num = (row, name) => (val(row, name) === '' ? undefined : Number(val(row, name)));
const fmt = (v) => String(Math.round(v * 1000) / 1000);

const roomName = (row, i) => val(row, 'room') || t('Room {0}', i + 1);
const roomRows = () => [...rooms.children];

function removeButton(row) {
  const b = el('button', { type: 'button', class: 'np-del' }, '✕');
  b.setAttribute('aria-label', t('Remove'));
  b.onclick = () => {
    const i = roomRows().indexOf(row);
    if (i >= 0)
      // doors and windows of the removed room go with it; the others keep their rooms
      for (const o of [...openings.children]) {
        const picks = [...o.querySelectorAll('select[name="room"], select[name="to"]')];
        if (picks.some((s) => s.value === String(i))) o.remove();
        else
          for (const s of picks)
            if (s.value !== '' && !SIDES.includes(s.value) && Number(s.value) > i)
              s.dataset.want = String(Number(s.value) - 1);
      }
    row.remove();
    update();
  };
  return b;
}

// x and y of a new room next to another one, one inner wall apart
function place(row, how, other) {
  const inner = Number(val(dlg, 'inner')) || 0,
    [x, y, w, d] = ['x', 'y', 'w', 'd'].map((k) => num(other, k)),
    mine = { w: num(row, 'w'), d: num(row, 'd') };
  if ([x, y, w, d].some((v) => v === undefined)) return;
  if ((how === 'left' && !mine.w) || (how === 'above' && !mine.d)) return;
  const at = {
    right: [x + w + inner, y],
    below: [x, y + d + inner],
    left: [x - mine.w - inner, y],
    above: [x, y - mine.d - inner],
  }[how];
  row.querySelector('[name="x"]').value = fmt(at[0]);
  row.querySelector('[name="y"]').value = fmt(at[1]);
}

function addRoom() {
  const first = !rooms.children.length,
    row = el('div', { class: 'np-row np-room' });
  row.append(
    field(t('Room name'), text('room')),
    field(t('Georgian name'), text('ka', { lang: 'ka' })),
    field(t('Width (m)'), number('w', { min: '0.5' })),
    field(t('Depth (m)'), number('d', { min: '0.5' })),
    ...(first ? [] : [field(t('Place it'), select('place', [['', '—']]))]),
    field(t('x (m)'), number('x', { value: first ? '0' : '' })),
    field(t('y (m)'), number('y', { value: first ? '0' : '' })),
    removeButton(row),
    el('p', { class: 'np-msg' }),
  );
  rooms.append(row);
  return row;
}

function addOpening() {
  const first = !openings.children.length,
    row = el('div', { class: 'np-row np-opening' });
  const type = select(
    'type',
    Object.entries(TYPE_NAME).map(([v, l]) => [v, t(l)]),
  );
  row.append(
    field(t('What'), type),
    field(t('Room'), select('room', [])),
    field(t('Where'), select('to', [])),
    field(
      t('From the west or north end (m)'),
      number('at', { min: '0', placeholder: t('centred') }),
    ),
    field(t('Width (m)'), number('w', { min: '0.3', placeholder: fmt(OPENING_W.door) })),
    removeButton(row),
    el('p', { class: 'np-msg' }),
  );
  openings.append(row);
  fillChoices();
  if (first) row.querySelector('[name="to"]').value = 'S';
  return row;
}

// room names in the "Room", "Where" and "Place it" lists
function fillChoices() {
  const names = roomRows().map(roomName);
  const refill = (s, options) => {
    const keep = s.dataset.want ?? s.value;
    delete s.dataset.want;
    s.replaceChildren(...options.map(([v, l]) => new Option(l, v)));
    if (options.some(([v]) => v === keep)) s.value = keep;
  };
  for (const row of openings.children) {
    const room = row.querySelector('[name="room"]');
    refill(
      room,
      names.map((n, i) => [String(i), n]),
    );
    refill(row.querySelector('[name="to"]'), [
      ...SIDES.map((s) => [s, t(SIDE_NAME[s])]),
      ...names
        .map((n, i) => [String(i), t('the wall to {0}', n)])
        .filter(([v]) => v !== room.value),
    ]);
    row.querySelector('[name="w"]').placeholder = fmt(OPENING_W[val(row, 'type')]);
  }
  roomRows().forEach((row, i) => {
    const s = row.querySelector('[name="place"]');
    if (s)
      refill(s, [
        ['', '—'],
        ...names
          .slice(0, i)
          .flatMap((n, j) => Object.entries(PLACE).map(([k, l]) => [`${k}:${j}`, t(l, n)])),
      ]);
  });
}

function input() {
  const to = (v) => (v === '' || SIDES.includes(v) ? v : Number(v));
  return {
    name: val(dlg, 'name'),
    nameKa: val(dlg, 'nameKa'),
    ceiling: num(dlg, 'ceiling'),
    outer: num(dlg, 'outer'),
    inner: num(dlg, 'inner'),
    rooms: roomRows().map((r) => ({
      name: val(r, 'room'),
      ka: val(r, 'ka'),
      x: num(r, 'x'),
      y: num(r, 'y'),
      w: num(r, 'w'),
      d: num(r, 'd'),
    })),
    openings: [...openings.children].map((o) => ({
      type: val(o, 'type'),
      room: val(o, 'room') === '' ? undefined : Number(val(o, 'room')),
      to: to(val(o, 'to')),
      at: num(o, 'at'),
      w: num(o, 'w'),
    })),
  };
}

function idError() {
  const id = val(dlg, 'id');
  if (!validId(id))
    return t('Use small Latin letters, numbers and dashes (up to 40), for example "vake-12".');
  return BUILTIN.includes(id) ? t('This id belongs to a built-in apartment. Choose another.') : '';
}

// rooms without walls: what the preview shows while the rooms are still wrong
function roomBoxes(list) {
  const ok = list.filter((r) => [r.x, r.y, r.w, r.d].every(Number.isFinite) && r.w > 0 && r.d > 0);
  if (!ok.length) return null;
  const x0 = Math.min(...ok.map((r) => r.x)) - 0.5,
    y0 = Math.min(...ok.map((r) => r.y)) - 0.5,
    x1 = Math.max(...ok.map((r) => r.x + r.w)) + 0.5,
    y1 = Math.max(...ok.map((r) => r.y + r.d)) + 0.5;
  return {
    extent: [x0, y0, x1, y1],
    layers: {
      WALLS: [],
      FURNITURE: [],
      TEXT: ok.map((r) => ({ t: 'text', at: [r.x + 0.1, r.y + 0.3], s: r.name, h: 0.15 })),
      OPENINGS: ok.map((r) => ({
        t: 'poly',
        closed: true,
        pts: [
          [r.x, r.y],
          [r.x + r.w, r.y],
          [r.x + r.w, r.y + r.d],
          [r.x, r.y + r.d],
        ],
      })),
    },
  };
}

let result;
function update() {
  fillChoices();
  const data = input();
  result = starter(data);
  // messages beside the rows that caused them
  const rowOf = (where) => {
    const [kind, i] = where.split(':');
    if (kind === 'room') return roomRows()[i];
    if (kind === 'opening') return openings.children[i];
    return null;
  };
  dlg.querySelectorAll('.np-msg').forEach((p) => {
    p.textContent = '';
    p.classList.remove('np-warn');
  });
  dlg.querySelectorAll('.np-bad').forEach((e) => e.classList.remove('np-bad'));
  const general = [];
  const show = (e, warn) => {
    // an untouched form is not shouted at
    if (!tried && ['name', 'rooms'].includes(e.where)) return;
    const row = rowOf(e.where);
    if (
      !tried &&
      row &&
      ['room', 'w', 'd'].every((n) => row.querySelector(`[name="${n}"]`)?.value === '')
    )
      return;
    if (!row && e.where === 'openings') return void $('#np-openings-msg').append(e.text + ' ');
    if (!row) return void general.push(e);
    const p = row.querySelector('.np-msg');
    p.append(e.text + ' ');
    p.classList.toggle('np-warn', warn);
    if (!warn) row.classList.add('np-bad');
  };
  $('#np-openings-msg').textContent = '';
  result.errors.forEach((e) => show(e, false));
  result.warnings.forEach((e) => show(e, true));
  if (tried && idError()) general.push({ where: 'id', text: idError() });
  $('#np-general').textContent = general.map((e) => e.text).join(' ');
  const dr = result.plan
    ? drawing(result.plan, { furniture: false, dims: true })
    : roomBoxes(data.rooms);
  $('#np-preview').replaceChildren(...(dr ? [toSvg(dr)] : []));
}

const say = (message, ...buttons) => $('#np-general').replaceChildren(message + ' ', ...buttons);
function offerFile(id, why) {
  const b = el('button', { type: 'button', id: 'np-download' }, t('Download the plan file'));
  b.onclick = () => download(`${id}.json`, JSON.stringify(result.plan, null, 2) + '\n');
  say(
    `${why} ${t('Keep the plan file: you can look at it with Edit plan > Import JSON in the demo apartment.')}`,
    b,
  );
}

async function invalid(plan) {
  const { default: check } = await import('virtual:plan-schema');
  check(plan);
  return planErrors(plan, check.errors, new Set()); // a new plan has no shop products
}

// off before the first await: a double click sends one PUT
async function create() {
  const button = $('#np-create');
  if (button.disabled) return;
  button.disabled = true;
  try {
    await send();
  } finally {
    button.disabled = false;
  }
}

async function send() {
  tried = true;
  update();
  const id = val(dlg, 'id');
  if (result.errors.length || idError()) return;
  // the same checks as npm run validate: a plan that fails them never reaches the store
  let bad;
  try {
    bad = await invalid(result.plan);
  } catch (e) {
    return say(
      t(
        'The plan check could not run, so nothing was saved. Reload the page and try again. Detail: {0}',
        e.message,
      ),
    );
  }
  if (bad.length)
    return say(
      t(
        'These rooms give a plan with a fault, so nothing was saved. Change a size or a position. Detail: {0}',
        bad[0],
      ),
    );
  const noStore = t('There is no shared storage here.');
  if (import.meta.env.VITE_NO_ASSETS) return offerFile(id, noStore);
  const call = () =>
    fetch(`/api/project?p=${id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ rev: 0, data: result.plan }),
    });
  try {
    let r = await call();
    if (r.status === 401 && askPassword()) r = await call();
    const j = await r.json().catch(() => null);
    if (r.ok && j?.rev) return void (location.href = `${location.pathname}?p=${id}`);
    if (r.status === 409)
      say(t('There is already an apartment with the id "{0}". Choose another.', id));
    else if (r.status === 401) say(t('Wrong or missing password. Nothing changed.'));
    else if (r.status === 400) say(j?.error || t('The server refused the plan.'));
    else offerFile(id, j?.error && j.error !== 'storage not configured' ? j.error : noStore);
  } catch (e) {
    offerFile(id, t('Could not reach the server. Nothing changed.'));
  }
}

function mount() {
  dlg = el('dialog', { class: 'sheet', id: 'newplan', 'aria-labelledby': 'np-title' });
  const head = el(
    'div',
    { class: 'sheet-head' },
    el('h2', { id: 'np-title', class: 'panel-title' }, t('New apartment')),
    el('button', { type: 'button', id: 'np-close' }, t('Close')),
  );
  const top = el(
    'div',
    { class: 'np-row np-top' },
    field(t('Apartment name'), text('name')),
    field(t('Georgian name'), text('nameKa', { lang: 'ka' })),
    field(t('Id (used in the address)'), text('id', { maxlength: '40' })),
    field(t('Ceiling height (m)'), number('ceiling', { value: '2.8' })),
    field(t('Outer walls (m)'), number('outer', { value: '0.25' })),
    field(t('Inner walls (m)'), number('inner', { value: '0.1' })),
  );
  rooms = el('div', { id: 'np-rooms' });
  openings = el('div', { id: 'np-openings' });
  const addR = el('button', { type: 'button', id: 'np-add-room' }, t('Add room')),
    addO = el('button', { type: 'button', id: 'np-add-opening' }, t('Add door or window'));
  const form = el(
    'div',
    { class: 'np-form' },
    top,
    el('h3', {}, t('Rooms')),
    el(
      'p',
      { class: 'np-note' },
      t('Inner sizes in metres. x grows to the east (right), y to the south (down).'),
    ),
    rooms,
    addR,
    el('h3', {}, t('Doors and windows')),
    openings,
    el('p', { class: 'np-msg np-warn', id: 'np-openings-msg' }),
    addO,
  );
  const side = el(
    'div',
    { class: 'np-side' },
    el('div', { id: 'np-preview' }),
    el('p', { id: 'np-general', class: 'np-msg', role: 'status' }),
    el('button', { type: 'button', id: 'np-create' }, t('Create')),
  );
  dlg.append(head, el('div', { class: 'np-body' }, form, side));
  document.body.append(dlg);

  $('#np-close').onclick = () => dlg.close();
  $('#np-create').onclick = create;
  addR.onclick = () => {
    addRoom().querySelector('input').focus();
    update();
  };
  addO.onclick = () => {
    addOpening();
    update();
  };
  dlg.addEventListener('input', (e) => {
    const { name } = e.target;
    if (name === 'id') idTouched = true;
    if (name === 'name' && !idTouched)
      $('[name="id"]').value = e.target.value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
    if (name === 'place' && e.target.value) {
      const [how, j] = e.target.value.split(':');
      place(e.target.closest('.np-row'), how, roomRows()[j]);
      e.target.value = '';
    }
    update();
  });
  // the app's one-key shortcuts stay quiet while the form is open
  dlg.addEventListener('keydown', (e) => e.stopPropagation());
  addRoom();
  addOpening();
}

export function open() {
  if (!dlg) mount();
  update();
  dlg.showModal();
}
