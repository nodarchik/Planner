// Notes tab of the Lists mode: pinned notes per room, placing a pin by a click in the 3D view, done ticks, photos (api/photo.js). Loaded with Lists.
import * as THREE from 'three';
import { camera, renderer, state, world } from '../scene.js';
import { M } from '../materials.js';
import { plan } from '../plan/plan.js';
import { withProject } from '../plan/project.js';
import { PWKEY, VIEWER, authHeaders } from '../plan/access.js';
import { active } from '../plan/sync.js';
import { MAX_PHOTOS, MAX_TEXT, nextPinId, notesRows, photosOf } from '../plan/notes.js';
import { edit, redo, undo } from './editor.js';
import { resetHint, setHint } from './hint.js';
import { selectNote, setShowNotes } from './notes3d.js';
import { shrink } from './shrink.js';
import { showToast } from './toast.js';
import { t } from '../i18n.js';

const CAP = 1.4 * 1024 * 1024,
  PLACE_HINT = t('Click a point in the 3D view to place the note · Esc cancels');
const esc = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );
const pinOf = (id) => plan.items.find((i) => i.id === id && i.type === 'pin'),
  r2 = (v) => Math.round(v * 100) / 100;
let box = null,
  openOnly = false,
  placing = null, // callback(x, y, h) while waiting for a click in the 3D view
  viewer = null,
  asked = false,
  off = ''; // why uploads are off, from a 503 of /api/photo

/* ---------- photos ---------- */
const urls = new Map(); // key -> Promise<object URL>
async function api(url, init = {}) {
  const go = () => fetch(url, { ...init, headers: { ...init.headers, ...authHeaders() } });
  let r = await go();
  if (r.status === 401 && !asked && !VIEWER) {
    asked = true;
    const pw = prompt(t('Photo password (the same as the assistant):'));
    if (pw) {
      try {
        localStorage.setItem(PWKEY, pw);
      } catch (e) {}
      r = await go();
    }
  }
  return r;
}
const photoUrl = (key) => {
  if (!urls.has(key))
    urls.set(
      key,
      api(withProject('/api/photo?key=' + encodeURIComponent(key)))
        .then((r) => {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.blob();
        })
        .then((b) => URL.createObjectURL(b))
        .catch((e) => {
          urls.delete(key);
          throw e;
        }),
    );
  return urls.get(key);
};
async function upload(file, id) {
  const s = await shrink(file, { qualities: [0.8, 0.7, 0.6, 0.5, 0.4], cap: CAP }),
    bin = atob(s.data),
    bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const r = await api(withProject('/api/photo?id=' + encodeURIComponent(id)), {
      method: 'PUT',
      headers: { 'content-type': 'image/jpeg' },
      body: bytes,
    }),
    j = await r.json().catch(() => null);
  if (r.status === 503) off = j?.error || t('Photos need the shared storage');
  if (!r.ok || !j || typeof j.key !== 'string') throw new Error(j?.error || `HTTP ${r.status}`);
  urls.set(j.key, Promise.resolve(URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }))));
  return { key: j.key, w: s.w, h: s.h };
}
async function addPhotos(id, files) {
  for (const f of files) {
    const p = pinOf(id);
    if (!p || photosOf(p).length >= MAX_PHOTOS) break;
    try {
      const ph = await upload(f, id);
      if (!pinOf(id)) return; // the note was deleted while the upload ran
      commit(() => {
        const q = pinOf(id);
        if (!Array.isArray(q.photos)) q.photos = [];
        q.photos.push(ph);
      }, true);
    } catch (e) {
      showToast(t('Photo not added: {0}', e.message || e), { id: 'notephoto', ms: 6000 });
      if (off && box) draw();
    }
  }
}
function view(key) {
  if (!viewer) {
    viewer = document.createElement('div');
    viewer.id = 'ntView';
    viewer.hidden = true;
    viewer.innerHTML = `<img alt="${t('Photo of the note')}">`;
    viewer.onclick = closeView;
    document.body.append(viewer);
  }
  photoUrl(key)
    .then((u) => {
      viewer.firstChild.src = u;
      viewer.hidden = false;
    })
    .catch(() => showToast(t('Could not load the photo.'), { id: 'notephoto', ms: 4000 }));
}
const closeView = () => viewer && (viewer.hidden = true);

/* ---------- placing ---------- */
const ray = new THREE.Raycaster(),
  ndc = new THREE.Vector2(),
  floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
  hitP = new THREE.Vector3();
