// Chat, Wardrobe, Electrical and Lists UIs load on their button's first click; their own code then takes over the button.
import { showToast } from './toast.js';

const LOADERS = {
  chat: () => import('./chat.js'),
  wardrobe: () => import('./wardrobe.js'),
  elec: () => import('./electrical.js'),
  lists: () => import('./lists.js'),
};
const BUTTONS = { chat: 'chatBtn', wardrobe: 'wardrobe', elec: 'electrical', lists: 'lists' };
const loaded = {};
export const loadMode = (k) => (loaded[k] ||= LOADERS[k]());
window.__loadMode = loadMode; // test hook: resolves once the UI (and its window.__ hook) exists
for (const [k, id] of Object.entries(BUTTONS)) {
  const b = document.getElementById(id);
  if (!b) continue;
  if (k === 'chat' && import.meta.env.VITE_NO_ASSETS) {
    b.hidden = true;
    continue;
  }
  let busy = false;
  b.onclick = async () => {
    if (busy) return;
    busy = true;
    try {
      await loadMode(k);
    } catch (e) {
      busy = false;
      delete loaded[k]; // a failed import must not stay cached
      console.error(e);
      showToast('Could not load this panel. Check your connection and try again.', {
        id: 'lazyfail',
        ms: 5000,
      });
      return;
    }
    b.click(); // the loaded module replaced this handler
  };
}
