// CUSTOMER ACCOUNTS: name + phone number + a 4-digit PIN, to see past work on any phone.
//
// Before a PIN, a phone has a nameless account (orders.account, a random id) that only that
// phone can open. Choosing a PIN gives that same account a row here, so the orders stay.
//
// What a PIN does NOT prove: that the phone number is really theirs (that would need an SMS).
// So an account only holds the orders it made itself, and the orders staff typed in at the
// counter join it only after the shop has spoken to the customer ("verified").
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { get, run, transaction } from '../../db.js';
import { badRequest, notFound, HttpError } from '../../lib/errors.js';
import { normalizePhone } from '../../lib/phone.js';
import { clock } from '../../lib/clock.js';
import { config } from '../../config.js';
import { signAccountToken } from '../../middleware/auth.js';
import { cleanCustomerInput } from '../customers/customers.service.js';
import { pinProblem } from '../../../../tools/imposition/digital-printer/engine/core/pin.js';

const ROUNDS = config.testing ? 4 : 11;
const NOBODY = bcrypt.hashSync(crypto.randomUUID(), ROUNDS); // compared when there is no account: the answer takes as long
const RESET_HOURS = 24;

// 5 wrong PINs: wait 15 minutes. From the 10th on: a day for every wrong one. A 4-digit PIN then
// takes many years to guess. The shop can always reset it after a call.
const LOCK_SHORT_MIN = 15;
const LOCK_LONG_MIN = 24 * 60;

const wrong = () => new HttpError(401, 'Wrong phone number or PIN.');

function lockedError(until) {
  const min = Math.max(1, Math.ceil((new Date(until) - clock.now()) / 60000));
  return new HttpError(429, `Too many wrong tries. Try again in ${min < 90 ? `${min} minutes` : `${Math.round(min / 60)} hours`}, or call the shop to reset your PIN.`);
}

// Checks a secret (the PIN, or the shop's reset code). The try is counted, and the lock is set,
// in ONE step BEFORE the secret is compared: a hundred guesses at the same moment are still a
// hundred tries. A right answer sets it back to zero.
async function check(row, column, secret) {
  if (!row || !row[column]) {
    await bcrypt.compare(String(secret), NOBODY);
    throw wrong();
  }
  const now = clock.now();
  const later = (min) => new Date(now.getTime() + min * 60000);
  const turn = await get(
    `UPDATE accounts SET failed = failed + 1,
            locked_until = CASE WHEN failed + 1 >= 10 THEN $3::timestamptz WHEN failed + 1 = 5 THEN $4::timestamptz ELSE NULL END
      WHERE id = $1 AND (locked_until IS NULL OR locked_until <= $2) RETURNING failed`,
    [row.id, now, later(LOCK_LONG_MIN), later(LOCK_SHORT_MIN)]
  );
  if (!turn) {
    const fresh = await get('SELECT locked_until FROM accounts WHERE id = $1', [row.id]);
    throw lockedError((fresh && fresh.locked_until) || now);
  }
  if (!(await bcrypt.compare(String(secret), row[column]))) throw wrong();
  await run('UPDATE accounts SET failed = 0, locked_until = NULL WHERE id = $1', [row.id]);
}

const byPhone = (phone) => get('SELECT * FROM accounts WHERE phone = $1', [phone]);

// Orders this phone made before it logged in move into the account, unless they belong to
// another account that has its own PIN.
async function bringOrders(db, from, to) {
  if (!from || from === to) return;
  if (await db.get('SELECT 1 FROM accounts WHERE id = $1', [from])) return;
  await db.run('UPDATE orders SET account = $1 WHERE account = $2', [to, from]);
}

// Choose a PIN. account = the nameless account of this phone (its token), or null.
export async function createAccount(body, account) {
  const who = cleanCustomerInput(body);
  const problem = pinProblem(body.pin, who.phone);
  if (problem) throw badRequest(problem);
  const hash = await bcrypt.hash(String(body.pin), ROUNDS);
  return transaction(async (tx) => {
    const taken = await tx.get('SELECT id FROM accounts WHERE phone = $1', [who.phone]);
    if (taken) throw new HttpError(409, 'This phone number already has an account. Log in with its PIN, or call the shop to reset it.', { needs: 'login' });
    if (account && (await tx.get('SELECT 1 FROM accounts WHERE id = $1', [account]))) throw badRequest('This phone is already logged in to an account.');
    const row = await tx.get(
      `INSERT INTO accounts (id, name, phone, pin_hash) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING *`,
      [account || crypto.randomUUID(), who.name, who.phone, hash]
    );
    if (!row) throw new HttpError(409, 'This phone number already has an account. Log in with its PIN, or call the shop to reset it.', { needs: 'login' });
    return { customerToken: signAccountToken(row.id, row.token_version) };
  });
}

