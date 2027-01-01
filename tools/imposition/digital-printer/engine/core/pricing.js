// PRICES. One place that turns "what the job needs" into "what the customer pays".
// The app uses it to show a live price; the server uses the SAME code to price the order,
// so the two can never disagree. No screen code and no PDF code in here.
//
// How a sheet price is built (all prices are selling prices, for ONE BIG SHEET: SRA3 and A3 cost
// the same, because SRA3 is the paper an A3 is cut from; an A4 sheet costs half):
//   paper + printing (per printed side) + lamination (per laminated side)
//   + cutting (once for every different artwork) + binding  - quantity discount.
// The shop's own services (round corners, folding...) are added on top: see serviceLine.
//
// The same list also holds the large-format prices (per square metre), the offset press
// prices (plates + setup + running) and the extras (design help, express, delivery).
// Products and their price ladders are worked out in productPrice.js.

import { cleanTime } from './workdays.js';

export const A3_AREA = 297 * 420;

// How many "big sheets" a sheet counts as. A3 and SRA3 = 1, A4 = 0.5, others by their area.
export function sheetFactor(w, h) {
  const f = (w * h) / A3_AREA;
  return f > 0.9 && f < 1.2 ? 1 : f;
}

// EXAMPLE prices in Kenya shillings. The shop owner replaces them under Staff -> Shop.
export const DEFAULT_PRICE_LIST = {
  v: 3,
  currency: 'KES',
  example: true, // true until the shop saves its own prices
  papers: [
    // note = what the customer reads under the name: what this paper is good for.
    { id: 'bond80', name: 'Plain paper 80 gsm', gsm: 80, priceA3: 5, note: 'Normal office paper' },
    { id: 'ncr', name: 'Carbonless (NCR) paper', gsm: 55, priceA3: 9, note: 'Writing goes through to the copy' },
    { id: 'art130', name: 'Art paper 130 gsm', gsm: 130, priceA3: 12, note: 'Smooth and light, most used for flyers' },
    { id: 'art170', name: 'Art paper 170 gsm', gsm: 170, priceA3: 16, note: 'Smooth and thicker, feels better' },
    { id: 'card250', name: 'Art card 250 gsm', gsm: 250, priceA3: 25, note: 'Light and soft card' },
    { id: 'card300', name: 'Art card 300 gsm', gsm: 300, priceA3: 30, note: 'The standard, most people take this' },
    { id: 'card350', name: 'Art card 350 gsm', gsm: 350, priceA3: 35, note: 'Extra strong, for a very tough card' },
    { id: 'sticker', name: 'Sticker paper', gsm: 0, priceA3: 45, sticker: true },
  ],
  print: { colour: 20, mono: 8 }, // per printed side of a big sheet
  // Lamination, per laminated side of a big sheet. The shop adds its own kinds.
  laminates: [
    { id: 'matt', name: 'Matt', price: 20, note: 'Soft, no shine. Looks classy' },
    { id: 'gloss', name: 'Glossy', price: 20, note: 'Shiny. Colours look brighter' },
  ],
  // Cutting: once for every different artwork (and every size), whatever the quantity.
  cutting: { perArtwork: 100, perSheet: 0 },
  contourCut: { perSheet: 40 }, // plotter cut around the design
  binding: { staple: 15, glue: 120, pad: 40 }, // per book: stapled booklet, glued spine, glued pad
  discounts: [
    { sheets: 50, pct: 10 },
    { sheets: 200, pct: 20 },
    { sheets: 1000, pct: 30 },
  ],
  minOrder: 0, // a product has its own smallest quantity (catalogue: minQty)
  // SERVICES the shop offers on top. per = how it is charged, see SERVICE_UNITS.
  // products = the ids of the products that offer it; an empty list = every product.
  services: [
    { id: 'round-corners', name: 'Rounded corners', note: 'Soft round corners instead of sharp ones', per: 'piece', price: 1, products: ['business-cards', 'invitation-cards'] },
  ],
  roundTo: 10,

  // LARGE FORMAT: priced per square metre of the finished size.
  // rollWidth = the widest roll of this material the shop's printer takes (mm).
  largeFormat: {
    materials: [
      { id: 'banner', name: 'PVC banner', pricePerSqm: 700, rollWidth: 3200 },
      { id: 'vinyl', name: 'Vinyl sticker', pricePerSqm: 1100, rollWidth: 1520 },
      { id: 'oneway', name: 'One-way vision (windows)', pricePerSqm: 1400, rollWidth: 1520 },
      { id: 'rollupfilm', name: 'Roll-up banner film', pricePerSqm: 1500, rollWidth: 1520 },
      { id: 'satin', name: 'Satin photo paper', pricePerSqm: 1600, rollWidth: 1520 },
      { id: 'canvas', name: 'Canvas', pricePerSqm: 2500, rollWidth: 1520 },
    ],
    eyelet: 10, // each
    hem: 50, // per metre of edge
    pocket: 100, // pole pocket, per metre
    laminate: 400, // per square metre
    rollupStand: 3500, // each
    minSqm: 0.5, // smallest area charged for one piece
  },

  // OFFSET PRESS: big runs. Plates and setup cost the same for 1,000 or 100,000 copies,
  // so the price per piece falls fast. The app compares it with digital and uses the cheaper one.
  offset: {
    enabled: true, // switch it off under Staff -> Shop if the shop never takes offset jobs
    pressName: 'Offset press',
    sheetW: 450, // press sheet, mm
    sheetH: 640,
    gripper: 12, // mm the press holds the sheet by (cannot be printed)
    margin: 5, // the other three edges
    plate: 400, // per plate: one per colour per side
    setup: 1500, // make-ready, per printed side
    runPer1000: 900, // per 1,000 sheets through the press (one side)
    wasteSheets: 50, // sheets lost getting the colour right
    wastePct: 3, // and a few more while running
    paperPct: 80, // press paper is bought in bulk: % of the digital paper price for the same area
    minQuantity: 1000, // smaller jobs always go digital
    extraDays: 3, // offset takes this many working days longer
  },

  design: { fee: 500 }, // "I don't have a design": the shop makes one
  // FASTER than normal. days = working days (0 = the same day), before = order before this time,
  // by = ready at this time, pct / fee = what it costs more, maxSheets = only jobs up to this size.
  speeds: [
    { id: 'same-day', name: 'Same day', days: 0, before: '11:00', by: '17:00', pct: 30, fee: 0, maxSheets: 100 },
    { id: 'next-day', name: 'Next day', days: 1, before: '16:00', by: '17:00', pct: 15, fee: 0, maxSheets: 500 },
  ],
  // Delivery: a price for each area the shop goes to.
  delivery: { enabled: true, areas: [{ id: 'cbd', name: 'Nairobi CBD', fee: 150 }, { id: 'westlands', name: 'Westlands', fee: 250 }, { id: 'rongai', name: 'Rongai', fee: 400 }] },
};

