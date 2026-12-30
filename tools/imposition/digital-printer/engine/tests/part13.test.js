// Part 13 tests: fronts and backs, several designs on real sheets, the shop's clock (opening
// hours, holidays, same day), delivery areas and places, and the PIN.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, rgb } from 'pdf-lib';
import {
  DEFAULT_CATALOGUE, DEFAULT_PRICE_LIST, CARD_DEFAULTS, DEFAULT_PRINTER, findProduct, cleanCatalogue, cleanChoice, choiceText, shortSplit,
  pricingContext, priceProduct, productRecipe, cleanPriceList, fullPriceList, deliveryArea,
  guessPages, artFor, cleanDesigns, gangSheets, planCards, buildCardsPdf, runIsWhole, readPdfGeometry,
  readyDate, speedClosed, shopClock, hoursText, cleanWeek, cleanClosedDates, wallTime, closedDateName, dayName,
  readPlace, cleanPlace, mapUrl, pinProblem,
} from '../index.js';

const ctx = pricingContext({});
const product = (id) => findProduct(DEFAULT_CATALOGUE, id);
const cards = product('business-cards');

// ---------- which page is what ----------

// A look: the layout of a design (base) with a few pixels that differ (a name).
const look = (base, name = 0) => Array.from({ length: 300 }, (_, i) => (i >= 40 && i < 52 ? (name * 67 + i * 31) % 256 : base(i)));
const front = (i) => (i % 20 < 6 ? 30 : 240);
const back = (i) => (i % 7 < 3 ? 200 : 60);

test('pages: front and back, one back for all names, pairs, names on one side', () => {
  assert.deepEqual(guessPages([look(front)]).art, [[0, null]]);
  const two = guessPages([look(front), look(back)]);
  assert.deepEqual([two.mode, two.sure, two.art], ['one', true, [[0, 1]]]);
  // Two pages that look the same (a plain white card) are still a front and a back, but we ask.
  const plain = guessPages([look(front, 1), look(front, 2)]);
  assert.deepEqual([plain.mode, plain.sure, plain.art], ['one', false, [[0, 1]]]);
  // The repeating back can be the last page, the first, or in the middle.
  for (const at of [0, 2, 5]) {
    const pages = [1, 2, 3, 4, 5].map((n) => look(front, n));
    pages.splice(at, 0, look(back));
    const g = guessPages(pages);
    assert.deepEqual([g.mode, g.back, g.sure, g.art.length], ['shared', at, true, 5], `back on page ${at + 1}`);
    assert.ok(g.art.every((a) => a[1] === at && a[0] !== at));
  }
  const pairs = guessPages([look(front, 1), look(back), look(front, 2), look(back), look(front, 3), look(back)]);
  assert.deepEqual([pairs.mode, pairs.sure, pairs.art], ['pairs', true, [[0, 1], [2, 3], [4, 5]]]);
  assert.deepEqual(guessPages([1, 2, 3].map((n) => look(front, n))).mode, 'fronts');
  // A product printed on one side: every page is its own design.
  assert.deepEqual(guessPages([look(front), look(back), look(front, 3)], false).art, [[0, null], [1, null], [2, null]]);
  assert.deepEqual(artFor('pairs', 3), [[0, 1], [2, null]]);
});

test('sheets for several designs: not one sheet more than needed, everybody gets enough', () => {
  const count = (designs, up) => {
    const run = gangSheets(designs.map((qty) => ({ qty })), up);
    const got = designs.map(() => 0);
    for (const k of run.kinds) for (const d of k.spots) got[d] += k.count;
    assert.equal(run.sheets, Math.ceil(designs.reduce((a, n) => a + n, 0) / up));
    assert.ok(run.kinds.every((k) => k.spots.length === up));
    designs.forEach((n, i) => assert.ok(got[i] >= n, `design ${i} needs ${n}, gets ${got[i]}`));
    return run;
  };
  assert.deepEqual(count([200, 100, 100], 25).kinds.map((k) => k.count), [8, 4, 4]);
  assert.equal(count([20, 20, 20, 20, 20], 25).sheets, 4);
  count([1, 1, 1], 25);
  count([7, 300, 1, 1, 49, 26], 24);
  count([100000, 3], 21);
  assert.deepEqual(gangSheets([{ qty: 5 }], 0), { sheets: 0, kinds: [] });
});

