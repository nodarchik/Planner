import * as THREE from 'three';
import { state } from '../scene.js';
import { M, P, T, textured } from '../materials.js';
import { fastOne } from '../fast.js';
import { disposeMaterial } from '../dispose.js';
import { VIEWER } from '../plan/access.js';
import { plan } from '../plan/plan.js';
import { storageKey } from '../plan/project.js';
import { rebuildPT } from '../pathtracer.js';
import { itemGroups } from '../items/index.js';
import { edit, tryEdit } from './editor.js';
import { msg, t } from '../i18n.js';

/* ================= colours, finishes and style presets ================= */
const SKEY = storageKey('style-v3'),
  DS = THREE.DoubleSide;
const CAT = {};
[
  'boucle',
  'boucleOat',
  'linenWhite',
  'linenSand',
  'linenSage',
  'linenOut',
  'velvetTerra',
  'velvetSage',
  'velvetToffee',
  'velvetChoco',
  'towel',
  'rattan',
].forEach((k) => (CAT[k] = 'fab'));
['walnut', 'oakFurn', 'rattanDark'].forEach((k) => (CAT[k] = 'wood'));
['lacquerCream', 'lacquerChoco'].forEach((k) => (CAT[k] = 'laq'));
['brass', 'steel', 'steelDark', 'blackMetal', 'frame'].forEach((k) => (CAT[k] = 'met'));
['trav', 'travSmall', 'marble', 'resin', 'ceramic', 'stoneware', 'stonewareDark', 'quartz'].forEach(
  (k) => (CAT[k] = 'stone'),
);
const PART_NAME = {
  boucle: msg('Main upholstery'),
  boucleOat: msg('Seat cushion'),
  linenWhite: msg('White linen'),
  linenSand: msg('Sand linen'),
  linenSage: msg('Sage linen'),
  linenOut: msg('Outdoor cushions'),
  velvetTerra: msg('Accent fabric'),
  velvetSage: msg('Second accent'),
  velvetToffee: msg('Third accent'),
  velvetChoco: msg('Throw'),
  towel: msg('Towels'),
  rattan: msg('Woven seat'),
  walnut: msg('Wood'),
  oakFurn: msg('Light wood'),
  rattanDark: msg('Rattan frame'),
  lacquerCream: msg('Fronts'),
  lacquerChoco: msg('Fronts'),
  brass: msg('Metal details'),
  steel: msg('Steel'),
  steelDark: msg('Steel'),
  blackMetal: msg('Black metal'),
  frame: msg('Frame'),
  trav: msg('Top / stone'),
  travSmall: msg('Stone'),
  marble: msg('Marble'),
  resin: msg('Solid surface'),
  ceramic: msg('Ceramic'),
  stoneware: msg('Stoneware'),
  stonewareDark: msg('Stoneware'),
  quartz: msg('Stone top'),
};
export const FIN_LABELS = [
  msg('Bouclé'),
  msg('Velvet'),
  msg('Linen'),
  msg('Leather'),
  msg('Rattan'),
  msg('Walnut'),
  msg('Oak'),
  msg('Ash'),
  msg('Black oak'),
  msg('Gloss'),
  msg('Matte'),
  msg('Veneer'),
  msg('Brass'),
  msg('Chrome'),
  msg('Black'),
  msg('Bronze'),
  msg('Travertine'),
  msg('Red marble'),
  msg('Concrete'),
  msg('Solid white'),
];
const FIN = {
  fab: ['Bouclé', 'Velvet', 'Linen', 'Leather', 'Rattan'],
  wood: ['Walnut', 'Oak', 'Ash', 'Black oak'],
  laq: ['Gloss', 'Matte', 'Veneer'],
  met: ['Brass', 'Chrome', 'Black', 'Bronze'],
  stone: ['Travertine', 'Red marble', 'Concrete', 'Solid white'],
};
const FIN_OF = {
  boucle: 'Bouclé',
  boucleOat: 'Bouclé',
  towel: 'Bouclé',
  linenWhite: 'Linen',
  linenSand: 'Linen',
  linenSage: 'Linen',
  linenOut: 'Linen',
  rattan: 'Rattan',
  velvetTerra: 'Velvet',
  velvetSage: 'Velvet',
  velvetToffee: 'Velvet',
  velvetChoco: 'Velvet',
  walnut: 'Walnut',
  oakFurn: 'Oak',
  rattanDark: 'Walnut',
  lacquerCream: 'Gloss',
  lacquerChoco: 'Gloss',
  brass: 'Brass',
  steel: 'Chrome',
  steelDark: 'Chrome',
  blackMetal: 'Black',
  frame: 'Black',
  trav: 'Travertine',
  travSmall: 'Travertine',
  marble: 'Red marble',
  resin: 'Solid white',
  ceramic: 'Solid white',
  stoneware: 'Concrete',
  stonewareDark: 'Concrete',
  quartz: 'Solid white',
};
const FIN_COLOR = {
  Walnut: '#7a5236',
  Oak: '#d2a676',
  Ash: '#e8d6b8',
  'Black oak': '#2a221d',
  Brass: '#d8b273',
  Chrome: '#e2e2e4',
  Black: '#1a1918',
  Bronze: '#7d5636',
  Travertine: '#ffffff',
  'Red marble': '#ffffff',
  Concrete: '#e2dcd2',
  'Solid white': '#f4f2ee',
  Veneer: '#a77a52',
};
const SW = {
  fab: [
    '#f0e9de',
    '#d9ccb8',
    '#dcc3a0',
    '#ae4f2c',
    '#c98a3a',
    '#75845f',
    '#2f5d62',
    '#2d4a8a',
    '#6b1f2a',
    '#4b2d22',
    '#3a3a3c',
  ],
  wood: ['#e8d6b8', '#d2a676', '#b98c5a', '#7a5236', '#4a3424', '#2a221d'],
  laq: ['#f4f2ee', '#e8dfd2', '#b9ab95', '#7d8b6d', '#2f4a5a', '#8a6d55', '#4a2f24', '#1d1c1b'],
  met: ['#d8b273', '#e6c57a', '#e2e2e4', '#8a8a8c', '#7d5636', '#1a1918'],
  stone: ['#ffffff', '#efe6da', '#d8cfc4', '#a89a8c', '#5a524c', '#2b2b2b'],
};
function makeFinish(fin, color) {
  let m;
  switch (fin) {
    case 'Bouclé':
      m = T('boucle', 0.16, {
        sheen: 1,
        sheenColor: 0xffffff,
        sheenRoughness: 0.7,
        normalScale: 1.4,
        side: DS,
      });
      break;
    case 'Velvet':
      m = T('velvet', 0.25, {
        sheen: 1,
        sheenColor: 0xffffff,
        sheenRoughness: 0.32,
        normalScale: 0.5,
        side: DS,
      });
      break;
    case 'Linen':
      m = T('linen', 0.1, { sheen: 0.6, sheenColor: 0xffffff, sheenRoughness: 0.5, side: DS });
      break;
    case 'Leather':
      m = T('micro', 0.3, {
        roughness: 0.6,
        clearcoat: 0.35,
        clearcoatRoughness: 0.45,
        normalScale: 0.7,
        side: DS,
      });
      break;
    case 'Rattan':
      m = T('linen', 0.045, { roughness: 1, normalScale: 3, side: DS });
      break;
    case 'Walnut':
    case 'Oak':
    case 'Ash':
    case 'Black oak':
    case 'Veneer':
      m = T('wood', 0.7, {});
      break;
    case 'Gloss':
      m = P({ roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.1 });
      break;
    case 'Matte':
      m = P({ roughness: 0.78 });
      break;
    case 'Brass':
      m = P({ metalness: 1, roughness: 0.26 });
      break;
    case 'Chrome':
      m = P({ metalness: 1, roughness: 0.07 });
      break;
    case 'Black':
      m = P({ metalness: 0.6, roughness: 0.5 });
      break;
    case 'Bronze':
      m = P({ metalness: 1, roughness: 0.38 });
      break;
    case 'Travertine':
      m = T('trav', 1.2, { normalScale: 0.5 });
      break;
    case 'Red marble':
      m = T('marble', 1.4, { clearcoat: 0.7, clearcoatRoughness: 0.06 });
      break;
    case 'Concrete':
      m = T('micro', 1.2, { normalScale: 0.6 });
      break;
    default:
      m = P({ roughness: 0.28, clearcoat: 0.4 });
  }
  m.color.set(color);
  return m;
}
// global style presets recolour the shared materials (pieces you customised keep their own look)
const PRESETS = {
  warm: {},
  soft: {
    boucle: '#efe7da',
    boucleOat: '#e3d6c3',
    linenWhite: '#f3eee6',
    linenSand: '#ddcdb6',
    linenSage: '#cbbfa9',
    velvetTerra: '#c9b49a',
    velvetSage: '#bba98f',
    velvetToffee: '#a89070',
    velvetChoco: '#8c7a66',
    walnut: '#c4a27a',
    oakFurn: '#d8bc94',
    rattanDark: '#b89a74',
    lacquerCream: '#dccbb5',
    lacquerChoco: '#cdb89d',
    brass: '#d9b878',
    stoneware: '#e2d6c5',
    linenOut: '#eee6da',
  },
  nordic: {
    boucle: '#eeebe6',
    boucleOat: '#d8d3cb',
    velvetTerra: '#8fa3b8',
    velvetSage: '#a9b5a0',
    velvetToffee: '#c9b79c',
    velvetChoco: '#6b7a8a',
    linenSand: '#e3dfd8',
    linenSage: '#c9d0c4',
    walnut: '#d9bf98',
    oakFurn: '#ead7b8',
    rattanDark: '#c9b08a',
    lacquerChoco: '#f2f0ec',
    lacquerCream: '#f8f7f4',
    brass: '#d9d9db',
    linenOut: '#f0ede8',
  },
  japandi: {
    boucle: '#e4dccf',
    boucleOat: '#b9ab95',
    velvetTerra: '#8a6e52',
    velvetSage: '#6f7a5c',
    velvetToffee: '#a08462',
    velvetChoco: '#3a332c',
    linenSand: '#cfc3ae',
    walnut: '#4a3a2c',
    oakFurn: '#c8ad86',
    rattanDark: '#5a4632',
    lacquerChoco: '#3a332c',
    lacquerCream: '#dcd2c3',
    brass: '#2a2826',
  },
  luxe: {
    boucle: '#3d3936',
    boucleOat: '#5a524a',
    velvetTerra: '#6b1f2a',
    velvetSage: '#2f4a3c',
    velvetToffee: '#8a6a3a',
    velvetChoco: '#1f1a18',
    linenSand: '#5c544c',
    linenWhite: '#d6d0c7',
    walnut: '#3b2618',
    oakFurn: '#5a4030',
    lacquerChoco: '#1d1b1a',
    lacquerCream: '#2c2a28',
    brass: '#e2bf7a',
    linenOut: '#4a4541',
  },
  midcentury: {
    boucle: '#b8862b',
    boucleOat: '#d9c7a0',
    velvetTerra: '#2f5d62',
    velvetSage: '#c96b2c',
    velvetToffee: '#7a4a2a',
    velvetChoco: '#3d2b1f',
    linenSand: '#d8c39a',
    walnut: '#6e4527',
    oakFurn: '#9b6a3e',
    lacquerChoco: '#6e4527',
    lacquerCream: '#efe6d4',
    brass: '#d8b273',
  },
};
let BASE = null,
  curPreset = 'warm';
