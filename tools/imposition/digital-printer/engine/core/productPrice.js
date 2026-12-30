// PRODUCT PRICES. Turns "500 business cards, both sides, matt lamination" into a price.
// Used by the phone (to show the price before sending) and by the server (to charge),
// so they always agree. No screen code and no PDF code in here.
//
// How it decides:
//   1. Work out how the job is made: how many pieces fit on the shop's sheet, how many sheets.
//      This asks the SAME planners the operator's tools use (planCards, planBooklet), so the
//      sheets that are priced are the sheets that get printed.
//   2. Price it on the digital printer from the price list.
//   3. Big quantity and the product allows it: price it on the offset press too and keep the
//      cheaper one ("route"). The customer just sees the lower price and the later date.
//   4. A product with its own price table (100 = 500, 500 = 1,500...) uses the table for the
//      standard options; other options add or remove what they cost.
//   5. Fewer than the product's smallest quantity costs the same as the smallest quantity.
//      Ordering more never costs less: 990 is never dearer than 1,000.
//   6. Add the shop's services the customer picked (round corners...).
//   7. Add the extras: design help, express, delivery.

import { planCards } from '../tools/cards/plan.js';
import { CARD_DEFAULTS } from '../tools/cards/settings.js';
import { planBooklet } from '../tools/booklet/plan.js';
import { eyeletCount } from '../tools/largeformat/finish.js';
import { DEFAULT_PRINTER, normalizePrinter } from './printers.js';
import { getSheet } from './sheets.js';
import {
  quotePrice, fullPriceList, findPaper, findMaterial, findLaminate, laminateChoices, laminateLine, laminateSidesOf, cuttingLine,
  servicesFor, serviceLine, roundUp, num, money, A3_AREA,
} from './pricing.js';
import { cleanChoice, defaultChoice, choiceText, choiceSizeName, sizeText, productEdges } from './catalogue.js';

export const MAX_STAPLED = 64;

// Everything pricing needs to know about the shop, in one object.
export function pricingContext({ priceList, printers = [], customSheets = [] } = {}) {
  const printer = printers && printers.length ? printers[0] : DEFAULT_PRINTER;
  return { priceList: fullPriceList(priceList), printer: normalizePrinter(printer), customSheets: customSheets || [] };
}

// ---------- how many fit ----------

const fakePages = (w, h, n) => ({
  pageCount: n, sizeGroups: [{}],
  pages: Array.from({ length: n }, (_, index) => ({ index, rotation: 0, bleedMm: 0, trimMm: { w, h } })),
});

// The settings an operator's cards or numbering tool starts from for this piece.
function pieceBase(product, c) {
  const plotter = product.cut === 'contour';
  return {
    size: { w: c.w, h: c.h },
    fitMode: 'fill',
    // Stickers are cut a little inside the colour, so they always get bleed.
    edge: plotter ? 'full' : c.edge === 'full' && c.touch ? 'touch' : c.edge || 'full',
    ...(plotter ? { cutter: 'plotter', shape: product.shape || 'rect' } : {}),
  };
}

// The shop's usual sheet first, then the others from big to small.
function sheetIds({ printer, customSheets }) {
  const area = (id) => {
    const s = getSheet(id, customSheets);
    return s.w * s.h;
  };
  return [printer.defaultSheet, ...printer.sheets.filter((id) => id !== printer.defaultSheet).sort((a, b) => area(b) - area(a))];
}

// Tries the shop's sheets in order with a planner; the first sheet that takes the piece wins.
// Remembered per shop (ctx), because one screen asks for the same piece many times.
function firstFit(ctx, key, plan) {
  const memo = ctx.fits || (ctx.fits = new Map());
  if (!memo.has(key)) {
    let found = null;
    for (const id of sheetIds(ctx)) {
      const p = plan(id);
      if (p.layout.count) {
        found = { count: p.layout.count, sheet: p.sheet, sheetId: id, border: p.border || null };
        break;
      }
    }
    memo.set(key, found);
  }
  return memo.get(key);
}

