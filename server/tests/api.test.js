// API tests. Run: npm test
// With no TEST_DATABASE_URL they use the built-in database, in memory (nothing to set up).
// With TEST_DATABASE_URL=postgres://... they use that database: every run WIPES it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
const { config } = await import('../src/config.js');
const { pool } = await import('../src/db.js');
const { migrate } = await import('../src/schema.js');
const { createApp } = await import('../src/app.js');
const { clock } = await import('../src/lib/clock.js');
const { normalizePhone } = await import('../src/lib/phone.js');
const { cleanOrderCode } = await import('../src/lib/codes.js');
const fs = await import('node:fs/promises');

let server;
let base;
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

async function call(method, path, { token, json, form } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  let body;
  if (json) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) {
    body = form;
  }
  const res = await fetch(base + path, { method, headers, body });
  const type = res.headers.get('content-type') || '';
  return { status: res.status, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()), res };
}

function orderForm(fields = {}, file = PDF, name = 'cards.pdf') {
  const f = new FormData();
  const all = { name: 'Amina W', phone: '0712 345 678', tool: 'cards', title: 'Business cards', quantity: '200', notes: 'Matt please', recipe: JSON.stringify({ base: { sheet: 'SRA3' } }), summary: JSON.stringify({ perSheet: 21 }), ...fields };
  for (const [k, v] of Object.entries(all)) f.append(k, v);
  if (file) f.append('file', new Blob([file]), name);
  return f;
}

before(async () => {
  // Safety: never wipe the real shop database. (The built-in test database lives in memory only.)
  if (config.databaseUrl !== 'memory') {
    const { db } = (await pool.query('SELECT current_database() AS db')).rows[0];
    if (!/test/i.test(db) || process.env.TEST_DATABASE_URL === process.env.DATABASE_URL) {
      throw new Error(`Refusing to run tests on database "${db}". TEST_DATABASE_URL must point to a separate database with "test" in its name.`);
    }
  }
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate();
  await fs.rm(config.uploadDir, { recursive: true, force: true });
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  server.close();
  await pool.end();
  await fs.rm(config.uploadDir, { recursive: true, force: true });
});

test('phone numbers are stored in one form', () => {
  assert.equal(normalizePhone('0712 345 678'), '+254712345678');
  assert.equal(normalizePhone('712345678'), '+254712345678');
  assert.equal(normalizePhone('254712345678'), '+254712345678');
  assert.equal(normalizePhone('+44 7700 900123'), '+447700900123');
  assert.equal(normalizePhone('12'), null);
  assert.equal(cleanOrderCode('ph 7k4qx2'), 'PH-7K4QX2');
});

let admin;
let operator;
let orderCode;
let orderId;

test('first admin: setup works once, then is closed', async () => {
  assert.equal((await call('GET', '/setup')).body.needed, true);
  const weak = await call('POST', '/setup', { json: { name: 'Reuben', username: 'reuben', password: 'short', setupCode: 'setup-test' } });
  assert.equal(weak.status, 400);
  // A stranger who finds the address first does not have the code from the PrintHub window.
  assert.equal((await call('POST', '/setup', { json: { name: 'Thief', username: 'thief', password: 'secret-pass-1' } })).status, 403);
  assert.equal((await call('POST', '/setup', { json: { name: 'Thief', username: 'thief', password: 'secret-pass-1', setupCode: '12345678' } })).status, 403);
  assert.equal((await call('GET', '/setup')).body.needed, true);
  const ok = await call('POST', '/setup', { json: { name: 'Reuben', username: 'Reuben', password: 'secret-pass-1', setupCode: ' setup-test ' } });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.staff.role, 'admin');
  assert.equal(ok.body.staff.username, 'reuben');
  admin = ok.body.token;
  const again = await call('POST', '/setup', { json: { name: 'X', username: 'xx1', password: 'secret-pass-1' } });
  assert.equal(again.status, 403);
});

test('login, wrong password, me', async () => {
  assert.equal((await call('POST', '/auth/login', { json: { username: 'reuben', password: 'nope-nope' } })).status, 401);
  const ok = await call('POST', '/auth/login', { json: { username: 'REUBEN', password: 'secret-pass-1' } });
  assert.equal(ok.status, 200);
  assert.equal((await call('GET', '/auth/me', { token: ok.body.token })).body.staff.name, 'Reuben');
  assert.equal((await call('GET', '/auth/me')).status, 401);
});

test('admin adds an operator; operators cannot manage staff', async () => {
  const add = await call('POST', '/staff', { token: admin, json: { name: 'Kevin', username: 'kevin', password: 'kevin-pass-1' } });
  assert.equal(add.status, 201);
  assert.equal(add.body.staff.role, 'operator');
  operator = (await call('POST', '/auth/login', { json: { username: 'kevin', password: 'kevin-pass-1' } })).body.token;
  assert.equal((await call('GET', '/staff', { token: operator })).status, 403);
  const dup = await call('POST', '/staff', { token: admin, json: { name: 'K2', username: 'kevin', password: 'kevin-pass-1' } });
  assert.equal(dup.status, 400);
});

test('the last admin cannot be switched off', async () => {
  const me = (await call('GET', '/auth/me', { token: admin })).body.staff;
  const r = await call('PATCH', `/staff/${me.id}`, { token: admin, json: { active: false } });
  assert.equal(r.status, 400);
});

test('customer sends an order with a file (no password)', async () => {
  const r = await call('POST', '/orders', { form: orderForm() });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.match(r.body.code, /^PH-[2-9A-Z]{6}$/);
  orderCode = r.body.code;
});

test('bad orders are refused and their files are not kept', async () => {
  assert.equal((await call('POST', '/orders', { form: orderForm({ phone: '12' }) })).status, 400);
  assert.equal((await call('POST', '/orders', { form: orderForm({}, null) })).status, 400);
  const exe = await call('POST', '/orders', { form: orderForm({}, Buffer.from('MZ not a pdf'), 'virus.pdf') });
  assert.equal(exe.status, 400);
  assert.match(exe.body.error, /PDF, PNG or JPG/);
  // Only the one good file is in the upload folder.
  const files = [];
  async function walk(dir) {
    for (const e of await fs.readdir(dir, { withFileTypes: true })) {
      if (e.isDirectory()) await walk(`${dir}/${e.name}`);
      else files.push(e.name);
    }
  }
  await walk(config.uploadDir);
  assert.equal(files.length, 1);
  assert.match(files[0], /\.pdf$/);
});

test('tracking needs the code and the same phone', async () => {
  const ok = await call('GET', `/orders/track/${orderCode.toLowerCase()}?phone=${encodeURIComponent('+254712345678')}`);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.order.status, 'new');
  assert.equal(ok.body.order.events.length, 1);
  assert.equal((await call('GET', `/orders/track/${orderCode}?phone=0700000000`)).status, 404);
});

test('staff see the order with customer, recipe and file', async () => {
  assert.equal((await call('GET', '/orders')).status, 401);
  const list = await call('GET', '/orders', { token: operator });
  assert.equal(list.body.orders.length, 1);
  assert.equal(list.body.counts.new, 1);
  orderId = list.body.orders[0].id;
  const d = await call('GET', `/orders/${orderId}`, { token: operator });
  assert.equal(d.body.order.customerName, 'Amina W');
  assert.equal(d.body.order.customerPhone, '+254712345678');
  assert.equal(d.body.order.recipe.base.sheet, 'SRA3');
  assert.equal(d.body.order.files.length, 1);
  assert.equal(d.body.order.files[0].kind, 'original');
  const file = await call('GET', `/orders/${orderId}/files/${d.body.order.files[0].id}`, { token: operator });
  assert.equal(file.status, 200);
  assert.ok(file.body.equals(PDF));
});