async function names(n, bleed = 0) {
  const d = await PDFDocument.create();
  for (let i = 0; i < n; i++) d.addPage([((85 + 2 * bleed) * 72) / 25.4, ((55 + 2 * bleed) * 72) / 25.4]).drawRectangle({ x: 0, y: 0, width: 900, height: 900, color: rgb(i / n, 0.3, 0.6) });
  const bytes = await d.save();
  return { bytes, geometry: await readPdfGeometry(bytes) };
}

test('an order with three names opens in the tool with the right fronts and backs, and builds every sheet', async () => {
  const raw = { split: [200, 100, 100], sides: 2, art: [[0, 3], [1, 3], [2, 3]] };
  const quote = priceProduct(cards, raw, ctx);
  assert.deepEqual([quote.sheets, quote.total], [16, 16 * 70 + 300]);
  const recipe = productRecipe(cards, quote.choice, quote);
  assert.deepEqual(recipe.base.designs, [{ front: 0, back: 3, qty: 200 }, { front: 1, back: 3, qty: 100 }, { front: 2, back: 3, qty: 100 }]);
  const { bytes, geometry } = await names(4);
  const base = { ...CARD_DEFAULTS, ...recipe.base };
  const plan = planCards({ geometry, printer: DEFAULT_PRINTER, base });
  // The sheets that were priced are the sheets that get printed.
  assert.deepEqual([plan.run.sheets, plan.sheetsNeeded, plan.layout.count, plan.twoSided], [16, 16, 25, true]);
  assert.deepEqual(plan.art.map((a) => a.page.index), [0, 3, 1, 2]);
  assert.deepEqual(plan.designs.map((d) => [plan.art[d.front].page.index, plan.art[d.back].page.index]), [[0, 3], [1, 3], [2, 3]]);
  // What the screen shows changes with the design; the layout never does.
  const third = planCards({ geometry, printer: DEFAULT_PRINTER, base, design: 2 });
  assert.deepEqual([third.sides.map((p) => p.index), third.layout], [[2, 3], plan.layout]);
  const pdf = await PDFDocument.load(await buildCardsPdf({ sourceBytes: bytes, plan }));
  assert.equal(pdf.getPageCount(), 32); // every sheet, front and back: print the file once
  assert.equal(runIsWhole(plan), true);
  // A huge run: each different sheet once.
  const huge = planCards({ geometry, printer: DEFAULT_PRINTER, base: { ...base, designs: base.designs.map((d) => ({ ...d, qty: 25000 })) } });
  assert.equal(runIsWhole(huge), false);
  assert.equal((await PDFDocument.load(await buildCardsPdf({ sourceBytes: bytes, plan: huge }))).getPageCount(), 6);
});

test('one design can swap its front and back; a missing back stays white; wrong pages are not used', async () => {
  const { bytes, geometry } = await names(3);
  const plan = (designs, edge = 'full') => planCards({ geometry, printer: DEFAULT_PRINTER, base: { ...CARD_DEFAULTS, sheet: 'SRA3', size: { w: 85, h: 55 }, edge, designs } });
  const swapped = plan([{ front: 1, back: 0, qty: 100 }]);
  assert.deepEqual([swapped.sides.map((p) => p.index), swapped.run, swapped.settings.copies], [[1, 0], null, 100]);
  const art = (p) => p.art.map(() => ({ bytes: null }));
  assert.ok(art(swapped).length === 2);
  const half = plan([{ front: 0, back: null, qty: 25 }, { front: 1, back: 2, qty: 25 }], 'touch');
  assert.equal(half.twoSided, true);
  assert.equal((await PDFDocument.load(await buildCardsPdf({ sourceBytes: bytes, plan: half }))).getPageCount(), 4);
  // Page 9 is not in the file: the list is ignored, never half used.
  assert.equal(plan([{ front: 9, back: null, qty: 1 }]).designs, null);
  assert.equal(cleanDesigns([{ front: 0, back: 7, qty: 1 }], 3), null);
  // The same layout for every design, also when only one of them has colour at the edge.
  for (const edge of [null, 'border', 'full', 'touch']) {
    const both = [0, 1].map((design) => planCards({ geometry, printer: DEFAULT_PRINTER, design, inkTouches: design === 1, base: { ...CARD_DEFAULTS, sheet: 'SRA3', edge, designs: [{ front: 0, back: null, qty: 9 }, { front: 1, back: null, qty: 9 }] } }));
    assert.deepEqual(both[0].layout, both[1].layout);
  }
});

