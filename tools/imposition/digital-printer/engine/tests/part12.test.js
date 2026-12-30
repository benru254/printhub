// Part 12 tests: the shop's own price rules. SRA3 sheets, cutting per artwork, a smallest
// quantity, any lamination on one or both sides, the shop's own services, several names in
// one order, and cards that touch when their edge is one colour.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, rgb } from 'pdf-lib';
import {
  DEFAULT_CATALOGUE, DEFAULT_PRICE_LIST, CARD_DEFAULTS, DEFAULT_PRINTER, findProduct, cleanCatalogue, cleanChoice, choiceText,
  pricingContext, priceProduct, priceLadder, productRecipe, productSummary, cleanPriceList, fullPriceList, quotePrice, sheetFactor,
  servicesFor, serviceLine, SERVICE_UNITS, planCards, buildCardsPdf, getCardWarnings, readPdfGeometry, oneColourEdge, checkArtwork,
} from '../index.js';

const ctx = pricingContext({});
const product = (id) => findProduct(DEFAULT_CATALOGUE, id);
const cards = product('business-cards');
const total = (choice, c = ctx, p = cards) => priceProduct(p, choice, c).total;
const withList = (patch) => pricingContext({ priceList: { ...DEFAULT_PRICE_LIST, ...patch } });

test('A3 and SRA3 cost the same, A4 is half', () => {
  assert.deepEqual([sheetFactor(297, 420), sheetFactor(320, 450), sheetFactor(450, 320), sheetFactor(210, 297)], [1, 1, 1, 0.5]);
  const one = (w, h) => quotePrice({ groups: [{ sheets: 10, sheetW: w, sheetH: h, sides: 2 }], cut: 'none' }, { paper: 'card300' }).total;
  assert.deepEqual([one(320, 450), one(297, 420), one(210, 297)], [700, 700, 350]);
});

test('the shop\'s example: 280 + 100 cutting, matt + 160, round corners + 100', () => {
  assert.equal(total({ quantity: 100 }), 380);
  assert.equal(total({ quantity: 100, laminate: 'matt' }), 540);
  assert.equal(total({ quantity: 100, laminate: 'matt', services: ['round-corners'] }), 640);
  const q = priceProduct(cards, { quantity: 100, laminate: 'matt', services: ['round-corners'] }, ctx);
  assert.deepEqual(q.lines.map((l) => [l.label, l.amount]), [['Printing', 280], ['Matt lamination', 160], ['Cutting', 100], ['Rounded corners', 100]]);
});

test('cutting is paid once per artwork, whatever the quantity', () => {
  const cutting = (choice) => priceProduct(cards, choice, ctx).lines.find((l) => l.key === 'cutting').amount;
  assert.deepEqual([cutting({ quantity: 100 }), cutting({ quantity: 1000 })], [100, 100]);
  assert.equal(cutting({ split: [100, 100, 100, 100, 100] }), 500);
  assert.equal(total({ split: [100, 100, 100, 100, 100] }), 1900); // 500 cards = 20 sheets × 70 + 5 × 100
});

test('fewer than the smallest quantity costs the same as the smallest quantity', () => {
  const q = priceProduct(cards, { quantity: 20 }, ctx);
  assert.deepEqual([q.total, q.minQty, q.pricedAs, q.quantity, q.sheets], [380, 100, 100, 20, 1]);
  // The smallest quantity counts for the whole order: 5 names with 20 each is fine.
  const five = priceProduct(cards, { split: [20, 20, 20, 20, 20] }, ctx);
  assert.deepEqual([five.total, five.minQty], [280 + 500, undefined]);
  // Round corners are paid for the cards that are really made.
  assert.equal(total({ quantity: 20, services: ['round-corners'] }), 400);
  // Never dearer for fewer.
  for (const services of [[], ['round-corners']]) {
    let last = 0;
    for (let n = 1; n <= 1300; n += 7) {
      const t = total({ quantity: n, services });
      assert.ok(t >= last, `${n} cards cost ${t}, fewer cost ${last}`);
      last = t;
    }
  }
});

test('lamination: both sides when both are printed, one or both when one is', () => {
  assert.equal(total({ quantity: 100, sides: 1 }), 300);
  assert.equal(total({ quantity: 100, sides: 1, laminate: 'gloss' }), 380);
  assert.equal(total({ quantity: 100, sides: 1, laminate: 'gloss', laminateSides: 2 }), 460);
  // Printed on both sides: "one side" cannot be chosen.
  assert.equal(cleanChoice(cards, { sides: 2, laminate: 'gloss', laminateSides: 1 }).laminateSides, undefined);
  assert.equal(total({ quantity: 100, sides: 2, laminate: 'gloss', laminateSides: 1 }), 540);
  assert.match(choiceText(cards, cleanChoice(cards, { sides: 1, laminate: 'matt' }), ctx.priceList), /matt lamination on one side/);
});

