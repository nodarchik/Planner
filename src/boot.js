// Entry: picks the apartment from ?p=, loads its plan, then starts the app. Switching apartment is a page load.
import { DEFAULT_ID, setProject, validId } from './plan/project.js';
import { PWKEY, VIEWER, authHeaders } from './plan/access.js';
import { applyPatch } from './plan/patch.js';
import { initPlan, plan, withDefaults } from './plan/plan.js';

// only the plans this build ships (PLANS in vite.config.js); the rest are not in the output
const PLANS = {};
if (import.meta.env.VITE_SHIP_PALACE1) PLANS.palace1 = () => import('./plan/palace1.json');
if (import.meta.env.VITE_SHIP_DEMO) PLANS.demo = () => import('./plan/demo.json');
const loader = document.getElementById('loader');

// index.html is written for palace1: another apartment takes its name and drops what only palace1 has
function dressPage(name) {
  document.title = name;
  document.querySelector('h1').textContent = name;
  document.querySelectorAll('[data-palace1]').forEach((e) => e.remove());
}

const el = (tag, props, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
// a full-page message in place of the app
const screen = (text, ...more) =>
  loader.replaceChildren(el('div', { className: 'gate' }, el('p', {}, text), ...more));
const link = (text, href) => el('a', { href, textContent: text });
const notFound = (id) =>
  screen(`There is no apartment "${id}". `, link('Open the default apartment', location.pathname));

function askPassword() {
  const input = el('input', {
      type: 'password',
      required: true,
      autocomplete: 'current-password',
      ariaLabel: 'Password',
    }),
    form = el('form', {}, input, el('button', { type: 'submit' }, 'Open'));
  form.onsubmit = (e) => {
    e.preventDefault();
    try {
      localStorage.setItem(PWKEY, input.value);
    } catch (err) {}
    location.reload();
  };
  screen(
    authHeaders()['x-chat-password']
      ? 'Wrong password. Try again.'
      : 'This apartment is private. Enter the password.',
    form,
  );
}

// one GET with this browser's password or client link; null = a screen says why there is no answer
async function read(path, id) {
  let r, j;
  try {
    r = await fetch(path, { headers: authHeaders(), cache: 'no-store' });
    j = await r.json().catch(() => null);
  } catch (e) {
    screen('Could not reach the server. ', link('Try again', location.href));
    return null;
  }
  if (r.ok && j) return j;
  if (r.status === 401 && VIEWER)
    screen('This link is not valid any more. Ask the person who sent it for a new one.');
  else if (r.status === 401) askPassword();
  else if (r.status === 400) notFound(id);
  else if (r.status === 503 && j?.error && j.error !== 'storage not configured') screen(j.error);
  else if (r.status === 503 || r.status === 404 || r.ok)
    screen('Apartments cannot be opened from the server here: there is no storage for them.');
  else screen('Could not load the apartment. ', link('Try again', location.href));
  return null;
}

// the plan of a private apartment (api/project.js)
async function fetchPlan(id) {
  if (import.meta.env.VITE_NO_ASSETS) return (notFound(id), null); // the single-file build never calls the API
  const j = await read(`/api/project?p=${id}`, id);
  if (j && !j.data) notFound(id);
  return j?.data || null;
}

async function boot() {
  const id = new URLSearchParams(location.search).get('p') || import.meta.env.VITE_OPEN_ID;
  if (!validId(id)) return notFound(id);
  let data = Object.hasOwn(PLANS, id) ? (await PLANS[id]()).default : await fetchPlan(id);
  if (!data) return;
  // a client link shows the shared edits; they never go through this device's storage
  if (VIEWER) {
    const shared = await read(`/api/plan?p=${id}`, id);
    if (!shared) return;
    data = withDefaults(applyPatch(withDefaults(data), shared.patch || {}));
  }
  setProject(id);
  initPlan(data);
  // index.html is stripped of palace1 in a build without it
  if (id !== DEFAULT_ID || !PLANS[DEFAULT_ID]) dressPage(plan.meta.name);
  await import('./main.js');
}
boot().catch((err) => {
  console.error(err);
  loader.textContent = 'Could not load the apartment: ' + err.message;
});