test('status changes, messages and notes are recorded with who did them', async () => {
  const needs = await call('PATCH', `/orders/${orderId}`, { token: operator, json: { status: 'needs_customer' } });
  assert.equal(needs.status, 400); // must say what is needed
  const r = await call('PATCH', `/orders/${orderId}`, { token: operator, json: { status: 'needs_customer', message: 'Please send the logo in higher quality.' } });
  assert.equal(r.body.order.status, 'needs_customer');
  await call('POST', `/orders/${orderId}/notes`, { token: operator, json: { text: 'Customer called, sending tomorrow' } });
  const d = (await call('GET', `/orders/${orderId}`, { token: admin })).body.order;
  const status = d.events.find((e) => e.kind === 'status');
  assert.equal(status.staffName, 'Kevin');
  assert.equal(d.events.find((e) => e.kind === 'note').public, false);
  // The customer sees the message, not the staff note.
  const t = (await call('GET', `/orders/track/${orderCode}?phone=0712345678`)).body.order;
  assert.equal(t.status, 'needs_customer');
  assert.ok(t.events.some((e) => e.message === 'Please send the logo in higher quality.'));
  assert.ok(!JSON.stringify(t).includes('sending tomorrow'));
});

test('operator adds a fixed file', async () => {
  const f = new FormData();
  f.append('kind', 'operator');
  f.append('file', new Blob([PDF]), 'fixed.pdf');
  const r = await call('POST', `/orders/${orderId}/files`, { token: operator, form: f });
  assert.equal(r.status, 201);
  assert.equal(r.body.order.files.length, 2);
  assert.ok(r.body.order.events.some((e) => e.kind === 'file'));
});

test('a deactivated account stops working at once', async () => {
  const staff = (await call('GET', '/staff', { token: admin })).body.staff;
  const kevin = staff.find((s) => s.username === 'kevin');
  await call('PATCH', `/staff/${kevin.id}`, { token: admin, json: { active: false } });
  assert.equal((await call('GET', '/orders', { token: operator })).status, 401);
});

// ---------- Part 9: shop settings, prices, money ledger ----------

const SPEC = { groups: [{ label: 'Printing', sheets: 5, sheetW: 320, sheetH: 450, sides: 1 }], cut: 'guillotine' };
let paidOrderId;
let paidCode;

test('shop: anyone reads it, only the admin changes it', async () => {
  const pub = await call('GET', '/shop');
  assert.equal(pub.status, 200);
  assert.equal(pub.body.priceList.example, true);
  assert.equal((await call('PUT', '/shop', { json: { shop: { name: 'X' } } })).status, 401);
  const bad = await call('PUT', '/shop', { token: admin, json: { priceList: { papers: [] } } });
  assert.equal(bad.status, 400);
  const list = { ...pub.body.priceList, minOrder: 300, papers: pub.body.priceList.papers.map((p) => (p.id === 'card300' ? { ...p, priceA3: 40 } : p)) };
  const ok = await call('PUT', '/shop', { token: admin, json: { shop: { name: 'Dispatch Print', whatsapp: '0712 000 111', turnaroundDays: 1 }, priceList: list } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.shop.whatsapp, '+254712000111');
  assert.equal(ok.body.priceList.example, false);
  assert.equal(ok.body.priceList.minOrder, 300);
});

test('the server prices the order from its own price list', async () => {
  const key = 'test-key-0123456789abcdef';
  const form = () => orderForm({ phone: '0733 111 222', name: 'Brian O', priceSpec: JSON.stringify(SPEC), priceOptions: JSON.stringify({ paper: 'card300', colour: true, laminate: 'none', total: 1 }), clientKey: key });
  const r = await call('POST', '/orders', { form: form() });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  // 5 SRA3 sheets x (40 paper + 20 print) = 300 + cutting 100 = 400
  assert.equal(r.body.estimate.total, 400);
  paidCode = r.body.code;
  // Same key again (double tap): same order, no second one.
  const again = await call('POST', '/orders', { form: form() });
  assert.equal(again.status, 200);
  assert.equal(again.body.code, paidCode);
  const list = await call('GET', '/orders?q=Brian', { token: admin });
  assert.equal(list.body.orders.length, 1);
  paidOrderId = list.body.orders[0].id;
  assert.equal(list.body.orders[0].total, 400);
  assert.equal(list.body.orders[0].paid, 0);
});

test('money is a ledger: price change, payments, refund, balance', async () => {
  const price = await call('PUT', `/orders/${paidOrderId}/price`, { token: admin, json: { amount: 600, note: 'Added matt lamination' } });
  assert.equal(price.body.order.money.total, 600);
  assert.equal(price.body.order.money.entries.length, 2); // estimate + the difference
  assert.equal(price.body.order.money.entries[1].amount, 200);

  const noCode = await call('POST', `/orders/${paidOrderId}/payments`, { token: admin, json: { amount: 300, method: 'mpesa' } });
  assert.equal(noCode.status, 400);
  const pay = await call('POST', `/orders/${paidOrderId}/payments`, { token: admin, json: { amount: 300, method: 'mpesa', reference: 'tka1b2c3d4' } });
  assert.equal(pay.status, 201, JSON.stringify(pay.body));
  assert.equal(pay.body.order.money.paid, 300);
  assert.equal(pay.body.order.money.balance, 300);
  // The same M-Pesa code cannot be used twice.
  const dup = await call('POST', `/orders/${orderId}/payments`, { token: admin, json: { amount: 50, method: 'mpesa', reference: 'TKA1B2C3D4' } });
  assert.equal(dup.status, 400);
  assert.match(dup.body.error, new RegExp(paidCode));

  await call('POST', `/orders/${paidOrderId}/payments`, { token: admin, json: { amount: 300, method: 'cash' } });
  const tooMuch = await call('POST', `/orders/${paidOrderId}/payments`, { token: admin, json: { kind: 'refund', amount: 700, method: 'cash' } });
  assert.equal(tooMuch.status, 400);
  const refund = await call('POST', `/orders/${paidOrderId}/payments`, { token: admin, json: { kind: 'refund', amount: 100, method: 'cash' } });
  assert.equal(refund.body.order.money.paid, 500);
  assert.equal(refund.body.order.money.balance, 100);

  // The customer sees price, paid and balance, but not the ledger notes.
  const t = (await call('GET', `/orders/track/${paidCode}?phone=0733111222`)).body.order;
  assert.deepEqual(t.money, { total: 600, paid: 500, balance: 100, depositDue: 0 });
  assert.ok(t.events.some((e) => e.kind === 'payment' && e.amount === 300));

  const sum = (await call('GET', '/money/summary', { token: admin })).body.summary;
  assert.equal(sum.received, 600);
  assert.equal(sum.refunded, 100);
  assert.equal(sum.owedByCustomers, 100);
});

test('answers carry safety headers and are never cached', async () => {
  const r = await call('GET', '/health');
  assert.equal(r.res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.res.headers.get('cache-control'), 'no-store');
});

// ---------- Part 10: products, proofs, "I have paid", order again, counter orders ----------

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('not a real picture, only the right first bytes')]);
const CARDS = { id: 'business-cards', choice: { quantity: 100 } };

// A product order: who, which product, what was chosen. No price, no tool, no settings.
function productForm(product, fields = {}, file = PDF) {
  const f = new FormData();
  const all = { name: 'Wanjiru K', phone: '0722 555 666', product: JSON.stringify(product), ...fields };
  for (const [k, v] of Object.entries(all)) f.append(k, v);
  if (file) f.append('file', new Blob([file]), 'design.pdf');
  return f;
}

let cust; // { code, key, token, id }

