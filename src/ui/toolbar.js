import { CUT, camera, clampables, markShadows, renderer, scene, state, world } from '../scene.js';
import { SKY, setSun, syncLights, sun, useHDRI } from '../lighting.js';
import { loadSkyHDR } from '../assets.js';
import { plan } from '../plan/plan.js';
import { storageKey } from '../plan/project.js';
import { emissives } from '../materials.js';
import { bloom, composer } from '../post.js';
import { dimGroup } from './dims.js';
import { setRoomOnly, setShow3d } from './electrical3d.js';
import { setShowNotes } from './notes3d.js';
import { rebuildPT } from '../pathtracer.js';
import { msg, t } from '../i18n.js';

const gf = document.getElementById('gfonts');
if (gf) {
  const on = () => {
    gf.media = 'all';
  };
  if (gf.sheet) on();
  else gf.addEventListener('load', on, { once: true });
}

/* ================= modes ================= */

export function setMood(n) {
  state.night = n;
  document.getElementById('mday').setAttribute('aria-pressed', !n);
  document.getElementById('mnight').setAttribute('aria-pressed', n);
  scene.environment = n ? SKY.night : SKY.day;
  scene.background = n ? SKY.night : SKY.back;
  sun.visible = !n && SKY.sunUp;
  markShadows();
  syncLights();
  emissives.forEach((m) => (m.emissiveIntensity = n ? m.userData.night : m.userData.day));
  bloom.strength = n ? 0.22 : 0.12;
  rebuildPT();
}
export function applyCut(on) {
  if (on) {
    state.leaveWalk?.();
    state.leaveElec?.();
    state.leaveLists?.();
    state.leaveWardrobe?.();
  }
  state.cutOn = on;
  document.getElementById('wfull').setAttribute('aria-pressed', !on);
  document.getElementById('wcut').setAttribute('aria-pressed', on);
  for (const { me, h1, h2 } of clampables) {
    if (!on) {
      me.visible = true;
      me.scale.y = 1;
      me.position.y = (h1 + h2) / 2;
      continue;
    }
    if (h1 >= CUT) me.visible = false;
    else if (h2 > CUT) {
      const nh = CUT - h1;
      me.scale.y = nh / (h2 - h1);
      me.position.y = h1 + nh / 2;
    }
  }
  world.traverse((o) => {
    if (!o.isMesh || o.userData.clamp) return;
    if (!on) {
      o.visible = true;
      o.scale.y = 1;
      return;
    }
    if (o.userData.clampMesh && o.userData.maxY > CUT) {
      o.scale.y = CUT / o.userData.maxY;
      return;
    }
    if (o.userData.minY >= CUT || o.userData.hideInCut) o.visible = false;
  });
  markShadows();
  rebuildPT();
}

/* ================= UI wiring ================= */
document.getElementById('wfull').onclick = () => applyCut(false);
document.getElementById('wcut').onclick = () => applyCut(true);
document.getElementById('mday').onclick = () => setMood(false);
document.getElementById('mnight').onclick = () => setMood(true);
const tog = (id, fn) =>
  (document.getElementById(id).onclick = (e) => {
    state.dirty = true;
    e.currentTarget.setAttribute('aria-pressed', fn());
  });
tog('tlab', () => (state.showRooms = !state.showRooms));
tog('tdim', () => {
  state.showDims = !state.showDims;
  dimGroup.visible = state.showDims;
  return state.showDims;
});
tog('tfur', () => (state.showFurn = !state.showFurn));
document.getElementById('telec').onclick = () => setShow3d(!state.showElec);
document.getElementById('tnotes').onclick = () => setShowNotes(!state.showNotes);
document.getElementById('telecroom').onclick = () => setRoomOnly(!state.elecRoomOnly);

