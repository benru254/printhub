// The shop knows customers by phone number: the same number is the same customer.
// (What a customer's own phone may see is decided by the account of the order, not by the number.)
import { all, get } from '../../db.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { normalizePhone } from '../../lib/phone.js';
import { DUE_SQL } from '../money/money.service.js';

export function cleanCustomerInput({ name, phone }) {
  const n = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (n.length < 2) throw badRequest('Please enter your name.');
  const p = normalizePhone(phone);
  if (!p) throw badRequest('Please enter a valid phone number, e.g. 0712 345 678.');
  return { name: n, phone: p };
}

// db = the transaction helper (or the plain db helpers).
// rename: only when we know it is them (staff typed it, or a phone that ordered for this number before).
export async function findOrCreateCustomer(db, { name, phone }, { rename = false } = {}) {
  return db.get(
    `INSERT INTO customers (name, phone) VALUES ($1, $2)
     ON CONFLICT (phone) DO UPDATE SET name = CASE WHEN $3 THEN EXCLUDED.name ELSE customers.name END, updated_at = now()
     RETURNING *`,
    [name, phone, rename]
  );
}

// Every figure comes from the same per-order sum (DUE_SQL), so this list, the customer's page
// and the till always agree.
const MONEY_SQL = `
  SELECT customer_id, sum(greatest(due, 0))::float8 / 100 AS owes, sum(greatest(-due, 0))::float8 / 100 AS give_back, sum(paid)::float8 / 100 AS paid
    FROM (${DUE_SQL}) d GROUP BY customer_id`;
const MONEY_COLUMNS = `coalesce(m.owes, 0) AS "owes", coalesce(m.give_back, 0) AS "giveBack", coalesce(m.paid, 0) AS "paid"`;

// "Quiet" = 2 or more orders, none in the last 45 days: worth a "time to restock?" message.
const QUIET_SQL = `(coalesce(h.orders, 0) >= 2 AND h.last_at < now() - interval '45 days')`;

// filter: 'all' | 'owing' (money still to pay or to give back) | 'quiet'.
// The filter runs in the database, before the limit, so nobody is missed.
export async function listCustomers({ q = '', limit = 100, filter = 'all' } = {}) {
  const like = `%${String(q).trim()}%`;
  const only = { owing: 'AND (m.owes > 0 OR m.give_back > 0)', quiet: `AND ${QUIET_SQL}` }[filter] || '';
  return all(
    `SELECT c.id, c.name, c.phone, c.created_at AS "createdAt",
            coalesce(h.orders, 0) AS orders, h.last_at AS "lastOrderAt", ${MONEY_COLUMNS}, coalesce(${QUIET_SQL}, FALSE) AS quiet
       FROM customers c
       LEFT JOIN (SELECT customer_id, count(*)::int AS orders, max(created_at) AS last_at
                    FROM orders WHERE status <> 'cancelled' GROUP BY customer_id) h ON h.customer_id = c.id
       LEFT JOIN (${MONEY_SQL}) m ON m.customer_id = c.id
      WHERE ($1 = '%%' OR c.name ILIKE $1 OR c.phone ILIKE $1) ${only}
      ORDER BY h.last_at DESC NULLS LAST, c.id DESC
      LIMIT $2`,
    [like, Math.min(500, Number(limit) || (filter === 'all' ? 100 : 500))]
  );
}

export async function getCustomer(id) {
  const c = await get(`SELECT c.id, c.name, c.phone, c.created_at AS "createdAt", ${MONEY_COLUMNS} FROM customers c LEFT JOIN (${MONEY_SQL}) m ON m.customer_id = c.id WHERE c.id = $1`, [id]);
  if (!c) throw notFound('Customer not found.');
  const orders = await all(
    `SELECT o.id, o.code, o.tool, o.title, o.status, o.quantity, o.created_at AS "createdAt", o.summary->>'detail' AS detail,
            (SELECT coalesce(sum(amount_cents), 0) FROM order_ledger l WHERE l.order_id = o.id AND l.kind = 'charge')::float8 / 100 AS "total",
            (SELECT coalesce(sum(CASE kind WHEN 'payment' THEN amount_cents WHEN 'refund' THEN -amount_cents ELSE 0 END), 0)
               FROM order_ledger l WHERE l.order_id = o.id)::float8 / 100 AS "paid"
       FROM orders o WHERE o.customer_id = $1 ORDER BY o.created_at DESC`,
    [id]
  );
  return { ...c, orders };
}