test('the shop adds its own lamination; one it removed is never charged', () => {
  const list = withList({ laminates: [...DEFAULT_PRICE_LIST.laminates, { id: 'velvet', name: 'Soft touch', price: 45 }] });
  const p = { ...cards, laminate: ['none', 'matt', 'velvet'] };
  assert.equal(total({ quantity: 100, laminate: 'velvet' }, list, p), 380 + 4 * 2 * 45);
  const gone = priceProduct(p, { quantity: 100, laminate: 'velvet' }, ctx);
  assert.deepEqual([gone.total, gone.choice.laminate], [380, 'none']);
});

test('services: every way of charging', () => {
  const job = { pieces: 250, sheets: 10, sides: 2, sqm: 3, artworks: 4, base: 1000 };
  const cost = (per, price, more) => serviceLine({ id: 'x', name: 'X', per, price, ...more }, job).amount;
  assert.deepEqual(Object.keys(SERVICE_UNITS).map((per) => cost(per, 10)), [2500, 30, 100, 200, 30, 40, 10, 100]);
  assert.equal(cost('piece', 1, { min: 400 }), 400); // smallest charge
  // Only for the products the shop chose, never a kind that makes no sense, never one switched off.
  const list = { ...DEFAULT_PRICE_LIST, services: [
    { id: 'a', name: 'A', per: 'piece', price: 1, products: [] }, { id: 'b', name: 'B', per: 'sheet', price: 1, products: [] },
    { id: 'c', name: 'C', per: 'sqm', price: 1, products: [] }, { id: 'd', name: 'D', per: 'job', price: 1, products: ['flyers'] },
    { id: 'e', name: 'E', per: 'job', price: 1, products: [], active: false },
  ] };
  assert.deepEqual(servicesFor(cards, list).map((s) => s.id), ['a', 'b']);
  assert.deepEqual(servicesFor(product('banners'), list).map((s) => s.id), ['a', 'c']);
  // A phone cannot order what the shop does not offer.
  assert.equal(priceProduct(cards, { quantity: 100, services: ['d', 'fake', 'round-corners', 'round-corners'] }, ctx).lines.filter((l) => l.key === 'service').length, 1);
  // Large format takes services too.
  const big = pricingContext({ priceList: { ...DEFAULT_PRICE_LIST, services: list.services } });
  assert.equal(total({ size: '1x2', quantity: 1, finish: {}, services: ['c'] }, big, product('banners')), 1410);
});

test('a pinned price still adds lamination and services as their own lines', () => {
  const p = { ...cards, priceTable: [{ qty: 100, price: 500 }] };
  const q = priceProduct(p, { quantity: 100, laminate: 'matt', services: ['round-corners'] }, ctx);
  assert.deepEqual(q.lines.map((l) => [l.label, l.amount]), [['Business cards', 500], ['Matt lamination', 160], ['Rounded corners', 100]]);
  assert.equal(q.total, 760);
});

test('several names: shares are kept when another total is ordered', () => {
  assert.deepEqual(cleanChoice(cards, { split: [200, 100, 100] }).quantity, 400);
  const more = cleanChoice(cards, { split: [200, 100, 100], quantity: 1000 });
  assert.deepEqual([more.split, more.quantity, more.designs], [[500, 250, 250], 1000, 3]);
  const odd = cleanChoice(cards, { split: [1, 1, 1], quantity: 100 });
  assert.equal(odd.split.reduce((a, n) => a + n, 0), 100);
  assert.equal(cleanChoice(cards, { split: [1, 1, 1], quantity: 2 }).quantity, 3); // never fewer than one each
  assert.equal(cleanChoice(cards, { split: [50] }).split, undefined);
  assert.match(choiceText(cards, more, ctx.priceList), /3 different designs \(500 \+ 250 \+ 250\)/);
  assert.deepEqual(priceLadder(cards, { split: [100, 100] }, ctx).map((r) => r.total), [480, 760, 1600, 3000]);
  assert.equal(priceProduct({ ...product('flyers') }, { quantity: 5000, designs: 3 }, ctx).route, 'digital'); // no plates per name
  const s = productSummary(cards, more, priceProduct(cards, more, ctx), ctx.priceList);
  assert.deepEqual([s.designs, s.split], [3, [500, 250, 250]]);
});

