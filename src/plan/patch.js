// Difference between two plans, by id. Used for persistence (the patch is stored, not the whole plan) and for the change summary.
import { productLabel } from './products.js';
const LISTS = ['rooms', 'walls', 'blocks', 'items'], WHOLE = ['balconies', 'slabs', 'floors', 'ceilings']; // WHOLE: no ids, stored as the whole list
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const show = v => (typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(2)) : JSON.stringify(v));

export function diffPlan(base, cur) {
  const patch = {};
  for (const k of LISTS) { const b = new Map(base[k].map(o => [o.id, o])), c = new Map(cur[k].map(o => [o.id, o])), p = { set: {}, unset: {}, add: [], remove: [] };
    for (const [id, o] of c) { const o0 = b.get(id); if (!o0) { p.add.push(o); continue; }
      for (const f of new Set([...Object.keys(o), ...Object.keys(o0)])) { if (same(o[f], o0[f])) continue; if (o[f] === undefined) (p.unset[id] ||= []).push(f); else (p.set[id] ||= {})[f] = o[f]; } }
    for (const id of b.keys()) if (!c.has(id)) p.remove.push(id);
    if (Object.keys(p.set).length || Object.keys(p.unset).length || p.add.length || p.remove.length) patch[k] = p; }
  for (const k of ['meta', 'views', ...WHOLE]) if (!same(base[k], cur[k])) patch[k] = cur[k];
  if (patch.meta) { const gone = Object.keys(base.meta).filter(k => !(k in cur.meta)); if (gone.length) patch.metaUnset = gone; } // removed meta keys would be merged back from the published meta
  return patch;
}
export function applyPatch(base, patch) {
  const out = structuredClone(base);
  for (const k of LISTS) { const p = patch[k]; if (!p) continue;
    out[k] = out[k].filter(o => !p.remove.includes(o.id));
    for (const o of out[k]) { Object.assign(o, structuredClone(p.set[o.id] || {})); for (const f of p.unset[o.id] || []) delete o[f]; }
    out[k].push(...structuredClone(p.add)); }
  for (const k of WHOLE) if (patch[k]) out[k] = structuredClone(patch[k]);
  if (patch.views) out.views = structuredClone(patch.views);
  if (patch.meta) out.meta = { ...structuredClone(base.meta), ...structuredClone(patch.meta) }; // old patches may lack newer meta keys (lights)
  for (const k of patch.metaUnset || []) delete out.meta[k];
  return out;
}
// Saved edits only hold while the published value they replaced is unchanged. baseOf: per list, id → field → published value ('$removed' = the removed item); dropStale: patch without the stale parts.
const REMOVED = '$removed', pub = (list, id) => list.find(o => o.id === id);
export function baseOf(published, patch) {
  const base = {};
  for (const k of LISTS) { const p = patch[k]; if (!p) continue; const b = {};
    for (const id of new Set([...Object.keys(p.set), ...Object.keys(p.unset)])) { const o = pub(published[k], id); if (o) b[id] = Object.fromEntries([...Object.keys(p.set[id] || {}), ...(p.unset[id] || [])].map(f => [f, o[f] ?? null])); }
    for (const id of p.remove) { const o = pub(published[k], id); if (o) b[id] = { [REMOVED]: o }; }
    if (Object.keys(b).length) base[k] = b; }
  for (const k of ['meta', 'views', ...WHOLE]) if (patch[k] !== undefined) base[k] = structuredClone(published[k]); // whole parts: the published value at save time
  return base;
}
export function dropStale(published, patch, base) {
  const out = structuredClone(patch); let dropped = 0;
  const fresh = (k, id, f) => { const o = pub(published[k], id), b = base[k]?.[id]; return !!o && (!b || !(f in b) || same(b[f], o[f] ?? null)); };
  for (const k of LISTS) { const p = out[k]; if (!p) continue;
    for (const id of Object.keys(p.set)) { for (const f of Object.keys(p.set[id])) if (!fresh(k, id, f)) { delete p.set[id][f]; dropped++; } if (!Object.keys(p.set[id]).length) delete p.set[id]; }
    for (const id of Object.keys(p.unset)) { p.unset[id] = p.unset[id].filter(f => fresh(k, id, f) || (dropped++, false)); if (!p.unset[id].length) delete p.unset[id]; }
    p.remove = p.remove.filter(id => { const o = pub(published[k], id), b = base[k]?.[id]?.[REMOVED]; if (o && (!b || same(b, o))) return true; dropped++; return false; });
    if (!Object.keys(p.set).length && !Object.keys(p.unset).length && !p.add.length && !p.remove.length) delete out[k]; }
  for (const k of ['views', ...WHOLE]) if (out[k] !== undefined && k in base && !same(base[k], published[k])) { delete out[k]; dropped++; } // whole lists: published wins when it changed
  if (out.meta && base.meta) { // meta per top-level key: a key the plan file changed since the save comes from the plan file
    const stale = key => key in base.meta && !same(base.meta[key], published.meta[key]);
    for (const key of Object.keys(out.meta)) if (stale(key)) { dropped++; delete out.meta[key]; }
    if (out.metaUnset) { out.metaUnset = out.metaUnset.filter(key => !stale(key) || (dropped++, false)); if (!out.metaUnset.length) delete out.metaUnset; }
    if (!Object.keys(out.meta).length) delete out.meta; }
  return { patch: out, dropped };
}
export const isEmpty = patch => !Object.keys(patch).length;

// short human-readable lines: "wardrobe-b2: to 5.06 → 4.6"
export function describe(base, cur) {
  const lines = [], patch = diffPlan(base, cur), tl = (o, id) => { const x = o.find(i => i.id === id); return x && x.type === 'product' ? ` (${productLabel(x) || 'product ' + x.product})` : ''; };
  for (const k of LISTS) { const p = patch[k]; if (!p) continue; const b = new Map(base[k].map(o => [o.id, o]));
    for (const id of new Set([...Object.keys(p.set), ...Object.keys(p.unset)])) { const o0 = b.get(id), parts = [];
      for (const [f, v] of Object.entries(p.set[id] || {})) {
        if (v && typeof v === 'object' && !Array.isArray(v) && o0[f] && typeof o0[f] === 'object') { for (const g of Object.keys(v)) if (!same(v[g], o0[f][g])) parts.push(`${f}.${g} ${show(o0[f][g])} → ${show(v[g])}`); }
        else if (Array.isArray(v) && Array.isArray(o0[f]) && v.length === o0[f].length && v.some(e => e && typeof e === 'object' && !Array.isArray(e))) {
          v.forEach((e, i) => { for (const g of Object.keys(e)) if (!same(e[g], o0[f][i][g])) parts.push(`${f}[${e.id || i}].${g} ${show(o0[f][i][g])} → ${show(e[g])}`); }); }
        else parts.push(`${f} ${show(o0[f])} → ${show(v)}`); }
      for (const f of p.unset[id] || []) parts.push(`${f} removed`);
      lines.push(`${id}${tl(cur[k], id) || tl(base[k], id)}: ${parts.join(', ')}`); }
    for (const o of p.add) lines.push(`+ ${o.id}${tl([o], o.id)} added: ${JSON.stringify(o)}`);
    for (const id of p.remove) lines.push(`− ${id}${tl(base[k], id)} removed`); }
  for (const k of WHOLE) if (patch[k]) lines.push(`${k} changed`);
  if (patch.meta) lines.push('meta changed: ' + [...new Set([...Object.keys(base.meta), ...Object.keys(cur.meta)])].filter(k => !same(base.meta[k], cur.meta[k])).join(', ')); if (patch.views) lines.push('views changed');
  return lines;
}
