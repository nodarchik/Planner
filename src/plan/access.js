// How this browser proves itself to the server: the client link token (#s=...), else the password.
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
// another link in the same tab only changes the fragment: start again
if (typeof addEventListener === 'function' && !import.meta.env?.VITE_NO_ASSETS)
  addEventListener('hashchange', () => {
    if (new URLSearchParams(location.hash.slice(1)).get('s') !== share) location.reload();
  });
