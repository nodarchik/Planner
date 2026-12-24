// Notes pinned in the plan (items of type "pin"): ids, rows for the Notes list and its CSV. Pure data, also used in Node.
import { roomAt, roomNear } from './rooms.js';
import { roomLabel } from './lists.js';
import { msg, t } from '../i18n.js';

export const MAX_TEXT = 500,
  MAX_PHOTOS = 6;
export const COLUMNS = [
  { key: 'n', title: msg('Number') },
  { key: 'roomName', title: msg('Room') },
  { key: 'text', title: msg('Note') },
  { key: 'doneText', title: msg('Done') },
  { key: 'photoCount', title: msg('Photos') },
  { key: 'x', title: msg('X (m)'), m: true },
  { key: 'y', title: msg('Y (m)'), m: true },
];
const NUM = /^pin-(\d+)$/;
// a synced value that is not an array counts as no photos
export const photosOf = (p) => (Array.isArray(p.photos) ? p.photos : []);
export const isPin = (it) => it.type === 'pin';
export const pins = (plan) => plan.items.filter(isPin);
// the number shown on the pin: from the id (pin-3 -> 3), so it stays when another note is deleted
export const pinNumber = (id) => (NUM.test(id) ? +id.slice(4) : null);
export const nextPinId = (plan) =>
  'pin-' + (Math.max(0, ...plan.items.map((i) => pinNumber(i.id) || 0)) + 1);
export const pinRoom = (plan, p) =>
  roomAt(plan, p.pos[0], p.pos[1]) || roomNear(plan, p.pos[0], p.pos[1]) || 'other';
const r2 = (v) => Math.round(v * 100) / 100;

// one row per note, grouped by room (plan room order, then other), by number inside a room
export function notesRows(plan, { openOnly = false } = {}) {
  const order = [...plan.rooms.map((r) => r.id), ...(plan.balconies || []).map((b) => b.id)],
    rank = (r) => (order.includes(r) ? order.indexOf(r) : order.length);
  return pins(plan)
    .filter((p) => Array.isArray(p.pos) && !(openOnly && p.done))
    .map((p) => {
      const room = pinRoom(plan, p);
      return {
        id: p.id,
        n: pinNumber(p.id) ?? '',
        room,
        roomName: roomLabel(plan, room),
        text: p.text || '',
        done: !!p.done,
        doneText: p.done ? t('yes') : t('no'),
        photos: photosOf(p),
        photoCount: photosOf(p).length,
        x: r2(p.pos[0]),
        y: r2(p.pos[1]),
        h: p.h ?? 1.2,
      };
    })
    .sort((a, b) => rank(a.room) - rank(b.room) || (a.n || 0) - (b.n || 0));
}
