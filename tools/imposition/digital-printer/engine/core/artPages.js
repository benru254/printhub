// WHICH PAGE IS WHAT. A customer's file can hold one card (front and back), or many: five
// names with one back that stays the same, or front, back, front, back...
// This guesses from how the pages LOOK; the customer sees the guess and can change it.
//
// The result is always a list of designs: [[front, back], ...] with page numbers from 0,
// back = null when that side stays white. The same list travels to the operator's tool.

export const PAGE_MODES = ['one', 'shared', 'pairs', 'fronts'];

// The designs for a way of reading the pages. n = number of pages, back = the repeating page (mode 'shared').
export function artFor(mode, n, back = n - 1) {
  const all = Array.from({ length: n }, (_, i) => i);
  if (mode === 'shared') return all.filter((i) => i !== back).map((i) => [i, back]);
  if (mode === 'pairs') return all.filter((i) => i % 2 === 0).map((i) => [i, i + 1 < n ? i + 1 : null]);
  if (mode === 'fronts') return all.map((i) => [i, null]);
  return [[0, n > 1 ? 1 : null]];
}

/**
 * looks[i] = a tiny picture of page i: an array of numbers 0..255, all the same length.
 * offersBoth = the product can be printed on both sides.
 * Returns { mode, back, art, sure }. sure = false: ask the customer to check it.
 */
export function guessPages(looks, offersBoth = true) {
  const n = looks.length;
  const make = (mode, sure, back = null) => ({ mode, back, sure, art: artFor(mode, n, back ?? undefined) });
  if (n <= 1) return make('one', true);
  if (!offersBoth) return make('fronts', true);

  const dist = looks.map((a) => looks.map((b) => difference(a, b)));
  const mean = (list) => (list.length ? list.reduce((s, v) => s + v, 0) / list.length : 0);
  const within = (ids) => mean(ids.flatMap((i, k) => ids.slice(k + 1).map((j) => dist[i][j])));

  if (n === 2) {
    // Two pages are a front and a back, nearly always. When they look almost the same they can
    // be two names, but also a plain white card with little text on it: then the customer checks.
    return make('one', dist[0][1] >= 0.045);
  }

  // One page that looks different from all the others, while the others look alike: the back.
  const all = looks.map((_, i) => i);
  const odd = all.map((i) => {
    const others = all.filter((j) => j !== i);
    return { i, apart: mean(others.map((j) => dist[i][j])), rest: within(others) };
  }).sort((a, b) => b.apart / (b.rest + 0.01) - a.apart / (a.rest + 0.01))[0];
  const sharedScore = odd.apart / (odd.rest + 0.01);

  // Front, back, front, back: the odd pages look alike, the even pages look alike, and not each other.
  let pairScore = 0;
  if (n % 2 === 0) {
    const fronts = all.filter((i) => i % 2 === 0);
    const backs = all.filter((i) => i % 2 === 1);
    const cross = mean(fronts.flatMap((i) => backs.map((j) => dist[i][j])));
    pairScore = cross / (Math.max(within(fronts), within(backs)) + 0.01);
  }
  if (pairScore >= 1.7 && pairScore >= sharedScore) return make('pairs', true);
  if (sharedScore >= 1.7 && odd.apart > 0.04) return make('shared', true, odd.i);
  // All alike: many names printed on one side.
  if (within(all) < 0.045) return make('fronts', false);
  return n % 2 === 0 ? make('pairs', false) : make('shared', false, n - 1);
}

function difference(a, b) {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += Math.abs(a[i] - b[i]);
  return n ? s / n / 255 : 0;
}

// The designs an order or the tool asks for, checked against the file:
// [{ front, back, qty }] or null when they do not belong to this file.
export function cleanDesigns(designs, pageCount) {
  if (!Array.isArray(designs) || !designs.length) return null;
  const page = (v) => Number.isInteger(v) && v >= 0 && v < pageCount;
  const list = designs.map((d) => ({
    front: d && d.front, back: d && d.back !== undefined ? d.back : null, qty: Math.max(1, Math.floor(Number(d && d.qty)) || 1),
  }));
  return list.every((d) => page(d.front) && (d.back === null || page(d.back))) ? list : null;
}

/**
 * The sheets for several designs. Each design fills whole sheets first; what is left over shares
 * a sheet with the next one, so not one sheet more is used than needed. Empty spots on the last
 * sheet get a few extra pieces.
 * Returns { sheets, kinds: [{ count, spots: [design index for each spot] }] } in printing order.
 */
export function gangSheets(designs, perSheet) {
  if (!(perSheet > 0)) return { sheets: 0, kinds: [] };
  const kinds = [];
  let part = [];
  const close = () => {
    kinds.push({ count: 1, spots: part });
    part = [];
  };
  designs.forEach((d, i) => {
    let left = d.qty;
    if (part.length) {
      const take = Math.min(left, perSheet - part.length);
      part.push(...Array(take).fill(i));
      left -= take;
      if (part.length === perSheet) close();
    }
    const whole = Math.floor(left / perSheet);
    if (whole) kinds.push({ count: whole, spots: Array(perSheet).fill(i) });
    left -= whole * perSheet;
    if (left) part = Array(left).fill(i);
  });
  if (part.length) {
    for (let k = 0; part.length < perSheet; k++) part.push(k % designs.length);
    close();
  }
  return { sheets: kinds.reduce((a, k) => a + k.count, 0), kinds };
}