function resize() {
  if (state.photo) return; // Photo render locks the viewport resolution until exited
  state.dirty = true;
  const w = innerWidth,
    h = innerHeight;
  renderer.setSize(w, h);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
{
  const sp = document.getElementById('spec'),
    ly = document.getElementById('layouts'),
    narrow = () => innerWidth <= 700;
  sp.addEventListener('toggle', () => {
    if (sp.open && narrow()) ly.open = false;
  });
  ly.addEventListener('toggle', () => {
    if (ly.open && narrow()) sp.open = false;
  });
  if (narrow()) {
    sp.open = false;
    ly.open = false;
  }
}

/* ================= sun: month + time of day ================= */
const SUNKEY = storageKey('sun-v1'),
  MONTHS = [
    msg('Jan'),
    msg('Feb'),
    msg('Mar'),
    msg('Apr'),
    msg('May'),
    msg('Jun'),
    msg('Jul'),
    msg('Aug'),
    msg('Sep'),
    msg('Oct'),
    msg('Nov'),
    msg('Dec'),
  ];
const sunTime = document.getElementById('sunTime'),
  sunMonth = document.getElementById('sunMonth'),
  sunInfo = document.getElementById('sunInfo');
const fmtHour = (h) => {
  const hh = Math.floor(h),
    mm = Math.round((h - hh) * 60);
  return `${hh}:${String(mm).padStart(2, '0')}`;
};
if (!sunMonth.options.length) MONTHS.forEach((m, i) => sunMonth.add(new Option(t(m), i + 1)));
export function applySun(save) {
  const month = +sunMonth.value,
    hour = +sunTime.value,
    s = setSun(month, hour),
    time = fmtHour(hour);
  sunTime.setAttribute('aria-valuetext', time);
  const sunAt =
    s.el > 0 ? t('· sun {0}° / {1}° up', Math.round(s.az), Math.round(s.el)) : t('· sun down');
  sunInfo.textContent = `${time} ${sunAt}${plan.meta.north === null ? ` ${t('· north not set')}` : ''}`;
  sunTime.title = sunInfo.textContent;
  if (save) {
    try {
      localStorage.setItem(SUNKEY, JSON.stringify({ month, hour }));
    } catch (e) {}
  }
  setMood(state.night);
}
{
  let d = plan.meta.sun;
  try {
    d = JSON.parse(localStorage.getItem(SUNKEY) || 'null') || d;
  } catch (e) {}
  sunMonth.value = d.month;
  sunTime.value = d.hour;
  sunTime.setAttribute('aria-valuetext', fmtHour(d.hour));
}
sunTime.oninput = () => applySun(true);
sunMonth.onchange = () => applySun(true);
export function loadSky() {
  loadSkyHDR()
    .then((t) => {
      useHDRI(t);
      applySun(false);
    })
    .catch(() => {});
} // without the HDRI the procedural sky stays

if (!('focusGroup' in HTMLElement.prototype)) {
  const activeButtons = (bar) =>
    [...bar.querySelectorAll('button')].filter(
      (b) => !b.disabled && !b.hidden && !b.matches('.menu-btn, .mode-chip'),
    );
  for (const bar of document.querySelectorAll('[role="toolbar"]')) {
    const syncRoving = (current) => {
      const list = activeButtons(bar),
        keep = current && list.includes(current) ? current : list[0];
      const phone = matchMedia('(max-width: 700px)').matches; // the phone menu keeps plain Tab order
      for (const b of activeButtons(bar)) b.tabIndex = phone || b === keep ? 0 : -1;
    };
    syncRoving();
    bar.addEventListener('focusin', (ev) => {
      if (ev.target.tagName === 'BUTTON') syncRoving(ev.target);
    });
    bar.addEventListener('keydown', (ev) => {
      if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '')) return;
      const list = activeButtons(bar);
      if (!list.length) return;
      const i = list.indexOf(document.activeElement);
      if (i < 0) return;
      let next = -1;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') next = (i + 1) % list.length;
      else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp')
        next = (i - 1 + list.length) % list.length;
      else if (ev.key === 'Home') next = 0;
      else if (ev.key === 'End') next = list.length - 1;
      if (next >= 0) {
        ev.preventDefault();
        syncRoving(list[next]);
        list[next].focus();
      }
    });
  }
}

/* ================= phone menu ================= */
{
  const bar = document.querySelector('.bar'),
    btn = document.getElementById('menuBtn'),
    chip = document.getElementById('modeChip'),
    modes = ['walk', 'move', 'electrical', 'wardrobe', 'lists', 'chatBtn', 'photo'].map((id) =>
      document.getElementById(id),
    ),
    setOpen = (on) => {
      bar.classList.toggle('menu-open', on);
      btn.setAttribute('aria-expanded', on);
    },
    syncChip = () => {
      const on = modes.find((b) => b.getAttribute('aria-pressed') === 'true');
      chip.hidden = !on;
      if (!on) return;
      chip.textContent = `${on.id === 'photo' ? t('Photo') : on.textContent} ✕`;
      chip.setAttribute('aria-label', t('{0}: tap to leave', on.textContent));
      chip.title = t('Tap to leave this mode');
      chip.onclick = () => on.click();
    },
    syncH = () => document.documentElement.style.setProperty('--bar-h', `${bar.offsetHeight}px`);
  btn.onclick = () => setOpen(!bar.classList.contains('menu-open'));
  for (const m of [...modes, document.getElementById('shareBtn')])
    m.addEventListener('click', () => setOpen(false));
  document.addEventListener('pointerdown', (ev) => {
    if (bar.classList.contains('menu-open') && !bar.contains(ev.target)) setOpen(false);
  });
  addEventListener(
    'keydown',
    (ev) => {
      if (ev.key !== 'Escape' || !bar.classList.contains('menu-open')) return;
      ev.stopImmediatePropagation();
      setOpen(false);
      btn.focus();
    },
    true,
  );
  matchMedia('(max-width:700px)').addEventListener('change', (e) => e.matches || setOpen(false));
  new MutationObserver(syncChip).observe(bar, {
    attributes: true,
    attributeFilter: ['aria-pressed'],
    subtree: true,
  });
  new ResizeObserver(syncH).observe(bar);
  syncChip();
  syncH();
}