// The ways a service can be charged.
export const SERVICE_UNITS = {
  piece: { label: 'For each piece', short: 'each' },
  hundred: { label: 'For every 100 pieces', short: 'per 100' },
  sheet: { label: 'For each printed sheet', short: 'per sheet' },
  side: { label: 'For each printed side of a sheet', short: 'per sheet side' },
  sqm: { label: 'For each square metre (large format)', short: 'per m²' },
  artwork: { label: 'For each different artwork', short: 'per artwork' },
  job: { label: 'Once for the whole order', short: 'per order' },
  percent: { label: '% of the price', short: '% extra' },
};

export const DEFAULT_OPTIONS = { paper: null, colour: true, laminate: 'none' };

export const num = (v, fallback = 0) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : fallback);
export const money = (v) => Math.round(v * 100) / 100;

// Rounds a price UP to the shop's step (KSh 10): 532 -> 540.
export function roundUp(amount, priceList) {
  const step = Math.max(1, num(priceList && priceList.roundTo, 1));
  return Math.ceil(amount / step - 1e-9) * step;
}

// A price list saved before large format, offset and extras existed still works:
// the missing parts come from the example list.
export function fullPriceList(priceList) {
  const pl = priceList && typeof priceList === 'object' ? priceList : {};
  const d = DEFAULT_PRICE_LIST;
  const group = (key) => ({ ...d[key], ...(pl[key] && typeof pl[key] === 'object' ? pl[key] : {}) });
  return {
    ...d,
    ...pl,
    papers: Array.isArray(pl.papers) && pl.papers.length ? pl.papers : d.papers,
    print: group('print'),
    laminates: Array.isArray(pl.laminates) ? pl.laminates
      : pl.laminate ? d.laminates.map((l) => ({ ...l, price: num(pl.laminate[l.id], l.price) })) : d.laminates,
    services: Array.isArray(pl.services) ? pl.services : d.services,
    // Older lists charged cutting per job: that is now per artwork.
    cutting: pl.cutting ? { perArtwork: pl.cutting.perArtwork ?? pl.cutting.perJob ?? d.cutting.perArtwork, perSheet: pl.cutting.perSheet ?? 0 } : d.cutting,
    contourCut: group('contourCut'),
    binding: group('binding'),
    discounts: Array.isArray(pl.discounts) ? pl.discounts : d.discounts,
    largeFormat: {
      ...group('largeFormat'),
      materials: pl.largeFormat && Array.isArray(pl.largeFormat.materials) && pl.largeFormat.materials.length ? pl.largeFormat.materials : d.largeFormat.materials,
    },
    offset: group('offset'),
    design: group('design'),
    // Older lists had one "express" and one delivery fee.
    speeds: Array.isArray(pl.speeds) ? pl.speeds : pl.rush ? (pl.rush.enabled ? [{ id: 'express', name: 'Express', days: num(pl.rush.days, 1), before: '', by: '', pct: num(pl.rush.pct), fee: 0, maxSheets: 0 }] : []) : d.speeds,
    delivery: pl.delivery ? {
      enabled: !!pl.delivery.enabled,
      areas: Array.isArray(pl.delivery.areas) ? pl.delivery.areas : [{ id: 'town', name: pl.delivery.note || 'Within town', fee: num(pl.delivery.fee) }],
    } : d.delivery,
  };
}

