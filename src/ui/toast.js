import { t } from '../i18n.js';
/** Create and display a dismissible live-region toast banner. */
export function showToast(text, { id, cls = '', ms = 0 } = {}) {
  const n = document.createElement('div');
  n.className = cls ? `toast-banner ${cls}` : 'toast-banner';
  if (id) n.id = id;
  n.setAttribute('role', 'status');
  n.setAttribute('aria-live', 'polite');
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'toast-btn';
  b.textContent = text;
  const dismiss = () => n.remove();
  b.onclick = dismiss;
  b.onkeydown = (ev) => {
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      dismiss();
    }
  };
  n.onclick = dismiss;
  n.appendChild(b);
  document.body.appendChild(n);
  if (ms > 0) setTimeout(dismiss, ms);
  return n;
}

/** A banner that stays until removed: actions = [[label, onClick], ...]; `chip` = label of the folded form. */
export function showPanel(text, actions, { id, cls = '', chip } = {}) {
  const n = document.createElement('div');
  n.className = `toast-banner toast-panel ${cls}`.trim();
  if (id) n.id = id;
  n.setAttribute('role', 'alert');
  const p = document.createElement('p');
  p.textContent = text;
  n.appendChild(p);
  const button = (label, onClick, more = '') => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `toast-btn ${more}`.trim();
    b.textContent = label;
    b.onclick = onClick;
    n.appendChild(b);
  };
  for (const [label, onClick] of actions) button(label, onClick);
  if (chip) {
    button(t('Hide'), () => n.classList.add('mini'));
    button(chip, () => n.classList.remove('mini'), 'toast-chip');
  }
  document.body.appendChild(n);
  return n;
}

/** Toggle a persistent device-local status badge, creating it on first use. */
export function toggleBadge(badge, id, text, on, cls = '') {
  if (!badge) {
    badge = document.createElement('div');
    badge.id = id;
    badge.className = cls ? `local-badge ${cls}` : 'local-badge';
    badge.setAttribute('role', 'status');
    badge.setAttribute('aria-live', 'polite');
    badge.textContent = text;
    document.body.appendChild(badge);
  }
  badge.hidden = !on;
  return badge;
}

/** Fold a device-local badge into a small icon 5 s after it appears; a tap shows it again for 5 s. */
export function collapsible(badge, on) {
  clearTimeout(badge._fold);
  badge.classList.remove('collapsed');
  badge.removeAttribute('title');
  badge.removeAttribute('aria-label');
  badge.onclick = null;
  badge.onkeydown = null;
  badge.removeAttribute('tabindex');
  badge.setAttribute('role', 'status');
  if (!on) return;
  const full = badge.textContent,
    arm = () => {
      clearTimeout(badge._fold);
      badge._fold = setTimeout(() => {
        badge.classList.add('collapsed');
        badge.tabIndex = 0;
        badge.setAttribute('role', 'button');
      }, 5000);
    },
    expand = () => {
      if (!badge.classList.contains('collapsed')) return;
      badge.classList.remove('collapsed');
      badge.removeAttribute('tabindex');
      badge.setAttribute('role', 'status');
      arm();
    };
  badge.title = full;
  badge.setAttribute('aria-label', full);
  badge.onclick = expand;
  badge.onkeydown = (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    ev.preventDefault();
    expand();
  };
  arm();
}