function applyPreset(name) {
  if (!BASE) {
    BASE = {};
    for (const k in CAT) BASE[k] = M[k].color.getHex();
  }
  curPreset = PRESETS[name] ? name : 'warm';
  document.getElementById('style').value = curPreset;
  for (const k in CAT) M[k].color.set(PRESETS[curPreset][k] || BASE[k]);
  rebuildPT();
}
const itemOfGroup = (g) => plan.items.find((i) => i.id === g.userData.item);
function paint(g, key, fin, color) {
  if (g.userData.custom[key]?.fin === fin) {
    let sharedCustom = null,
      sameCustom = true,
      found = false;
    g.traverse((o) => {
      if (o.isMesh && o.userData.mkey === key) {
        found = true;
        if (!o.material || o.material.userData?.shared) sameCustom = false;
        else if (!sharedCustom) sharedCustom = o.material;
        else if (o.material !== sharedCustom) sameCustom = false;
      }
    });
    if (found && sameCustom && sharedCustom) {
      sharedCustom.color.set(color);
      g.userData.custom[key] = { fin, color };
      return;
    }
  }
  const old = new Set();
  g.traverse((o) => {
    if (o.isMesh && o.userData.mkey === key && o.material && !o.material.userData?.shared)
      old.add(o.material);
  });
  const m = makeFinish(fin, color);
  fastOne(m);
  g.traverse((o) => {
    if (o.isMesh && o.userData.mkey === key) o.material = m;
  });
  old.forEach((om) => {
    if (om !== m) disposeMaterial(om, textured);
  });
  g.userData.custom[key] = { fin, color };
}
// change the finish / colour of one part of an item; saved in the plan as item.look
export function applyPart(g, key, fin, color, save = true) {
  const it = itemOfGroup(g);
  (it ? itemGroups.get(it.id) || [g] : [g]).forEach((gg) => paint(gg, key, fin, color));
  if (save && it) {
    edit(
      () => {
        (it.look ||= {})[key] = { fin, color };
      },
      { none: true },
    );
    rebuildPT();
  }
}
export function applyLook(g, look) {
  if (look) for (const k in look) if (CAT[k]) paint(g, k, look[k].fin, look[k].color);
}
function resetLook(g) {
  const it = itemOfGroup(g);
  if (it && it.look)
    edit(
      () => {
        delete it.look;
      },
      { item: it.id },
    );
}
function saveStyle() {
  if (VIEWER) return;
  try {
    localStorage.setItem(SKEY, JSON.stringify({ preset: curPreset }));
  } catch (e) {}
}
export function loadStyle() {
  let d = null;
  try {
    if (!VIEWER) d = JSON.parse(localStorage.getItem(SKEY) || 'null');
  } catch (e) {}
  applyPreset((d && d.preset) || plan.meta.style.preset);
  metaSeen = plan.meta.style.preset;
}
let metaSeen = null;
// after a rebuild: if meta.style.preset changed (assistant edit, undo, reset) show it; the editor's own select never touches the plan
export function syncPreset() {
  const n = plan.meta.style.preset;
  if (n === metaSeen) return;
  metaSeen = n;
  if (n !== curPreset) {
    applyPreset(n);
    saveStyle();
  }
}
// choose a preset through the plan (undoable, persisted) and show it
export function setPreset(name) {
  if (!PRESETS[name])
    throw new Error(`unknown style "${name}" (valid: ${Object.keys(PRESETS).join(', ')})`);
  if (plan.meta.style.preset !== name) {
    const err = tryEdit(() => {
      plan.meta.style.preset = name;
    });
    if (err) throw new Error(err);
  }
  if (name !== curPreset) {
    applyPreset(name);
    saveStyle();
  }
}
export function partsOf(g) {
  const cnt = {};
  g.traverse((o) => {
    const k = o.isMesh && o.userData.mkey;
    if (k && CAT[k]) cnt[k] = (cnt[k] || 0) + 1;
  });
  return Object.keys(cnt)
    .sort((a, b) => cnt[b] - cnt[a])
    .slice(0, 6);
}
export function renderParts(g) {
  const box = document.getElementById('selparts');
  box.textContent = '';
  for (const key of partsOf(g)) {
    const cat = CAT[key],
      cur = g.userData.custom[key];
    let mesh = null;
    g.traverse((o) => {
      if (!mesh && o.isMesh && o.userData.mkey === key) mesh = o;
    });
    const fin = cur ? cur.fin : FIN_OF[key],
      color = '#' + mesh.material.color.getHexString();
    const wrap = document.createElement('div');
    wrap.className = 'part';
    const h = document.createElement('h3');
    h.id = 'part-h-' + key;
    h.textContent = t(PART_NAME[key]) + ' · ' + t(fin);
    wrap.appendChild(h);
    const chips = document.createElement('div');
    chips.className = 'chips';
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-labelledby', h.id);
    FIN[cat].forEach((f) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = t(f);
      b.setAttribute('aria-pressed', f === fin);
      b.onclick = () => {
        applyPart(g, key, f, FIN_COLOR[f] || color);
        renderParts(g);
      };
      chips.appendChild(b);
    });
    wrap.appendChild(chips);
    const sws = document.createElement('div');
    sws.className = 'sws';
    sws.setAttribute('role', 'group');
    sws.setAttribute('aria-labelledby', h.id);
    SW[cat].forEach((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sw';
      b.style.background = c;
      b.title = c;
      b.setAttribute('aria-label', t('{0} colour {1}', t(PART_NAME[key]), c));
      b.setAttribute('aria-pressed', c.toLowerCase() === color.toLowerCase());
      b.onclick = () => {
        applyPart(g, key, fin, c);
        renderParts(g);
      };
      sws.appendChild(b);
    });
    const inp = document.createElement('input');
    inp.type = 'color';
    inp.value = color;
    inp.title = t('Custom colour');
    inp.id = 'col-' + key;
    inp.setAttribute('aria-label', t('{0} custom colour', t(PART_NAME[key])));
    inp.oninput = () => applyPart(g, key, fin, inp.value, false);
    inp.onchange = () => {
      applyPart(g, key, fin, inp.value);
      renderParts(g);
    };
    sws.appendChild(inp);
    wrap.appendChild(sws);
    box.appendChild(wrap);
  }
}
// text for the assistant: look part keys by category with their finishes and colours, and the presets
export function styleInfo() {
  const cats = { fab: 'fabric', wood: 'wood', laq: 'lacquer', met: 'metal', stone: 'stone' };
  return [
    ...Object.entries(cats).map(
      ([c, n]) =>
        `- ${n}: keys ${Object.keys(CAT)
          .filter((k) => CAT[k] === c)
          .map((k) => `${k} (${PART_NAME[k]})`)
          .join(', ')}; fin ${FIN[c].join(' | ')}; sample colours ${SW[c].join(' ')}`,
    ),
    'Default colour per fin: ' +
      Object.entries(FIN_COLOR)
        .map(([f, c]) => `${f} ${c}`)
        .join(', '),
    'Style presets (meta.style.preset): ' + Object.keys(PRESETS).join(', '),
  ];
}
export const lookKeys = (g) => {
  const s = new Set();
  g.traverse((o) => {
    const k = o.isMesh && o.userData.mkey;
    if (k && CAT[k]) s.add(k);
  });
  return [...s];
};
document.getElementById('style').onchange = (e) => {
  applyPreset(e.target.value);
  saveStyle();
};
document.getElementById('lookReset').onclick = () => {
  const g = state.sel && state.sel.kind === 'item' && (itemGroups.get(state.sel.id) || [])[0];
  if (g) resetLook(g);
};