// The paper to use: by id, else the nearest weight (stickers only when asked for).
export function findPaper(priceList, { id, gsm, sticker = false } = {}) {
  const papers = priceList.papers || [];
  const byId = papers.find((p) => p.id === id);
  if (byId) return byId;
  if (sticker) return papers.find((p) => p.sticker) || papers[0];
  const plain = papers.filter((p) => !p.sticker);
  if (gsm) return [...plain].sort((a, b) => Math.abs(a.gsm - gsm) - Math.abs(b.gsm - gsm))[0] || papers[0];
  return plain[0] || papers[0];
}

export const findLaminate = (priceList, id) => (priceList.laminates || []).find((l) => l.id === id) || null;

// The kinds of lamination a product offers that are still in the price list: ['none', 'matt', ...]
export function laminateChoices(product, priceList) {
  const offered = (product.laminate || ['none']).filter((id) => id === 'none' || findLaminate(priceList, id));
  return offered.length ? offered : ['none'];
}

// The services a customer can add to this product.
export function servicesFor(product, priceList) {
  return (priceList.services || []).filter((s) => {
    if (s.active === false || !SERVICE_UNITS[s.per]) return false;
    if (s.products && s.products.length && !s.products.includes(product.id)) return false;
    const large = product.kind === 'area';
    return large ? s.per !== 'sheet' && s.per !== 'side' : s.per !== 'sqm';
  });
}

