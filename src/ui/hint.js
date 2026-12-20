import { MOBILE, state } from '../scene.js';

export const HINT = 'W A S D move · Drag rotate · Right-drag pan · Scroll zoom';
export const WALK_HINT = MOBILE
  ? 'Left stick moves · drag to look · tap ✕ to leave'
  : 'W A S D / arrows move · Shift runs · P photo · click the view, then move the mouse to look · Esc leaves';
export const EDIT_HINT =
  'Click an item or wall to edit its values · drag to move (snaps to walls, items, 5 cm; Shift = free) · drag empty space to orbit · the Edit plan button leaves';
export const WARDROBE_HINT = 'Esc closes the Wardrobe planner';
export const ELEC_HINT = 'Electrical plan: Esc closes it';
export const LISTS_HINT = 'Lists: Esc closes it';
export const CHAT_HINT = 'Type a request · Esc closes the Assistant';

const el = () => document.getElementById('hint');
export const setHint = (text) => {
  if (el()) el().textContent = text;
};
// the hint of the mode that is still on, else the default
export const resetHint = () =>
  setHint(
    state.elec
      ? ELEC_HINT
      : state.lists
        ? LISTS_HINT
        : state.wardrobe
          ? WARDROBE_HINT
          : state.walk
            ? WALK_HINT
            : state.moveMode
              ? EDIT_HINT
              : document.getElementById('chatpanel')?.hidden === false
                ? CHAT_HINT
                : HINT,
  );
