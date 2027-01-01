// The full plan for a Cards job: finished size, how the design fits, settings and sheet layout.
// ONE function used by the screen, the PDF builder and (later) the API and bots,
// so they always agree.

import { getSheet, orientSheet } from '../../core/sheets.js';
import { computeArtFit } from '../../core/artFit.js';
import { cleanDesigns, gangSheets } from '../../core/artPages.js';
import { DEFAULT_PRINTER } from '../../core/printers.js';
import { clampRadius } from '../../core/shapes.js';
import { pressMarks, PRESS_STRIP } from '../../core/pressMarks.js';
import { computeStepRepeat, computeBorderLayout, computeTouchLayout, SHORT_MARK } from './layout.js';
import { resolveSettings, MAX_BLEED, STANDARD_BLEED } from './settings.js';

// The design made a little smaller, centred on the piece with white all around it.
function fitInsideBorder(page, out, border, mode) {
  const f = computeArtFit({
    srcW: page.trimMm.w, srcH: page.trimMm.h, srcBleed: 0,
    outW: out.w - 2 * border, outH: out.h - 2 * border, mode: mode === 'stretch' ? 'stretch' : 'fit',
  });
  return { ...f, outW: out.w, outH: out.h, coverX: false, coverY: false, maxBleed: 0, cropW: 0, cropH: 0, padW: out.w - f.artW, padH: out.h - f.artH };
}

/**
 * inkTouches: true when the design's colour reaches its edges (from the picture check).
 * It decides whether "auto" makes bleed for a file that has none.
 * inkNear: true when text or detail is so close to the edge that a white border would touch it.
 * edgeMixed: true when the edge is NOT one colour, so touching pieces are a risk (only a note).
 * base.designs: several designs in one file, [{ front, back, qty }] with page numbers (core/artPages.js).
 * design: which of them `sides` and `fits` describe (what the screen is showing).
 * contour: for shape 'contour', the cut lines found around the design
 * ({ outlines, coverage, pieces } from contourFromPixels), or null while they are being found.
 */