// What one service costs on this job: { key, id, label, detail, amount }.
// job = { pieces, sheets, sides, sqm, artworks, base }   base = the price before services
export function serviceLine(service, job) {
  const price = num(service.price);
  const n = (count, one, many) => `${count.toLocaleString('en-KE')} ${count === 1 ? one : many}`;
  const by = {
    piece: () => [job.pieces * price, n(job.pieces, 'piece', 'pieces')],
    hundred: () => [Math.ceil(job.pieces / 100) * price, n(job.pieces, 'piece', 'pieces')],
    sheet: () => [num(job.sheets) * price, n(num(job.sheets), 'sheet', 'sheets')],
    side: () => [num(job.sheets) * num(job.sides, 1) * price, n(num(job.sheets) * num(job.sides, 1), 'side', 'sides')],
    sqm: () => [num(job.sqm) * price, `${num(job.sqm)} m²`],
    artwork: () => [num(job.artworks, 1) * price, n(num(job.artworks, 1), 'artwork', 'artworks')],
    job: () => [price, ''],
    percent: () => [(num(job.base) * price) / 100, `+${price}%`],
  }[service.per] || (() => [0, '']);
  const [amount, detail] = by();
  const least = num(service.min);
  return { key: 'service', id: service.id, label: service.name, detail: amount < least ? `${detail}${detail ? ' · ' : ''}smallest charge` : detail, amount: money(Math.max(least, amount)) };
}

export function findMaterial(priceList, id) {
  const list = (priceList.largeFormat && priceList.largeFormat.materials) || [];
  return list.find((m) => m.id === id) || list[0] || null;
}

// A sheet printed on both sides is laminated on both sides (one side only would curl).
// Printed on one side: the customer chooses one side or both.
export const laminateSidesOf = (printedSides, wanted) => (printedSides === 2 || Number(wanted) === 2 ? 2 : 1);

export function laminateLine(film, sheets, sides, area = 1) {
  return {
    key: 'laminate', label: `${film.name} lamination`,
    detail: `${sheets} ${sheets === 1 ? 'sheet' : 'sheets'}${sides === 2 ? ' · both sides' : ' · one side'}`,
    amount: money(num(film.price) * area * sides * sheets),
  };
}

export function cuttingLine(pl, artworks, sheets) {
  const n = Math.max(1, Math.floor(num(artworks, 1)));
  return { key: 'cutting', label: 'Cutting', detail: n > 1 ? `${n} different artworks` : 'cut to size', amount: money(num(pl.cutting.perArtwork) * n + num(pl.cutting.perSheet) * sheets) };
}

/**
 * spec (made by each tool from its plan):
 *   { artworks?: how many different designs (each one is cut on its own),
 *     groups: [{ label, sheets, sheetW, sheetH, sides, laminateSides?, paper?, gsm?, sticker?, noLaminate? }],   // what gets printed
 *     cut: 'guillotine' | 'contour' | 'none', books: number, binding: 'staple' | 'glue' | 'pad' | null }
 *   A group with its own `paper` (an id from the price list) or `gsm` keeps it; the others use the customer's paper.
 * options (chosen by the customer): { paper: id | null, colour: boolean, laminate: 'none' | an id from the price list, laminateSides?: 1 | 2 }
 * Returns { currency, lines: [{ label, detail, amount }], subtotal, discountPct, discount, total, sheets, example }
 */
