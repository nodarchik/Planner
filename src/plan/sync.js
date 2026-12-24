// Shared plan edits: the patch is also kept on the server (api/plan.js, one rev-checked copy) so every device sees the same apartment. localStorage stays the fallback.
import { PUBLISHED } from './plan.js';
import { mergePatch, isEmpty } from './patch.js';
import { storageKey, withProject } from './project.js';
import { PWKEY, VIEWER, askPassword } from './access.js';
import { ensureProducts } from './products.js';
import { collapsible, showToast, toggleBadge } from '../ui/toast.js';
import { msg, t } from '../i18n.js';

const PKEY = storageKey('plan-patch-v1'),
  UNSENT = storageKey('plan-unsent'),
  REVKEY = storageKey('plan-rev'),
  SYNCKEY = storageKey('plan-synced'),
  GOOD = PKEY + '-good', // the last non-empty patch that built here; never removed
  UNBUILT = storageKey('plan-unbuilt'), // PKEY holds a server copy that has not been built yet
  URL = withProject('/api/plan'),
  DEBOUNCE = 2000,
  OFF = !!import.meta.env.VITE_NO_ASSETS || VIEWER; // a client link never reads or writes the edits here // PKEY: same key as ui/editor.js
const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
};
const BASE = hash(JSON.stringify(PUBLISHED)); // stored with the patch for information only
const ls = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch (e) {}
  },
  del: (k) => {
    try {
      localStorage.removeItem(k);
    } catch (e) {}
  },
};
let rev = +ls.get(REVKEY) || 0,
  latest = null,
  dirty = false,
  seq = 0,
  timer = 0,
  busy = false,
  noPrompt = false,
  apply = null,
  stuck = null,
  ready = false, // start() has run: the plan is built, so sending is safe
  badge = null,
  state = '',
  attempt = 0,
  retryTimer = 0,
  pulling = false,
  held = false, // hold mode: the saved edits could not be loaded, so nothing is stored or sent
  known = false,
  rounds = 0,
  synced = (() => {
    try {
      const raw = localStorage.getItem(SYNCKEY);
      return raw === null ? undefined : JSON.parse(raw);
    } catch (e) {
      return undefined;
    }
  })(); // synced: the patch last synced with the server (merge ancestor; undefined = unknown); rounds: 409 merges in a row; known: this session got a real answer from /api/plan, so a store exists
const Q = parseFloat(new URLSearchParams(location.search).get('syncretry')),
  BACKOFF = Number.isFinite(Q) ? [Math.max(500, Q)] : [5000, 15000, 30000, 60000]; // ?syncretry=ms: fixed retry delay (min 500) for tests
export const setApplier = (fn, onFail) => {
  apply = fn;
  stuck = onFail;
};
export const active = () => !OFF && state !== 'local' && state !== 'big';
export const isHeld = () => held;
export function hold() {
  held = true;
  dirty = pulling = false;
  clearTimeout(timer);
  clearTimeout(retryTimer);
  if (state !== 'local' && state !== 'big') show('');
}
export const release = () => {
  held = false;
  rounds = 0;
};
// after a successful build: remember the stored patch as working
export function markGood() {
  if (held) return;
  const raw = ls.get(PKEY);
  ls.del(UNBUILT);
  if (raw) ls.set(GOOD, raw);
}
// keep a copy of the stored patch in the first slot that is free or already holds it
export function keepCopy(raw) {
  for (let i = 1; ; i++) {
    const k = PKEY + '-held' + (i > 1 ? '-' + i : ''),
      cur = localStorage.getItem(k);
    if (cur === null || cur === raw) return localStorage.setItem(k, raw);
  }
}
// before Start over: take the current server rev, so the reset replaces the server copy instead of merging with it
export async function catchUp() {
  if (OFF) return;
  let { status, j } = await call('GET', null, 5000);
  if (status === 401 && askPassword()) ({ status, j } = await call('GET', null, 5000));
  if (status !== 200 || !j) return;
  setRev(j.rev);
  setSynced(j.patch);
}