test('shop: the catalogue is public, the admin edits it and the payment details', async () => {
  const pub = (await call('GET', '/shop')).body;
  assert.ok(pub.catalogue.products.length >= 10);
  assert.equal(pub.shop.pay.method, 'none');
  const bad = await call('PUT', '/shop', { token: admin, json: { catalogue: { products: [{ name: 'X', sizes: [] }] } } });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /size/);
  assert.equal((await call('PUT', '/shop', { token: operator, json: { catalogue: pub.catalogue } })).status, 401); // Kevin was switched off
  const noNumber = await call('PUT', '/shop', { token: admin, json: { shop: { ...pub.shop, pay: { method: 'till', number: '12' } } } });
  assert.equal(noNumber.status, 400);
  // Hide one product, set the till number and a 50% deposit.
  const catalogue = { products: pub.catalogue.products.map((p) => (p.id === 'certificates' ? { ...p, active: false } : p)) };
  const ok = await call('PUT', '/shop', { token: admin, json: { catalogue, shop: { ...pub.shop, address: 'Kimathi St, Nairobi', pay: { method: 'till', number: '5 123 456', name: 'Dispatch Print', depositPct: 50 } } } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.shop.pay.number, '5123456');
  assert.equal(ok.body.shop.name, 'Dispatch Print');
  assert.equal(ok.body.catalogue.products.find((p) => p.id === 'certificates').active, false);
});

test('a product order is priced, set up and dated by the server', async () => {
  // The phone tries to send its own price, tool and quantity: all ignored.
  const r = await call('POST', '/orders', { form: productForm(CARDS, { quantity: '1', tool: 'hack', title: 'Free cards', priceSpec: JSON.stringify(SPEC), notes: 'Call me first' }) });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  // 100 cards, 25 on an SRA3 = 4 sheets x (40 card + 2 x 20 colour) = 320, cutting 100 -> 420. Deposit 50% -> 210.
  assert.deepEqual(r.body.estimate, { total: 420, currency: 'KES', deposit: 210 });
  assert.ok(r.body.key.length >= 16 && r.body.customerToken && r.body.id === undefined);
  const due = new Date(r.body.dueAt);
  assert.ok(due.getDay() !== 0 && due.getTime() > Date.now() - 1000, 'ready on a day the shop is open');
  cust = { code: r.body.code, key: r.body.key, token: r.body.customerToken };

  const o = (await call('GET', '/orders?q=Wanjiru', { token: admin })).body.orders[0];
  cust.id = o.id;
  assert.deepEqual([o.title, o.quantity, o.tool, o.productId, o.source, o.artwork, o.total], ['Business cards', 100, 'cards', 'business-cards', 'web', 'upload', 420]);
  assert.match(o.summary.detail, /85 × 55 mm · Art card 300 gsm · colour · both sides/);
  const full = (await call('GET', `/orders/${o.id}`, { token: admin })).body.order;
  assert.deepEqual(full.recipe.base.size, { w: 85, h: 55 });
  assert.equal(full.recipe.base.copies, 100);
  assert.equal(full.money.depositDue, 210);
  assert.equal(full.files[0].kind, 'original');
});

test('no design yet: the shop designs it (fee) or the customer sends it later', async () => {
  assert.equal((await call('POST', '/orders', { form: productForm(CARDS, {}, null) })).status, 400); // "upload" needs a file
  const design = await call('POST', '/orders', { form: productForm(CARDS, { artwork: 'design', notes: 'Blue, with my logo' }, null) });
  assert.equal(design.status, 201, JSON.stringify(design.body));
  assert.equal(design.body.estimate.total, 920); // 420 + 500 design
  // A logo sent with a design request is kept as a reference, not as the design.
  const withLogo = await call('POST', '/orders', { form: productForm(CARDS, { artwork: 'design', phone: '0722 555 777', name: 'Logo Man' }, PNG) });
  const o = (await call('GET', '/orders?q=Logo', { token: admin })).body.orders[0];
  assert.equal((await call('GET', `/orders/${o.id}`, { token: admin })).body.order.files[0].kind, 'reference');
  assert.equal(withLogo.body.estimate.total, 920);

  const later = await call('POST', '/orders', { form: productForm({ id: 'banners', choice: { size: '1x2' } }, { artwork: 'later', delivery: 'deliver', address: 'Moi Avenue, opposite the bank', area: 'cbd' }, null) });
  assert.equal(later.status, 201, JSON.stringify(later.body));
  assert.equal(later.body.estimate.total, 1970); // banner 1820 + delivery 150
  assert.equal((await call('POST', '/orders', { form: productForm(CARDS, { artwork: 'later', delivery: 'deliver' }, null) })).status, 400); // deliver where?
  // The customer sends the design afterwards: with the key from their link, no phone number needed.
  const f = new FormData();
  f.append('key', later.body.key);
  f.append('file', new Blob([PDF]), 'banner.pdf');
  const sent = await call('POST', `/orders/track/${later.body.code}/files`, { form: f });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  assert.equal(sent.body.order.artwork, 'upload');
  assert.ok(sent.body.order.events.some((e) => e.kind === 'file' && e.message === 'Design received'));
  const noKey = new FormData();
  noKey.append('file', new Blob([PDF]), 'x.pdf');
  assert.equal((await call('POST', `/orders/track/${later.body.code}/files`, { form: noKey })).status, 404);
});

test('products that are hidden or unknown cannot be ordered; faster costs extra', async () => {
  assert.equal((await call('POST', '/orders', { form: productForm({ id: 'certificates', choice: {} }) })).status, 400);
  assert.equal((await call('POST', '/orders', { form: productForm({ id: 'gold-bars', choice: {} }) })).status, 400);
  const std = await call('POST', '/orders', { form: productForm({ id: 'invitation-cards', choice: { quantity: 100 } }) });
  const exp = await call('POST', '/orders', { form: productForm({ id: 'invitation-cards', choice: { quantity: 100 }, speed: 'next-day' }) });
  assert.equal(std.status, 201);
  assert.ok(exp.body.estimate.total > std.body.estimate.total, 'faster costs more');
  assert.ok(new Date(exp.body.dueAt) < new Date(std.body.dueAt), 'and is ready sooner');
});

test('the customer follows the order with the link key, and sees all their orders', async () => {
  const byKey = await call('GET', `/orders/track/${cust.code}?key=${cust.key}`);
  assert.equal(byKey.status, 200);
  assert.deepEqual(byKey.body.order.money, { total: 420, paid: 0, balance: 420, depositDue: 210 });
  assert.equal(byKey.body.order.lines.length, 2);
  assert.equal((await call('GET', `/orders/track/${cust.code}?key=${'x'.repeat(16)}`)).status, 404);
  assert.equal((await call('GET', `/orders/track/${cust.code}?phone=0722555666`)).status, 200);

  // The next order from the same phone (it sends its token) joins its account.
  const second = await call('POST', '/orders', { token: cust.token, form: productForm({ id: 'flyers', choice: { quantity: 500 } }) });
  assert.equal(second.status, 201, JSON.stringify(second.body));
  const mine = await call('POST', '/me/orders', { token: cust.token, json: {} });
  assert.equal(mine.status, 200);
  assert.deepEqual([mine.body.customer.name, mine.body.customer.phone], ['Wanjiru K', '+254722555666']);
  assert.deepEqual(mine.body.orders.map((o) => o.code), [second.body.code, cust.code]);
  assert.ok(mine.body.orders.every((o) => o.key && o.statusText && o.quote === undefined));
  // A customer's token is not a staff login, and a staff login is not a customer.
  assert.equal((await call('GET', '/orders', { token: cust.token })).status, 401);
  assert.equal((await call('POST', '/me/orders', { token: admin, json: {} })).status, 401);
  assert.equal((await call('POST', '/me/orders', { json: {} })).status, 401);
  assert.equal((await call('POST', '/me/orders', { json: { keys: 'nonsense' } })).status, 401);
  // A new phone: phone number + an order code opens the account of that order.
  const login = await call('POST', '/me/login', { json: { phone: '0722 555 666', code: cust.code } });
  assert.equal(login.status, 200);
  assert.deepEqual(login.body.orders.map((o) => o.code), [second.body.code, cust.code]);
  assert.equal((await call('POST', '/me/login', { json: { phone: '0700 000 000', code: cust.code } })).status, 404);
});