test('touching cards: 25 on an SRA3 when the edge is one colour, fewer when it is not', async () => {
  const touch = priceProduct(cards, { quantity: 100 }, ctx);
  const spaced = priceProduct(cards, { quantity: 100, touch: false }, ctx);
  assert.deepEqual([touch.ups, touch.total, spaced.ups, spaced.total], [25, 380, 21, 450]);
  const r = productRecipe(cards, touch.choice, touch);
  assert.deepEqual([r.base.edge, r.base.sheet, productRecipe(cards, spaced.choice, spaced).base.edge], ['touch', 'SRA3', 'full']);
  // The tool prints the same layout, and the PDF is really made; with and without bleed in the file.
  for (const bleed of [0, 3]) {
    const d = await PDFDocument.create();
    for (let i = 0; i < 2; i++) d.addPage([((85 + 2 * bleed) * 72) / 25.4, ((55 + 2 * bleed) * 72) / 25.4]).drawRectangle({ x: 0, y: 0, width: 900, height: 900, color: rgb(0, 0.3, 0.6) });
    const bytes = await d.save();
    const plan = planCards({ geometry: await readPdfGeometry(bytes), printer: DEFAULT_PRINTER, base: { ...CARD_DEFAULTS, ...r.base }, inkTouches: true });
    assert.deepEqual([plan.layout.count, plan.sheetsNeeded, plan.madeBleed, plan.layout.gap], [25, 4, null, 0]);
    assert.equal(plan.layout.effBleed, plan.sourceBleed > 0 ? 1 : 0);
    const notes = getCardWarnings({ plan, geometry: await readPdfGeometry(bytes) }).map((n) => n.id);
    assert.ok(notes.includes('touching') && !notes.includes('no-bleed-ink') && !notes.includes('shared-cuts'), notes.join());
    assert.ok((await buildCardsPdf({ sourceBytes: bytes, plan })).length > 500);
  }
});

test('edge check: one colour, white, a stripe, a photo', () => {
  const w = 340;
  const h = 220;
  const paint = (f) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...f(x, y), 255], (y * w + x) * 4);
    return oneColourEdge({ data, width: w, height: h, pxPerMm: 4 }).one;
  };
  const inside = (x, y) => x > 20 && x < w - 20 && y > 20 && y < h - 20;
  assert.equal(paint((x, y) => (inside(x, y) ? [255, 200, 0] : [20, 60, 140])), true);
  assert.equal(paint((x, y) => (inside(x, y) ? [0, 0, 0] : [255, 255, 255])), true);
  assert.equal(paint((x, y) => (y > h - 30 ? [200, 0, 0] : [255, 255, 255])), false); // a red bar at the bottom
  assert.equal(paint((x, y) => [x % 256, y, 90]), false);
  assert.equal(paint((x, y) => (x < 2 && y > 100 && y < 140 ? [0, 0, 0] : [255, 255, 255])), false); // a mark on the left edge
});

test('price list: old lists still work, new parts are checked', () => {
  const old = fullPriceList({ v: 2, papers: DEFAULT_PRICE_LIST.papers, laminate: { matt: 33, gloss: 44 }, cutting: { perJob: 150, perSheet: 2 } });
  assert.deepEqual(old.laminates.map((l) => l.price), [33, 44]);
  assert.deepEqual(old.cutting, { perArtwork: 150, perSheet: 2 });
  const clean = cleanPriceList({ ...DEFAULT_PRICE_LIST, services: [{ name: ' Creasing ', per: 'hundred', price: '50', min: '', products: ['flyers'], note: 'Folds cleanly' }], laminates: [] });
  assert.deepEqual(clean.services, [{ id: 'service1', name: 'Creasing', per: 'hundred', price: 50, products: ['flyers'], note: 'Folds cleanly' }]);
  assert.deepEqual(clean.laminates, []);
  assert.throws(() => cleanPriceList({ ...DEFAULT_PRICE_LIST, services: [{ name: 'X', per: 'magic', price: 1 }] }), /how it is charged/);
  assert.throws(() => cleanPriceList({ ...DEFAULT_PRICE_LIST, services: [{ name: '', per: 'job', price: 1 }] }), /enter a name/);
  assert.throws(() => cleanPriceList({ ...DEFAULT_PRICE_LIST, laminates: [{ name: 'Matt', price: -1 }] }), /0 or more/);
  assert.deepEqual(cleanPriceList(clean), clean); // saving twice changes nothing
  const cat = cleanCatalogue(DEFAULT_CATALOGUE);
  assert.deepEqual([cat.products[0].minQty, cat.products[0].touch, cat.products[0].sizes.length], [100, true, 6]);
  assert.deepEqual(cleanCatalogue(cat), cat);
});

test('the file decides: one page = one side, two pages = both sides', async () => {
  const geometry = async (pages) => {
    const d = await PDFDocument.create();
    for (let i = 0; i < pages; i++) d.addPage([(85 * 72) / 25.4, (55 * 72) / 25.4]);
    return readPdfGeometry(await d.save());
  };
  const ask = async (pages, sides) => checkArtwork({ product: cards, choice: cleanChoice(cards, { sides }), geometry: await geometry(pages) });
  assert.equal((await ask(1, 2)).suggest.sides, 1);
  assert.equal((await ask(2, 1)).suggest.sides, 2);
  assert.deepEqual([(await ask(1, 1)).suggest.sides, (await ask(2, 2)).suggest.sides], [undefined, undefined]);
  assert.equal((await ask(1, 1)).level, 'good');
});
