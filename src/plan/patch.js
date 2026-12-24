// Difference between two plans, by id. Used for persistence (the patch is stored, not the whole plan) and for the change summary.
import { productLabel } from './products.js';
const LISTS = ['rooms', 'walls', 'blocks', 'items'],
  WHOLE = ['balconies', 'slabs', 'floors', 'ceilings']; // WHOLE: no ids, stored as the whole list
// meta keys an older export lacks: missing is not a removal
export const KEEP_META = ['ka', 'viewLabels'];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const show = (v) =>
  typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(2)) : JSON.stringify(v);

export function diffPlan(base, cur) {
  const patch = {};
  for (const k of LISTS) {
    const b = new Map(base[k].map((o) => [o.id, o])),
      c = new Map(cur[k].map((o) => [o.id, o])),
      p = { set: {}, unset: {}, add: [], remove: [] };
    for (const [id, o] of c) {
      const o0 = b.get(id);
      if (!o0) {
        p.add.push(o);
        continue;
      }
      for (const f of new Set([...Object.keys(o), ...Object.keys(o0)])) {
        if (same(o[f], o0[f])) continue;
        if (o[f] === undefined) (p.unset[id] ||= []).push(f);
        else (p.set[id] ||= {})[f] = o[f];
      }
    }
    for (const id of b.keys()) if (!c.has(id)) p.remove.push(id);
    if (Object.keys(p.set).length || Object.keys(p.unset).length || p.add.length || p.remove.length)
      patch[k] = p;
  }
  for (const k of ['meta', 'views', ...WHOLE]) if (!same(base[k], cur[k])) patch[k] = cur[k];
  if (patch.meta) {
    const gone = Object.keys(base.meta).filter((k) => !(k in cur.meta) && !KEEP_META.includes(k));
    if (gone.length) patch.metaUnset = gone;
  } // removed meta keys would be merged back from the published meta
  return patch;
}
export function applyPatch(base, patch) {
  const out = structuredClone(base);
  for (const k of LISTS) {
    const p = patch[k];
    if (!p) continue;
    out[k] = out[k].filter((o) => !p.remove.includes(o.id));
    for (const o of out[k]) {
      Object.assign(o, structuredClone(p.set[o.id] || {}));
      for (const f of p.unset[o.id] || []) delete o[f];
    }
    out[k].push(...structuredClone(p.add));
  }
  for (const k of WHOLE) if (patch[k]) out[k] = structuredClone(patch[k]);
  if (patch.views) out.views = structuredClone(patch.views);
  if (patch.meta) out.meta = { ...structuredClone(base.meta), ...structuredClone(patch.meta) }; // old patches may lack newer meta keys (lights)
  for (const k of patch.metaUnset || []) if (!KEEP_META.includes(k)) delete out.meta[k];
  return out;
}
// Saved edits only hold while the published value they replaced is unchanged. baseOf: per list, id → field → published value ('$removed' = the removed item); dropStale: patch without the stale parts.
const REMOVED = '$removed',
  pub = (list, id) => list.find((o) => o.id === id);