// How a flat piece is laid out: exactly what the cards tool will do with it.
export function fitPiece(product, c, ctx, sides = 1) {
  const base = pieceBase(product, c);
  return firstFit(ctx, `p|${c.w}|${c.h}|${sides}|${base.edge}|${base.cutter || ''}|${base.shape || ''}`, (sheet) =>
    planCards({
      geometry: fakePages(c.w, c.h, sides), printer: ctx.printer, customSheets: ctx.customSheets,
      base: { ...CARD_DEFAULTS, ...base, sheet, orientation: ctx.printer.orientation },
    }));
}

// How the open spread of a booklet is laid out: exactly what the booklet tool will do.
function fitBooklet(c, ctx) {
  return firstFit(ctx, `b|${c.w}|${c.h}`, (sheet) =>
    planBooklet({
      geometry: fakePages(c.w, c.h, 4), printer: ctx.printer, customSheets: ctx.customSheets,
      base: { ...CARD_DEFAULTS, sheet, orientation: ctx.printer.orientation }, booklet: { ups: 'max' },
    }));
}

/**
 * The edges this product can really have on this shop's printer, e.g. an A3 poster on an A3
 * printer can only have a white border. [{ edge, count }], the product's own order.
 */
export function edgeOptions(product, rawChoice, ctx) {
  const c = cleanChoice(product, rawChoice);
  const count = (o) => (fitPiece(product, { ...c, ...o }, ctx, c.sides || 1) || { count: 0 }).count;
  return productEdges(product)
    .map((edge) => {
      const spaced = count({ edge, touch: false });
      if (edge !== 'full' || !product.touch || c.touch === false) return { edge, count: spaced };
      const touching = count({ edge, touch: true });
      // Touching only when it really fits more: space between the pieces cuts cleaner.
      return touching > spaced ? { edge, count: touching, touch: true } : { edge, count: spaced };
    })
    .filter((o) => o.count > 0);
}

// A cleaned choice that this shop can really make (see edgeOptions).
export function settleChoice(product, rawChoice, ctx) {
  const c = cleanChoice(product, rawChoice);
  const pl = ctx.priceList;
  // A lamination or service the shop has removed since is dropped, never charged.
  if (c.laminate && !laminateChoices(product, pl).includes(c.laminate)) {
    c.laminate = 'none';
    delete c.laminateSides;
  }
  if (c.services) {
    const offered = servicesFor(product, pl).map((s) => s.id);
    c.services = c.services.filter((id) => offered.includes(id));
    if (!c.services.length) delete c.services;
  }
  if (!c.edge) return c;
  const can = edgeOptions(product, c, ctx);
  if (!can.length) return c;
  const now = can.find((o) => o.edge === c.edge) || can[0];
  const out = { ...c, edge: now.edge };
  if (product.touch && now.edge === 'full') out.touch = !!now.touch;
  else delete out.touch;
  return out;
}

// ---------- how each kind of product is made (digital) ----------

function sheetJob(product, c, ctx) {
  const fit = fitPiece(product, c, ctx, c.sides);
  if (!fit) return null;
  const sheets = Math.ceil(c.quantity / fit.count);
  const uncut = fit.count === 1 && fit.border && fit.border.wholeSheet; // the piece IS the sheet
  return {
    ups: fit.count, sheets, sheet: fit.sheet, sheetId: fit.sheetId,
    spec: {
      groups: [{ label: 'Printing', sheets, sheetW: fit.sheet.w, sheetH: fit.sheet.h, sides: c.sides, laminateSides: c.laminateSides, sticker: !!product.sticker }],
      artworks: product.cutOnce ? 1 : c.designs || 1,
      cut: uncut ? 'none' : product.cut || 'guillotine',
    },
  };
}