test('the page list in a choice is checked and follows the number of designs', () => {
  const c = (raw) => cleanChoice(cards, raw);
  assert.deepEqual(c({ art: [[1, 0]] }).art, [[1, 0]]);
  assert.equal(c({ art: [[0, 1], [2, 1]] }).art, undefined); // two designs in the list, one in the order
  assert.equal(c({ split: [100, 100], art: [[0, 2]] }).art, undefined);
  assert.equal(c({ split: [100, 100], art: [[0, 'x'], [1, 2]] }).art, undefined);
  assert.equal(c({ split: [100, 100], art: 'nonsense' }).art, undefined);
  assert.deepEqual(c({ split: [100, 100], sides: 1, art: [[0, 2], [1, 2]] }).art, [[0, null], [1, null]]); // one side: no backs
  // Ordered again for more: the shares and the pages stay together.
  const more = c({ split: [200, 100], quantity: 600, art: [[0, 2], [1, 2]] });
  assert.deepEqual([more.split, more.art], [[400, 200], [[0, 2], [1, 2]]]);
  assert.equal(shortSplit(Array(40).fill(1)), '40 × 1');
  assert.equal(shortSplit([1, 2, 3, 4, 5, 6, 7, 8, 9]), '1 + 2 + 3 + 4 + 5 + 6 + 7 + …');
  assert.match(choiceText(cards, more, ctx.priceList), /2 different designs \(400 \+ 200\)/);
});

test('forty certificates with forty names are cut as one job', () => {
  const p = product('certificates');
  const q = priceProduct(p, { split: Array(40).fill(1), art: Array.from({ length: 40 }, (_, i) => [i, null]) }, ctx);
  assert.deepEqual([q.sheets, q.total], [20, 20 * 45 + 100]);
  assert.equal(priceProduct({ ...p, cutOnce: false }, { split: Array(40).fill(1) }, ctx).total, 900 + 4000);
  assert.equal(cleanCatalogue({ products: [p] }).products[0].cutOnce, true);
});

// ---------- the shop's clock ----------

const at = (text) => new Date(`${text}:00+03:00`); // Nairobi
const wall = (date) => {
  const w = wallTime(date, 'Africa/Nairobi');
  return `${w.y}-${String(w.m).padStart(2, '0')}-${String(w.d).padStart(2, '0')} ${String(Math.floor(w.min / 60)).padStart(2, '0')}:${String(w.min % 60).padStart(2, '0')}`;
};
const ready = (from, days, opts, shop = {}) => wall(readyDate(at(from), days, shop, opts));

test('ready dates: closing time, weekends, late orders, holidays, always in Nairobi time', () => {
  assert.equal(ready('2027-02-01T10:00', 1), '2027-02-02 18:00'); // Monday -> Tuesday, closing time
  assert.equal(ready('2027-02-05T10:00', 1), '2027-02-06 14:00'); // Friday -> Saturday closes at 14:00
  assert.equal(ready('2027-02-06T10:00', 1), '2027-02-08 18:00'); // Saturday -> Monday
  assert.equal(ready('2027-02-01T20:00', 1), '2027-02-03 18:00'); // after closing: work starts tomorrow
  assert.equal(ready('2027-02-07T10:00', 1), '2027-02-09 18:00'); // on Sunday: work starts Monday
  // 01:30 at night in Nairobi is still "yesterday" for a server in Europe.
  assert.equal(ready('2027-02-02T01:30', 1), '2027-02-03 18:00');
  assert.equal(ready('2027-02-02T01:30', 0), '2027-02-02 18:00');
  // New Year's Day 2027 is a Friday; Good Friday and Easter Monday move every year.
  assert.equal(ready('2026-12-31T10:00', 1), '2027-01-02 14:00');
  assert.equal(ready('2027-03-25T10:00', 1), '2027-03-27 14:00');
  assert.equal(ready('2027-03-27T10:00', 1), '2027-03-30 18:00');
  assert.equal(closedDateName({ y: 2026, m: 4, d: 3 }, shopClock({})), 'Good Friday');
  assert.equal(closedDateName({ y: 2025, m: 4, d: 21 }, shopClock({})), 'Easter Monday');
  // A date the shop adds itself.
  assert.equal(ready('2027-03-09T10:00', 1, {}, { closedDates: [{ date: '2027-03-10', name: 'Idd-ul-Fitr' }] }), '2027-03-11 18:00');
  assert.equal(dayName(at('2027-02-02T01:30'), at('2027-02-01T23:30')), 'tomorrow');
});