export function baseOf(published, patch) {
  const base = {};
  for (const k of LISTS) {
    const p = patch[k];
    if (!p) continue;
    const b = {};
    for (const id of new Set([...Object.keys(p.set), ...Object.keys(p.unset)])) {
      const o = pub(published[k], id);
      if (o)
        b[id] = Object.fromEntries(
          [...Object.keys(p.set[id] || {}), ...(p.unset[id] || [])].map((f) => [f, o[f] ?? null]),
        );
    }
    for (const id of p.remove) {
      const o = pub(published[k], id);
      if (o) b[id] = { [REMOVED]: o };
    }
    if (Object.keys(b).length) base[k] = b;
  }
  for (const k of ['meta', 'views', ...WHOLE])
    if (patch[k] !== undefined) base[k] = structuredClone(published[k]); // whole parts: the published value at save time
  return base;
}
export function dropStale(published, patch, base) {
  const out = structuredClone(patch);
  let dropped = 0;
  const fresh = (k, id, f) => {
    const o = pub(published[k], id),
      b = base[k]?.[id];
    return !!o && (!b || !(f in b) || same(b[f], o[f] ?? null));
  };
  for (const k of LISTS) {
    const p = out[k];
    if (!p) continue;
    for (const id of Object.keys(p.set)) {
      for (const f of Object.keys(p.set[id]))
        if (!fresh(k, id, f)) {
          delete p.set[id][f];
          dropped++;
        }
      if (!Object.keys(p.set[id]).length) delete p.set[id];
    }
    for (const id of Object.keys(p.unset)) {
      p.unset[id] = p.unset[id].filter((f) => fresh(k, id, f) || (dropped++, false));
      if (!p.unset[id].length) delete p.unset[id];
    }
    p.remove = p.remove.filter((id) => {
      const o = pub(published[k], id),
        b = base[k]?.[id]?.[REMOVED];
      if (o && (!b || same(b, o))) return true;
      dropped++;
      return false;
    });
    if (
      !Object.keys(p.set).length &&
      !Object.keys(p.unset).length &&
      !p.add.length &&
      !p.remove.length
    )
      delete out[k];
  }
  for (const k of ['views', ...WHOLE])
    if (out[k] !== undefined && k in base && !same(base[k], published[k])) {
      delete out[k];
      dropped++;
    } // whole lists: published wins when it changed
  if (out.meta && base.meta) {
    // meta per top-level key: a key the plan file changed since the save comes from the plan file
    const stale = (key) => key in base.meta && !same(base.meta[key], published.meta[key]);
    for (const key of Object.keys(out.meta))
      if (stale(key)) {
        dropped++;
        delete out.meta[key];
      }
    if (out.metaUnset) {
      out.metaUnset = out.metaUnset.filter((key) => !stale(key) || (dropped++, false));
      if (!out.metaUnset.length) delete out.metaUnset;
    }
    if (!Object.keys(out.meta).length) delete out.meta;
  }
  return { patch: out, dropped };
}
export const isEmpty = (patch) => !Object.keys(patch).length;

// wardrobe interiors: one short line per changed run / section; sections matched by id (else by index), parts by type and order
const dn = (v) => {
    const s = v.toFixed(3);
    return s.endsWith('0') ? v.toFixed(2) : s;
  },
  pk = (p) => `${p.type}${p.h !== undefined ? ` h ${dn(p.h)}` : ''}`;
const isRun = (r) => r && !Array.isArray(r) && Array.isArray(r.sections);
function partDiff(b, a) {
  b = b.filter(Boolean);
  a = a.filter(Boolean);
  const out = [],
    bl = b.map((p, i) => i),
    left = [];
  let al = a.map((p, i) => i);
  for (const i of bl) {
    const j = al.find((k) => same(a[k], b[i]));
    if (j === undefined) left.push(i);
    else al = al.filter((k) => k !== j);
  }
  const rest = [];
  for (const i of left) {
    const j = al.find((k) => a[k].type === b[i].type);
    if (j === undefined) {
      rest.push(i);
      continue;
    }
    al = al.filter((k) => k !== j);
    const x = b[i],
      y = a[j],
      q = [];
    if (x.z !== y.z) q.push(`z ${dn(x.z)} → ${dn(y.z)}`);
    if (x.h !== y.h)
      q.push(
        `h ${x.h === undefined ? 'default' : dn(x.h)} → ${y.h === undefined ? 'default' : dn(y.h)}`,
      );
    out.push(`${x.type} ${q.join(' ') || 'changed'}`);
  }
  for (const i of rest) out.push(`− ${pk(b[i])} z ${dn(b[i].z)}`);
  for (const j of al) out.push(`+ ${pk(a[j])} z ${dn(a[j].z)}`);
  return out;
}
function sectionLines(b, a, pre) {
  b = b.filter((s) => s && typeof s === 'object');
  a = a.filter((s) => s && typeof s === 'object');
  const out = [],
    key = (s, i) => s.id ?? `#${i + 1}`,
    bm = new Map(b.map((s, i) => [key(s, i), s])),
    am = new Map(a.map((s, i) => [key(s, i), s]));
  for (const [k, s] of am) {
    const o = bm.get(k),
      q = [];
    if (!o) {
      out.push(`${pre}section ${k}: + added (w ${dn(s.w)}, ${(s.parts || []).length} parts)`);
      continue;
    }
    q.push(...partDiff(o.parts || [], s.parts || []));
    if (o.w !== s.w) q.push(`w ${dn(o.w)} → ${dn(s.w)}`);
    if (!!o.open !== !!s.open) q.push(s.open ? 'open bay' : 'door back');
    if (!!o.sideOpen !== !!s.sideOpen) q.push(s.sideOpen ? 'open side' : 'side panel back');
    if (q.length) out.push(`${pre}section ${k}: ${q.join('; ')}`);
  }
  for (const k of bm.keys()) if (!am.has(k)) out.push(`${pre}section ${k}: − removed`);
  return out;
}
function interiorLines(f, b, a) {
  if (f === 'sections') return sectionLines(b, a, '');
  const out = [];
  for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
    if (same(b[k], a[k])) continue;
    if (isRun(b[k]) && isRun(a[k])) {
      for (const g of new Set([...Object.keys(b[k]), ...Object.keys(a[k])]))
        if (g !== 'sections' && !same(b[k][g], a[k][g]))
          out.push(`${k} ${g} ${show(b[k][g])} → ${show(a[k][g])}`);
      out.push(...sectionLines(b[k].sections, a[k].sections, `${k} `));
    } else if (isRun(a[k]) && !isRun(b[k]))
      out.push(`+ run ${k} (${a[k].sections.length} sections)`);
    else if (isRun(b[k]) && !isRun(a[k])) out.push(`− run ${k}`);
    else out.push(`${k} ${show(b[k])} → ${show(a[k])}`);
  }
  return out;
}

