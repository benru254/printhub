// Part 11 tests: the price is worked out from the sheets that really get printed, white
// border or colour to the edge, ordering more never costs less, and agreed prices on repeats.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, rgb } from 'pdf-lib';
import {
  DEFAULT_CATALOGUE, DEFAULT_PRICE_LIST, SHEET_ORDER, CARD_DEFAULTS, findProduct, activeProducts, cleanCatalogue, cleanChoice, choiceText,
  pricingContext, priceProduct, priceLadder, edgeOptions, settleChoice, productRecipe, applyAgreed,
  planCards, planCutStack, planBooklet, planPerfectBound, buildCardsPdf, buildCutStackPdf, buildBookletPdf, cardStartState, computeBorderLayout,
  getCardWarnings, readPdfGeometry, normalizePrinter, pieceDrawing, placeOnSheet,
} from '../index.js';

const ctx = pricingContext({});
const product = (id) => findProduct(DEFAULT_CATALOGUE, id);
const pdfs = new Map();
async function file(w, h, pages) {
  const key = `${w}x${h}x${pages}`;
  if (!pdfs.has(key)) {
    const d = await PDFDocument.create();
    for (let i = 0; i < pages; i++) d.addPage([(w * 72) / 25.4, (h * 72) / 25.4]).drawRectangle({ x: 0, y: 0, width: 3000, height: 3000, color: rgb(0.2, 0.4, 0.8) });
    const bytes = await d.save();
    pdfs.set(key, { bytes, geometry: await readPdfGeometry(bytes) });
  }
  return pdfs.get(key);
}

// What the operator's tool prints when it opens this order. Returns the sheets of paper.
async function toolSheets(p, q, shop, bleed) {
  const c = q.choice;
  const r = productRecipe(p, c, q);
  const start = cardStartState(shop.printer, null).base;
  const base = { ...start, ...r.base };
  const pages = p.kind === 'booklet' ? c.pages : p.kind === 'pad' ? 1 : c.sides;
  const { geometry } = await file(c.w + 2 * bleed, c.h + 2 * bleed, pages);
  const args = { geometry, base, overrides: r.overrides, printer: shop.printer, customSheets: shop.customSheets };
  if (r.tool === 'cards') return planCards(args).sheetsNeeded;
  if (r.tool === 'cutstack') {
    const plan = planCutStack({ ...args, numbering: r.extra.numbering, mode: r.extra.mode });
    return plan.sheets * plan.parts;
  }
  if (r.tool === 'booklet') return planBooklet({ ...args, booklet: r.extra.booklet }).pressSheets;
  return planPerfectBound({ ...args, book: r.extra.book }).pressSheets;
}

const shops = {
  'A3 printer': ctx,
  'SRA3 press': pricingContext({ printers: [normalizePrinter({ id: 's', name: 'SRA3', sheets: ['SRA3', 'A3'], defaultSheet: 'SRA3', margins: { top: 6, right: 4, bottom: 4, left: 4 } }, SHEET_ORDER)] }),
  'A4 printer': pricingContext({ printers: [normalizePrinter({ id: 'o', name: 'Office', sheets: ['A4'], defaultSheet: 'A4', margins: { top: 4, right: 4, bottom: 4, left: 4 } }, SHEET_ORDER)] }),
};

for (const [name, shop] of Object.entries(shops)) {
  test(`${name}: every product is priced on the sheets the tool really prints`, async () => {
    let checked = 0;
    for (const p of activeProducts(DEFAULT_CATALOGUE).filter((x) => x.kind !== 'area')) {
      for (const size of p.sizes) {
        const edges = edgeOptions(p, { size: size.id }, shop);
        for (const edge of edges.length ? edges.map((e) => e.edge) : [undefined]) {
          const q = priceProduct(p, { size: size.id, edge, quantity: 40, pages: p.kind === 'booklet' ? 48 : undefined }, shop);
          if (q.onRequest || q.route !== 'digital' || q.pricedAs) continue;
          const priced = q.spec.groups.reduce((a, g) => a + (g.label === 'Cover' && p.binding !== 'glue' ? 0 : g.sheets), 0);
          const covers = q.spec.groups.filter((g) => g.label === 'Cover').reduce((a, g) => a + g.sheets, 0);
          for (const bleed of [0, 3]) {
            const real = await toolSheets(p, q, shop, bleed);
            // A stapled booklet's file holds the cover too: inside sheets + cover sheets = all its sheets.
            const expected = p.kind === 'booklet' ? (p.binding === 'glue' ? priced - covers : priced + covers) : priced;
            if (p.binding === 'glue') assert.ok(real <= expected && real >= expected - 40, `${p.name} ${size.name}: priced ${expected}, printed ${real}`);
            else assert.equal(real, expected, `${p.name} ${size.name} ${edge} (${bleed} mm bleed): priced ${expected}, printed ${real}`);
            checked++;
          }
        }
      }
    }
    assert.ok(checked > 20, `${checked} checks`);
  });
}

