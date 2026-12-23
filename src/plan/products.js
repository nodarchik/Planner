// comforter.ge catalog entries (furniture only) and the size a plan item of type "product" takes. Pure data, also used in Node.
export const PRODUCTS = new Map();
let loadP = null;
export function loadProductsData(data) {
  if (!PRODUCTS.size && data?.products) for (const p of data.products) PRODUCTS.set(p.id, p);
  return PRODUCTS;
}
export function ensureProducts() {
  if (PRODUCTS.size) return Promise.resolve(PRODUCTS);
  return (loadP ||= import('./comforter.json').then(
    (m) => loadProductsData(m.default),
    (e) => {
      loadP = null; // a failed chunk can be asked for again
      throw e;
    },
  ));
}

// height used when the catalog has none, per kind (metres; close to the median of the products that have one)
export const KIND_H = {
  table: 0.76,
  sofa: 0.85,
  cornerSofa: 0.85,
  tvStand: 0.5,
  coffeeTable: 0.45,
  armchair: 0.85,
  bed: 0.95,
  mattress: 0.25,
  wardrobe: 2.2,
  lounger: 0.9,
  barStool: 0.9,
  chair: 0.83,
  console: 0.8,
  showcase: 1.95,
  cabinet: 1.2,
  chest: 0.8,
  bookcase: 1.95,
  outdoorChair: 0.76,
  nightstand: 0.5,
  shelf: 0.4,
  shoeStand: 0.9,
  desk: 0.75,
  storageChest: 0.48,
  pouf: 0.38,
  kidsBed: 0.7,
};
export const SEAT_KINDS = new Set(['chair', 'barStool', 'outdoorChair', 'pouf']);
export const TUCK_KINDS = new Set(['table', 'desk', 'coffeeTable']);

// { p, w, d, h, kind } for a product item, or null when the product id is unknown; "extended" uses the larger width
export function productSize(it) {
  const p = PRODUCTS.get(it.product);
  if (!p) return null;
  return {
    p,
    kind: p.kind,
    w: it.extended && p.wMax ? p.wMax : p.w,
    d: p.d,
    h: p.h ?? KIND_H[p.kind],
  };
}
export const productLabel = (it) =>
  it.type === 'product' ? (productSize(it)?.p.title ?? `Unknown product ${it.product}`) : null;

// Alikante (634) build constants, shared with items/product-designs.js: back block depth and chaise start from the chaise-side end
export const ALIKANTE = { backDepth: 1.1, chaiseStart: 1.89 };

// L-shape of a cornerSofa as local rects { a0, a1, b0, b1 } (a along the width, b along the depth, +b = back; chaise at +a for "R"); same numbers as the builders
export function cornerSofaRects(it, s) {
  const { w, d } = s,
    alk = it.product === 634,
    right = alk ? it.chaise === 'R' : it.chaise !== 'L',
    dm = alk ? ALIKANTE.backDepth : Math.min(0.98, d * 0.55),
    cw = alk ? w - ALIKANTE.chaiseStart : Math.max(0.9, Math.min(1.3, w * 0.3));
  return [
    { a0: -w / 2, a1: w / 2, b0: d / 2 - dm, b1: d / 2 },
    right
      ? { a0: w / 2 - cw, a1: w / 2, b0: -d / 2, b1: d / 2 - dm }
      : { a0: -w / 2, a1: -w / 2 + cw, b0: -d / 2, b1: d / 2 - dm },
  ];
}
