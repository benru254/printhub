// Looks at the pictures of the customer's pages at the finished size: is the edge of each one a
// single colour? Then pieces can touch on the sheet, more fit, and the price is lower.
import { computeArtFit, oneColourEdge } from '@engine';
import { drawPiece } from '../tools/cards/drawPiece.js';

export const MAX_CHECKED_PAGES = 12;

// renders[i] = picture of page i.  Returns true (they can touch) or false.
export function canTouch(geometry, renders, { w, h }) {
  const colours = [];
  for (let i = 0; i < Math.min(geometry.pages.length, renders.length); i++) {
    const page = geometry.pages[i];
    const fit = computeArtFit({ srcW: page.trimMm.w, srcH: page.trimMm.h, srcBleed: page.bleedMm, outW: w, outH: h, mode: 'fill' });
    const k = Math.min(8, 700 / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(8, Math.round(w * k));
    canvas.height = Math.max(8, Math.round(h * k));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    drawPiece(ctx, renders[i], fit, page, 0, 0, k);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const edge = oneColourEdge({ data, width: canvas.width, height: canvas.height, pxPerMm: k });
    if (!edge.one) return false;
    colours.push(edge.colour);
  }
  // A front and a back are on different sides of the paper, so they may differ. With more pages
  // (several names) different designs lie next to each other: then all must have the same edge.
  if (colours.length <= 2) return true;
  return colours.every((c) => c.every((v, k) => Math.abs(v - colours[0][k]) <= 24));
}