// ---------- Part 11: nobody reaches someone else's orders ----------

test('ordering with someone else\'s phone number opens nothing of theirs', async () => {
  const victim = await call('POST', '/orders', { form: productForm(CARDS, { phone: '0790 111 000', name: 'Mary Njeri', delivery: 'deliver', address: 'Gate 14, Kilimani', area: 'other' }) });
  const thief = await call('POST', '/orders', { form: productForm(CARDS, { phone: '0790 111 000', name: 'Evil Bob' }) });
  assert.equal(thief.status, 201);
  const seen = await call('POST', '/me/orders', { token: thief.body.customerToken, json: {} });
  assert.deepEqual(seen.body.orders.map((o) => o.code), [thief.body.code]);
  assert.ok(!JSON.stringify(seen.body).includes('Mary') && !JSON.stringify(seen.body).includes(victim.body.code));
  // Phone + their own code opens their own order only.
  const login = await call('POST', '/me/login', { json: { phone: '0790111000', code: thief.body.code } });
  assert.deepEqual(login.body.orders.map((o) => o.code), [thief.body.code]);
  // Mary sees hers, and keeps her name.
  const mary = await call('POST', '/me/orders', { token: victim.body.customerToken, json: {} });
  assert.deepEqual([mary.body.customer.name, mary.body.orders.map((o) => o.code)], ['Mary Njeri', [victim.body.code]]);
  const list = (await call('GET', '/orders?q=0790111000'.replace('0790', '790'), { token: admin })).body.orders;
  assert.deepEqual(list.map((o) => [o.customerName, o.knownName]).sort(), [['Evil Bob', 'Mary Njeri'], ['Mary Njeri', 'Mary Njeri']]);
  // Her own phone may correct her name.
  await call('POST', '/orders', { token: victim.body.customerToken, form: productForm(CARDS, { phone: '0790 111 000', name: 'Mary N. Kamau' }) });
  const known = (await call('GET', '/customers?q=790111000', { token: admin })).body.customers;
  assert.deepEqual(known.map((c) => c.name), ['Mary N. Kamau']);
});

test('a shared tracking link opens one order, also after "Order again"', async () => {
  const a = await call('POST', '/orders', { form: productForm(CARDS, { phone: '0790 222 000', name: 'Peter O' }) });
  const b = await call('POST', '/orders', { token: a.body.customerToken, form: productForm(CARDS, { phone: '0790 222 000', name: 'Peter O' }) });
  // A friend got the link of order A and repeats it.
  const again = await call('POST', `/orders/track/${a.body.code}/reorder`, { json: { key: a.body.key } });
  assert.equal(again.status, 201);
  assert.equal(again.body.customerToken, undefined);
  const keys = [{ code: a.body.code, key: a.body.key }, { code: again.body.code, key: again.body.key }, { code: b.body.code, key: 'guess-guess-guess' }];
  const friend = await call('POST', '/me/orders', { json: { keys } });
  assert.deepEqual(friend.body.orders.map((o) => o.code), [again.body.code, a.body.code]);
  // Peter's own phone sees all three, and gets his account back when he repeats an order.
  const peter = await call('POST', `/orders/track/${b.body.code}/reorder`, { token: a.body.customerToken, json: { key: b.body.key } });
  assert.ok(peter.body.customerToken);
  assert.equal((await call('POST', '/me/orders', { token: a.body.customerToken, json: {} })).body.orders.length, 4);
});

test('an old token (made from the customer number) opens nothing', async () => {
  const jwt = (await import('jsonwebtoken')).default;
  const old = jwt.sign({ sub: 1, kind: 'customer' }, config.jwtSecret);
  assert.equal((await call('POST', '/me/orders', { token: old, json: {} })).status, 401);
  assert.equal((await call('GET', '/orders', { token: old })).status, 401);
});

test('proof: the customer must approve before printing', async () => {
  const send = (name = 'proof.png') => {
    const f = new FormData();
    f.append('kind', 'proof');
    f.append('file', new Blob([PNG]), name);
    return call('POST', `/orders/${cust.id}/files`, { token: admin, form: f });
  };
  assert.equal((await call('GET', `/orders/track/${cust.code}/proof?key=${cust.key}`)).status, 404); // none yet
  const sent = await send();
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  assert.deepEqual([sent.body.order.status, sent.body.order.proofState], ['proof', 'sent']);

  // The customer sees it.
  const t = (await call('GET', `/orders/track/${cust.code}?key=${cust.key}`)).body.order;
  assert.deepEqual([t.status, t.proof.state, t.proof.mime], ['proof', 'sent', 'image/png']);
  const file = await call('GET', `/orders/track/${cust.code}/proof?key=${cust.key}`);
  assert.equal(file.status, 200);
  assert.equal(file.res.headers.get('content-type'), 'image/png');
  assert.equal(file.body.length, PNG.length);
  assert.equal((await call('GET', `/orders/track/${cust.code}/proof?key=wrong-key-wrong-key`)).status, 404);

  // Printing is held back.
  const early = await call('PATCH', `/orders/${cust.id}`, { token: admin, json: { status: 'printing' } });
  assert.equal(early.status, 409);
  assert.equal(early.body.needs, 'approvedElsewhere');

  // The customer asks for a change: back to the operator, with the message.
  assert.equal((await call('POST', `/orders/track/${cust.code}/proof`, { json: { key: cust.key, action: 'change', message: '' } })).status, 400);
  const change = await call('POST', `/orders/track/${cust.code}/proof`, { json: { key: cust.key, action: 'change', message: 'Make the phone number bigger' } });
  assert.deepEqual([change.body.order.status, change.body.order.proof.state], ['checking', 'changes']);
  const seen = (await call('GET', `/orders/${cust.id}`, { token: admin })).body.order;
  assert.ok(seen.events.some((e) => e.kind === 'proof' && e.data.message === 'Make the phone number bigger'));

  // A new proof, approved this time. It cannot be answered twice.
  await send('proof-2.png');
  const yes = await call('POST', `/orders/track/${cust.code}/proof`, { json: { phone: '0722555666', action: 'approve' } });
  assert.deepEqual([yes.body.order.status, yes.body.order.proof.state], ['approved', 'approved']);
  assert.equal((await call('POST', `/orders/track/${cust.code}/proof`, { json: { key: cust.key, action: 'approve' } })).status, 400);
  assert.equal((await call('PATCH', `/orders/${cust.id}`, { token: admin, json: { status: 'printing' } })).status, 200);
});