test('ordering more never costs less, for every product up to 3,000', () => {
  for (const p of activeProducts(DEFAULT_CATALOGUE)) {
    const withTable = { ...p, priceTable: [{ qty: 10, price: 900 }, { qty: 100, price: 800 }, { qty: 500, price: 4000 }] };
    for (const prod of [p, withTable]) {
      let last = 0;
      for (let q = 1; q <= 3000; q += q < 60 ? 1 : 13) {
        const t = priceProduct(prod, { quantity: q }, ctx).total;
        assert.ok(t >= last, `${p.name}: ${q} costs ${t}, fewer cost ${last}`);
        last = t;
      }
    }
  }
});

test('just under a cheaper step: the customer gets that price and is told', () => {
  const posters = product('posters');
  const a = priceProduct(posters, { quantity: 999 }, ctx);
  const b = priceProduct(posters, { quantity: 1000 }, ctx);
  assert.deepEqual([a.total, a.pricedAs, a.route, b.pricedAs], [b.total, 1000, 'offset', undefined]);
  assert.equal(priceProduct(posters, { quantity: 10 }, ctx).pricedAs, undefined);
});

test('white border: 4 A5 on an A3, all inside the printer\'s reach', async () => {
  const printer = ctx.printer;
  const { bytes, geometry } = await file(148, 210, 2);
  const base = { ...CARD_DEFAULTS, size: { w: 148, h: 210 }, sheet: 'A3', edge: 'border' };
  const plan = planCards({ geometry, base, printer, inkTouches: true });
  assert.deepEqual([plan.layout.count, plan.border.wholeSheet, plan.border.shrunk, plan.border.mm], [4, true, true, 5]);
  assert.ok(plan.border.scale > 0.92 && plan.border.scale < 1);
  // Nothing of the design falls in the strip the printer can't print, front and back.
  for (const back of [false, true]) {
    for (const slot of plan.layout.slots) {
      const at = placeOnSheet(slot, pieceDrawing(plan.fits[0], 0, geometry.pages[0]), back, 297, 420, 'book');
      assert.ok(at.cx - at.halfW >= 5 - 0.01 && at.cx + at.halfW <= 292.01 && at.cy - at.halfH >= 5 - 0.01 && at.cy + at.halfH <= 415.01);
    }
  }
  const pdf = await PDFDocument.load(await buildCardsPdf({ sourceBytes: bytes, plan }));
  assert.equal(pdf.getPageCount(), 2);
  // A design that is already white at its edges keeps its real size.
  const calm = planCards({ geometry, base, printer });
  assert.deepEqual([calm.layout.count, calm.border.shrunk, calm.fits[0].scale], [4, false, 1]);
  assert.equal(planCards({ geometry, base, printer, inkNear: true }).border.shrunk, true);
  const notes = getCardWarnings({ plan, geometry }).map((n) => n.id);
  assert.ok(notes.includes('white-border') && !notes.includes('no-bleed-ink') && !notes.includes('marks-off'));
});

test('colour to the edge: always real bleed, so fewer fit', async () => {
  const { geometry } = await file(148, 210, 1);
  const plan = planCards({ geometry, base: { ...CARD_DEFAULTS, size: { w: 148, h: 210 }, sheet: 'A3', edge: 'full' }, printer: ctx.printer });
  assert.deepEqual([plan.layout.count, plan.madeBleed, plan.layout.effBleed, plan.border], [2, 'mirror', 3, null]);
  // Stickers are cut by a machine: a white border is never used for them.
  const sticker = planCards({ geometry, base: { ...CARD_DEFAULTS, size: { w: 50, h: 50 }, sheet: 'A3', edge: 'border', cutter: 'plotter' }, printer: ctx.printer });
  assert.equal(sticker.border, null);
  // A wide unprintable edge would need an ugly border: then only the normal layout is used.
  const wide = computeBorderLayout({ sheetW: 297, sheetH: 420, itemW: 148, itemH: 210, margins: 15, marks: true, allowRotate: true });
  assert.deepEqual([wide.count, wide.wholeSheet], [2, false]);
});

test('an A3 poster: cut from SRA3 with colour to the edge, white border on real A3 paper', () => {
  const p = product('posters');
  const a3 = pricingContext({ printers: [normalizePrinter({ measured: true, sheets: ['A3', 'A4'], defaultSheet: 'A3' }, SHEET_ORDER)] });
  // SRA3 (the shop's paper) has room for the bleed: printed bigger, then cut to exactly A3.
  assert.deepEqual(edgeOptions(p, { size: 'A3' }, ctx), [{ edge: 'full', count: 1 }, { edge: 'border', count: 1 }]);
  const cut = priceProduct(p, { size: 'A3', quantity: 10 }, ctx);
  assert.deepEqual([cut.sheets, cut.sheetId, cut.spec.cut, cut.choice.edge], [10, 'SRA3', 'guillotine', 'full']);
  assert.deepEqual(edgeOptions(p, { size: 'A3' }, a3), [{ edge: 'border', count: 1 }]);
  // Asking for the impossible gives what can be made; a press with SRA3 paper can do both.
  assert.equal(settleChoice(p, { size: 'A3', edge: 'full' }, a3).edge, 'border');
  assert.deepEqual(edgeOptions(p, { size: 'A3' }, shops['SRA3 press']).map((e) => e.edge), ['full', 'border']);
  assert.deepEqual(edgeOptions(p, { size: 'A4' }, a3).map((e) => e.count), [1, 2]);
  const q = priceProduct(p, { size: 'A3', quantity: 10 }, a3);
  assert.deepEqual([q.sheets, q.spec.cut, q.choice.edge], [10, 'none', 'border']);
});

