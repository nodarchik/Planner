// The operator's control of the client link (api/share.js): create, copy, revoke. Not in a client link or the single-file build.
import { PROJECT, withProject } from '../plan/project.js';
import { VIEWER, askPassword, authHeaders } from '../plan/access.js';
import { showPanel } from './toast.js';

const button = document.getElementById('shareBtn');

function panel(text, actions = []) {
  document.getElementById('sharenote')?.remove();
  const n = showPanel(text, [...actions, ['Close', () => n.remove()]], { id: 'sharenote' });
}
const CHOICES = [
  ['New link', () => send('POST')],
  ['Revoke link', () => send('DELETE')],
];
const open = () =>
  panel(
    'Client link: whoever has it can view this apartment, not change it. A new link stops the old one.',
    CHOICES,
  );

async function send(method) {
  const call = () => fetch(withProject('/api/share'), { method, headers: authHeaders() });
  let r, j;
  try {
    r = await call();
    if (r.status === 401 && askPassword()) r = await call();
    j = await r.json().catch(() => null);
  } catch (e) {
    return panel('Could not reach the server. Nothing changed.', CHOICES);
  }
  if (r.status === 401) return panel('Wrong or missing password. Nothing changed.', CHOICES);
  if (r.ok && method === 'DELETE' && j?.ok)
    return panel('The link is revoked. It does not open any more.', CHOICES);
  if (r.ok && j?.token)
    return made(`${location.origin}${location.pathname}?p=${PROJECT}#s=${j.token}`);
  panel(
    j?.error && j.error !== 'storage not configured'
      ? j.error
      : 'Client links need the shared storage, and there is none here.',
  );
}
function made(url) {
  const actions = [['Copy link', copy], ...CHOICES];
  function copy() {
    navigator.clipboard.writeText(url).then(
      () => panel(`Link copied. It is shown only now: ${url}`, actions),
      () => panel(`Copy this link now, it is shown only once: ${url}`, actions),
    );
  }
  panel(`New link, shown only now: ${url}`, actions);
  copy();
}

if (button) {
  button.hidden = VIEWER || !!import.meta.env.VITE_NO_ASSETS;
  button.onclick = open;
}
