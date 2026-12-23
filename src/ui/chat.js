// In-app assistant: plain-language requests are sent to Claude through /api/chat (a Vercel function that holds the API key).
// Claude answers with apply_changes tool calls; they are applied here as one undoable edit each, and the check findings go back to Claude.
import { plan } from '../plan/plan.js';
import { describe } from '../plan/patch.js';
import { runChecks } from '../plan/checks.js';
import { DESIGNS } from '../catalog.js';
import { MODELS } from '../assets.js';
import { BUILDERS, itemGroups } from '../items/index.js';
import { SHAPES } from '../items/parts.js';
import { M } from '../materials.js';
import { lookKeys, setPreset, styleInfo } from './style.js';
import { history as editHistory, tryEdit } from './editor.js';
import { CHAT_HINT, resetHint, setHint } from './hint.js';
import { setView } from './views.js';
import { camera, controls, state } from '../scene.js';
import { enter as walkEnter, leave as walkLeave, walkError, walkPos, walkTo } from './walk.js';
import { itemRooms, roomAt, roomIds } from '../plan/rooms.js';
import { setPhoto } from '../pathtracer.js';
import { CHAT_MODELS, DEFAULT_MODEL } from '../chat-models.js';
import {
  load,
  save,
  fresh,
  watch,
  trim,
  repair,
  dropPhotos,
  compactOld,
  dropOldPhotos,
  dropPlanCopies,
  loadIndex,
  localIndex,
  drop,
  chatId,
  setChat,
  newChatId,
  MAX_LOG,
  STOP_TEXT,
} from './chathistory.js';
import { bindingsInfo } from './bindings.js';
import { PRODUCTS, ensureProducts, productSize } from '../plan/products.js';
import { setFast } from '../fast.js';
import { shrink } from './shrink.js';
import { PROJECT } from '../plan/project.js';
import { lang, msg, t } from '../i18n.js';

const $ = (id) => document.getElementById(id),
  panel = $('chatpanel'),
  log = $('chatlog'),
  input = $('chatinput'),
  sendBtn = $('chatsend');
const NO_ID = ['slabs', 'floors', 'ceilings']; // lists whose entries are addressed by index
const PWKEY = 'palace1-chat-password',
  MODELKEY = 'palace1-chat-model',
  labelOf = (id) => (CHAT_MODELS.find((m) => m.id === id) || { label: id }).label;
let model = DEFAULT_MODEL;
try {
  const m = localStorage.getItem(MODELKEY);
  if (CHAT_MODELS.some((c) => c.id === m)) model = m;
} catch (e) {}
const sent = new Set(); // rooms whose items are in the conversation in full (cleared on every full resync)
let history = [],
  entries = [],
  synced = null,
  busy = false,
  listOpen = false,
  pending = [],
  ready = Promise.resolve(); // history = API conversation, entries = visible transcript [class, text]

const keysByType = () => {
  const by = {};
  for (const it of plan.items)
    for (const g of itemGroups.get(it.id) || [])
      for (const k of lookKeys(g)) (by[it.type] ||= new Set()).add(k);
  return by;
};
const context = () =>
  [
    `The page is shown in ${lang === 'ka' ? 'Georgian' : 'English'}. Answer in the language the user writes in.`,
    'Furniture catalog (type → variant index: design; opts = extra fields in the item "opts" object, W = overall width in m):',
    ...Object.entries(DESIGNS).map(
      ([t, d]) =>
        `- ${t}: ` +
        d.items
          .map((v, i) => `${i}: ${v.name} (${v.info})${v.opts ? ' opts ' + v.opts.join(',') : ''}`)
          .join('; '),
    ),
    bindingsInfo(),
    'Built-in item types: ' + Object.keys(BUILDERS).join(', '),
    'Shapes of a "parts" item (size length): ' +
      Object.entries(SHAPES)
        .map(([k, n]) => `${k} (${n})`)
        .join(', '),
    'Material keys for parts[].material (a part with "color" clones the material and tints it): ' +
      Object.keys(M).join(', '),
    `Shop products (item type "product": { id, type:"product", product:<id>, pos:[x,y], rot, color?:"#rrggbb", chaise?:"L"|"R" (cornerSofa), extended?:true (build at the larger width) }; the size comes from the catalog and the label is the title): ${PRODUCTS.size} products, kinds: ${[...new Set([...PRODUCTS.values()].map((p) => p.kind))].join(', ')}. The tool find_products lists them.`,
    'Model ids for items of type "model" or planter.model: ' +
      Object.entries(MODELS)
        .map(([k, m]) => `${k} (${m.size.map((n) => n.toFixed(2)).join(' × ')})`)
        .join(', '),
    'item.look = { partKey: { fin, color } } recolours one part of an item. Part keys and finishes:',
    ...styleInfo(),
    'Part keys found on the built items, by item type (other designs of a type may differ; a key an item does not have is ignored): ' +
      Object.entries(keysByType())
        .map(([t, k]) => `${t}: ${[...k].join(' ')}`)
        .join('; '),
  ].join('\n');