test('proof approved by phone: staff can say so, and it is written down', async () => {
  const r = await call('POST', '/orders', { form: productForm(CARDS, { phone: '0722 555 888', name: 'Phone Approver' }) });
  const id = (await call('GET', '/orders?q=Approver', { token: admin })).body.orders[0].id;
  const f = new FormData();
  f.append('kind', 'proof');
  f.append('file', new Blob([PNG]), 'p.png');
  await call('POST', `/orders/${id}/files`, { token: admin, form: f });
  const ok = await call('PATCH', `/orders/${id}`, { token: admin, json: { status: 'printing', approvedElsewhere: true } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.order.proofState, 'approved');
  const t = (await call('GET', `/orders/track/${r.body.code}?key=${r.body.key}`)).body.order;
  assert.ok(t.events.some((e) => e.kind === 'proof' && e.message === 'Approved by phone or WhatsApp'));
});

test('a proof on a cancelled order cannot bring the order back', async () => {
  const r = await call('POST', '/orders', { form: productForm(CARDS, { phone: '0722 555 999', name: 'Changed Mind' }) });
  const id = (await call('GET', '/orders?q=Changed', { token: admin })).body.orders[0].id;
  const f = new FormData();
  f.append('kind', 'proof');
  f.append('file', new Blob([PNG]), 'p.png');
  await call('POST', `/orders/${id}/files`, { token: admin, form: f });
  await call('PATCH', `/orders/${id}`, { token: admin, json: { status: 'cancelled' } });
  const late = await call('POST', `/orders/track/${r.body.code}/proof`, { json: { key: r.body.key, action: 'approve' } });
  assert.equal(late.status, 400);
  assert.equal((await call('GET', `/orders/${id}`, { token: admin })).body.order.status, 'cancelled');
  // A closed order takes no new proof either.
  const again = new FormData();
  again.append('kind', 'proof');
  again.append('file', new Blob([PNG]), 'p2.png');
  assert.equal((await call('POST', `/orders/${id}/files`, { token: admin, form: again })).status, 400);
});

test('"I have paid": the customer pastes the M-Pesa message, staff confirm it', async () => {
  const sms = 'UKB7XY12QP Confirmed. Ksh210.00 sent to DISPATCH PRINT for account on 15/11/26 at 10:02 AM.';
  const none = await call('POST', `/orders/track/${cust.code}/paid`, { json: { key: cust.key, text: 'I paid yesterday' } });
  assert.equal(none.status, 400);
  const claim = await call('POST', `/orders/track/${cust.code}/paid`, { json: { key: cust.key, text: sms } });
  assert.equal(claim.status, 201, JSON.stringify(claim.body));
  assert.deepEqual(claim.body.order.claims.map((c) => [c.reference, c.amount, c.status]), [['UKB7XY12QP', 210, 'pending']]);
  assert.equal(claim.body.order.money.paid, 0, 'a claim is not money yet');
  // The same code again, on this order or another one.
  assert.equal((await call('POST', `/orders/track/${cust.code}/paid`, { json: { key: cust.key, text: 'ukb7xy12qp' } })).status, 400);
  assert.match((await call('POST', `/orders/track/${paidCode}/paid`, { json: { phone: '0733111222', text: 'UKB7XY12QP' } })).body.error, /another order/);
  // A code already in the ledger.
  assert.match((await call('POST', `/orders/track/${cust.code}/paid`, { json: { key: cust.key, text: 'TKA1B2C3D4' } })).body.error, /already recorded/);

  const order = (await call('GET', `/orders/${cust.id}`, { token: admin })).body.order;
  assert.equal(order.claims, 1);
  const c = order.claimList[0];
  const done = await call('POST', `/orders/${cust.id}/claims/${c.id}`, { token: admin, json: { action: 'confirm' } });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.deepEqual([done.body.order.money.paid, done.body.order.money.balance, done.body.order.money.depositDue, done.body.order.claims], [210, 210, 0, 0]);
  assert.equal(done.body.order.money.entries.at(-1).reference, 'UKB7XY12QP');
  assert.equal((await call('POST', `/orders/${cust.id}/claims/${c.id}`, { token: admin, json: { action: 'confirm' } })).status, 400); // only once

  // A code the shop cannot find: rejected, the customer is told, and they may try again.
  await call('POST', `/orders/track/${cust.code}/paid`, { json: { key: cust.key, text: 'ZZZ9ZZZ9ZZ', amount: 300 } });
  const list = (await call('GET', `/orders/${cust.id}`, { token: admin })).body.order.claimList;
  const rejected = await call('POST', `/orders/${cust.id}/claims/${list.at(-1).id}`, { token: admin, json: { action: 'reject' } });
  assert.equal(rejected.body.order.money.paid, 210);
  const t = (await call('GET', `/orders/track/${cust.code}?key=${cust.key}`)).body.order;
  assert.ok(t.events.some((e) => e.kind === 'claim' && e.action === 'rejected'));
  assert.equal((await call('POST', `/orders/track/${cust.code}/paid`, { json: { key: cust.key, text: 'ZZZ9ZZZ9ZZ', amount: 300 } })).status, 201);
});

test('an order that is not fully paid is only handed over on purpose', async () => {
  await call('PATCH', `/orders/${cust.id}`, { token: admin, json: { status: 'ready' } });
  const stop = await call('PATCH', `/orders/${cust.id}`, { token: admin, json: { status: 'collected' } });
  assert.equal(stop.status, 409);
  assert.deepEqual([stop.body.needs, stop.body.balance], ['allowOwing', 210]);
  const go = await call('PATCH', `/orders/${cust.id}`, { token: admin, json: { status: 'collected', allowOwing: true } });
  assert.equal(go.status, 200);
  assert.ok(go.body.order.events.some((e) => e.kind === 'note' && /still to pay/.test(e.data.text)));
  // It shows under "owing" customers.
  const owing = (await call('GET', '/customers?filter=owing', { token: admin })).body.customers;
  const w = owing.find((c) => c.name === 'Wanjiru K');
  assert.ok(w && w.owes >= 300 && w.orders >= 3);
  assert.ok(owing.every((c) => c.owes > 0 || c.giveBack > 0));
  const one = (await call('GET', `/customers/${w.id}`, { token: admin })).body.customer;
  assert.ok(one.orders.length >= 3 && one.orders[0].total > 0);
});

test('order again: same job, today\'s price, the same design, no second design fee', async () => {
  const again = await call('POST', `/orders/track/${cust.code}/reorder`, { json: { key: cust.key, quantity: 200, clientKey: 'reorder-key-0123456789' } });
  assert.equal(again.status, 201, JSON.stringify(again.body));
  assert.notEqual(again.body.code, cust.code);
  // 200 cards = 8 sheets x 80 = 640 + cutting 100 -> 740
  assert.equal(again.body.estimate.total, 740);
  const twice = await call('POST', `/orders/track/${cust.code}/reorder`, { json: { key: cust.key, quantity: 200, clientKey: 'reorder-key-0123456789' } });
  assert.deepEqual([twice.status, twice.body.code], [200, again.body.code]);
  const o = (await call('GET', '/orders?q=Wanjiru&status=new', { token: admin })).body.orders.find((x) => x.code === again.body.code);
  assert.deepEqual([o.source, o.quantity, o.artwork], ['reorder', 200, 'upload']);
  const full = (await call('GET', `/orders/${o.id}`, { token: admin })).body.order;
  assert.equal(full.reorderCode, cust.code);
  assert.equal(full.files.length, 1);
  assert.equal(full.files[0].kind, 'original');
  // The copy is its own file: the first order still has its files.
  const dl = await call('GET', `/orders/${o.id}/files/${full.files[0].id}`, { token: admin });
  assert.equal(dl.body.length, PDF.length);
  assert.equal((await call('GET', `/orders/${cust.id}`, { token: admin })).body.order.files.filter((f) => f.kind === 'original').length, 1);
  assert.equal((await call('POST', `/orders/track/${cust.code}/reorder`, { json: { key: 'nope-nope-nope-nope' } })).status, 404);
});

test('numbered receipt books carry on from the last number', async () => {
  const books = { id: 'receipt-books', choice: { quantity: 5, sets: 50, parts: 2, numberFrom: 1 } };
  const first = await call('POST', '/orders', { form: productForm(books, { phone: '0711 222 333', name: 'Duka Supplies' }) });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  const again = await call('POST', `/orders/track/${first.body.code}/reorder`, { json: { key: first.body.key } });
  const o = (await call('GET', '/orders?q=Duka', { token: admin })).body.orders.find((x) => x.code === again.body.code);
  assert.deepEqual([o.summary.numberFrom, o.summary.numberTo], [251, 500]);
  const recipe = (await call('GET', `/orders/${o.id}`, { token: admin })).body.order.recipe;
  assert.deepEqual([recipe.tool, recipe.extra.numbering.start, recipe.extra.numbering.count], ['cutstack', 251, 250]);
});

test('counter order: staff type it in for a walk-in customer', async () => {
  const r = await call('POST', '/orders', { token: admin, form: productForm({ id: 'flyers', choice: { quantity: 250 } }, { phone: '0700 123 456', name: 'Walk In', artwork: 'later' }, null) });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.ok(r.body.id > 0 && r.body.customerToken === undefined);
  const o = (await call('GET', `/orders/${r.body.id}`, { token: admin })).body.order;
  assert.deepEqual([o.source, o.customerName, o.artwork], ['counter', 'Walk In', 'later']);
  assert.ok(o.trackKey.length >= 16);
  // Staff can also repeat an order for a customer.
  const rep = await call('POST', `/orders/${cust.id}/reorder`, { token: admin, json: {} });
  assert.equal(rep.status, 201, JSON.stringify(rep.body));
  assert.ok(rep.body.id > 0);
  assert.equal((await call('POST', `/orders/${cust.id}/reorder`, { json: {} })).status, 401);
});

test('open orders are listed soonest-needed first; the local address is for staff only', async () => {
  const open = (await call('GET', '/orders?status=open', { token: admin })).body.orders;
  const dues = open.filter((o) => o.dueAt).map((o) => new Date(o.dueAt).getTime());
  assert.deepEqual(dues, [...dues].sort((a, b) => a - b));
  assert.equal((await call('GET', '/local')).status, 401);
  const local = await call('GET', '/local', { token: admin });
  assert.equal(local.status, 200);
  assert.ok(Array.isArray(local.body.addresses) && ['postgres', 'built-in'].includes(local.body.database));
});

// ---------- Part 11: agreed prices, one rule for who owes what ----------

const orderIdOf = async (code) => (await call('GET', `/orders?status=all&q=${code}`, { token: admin })).body.orders[0].id;

test('a price the shop agreed is used again for "Order again"', async () => {
  const first = await call('POST', '/orders', { form: productForm(CARDS, { phone: '0790 333 000', name: 'Loyal Lucy' }) });
  const id = await orderIdOf(first.body.code);
  await call('PUT', `/orders/${id}/price`, { token: admin, json: { amount: 350, note: 'Regular customer' } });
  const seen = (await call('GET', `/orders/track/${first.body.code}?key=${first.body.key}`)).body.order;
  assert.deepEqual(seen.agreed, { total: 350, listTotal: 420, from: first.body.code });
  const again = await call('POST', `/orders/track/${first.body.code}/reorder`, { json: { key: first.body.key } });
  assert.equal(again.body.estimate.total, 350);
  // And again from the repeated order: the agreement travels along.
  const third = await call('POST', `/orders/track/${again.body.code}/reorder`, { json: { key: again.body.key } });
  assert.equal(third.body.estimate.total, 350);
  // Twice as many: the same discount, never the same money.
  const more = await call('POST', `/orders/track/${first.body.code}/reorder`, { json: { key: first.body.key, quantity: 200 } });
  assert.ok(more.body.estimate.total > 350 && more.body.estimate.total < 740, String(more.body.estimate.total));
  // "Only this time": the next order is at the price list.
  await call('PUT', `/orders/${id}/price`, { token: admin, json: { amount: 350, keep: false } });
  assert.equal((await call('GET', `/orders/track/${first.body.code}?key=${first.body.key}`)).body.order.agreed, null);
  const list = await call('POST', `/orders/track/${first.body.code}/reorder`, { json: { key: first.body.key } });
  assert.equal(list.body.estimate.total, 420);
});

test('names, lamination sides and services are priced by the server, junk is ignored', async () => {
  const choice = { split: [100, 100, 100], quantity: 300, sides: 1, laminate: 'matt', laminateSides: 2, services: ['round-corners', 'free-money'], total: 1 };
  const r = await call('POST', '/orders', { form: productForm({ id: 'business-cards', choice }, { phone: '0790 555 000', name: 'Three Names' }) });
  // 12 sheets x (40 + 20) = 720, matt both sides 12 x 2 x 20 = 480, 3 artworks x 100 = 300, corners 300
  assert.equal(r.body.estimate.total, 1800, JSON.stringify(r.body));
  const o = (await call('GET', `/orders/${await orderIdOf(r.body.code)}`, { token: admin })).body.order;
  assert.deepEqual([o.quantity, o.summary.designs, o.summary.laminateText, o.summary.services], [300, 3, 'Matt, both sides', ['Rounded corners']]);
  assert.deepEqual(o.recipe.product.choice.split, [100, 100, 100]);
  // Repeated with another quantity: the shares stay.
  const more = await call('POST', `/orders/track/${r.body.code}/reorder`, { json: { key: r.body.key, quantity: 600 } });
  assert.equal(more.body.estimate.total, 24 * 60 + 24 * 40 + 300 + 600);
});

test('the admin adds a service and a lamination; a bad one is refused in plain words', async () => {
  const before = (await call('GET', '/shop')).body.priceList;
  const services = [...before.services, { name: 'Creasing', per: 'hundred', price: 50, products: ['business-cards'] }];
  const laminates = [...before.laminates, { name: 'Soft touch', price: 45 }];
  const saved = await call('PUT', '/shop', { token: admin, json: { priceList: { ...before, services, laminates } } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const creasing = saved.body.priceList.services.at(-1);
  assert.deepEqual([creasing.name, creasing.id], ['Creasing', 'service2']);
  const r = await call('POST', '/orders', { form: productForm({ id: 'business-cards', choice: { quantity: 150, services: ['service2'] } }, { phone: '0790 666 000', name: 'Crease' }) });
  assert.equal(r.body.estimate.total, 6 * 80 + 100 + 100);
  const bad = await call('PUT', '/shop', { token: admin, json: { priceList: { ...before, services: [{ name: 'X', per: 'wish', price: 1 }] } } });
  assert.deepEqual([bad.status, /how it is charged/.test(bad.body.error)], [400, true]);
  await call('PUT', '/shop', { token: admin, json: { priceList: before } });
});

test('the customer list and the till always agree, also after cancelling a paid order', async () => {
  const phone = '0790 444 000';
  const a = await call('POST', '/orders', { form: productForm(CARDS, { phone, name: 'Cancel Carol' }) });
  const b = await call('POST', '/orders', { form: productForm(CARDS, { phone, name: 'Cancel Carol' }) });
  const idA = await orderIdOf(a.body.code);
  await call('POST', `/orders/${idA}/payments`, { token: admin, json: { amount: 400, method: 'cash' } });
  await call('PATCH', `/orders/${idA}`, { token: admin, json: { status: 'cancelled' } });
  const carol = (await call('GET', '/customers?q=790444000', { token: admin })).body.customers[0];
  assert.deepEqual([carol.owes, carol.giveBack], [420, 400]); // order B still owes; order A's money goes back
  const page = (await call('GET', `/customers/${carol.id}`, { token: admin })).body.customer;
  assert.deepEqual([page.owes, page.giveBack], [420, 400]);
  assert.ok(b.body.code);
  const sum = async () => (await call('GET', '/money/summary', { token: admin })).body.summary;
  const all = async () => (await call('GET', '/customers?filter=owing&limit=500', { token: admin })).body.customers;
  const add = (rows, k) => Math.round(rows.reduce((t, c) => t + c[k], 0) * 100) / 100;
  let till = await sum();
  let rows = await all();
  assert.deepEqual([till.owedByCustomers, till.toGiveBack], [add(rows, 'owes'), add(rows, 'giveBack')]);
  // Give the money back: nothing is left to give.
  await call('POST', `/orders/${idA}/payments`, { token: admin, json: { kind: 'refund', amount: 400, method: 'cash' } });
  till = await sum();
  rows = await all();
  assert.deepEqual([till.owedByCustomers, till.toGiveBack], [add(rows, 'owes'), add(rows, 'giveBack')]);
  assert.equal(rows.find((c) => c.id === carol.id).giveBack, 0);
});

// ---------- Part 13: PIN accounts, same day, delivery, designs, pictures ----------

const JPEG = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]).toString('base64')}`;
const me = async (token, keys) => (await call('POST', '/me/orders', { token, json: { keys } })).body;
const codes = (body) => body.orders.map((o) => o.code);

test('PIN account: the orders of this phone, on any phone', async () => {
  const phone = '0791 100 200';
  const first = await call('POST', '/orders', { form: productForm(CARDS, { phone, name: 'Asha Said', delivery: 'deliver', area: 'cbd', address: 'Kimathi St', thumb: JPEG }) });
  assert.equal(first.body.hasPin, false);
  for (const pin of ['1234', '12', '1002', undefined]) assert.equal((await call('POST', '/me/account', { token: first.body.customerToken, json: { name: 'Asha Said', phone, pin } })).status, 400, String(pin));
  const made = await call('POST', '/me/account', { token: first.body.customerToken, json: { name: 'Asha Said', phone, pin: '7391' } });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  // The number is taken now, also for the same phone.
  assert.equal((await call('POST', '/me/account', { json: { name: 'Thief', phone, pin: '8264' } })).status, 409);
  assert.equal((await call('POST', '/me/account', { token: made.body.customerToken, json: { name: 'Asha', phone: '0791 100 299', pin: '8264' } })).status, 400);

  // Another phone, that ordered something before logging in: both orders end up in one place.
  const other = await call('POST', '/orders', { form: productForm(CARDS, { phone, name: 'Asha S.' }) });
  assert.deepEqual(codes(await me(other.body.customerToken)), [other.body.code]);
  const login = await call('POST', '/me/login', { token: other.body.customerToken, json: { phone: '+254 791 100 200', pin: '7391' } });
  assert.equal(login.status, 200);
  assert.deepEqual(codes(login.body), [other.body.code, first.body.code]);
  assert.deepEqual([login.body.customer, login.body.lastPlace], [{ name: 'Asha Said', phone: '+254791100200', hasPin: true }, { address: 'Kimathi St', areaId: 'cbd', place: null }]);
  assert.equal(login.body.orders.find((o) => o.code === first.body.code).picture, true);

  // Same words for a wrong PIN and an unknown number: nobody learns who has an account.
  const wrongPin = await call('POST', '/me/login', { json: { phone, pin: '0000' } });
  const nobody = await call('POST', '/me/login', { json: { phone: '0799 999 999', pin: '0000' } });
  assert.deepEqual([wrongPin.status, wrongPin.body], [nobody.status, nobody.body]);
  assert.equal(wrongPin.status, 401);
  await call('POST', '/me/login', { json: { phone, pin: '7391' } }); // right again: back to zero

  // An order code (it is on receipts) no longer opens the account, only that one order.
  const byCode = await call('POST', '/me/login', { json: { phone, code: first.body.code } });
  assert.deepEqual([byCode.status, byCode.body.needs, byCode.body.customerToken], [403, 'pin', undefined]);
});

test('PIN guessing: locked after 5, a day from the 10th, and all at once does not help', async () => {
  const phone = '0791 300 400';
  const real = clock.now;
  let t = new Date('2027-02-01T09:00:00+03:00').getTime();
  clock.now = () => new Date(t);
  try {
    assert.equal((await call('POST', '/me/account', { json: { name: 'Lock Me', phone, pin: '7391' } })).status, 201);
    const guess = (pin) => call('POST', '/me/login', { json: { phone, pin } });
    // 60 guesses in the same moment: only 5 are looked at.
    const all = await Promise.all(Array.from({ length: 60 }, (_, i) => guess(String(6000 + i))));
    assert.deepEqual([all.filter((r) => r.status === 401).length, all.filter((r) => r.status === 429).length], [5, 55]);
    assert.equal((await guess('7391')).status, 429); // the right PIN has to wait as well
    t += 16 * 60000;
    const more = [];
    for (let i = 0; i < 8; i++) more.push((await guess('6100')).status);
    assert.deepEqual(more, [401, 401, 401, 401, 401, 429, 429, 429]);
    t += 60 * 60000;
    assert.equal((await guess('7391')).status, 429);
    t += 24 * 3600000;
    assert.equal((await guess('7391')).status, 200);
    assert.equal((await guess('6100')).status, 401); // counting starts again
  } finally {
    clock.now = real;
  }
});

test('forgotten PIN: the shop gives a code after a call; old phones are logged out', async () => {
  const phone = '0791 500 600';
  const first = await call('POST', '/orders', { form: productForm(CARDS, { phone, name: 'Forgetful Fatuma' }) });
  const made = await call('POST', '/me/account', { token: first.body.customerToken, json: { name: 'Forgetful Fatuma', phone, pin: '7391' } });
  const customerId = (await call('GET', '/customers?q=791500600', { token: admin })).body.customers[0].id;
  const page = async () => (await call('GET', `/customers/${customerId}`, { token: admin })).body.customer.account;
  assert.deepEqual([(await page()).exists, (await page()).verified], [true, false]);
  // An order typed in at the counter is not in the account yet: anyone could have chosen that PIN.
  const counter = await call('POST', '/orders', { token: admin, form: productForm(CARDS, { phone, name: 'Forgetful Fatuma' }) });
  assert.deepEqual(codes(await me(made.body.customerToken)), [first.body.code]);

  assert.equal((await call('POST', `/customers/${customerId}/account/reset`, { json: {} })).status, 401); // staff only
  assert.equal((await call('POST', `/customers/${customerId}/account/reset`, { token: made.body.customerToken, json: {} })).status, 401);
  const reset = await call('POST', `/customers/${customerId}/account/reset`, { token: admin, json: {} });
  assert.match(reset.body.code, /^\d{6}$/);
  assert.ok(!JSON.stringify(await page()).includes(reset.body.code));
  assert.equal((await call('POST', '/me/reset', { json: { phone, code: '000000', pin: '8264' } })).status, 401);
  assert.equal((await call('POST', '/me/reset', { json: { phone, code: reset.body.code, pin: '1111' } })).status, 400);
  const done = await call('POST', '/me/reset', { json: { phone, code: reset.body.code, pin: '8264' } });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.deepEqual(codes(done.body), [counter.body.code, first.body.code]); // spoken to: the counter order is there too
  assert.equal((await call('POST', '/me/reset', { json: { phone, code: reset.body.code, pin: '9153' } })).status, 401); // once
  assert.equal((await call('POST', '/me/login', { json: { phone, pin: '7391' } })).status, 401);
  assert.equal((await call('POST', '/me/orders', { token: made.body.customerToken, json: {} })).status, 401); // the old phone
  assert.equal((await call('POST', '/me/orders', { token: done.body.customerToken, json: {} })).status, 200);
  // The next counter order joins straight away; the old phone's new order does not.
  const next = await call('POST', '/orders', { token: admin, form: productForm(CARDS, { phone, name: 'Forgetful Fatuma' }) });
  const old = await call('POST', '/orders', { token: made.body.customerToken, form: productForm(CARDS, { phone, name: 'Old Phone' }) });
  assert.deepEqual(codes(await me(done.body.customerToken)), [next.body.code, counter.body.code, first.body.code]);
  assert.deepEqual(codes(await me(old.body.customerToken)), [old.body.code]);
});

test('same day: by the shop\'s clock, never charged or promised when it is too late', async () => {
  const real = clock.now;
  const order = (speed) => call('POST', '/orders', { form: productForm({ ...CARDS, speed }, { phone: '0791 700 800', name: 'Quick Quinn' }) });
  try {
    clock.now = () => new Date('2027-02-01T10:30:00+03:00');
    const ok = await order('same-day');
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.deepEqual([ok.body.dueAt, ok.body.estimate.total], ['2027-02-01T14:00:00.000Z', 550]); // 17:00 in Nairobi; 420 + 30%
    clock.now = () => new Date('2027-02-01T11:10:00+03:00');
    assert.equal((await order('same-day')).status, 201); // was still typing
    clock.now = () => new Date('2027-02-01T11:20:00+03:00');
    const late = await order('same-day');
    assert.deepEqual([late.status, /order before 11:00/.test(late.body.error)], [400, true]);
    assert.equal((await order('teleport')).status, 400);
    // 01:30 at night in Nairobi (still 31 January in London), one day of work.
    clock.now = () => new Date('2027-02-01T01:30:00+03:00');
    assert.equal((await order('standard')).body.dueAt, '2027-02-02T15:00:00.000Z');
    clock.now = () => new Date('2026-12-31T10:00:00+03:00'); // New Year's Day is closed
    assert.equal((await order('standard')).body.dueAt, '2027-01-02T11:00:00.000Z');
  } finally {
    clock.now = real;
  }
});

test('delivery: the area decides the price, the place is a real one, the operator sees both', async () => {
  const send = (fields) => call('POST', '/orders', { form: productForm(CARDS, { phone: '0791 900 100', name: 'Deliver Dan', delivery: 'deliver', address: 'Gate 5', ...fields }) });
  assert.equal((await send({})).status, 400); // which area?
  assert.equal((await send({ area: 'mars' })).status, 400);
  const w = await send({ area: 'westlands', place: JSON.stringify({ lat: -1.2684, lng: 36.8117, acc: 20 }) });
  assert.equal(w.body.estimate.total, 670);
  const o = (await call('GET', `/orders/${await orderIdOf(w.body.code)}`, { token: admin })).body.order;
  assert.deepEqual([o.area, o.place, o.address], ['Westlands', { lat: -1.2684, lng: 36.8117, acc: 20 }, 'Gate 5']);
  // A pin on the map is enough; a link to somewhere else is thrown away.
  assert.equal((await send({ area: 'cbd', address: '', place: JSON.stringify({ link: 'https://maps.app.goo.gl/abc' }) })).status, 201);
  assert.equal((await send({ area: 'cbd', address: '', place: JSON.stringify({ link: 'https://evil.example/maps' }) })).status, 400);
  const ask = await send({ area: 'other' });
  const track = (await call('GET', `/orders/track/${ask.body.code}?key=${ask.body.key}`)).body.order;
  assert.deepEqual([ask.body.estimate.total, track.deliveryAsk], [420, true]);
  // Repeated: the same place and price.
  const again = await call('POST', `/orders/track/${w.body.code}/reorder`, { json: { key: w.body.key } });
  assert.equal(again.body.estimate.total, 670);
});

test('several designs travel to the operator; the picture is only for who may see the order', async () => {
  const choice = { split: [100, 200], quantity: 300, sides: 2, art: [[0, 2], [1, 2]] };
  const r = await call('POST', '/orders', { form: productForm({ id: 'business-cards', choice }, { phone: '0791 900 200', name: 'Two Names', thumb: JPEG }) });
  const o = (await call('GET', `/orders/${await orderIdOf(r.body.code)}`, { token: admin })).body.order;
  assert.deepEqual(o.recipe.base.designs, [{ front: 0, back: 2, qty: 100 }, { front: 1, back: 2, qty: 200 }]);
  assert.equal(o.picture, true);
  const pic = await call('GET', `/orders/track/${r.body.code}/picture?key=${r.body.key}`);
  assert.equal(pic.res.headers.get('content-type'), 'image/jpeg');
  assert.equal((await call('GET', `/orders/track/${r.body.code}/picture?key=wrong-wrong-wrong`)).status, 404);
  // The design travels with "Order again", with more of each.
  const again = await call('POST', `/orders/track/${r.body.code}/reorder`, { json: { key: r.body.key, quantity: 600 } });
  const o2 = (await call('GET', `/orders/${await orderIdOf(again.body.code)}`, { token: admin })).body.order;
  assert.deepEqual([o2.recipe.base.designs.map((d) => d.qty), o2.picture], [[200, 400], true]);
  // Anything that is not a small JPEG is ignored.
  for (const thumb of ['data:image/svg+xml;base64,PHN2Zz4=', 'javascript:alert(1)', `data:image/jpeg;base64,${'A'.repeat(100000)}`]) {
    const bad = await call('POST', '/orders', { form: productForm(CARDS, { phone: '0791 900 300', name: 'No Picture', thumb }) });
    assert.equal(bad.status, 201);
    assert.equal((await call('GET', `/orders/track/${bad.body.code}/picture?key=${bad.body.key}`)).status, 404);
  }
});

test('shop settings: opening hours and closed dates are cleaned; an old shop keeps its closed days', async () => {
  const { shop } = (await call('GET', '/shop')).body;
  const week = [null, ['09:00', '17:00'], ['09:00', '17:00'], ['09:00', '17:00'], ['09:00', '17:00'], ['09:00', '17:00'], null];
  const saved = (await call('PUT', '/shop', { token: admin, json: { shop: { ...shop, hours: '', week, closedDates: [{ date: '2027-03-10', name: 'Idd' }, { date: 'x' }], timezone: 'Nowhere' } } })).body.shop;
  assert.deepEqual([saved.hours, saved.closedDays, saved.closedDates, saved.timezone], ['Mon–Fri 09:00–17:00', [0, 6], [{ date: '2027-03-10', name: 'Idd' }], 'Africa/Nairobi']);
  await call('PUT', '/shop', { token: admin, json: { shop } });
});

test('a price list saved by an older PrintHub comes back complete, with its own prices', async () => {
  const { priceList } = (await call('GET', '/shop')).body;
  const old = { ...priceList, rush: { enabled: true, pct: 45, days: 1 }, delivery: { enabled: true, fee: 333, note: 'Within town' } };
  delete old.speeds;
  const write = (v) => pool.query(`INSERT INTO settings (key, value) VALUES ('priceList', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(v)]);
  await write(old);
  const now = (await call('GET', '/shop')).body.priceList;
  assert.deepEqual(now.speeds.map((s) => [s.name, s.pct]), [['Express', 45]]);
  assert.deepEqual(now.delivery.areas.map((a) => [a.name, a.fee]), [['Within town', 333]]);
  await write(priceList);
});

test('only one program can open the built-in database; the lock is free again after it ends', async () => {
  const { onlyOne } = await import('../src/lib/onlyOne.js');
  const os = await import('node:os');
  const path = await import('node:path');
  const { spawn } = await import('node:child_process');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ph-lock-'));
  const code = `const { onlyOne } = await import(${JSON.stringify(new URL('../src/lib/onlyOne.js', import.meta.url).href)}); await onlyOne(${JSON.stringify(dir)}); console.log('has it'); setInterval(() => {}, 1000);`;
  const other = spawn(process.execPath, ['--input-type=module', '-e', code]);
  await new Promise((r) => other.stdout.once('data', r));
  await assert.rejects(onlyOne(dir, 0), { code: 'IN_USE' });
  other.kill('SIGKILL'); // like a crash or a power cut
  await new Promise((r) => other.once('exit', r));
  const lock = await onlyOne(dir, 3000);
  await new Promise((r) => lock.close(r));
  await fs.rm(dir, { recursive: true });
});
