// Notes overlay: one numbered HTML badge per pinned note, projected from its 3D point (labels via dims.js). Never part of the scene, so renders and screenshots stay clean.
import { state } from '../scene.js';
import { plan } from '../plan/plan.js';
import { isPin, pinNumber } from '../plan/notes.js';
import { addLabel, labels } from './dims.js';
import { loadMode } from './lazy.js';
import { t } from '../i18n.js';

let mine = [];
function clear() {
  for (const L of mine) {
    L.el.remove();
    const i = labels.indexOf(L);
    if (i >= 0) labels.splice(i, 1);
  }
  mine = [];
}
function rebuild() {
  clear();
  for (const p of plan.items) {
    if (!isPin(p) || !Array.isArray(p.pos)) continue;
    const L = addLabel(
      p.pos[0],
      p.pos[1],
      p.h ?? 1.2,
      [p.done ? '✓' : String(pinNumber(p.id) ?? '?')],
      'note',
      'note',
    );
    L.el.hidden = true; // main.js shows it on the next frame
    L.el.dataset.note = p.id;
    L.el.classList.toggle('done', !!p.done);
    L.el.classList.toggle('picked', state.noteSel === p.id);
    L.el.title = (p.text || t('Note')) + (p.done ? ` ${t('(done)')}` : '');
    L.el.onclick = async () => {
      if (!state.openNote) await loadMode('lists');
      state.openNote(p.id);
    };
    mine.push(L);
  }
  state.dirty = true;
}
state.rebuildNotes3d = rebuild;
export function setShowNotes(on) {
  state.showNotes = !!on;
  document.getElementById('tnotes')?.setAttribute('aria-pressed', String(!!on));
  state.dirty = true;
}
// highlight the badge of one note (null = none)
export function selectNote(id) {
  state.noteSel = id;
  for (const L of mine) L.el.classList.toggle('picked', L.el.dataset.note === id);
  state.dirty = true;
}
export const badges = () =>
  mine.map((L) => ({ id: L.el.dataset.note, hidden: L.el.hidden, text: L.el.textContent })); // test hook