const productLine = (p) => {
  const s = productSize({ product: p.id }),
    n = (v) => (v == null ? '-' : v.toFixed(2));
  return `${p.id}|${p.kind}|${p.title}|${n(s.w)}×${n(s.d)}×${n(p.h)}|${p.color || '-'}`;
};
const PARTS_MAX = 1500; // a parts list longer than this (as JSON) is left out of what is sent
const slimJson = (v) =>
  JSON.stringify(v, function (k, x) {
    if (
      k === 'parts' &&
      this.type === 'parts' &&
      Array.isArray(x) &&
      JSON.stringify(x).length > PARTS_MAX
    )
      return `<${x.length} parts omitted, call get_items>`;
    return x;
  });
const slimPlan = () => slimJson(plan);
const roomItems = (room) => {
  const m = itemRooms(plan);
  return plan.items.filter((it) => m.get(it.id).room === room);
};
const roomBlock = (room) =>
  `[[ROOM ${room}]]\nItems of room "${room}" in full:\n${slimJson(roomItems(room))}\n[[/ROOM]]`;
function planIndex() {
  const m = itemRooms(plan),
    line = (it) => {
      const r = m.get(it.id);
      return [
        it.id,
        it.type,
        r.room,
        (it.label || '').replace(/[|\r\n]+/g, ' '),
        r.box ? r.box.join(',') : r.at ? '@' + r.at.join(',') : '',
      ].join('|');
    };
  return `Plan without items:\n${slimJson({ ...plan, items: undefined })}\n\nItems, one line each (id|type|room|label|footprint x1,y1,x2,y2 or @x,y):\n${plan.items.map(line).join('\n')}`;
}
// the room the owner works in: selected item (Edit plan), else the walk position, else the camera target
function focusRoom() {
  const sel = state.moveMode && state.sel;
  if (sel && sel.kind === 'item') {
    const r = itemRooms(plan).get(sel.id);
    if (r) return r.room;
  }
  if (state.walk) return roomAt(plan, ...walkPos());
  return (
    roomAt(plan, controls.target.x, controls.target.z) ||
    roomAt(plan, camera.position.x, camera.position.z)
  );
}

function add(cls, text, by, thumbs) {
  const d = document.createElement('div');
  d.className = 'msg ' + cls;
  d.textContent = text;
  if (by) d.dataset.model = by;
  if (thumbs && thumbs.length) {
    const row = document.createElement('div');
    row.className = 'thumbs';
    for (const src of thumbs) {
      const im = document.createElement('img');
      im.alt = t('attached photo');
      im.src = src;
      row.appendChild(im);
    }
    d.appendChild(row);
  }
  log.appendChild(d);
  while (log.children.length > MAX_LOG) log.firstElementChild.remove();
  log.scrollTop = log.scrollHeight;
  return d;
}
function say(cls, text, keep = true, by = '', thumbs = null) {
  if (keep)
    entries = [
      ...entries,
      thumbs && thumbs.length ? [cls, text, by, thumbs] : by ? [cls, text, by] : [cls, text],
    ].slice(-MAX_LOG);
  return add(cls, text, by, thumbs);
} // by = model label, display data only (never sent to the API); thumbs = small JPEG data URLs of a user line
// stored or adopted conversation: the next request carries the full current plan again (synced = null)
function restore(d) {
  history = d ? d.messages : [];
  entries = d ? d.log : [];
  synced = null;
  sent.clear();
  log.textContent = '';
  entries.forEach(([c, t, by, th]) => add(c, t, by, th));
}
const persist = () =>
  save(history.length || entries.length ? { messages: history, log: entries } : null);