const note = (text, sticky) => {
  if (!OFF) showToast(text, { ms: sticky ? 0 : 4000 });
};
const MSG = {
  saving: msg('Saving to shared plan…'),
  local: msg('No shared storage here: changes are kept on this device only'),
  big: msg('Plan changes too large for the shared plan (limit 256 KB) · not saved to shared plan'),
};
const retryNow = () => {
  clearTimeout(retryTimer);
  noPrompt = false;
  if (pulling) pullRetry();
  else if (dirty) push();
};
const show = (s) => {
  if (OFF) return;
  badge = toggleBadge(badge, 'localbadge', '', !!s);
  if (s === state) return;
  state = s;
  collapsible(badge, false);
  if (!s) return;
  badge.textContent =
    s === 'retry'
      ? `${t('Not saved to shared plan yet')} · `
      : s === 'locked'
        ? `${t('Not saved to shared plan: password needed')} · `
        : s === 'needpw'
          ? `${t('Shared plan not loaded: password needed')} · `
          : t(MSG[s]);
  if (s === 'retry' || s === 'locked' || s === 'needpw') {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = s === 'needpw' ? t('Enter password') : t('Retry');
    b.onclick = s === 'needpw' ? () => askPassword() && pullRetry() : retryNow;
    badge.append(b);
  }
  collapsible(badge, s === 'local');
};
const delay = () => BACKOFF[Math.min(attempt++, BACKOFF.length - 1)];
const transient = (s) => s === 0 || s === 429 || (s >= 500 && (s !== 503 || known)); // 503 = no store, unless a store already answered
const readLocal = () => {
  try {
    const raw = ls.get(PKEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return undefined; // unreadable, not the same as no edits
  }
};
const backup = (p) => ls.set(PKEY + '-backup', JSON.stringify(p));
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const setRev = (r) => {
  rev = r;
  ls.set(REVKEY, r);
};
const setSynced = (p) => {
  synced = p;
  if (p === undefined) ls.del(SYNCKEY);
  else ls.set(SYNCKEY, JSON.stringify(p));
};
async function call(method, body, ms = 8000, keepalive = false) {
  const headers = { 'content-type': 'application/json' },
    pw = ls.get(PWKEY);
  if (pw) headers['x-chat-password'] = pw;
  const ctl = new AbortController(),
    t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(URL, {
      method,
      headers,
      body: body && JSON.stringify(body),
      cache: 'no-store',
      signal: ctl.signal,
      keepalive,
    });
    let j = null;
    try {
      j = await r.json();
    } catch (e) {}
    j = j && Number.isInteger(j.rev) ? j : null;
    if (j) known = true;
    return { status: r.status, j };
  } catch (e) {
    return { status: 0, j: null };
  } finally {
    clearTimeout(t);
  }
}

