// Budget rows and totals for the Lists mode: item prices, shop prices of products, per-room sums. Pure data, also used in Node.
import { itemRooms } from './rooms.js';
import { productLabel } from './products.js';
import { roomLabel } from './lists.js';
import { itemName, msg, roomName, t } from '../i18n.js';

export const BUDGET_COLUMNS = [
  { key: 'room', title: msg('Room') },
  { key: 'label', title: msg('Item') },
  { key: 'shop', title: msg('Shop') },
  { key: 'unit', title: msg('Unit price (GEL)') },
  { key: 'qty', title: msg('Qty') },
  { key: 'total', title: msg('Total (GEL)') },
  { key: 'bought', title: msg('Bought') },
];

const r2 = (v) => Math.round(v * 100) / 100,
  num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
// "1,200" or "49.50": no decimals when whole
export const money = (v) =>
  v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

// products: Map id -> catalog record; rows grouped by room in plan order, unpriced items included when they have a label
export function budgetRows(plan, products) {
  const rooms = itemRooms(plan),
    order = [...plan.rooms.map((r) => roomName(plan.meta, r)), t('Other')],
    rows = [];
  for (const it of plan.items) {
    const own = num(it.price),
      p = it.type === 'product' ? products?.get(it.product) : null,
      shopPrice = p ? num(p.salePrice ?? p.price) : null,
      label = it.label || productLabel(it);
    const unit = own ?? shopPrice;
    if (unit == null && !label) continue;
    const qty = Number.isInteger(it.qty) && it.qty >= 1 ? it.qty : 1;
    rows.push({
      id: it.id,
      room: roomLabel(plan, rooms.get(it.id)?.room),
      label: label ? itemName(plan.meta, label) : it.id,
      shop: it.shop || '',
      unit,
      qty,
      total: unit == null ? null : r2(unit * qty),
      source: own != null ? 'item' : shopPrice != null ? 'shop' : null,
      bought: it.bought === true,
    });
  }
  const at = (r) => {
    const i = order.indexOf(r.room);
    return i < 0 ? order.length : i;
  };
  return rows
    .map((r, i) => [r, i])
    .sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1])
    .map((a) => a[0]);
}

export function budgetTotals(rows) {
  const byRoom = {};
  let total = 0,
    bought = 0,
    missing = 0;
  for (const r of rows) {
    if (r.total == null) {
      missing++;
      byRoom[r.room] ??= 0;
      continue;
    }
    byRoom[r.room] = r2((byRoom[r.room] || 0) + r.total);
    total += r.total;
    if (r.bought) bought += r.total;
  }
  return { byRoom, total: r2(total), bought: r2(bought), toBuy: r2(total - bought), missing };
}

// rows as the CSV takes them: bought as yes / no
export const budgetCsvRows = (rows) =>
  rows.map((r) => ({ ...r, bought: r.bought ? t('yes') : t('no') }));
