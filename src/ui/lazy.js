// Chat, Wardrobe, Electrical and Lists UIs load on their button's first click; their own code then takes over the button.
import { showToast } from './toast.js';
import { VIEWER } from '../plan/access.js';
import { t } from '../i18n.js';

const LOADERS = {
  chat: () => import('./chat.js'),
  wardrobe: () => import('./wardrobe.js'),
  elec: () => import('./electrical.js'),
  lists: () => import('./lists.js'),
};
const BUTTONS = { chat: 'chatBtn', wardrobe: 'wardrobe', elec: 'electrical', lists: 'lists' };
const loaded = {};
// a client link gets the lists only: the other modes edit or call the assistant
const allowed = (k) => !VIEWER || k === 'lists';
export const loadMode = (k) =>
  allowed(k) ? (loaded[k] ||= LOADERS[k]()) : Promise.reject(new Error('view only'));
window.__loadMode = loadMode; // test hook: resolves once the UI (and its window.__ hook) exists
for (const [k, id] of Object.entries(BUTTONS)) {
  const b = document.getElementById(id);
  if (!b) continue;
  if (!allowed(k) || (k === 'chat' && import.meta.env.VITE_NO_ASSETS)) {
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
      showToast(t('Could not load this panel. Check your connection and try again.'), {
        id: 'lazyfail',
        ms: 5000,
      });
      return;
    }
    b.click(); // the loaded module replaced this handler
  };
}
