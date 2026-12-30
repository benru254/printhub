// Draws every page of a customer's file once, small, and notes how it looks. Used to show the
// pages, to guess which one is the back, and to see if the edge is one colour.
import { openPdf } from './pdfRender.js';

const LOOK_W = 24;
const LOOK_H = 16;
export const MAX_READ_PAGES = 101; // 100 names and one back

// Many pages are drawn smaller, so an old phone does not run out of memory.
export const readPx = (n) => (n <= 4 ? 1000 : n <= 12 ? 560 : 340);

// A page as 24 x 16 colours: enough to say "these two look alike".
export function lookOf(canvas) {
  const c = document.createElement('canvas');
  c.width = LOOK_W;
  c.height = LOOK_H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(canvas, 0, 0, LOOK_W, LOOK_H);
  const { data } = g.getImageData(0, 0, LOOK_W, LOOK_H);
  const out = [];
  for (let i = 0; i < data.length; i += 4) out.push(data[i], data[i + 1], data[i + 2]);
  return out;
}

export function pictureOf(canvas, longest = 220, quality = 0.75) {
  const s = Math.min(1, longest / Math.max(canvas.width, canvas.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(canvas.width * s));
  c.height = Math.max(1, Math.round(canvas.height * s));
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(canvas, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}

// -> { renders, looks, pictures } for the first `count` pages. onPage(done, total) while working.
export async function readPages(bytes, count, onPage) {
  const pdf = await openPdf(bytes);
  try {
    const n = Math.min(count, MAX_READ_PAGES);
    const renders = [];
    for (let i = 0; i < n; i++) {
      renders.push(await pdf.render(i, readPx(n)));
      if (onPage) onPage(i + 1, n);
    }
    return { renders, looks: renders.map((r) => lookOf(r.canvas)), pictures: renders.map((r) => pictureOf(r.canvas)) };
  } finally {
    pdf.destroy();
  }
}
