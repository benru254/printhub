// Staff log in and get a token. Every staff request sends: Authorization: Bearer <token>
// The staff row is re-read on every request, so a deactivated account stops working at once.
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { get } from '../db.js';
import { unauthorized, forbidden } from '../lib/errors.js';

const TOKEN_HOURS = 12;

export function signToken(staff) {
  return jwt.sign({ sub: staff.id, role: staff.role, kind: 'staff' }, config.jwtSecret, { expiresIn: `${TOKEN_HOURS}h` });
}

// Customers have no password. With its first order a phone gets an ACCOUNT: a random id that
// belongs to that phone. This token only opens the orders of that account. It is never tied
// to a phone number, because anyone can type someone else's number. It can never be used as staff.
const CUSTOMER_DAYS = 365;

// v = the version of the account: it goes up when the PIN is reset, so old phones are logged out.
export function signAccountToken(account, v = 0) {
  return jwt.sign({ sub: account, kind: 'account', v }, config.jwtSecret, { expiresIn: `${CUSTOMER_DAYS}d` });
}

function bearer(req) {
  const header = req.get('authorization') || '';
  return header.startsWith('Bearer ') ? header.slice(7) : null;
}

// For addresses customers and staff both use: notes who is asking, never refuses.
//   req.staff   = a logged-in staff member      req.account = the account of a customer's phone
export async function whoIsAsking(req, _res, next) {
  try {
    const token = bearer(req);
    if (token) {
      const payload = jwt.verify(token, config.jwtSecret);
      if (payload.kind === 'account') {
        const known = await get('SELECT token_version FROM accounts WHERE id = $1', [String(payload.sub)]);
        if (!known || known.token_version === (payload.v || 0)) req.account = String(payload.sub);
      }
      else if (payload.kind === 'staff') {
        const staff = await get('SELECT id, name, username, role, active FROM staff WHERE id = $1', [payload.sub]);
        if (staff && staff.active) req.staff = staff;
      }
    }
  } catch {
    // not logged in: carry on as a new customer
  }
  next();
}

export async function requireStaff(req, _res, next) {
  try {
    const token = bearer(req);
    if (!token) throw unauthorized();
    let payload;
    try {
      payload = jwt.verify(token, config.jwtSecret);
    } catch {
      throw unauthorized('Your login has expired. Please log in again.');
    }
    if (payload.kind !== 'staff') throw unauthorized(); // a customer's token is never a staff login
    const staff = await get('SELECT id, name, username, role, active FROM staff WHERE id = $1', [payload.sub]);
    if (!staff || !staff.active) throw unauthorized('This account is not active.');
    req.staff = staff;
    next();
  } catch (e) {
    next(e);
  }
}

export function requireAdmin(req, _res, next) {
  if (!req.staff || req.staff.role !== 'admin') return next(forbidden('Only an admin can do this.'));
  next();
}
