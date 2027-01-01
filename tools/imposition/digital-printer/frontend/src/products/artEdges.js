// Looks at the customer's pages at the finished size: does colour reach the edge, and is that
// edge ONE colour? Then pieces can touch on the sheet, more fit, and the price is lower.
import { computeArtFit, oneColourEdge, edgeInk } from '@engine';
import { drawPiece } from '../tools/cards/drawPiece.js';

// renders[i] = picture of page i.   art = [[front, back], ...]
// Returns { touch, ink }: touch = the pieces may touch, ink = colour reaches an edge somewhere.
export function readEdges(geometry, renders, art, { w, h }) {
  const seen = new Map();
  const edgeOf = (i) => {
    if (seen.has(i)) return seen.get(i);
    const page = geometry.pages[i];
    const fit = computeArtFit({ srcW: page.trimMm.w, srcH: page.trimMm.h, srcBleed: page.bleedMm, outW: w, outH: h, mode: 'fill' });
    const k = Math.min(8, 700 / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(8, Math.round(w * k));
    canvas.height = Math.max(8, Math.round(h * k));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    drawPiece(ctx, renders[i], fit, page, 0, 0, k);
    const shot = { data: ctx.getImageData(0, 0, canvas.width, canvas.height).data, width: canvas.width, height: canvas.height, pxPerMm: k };
    const out = { ...oneColourEdge(shot), ink: edgeInk(shot).touches };
    seen.set(i, out);
    return out;
  };
  // Fronts lie next to fronts and backs next to backs: each side needs one colour of its own.
  const same = (list) => {
    const edges = [...new Set(list)].map(edgeOf);
    return edges.every((e) => e.one && e.colour.every((v, k) => Math.abs(v - edges[0].colour[k]) <= 24));
  };
  const fronts = art.map((a) => a[0]);
  const backs = art.map((a) => a[1]).filter((i) => i !== null && i !== undefined);
  const touch = same(fronts) && (!backs.length || same(backs));
  return { touch, ink: [...fronts, ...backs].some((i) => edgeOf(i).ink) };
}