// short human-readable lines: "wardrobe-b2: to 5.06 → 4.6"
export function describe(base, cur) {
  const lines = [],
    patch = diffPlan(base, cur),
    tl = (o, id) => {
      const x = o.find((i) => i.id === id);
      return x && x.type === 'product' ? ` (${productLabel(x) || 'product ' + x.product})` : '';
    };
  for (const k of LISTS) {
    const p = patch[k];
    if (!p) continue;
    const b = new Map(base[k].map((o) => [o.id, o]));
    for (const id of new Set([...Object.keys(p.set), ...Object.keys(p.unset)])) {
      const o0 = b.get(id),
        parts = [],
        own = [];
      let inter = false;
      for (const [f, v] of Object.entries(p.set[id] || {})) {
        if (
          (f === 'sections' && Array.isArray(v) && Array.isArray(o0[f])) ||
          (f === 'sides' &&
            v &&
            o0[f] &&
            typeof v === 'object' &&
            !Array.isArray(v) &&
            !Array.isArray(o0[f]))
        ) {
          inter = true;
          for (const l of interiorLines(f, o0[f], v))
            own.push(`${id}${tl(cur[k], id) || tl(base[k], id)}: ${l}`);
        } else if (
          v &&
          typeof v === 'object' &&
          !Array.isArray(v) &&
          o0[f] &&
          typeof o0[f] === 'object'
        ) {
          for (const g of Object.keys(v))
            if (!same(v[g], o0[f][g])) parts.push(`${f}.${g} ${show(o0[f][g])} → ${show(v[g])}`);
        } else if (
          Array.isArray(v) &&
          Array.isArray(o0[f]) &&
          v.length === o0[f].length &&
          v.some((e) => e && typeof e === 'object' && !Array.isArray(e))
        ) {
          v.forEach((e, i) => {
            for (const g of Object.keys(e))
              if (!same(e[g], o0[f][i][g]))
                parts.push(`${f}[${e.id || i}].${g} ${show(o0[f][i][g])} → ${show(e[g])}`);
          });
        } else parts.push(`${f} ${show(o0[f])} → ${show(v)}`);
      }
      for (const f of p.unset[id] || []) parts.push(`${f} removed`);
      if (parts.length || (!own.length && !inter))
        lines.push(`${id}${tl(cur[k], id) || tl(base[k], id)}: ${parts.join(', ')}`);
      lines.push(...own);
    }
    for (const o of p.add) lines.push(`+ ${o.id}${tl([o], o.id)} added: ${JSON.stringify(o)}`);
    for (const id of p.remove) lines.push(`− ${id}${tl(base[k], id)} removed`);
  }
  for (const k of WHOLE) if (patch[k]) lines.push(`${k} changed`);
  if (patch.meta)
    lines.push(
      'meta changed: ' +
        [...new Set([...Object.keys(base.meta), ...Object.keys(cur.meta)])]
          .filter((k) => !same(base.meta[k], cur.meta[k]))
          .join(', '),
    );
  if (patch.views) lines.push('views changed');
  return lines;
}
// Note photos merge by key: server order, then the client's additions; a photo removed on either side since the base stays removed.
const arr = (x) => (x === UNSET_P ? [] : Array.isArray(x?.v) ? x.v : null),
  UNSET_P = { unset: 1 };
