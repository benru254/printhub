import * as customers from './customers.service.js';
import { accountOfCustomer } from '../accounts/accounts.service.js';

export async function list(req, res) {
  res.json({ customers: await customers.listCustomers({ q: req.query.q, limit: req.query.limit, filter: req.query.filter }) });
}

export async function detail(req, res) {
  const customer = await customers.getCustomer(Number(req.params.id));
  res.json({ customer: { ...customer, account: await accountOfCustomer(customer.phone) } });
}
