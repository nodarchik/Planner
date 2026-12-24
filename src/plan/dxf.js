// ASCII DXF (R2000, metres, y up) of a 2D plan drawing; dimensions are exploded into lines and text.
import { DIM_H, dimSegments } from './plan2d.js';

const COLOR = {
    WALLS: 7,
    OPENINGS: 5,
    DOORS: 3,
    FURNITURE: 8,
    DIMS: 1,
    TEXT: 7,
    BALCONY: 9,
    NOTES: 1,
  },
  num = (v) => String(+v.toFixed(4)),
  norm = (a) => ((a % 360) + 360) % 360;
// text for a group-code 1 line: no control characters, at most 250 characters (by code point) and 400 escaped, "%%" broken up, non-ASCII as \U+XXXX (characters above U+FFFF become "?")
const CTRL = /[\x00-\x1f\x7f]/g; // eslint-disable-line no-control-regex
const esc = (s) => {
  let out = '';
  for (const c of [...String(s).replace(CTRL, ' ')].slice(0, 250)) {
    const k = c.codePointAt(0),
      piece =
        k > 0xffff ? '?' : k < 128 ? c : `\\U+${k.toString(16).toUpperCase().padStart(4, '0')}`;
    if (out.length + piece.length > 400) break;
    out += piece;
  }
  return out.replace(/%%/g, '%\\U+0025');
};