export async function login({ phone, pin }, account) {
  const row = await byPhone(normalizePhone(phone) || '');
  await check(row, 'pin_hash', pin);
  await transaction((tx) => bringOrders(tx, account, row.id));
  return { account: row.id, customerToken: signAccountToken(row.id, row.token_version) };
}

// A new PIN with the code the shop gave on the phone. Every other phone is logged out.
export async function resetPin({ phone, code, pin }, account) {
  const p = normalizePhone(phone) || '';
  const problem = pinProblem(pin, p);
  if (problem) throw badRequest(problem);
  const row = await byPhone(p);
  if (row && row.reset_until && new Date(row.reset_until) <= clock.now()) throw badRequest('That code is too old. Ask the shop for a new one.');
  try {
    await check(row, 'reset_hash', String(code || '').replace(/\D/g, ''));
  } catch (e) {
    if (e.status === 401) throw new HttpError(401, 'Wrong phone number or code.');
    throw e;
  }
  const hash = await bcrypt.hash(String(pin), ROUNDS);
  return transaction(async (tx) => {
    const now = await tx.get(
      `UPDATE accounts SET pin_hash = $1, reset_hash = NULL, reset_until = NULL, failed = 0, locked_until = NULL, token_version = token_version + 1, updated_at = now()
        WHERE id = $2 AND reset_hash IS NOT NULL RETURNING *`,
      [hash, row.id]
    );
    if (!now) throw badRequest('That code has been used. Ask the shop for a new one.');
    await bringOrders(tx, account, now.id);
    return { account: now.id, customerToken: signAccountToken(now.id, now.token_version) };
  });
}

// ---------- the shop ----------

const view = (a) => (a ? { exists: true, name: a.name, verified: a.verified, since: a.created_at, locked: !!a.locked_until && new Date(a.locked_until) > clock.now(), resetWaiting: !!a.reset_until && new Date(a.reset_until) > clock.now() } : { exists: false });

export const accountOfCustomer = async (phone) => view(await byPhone(phone));

async function customerAccount(db, customerId) {
  const c = await db.get('SELECT id, name, phone FROM customers WHERE id = $1', [customerId]);
  if (!c) throw notFound('Customer not found.');
  const a = await db.get('SELECT * FROM accounts WHERE phone = $1 FOR UPDATE', [c.phone]);
  if (!a) throw badRequest('This customer has no account yet. They make one on their phone: My orders → Choose a PIN.');
  return { c, a };
}

// The shop has spoken to the customer on this number: orders typed in at the counter join the account.
async function verify(tx, c, a, staffId) {
  await tx.run('UPDATE accounts SET verified = TRUE, updated_at = now() WHERE id = $1', [a.id]);
  await tx.run(
    `UPDATE orders SET account = $1 WHERE customer_id = $2 AND source = 'counter' AND account IS DISTINCT FROM $1
        AND NOT EXISTS (SELECT 1 FROM accounts x WHERE x.id = orders.account)`,
    [a.id, c.id]
  );
  await tx.run(`INSERT INTO staff_events (staff_id, kind, data) VALUES ($1, 'account', $2)`, [staffId, { action: 'verified', customerId: c.id }]);
}

export function confirmAccount(staffId, customerId) {
  return transaction(async (tx) => {
    const { c, a } = await customerAccount(tx, customerId);
    await verify(tx, c, a, staffId);
    return view(await tx.get('SELECT * FROM accounts WHERE id = $1', [a.id]));
  });
}

// A code of 6 numbers to read out to the customer. It works once, for a day.
export function startReset(staffId, customerId) {
  return transaction(async (tx) => {
    const { c, a } = await customerAccount(tx, customerId);
    const code = String(crypto.randomInt(100000, 1000000));
    await tx.run('UPDATE accounts SET reset_hash = $1, reset_until = $2, failed = 0, locked_until = NULL, updated_at = now() WHERE id = $3',
      [await bcrypt.hash(code, ROUNDS), new Date(clock.now().getTime() + RESET_HOURS * 3600000), a.id]);
    await verify(tx, c, a, staffId); // they called this customer on this number
    await tx.run(`INSERT INTO staff_events (staff_id, kind, data) VALUES ($1, 'account', $2)`, [staffId, { action: 'reset code', customerId: c.id }]);
    return { code, hours: RESET_HOURS, account: view(await tx.get('SELECT * FROM accounts WHERE id = $1', [a.id])) };
  });
}

// For a new counter order: the account of this customer, when the shop knows it is really theirs.
export async function verifiedAccount(db, phone) {
  const a = await db.get('SELECT id FROM accounts WHERE phone = $1 AND verified', [phone]);
  return a ? a.id : null;
}