// one batch from Claude → plan edits. Throws on the first invalid edit; tryEdit then restores the plan.
function applyBatch(changes) {
  const rm = changes
    .filter((c) => c.op === 'remove' && NO_ID.includes(c.list))
    .filter((c, i, a) => a.findIndex((d) => d.list === c.list && d.id === c.id) === i)
    .sort((a, b) => b.id - a.id); // indexes refer to the list before the batch
  const isIdx = (c) => c.op === 'unset' && /\.\d+$/.test(c.path),
    groups = new Map(); // unset of array entries: highest index first per array, so indexes refer to the list before the batch
  changes.filter(isIdx).forEach((c) => {
    const k = [c.list, c.id, c.path.replace(/\.\d+$/, '')].join('|');
    (groups.get(k) || groups.set(k, []).get(k)).push(c);
  });
  const idx = [...groups.values()].flatMap((g) =>
    g.sort((a, b) => +b.path.match(/\d+$/)[0] - +a.path.match(/\d+$/)[0]),
  );
  changes = [
    ...changes.filter((c) => !(c.op === 'remove' && NO_ID.includes(c.list)) && !isIdx(c)),
    ...idx,
    ...rm,
  ];
  for (const c of changes) {
    const parts = c.path ? c.path.split('.').map((p) => (/^\d+$/.test(p) ? +p : p)) : [],
      val = () => JSON.parse(c.value_json),
      noId = NO_ID.includes(c.list);
    const index = () => {
      const i = plan[c.list].findIndex((x, n) => (noId ? String(n) : x.id) === c.id);
      if (i < 0) throw new Error(`no ${c.list} entry "${c.id}"`);
      return i;
    };
    const find = () =>
      c.list === 'meta'
        ? plan.meta
        : c.list === 'views'
          ? plan.views[c.id] ||
            (() => {
              throw new Error(`no view "${c.id}"`);
            })()
          : plan[c.list][index()];
    const setPath = (host, v) => {
      if (!parts.length) throw new Error('set / unset need a path');
      if (parts.some((p) => ['__proto__', 'constructor', 'prototype'].includes(p)))
        throw new Error(`path "${c.path}" is not allowed`);
      for (const p of parts.slice(0, -1)) {
        host = host[p];
        if (host === null || typeof host !== 'object')
          throw new Error(`path "${c.path}" does not exist on ${c.id || 'meta'}`);
      }
      const last = parts[parts.length - 1];
      if (v === undefined) {
        if (Array.isArray(host) && typeof last === 'number') host.splice(last, 1);
        else delete host[last];
      } else host[last] = v;
    };
    if (c.list === 'meta' && c.op !== 'set' && c.op !== 'unset') {
      setPath(plan.meta, c.op === 'add' ? val() : undefined);
      continue;
    }
    if (c.op === 'add') {
      const o = val();
      if (c.list === 'views') {
        plan.views[c.id] = o;
        continue;
      }
      if (!noId) {
        if (!o.id) o.id = c.id;
        if (plan[c.list].some((x) => x.id === o.id)) throw new Error(`id "${o.id}" already exists`);
      }
      if (c.list === 'items' && !o.type) throw new Error('an item needs a type');
      plan[c.list].push(o);
    } else if (c.op === 'remove') {
      if (c.list === 'views') {
        find();
        delete plan.views[c.id];
        continue;
      }
      plan[c.list].splice(index(), 1);
    } else setPath(find(), c.op === 'unset' ? undefined : val());
  }
  if (plan.items.some((it) => typeof it.parts === 'string'))
    throw new Error(
      '"parts" must be an array of parts, never text: read the full list with get_items first',
    ); // the omitted-parts marker must never reach the plan
}
// view state: drive the same toolbar controls a click would
function applyViewState(v) {
  const locked =
    state.photo && v.photo !== false ? ['view', 'camera', 'walk_to'].filter((k) => k in v) : [];
  if (locked.length) {
    v = { ...v };
    for (const k of locked) delete v[k];
  } // Photo render locks camera and views
  let uiErr = null;
  const onErr = (ev) => {
    uiErr = ev.error || new Error(ev.message);
    ev.preventDefault();
  };
  const fire = (id, value) => {
      const e = $(id);
      e.value = value;
      addEventListener('error', onErr);
      e.dispatchEvent(new Event(id === 'sunTime' ? 'input' : 'change'));
      removeEventListener('error', onErr);
      if (uiErr) throw uiErr;
    },
    done = []; // listener errors do not propagate: catch and rethrow them
  if ('sun_month' in v && !(Number.isInteger(v.sun_month) && v.sun_month >= 1 && v.sun_month <= 12))
    throw new Error('sun_month must be an integer 1 to 12');
  if ('sun_hour' in v && !(v.sun_hour >= 5 && v.sun_hour <= 21))
    throw new Error('sun_hour must be between 5 and 21');
  const num3 = (a, n) => {
    if (!Array.isArray(a) || a.length !== 3 || !a.every(Number.isFinite))
      throw new Error(n + ' needs 3 numbers [x, y, z]');
  };
  if ('focal' in v && ![...$('focal').options].some((o) => +o.value === v.focal))
    throw new Error(
      'focal must be one of ' +
        [...$('focal').options].map((o) => o.value).join(', ') +
        ' (0 = auto)',
    );
  if ('fstop' in v && ![...$('fstop').options].some((o) => +o.value === v.fstop))
    throw new Error(
      'fstop must be one of ' +
        [...$('fstop').options].map((o) => o.value).join(', ') +
        ' (0 = off)',
    );
  for (const k of ['dims', 'furniture', 'labels', 'walk', 'fast'])
    if (k in v && typeof v[k] !== 'boolean') throw new Error(k + ' must be true or false');
  if (v.fast && v.photo)
    throw new Error('fast and photo cannot both be on: Photo needs the full lighting');
  if ('walk_to' in v) {
    const w = v.walk_to;
    if (!w || ![w.x, w.y].every(Number.isFinite) || ('yaw' in w && !Number.isFinite(w.yaw)))
      throw new Error('walk_to needs {x, y, yaw} as numbers');
    if (v.walk === false) throw new Error('walk_to conflicts with walk false');
  }
  if ('camera' in v) {
    const c = v.camera;
    if (!c) throw new Error('camera needs {cam, target}');
    num3(c.cam, 'camera.cam');
    num3(c.target, 'camera.target');
    if (v.walk_to || v.walk || (state.walk && v.walk !== false))
      throw new Error('leave walk mode (walk false) before setting the camera');
  }
  if ('style' in v && ![...$('style').options].some((o) => o.value === v.style))
    throw new Error(`unknown style "${v.style}"`);
  if ('view' in v && !plan.views[v.view]) throw new Error(`no view "${v.view}"`);
  if ('walk_to' in v) {
    const e = walkError(v.walk_to.x, v.walk_to.y);
    if (e) throw new Error(e);
  }
  if (v.photo === false && state.photo) setPhoto(false);
  if ('night' in v) {
    $(v.night ? 'mnight' : 'mday').click();
    done.push('night ' + v.night);
  }
  if ('cut' in v) {
    $(v.cut ? 'wcut' : 'wfull').click();
    done.push('cut ' + v.cut);
  }
  if ('style' in v) {
    setPreset(v.style);
    done.push('style ' + v.style + ' (saved in meta.style.preset)');
  }
  if ('sun_month' in v) {
    fire('sunMonth', v.sun_month);
    done.push('sun month ' + v.sun_month);
  }
  if ('sun_hour' in v) {
    fire('sunTime', v.sun_hour);
    done.push('sun hour ' + v.sun_hour);
  }
  if ('view' in v) {
    setView(v.view);
    done.push('view ' + v.view);
  }
  if ('focal' in v) {
    fire('focal', v.focal);
    done.push('focal ' + v.focal);
  }
  if ('fstop' in v) {
    fire('fstop', v.fstop);
    done.push('fstop ' + v.fstop);
  }
  for (const [k, id] of [
    ['dims', 'tdim'],
    ['furniture', 'tfur'],
    ['labels', 'tlab'],
  ])
    if (k in v) {
      if (($(id).getAttribute('aria-pressed') === 'true') !== v[k]) $(id).click();
      done.push(k + ' ' + v[k]);
    }
  if (v.walk === false && state.walk) {
    walkLeave(true);
    done.push('walk false');
  }
  if (v.walk === true && !state.walk) {
    walkEnter();
    done.push('walk true');
  }
  if ('walk_to' in v) {
    walkTo(v.walk_to.x, v.walk_to.y, v.walk_to.yaw || 0);
    done.push(`walk_to ${v.walk_to.x}, ${v.walk_to.y}`);
  }
  if ('camera' in v) {
    state.anim = null;
    camera.position.set(...v.camera.cam);
    controls.target.set(...v.camera.target);
    controls.update();
    done.push('camera set');
  }
  if ('fast' in v) {
    setFast(v.fast);
    done.push('fast ' + v.fast);
  }
  if ('photo' in v) {
    if (v.photo !== state.photo) setPhoto(v.photo);
    done.push('photo ' + v.photo);
  }
  done.locked = locked;
  return done;
}
function runTool(block) {
  if (block.name === 'set_view_state') {
    try {
      const done = applyViewState(block.input || {}),
        err = done.locked.length
          ? `${done.locked.join(', ')} not applied: view and camera are locked while Photo render is active`
          : null;
      say(
        err ? 'note error' : 'note',
        (done.length ? t('View: {0}', done.join(', ')) : t('No change.')) +
          (err ? ' ' + t('Rejected: {0}', err) : ''),
      );
      return {
        type: 'tool_result',
        tool_use_id: block.id,
        ...(err && { is_error: true }),
        content: err
          ? `${err}. Applied: ${done.join(', ') || 'nothing'}`
          : JSON.stringify({ applied: done }),
      };
    } catch (e) {
      say('note error', t('Rejected: {0}', e.message));
      return { type: 'tool_result', tool_use_id: block.id, is_error: true, content: e.message };
    }
  }
  if (block.name === 'history') {
    const { action, steps: st } = block.input || {},
      steps = st ?? 1,
      fail = (m) => {
        say('note error', t('Rejected: {0}', m));
        return { type: 'tool_result', tool_use_id: block.id, is_error: true, content: m };
      };
    if (!['undo', 'redo', 'reset'].includes(action))
      return fail('action must be undo, redo or reset');
    if (!Number.isInteger(steps) || steps < 1 || steps > 100)
      return fail('steps must be an integer 1 to 100');
    const r = editHistory(action, steps),
      note = r.steps
        ? `${action}: ${r.steps} step${r.steps > 1 ? 's' : ''}\n${r.lines.join('\n') || 'no net change'}`
        : `Nothing to ${action === 'reset' ? 'reset: the plan equals the published one' : action}.`;
    const shown = !r.steps
      ? t(
          {
            undo: msg('Nothing to undo.'),
            redo: msg('Nothing to redo.'),
            reset: msg('Nothing to reset: the plan equals the published one.'),
          }[action],
        )
      : `${t(
          {
            undo: msg('Undone steps: {0}'),
            redo: msg('Redone steps: {0}'),
            reset: msg('Reset steps: {0}'),
          }[action],
          r.steps,
        )}\n${r.lines.join('\n') || t('no net change')}`;
    say('note', shown);
    return {
      type: 'tool_result',
      tool_use_id: block.id,
      content: JSON.stringify({
        steps_done: r.steps,
        changes: r.lines,
        undo_left: r.left.undo,
        redo_left: r.left.redo,
        note: r.steps ? undefined : note,
      }),
    };
  }
  if (block.name === 'find_products') {
    const { query, kind, limit: lim } = block.input || {},
      limit = lim ?? 20,
      fail = (m) => {
        say('note error', t('Rejected: {0}', m));
        return { type: 'tool_result', tool_use_id: block.id, is_error: true, content: m };
      };
    if (typeof query !== 'string') return fail('query must be text (may be empty)');
    if (kind != null && typeof kind !== 'string') return fail('kind must be text');
    if (!Number.isInteger(limit) || limit < 1 || limit > 50)
      return fail('limit must be an integer 1 to 50');
    const words = query.toLowerCase().split(/\s+/).filter(Boolean),
      hit = [...PRODUCTS.values()].filter(
        (p) =>
          (!kind || p.kind.toLowerCase() === kind.toLowerCase()) &&
          words.every((w) => `${p.id} ${p.kind} ${p.title}`.toLowerCase().includes(w)),
      );
    const kinds = [...new Set([...PRODUCTS.values()].map((p) => p.kind))],
      badKind = kind && !kinds.some((k) => k.toLowerCase() === kind.toLowerCase());
    const shown = hit.slice(0, limit);
    say('note', t('Shop products found: {0}', hit.length));
    return {
      type: 'tool_result',
      tool_use_id: block.id,
      content:
        `${hit.length} matches, showing ${shown.length} (id|kind|title|w×d×h|color)\n` +
        shown.map(productLine).join('\n') +
        (badKind ? `\nNo product kind "${kind}". Valid kinds: ${kinds.join(', ')}` : ''),
    };
  }
  if (block.name === 'get_room') {
    const room = (block.input || {}).room,
      ids = roomIds(plan);
    if (!ids.includes(room)) {
      const m = `no room "${room}"; valid rooms: ${ids.join(', ')}`;
      say('note error', t('Rejected: {0}', m));
      return { type: 'tool_result', tool_use_id: block.id, is_error: true, content: m };
    }
    const items = roomItems(room);
    sent.add(room);
    return {
      type: 'tool_result',
      tool_use_id: block.id,
      content: `Items of room "${room}" (${items.length}) in full:\n${slimJson(items)}`,
    };
  }
  if (block.name === 'get_plan') {
    roomIds(plan).forEach((r) => sent.add(r));
    return { type: 'tool_result', tool_use_id: block.id, content: slimPlan() };
  }
  if (block.name === 'get_items') {
    const { ids } = block.input || {},
      fail = (m) => {
        say('note error', t('Rejected: {0}', m));
        return { type: 'tool_result', tool_use_id: block.id, is_error: true, content: m };
      };
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 20 ||
      !ids.every((i) => typeof i === 'string')
    )
      return fail('ids must be a list of 1 to 20 item ids');
    const items = plan.items.filter((it) => ids.includes(it.id)),
      unknown = ids.filter((i) => !items.some((it) => it.id === i));
    return {
      type: 'tool_result',
      tool_use_id: block.id,
      content: JSON.stringify({ items, unknown_ids: unknown }),
    };
  }
  if (block.name !== 'apply_changes')
    return { type: 'tool_result', tool_use_id: block.id, is_error: true, content: 'unknown tool' };
  const fmtCheck = (c) =>
    `${c.severity}: ${c.item} — ${c.check}: ${c.value} (required ${c.required})`;
  const before = JSON.parse(JSON.stringify(plan)),
    beforeChecks = new Set(
      runChecks(before)
        .filter((c) => c.severity !== 'ok')
        .map(fmtCheck),
    );
  const empty = !(block.input.changes || []).length; // nothing to apply: no undo step, no rebuild
  const err = empty ? null : tryEdit(() => applyBatch(block.input.changes));
  if (err) {
    say('note error', t('Rejected: {0}', err));
    return {
      type: 'tool_result',
      tool_use_id: block.id,
      is_error: true,
      content: 'Batch rejected, plan unchanged: ' + err,
    };
  }
  const lines = empty ? [] : describe(before, plan),
    findings = runChecks(plan)
      .filter((c) => c.severity !== 'ok')
      .map(fmtCheck),
    newFindings = findings.filter((f) => !beforeChecks.has(f));
  if (!empty) say('note', lines.length ? lines.join('\n') : t('No change.'));
  return {
    type: 'tool_result',
    tool_use_id: block.id,
    content: JSON.stringify({
      applied: lines,
      new_checks_not_passing: newFindings,
      checks_not_passing_count: findings.length,
      ...(block.input.list_checks === true && { checks_not_passing: findings }),
    }),
  };
}
async function post(messages) {
  const headers = { 'content-type': 'application/json' };
  let pw = null;
  try {
    pw = localStorage.getItem(PWKEY);
  } catch (e) {}
  if (pw) headers['x-chat-password'] = pw;
  const kept = dropPhotos(messages);
  if (!kept)
    throw new Error(
      t('The photos are too large to send together: attach fewer or smaller photos.'),
    );
  let r;
  try {
    r = await fetch('/api/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify({ messages: kept, model }),
    });
  } catch (e) {
    throw new Error(t('Could not reach the assistant.'), { cause: e });
  }
  if (r.status === 404)
    throw new Error(t('The assistant runs only on the deployed site (Vercel), not in this build.'));
  const data = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (r.status === 401) {
    try {
      localStorage.removeItem(PWKEY);
    } catch (e) {}
    $('chatpw').hidden = false;
    $('chatpwinput').focus();
    throw new Error(t('Enter the chat password below, then send again.'));
  }
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
}
const lock = (on) => {
  sendBtn.disabled = $('chatmodel').disabled = $('chatnew').disabled = $('chatsbtn').disabled = on;
}; // a turn running blocks sending, the model select and switching chats
// chat list: swaps the transcript for the saved chats (title and date as text only)
function showList(open) {
  listOpen = open;
  log.hidden = open;
  $('chatlist').hidden = !open;
  $('chatsbtn').setAttribute('aria-pressed', String(open));
}
function drawList(chats) {
  const box = $('chatlist');
  box.textContent = '';
  if (!chats.length) {
    const n = document.createElement('div');
    n.className = 'msg note';
    n.textContent = t('No saved chats yet.');
    box.appendChild(n);
    return;
  }
  for (const c of chats) {
    const row = document.createElement('div'),
      open = document.createElement('button'),
      del = document.createElement('button'),
      title = document.createElement('span'),
      d = document.createElement('span'),
      now = c.id === chatId();
    row.className = 'chatitem' + (now ? ' current' : '');
    open.type = del.type = 'button';
    open.className = 'chatopen';
    del.className = 'chatdel';
    title.className = 'title';
    d.className = 'when';
    const named = c.title === 'New chat' || c.title === 'Photo' ? t(c.title) : c.title; // stored in English
    title.textContent = named;
    d.textContent = [
      new Date(c.updated).toLocaleString(lang === 'ka' ? 'ka-GE' : [], {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
      c.count === 1 ? t('{0} request', c.count) : t('{0} requests', c.count),
      ...(now ? [t('current')] : []),
    ].join(' · ');
    if (now) open.setAttribute('aria-current', 'true');
    open.append(title, d);
    open.onclick = () => openChat(c.id);
    del.textContent = '✕';
    del.setAttribute('aria-label', t('Delete chat: {0}', named));
    del.title = t('Delete this chat');
    del.onclick = () => removeChat(c);
    row.append(open, del);
    box.appendChild(row);
  }
}
async function openChat(id) {
  if (busy) return;
  showList(false);
  if (id === chatId()) return;
  busy = true;
  lock(true);
  try {
    const d = await load(id, true);
    if (d === false) {
      say(
        'note error',
        t('Could not open that chat (no connection). Staying on the current chat.'),
        false,
      );
      return;
    }
    setChat(id);
    restore(d);
  } finally {
    busy = false;
    lock(false);
  }
} // restore: the next message carries the full plan again
async function removeChat(c) {
  if (busy || !confirm(t('Delete the chat "{0}"? This cannot be undone.', c.title))) return;
  busy = true;
  lock(true);
  try {
    await drop(c.id);
    if (c.id === chatId()) {
      setChat(newChatId());
      restore(null);
    }
    drawList(localIndex());
  } finally {
    busy = false;
    lock(false);
  }
}
// photos: decoded, scaled to 1568 px and re-encoded as JPEG here; a 96 px thumbnail goes to the transcript
const MAX_PHOTOS = 4;
function drawPending() {
  const row = $('chatthumbs');
  row.textContent = '';
  row.hidden = !pending.length;
  pending.forEach((p, i) => {
    const w = document.createElement('span'),
      im = document.createElement('img'),
      x = document.createElement('button');
    w.className = 'chatthumb';
    im.src = p.thumb;
    im.alt = p.name;
    x.type = 'button';
    x.textContent = '✕';
    x.setAttribute('aria-label', t('Remove photo {0}', p.name));
    x.onclick = () => {
      pending.splice(i, 1);
      drawPending();
    };
    w.append(im, x);
    row.appendChild(w);
  });
}
async function addPhotos(files) {
  for (const f of [...files].filter((f) => f.type.startsWith('image/'))) {
    if (pending.length >= MAX_PHOTOS) {
      say('note error', t('At most {0} photos per message.', MAX_PHOTOS), false);
      break;
    }
    try {
      const p = await shrink(f);
      if (pending.length >= MAX_PHOTOS) {
        say('note error', t('At most {0} photos per message.', MAX_PHOTOS), false);
        break;
      }
      pending.push(p);
      drawPending();
    } catch (e) {
      say('note error', t('Could not read the photo {0}; skipped.', f.name || ''), false);
    }
  }
}
async function send() {
  const text = input.value.trim();
  if ((!text && !pending.length) || busy) return;
  busy = true;
  lock(true);
  try {
    await ready;
  } catch (e) {}
  if (listOpen) showList(false);
  input.value = '';
  const photos = pending,
    thumbs = photos.map((p) => p.thumb),
    req = text || '(see the attached photos)';
  pending = [];
  drawPending();
  const pre = [add('user', text, '', thumbs), add('note', t('Thinking…'))]; // shown at once; the check below can take up to 2 s
  const [other] = await Promise.all([fresh(), ensureProducts()]);
  pre.forEach((n) => n.remove());
  if (other) {
    other.commit();
    restore(other.data);
    say('note', t('Chat updated from another device.'), false);
  } // another device changed the chat since this one loaded
  const userLine = say('user', text, true, '', thumbs),
    userEntry = entries[entries.length - 1];
  const cut = trim(history);
  if (cut !== history) {
    history = cut;
    synced = null;
  } // oldest turns dropped near the server limits
  history = dropOldPhotos(compactOld(history)); // old rewrites happen only here, once per part
  const sentBase = new Set(sent),
    focus = focusRoom();
  let content = req;
  if (!history.length || !synced) {
    // full resync: the conversation holds one plan copy
    if (history.length) history = dropPlanCopies(history);
    sent.clear();
    if (focus) sent.add(focus);
    content = `[[CONTEXT]]\n${context()}\n\nCurrent plan (${PROJECT}.json), the state right now${history.length ? '; any plan or edit list earlier in this conversation is outdated' : ''}:\n${planIndex()}${focus && roomItems(focus).length ? '\n\n' + roomBlock(focus) : ''}\n[[/CONTEXT]]\n\nRequest: ${req}`;
  } else {
    const manual = describe(JSON.parse(synced), plan),
      pre = manual.length
        ? [`Edits made by hand in the editor since your last turn:\n${manual.join('\n')}`]
        : [];
    if (focus && !sent.has(focus)) {
      sent.add(focus);
      if (roomItems(focus).length) pre.push(roomBlock(focus));
    }
    if (pre.length) content = `${pre.join('\n\n')}\n\nRequest: ${req}`;
  }
  if (photos.length)
    content = [
      ...photos.flatMap((p) => [
        { type: 'text', text: `[photo: ${p.name}]` },
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: p.data } },
      ]),
      { type: 'text', text: content },
    ];
  const base = history.slice(); // base = the conversation to fall back to if this request fails
  history = [...base, { role: 'user', content }];
  const wait = say('note', t('Thinking…'), false);
  try {
    let last = '';
    for (let turn = 0; turn < 30; turn++) {
      wait.textContent = turn > 0 ? t('Thinking · step {0}…', turn + 1) : t('Thinking…');
      log.appendChild(wait);
      log.scrollTop = log.scrollHeight;
      const r = await post(history);
      last = r.stop_reason;
      history.push({ role: 'assistant', content: r.content }); // content goes back unchanged (thinking blocks included)
      for (const b of r.content)
        if (b.type === 'text' && b.text.trim())
          say('bot', b.text.trim(), true, labelOf(r.model || model));
      if (r.stop_reason === 'refusal') {
        say('note error', t('The request was declined.'));
        break;
      }
      if (r.stop_reason === 'max_tokens') {
        say('note error', t('The answer was cut off; say "continue" to get the rest.'));
        break;
      }
      if (r.stop_reason !== 'tool_use') break;
      const tools = r.content.filter((b) => b.type === 'tool_use');
      wait.textContent = t('Applying {0}…', tools.map((b) => b.name).join(', '));
      log.appendChild(wait);
      log.scrollTop = log.scrollHeight;
      history.push({ role: 'user', content: tools.map(runTool) });
    } // all results of one turn in a single message
    if (last === 'tool_use') {
      say('note', t(STOP_TEXT));
      history.push({ role: 'assistant', content: [{ type: 'text', text: STOP_TEXT }] });
    } // close the turn: the stored conversation ends with an assistant message
    history = repair(history); // never keep an unanswered tool_use
    if (history.length > base.length) synced = JSON.stringify(plan);
  } catch (e) {
    if (history.length === base.length + 1) {
      userLine.remove();
      entries = entries.filter((x) => x !== userEntry);
      input.value = text;
      pending = photos;
      drawPending();
    } // no answer arrived: the message goes back into the input
    say('note error', e.message);
    if (history.length > base.length + 1)
      say(
        'note',
        t(
          'This request was left out of the conversation; the plan keeps the edits already applied.',
        ),
      );
    history = base;
    sent.clear();
    sentBase.forEach((r) => sent.add(r));
  }
  wait.remove();
  persist();
  busy = false;
  lock(false);
  input.focus();
}