// at start, before the editor loads its edits: put the server patch into localStorage so the normal load path stays unchanged
export async function pullServer() {
  if (OFF) return;
  const { status, j } = await call('GET', null, 3000);
  if (status === 401) {
    pulling = true; // no timer: the pull waits for the password, the device copy is not touched
    show('needpw');
    return;
  }
  if (status !== 200 || !j) {
    if (transient(status)) {
      pulling = true;
      show('retry');
      retryTimer = setTimeout(pullRetry, delay());
    } else show('local');
    return;
  }
  await resolvePull(j);
}
// one handling of a server answer for the first pull (live=false) and a retried pull (live=true, the editor is loaded)
async function resolvePull(j, live) {
  const local = readLocal();
  if (local === undefined && ls.get(UNSENT)) return; // never push over the server; the load path holds them
  if (ls.get(UNSENT) || (j.rev === 0 && local)) {
    if (j.rev === 0) {
      setRev(0);
      setSynced(null);
    }
    if (!dirty) latest = local;
    dirty = true;
    return 'push';
  } // edits the server has not confirmed: push them from the last known rev (a 409 resolves it); start() sends
  if (j.rev === 0) {
    setRev(0);
    setSynced(null);
    return;
  }
  if (local === undefined) {
    try {
      keepCopy(ls.get(PKEY));
    } catch (e) {}
  } else if (local && !same(local, j.patch) && !ls.get(UNBUILT)) backup(local); // a copy that never built must not push a backup out
  const differs = !same(local, j.patch);
  if (live && differs) {
    const mark = seq; // rev and storage move on only once the screen shows the server copy
    if (!(await adopt(j.patch, undefined, undefined, mark)) || seq !== mark) return;
  }
  setRev(j.rev);
  setSynced(j.patch);
  if (differs) ls.del(storageKey('plan-base-v1'));
  if (j.patch) ls.set(PKEY, JSON.stringify(j.patch));
  else ls.del(PKEY); // a replaced local patch loses its base: the server patch loads like a legacy one
  if (!live && differs && j.patch) ls.set(UNBUILT, '1');
}
// the startup GET failed for a transient reason: try again with backoff, then adopt the server copy or push the unsent edit
async function pullRetry() {
  if (!pulling) return;
  clearTimeout(retryTimer);
  show('saving');
  const { status, j } = await call('GET', null, 3000);
  if (!pulling) return;
  if (status === 200 && j) {
    if (!ready) {
      retryTimer = setTimeout(pullRetry, 1000); // still building: not a failed attempt
      return;
    }
    pulling = false;
    attempt = 0;
    show('');
    if ((await resolvePull(j, true)) === 'push') push();
    return;
  }
  if (status === 401) show('needpw');
  else if (transient(status)) {
    show('retry');
    retryTimer = setTimeout(pullRetry, delay());
  } else {
    pulling = false;
    show('local');
  }
}
// after the scene is built: send what pullServer left unsent
export function start() {
  ready = true;
  if (!OFF && dirty) {
    clearTimeout(timer);
    timer = setTimeout(push, 500);
  }
}
// called by the editor after every change (null = no edits)
export function save(patch) {
  if (OFF || held) return;
  latest = patch;
  dirty = true;
  seq++;
  ls.set(UNSENT, '1');
  attempt = 0;
  clearTimeout(retryTimer);
  clearTimeout(timer);
  timer = setTimeout(push, DEBOUNCE);
}