function bookletJob(product, c, ctx) {
  const glued = product.binding === 'glue' || c.pages > MAX_STAPLED;
  // Stapled: the cover is the outside 4 pages of the file. Glued: the cover wraps around the pages.
  const inside = glued || !c.cover ? c.pages : c.pages - 4;
  const fit = fitBooklet(c, ctx); // both kinds are printed as open spreads, 4 pages on a sheet of paper
  if (!fit) return null;
  const sheets = Math.ceil(c.quantity / fit.count) * Math.ceil(inside / 4);
  const groups = [];
  if (sheets) groups.push({ label: 'Inside pages', sheets, sheetW: fit.sheet.w, sheetH: fit.sheet.h, sides: 2, paper: c.paper, noLaminate: true });
  if (c.cover) {
    const spine = glued ? Math.ceil(c.pages / 2) * 0.1 : 0;
    const flat = { kind: 'sheet', cut: 'guillotine' };
    const coverFit = glued ? fitPiece(flat, { w: 2 * c.w + spine, h: c.h, edge: 'border' }, ctx, 1) : fit;
    const cover = coverFit || { sheet: fit.sheet, count: 1 };
    groups.push({
      label: 'Cover', sheets: Math.ceil(c.quantity / cover.count), sheetW: cover.sheet.w, sheetH: cover.sheet.h,
      sides: glued ? 1 : 2, paper: product.coverPaper || 'card250',
    });
  }
  return { ups: fit.count, sheets, sheet: fit.sheet, sheetId: fit.sheetId, glued, spec: { groups, cut: 'guillotine', books: c.quantity, binding: glued ? 'glue' : 'staple' } };
}

function padJob(product, c, ctx) {
  const fit = fitPiece(product, c, ctx, 1);
  if (!fit) return null;
  const leaves = c.quantity * c.sets * c.parts;
  // Every copy (white, pink, yellow) is its own pile of sheets.
  const sheets = Math.ceil((c.quantity * c.sets) / fit.count) * c.parts;
  return {
    ups: fit.count, sheets, sheet: fit.sheet, sheetId: fit.sheetId, leaves,
    spec: { groups: [{ label: 'Printing', sheets, sheetW: fit.sheet.w, sheetH: fit.sheet.h, sides: 1, paper: c.paper }], cut: 'guillotine', books: c.quantity, binding: 'pad' },
  };
}

const JOBS = { sheet: sheetJob, booklet: bookletJob, pad: padJob };

// ---------- offset press ----------

// The same flat job on the offset press, or null when offset cannot or should not take it.
export function offsetQuote(product, c, priceList) {
  const o = priceList.offset || {};
  // Several designs would each need their own plates: they stay on the digital printer.
  if (!o.enabled || !product.offset || product.kind !== 'sheet' || c.designs > 1 || c.quantity < num(o.minQuantity, 1)) return null;
  const press = normalizePrinter({
    ...DEFAULT_PRINTER, id: 'press', name: 'Press', press: true, sheets: ['press'], defaultSheet: 'press',
    margins: { top: num(o.margin), right: num(o.margin), bottom: num(o.gripper), left: num(o.margin) },
  });
  const { layout: fit } = planCards({
    geometry: fakePages(c.w, c.h, c.sides), printer: press,
    customSheets: [{ id: 'press', label: 'Press', w: Math.min(o.sheetW, o.sheetH), h: Math.max(o.sheetW, o.sheetH) }],
    base: { ...CARD_DEFAULTS, ...pieceBase(product, c), sheet: 'press', pressMarks: true, workAndTurn: true },
  });
  if (!fit.count) return null;
  const twoSided = c.sides === 2;
  const colours = c.colour ? 4 : 1;
  // Work and turn: front and back share one set of plates; the sheet is turned over and
  // printed again. Needs an even number of columns on the sheet.
  const turn = twoSided && fit.cols % 2 === 0;
  const formes = twoSided && !turn ? 2 : 1;
  const plates = colours * formes;
  const good = Math.ceil(c.quantity / fit.count);
  const sheets = good + Math.round(num(o.wasteSheets)) + Math.ceil((good * num(o.wastePct)) / 100);
  const passes = twoSided ? 2 : 1;
  const area = (o.sheetW * o.sheetH) / A3_AREA;
  const paper = findPaper(priceList, { id: c.paper, sticker: !!product.sticker });
  const lines = [
    { label: 'Plates', detail: `${plates} ${plates === 1 ? 'plate' : 'plates'}${turn ? ' · work and turn' : ''}`, amount: money(plates * num(o.plate)) },
    { label: 'Press setup', detail: `${formes} ${formes === 1 ? 'side' : 'sides'}`, amount: money(formes * num(o.setup)) },
    { label: 'Printing', detail: `${sheets} press sheets · ${fit.count} per sheet${twoSided ? ' · both sides' : ''}`, amount: money(num(o.runPer1000) * Math.max(1, (sheets * passes) / 1000)) },
    { label: paper.name, detail: `${sheets} sheets of ${o.sheetW} × ${o.sheetH} mm`, amount: money(((num(paper.priceA3) * area * num(o.paperPct, 100)) / 100) * sheets) },
  ];
  const film = c.laminate && c.laminate !== 'none' ? findLaminate(priceList, c.laminate) : null;
  if (film) lines.push(laminateLine(film, good, laminateSidesOf(c.sides, c.laminateSides), area));
  if (product.cut !== 'none') {
    lines.push(cuttingLine(priceList, 1, good));
  }
  return { lines, net: money(lines.reduce((a, l) => a + l.amount, 0)), ups: fit.count, sheets, good, turn, plates };
}

