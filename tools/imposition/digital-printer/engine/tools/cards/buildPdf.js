// Builds the print-ready imposed PDF with pdf-lib.
// The customer's pages are placed as vector objects: no quality loss,
// fonts and colours (including CMYK) are kept exactly as they are.
//
// Made bleed: when plan.madeBleed is set, `bleedArt` holds one picture per side
// (the finished piece plus its made bleed, exactly layout.effBleed mm on every side).
// That picture goes UNDER the real design, and the real design is drawn on top
// cut exactly at the trim, so everything inside the cut stays sharp vector.

import { PDFDocument } from 'pdf-lib';

// Several designs: every sheet is its own page, so the operator prints the PDF ONCE. Above this
// many sheets each different sheet is there once and the screen says how often to print it.
export const MAX_RUN_SHEETS = 1000;
export const runIsWhole = (plan) => !!plan.run && plan.run.sheets <= MAX_RUN_SHEETS;

import { mmToPt } from '../../core/units.js';
import { embedPiece, drawPieceAt, drawCropMarks, drawPressMarks } from '../../core/pdfPieces.js';
import { drawCutContours } from '../../core/cutContour.js';

export async function buildCardsPdf({ sourceBytes, plan, title = 'Imposed sheet', bleedArt = null }) {
  const { layout, sides, fits, flip, madeBleed } = plan;
  if (!layout.count) throw new Error('Nothing fits on this sheet.');

  const useMade = !!madeBleed && layout.effBleed > 0;
  const art = plan.designs ? plan.art : sides.map((page, i) => ({ page, fit: fits[i] }));
  if (useMade && (!bleedArt || bleedArt.length < art.length)) {
    throw new Error('The made bleed is missing. Please try again.');
  }

  const src = await PDFDocument.load(sourceBytes);
  const out = await PDFDocument.create();
  out.setTitle(title);
  out.setCreator('PrintHub Imposition');
  out.setProducer('PrintHub');

  const { sheetW, sheetH } = layout;

  const pieces = [];
  for (let i = 0; i < art.length; i++) {
    pieces.push(await embedPiece(out, src, {
      page: art[i].page,
      fit: art[i].fit,
      effBleed: layout.effBleed,
      out: plan.out,
      bleedArt: useMade ? bleedArt[i] : null,
    }));
  }

  if (plan.designs) {
    // spots[i] = the design in spot i. The back of a spot is drawn mirrored, so it lands behind its own front.
    const kinds = plan.run ? plan.run.kinds : [{ count: 1, spots: layout.slots.map(() => 0) }];
    for (const kind of kinds) {
      for (let n = 0; n < (runIsWhole(plan) ? kind.count : 1); n++) {
        for (const isBack of plan.twoSided ? [false, true] : [false]) {
          const sheet = out.addPage([mmToPt(sheetW), mmToPt(sheetH)]);
          layout.slots.forEach((slot, i) => {
            const d = plan.designs[kind.spots[i]];
            const piece = isBack ? d.back : d.front;
            if (piece !== null) drawPieceAt(sheet, pieces[piece], slot, { isBack, sheetW, sheetH, flip });
          });
          drawCropMarks(sheet, layout, { isBack, flip });
          if (!isBack && plan.shape && plan.shape.cutter === 'plotter') drawCutContours(out, sheet, layout, plan.out, plan.shape);
        }
      }
    }
    return out.save();
  }

  if (plan.workAndTurn) {
    // ONE page for both sides: each front (left half) has its back mirrored onto the right half.
    // Print, turn the stack left to right (same gripper edge), print again with the same plates.
    const sheet = out.addPage([mmToPt(sheetW), mmToPt(sheetH)]);
    layout.slots.forEach((slot, index) => {
      if (index % layout.cols >= layout.cols / 2) return;
      drawPieceAt(sheet, pieces[0], slot, { isBack: false, sheetW, sheetH, flip: 'book' });
      drawPieceAt(sheet, pieces[1], slot, { isBack: true, sheetW, sheetH, flip: 'book' });
    });
    drawCropMarks(sheet, layout, { isBack: false, flip: 'book' });
    if (plan.pressMarks) drawPressMarks(sheet, plan.pressMarks, sheetH);
    return out.save();
  }

  for (let i = 0; i < sides.length; i++) {
    const isBack = i === 1;
    const sheet = out.addPage([mmToPt(sheetW), mmToPt(sheetH)]);
    for (const slot of layout.slots) drawPieceAt(sheet, pieces[i], slot, { isBack, sheetW, sheetH, flip });
    drawCropMarks(sheet, layout, { isBack, flip });
    if (plan.pressMarks) drawPressMarks(sheet, plan.pressMarks, sheetH);
    // Sticker cutter: the cut line goes on the front only (that is the side the cutter reads).
    if (!isBack && plan.shape && plan.shape.cutter === 'plotter') {
      drawCutContours(out, sheet, layout, plan.out, plan.shape);
    }
  }

  return out.save();
}