async function push(quiet) {
  if (!ready || held || !dirty || busy) return; // nothing unsent, or one PUT is in flight (its result queues the next)
  clearTimeout(retryTimer);
  busy = true;
  show('saving');
  const sent = seq,
    patch = latest,
    send = () => call('PUT', { rev, patch, base: BASE }, 8000, quiet === true);
  let { status, j } = await send();
  if (status === 401 && quiet !== true && !noPrompt) {
    if (askPassword()) ({ status, j } = await send());
    if (status === 401) {
      ls.del(PWKEY);
      noPrompt = true;
    }
  }
  busy = false;
  if (held) return;
  if (status === 200 && j) {
    setRev(j.rev);
    setSynced(patch);
    attempt = 0;
    rounds = 0;
    pulling = false;
    show('');
    if (seq === sent) {
      dirty = false;
      ls.del(UNSENT);
    } else {
      clearTimeout(timer);
      timer = setTimeout(push, DEBOUNCE);
    }
    return;
  }
  if (status === 409 && j) {
    const rev0 = rev;
    setRev(j.rev);
    attempt = 0;
    pulling = false;
    show('');
    clearTimeout(timer);
    const mine = latest; // edits made while the request was in flight are merged too
    if (same(mine, j.patch)) {
      latest = j.patch;
      dirty = false;
      seq++;
      ls.del(UNSENT);
      rounds = 0;
      setSynced(j.patch);
      return;
    }
    if (++rounds > 5) {
      rounds = 0;
      const mark = seq;
      busy = true;
      const ok = await adopt(
        j.patch,
        t('Updated from another session; your last edit was replaced'),
        undefined,
        mark,
      );
      busy = false;
      if (!ok || seq !== mark) {
        setRev(rev0);
        if (held) return;
        show('retry');
        retryTimer = setTimeout(push, delay());
        return;
      }
      latest = j.patch;
      dirty = false;
      seq++;
      ls.del(UNSENT);
      setSynced(j.patch);
      backup(mine);
      return;
    } // merges keep colliding: server copy wins, edit kept on the device
    const server = j.patch,
      was = rev0,
      before = synced;
    const anc = synced === null ? {} : synced;
    let conflicts = 0,
      done = false;
    busy = true;
    for (let i = 0; i < 5 && !done; i++) {
      // an edit made while the merge is applied: merge again against the same server answer, never send a patch without the server's changes
      const r = mergePatch(server, i ? latest : mine, anc, PUBLISHED),
        merged = isEmpty(r.patch) ? null : r.patch;
      if (!i) conflicts = r.conflicts;
      latest = merged;
      dirty = true;
      seq++;
      const mark = seq;
      ls.set(UNSENT, '1');
      setSynced(server);
      const ok = await adopt(
        merged,
        conflicts
          ? conflicts > 1
            ? t(
                'Merged with changes from another device ({0} overlapping values kept yours)',
                conflicts,
              )
            : t(
                'Merged with changes from another device ({0} overlapping value kept yours)',
                conflicts,
              )
          : undefined,
        Object.fromEntries(r.renamed.filter((x) => x.list === 'items').map((x) => [x.from, x.to])),
      );
      done = ok && seq === mark;
      if (held) break; // could not be applied: no more merging
    }
    busy = false;
    if (!done) {
      setRev(was);
      setSynced(before); // the screen may lack the server's changes: they must not count as removed
      if (held) return;
      show('retry');
      retryTimer = setTimeout(push, delay());
      return;
    } // never settled: the stale rev makes the next PUT 409 and merge again
    return push();
  }
  rounds = 0; // not a conflict round (network error, 5xx, 413 ...)
  if (status === 413) return show('big'); // too large: no retry
  if (status === 401) return show(pulling ? 'needpw' : 'locked'); // declined password: the button asks again
  if (!transient(status)) return show('local'); // 404 ...: no shared storage, no retry
  show('retry');
  retryTimer = setTimeout(push, delay()); // network error, timeout, 429, 5xx: keep the unsent flag and retry with backoff
}

async function adopt(patch, text = t('Updated from another session'), renames, mark) {
  if (held) return false;
  if (!apply) return true;
  let ok = false;
  try {
    if (
      patch?.items?.add?.some((i) => i.type === 'product') ||
      Object.values(patch?.items?.set || {}).some(
        (s) => s?.type === 'product' || s?.product !== undefined,
      )
    )
      await ensureProducts();
    if (held || (mark !== undefined && seq !== mark)) return false; // edited meanwhile: the 409 merge takes it
    ok = apply(patch, renames);
  } catch (e) {
    console.error(e);
  }
  if (ok) note(text);
  else stuck?.(); // hold: retrying would only fail again
  return ok;
}

// the tab is hidden or closing: send pending edits now; visible again: save pending edits first, otherwise pick up newer edits from other sessions
const flush = () => {
  if (dirty && !busy) {
    clearTimeout(timer);
    push(true);
  }
};
if (!OFF) {
  addEventListener('pagehide', flush);
  addEventListener('online', () => {
    if (dirty && !busy) {
      clearTimeout(timer);
      clearTimeout(retryTimer);
      push();
    } else if (pulling) retryNow();
  });
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) return flush();
    if (!ready || busy || held) return;
    if (pulling) return pullRetry(); // never send or adopt before the first pull got through
    if (dirty) {
      clearTimeout(timer);
      return push();
    }
    const { status, j } = await call('GET', null, 5000);
    if (status !== 200 || !j || held) return;
    if (state === 'local') show('');
    if (j.rev !== rev && !dirty && !busy) {
      const mark = seq;
      if ((await adopt(j.patch, undefined, undefined, mark)) && seq === mark) {
        setRev(j.rev);
        setSynced(j.patch);
      }
    }
  });
}