export function planCards({ geometry, base, overrides = {}, customSheets = [], printer = DEFAULT_PRINTER, inkTouches = false, inkNear = false, edgeMixed = false, contour = null, design = 0 }) {
  const designs = cleanDesigns(base.designs, geometry.pages.length);
  const shown = designs ? designs[Math.min(Math.max(0, design), designs.length - 1)] : null;
  const pagesOf = (d) => [d.front, d.back].filter((i) => i !== null).map((i) => geometry.pages[i]);
  const sides = shown ? pagesOf(shown) : geometry.pages.slice(0, 2);
  const first = sides[0];
  const twoSided = designs ? designs.some((d) => d.back !== null) : sides.length >= 2;
  const many = !!designs && designs.length > 1;
  // Every page that gets printed, once.
  const used = designs ? [...new Set(designs.flatMap((d) => [d.front, d.back]).filter((i) => i !== null))].map((i) => geometry.pages[i]) : sides;
  // One layout for all designs, so it cannot depend on the edge of the one on the screen.
  if (many) inkTouches = true;

  const out = base.size ? { w: base.size.w, h: base.size.h } : { w: first.trimMm.w, h: first.trimMm.h };
  const mode = base.size ? base.fitMode : 'fill';

  let fitOf = (p) => computeArtFit({ srcW: p.trimMm.w, srcH: p.trimMm.h, srcBleed: p.bleedMm, outW: out.w, outH: out.h, mode });
  let fits = sides.map(fitOf);
  const sourceBleed = Math.min(MAX_BLEED, ...used.map((p) => fitOf(p).maxBleed));

  // Make bleed when the file doesn't have enough: always for mirror/stretch,
  // and on "auto" only when colour touches the edge (white edges don't need it).
  const straightPiece = (base.shape || 'rect') === 'rect' && base.cutter !== 'plotter';
  const edge = base.edge === 'full' || (base.edge === 'touch' && !straightPiece) ? 'full' : (base.edge === 'border' || base.edge === 'touch') && straightPiece ? base.edge : null;
  const needsBleed = sourceBleed < STANDARD_BLEED - 0.05;
  const choice = base.makeBleed || 'auto';
  let madeBleed = null;
  if (edge === 'border' || edge === 'touch') madeBleed = null;
  else if (needsBleed && (choice === 'mirror' || choice === 'stretch')) madeBleed = choice;
  else if (needsBleed && edge === 'full') madeBleed = 'mirror';
  else if (needsBleed && choice === 'auto' && inkTouches) madeBleed = 'mirror';

  const availBleed = edge === 'border' || edge === 'touch' ? 0 : madeBleed ? MAX_BLEED : sourceBleed;
  const settings = resolveSettings(base, overrides, { availBleed, printer, twoSided });

  // Offset press options.
  // Work and turn: fronts on the left half, backs on the right half, one set of plates.
  // The sheet is turned left to right, so the left and right margins must be equal.
  const plotter = base.cutter === 'plotter' || base.shape === 'contour';
  const wantTurn = !!base.workAndTurn && twoSided && !plotter && !many;
  const printerTop = settings.margins.top;
  if (wantTurn) {
    const lr = Math.max(settings.margins.left, settings.margins.right);
    settings.margins = { ...settings.margins, left: lr, right: lr };
  }
  // Press marks sit in a strip along the top, so the pieces start a little lower.
  if (base.pressMarks) settings.margins = { ...settings.margins, top: printerTop + PRESS_STRIP };

  const layoutWithGap = (sheet, gap, markLength) =>
    computeStepRepeat({
      markLength,
      sheetW: sheet.w,
      sheetH: sheet.h,
      itemW: out.w,
      itemH: out.h,
      margins: settings.margins,
      gap,
      bleed: settings.bleedUsed,
      marks: settings.marks,
      allowRotate: settings.allowRotate,
      evenCols: wantTurn,
    });

  // Smart gap: without bleed, pieces may share one cut line (gap 0) when that fits more.
  // Only on auto: a gap the user typed is always kept.
  const layoutFor = (sheet) => {
    if (edge === 'border') {
      return computeBorderLayout({
        sheetW: sheet.w, sheetH: sheet.h, itemW: out.w, itemH: out.h, margins: settings.margins,
        marks: settings.marks, allowRotate: settings.allowRotate, evenCols: wantTurn,
      });
    }
    if (edge === 'touch') {
      return computeTouchLayout({
        sheetW: sheet.w, sheetH: sheet.h, itemW: out.w, itemH: out.h, margins: settings.margins,
        marks: settings.marks, allowRotate: settings.allowRotate, evenCols: wantTurn, bleed: sourceBleed,
      });
    }
    let normal = layoutWithGap(sheet, settings.gap);
    if (!normal.count && settings.marks) normal = layoutWithGap(sheet, settings.gap, SHORT_MARK); // only just fits
    // Shapes and sticker cutters need space between pieces, so no shared cut lines for them.
    if (!straightPiece || overrides.gap !== undefined || settings.bleedUsed > 0 || settings.gap === 0) return normal;
    const shared = layoutWithGap(sheet, 0);
    return shared.count > normal.count ? { ...shared, sharedToFit: true } : normal;
  };

  const sheet = orientSheet(getSheet(base.sheet, customSheets), base.orientation);
  const layout = layoutFor(sheet);
  if (layout.gap !== settings.gap) settings.gap = layout.gap; // show the gap really used
  // White border: a design whose colour or text reaches into the border is made a little
  // smaller. A design that is already white near its edges is printed at its real size.
  let border = null;
  if (edge === 'border' && layout.count) {
    const shrunk = inkTouches || inkNear;
    border = { mm: layout.border, wholeSheet: layout.wholeSheet, shrunk };
    settings.safe = Math.max(settings.safe, layout.border + 1);
    if (shrunk) {
      fitOf = (p) => fitInsideBorder(p, out, layout.border, base.fitMode);
      fits = sides.map(fitOf);
    }
    border.scale = fits[0].scale;
  }
  // Several designs: which one goes in every spot of every sheet.
  const art = used.map((page) => ({ page, fit: fitOf(page) }));
  const at = (i) => (i === null ? null : used.findIndex((p) => p === geometry.pages[i]));
  const run = many ? gangSheets(designs, layout.count) : null;
  if (designs) settings.copies = designs.reduce((a, d) => a + d.qty, 0);
  const resized = Math.abs(out.w - first.trimMm.w) > 0.05 || Math.abs(out.h - first.trimMm.h) > 0.05;

  return {
    // designs: null, or [{ front, back, qty }] where front and back point into `art`.
    // run: null, or { sheets, kinds } = the different sheets to print (several designs).
    designs: designs && designs.map((d) => ({ front: at(d.front), back: at(d.back), qty: d.qty })),
    art,
    run,
    sides,
    out,
    mode,
    fits,
    availBleed,
    sourceBleed,
    needsBleed,
    madeBleed, // null, 'mirror' or 'stretch'
    inkTouches,
    edgeMixed,
    edge, // null, 'full', 'touch' or 'border'
    border, // { mm, wholeSheet, shrunk, scale } with a white border, else null
    settings,
    printer,
    flip: printer.flip || 'book',
    shape: {
      shape: ['rounded', 'ellipse', 'contour'].includes(base.shape) ? base.shape : 'rect',
      radius: clampRadius(base.radius ?? 3, out.w, out.h),
      // A cut line that follows the design can only be cut by a sticker cutter.
      cutter: base.cutter === 'plotter' || base.shape === 'contour' ? 'plotter' : 'guillotine',
      offset: base.contourOffset ?? 2,
      outlines: base.shape === 'contour' && contour ? contour.outlines : [],
      coverage: contour ? contour.coverage : null,
      pieces: contour ? contour.pieces : null,
      found: base.shape === 'contour' ? !!contour : true,
    },
    sheet,
    layout,
    layoutFor,
    resized,
    twoSided,
    // true: ONE sheet side holds fronts (left half) and backs (right half).
    workAndTurn: wantTurn && layout.count > 0 && layout.cols >= 2,
    pressMarks: base.pressMarks && layout.count > 0 ? pressMarks(layout, printerTop) : null,
    // Always at least 1 piece, even if the number box held nothing or a letter.
    sheetsNeeded: layout.count ? Math.ceil(Math.max(1, Math.floor(Number(settings.copies)) || 1) / layout.count) : 0,
  };
}

// How many pieces fit on each sheet size, for the sheet buttons.
export function countsBySheet(plan, ids, customSheets, orientation) {
  const out = {};
  for (const id of ids) out[id] = plan.layoutFor(orientSheet(getSheet(id, customSheets), orientation)).count;
  return out;
}
