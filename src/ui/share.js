// The operator's control of the client link (api/share.js): create, copy, revoke. Not in a client link or the single-file build.
import { PROJECT, withProject } from '../plan/project.js';
import { VIEWER, askPassword, authHeaders } from '../plan/access.js';
import { showPanel } from './toast.js';
import { lang, t } from '../i18n.js';

const button = document.getElementById('shareBtn');

let linkLang = lang; // the language the client's link opens in
function panel(text, actions = []) {
  document.getElementById('sharenote')?.remove();
  const n = showPanel(text, [...actions, [t('Close'), () => n.remove()]], { id: 'sharenote' });
  if (!actions.length) return;
  const pick = document.createElement('select');
  pick.className = 'sel';
  pick.setAttribute('aria-label', t("Language of the client's page"));
  pick.append(new Option('ქართული', 'ka'), new Option('English', 'en'));
  pick.value = linkLang;
  pick.onchange = () => (linkLang = pick.value);
  n.querySelector('p').after(pick);
}
const CHOICES = [
  [t('New link'), () => send('POST')],
  [t('Revoke link'), () => send('DELETE')],
];
const open = () =>
  panel(
    t(
      'Client link: whoever has it can view this apartment, not change it. They see the plan, the budget prices, shop names, notes and note photos. A new link stops the old one.',
    ),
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
    return panel(t('Could not reach the server. Nothing changed.'), CHOICES);
  }
  if (r.status === 401) return panel(t('Wrong or missing password. Nothing changed.'), CHOICES);
  if (r.ok && method === 'DELETE' && j?.ok)
    return panel(t('The link is revoked. It does not open any more.'), CHOICES);
  if (r.ok && j?.token)
    return made(
      `${location.origin}${location.pathname}?p=${PROJECT}&lang=${linkLang}#s=${j.token}`,
    );
  panel(
    j?.error && j.error !== 'storage not configured'
      ? j.error
      : t('Client links need the shared storage, and there is none here.'),
  );
}
function made(url) {
  const actions = [[t('Copy link'), copy], ...CHOICES];
  function copy() {
    navigator.clipboard.writeText(url).then(
      () => panel(t('Link copied. It is shown only now: {0}', url), actions),
      () => panel(t('Copy this link now, it is shown only once: {0}', url), actions),
    );
  }
  panel(t('New link, shown only now: {0}', url), actions);
  copy();
}

if (button) {
  button.hidden = VIEWER || !!import.meta.env.VITE_NO_ASSETS;
  button.onclick = open;
}