test('same day: before the cut-off, when the shop is open', () => {
  const same = { days: 0, before: '11:00', by: '17:00' };
  const closed = (t, shop = {}, grace) => speedClosed(same, at(t), shop, grace);
  assert.equal(closed('2027-02-01T10:59'), '');
  assert.equal(closed('2027-02-01T06:00'), ''); // before opening is fine
  assert.equal(closed('2027-02-01T11:00'), 'Order before 11:00');
  assert.equal(closed('2027-02-01T11:10', {}, 15), ''); // still typing when it struck eleven
  assert.equal(closed('2027-02-07T09:00'), 'We are closed today');
  assert.equal(closed('2027-01-01T09:00'), 'We are closed today');
  assert.equal(speedClosed({ days: 0 }, at('2027-02-06T14:00'), {}), 'Order before 14:00'); // no cut-off: closing time
  assert.equal(ready('2027-02-01T10:00', 0, same), '2027-02-01 17:00');
  assert.equal(ready('2027-02-06T10:00', 0, same), '2027-02-06 14:00'); // Saturday closes at 14:00: never later
  // Next day, ordered after its cut-off of 16:00: one day later.
  assert.equal(ready('2027-02-01T15:00', 1, { before: '16:00', by: '17:00' }), '2027-02-02 17:00');
  assert.equal(ready('2027-02-01T16:30', 1, { before: '16:00', by: '17:00' }), '2027-02-03 17:00');
});

test('opening hours: old shops still work, nonsense is repaired', () => {
  assert.equal(hoursText(shopClock({}).week), 'Mon–Fri 08:00–18:00, Sat 08:00–14:00');
  assert.equal(hoursText(cleanWeek(undefined, [0, 6])), 'Mon–Fri 08:00–18:00');
  assert.equal(hoursText(cleanWeek([['9:00', '13:00'], null, null, null, null, null, null])), 'Sun 09:00–13:00');
  assert.deepEqual(cleanWeek(Array(7).fill(null)), cleanWeek(undefined)); // never closed for ever
  assert.equal(cleanWeek([null, ['18:00', '08:00'], ['08:00', '17:00'], null, null, null, null])[1], null);
  assert.deepEqual(cleanClosedDates([{ date: '13-40' }, { date: '2027-03-10', name: 'Idd' }, { date: 'easter-2' }, null]).map((d) => d.date), ['2027-03-10', 'easter-2']);
  assert.equal(shopClock({ timezone: 'Mars/Base' }).tz, 'Africa/Nairobi');
});

// ---------- faster, delivery ----------

test('faster options: only what the product and the job size allow', () => {
  const ids = (id, raw) => priceProduct(product(id), raw, ctx).speeds.map((s) => s.id);
  assert.deepEqual(ids('business-cards', { quantity: 100 }), ['same-day']); // normal is tomorrow already
  assert.deepEqual(ids('invitation-cards', { quantity: 100 }), ['same-day', 'next-day']);
  assert.deepEqual(ids('books', { quantity: 1 }), ['next-day']); // glue must dry: never the same day
  assert.deepEqual(ids('business-cards', { quantity: 3000 }), []); // 120 sheets
  const fast = priceProduct(cards, { quantity: 100 }, ctx, { speed: 'same-day' });
  assert.deepEqual([fast.total, fast.days, fast.speedName, fast.by], [380 + 120, 0, 'Same day', '17:00']); // 30% = 114 -> 120
  // A speed that does not exist, or not for this job, costs nothing and promises nothing.
  assert.deepEqual([priceProduct(cards, { quantity: 100 }, ctx, { speed: 'magic' }).speed, priceProduct(product('books'), { quantity: 1 }, ctx, { speed: 'same-day' }).speed], ['standard', 'standard']);
});