// ---------- large format ----------

function areaQuote(product, c, priceList) {
  const lf = priceList.largeFormat;
  const m = findMaterial(priceList, c.material);
  if (!m) return null;
  const each = Math.max(num(lf.minSqm), (c.w / 1000) * (c.h / 1000));
  const sqm = money(each * c.quantity);
  const lines = [{ label: m.name, detail: `${c.quantity} × ${sizeText(c.w, c.h)} = ${sqm} m²`, amount: money(num(m.pricePerSqm) * sqm) }];
  const f = c.finish || {};
  if (f.hem) {
    const metres = money(((2 * (c.w + c.h)) / 1000) * c.quantity);
    lines.push({ label: 'Hemmed edges', detail: `${metres} m`, amount: money(metres * num(lf.hem)) });
  }
  let eyelets = 0;
  if (f.eyelets) {
    eyelets = eyeletCount(c.w, c.h) * c.quantity;
    lines.push({ label: 'Eyelets', detail: `${eyelets} rings`, amount: money(eyelets * num(lf.eyelet)) });
  }
  if (f.pockets) {
    const metres = money(((2 * c.w) / 1000) * c.quantity);
    lines.push({ label: 'Pole pockets', detail: `${metres} m`, amount: money(metres * num(lf.pocket)) });
  }
  if (f.laminate) lines.push({ label: 'Lamination', detail: `${sqm} m²`, amount: money(sqm * num(lf.laminate)) });
  if ((product.includes || []).includes('rollupStand')) {
    lines.push({ label: 'Stand and bag', detail: `${c.quantity}`, amount: money(c.quantity * num(lf.rollupStand)) });
  }
  return { lines, net: money(lines.reduce((a, l) => a + l.amount, 0)), sqm, eyelets, material: m };
}

// ---------- price tables ----------

// The shop's fixed price for a quantity: exact when listed, a straight line between two
// listed quantities, the smallest price below the list, the last "each" price above it.
export function tablePrice(table, quantity) {
  // Numbers even while the shop owner is still typing them (the editor holds text).
  const rows = (table || []).map((r) => ({ qty: Number(r.qty), price: Number(r.price) })).filter((r) => r.qty > 0 && r.price > 0).sort((a, b) => a.qty - b.qty);
  if (!rows.length) return null;
  const exact = rows.find((r) => r.qty === quantity);
  if (exact) return exact.price;
  if (quantity < rows[0].qty) return rows[0].price;
  const last = rows[rows.length - 1];
  if (quantity > last.qty) return money((last.price / last.qty) * quantity);
  const hi = rows.findIndex((r) => r.qty > quantity);
  const a = rows[hi - 1];
  const b = rows[hi];
  return money(a.price + ((b.price - a.price) * (quantity - a.qty)) / (b.qty - a.qty));
}

