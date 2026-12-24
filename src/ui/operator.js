// Bar buttons for documents and new apartments; their panels load on first use.
import { VIEWER } from '../plan/access.js';

const lazy = (id, load, hidden) => {
  const b = document.getElementById(id);
  if (!b) return;
  if (hidden) b.parentElement.hidden = true;
  else b.onclick = async () => (await load()).open();
};
lazy('packBtn', () => import('./pack.js'));
lazy('newBtn', () => import('./newplan.js'), VIEWER);