function mergePhotos(sv, lv, tv) {
  const T = arr(tv) || [],
    S = arr(sv) ?? T,
    Lc = arr(lv) ?? T,
    has = (a, ph) => a.some((q) => q?.key === ph?.key),
    out = S.filter((ph) => !(has(T, ph) && !has(Lc, ph)));
  for (const ph of Lc) if (!has(T, ph) && !has(out, ph)) out.push(ph);
  return out.length ? { v: structuredClone(out) } : UNSET_P;
}
const nop = (x) => {
  const c = { ...x };
  delete c.photos;
  return c;
};
// an item added on both sides: the client's copy (the server's when the client changed only the photos) with the photos merged by key
function mergeAddedPhotos(o, mine, was, known) {
  const v = (x) => ({ v: Array.isArray(x?.photos) ? x.photos : [] }),
    m = structuredClone(known && was && same(nop(mine), nop(was)) ? o : mine),
    ph = mergePhotos(v(o), v(mine), known && was ? v(was) : undefined);
  if (ph.v) m.photos = ph.v;
  else delete m.photos;
  return m;
}
// Three-way merge of patches: `server` (current shared copy) + this client's changes since `sent` (the patch last synced; null/undefined = unknown, then every `local` value that differs from `server` counts as the client's). `pub` (published plan, optional) gives the meta values of a patch without `meta`. Returns { patch, conflicts, renamed } (conflicts: values both sides changed differently, the client's wins; renamed: [{ list, from, to }] client items added under an id the server also added differently, kept under a new id; the same item on both sides is kept once).
export function mergePatch(server, local, sent, pub) {
  const S = server || {},
    L = local || {},
    known = sent !== undefined && sent !== null,
    T = known ? sent : S,
    out = {},
    renamed = [];
  let conflicts = 0;
  const UNSET = UNSET_P,
    st = (p, id, f) =>
      p?.unset?.[id]?.includes(f)
        ? UNSET
        : p?.set?.[id] && f in p.set[id]
          ? { v: p.set[id][f] }
          : undefined;
  const pick = (s, l, t, kn) => {
    const ch = kn ? !same(l, t) : l !== undefined && !same(l, s);
    if (!ch) return s;
    if ((kn ? !same(s, t) : s !== undefined) && !same(s, l)) conflicts++;
    return l;
  };
  for (const k of LISTS) {
    const s = S[k] || {},
      l = L[k] || {},
      t = T[k] || {},
      p = { set: {}, unset: {}, add: [], remove: [] };
    const has = (a, id) => (a || []).some((o) => o.id === id),
      get = (a, id) => (a || []).find((o) => o.id === id);
    const rem = new Set(s.remove || []),
      taken = new Set([
        ...(pub?.[k] || []).map((o) => o.id),
        ...(s.add || []).map((o) => o.id),
        ...(l.add || []).map((o) => o.id),
      ]),
      late = [],
      mineIds = new Set();
    const fresh = (id) => {
      const b = id.replace(/-\d+$/, '');
      let n = 2,
        nid = `${b}-${n}`;
      while (taken.has(nid)) nid = `${b}-${++n}`;
      taken.add(nid);
      return nid;
    };
    for (const id of new Set([...(l.remove || []), ...(t.remove || []), ...(s.remove || [])])) {
      const r = pick(
        rem.has(id) ? 1 : undefined,
        (l.remove || []).includes(id) ? 1 : undefined,
        (t.remove || []).includes(id) ? 1 : undefined,
        known,
      );
      if (r) p.remove.push(id);
      else rem.delete(id);
    }
    for (const o of s.add || []) {
      const mine = get(l.add, o.id),
        was = get(t.add, o.id); // the server's added items: kept unless the client removed or changed them since `sent`
      if (known && was && !mine) continue;
      if (known && mine && !was) {
        p.add.push(structuredClone(o));
        if (!same(mine, o)) late.push(mine);
        continue;
      } // both sides added this id: identical = one copy, else the client's item gets a new id
      if (mine && !same(mine, was)) {
        const m = mergeAddedPhotos(o, mine, was, known);
        if (
          !same(nop(mine), nop(o)) &&
          (!known || (!same(nop(mine), nop(was)) && !same(nop(o), nop(was))))
        )
          conflicts++;
        p.add.push(m);
      } else p.add.push(structuredClone(o));
    }
    for (const o of l.add || [])
      if (!has(s.add, o.id) && !(known && has(t.add, o.id))) {
        p.add.push(structuredClone(o));
        mineIds.add(o.id);
      } // new on the client (an item the server dropped from its add stays gone)
    const ren = {};
    for (const o of late) {
      const c = structuredClone(o);
      c.id = fresh(o.id);
      ren[o.id] = c.id;
      renamed.push({ list: k, from: o.id, to: c.id });
      p.add.push(c);
      mineIds.add(c.id);
    }
    if (k === 'items' && Object.keys(ren).length)
      for (const o of p.add)
        if (mineIds.has(o.id) && Array.isArray(o.ctrl)) o.ctrl = o.ctrl.map((x) => ren[x] ?? x); // references to a renamed item inside the client's own new items
    for (const id of new Set([
      ...Object.keys(s.set || {}),
      ...Object.keys(s.unset || {}),
      ...Object.keys(l.set || {}),
      ...Object.keys(l.unset || {}),
      ...Object.keys(t.set || {}),
      ...Object.keys(t.unset || {}),
    ])) {
      if (p.remove.includes(id)) continue;
      const fs = new Set([
        ...Object.keys(s.set?.[id] || {}),
        ...(s.unset?.[id] || []),
        ...Object.keys(l.set?.[id] || {}),
        ...(l.unset?.[id] || []),
        ...Object.keys(t.set?.[id] || {}),
        ...(t.unset?.[id] || []),
      ]);
      for (const f of fs) {
        const r =
          k === 'items' && f === 'photos'
            ? mergePhotos(st(s, id, f), st(l, id, f), known ? st(t, id, f) : undefined)
            : pick(st(s, id, f), st(l, id, f), st(t, id, f), known);
        if (r === UNSET) (p.unset[id] ||= []).push(f);
        else if (r)
          (p.set[id] ||= {})[f] =
            k === 'items' && f === 'ctrl' && Array.isArray(r.v) && same(r, st(l, id, f))
              ? r.v.map((x) => ren[x] ?? x)
              : structuredClone(r.v);
      }
    }
    if (Object.keys(p.set).length || Object.keys(p.unset).length || p.add.length || p.remove.length)
      out[k] = p;
  }
  for (const k of ['views', ...WHOLE]) {
    const r = pick(S[k], L[k], T[k], known);
    if (r !== undefined) out[k] = structuredClone(r);
  }
  if (S.meta || L.meta || T.meta) {
    const mv = (p, f) => (p?.metaUnset?.includes(f) ? undefined : (p?.meta?.[f] ?? pub?.meta?.[f])),
      keys = new Set([
        ...Object.keys(S.meta || {}),
        ...Object.keys(L.meta || {}),
        ...Object.keys(T.meta || {}),
        ...(S.metaUnset || []),
        ...(L.metaUnset || []),
        ...(T.metaUnset || []),
      ]),
      meta = {},
      gone = [];
    for (const f of keys) {
      const r = pick(mv(S, f), mv(L, f), mv(T, f), known);
      if (r === undefined) gone.push(f);
      else meta[f] = structuredClone(r);
    }
    out.meta = meta;
    if (gone.length) out.metaUnset = gone;
  }
  return { patch: out, conflicts, renamed };
}