// ---------- the price ----------

// What making it costs before extras: { lines, net, route, ... } or null when it cannot be made.
function production(product, c, ctx) {
  const pl = ctx.priceList;
  if (product.kind === 'area') {
    const a = areaQuote(product, c, pl);
    return a ? { ...a, route: 'large', discount: 0, discountPct: 0 } : null;
  }
  const job = JOBS[product.kind](product, c, ctx);
  if (!job) return null;
  const q = quotePrice(job.spec, { paper: c.paper, colour: c.colour, laminate: c.laminate, laminateSides: c.laminateSides }, pl);
  const digital = { ...job, lines: q.lines, net: money(q.subtotal - q.discount), discount: q.discount, discountPct: q.discountPct, route: 'digital' };
  const press = offsetQuote(product, c, pl);
  if (press && press.net < digital.net) {
    return { ...press, route: 'offset', discount: 0, discountPct: 0, sheet: { label: `${pl.offset.sheetW} × ${pl.offset.sheetH} mm`, w: pl.offset.sheetW, h: pl.offset.sheetH }, spec: job.spec };
  }
  return digital;
}

// The price of making it: production(), or the shop's own price table when the product has one.
function costOf(product, c, ctx) {
  const made = production(product, c, ctx);
  if (!made) return null;
  const fixed = tablePrice(product.priceTable, c.quantity);
  if (fixed == null) return made;
  // The table is the price for the standard options. Other options add or remove what they cost.
  const std = production(product, settleChoice(product, defaultChoice(product, c.quantity), ctx), ctx);
  const lines = [{ label: product.name, detail: `${c.quantity} ${product.unit}`, amount: fixed }];
  // Lamination the standard does not have is its own line, so the customer sees what it costs.
  const film = std && !std.lines.some((l) => l.key === 'laminate') ? made.lines.filter((l) => l.key === 'laminate') : [];
  const delta = std ? money(made.net - std.net) : 0;
  const rest = money(delta - film.reduce((a, l) => a + l.amount, 0));
  lines.push(...film);
  if (Math.abs(rest) >= 0.01) lines.push({ label: 'Your options', detail: 'compared with the standard', amount: rest });
  return { ...made, net: Math.max(0, money(fixed + delta)), lines, discount: 0, discountPct: 0, fromTable: true };
}

// Bigger quantities where the price can step DOWN: the next discount step, the smallest
// offset job, and the rows of the shop's price table.
function cheaperSteps(product, c, ctx) {
  const pl = ctx.priceList;
  const steps = (product.priceTable || []).map((r) => Math.floor(Number(r.qty)));
  if (pl.offset && pl.offset.enabled && product.offset) steps.push(Math.floor(num(pl.offset.minQuantity)));
  const job = JOBS[product.kind];
  if (job) {
    const sheetsFor = (quantity) => job(product, { ...c, quantity }, ctx).spec.groups.reduce((a, g) => a + g.sheets, 0);
    const now = sheetsFor(c.quantity);
    for (const tier of pl.discounts || []) {
      if (!(tier.sheets > now)) continue;
      let lo = c.quantity;
      let hi = c.quantity * 2;
      while (sheetsFor(hi) < tier.sheets && hi < 1e7) hi *= 2;
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (sheetsFor(mid) >= tier.sheets) hi = mid;
        else lo = mid;
      }
      steps.push(hi);
    }
  }
  return [...new Set(steps)].filter((q) => q > c.quantity);
}

// Nobody should pay more for 990 than for 1,000: take the cheapest price at this quantity or above.
function fairCost(product, c, ctx) {
  let best = costOf(product, c, ctx);
  if (!best) return null;
  for (const quantity of cheaperSteps(product, c, ctx)) {
    const more = costOf(product, { ...c, quantity }, ctx);
    if (more && more.net < best.net - 0.005) best = { ...more, pricedAs: quantity };
  }
  return best;
}