// the first surface under the click: x, y on the plan; height from a wall, else 1.2 m
function spot(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  for (const h of ray.intersectObject(world, true)) {
    if (!h.object.isMesh || h.object.material === M.sheer) continue;
    let vis = true;
    for (let p = h.object; p; p = p.parent) if (!p.visible) vis = false;
    if (!vis) continue;
    const ny = h.face
      ? Math.abs(h.face.normal.clone().transformDirection(h.object.matrixWorld).y)
      : 1;
    return [
      r2(h.point.x),
      r2(h.point.z),
      ny < 0.5 ? Math.min(2.6, Math.max(0.1, r2(h.point.y))) : 1.2,
    ];
  }
  return ray.ray.intersectPlane(floor, hitP) ? [r2(hitP.x), r2(hitP.z), 1.2] : null;
}
let down = null;
const onDown = (ev) => (down = [ev.clientX, ev.clientY]),
  onUp = (ev) => {
    if (!placing || !down || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 5) return;
    const s = spot(ev),
      cb = placing;
    if (!s) return;
    stopPlace();
    cb(...s);
  };
function startPlace(cb) {
  if (VIEWER) return;
  placing = cb;
  const c = renderer.domElement;
  c.addEventListener('pointerdown', onDown, true);
  c.addEventListener('pointerup', onUp, true);
  c.style.cursor = 'crosshair';
  setHint(PLACE_HINT);
  if (box) draw();
}
function stopPlace() {
  if (!placing) return;
  placing = null;
  const c = renderer.domElement;
  c.removeEventListener('pointerdown', onDown, true);
  c.removeEventListener('pointerup', onUp, true);
  c.style.cursor = '';
  resetHint();
  if (box) draw();
}
export const cancelPlace = stopPlace;
// Esc closes the photo, else cancels placing; the Lists handler skips an Esc that was handled here
addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  if (viewer && !viewer.hidden) closeView();
  else if (placing) stopPlace();
  else return;
  ev.preventDefault();
});

/* ---------- edits ---------- */
// every change goes through the editor's edit() (undo, summary, sync); no 3D rebuild, only the badges
function commit(fn, redraw) {
  if (VIEWER) return;
  edit(fn, { none: true });
  state.rebuildNotes3d?.();
  if (redraw && box) draw();
}
const addNote = () =>
  startPlace((x, y, h) => {
    const id = nextPinId(plan);
    commit(() => plan.items.push({ id, type: 'pin', pos: [x, y], h, text: '' }), true);
    setSel(id);
    box?.querySelector(`[data-id="${id}"] textarea`)?.focus();
  });
function setSel(id) {
  selectNote(id);
  setShowNotes(true);
  box?.querySelectorAll('.nt').forEach((n) => n.classList.toggle('picked', n.dataset.id === id));
}
export function showNote(id) {
  setSel(id);
  const n = box?.querySelector(`[data-id="${id}"]`);
  n?.scrollIntoView?.({ block: 'nearest' });
}

