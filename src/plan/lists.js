// Rows and CSV text for the Lists mode (furniture, wardrobe parts, electrical). Pure data, also used in Node.
import { bbox } from './geom.js';
import { itemRooms } from './rooms.js';
import { productLabel, productSize } from './products.js';
import { partsList, runsOf, sumRows } from './wardrobe.js';
import { SOCKET_KINDS, entities, inventory } from './electrical.js';
import { itemName, msg, roomName, t } from '../i18n.js';

const BOM = '\uFEFF';
// display name of a room id, as the Room table shows it
export const roomLabel = (plan, id) => {
  const room = plan.rooms.find((r) => r.id === id);
  if (room) return roomName(plan.meta, room);
  return id === 'other' || id == null ? t('Other') : id;
};

// item types as the Type column names them
export const TYPE_NAMES = [
  msg('type:armchair'),
  msg('type:bathtub'),
  msg('type:beautyOrganiser'),
  msg('type:beautyTable'),
  msg('type:bed'),
  msg('type:builtInDesk'),
  msg('type:chair'),
  msg('type:coffee'),
  msg('type:coffeeMachine'),
  msg('type:curtain'),
  msg('type:desk'),
  msg('type:deskchair'),
  msg('type:dining'),
  msg('type:herbPlanter'),
  msg('type:laundryTower'),
  msg('type:light'),
  msg('type:model'),
  msg('type:nightstand'),
  msg('type:parts'),
  msg('type:planter'),
  msg('type:plasterArt'),
  msg('type:product'),
  msg('type:radiator'),
  msg('type:rug'),
  msg('type:sconce'),
  msg('type:sidetable'),
  msg('type:socket'),
  msg('type:sofa'),
  msg('type:stoneConsole'),
  msg('type:stool'),
  msg('type:switch'),
  msg('type:terraceSofa'),
  msg('type:towelRadiator'),
  msg('type:tvWall'),
  msg('type:vanity'),
  msg('type:vanityStool'),
  msg('type:walkInCloset'),
  msg('type:wallArt'),
  msg('type:wardrobe'),
  msg('type:wc'),
  msg('type:floorlamp'),
  msg('type:pin'),
];
const SOCKET_TITLES = {
  single: msg('col:single'),
  double: msg('col:double'),
  ip44: msg('col:ip44'),
  tv: msg('col:tv'),
  data: msg('col:data'),
};

export const COLUMNS = {
  furniture: [
    { key: 'room', title: msg('Room') },
    { key: 'label', title: msg('Item') },
    { key: 'type', title: msg('Type') },
    { key: 'w', title: msg('W (m)'), m: true },
    { key: 'd', title: msg('D (m)'), m: true },
    { key: 'h', title: msg('H (m)'), m: true },
    { key: 'id', title: msg('Id') },
  ],
  wardrobe: [
    { key: 'id', title: msg('Wardrobe') },
    { key: 'room', title: msg('Room') },
    { key: 'type', title: msg('Part') },
    { key: 'w', title: msg('W (m)'), m: true },
    { key: 'd', title: msg('D (m)'), m: true },
    { key: 'h', title: msg('H (m)'), m: true },
    { key: 'count', title: msg('Count') },
  ],
  electrical: [
    { key: 'room', title: msg('Room') },
    { key: 'sockets', title: msg('Sockets') },
    ...SOCKET_KINDS.map((k) => ({ key: k, title: SOCKET_TITLES[k] })),
    { key: 'switches', title: msg('Switches') },
    { key: 'lights', title: msg('Lights') },
    { key: 'lm', title: msg('Lumens') },
  ],
};

// sizes: optional id -> [w, d, h] measured from the built 3D groups
export function furnitureRows(plan, sizes) {
  const rooms = itemRooms(plan),
    rows = [];
  for (const it of plan.items) {
    const label = it.label || productLabel(it);
    if (!label) continue;
    let s = sizes?.get(it.id);
    if (!s) {
      const ps = it.type === 'product' ? productSize(it) : null,
        box = rooms.get(it.id)?.box;
      s = ps
        ? [ps.w, ps.d, ps.h]
        : box
          ? [box[2] - box[0], box[3] - box[1], null]
          : [null, null, null];
    }
    rows.push({
      id: it.id,
      room: roomLabel(plan, rooms.get(it.id)?.room),
      label: itemName(plan.meta, label),
      type: t(`type:${it.type}`),
      w: s[0],
      d: s[1],
      h: s[2],
    });
  }
  return rows;
}

// summed parts of every wardrobe run (closet and wardrobe items), one block per item
export const BORDER_TYPES = [msg('divider'), msg('top')];
export function wardrobeRows(plan) {
  const rooms = itemRooms(plan),
    rows = [];
  for (const it of plan.items) {
    const room = plan.rooms.find((r) => r.id === it.room),
      bb = it.type === 'walkInCloset' && room ? bbox(room.poly) : undefined;
    if (!runsOf(it, bb).length) continue;
    for (const r of sumRows(partsList(it, bb)))
      rows.push({
        id: it.id,
        room: roomLabel(plan, rooms.get(it.id)?.room),
        ...r,
        type: t(r.type),
      });
  }
  return rows;
}

// one row per room with counts, then a total row; fixed = built lamps as the Electrical plan passes them
export function electricalRows(plan, fixed = []) {
  const inv = inventory(plan, entities(plan, fixed)),
    row = (name, t) => ({
      room: name,
      sockets: t.sockets,
      ...Object.fromEntries(SOCKET_KINDS.map((k) => [k, t.socketKinds[k] || 0])),
      switches: t.switches,
      lights: t.lights,
      lm: Math.round(t.lm),
    });
  return [
    ...inv.rooms.map((r) => row(r.id ? roomName(plan.meta, r) : t('Outside rooms'), r)),
    row(t('Total'), inv.total),
  ];
}

// a text cell that starts like a formula gets a leading quote; numbers stay numbers, NaN / undefined are empty
const field = (v) => {
  let s = v == null || (typeof v === 'number' && !Number.isFinite(v)) ? '' : String(v);
  if (typeof v !== 'number' && /^[=+\-@\t]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
// RFC 4180 text with a UTF-8 BOM (Excel); columns { key, title, m? }, m = metres with 2 decimals
export function toCsv(columns, rows) {
  const line = (cells) => cells.map(field).join(',');
  return (
    BOM +
    [
      line(columns.map((c) => t(c.title))),
      ...rows.map((r) =>
        line(
          columns.map((c) =>
            c.m && typeof r[c.key] === 'number' ? r[c.key].toFixed(2) : r[c.key],
          ),
        ),
      ),
    ].join('\r\n') +
    '\r\n'
  );
}