export function toDxf(dr) {
  const georgian = /[\u10a0-\u10ff]/.test(JSON.stringify(dr));
  const out = [],
    g = (code, v) => out.push(String(code), String(v));
  let seed = 0x10;
  const id = () => (seed++).toString(16).toUpperCase(),
    H = {
      br: ['A', 'B'], // block records: model, paper
      tab: Object.fromEntries(
        ['VPORT', 'LTYPE', 'LAYER', 'STYLE', 'APPID', 'BLOCK_RECORD'].map((k, i) => [
          k,
          (i + 1).toString(16).toUpperCase(),
        ]),
      ),
    };
  seed = 0x20;
  const layers = Object.keys(dr.layers),
    model = H.br[0];

  // entities first (into their own list) so the header can state the extents
  const ents = [];
  let lo = [Infinity, Infinity],
    hi = [-Infinity, -Infinity];
  const grow = (x, y) => {
      lo = [Math.min(lo[0], x), Math.min(lo[1], y)];
      hi = [Math.max(hi[0], x), Math.max(hi[1], y)];
    },
    ent = (type, layer, sub, body, lt) => {
      const o = out.length;
      g(0, type);
      g(5, id());
      g(330, model);
      g(100, 'AcDbEntity');
      g(8, layer);
      if (lt) g(6, lt);
      g(100, sub);
      body();
      ents.push(...out.splice(o));
    },
    pt = (c, p, z = 0) => {
      g(c, num(p[0]));
      g(c + 10, num(-p[1]));
      g(c + 20, z);
    },
    line = (layer, a, b, lt) => {
      grow(a[0], -a[1]);
      grow(b[0], -b[1]);
      ent('LINE', layer, 'AcDbLine', () => (pt(10, a), pt(11, b)), lt);
    },
    text = (layer, p) => {
      const mid = p.anchor === 'middle',
        end = p.anchor === 'end';
      grow(p.at[0], -p.at[1]);
      ent('TEXT', layer, 'AcDbText', () => {
        pt(10, p.at);
        g(40, num(p.h));
        g(1, esc(p.s));
        if (p.rot) g(50, num(norm(-p.rot)));
        g(7, 'Standard');
        if (mid || end) {
          g(72, mid ? 1 : 2);
          pt(11, p.at);
          g(100, 'AcDbText');
          g(73, 0);
        } else g(100, 'AcDbText');
      });
    };
  for (const layer of layers)
    for (const p of dr.layers[layer]) {
      const lt = p.dash ? 'DASHED' : undefined;
      if (p.t === 'line') line(layer, p.a, p.b, lt);
      else if (p.t === 'poly')
        ent('LWPOLYLINE', layer, 'AcDbPolyline', () => {
          g(90, p.pts.length);
          g(70, p.closed ? 1 : 0);
          for (const q of p.pts) {
            grow(q[0], -q[1]);
            g(10, num(q[0]));
            g(20, num(-q[1]));
          }
        });
      else if (p.t === 'circle') {
        grow(p.c[0] - p.r, -p.c[1] - p.r);
        grow(p.c[0] + p.r, -p.c[1] + p.r);
        ent('CIRCLE', layer, 'AcDbCircle', () => (pt(10, p.c), g(40, num(p.r))));
      } else if (p.t === 'arc') {
        // y flip turns angles to their negatives; the sweep then runs from the smaller plan angle to the larger
        const [s, e] = p.a1 > p.a0 ? [p.a0, p.a1] : [p.a1, p.a0];
        grow(p.c[0] - p.r, -p.c[1] - p.r);
        grow(p.c[0] + p.r, -p.c[1] + p.r);
        ent('ARC', layer, 'AcDbCircle', () => {
          pt(10, p.c);
          g(40, num(p.r));
          g(100, 'AcDbArc');
          g(50, num(norm(-e)));
          g(51, num(norm(-s)));
        });
      } else if (p.t === 'dim') {
        for (const [a, b] of dimSegments(p)) line(layer, a, b);
        text(layer, {
          at: p.text.at,
          s: p.label,
          h: DIM_H,
          rot: p.text.rot,
          anchor: p.text.anchor,
        });
      } else if (p.t === 'text') text(layer, p);
    }
  if (!ents.length) lo = hi = [0, 0];

  // HEADER
  g(0, 'SECTION');
  g(2, 'HEADER');
  g(9, '$ACADVER');
  g(1, 'AC1015');
  g(9, '$HANDSEED');
  g(5, seed.toString(16).toUpperCase());
  g(9, '$INSUNITS');
  g(70, 6);
  g(9, '$MEASUREMENT');
  g(70, 1);
  g(9, '$EXTMIN');
  pt(10, [lo[0], -lo[1]]);
  g(9, '$EXTMAX');
  pt(10, [hi[0], -hi[1]]);
  g(0, 'ENDSEC');

  // TABLES
  g(0, 'SECTION');
  g(2, 'TABLES');
  const table = (name, n, rows) => {
    g(0, 'TABLE');
    g(2, name);
    g(5, H.tab[name]);
    g(330, 0);
    g(100, 'AcDbSymbolTable');
    g(70, n);
    rows(H.tab[name]);
    g(0, 'ENDTAB');
  };
  const rec = (type, owner, sub) => {
    g(0, type);
    g(5, id());
    g(330, owner);
    g(100, 'AcDbSymbolTableRecord');
    g(100, sub);
  };
  table('VPORT', 1, (o) => {
    rec('VPORT', o, 'AcDbViewportTableRecord');
    g(2, '*Active');
    g(70, 0);
    pt(10, [0, 0]);
    g(11, 1);
    g(21, 1);
    g(12, num((lo[0] + hi[0]) / 2));
    g(22, num((lo[1] + hi[1]) / 2));
    g(40, num(Math.max(hi[1] - lo[1], 1)));
    g(41, num((hi[0] - lo[0]) / Math.max(hi[1] - lo[1], 1)));
  });
  table('LTYPE', 3, (o) => {
    rec('LTYPE', o, 'AcDbLinetypeTableRecord');
    g(2, 'CONTINUOUS');
    g(70, 0);
    g(3, 'Solid line');
    g(72, 65);
    g(73, 0);
    g(40, 0);
    rec('LTYPE', o, 'AcDbLinetypeTableRecord');
    g(2, 'DASHED');
    g(70, 0);
    g(3, 'Dashed __ __ __');
    g(72, 65);
    g(73, 2);
    g(40, 0.16);
    g(49, 0.1);
    g(74, 0);
    g(49, -0.06);
    g(74, 0);
    rec('LTYPE', o, 'AcDbLinetypeTableRecord');
    g(2, 'ByLayer');
    g(70, 0);
    g(3, '');
    g(72, 65);
    g(73, 0);
    g(40, 0);
  });
  table('LAYER', layers.length + 1, (o) => {
    for (const [name, color] of [['0', 7], ...layers.map((l) => [l, COLOR[l] || 7])]) {
      rec('LAYER', o, 'AcDbLayerTableRecord');
      g(2, name);
      g(70, 0);
      g(62, color);
      g(6, 'CONTINUOUS');
    }
  });
  table('STYLE', 1, (o) => {
    rec('STYLE', o, 'AcDbTextStyleTableRecord');
    g(2, 'Standard');
    g(70, 0);
    g(40, 0);
    g(41, 1);
    g(50, 0);
    g(71, 0);
    g(42, 0.2);
    g(3, georgian ? 'sylfaen.ttf' : 'txt'); // txt.shx has no Georgian letters
    g(4, '');
  });
  table('APPID', 1, (o) => {
    rec('APPID', o, 'AcDbRegAppTableRecord');
    g(2, 'ACAD');
    g(70, 0);
  });
  table('BLOCK_RECORD', 2, (o) => {
    for (const [i, name] of ['*Model_Space', '*Paper_Space'].entries()) {
      g(0, 'BLOCK_RECORD');
      g(5, H.br[i]);
      g(330, o);
      g(100, 'AcDbSymbolTableRecord');
      g(100, 'AcDbBlockTableRecord');
      g(2, name);
      g(70, 0);
      g(280, 1);
      g(281, 0);
    }
  });
  g(0, 'ENDSEC');

  // BLOCKS
  g(0, 'SECTION');
  g(2, 'BLOCKS');
  for (const [i, name] of ['*Model_Space', '*Paper_Space'].entries()) {
    g(0, 'BLOCK');
    g(5, id());
    g(330, H.br[i]);
    g(100, 'AcDbEntity');
    g(8, 0);
    g(100, 'AcDbBlockBegin');
    g(2, name);
    g(70, 0);
    pt(10, [0, 0]);
    g(3, name);
    g(1, '');
    g(0, 'ENDBLK');
    g(5, id());
    g(330, H.br[i]);
    g(100, 'AcDbEntity');
    g(8, 0);
    g(100, 'AcDbBlockEnd');
  }
  g(0, 'ENDSEC');

  g(0, 'SECTION');
  g(2, 'ENTITIES');
  out.push(...ents);
  g(0, 'ENDSEC');

  g(0, 'SECTION');
  g(2, 'OBJECTS');
  g(0, 'DICTIONARY');
  g(5, id());
  g(330, 0);
  g(100, 'AcDbDictionary');
  g(281, 1);
  g(0, 'ENDSEC');
  g(0, 'EOF');
  out[out.indexOf('$HANDSEED') + 2] = seed.toString(16).toUpperCase();
  return out.join('\n') + '\n';
}
