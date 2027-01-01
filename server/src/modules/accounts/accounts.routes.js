import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireStaff, whoIsAsking } from '../../middleware/auth.js';
import { config } from '../../config.js';
import * as accounts from './accounts.service.js';
import { accountOrders, loginWithCode } from '../orders/orders.service.js';

// On top of the lock on each account: one address cannot try many accounts.
const tryLimit = rateLimit({
  windowMs: 60 * 60 * 1000, limit: config.testing ? 2000 : 40, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Too many tries from here. Wait an hour, or call the shop.' },
});

export const accountRoutes = Router();

// { name, phone, pin }: this phone's orders get a PIN.
accountRoutes.post('/me/account', whoIsAsking, tryLimit, async (req, res) => {
  const made = await accounts.createAccount(req.body || {}, req.account || null);
  res.status(201).json(made);
});

// { phone, pin }, or { phone, code } with an order code while the account has no PIN yet.
accountRoutes.post('/me/login', whoIsAsking, tryLimit, async (req, res) => {
  const body = req.body || {};
  if (body.pin === undefined) return res.json(await loginWithCode(body));
  const { account, customerToken } = await accounts.login(body, req.account || null);
  return res.json({ customerToken, ...(await accountOrders(account)) });
});

// { phone, code, pin }: a new PIN with the code from the shop.
accountRoutes.post('/me/reset', whoIsAsking, tryLimit, async (req, res) => {
  const { account, customerToken } = await accounts.resetPin(req.body || {}, req.account || null);
  res.json({ customerToken, ...(await accountOrders(account)) });
});

accountRoutes.post('/customers/:id/account/confirm', requireStaff, async (req, res) => {
  res.json({ account: await accounts.confirmAccount(req.staff.id, Number(req.params.id)) });
});
accountRoutes.post('/customers/:id/account/reset', requireStaff, async (req, res) => {
  res.status(201).json(await accounts.startReset(req.staff.id, Number(req.params.id)));
});