test('the edge is a real choice with its own price', () => {
  const flyers = product('flyers');
  const border = priceProduct(flyers, { quantity: 100 }, ctx);
  const full = priceProduct(flyers, { quantity: 100, edge: 'full' }, ctx);
  assert.deepEqual([border.sheets, full.sheets], [25, 50]);
  assert.ok(full.total > border.total * 1.5);
  assert.match(choiceText(flyers, full.choice, ctx.priceList), /colour to the edge/);
  assert.match(choiceText(flyers, border.choice, ctx.priceList), /white border/);
  // Kept by the products editor; a catalogue saved before this existed still works.
  const clean = cleanCatalogue({ products: [{ ...flyers, edges: ['full', 'gold'] }, { ...flyers, id: 'old', edges: undefined }] });
  assert.deepEqual([clean.products[0].edges, cleanChoice(clean.products[1], {}).edge], [['full'], 'border']);
  assert.equal(cleanChoice(product('stickers'), { edge: 'border' }).edge, undefined);
});

test('two A5 booklets share an A3, a little smaller, and the file is built that way', async () => {
  const { bytes, geometry } = await file(148, 210, 12);
  const plan = planBooklet({ geometry, base: { ...CARD_DEFAULTS, sheet: 'A3' }, printer: ctx.printer, booklet: { copies: 10, ups: 'max' } });
  assert.equal(plan.perSheet, 2);
  assert.ok(plan.scale >= 0.95 && plan.scale < 1, `scale ${plan.scale}`);
  assert.equal((await PDFDocument.load(await buildBookletPdf({ sourceBytes: bytes, plan }))).getPageCount(), 6);
  // Without it the tool works as before: full size, one per sheet.
  const normal = planBooklet({ geometry, base: { ...CARD_DEFAULTS, sheet: 'A3' }, printer: ctx.printer });
  assert.deepEqual([normal.perSheet, normal.scale], [1, 1]);
});

test('receipt books: numbers stay inside the white border', async () => {
  const p = product('receipt-books');
  const q = priceProduct(p, { quantity: 5 }, ctx);
  const r = productRecipe(p, q.choice, q);
  const { bytes, geometry } = await file(148, 210, 1);
  const plan = planCutStack({ geometry, base: { ...CARD_DEFAULTS, ...r.base }, printer: ctx.printer, numbering: r.extra.numbering, mode: 'number', inkTouches: true });
  assert.deepEqual([plan.perSheet, plan.sheets * plan.parts], [4, q.sheets]);
  const at = plan.numbering.positions[0];
  assert.ok(at.x + plan.numbering.box.w / 2 <= plan.out.w - plan.border.mm + 0.01 && at.y - plan.numbering.box.h / 2 >= plan.border.mm - 0.01);
  assert.ok((await buildCutStackPdf({ sourceBytes: bytes, plan })).length > 1000);
});

test('agreed price: kept on a repeat, and scaled fairly', () => {
  const cards = product('business-cards');
  const list = priceProduct(cards, { quantity: 100 }, ctx);
  const agreed = { total: 450, listTotal: list.total, from: 'PH-ABC234' };
  const again = applyAgreed(list, agreed, DEFAULT_PRICE_LIST);
  assert.deepEqual([again.total, again.listTotal, again.each, again.agreedFrom], [450, list.total, 4.5, 'PH-ABC234']);
  assert.equal(again.lines.reduce((a, l) => a + l.amount, 0) - list.lines.reduce((a, l) => a + l.amount, 0), 450 - list.total);
  const more = priceProduct(cards, { quantity: 200 }, ctx);
  const twice = applyAgreed(more, agreed, DEFAULT_PRICE_LIST);
  assert.equal(twice.total, Math.ceil((more.total * 450) / list.total / 10) * 10);
  // The third order remembers it too.
  const third = applyAgreed(list, { total: again.total, listTotal: again.listTotal, from: 'PH-2' }, DEFAULT_PRICE_LIST);
  assert.equal(third.total, 450);
  assert.deepEqual(applyAgreed(list, null, DEFAULT_PRICE_LIST), list);
  const row = priceLadder(cards, {}, ctx, {}, agreed).find((x) => x.quantity === 100);
  assert.equal(row.total, 450);
});