export function quotePrice(spec, options = {}, priceList = DEFAULT_PRICE_LIST) {
  const opt = { ...DEFAULT_OPTIONS, ...options };
  const pl = fullPriceList(priceList || DEFAULT_PRICE_LIST);
  const lines = [];
  let sheets = 0;
  let printed = 0;

  for (const g of (spec && spec.groups) || []) {
    const n = Math.floor(num(g.sheets));
    if (!n) continue;
    const area = sheetFactor(num(g.sheetW, 297), num(g.sheetH, 420));
    const sides = g.sides === 2 ? 2 : 1;
    const paper = findPaper(pl, g.paper ? { id: g.paper, sticker: !!g.sticker } : g.gsm ? { gsm: g.gsm } : { id: opt.paper, sticker: !!g.sticker });
    const print = opt.colour === false ? num(pl.print && pl.print.mono) : num(pl.print && pl.print.colour);
    const perSheet = (num(paper && paper.priceA3) + print * sides) * area;
    printed += perSheet * n;
    sheets += n;
    lines.push({
      label: g.label || 'Printing',
      detail: `${n} ${n === 1 ? 'sheet' : 'sheets'} · ${paper ? paper.name : 'paper'} · ${opt.colour === false ? 'black & white' : 'colour'}${sides === 2 ? ' · both sides' : ''}`,
      amount: money(perSheet * n),
    });
    const film = opt.laminate !== 'none' && !g.noLaminate ? findLaminate(pl, opt.laminate) : null;
    if (film) lines.push(laminateLine(film, n, laminateSidesOf(sides, g.laminateSides || opt.laminateSides), area));
  }

  // Quantity discount on printing and paper only (finishing is hand work, it does not get cheaper).
  const tier = [...(pl.discounts || [])].sort((a, b) => b.sheets - a.sheets).find((d) => sheets >= num(d.sheets, Infinity));
  const discountPct = tier ? Math.min(90, num(tier.pct)) : 0;
  const discount = money((printed * discountPct) / 100);

  if (spec && spec.cut === 'guillotine' && sheets && pl.cutting) {
    lines.push(cuttingLine(pl, spec.artworks || opt.artworks, sheets));
  }
  if (spec && spec.cut === 'contour' && sheets && pl.contourCut) {
    lines.push({ label: 'Cut around the design', detail: `${sheets} ${sheets === 1 ? 'sheet' : 'sheets'}`, amount: money(num(pl.contourCut.perSheet) * sheets) });
  }
  const books = Math.floor(num(spec && spec.books));
  if (spec && spec.binding && books && pl.binding && num(pl.binding[spec.binding]) > 0) {
    const names = { staple: 'Stapling', glue: 'Glue binding', pad: 'Padding into books' };
    lines.push({ label: names[spec.binding] || 'Binding', detail: `${books} ${books === 1 ? 'book' : 'books'}`, amount: money(num(pl.binding[spec.binding]) * books) });
  }

  const subtotal = money(lines.reduce((a, l) => a + l.amount, 0));
  let total = roundUp(subtotal - discount, pl);
  const minimum = num(pl.minOrder);
  const atMinimum = sheets > 0 && total < minimum;
  if (atMinimum) total = minimum;
  if (!sheets) total = 0;

  return { currency: pl.currency || 'KES', lines, subtotal, discountPct, discount, total, atMinimum, sheets, example: !!pl.example };
}