function setChatOpen(open) {
  panel.hidden = !open;
  const btn = $('chatBtn');
  if (btn) {
    btn.setAttribute('aria-pressed', String(open));
    btn.setAttribute('aria-expanded', String(open));
  }
  open ? setHint(CHAT_HINT) : resetHint();
  if (open) {
    ensureProducts();
    input.focus();
  }
}

export const MODEL_WORDS = [msg('fast'), msg('most capable')];
if ($('chatBtn')) {
  const off = !!import.meta.env.VITE_NO_ASSETS;
  $('chatBtn').hidden = off;
  $('chatBtn').setAttribute('aria-controls', 'chatpanel');
  $('chatBtn').setAttribute('aria-expanded', String(!panel.hidden));
  const pick = $('chatmodel');
  CHAT_MODELS.forEach((m) =>
    pick.add(
      new Option(
        m.label.replace(/\((fast|most capable)\)/, (_, w) => `(${t(w)})`),
        m.id,
      ),
    ),
  );
  pick.value = model;
  pick.onchange = () => {
    model = pick.value;
    try {
      localStorage.setItem(MODELKEY, model);
    } catch (e) {}
  };
  const first = chatId();
  ready = load().then((d) => {
    if (d && !busy && chatId() === first) restore(d);
  });
  watch(
    () => busy,
    (d) => restore(d),
  );
  $('chatBtn').onclick = () => setChatOpen(panel.hidden);
  if ($('chatclose'))
    $('chatclose').onclick = () => {
      setChatOpen(false);
      $('chatBtn').focus();
    };
  panel.onkeydown = (ev) => {
    if (ev.key === 'Escape' && !ev.isComposing && ev.keyCode !== 229) {
      ev.stopPropagation();
      setChatOpen(false);
      $('chatBtn').focus();
    }
  };
  if ($('chatform'))
    $('chatform').onsubmit = (ev) => {
      ev.preventDefault();
      send();
    };
  else sendBtn.onclick = send;
  input.onkeydown = (ev) => {
    if (ev.key !== 'Escape') ev.stopPropagation();
    if (ev.isComposing || ev.keyCode === 229) return;
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      send();
    }
  };
  $('chatattach').onclick = () => $('chatfile').click();
  $('chatfile').onchange = () => {
    addPhotos($('chatfile').files);
    $('chatfile').value = '';
  };
  const imgs = (dt) => dt && [...dt.files].filter((f) => f.type.startsWith('image/'));
  panel.addEventListener('paste', (ev) => {
    const f = imgs(ev.clipboardData);
    if (f && f.length) {
      ev.preventDefault();
      addPhotos(f);
    }
  });
  panel.addEventListener('dragover', (ev) => {
    if (ev.dataTransfer && [...ev.dataTransfer.types].includes('Files')) ev.preventDefault();
  });
  panel.addEventListener('drop', (ev) => {
    if (!ev.dataTransfer || ![...ev.dataTransfer.types].includes('Files')) return;
    ev.preventDefault();
    const f = imgs(ev.dataTransfer);
    if (f.length) addPhotos(f);
    else say('note error', t('Only photos can be attached.'), false);
  }); // any file drop is handled here, never navigated to
  $('chatnew').onclick = () => {
    if (busy) return;
    showList(false);
    if (!(history.length || entries.length)) return;
    setChat(newChatId());
    restore(null);
    input.focus();
  }; // the old chat stays in the list
  $('chatsbtn').onclick = async () => {
    if (busy) return;
    if (listOpen) {
      showList(false);
      return;
    }
    showList(true);
    drawList(localIndex());
    const chats = await loadIndex();
    if (listOpen) drawList(chats);
  };
  if ($('chatundo'))
    $('chatundo').onclick = () => {
      if (!busy) editHistory('undo', 1);
    };
  const savePw = () => {
    try {
      localStorage.setItem(PWKEY, $('chatpwinput').value);
    } catch (e) {}
    $('chatpw').hidden = true;
    $('chatpwinput').value = '';
    $('chatpwinput').type = 'password';
    if ($('chatpwtoggle')) {
      $('chatpwtoggle').setAttribute('aria-pressed', 'false');
      $('chatpwtoggle').setAttribute('aria-label', t('Show password'));
      $('chatpwtoggle').textContent = t('Show');
    }
    input.focus();
  };
  if ($('chatpw').tagName === 'FORM')
    $('chatpw').onsubmit = (ev) => {
      ev.preventDefault();
      savePw();
    };
  else $('chatpwsave').onclick = savePw;
  if ($('chatpwtoggle'))
    $('chatpwtoggle').onclick = () => {
      const inp = $('chatpwinput'),
        show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      $('chatpwtoggle').setAttribute('aria-pressed', String(show));
      $('chatpwtoggle').setAttribute('aria-label', show ? t('Hide password') : t('Show password'));
      $('chatpwtoggle').textContent = show ? t('Hide') : t('Show');
    };
  $('chatpwinput').onkeydown = (ev) => {
    if (ev.key !== 'Escape') ev.stopPropagation();
  };
}
