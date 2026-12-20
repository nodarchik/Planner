// SVG of the 2D plan drawing (plan metres, drawn at 1:50 line weights and text sizes); lazy with Lists.
import { DIM_H } from '../plan/plan2d.js';

const NS = 'http://www.w3.org/2000/svg',
  MM = 0.02, // metres of plan per mm of paper at 1:50
  W = {
    WALLS: 0.5,
    OPENINGS: 0.25,
    DOORS: 0.25,
    FURNITURE: 0.18,
    DIMS: 0.18,
    TEXT: 0.18,
    BALCONY: 0.25,
  },
  Z = ['BALCONY', 'FURNITURE', 'WALLS', 'OPENINGS', 'DOORS', 'DIMS', 'TEXT'],
  n = (v) => +v.toFixed(3);
const el = (tag, at = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(at)) e.setAttribute(k, v);
  parent?.append(e);
  return e;
};
const arcPath = (c, r, a0, a1) => {
  const p = (a) => [
    c[0] + r * Math.cos((a * Math.PI) / 180),
    c[1] + r * Math.sin((a * Math.PI) / 180),
  ];
  const [sx, sy] = p(a0),
    [ex, ey] = p(a1);
  return `M${n(sx)},${n(sy)}A${r},${r} 0 ${Math.abs(a1 - a0) > 180 ? 1 : 0} ${a1 > a0 ? 1 : 0} ${n(ex)},${n(ey)}`;
};
const FONT = 'Arial, Helvetica, sans-serif';

function text(g, p) {
  const t = el(
    'text',
    {
      x: p.at[0],
      y: p.at[1],
      'text-anchor': p.anchor || 'start',
      'font-size': n(p.h / 0.72),
      'font-family': FONT,
      fill: '#000',
      stroke: '#fff',
      'stroke-width': 0.02,
      'paint-order': 'stroke',
      'stroke-linejoin': 'round',
      ...(p.rot ? { transform: `rotate(${p.rot} ${p.at[0]} ${p.at[1]})` } : {}),
    },
    g,
  );
  t.textContent = p.s;
}
function dim(g, d) {
  const horiz = Math.abs(d.a[1] - d.b[1]) < 1e-6,
    sgn = d.off < 0 ? -1 : 1,
    // extension lines start 0.05 off the measured point and stop 0.05 past the dimension line
    pa = horiz ? [d.a[0], d.a[1] + d.off] : [d.a[0] + d.off, d.a[1]],
    pb = horiz ? [d.b[0], d.b[1] + d.off] : [d.b[0] + d.off, d.b[1]],
    ext = (p, q) =>
      horiz
        ? `M${p[0]},${n(p[1] + sgn * 0.05)}L${q[0]},${n(q[1] + sgn * 0.05)}`
        : `M${n(p[0] + sgn * 0.05)},${p[1]}L${n(q[0] + sgn * 0.05)},${q[1]}`,
    tick = (q) => `M${n(q[0] - 0.06)},${n(q[1] + 0.06)}L${n(q[0] + 0.06)},${n(q[1] - 0.06)}`;
  el('path', { d: `M${pa}L${pb}${ext(d.a, pa)}${ext(d.b, pb)}${tick(pa)}${tick(pb)}` }, g);
  text(g, { at: d.text.at, s: d.label, h: DIM_H, rot: d.text.rot, anchor: d.text.anchor });
}

// the drawing as an <svg> with one <g> per layer; viewBox = extent in metres
export function toSvg(dr) {
  const [x0, y0, x1, y1] = dr.extent,
    svg = el('svg', {
      xmlns: NS,
      viewBox: `${x0} ${y0} ${n(x1 - x0)} ${n(y1 - y0)}`,
      'data-extent': dr.extent.join(' '),
    });
  el('rect', { x: x0, y: y0, width: n(x1 - x0), height: n(y1 - y0), fill: '#fff' }, svg);
  for (const name of Z) {
    const g = el(
      'g',
      {
        id: `L-${name}`,
        'data-layer': name,
        fill: 'none',
        stroke: name === 'FURNITURE' ? '#9a9a9a' : '#000',
        'stroke-width': n(W[name] * MM),
        'stroke-linejoin': 'miter',
      },
      svg,
    );
    const items = dr.layers[name] || [];
    if (name === 'WALLS') {
      // all outlines (twice as thick), then all fills: overlaps at corners lose their inner line
      const pts = (p) => p.pts.map((q) => q.join(',')).join(' ');
      for (const p of items)
        el('polygon', { points: pts(p), 'stroke-width': n(W.WALLS * 2 * MM) }, g);
      for (const p of items) el('polygon', { points: pts(p), fill: '#d0d0d0', stroke: 'none' }, g);
      continue;
    }
    for (const p of items) {
      if (p.t === 'line')
        el(
          'path',
          { d: `M${p.a}L${p.b}`, ...(p.dash ? { 'stroke-dasharray': '0.1 0.06' } : {}) },
          g,
        );
      else if (p.t === 'poly')
        el(
          p.closed ? 'polygon' : 'polyline',
          { points: p.pts.map((q) => q.join(',')).join(' ') },
          g,
        );
      else if (p.t === 'arc') el('path', { d: arcPath(p.c, p.r, p.a0, p.a1) }, g);
      else if (p.t === 'dim') dim(g, p);
      else if (p.t === 'text') text(g, p);
    }
  }
  return svg;
}

// paper size in mm at 1:50 (1 m of plan = 20 mm)
export const paperMm = (dr) => [
  (dr.extent[2] - dr.extent[0]) * 20,
  (dr.extent[3] - dr.extent[1]) * 20,
];
export function sizeMm(svg, dr) {
  const [w, h] = paperMm(dr);
  svg.setAttribute('width', `${n(w)}mm`);
  svg.setAttribute('height', `${n(h)}mm`);
  return svg;
}