test('delivery: a price for each area, or the shop tells it', () => {
  const total = (area) => priceProduct(cards, { quantity: 100 }, ctx, { delivery: 'deliver', area }).total;
  assert.deepEqual([total('cbd'), total('rongai')], [530, 780]);
  const other = priceProduct(cards, { quantity: 100 }, ctx, { delivery: 'deliver', area: 'other' });
  assert.deepEqual([other.total, other.deliveryAsk], [380, true]);
  assert.equal(deliveryArea({ delivery: { areas: [{ id: 'a', name: 'A', fee: 1 }] } }, undefined).id, 'a');
  // A price list saved with one fee.
  const old = fullPriceList({ delivery: { enabled: true, fee: 200, note: 'Within Thika' }, rush: { enabled: false, pct: 30, days: 1 } });
  assert.deepEqual([old.delivery.areas, old.speeds], [[{ id: 'town', name: 'Within Thika', fee: 200 }], []]);
  const clean = cleanPriceList(DEFAULT_PRICE_LIST);
  assert.deepEqual(cleanPriceList(clean), clean);
  assert.throws(() => cleanPriceList({ ...DEFAULT_PRICE_LIST, speeds: [{ name: 'X', before: '25:00' }] }), /time like 11:00/);
  assert.throws(() => cleanPriceList({ ...DEFAULT_PRICE_LIST, delivery: { enabled: true, areas: [] } }), /at least one area/);
  assert.throws(() => cleanPriceList({ ...DEFAULT_PRICE_LIST, delivery: { enabled: true, areas: [{ name: 'CBD', fee: -1 }] } }), /0 or more/);
});

test('places: the phone\'s location or a real Google Maps link, nothing else', () => {
  assert.deepEqual(readPlace('https://www.google.com/maps/place/X/@-1.28,36.82,17z/data=!3d-1.2841!4d36.8233'), { lat: -1.2841, lng: 36.8233 });
  assert.deepEqual(readPlace('I am here https://maps.google.com/?q=-1.2841,36.8233 ok'), { lat: -1.2841, lng: 36.8233 });
  assert.deepEqual(readPlace('https://maps.app.goo.gl/abC123'), { link: 'https://maps.app.goo.gl/abC123' });
  for (const bad of ['https://evil.com/maps?q=-1.2,36.8', 'https://google.com.evil.com/maps', 'https://maps.google.evil/maps', 'http://maps.app.goo.gl/x', 'javascript:alert(1)', 'https://www.google.com/url?q=https://evil.com', 'https://a@maps.app.goo.gl/x', 'Kimathi Street', '']) {
    assert.equal(readPlace(bad), null, bad);
  }
  assert.deepEqual(cleanPlace({ lat: '-1.28412345678', lng: 36.8, acc: 12.4, extra: 'x' }), { lat: -1.284123, lng: 36.8, acc: 12 });
  for (const bad of [{ lat: 91, lng: 1 }, { lat: 0, lng: 0 }, { lat: null, lng: null }, { link: 'https://evil.com' }, 'x', null]) assert.equal(cleanPlace(bad), null);
  assert.match(mapUrl({ lat: -1.28, lng: 36.8 }), /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=-1\.28,36\.8$/);
});

test('PIN: four numbers, not an easy one, not from the phone number', () => {
  assert.equal(pinProblem('7391', '+254712345678'), '');
  for (const bad of ['', '123', '12345', 'abcd', '1111', '1234', '9876', '7890', '2580', '2026', '5678', '0712']) assert.ok(pinProblem(bad, '+254712345678'), bad);
});
