// How this browser proves itself to the server: the client link token (#s=...), else the password.
import { t } from '../i18n.js';
export const PWKEY = 'palace1-chat-password'; // the password belongs to the device, not to one apartment
const share =
  !import.meta.env?.VITE_NO_ASSETS && typeof location !== 'undefined'
    ? new URLSearchParams(location.hash.slice(1)).get('s')
    : null;
// opened from a client link: view only. A broken token stays in this mode and is refused by the server.
export const VIEWER = share !== null;
const token = VIEWER && /^[\w-]+$/.test(share) ? share : 'invalid';
export function authHeaders() {
  if (VIEWER) return { 'x-share-token': token }; // never the password as well
  let pw = null;
  try {
    pw = localStorage.getItem(PWKEY);
  } catch (e) {}
  return pw ? { 'x-chat-password': pw } : {};
}
// ask for the password and keep it; false = cancelled
export function askPassword() {
  const pw = prompt(t('Plan password (the same as the assistant):'));
  if (!pw) return false;
  try {
    localStorage.setItem(PWKEY, pw);
  } catch (e) {}
  return true;
}
// another link in the same tab only changes the fragment: start again
if (typeof addEventListener === 'function' && !import.meta.env?.VITE_NO_ASSETS)
  addEventListener('hashchange', () => {
    if (new URLSearchParams(location.hash.slice(1)).get('s') !== share) location.reload();
  });
// a browser can print the address in the page footer: the token leaves the address while printing
if (VIEWER && typeof addEventListener === 'function') {
  let hidden = '';
  const address = (hash) =>
    history.replaceState(history.state, '', location.pathname + location.search + hash);
  addEventListener('beforeprint', () => {
    if (!location.hash) return;
    hidden = location.hash;
    address('');
  });
  addEventListener('afterprint', () => {
    if (!hidden) return;
    address(hidden);
    hidden = '';
  });
}