/**
 * product: from the catalogue.   rawChoice: what the customer picked (cleaned here).
 * ctx: pricingContext(...)       extras: { artwork: 'upload' | 'design' | 'later', speed: 'standard' | id of a speed, delivery: 'collect' | 'deliver', area: id of an area | 'other' }
 * Returns the full quote. total = 0 with onRequest = true means "the shop will tell you the price".
 * minQty (when set) = fewer than the smallest quantity was asked for, so that one is charged.
 * pricedAs (when set) = the bigger quantity that costs the same: worth telling the customer.
 */
export function priceProduct(product, rawChoice, ctx, extras = {}) {
  const pl = ctx.priceList;
  const c = settleChoice(product, rawChoice, ctx);
  const base = { currency: pl.currency || 'KES', choice: c, quantity: c.quantity, example: !!pl.example, productId: product.id };
  const smallest = Math.max(c.quantity, Math.floor(num(product.minQty)));
  const made = fairCost(product, { ...c, quantity: smallest }, ctx);
  if (!made) {
    return { ...base, onRequest: true, lines: [], production: 0, total: 0, each: 0, route: null, days: num(product.days, 2), speeds: [], speed: 'standard', extras: [] };
  }
  const { discount, discountPct, fromTable = false } = made;
  const pricedAs = made.pricedAs || (smallest > c.quantity ? smallest : null);

  // What is really made: 20 cards are priced as 100, but only 1 sheet is printed.
  const real = made.route === 'digital' ? JOBS[product.kind](product, c, ctx) : null;
  const sheets = real ? real.sheets : made.sheets || 0;
  const picked = servicesFor(product, pl).filter((s) => (c.services || []).includes(s.id));
  const serviceLines = picked.map((s) => serviceLine(s, { pieces: c.quantity, sheets: made.good || sheets, sides: c.sides || 1, sqm: made.sqm, artworks: c.designs || 1, base: made.net }));
  const lines = [...made.lines, ...serviceLines];
  const net = money(made.net + serviceLines.reduce((a, l) => a + l.amount, 0));

  let productionTotal = roundUp(net, pl);
  const minimum = num(pl.minOrder);
  const atMinimum = productionTotal < minimum;
  if (atMinimum) productionTotal = minimum;

  // How long it takes, and the faster options this job can take. Whether it is still early enough
  // today is a question for the clock: speedClosed() in workdays.js.
  const days = num(product.days, 2) + (made.route === 'offset' ? num(pl.offset.extraDays) : 0);
  const speeds = made.route === 'offset' ? [] : (pl.speeds || [])
    .filter((s) => s.active !== false && num(s.days) < days && num(s.days) >= num(product.fastest) && !(num(s.maxSheets) > 0 && sheets > num(s.maxSheets)))
    .map((s) => ({ id: s.id, name: s.name, days: num(s.days), before: s.before || '', by: s.by || '', amount: roundUp((productionTotal * num(s.pct)) / 100 + num(s.fee), pl) }));

  const extraLines = [];
  if (extras.artwork === 'design') {
    const fee = product.designFee !== undefined ? num(product.designFee) : num(pl.design && pl.design.fee);
    if (fee > 0) extraLines.push({ key: 'design', label: 'Design', detail: 'the shop makes your design', amount: money(fee) });
  }
  const speed = speeds.find((s) => s.id === extras.speed) || null;
  if (speed && speed.amount > 0) extraLines.push({ key: 'speed', label: speed.name, detail: speed.by ? `ready by ${speed.by}` : 'faster', amount: speed.amount });
  let deliveryAsk = false;
  if (extras.delivery === 'deliver' && pl.delivery && pl.delivery.enabled) {
    const area = deliveryArea(pl, extras.area);
    deliveryAsk = !area;
    extraLines.push({ key: 'delivery', label: 'Delivery', detail: area ? area.name : 'the shop tells you the price', amount: area ? money(num(area.fee)) : 0 });
  }
  const total = roundUp(productionTotal + extraLines.reduce((a, l) => a + l.amount, 0), pl);

  return {
    ...base,
    route: made.route, // 'digital' | 'offset' | 'large'
    lines, discount, discountPct, atMinimum, fromTable,
    production: productionTotal,
    extras: extraLines,
    total,
    each: money(productionTotal / c.quantity),
    days: speed ? speed.days : days,
    standardDays: days,
    speeds,
    speed: speed ? speed.id : 'standard',
    ...(speed ? { speedName: speed.name, before: speed.before, by: speed.by } : {}),
    ...(deliveryAsk ? { deliveryAsk: true } : {}), // the delivery price is not in the total yet
    sheets,
    ups: made.ups || 0,
    sheetLabel: made.sheet ? made.sheet.label : null,
    sheetId: made.sheetId || null,
    ...(pricedAs ? { pricedAs } : {}),
    ...(smallest > c.quantity ? { minQty: smallest } : {}),
    spec: made.spec || null,
    ...(made.route === 'offset' ? { offset: { plates: made.plates, turn: made.turn, good: made.good } } : {}),
    ...(made.route === 'large' ? { sqm: made.sqm, eyelets: made.eyelets } : {}),
  };
}