/* ---------- list ---------- */
const photoOk = () => active() && !off;
function card(r) {
  const full = r.photoCount >= MAX_PHOTOS,
    ok = photoOk();
  return `<article class="nt${r.done ? ' done' : ''}${state.noteSel === r.id ? ' picked' : ''}" data-id="${esc(r.id)}"><header><b class="nt-n">${r.n}</b><label><input type="checkbox" data-f="done" aria-label="${t('Note {0} done', r.n)}"${r.done ? ' checked' : ''}> ${t('Done')}</label><span class="nt-pos">x ${r.x.toFixed(2)} · y ${r.y.toFixed(2)}</span><span class="ls-sp"></span><button type="button" data-act="place">${t('Place')}</button><button type="button" data-act="del">${t('Delete')}</button></header><textarea data-f="text" rows="2" maxlength="${MAX_TEXT}" placeholder="${t('Note for me or the builder')}" aria-label="${t('Note {0} text', r.n)}">${esc(r.text)}</textarea><div class="nt-photos">${r.photos
    .map(
      (p, i) =>
        `<span class="nt-thumb"><button type="button" data-act="view" data-key="${esc(p.key)}" aria-label="${t('Open photo {0} of note {1}', i + 1, r.n)}"><img data-key="${esc(p.key)}" alt="${t('Photo {0}', i + 1)}"></button><button type="button" data-act="rmphoto" data-i="${i}" aria-label="${t('Remove photo {0} of note {1}', i + 1, r.n)}">✕</button></span>`,
    )
    .join(
      '',
    )}<button type="button" data-act="photo"${ok && !full ? '' : ' disabled'}>${t('Add photo')}</button><input type="file" accept="image/*" multiple hidden data-f="file"><span class="nt-count">${r.photoCount} / ${MAX_PHOTOS}</span>${ok ? '' : `<span class="nt-why">${esc(off || t('Photos need the shared storage'))}</span>`}</div></article>`;
}
function draw() {
  const rows = notesRows(plan, { openOnly }),
    all = notesRows(plan),
    groups = [];
  for (const r of rows) {
    if (groups.at(-1)?.room !== r.room) groups.push({ room: r.room, name: r.roomName, rows: [] });
    groups.at(-1).rows.push(r);
  }
  box.innerHTML = `<div class="ls-miss"><button type="button" data-act="add"${placing ? ' disabled' : ''}>${t('Add note')}</button><button type="button" data-act="undo">${t('Undo')}</button><button type="button" data-act="redo">${t('Redo')}</button><label><input type="checkbox" id="ntOpen"${openOnly ? ' checked' : ''}> ${t('Open only')}</label><span id="ntCount">${t('{0} open · {1} done', all.filter((r) => !r.done).length, all.filter((r) => r.done).length)}</span></div>${placing ? `<p class="ls-note" role="status">${PLACE_HINT}</p>` : ''}${
    groups.length
      ? groups
          .map(
            (g) =>
              `<section class="nt-room"><h3>${esc(g.name)}</h3>${g.rows.map(card).join('')}</section>`,
          )
          .join('')
      : `<p class="ls-note">${all.length ? t('No open notes.') : t('No notes yet. Add one, then click a point in the 3D view.')}</p>`
  }`;
  if (VIEWER) readOnly();
  for (const im of box.querySelectorAll('img[data-key]'))
    photoUrl(im.dataset.key)
      .then((u) => (im.src = u))
      .catch(() =>
        im.replaceWith(
          Object.assign(document.createElement('span'), {
            textContent: '?',
            title: t('Photo not available'),
          }),
        ),
      );
}
// a client link reads notes and photos: every control that changes them goes, "Open only" stays
function readOnly() {
  for (const n of box.querySelectorAll(
    '[data-act]:not([data-act="view"]), .nt input[type=file], .nt-why, .nt-count',
  ))
    n.remove();
  for (const n of box.querySelectorAll('[data-f="done"]')) n.disabled = true;
  for (const n of box.querySelectorAll('textarea')) n.readOnly = true;
}
export const notesDraw = () => box && draw();
export function mountNotes(el) {
  box = el;
  el.onclick = (ev) => {
    const b = ev.target.closest('button[data-act]'),
      c = ev.target.closest('.nt'),
      id = c?.dataset.id;
    if (c) setSel(id);
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'add') addNote();
    else if (act === 'undo') undo();
    else if (act === 'redo') redo();
    else if (act === 'view') view(b.dataset.key);
    else if (act === 'photo') c.querySelector('input[type=file]').click();
    else if (act === 'place')
      startPlace((x, y, h) => {
        if (pinOf(id)) commit(() => ((pinOf(id).pos = [x, y]), (pinOf(id).h = h)), true);
      });
    else if (act === 'del')
      commit(
        () =>
          plan.items.splice(
            plan.items.findIndex((i) => i.id === id),
            1,
          ),
        true,
      );
    else if (act === 'rmphoto')
      commit(() => {
        const p = pinOf(id);
        photosOf(p).splice(+b.dataset.i, 1);
        if (!photosOf(p).length) delete p.photos;
      }, true);
  };
  el.onchange = (ev) => {
    const t = ev.target,
      id = t.closest('.nt')?.dataset.id;
    if (t.id === 'ntOpen') {
      openOnly = t.checked;
      return draw();
    }
    const p = id && pinOf(id);
    if (!p) return;
    if (t.dataset.f === 'done') {
      commit(() => (t.checked ? (p.done = true) : delete p.done), false);
      t.closest('.nt').classList.toggle('done', t.checked);
      refreshCount();
    } else if (t.dataset.f === 'text') {
      const v = t.value.slice(0, MAX_TEXT);
      if (v !== (p.text || '')) commit(() => (v ? (p.text = v) : delete p.text), false);
    } else if (t.dataset.f === 'file') {
      const files = [...t.files];
      t.value = '';
      addPhotos(id, files);
    }
  };
}
function refreshCount() {
  const all = notesRows(plan),
    n = box.querySelector('#ntCount');
  if (n)
    n.textContent = t(
      '{0} open · {1} done',
      all.filter((r) => !r.done).length,
      all.filter((r) => r.done).length,
    );
  if (openOnly) draw();
}
