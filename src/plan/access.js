// How this browser proves itself to the server. The password belongs to the device, not to one apartment.
export const PWKEY = 'palace1-chat-password';
export function authHeaders() {
  let pw = null;
  try {
    pw = localStorage.getItem(PWKEY);
  } catch (e) {}
  return pw ? { 'x-chat-password': pw } : {};
}