// The area a customer chose. A shop with one area needs no choice. null = not on the list.
export function deliveryArea(priceList, id) {
  const areas = (priceList.delivery && priceList.delivery.areas) || [];
  return areas.find((a) => a.id === id) || (areas.length === 1 && id !== 'other' ? areas[0] : null);
}

// The price at each of the product's usual quantities, for the quantity buttons:
// [{ quantity, total, each, route, days, saves }]. saves = % cheaper per piece than the first one.
export function priceLadder(product, rawChoice, ctx, extras = {}, agreed = null) {
  // Several names: the buttons show the price of that total, shared over the same number of designs.
  const { split, ...one } = rawChoice || {};
  const start = split && split.length > 1 ? { ...one, designs: split.length } : one;
  const rows = (product.quantities || []).map((quantity) => {
    const q = applyAgreed(priceProduct(product, { ...start, quantity }, ctx, { ...extras, artwork: 'upload', delivery: 'collect', speed: 'standard' }), agreed, ctx.priceList);
    return { quantity, total: q.production, each: q.each, route: q.route, days: q.days, onRequest: !!q.onRequest };
  });
  const first = rows.find((r) => r.each > 0);
  return rows.map((r) => ({ ...r, saves: first && r.each > 0 && r.each < first.each ? Math.round(100 * (1 - r.each / first.each)) : 0 }));
}

// "from KSh 540" on the product list.
export function fromPrice(product, ctx) {
  const rows = priceLadder(product, {}, ctx).filter((r) => r.total > 0);
  return rows.length ? Math.min(...rows.map((r) => r.total)) : 0;
}

/**
 * "Order again" at the price the shop agreed last time.
 * agreed = { total, listTotal, from } : what the last order cost, what the price list said then, its code.
 * The same saving is kept: agreed 450 instead of 740 stays 450, and doubles fairly for twice as many.
 */
export function applyAgreed(quote, agreed, priceList) {
  if (!agreed || !(agreed.listTotal > 0) || !(agreed.total > 0) || !(quote.total > 0)) return quote;
  const list = quote.listTotal || quote.total;
  const total = Math.abs(list - agreed.listTotal) < 0.01 ? agreed.total : roundUp((list * agreed.total) / agreed.listTotal, priceList);
  if (Math.abs(total - list) < 0.01) return quote;
  return {
    ...quote,
    listTotal: list, total, agreedFrom: agreed.from || null,
    lines: [...quote.lines, { label: 'Agreed price', detail: agreed.from ? `as on order ${agreed.from}` : '', amount: money(total - list) }],
    ...(quote.production !== undefined ? { production: money(quote.production + total - list) } : {}),
    ...(quote.quantity ? { each: money((quote.production !== undefined ? quote.production + total - list : total) / quote.quantity) } : {}),
  };
}

