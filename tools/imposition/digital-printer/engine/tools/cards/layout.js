// STEP & REPEAT: the same item repeated in a grid, as many as fit.
// All values in mm, origin = TOP-LEFT of the sheet (like a screen).
// margins: { top, right, bottom, left } that the printer cannot print on (a number = all sides).

import { toMargins, maxMargin } from '../../core/printers.js';

export const MARK_LENGTH = 4; // crop mark line length (mm)
export const SHORT_MARK = 2.5; // used when a piece only just fits (an A3 with bleed on SRA3 paper)
export const MARK_MIN_OFFSET = 2; // gap between trim edge and the start of a mark (mm)

// evenCols: keep an even number of columns (work and turn needs a left half and a right half).
export function computeStepRepeat({ sheetW, sheetH, itemW, itemH, margins, margin, gap, bleed, marks, allowRotate, evenCols = false, markLength = MARK_LENGTH }) {
  const m = toMargins(margins ?? margin ?? 0);
  const markOffset = Math.max(bleed, MARK_MIN_OFFSET);
  // Space needed around the whole grid: room for crop marks, or at least the bleed.
  const outer = marks ? markOffset + markLength : bleed;

  const availW = sheetW - m.left - m.right - 2 * outer;
  const availH = sheetH - m.top - m.bottom - 2 * outer;

  const options = [{ rotated: false, w: itemW, h: itemH }];
  if (allowRotate && Math.abs(itemW - itemH) > 0.01) options.push({ rotated: true, w: itemH, h: itemW });

  let best = null;
  for (const o of options) {
    let cols = fitCount(availW, o.w, gap);
    if (evenCols && cols % 2) cols -= 1;
    const rows = fitCount(availH, o.h, gap);
    const count = cols * rows;
    if (!best || count > best.count) best = { ...o, cols, rows, count };
  }

  const base = {
    sheetW, sheetH, margins: m, margin: maxMargin(m), gap, bleed, marks,
    markOffset, markLength, outer, itemW, itemH,
  };

  if (best.count === 0) {
    return { ...base, count: 0, cols: 0, rows: 0, rotated: false, slots: [], grid: null, effBleed: 0, bleedClipped: false, wastePct: 100 };
  }

  const { cols, rows, w, h, rotated, count } = best;
  const gridW = cols * w + (cols - 1) * gap;
  const gridH = rows * h + (rows - 1) * gap;
  // Centre the grid inside the printable area.
  const x0 = m.left + outer + (availW - gridW) / 2;
  const y0 = m.top + outer + (availH - gridH) / 2;

  const slots = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      slots.push({ x: x0 + c * (w + gap), y: y0 + r * (h + gap), w, h, rotated });
    }
  }

  // If the gap is narrower than two bleeds, neighbouring bleeds would overlap. Trim them to fit.
  const effBleed = Math.min(bleed, gap / 2);
  const usedArea = count * itemW * itemH;

  return {
    ...base,
    count,
    cols,
    rows,
    rotated,
    slots,
    grid: { x: x0, y: y0, w: gridW, h: gridH },
    effBleed,
    bleedClipped: effBleed < bleed,
    wastePct: Math.round(100 * (1 - usedArea / (sheetW * sheetH))),
  };
}

export const MIN_BORDER = 3; // mm, thinnest white border that still looks even after cutting
export const MAX_BORDER = 7; // mm, wider than this no longer looks like a thin border

/**
 * WHITE BORDER layout: pieces edge to edge with one cut between them.
 * First inside the printer's margins; and on the WHOLE sheet when that fits more. The strip
 * the printer can't reach then falls inside the outer pieces, so every piece gets a white
 * border at least that wide (all pieces the same, so it looks meant).
 * Adds `border` (mm) and `wholeSheet` to the layout.
 */
export function computeBorderLayout({ sheetW, sheetH, itemW, itemH, margins, marks, allowRotate, evenCols = false }) {
  const m = toMargins(margins);
  const grid = (mm, withMarks) => computeStepRepeat({ sheetW, sheetH, itemW, itemH, margins: mm, gap: 0, bleed: 0, marks: withMarks, allowRotate, evenCols });
  let best = { ...grid(m, marks), border: MIN_BORDER, wholeSheet: false };
  if (marks) {
    const plain = grid(m, false); // no room for cut marks
    if (plain.count > best.count) best = { ...plain, border: MIN_BORDER, wholeSheet: false };
  }
  const whole = grid(0, false);
  if (whole.count > best.count) {
    const g = whole.grid;
    const need = Math.max(m.left - g.x, m.right - (sheetW - g.x - g.w), m.top - g.y, m.bottom - (sheetH - g.y - g.h));
    const border = Math.max(MIN_BORDER, Math.ceil(need * 2 - 1e-6) / 2);
    if (border <= Math.min(MAX_BORDER, 0.08 * Math.min(itemW, itemH))) {
      best = { ...whole, margins: m, margin: maxMargin(m), border, wholeSheet: true };
    }
  }
  return best;
}

/**
 * TOUCHING layout: colour to the edge, no space between the pieces, one cut between two.
 * Only for designs whose edge is one colour all around, so a cut that is a hair off does not show.
 * bleed: what the file itself has. A little of it is printed over the neighbour (same colour)
 * and outside the outer pieces.
 */
export function computeTouchLayout({ sheetW, sheetH, itemW, itemH, margins, marks, allowRotate, evenCols = false, bleed = 0 }) {
  const grid = (withMarks) => computeStepRepeat({ sheetW, sheetH, itemW, itemH, margins, gap: 0, bleed: 0, marks: withMarks, allowRotate, evenCols });
  let best = grid(marks);
  if (marks) {
    const plain = grid(false);
    if (plain.count > best.count) best = plain;
  }
  return best.count ? { ...best, effBleed: Math.min(1, bleed) } : best;
}

// How many items of `size` fit in `length` with `gap` between them.
export function fitCount(length, size, gap) {
  if (size <= 0 || length < size) return 0;
  return Math.floor((length + gap) / (size + gap) + 1e-9);
}