// "KSh 1,250" (no cents unless there are some)
export function formatMoney(amount, currency = 'KES') {
  const n = Number(amount) || 0;
  const text = n.toLocaleString('en-KE', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
  return `${currency === 'KES' ? 'KSh' : currency} ${text}`;
}

// Checks a price list typed by the shop owner. Returns a clean copy or throws a clear message.
export function cleanPriceList(input) {
  const src = input && typeof input === 'object' ? input : {};
  const d = DEFAULT_PRICE_LIST;
  const price = (v, what) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 1e7) throw new Error(`${what}: enter a price of 0 or more.`);
    return money(n);
  };
  const makeId = (value, fallback) => String(value || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30) || fallback;
  const line = (v, max = 80) => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').slice(0, max);
  const full = fullPriceList(src);
  const papers = (Array.isArray(src.papers) ? src.papers : []).slice(0, 80).map((p, i) => {
    const name = String((p && p.name) || '').trim().slice(0, 60);
    if (!name) throw new Error(`Paper ${i + 1}: enter a name.`);
    return { id: makeId(p && p.id, `paper${i + 1}`), name, gsm: Math.round(num(p.gsm)), priceA3: price(p.priceA3, name), ...(line(p.note) ? { note: line(p.note) } : {}), ...(p.sticker ? { sticker: true } : {}) };
  });
  if (!papers.length) throw new Error('Add at least one paper.');
  if (new Set(papers.map((p) => p.id)).size !== papers.length) throw new Error('Two papers have the same id.');
  const laminates = full.laminates.slice(0, 20).map((l, i) => {
    const name = line(l && l.name, 40);
    if (!name) throw new Error(`Lamination ${i + 1}: enter a name.`);
    return { id: makeId(l.id, `film${i + 1}`), name, price: price(l.price, name), ...(line(l.note) ? { note: line(l.note) } : {}) };
  });
  if (laminates.some((l) => l.id === 'none') || new Set(laminates.map((l) => l.id)).size !== laminates.length) throw new Error('Two kinds of lamination have the same id.');
  const services = full.services.slice(0, 60).map((s, i) => {
    const name = line(s && s.name, 50);
    if (!name) throw new Error(`Service ${i + 1}: enter a name.`);
    if (!SERVICE_UNITS[s.per]) throw new Error(`${name}: choose how it is charged.`);
    const amount = price(s.price, name);
    if (s.per === 'percent' && amount > 500) throw new Error(`${name}: ${amount}% is too much.`);
    const least = s.min === undefined || s.min === '' || s.min === null ? 0 : price(s.min, `${name}, smallest charge`);
    return {
      id: makeId(s.id, `service${i + 1}`), name, per: s.per, price: amount,
      products: (Array.isArray(s.products) ? s.products : []).map((x) => line(x, 40)).filter(Boolean).slice(0, 80),
      ...(line(s.note) ? { note: line(s.note) } : {}), ...(least > 0 ? { min: least } : {}), ...(s.active === false ? { active: false } : {}),
    };
  });
  if (new Set(services.map((s) => s.id)).size !== services.length) throw new Error('Two services have the same id.');
  const clock = (v, what) => {
    if (v === undefined || v === null || v === '') return '';
    const t = cleanTime(v);
    if (!t) throw new Error(`${what}: write the time like 11:00.`);
    return t;
  };
  const speeds = full.speeds.slice(0, 10).map((s, i) => {
    const name = line(s && s.name, 40);
    if (!name) throw new Error(`Faster option ${i + 1}: enter a name.`);
    const pct = price(s.pct || 0, name);
    if (pct > 500) throw new Error(`${name}: ${pct}% is too much.`);
    const id = makeId(s.id, `speed${i + 1}`);
    return {
      id: id === 'standard' ? `speed${i + 1}` : id, name, days: Math.min(30, Math.floor(num(s.days))), before: clock(s.before, `${name}, order before`), by: clock(s.by, `${name}, ready by`),
      pct, fee: price(s.fee || 0, name), maxSheets: Math.floor(num(s.maxSheets)), ...(s.active === false ? { active: false } : {}),
    };
  });
  if (new Set(speeds.map((s) => s.id)).size !== speeds.length) throw new Error('Two faster options have the same id.');
  const areas = full.delivery.areas.slice(0, 200).map((a, i) => {
    const name = line(a && a.name, 60);
    if (!name) throw new Error(`Delivery area ${i + 1}: enter a name.`);
    const id = makeId(a.id, `area${i + 1}`);
    return { id: id === 'other' ? `area${i + 1}` : id, name, fee: price(a.fee, name) };
  });
  if (new Set(areas.map((a) => a.id)).size !== areas.length) throw new Error('Two delivery areas have the same id.');
  if (full.delivery.enabled && !areas.length) throw new Error('Delivery is on: add at least one area, or switch it off.');
  // A value the shop typed, else the example value.
  const pick = (group, key, what) => price(src[group] && src[group][key] !== undefined ? src[group][key] : d[group][key], what);
  const whole = (group, key, min, max) => {
    const v = src[group] && src[group][key] !== undefined ? Number(src[group][key]) : d[group][key];
    return Math.min(max, Math.max(min, Math.round(Number.isFinite(v) ? v : d[group][key])));
  };
  const flag = (group, key) => (src[group] && src[group][key] !== undefined ? !!src[group][key] : d[group][key]);
  const discounts = (Array.isArray(src.discounts) ? src.discounts : d.discounts)
    .slice(0, 8)
    .map((t) => ({ sheets: Math.max(1, Math.floor(num(t.sheets, 1))), pct: Math.min(90, num(t.pct)) }))
    .filter((t) => t.pct > 0)
    .sort((a, b) => a.sheets - b.sheets);

  const lf = src.largeFormat && typeof src.largeFormat === 'object' ? src.largeFormat : {};
  const materials = (Array.isArray(lf.materials) && lf.materials.length ? lf.materials : d.largeFormat.materials).slice(0, 30).map((m, i) => {
    const name = String((m && m.name) || '').trim().slice(0, 60);
    if (!name) throw new Error(`Large format material ${i + 1}: enter a name.`);
    const roll = Math.round(num(m.rollWidth, 1520));
    if (roll < 200 || roll > 6000) throw new Error(`${name}: the roll width must be between 200 and 6000 mm.`);
    return { id: makeId(m && m.id, `material${i + 1}`), name, pricePerSqm: price(m.pricePerSqm, name), rollWidth: roll };
  });
  if (new Set(materials.map((m) => m.id)).size !== materials.length) throw new Error('Two large format materials have the same id.');

  return {
    v: 3,
    currency: String(src.currency || 'KES').toUpperCase().slice(0, 3),
    example: false,
    papers,
    print: { colour: pick('print', 'colour', 'Colour printing'), mono: pick('print', 'mono', 'Black & white printing') },
    laminates,
    services,
    cutting: { perArtwork: price(full.cutting.perArtwork, 'Cutting'), perSheet: price(full.cutting.perSheet, 'Cutting per sheet') },
    contourCut: { perSheet: pick('contourCut', 'perSheet', 'Cut around design') },
    binding: { staple: pick('binding', 'staple', 'Stapling'), glue: pick('binding', 'glue', 'Glue binding'), pad: pick('binding', 'pad', 'Padding') },
    discounts,
    minOrder: price(src.minOrder !== undefined ? src.minOrder : d.minOrder, 'Minimum order'),
    roundTo: Math.max(1, Math.round(num(src.roundTo, d.roundTo))),
    largeFormat: {
      materials,
      eyelet: pick('largeFormat', 'eyelet', 'Eyelets'),
      hem: pick('largeFormat', 'hem', 'Hemming'),
      pocket: pick('largeFormat', 'pocket', 'Pole pockets'),
      laminate: pick('largeFormat', 'laminate', 'Large format lamination'),
      rollupStand: pick('largeFormat', 'rollupStand', 'Roll-up stand'),
      minSqm: Math.min(10, Math.max(0, num(lf.minSqm, d.largeFormat.minSqm))),
    },
    offset: {
      enabled: flag('offset', 'enabled'),
      pressName: String((src.offset && src.offset.pressName) || d.offset.pressName).trim().slice(0, 40) || d.offset.pressName,
      sheetW: whole('offset', 'sheetW', 200, 2000),
      sheetH: whole('offset', 'sheetH', 200, 2000),
      gripper: whole('offset', 'gripper', 0, 50),
      margin: whole('offset', 'margin', 0, 50),
      plate: pick('offset', 'plate', 'Offset plate'),
      setup: pick('offset', 'setup', 'Offset setup'),
      runPer1000: pick('offset', 'runPer1000', 'Offset running'),
      wasteSheets: whole('offset', 'wasteSheets', 0, 5000),
      wastePct: whole('offset', 'wastePct', 0, 50),
      paperPct: whole('offset', 'paperPct', 1, 200),
      minQuantity: whole('offset', 'minQuantity', 1, 1000000),
      extraDays: whole('offset', 'extraDays', 0, 60),
    },
    design: { fee: pick('design', 'fee', 'Design fee') },
    speeds,
    delivery: { enabled: !!full.delivery.enabled, areas },
  };
}