// The deposit the shop asks for before printing (rounded up like every price).
export function depositFor(total, depositPct, priceList) {
  const pct = Math.min(100, Math.max(0, num(depositPct)));
  if (!pct || !(total > 0)) return 0;
  return Math.min(total, roundUp((total * pct) / 100, priceList));
}

// ---------- what the operator gets ----------

// The settings the operator's tool starts from, so the job opens the way the customer ordered it.
export function productRecipe(product, choice, quote) {
  const c = choice;
  const common = { v: 1, product: { id: product.id, name: product.name, choice: c }, options: { paper: c.paper || null, colour: c.colour !== false, laminate: c.laminate || 'none', ...(c.laminateSides ? { laminateSides: c.laminateSides } : {}), ...(c.designs && !product.cutOnce ? { artworks: c.designs } : {}) } };
  if (product.kind === 'area') {
    return { ...common, tool: 'largeformat', base: { w: c.w, h: c.h, material: c.material, finish: c.finish || {}, copies: c.quantity } };
  }
  // The same sheet and settings the price was worked out with.
  const sheet = quote && quote.sheetId ? { sheet: quote.sheetId } : {};
  if (product.kind === 'booklet') {
    const glued = product.binding === 'glue' || c.pages > MAX_STAPLED;
    const size = { size: { w: c.w, h: c.h }, fitMode: 'fill', ...sheet };
    return glued
      ? { ...common, tool: 'perfectbound', base: size, overrides: {}, extra: { book: { copies: c.quantity, ups: 'max' } } }
      : { ...common, tool: 'booklet', base: size, overrides: {}, extra: { booklet: { copies: c.quantity, ups: 'max' } } };
  }
  if (product.kind === 'pad') {
    return {
      ...common, tool: 'cutstack', base: { ...pieceBase(product, c), ...sheet, copies: c.quantity * c.sets }, overrides: {},
      extra: { mode: 'number', numbering: { start: c.numberFrom, count: c.quantity * c.sets, parts: c.parts, perBook: c.sets } },
    };
  }
  return {
    ...common, tool: 'cards',
    base: { ...pieceBase(product, c), ...sheet, copies: c.quantity, ...(c.art ? { designs: c.art.map(([front, back], i) => ({ front, back, qty: c.split ? c.split[i] : c.quantity })) } : {}) },
    overrides: {},
    ...(quote && quote.route === 'offset' ? { route: 'offset' } : {}),
  };
}

// "Matt, both sides" for the job ticket.
function laminateFact(choice, pl) {
  const film = choice.laminate && choice.laminate !== 'none' ? findLaminate(pl, choice.laminate) : null;
  return film ? { laminateText: `${film.name}, ${laminateSidesOf(choice.sides, choice.laminateSides) === 2 ? 'both sides' : 'one side'}` } : {};
}

// A few plain facts for the order list and the job ticket.
export function productSummary(product, choice, quote, priceList) {
  const pl = fullPriceList(priceList);
  const paper = product.kind === 'area' ? findMaterial(pl, choice.material) : findPaper(pl, { id: choice.paper });
  return {
    product: product.id,
    size: choiceSizeName(product, choice),
    paper: paper ? paper.name : null,
    colour: choice.colour !== false,
    laminate: choice.laminate || 'none',
    ...laminateFact(choice, pl),
    ...(choice.services && choice.services.length ? { services: choice.services.map((id) => ((pl.services || []).find((s) => s.id === id) || { name: id }).name) } : {}),
    ...(choice.designs > 1 ? { designs: choice.designs, ...(choice.split ? { split: choice.split } : {}) } : {}),
    detail: choiceText(product, choice, pl),
    route: quote.route,
    ...(quote.sheets ? { sheets: quote.sheets, perSheet: quote.ups, sheet: quote.sheetLabel } : {}),
    ...(choice.pages ? { pages: choice.pages } : {}),
    ...(product.kind === 'pad' ? { numberFrom: choice.numberFrom, numberTo: choice.numberFrom + choice.quantity * choice.sets - 1 } : {}),
    ...(quote.sqm ? { sqm: quote.sqm } : {}),
  };
}
