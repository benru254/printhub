// Makes the PROOF picture the customer approves: the pages of the design as the shop will
// print them, with the order's facts written underneath. One JPG that opens on any phone.

import { drawPiece } from '../tools/cards/drawPiece.js';

const W = 1200;
const PAD = 40;

//   pdf = an opened file (lib/pdfRender.js)    pages = page numbers to show (0 = first)
//   piece = a cards plan: draw the finished, cut pieces instead of the raw pages (all designs)
//   heading = "PROOF · Shop name · PH-XXXXXX"  lines = facts to print underneath
export async function makeProof(pdf, pages, { heading, lines = [], piece = null }) {
  const many = piece && piece.designs && piece.designs.length > 1;
  const px = pages.length > 12 ? 500 : pages.length > 4 ? 800 : 1500;
  const raw = [];
  for (const i of pages) raw.push(await pdf.render(i, px));
  const items = piece && piece.designs ? piece.art : piece ? piece.sides.map((page, i) => ({ page, fit: piece.fits[i] })) : null;
  const renders = items ? raw.map((r, i) => finished(r, piece.out, items[i], px)) : raw;
  // Several designs: every front with its quantity, and every different back once.
  const shots = many
    ? [
        ...piece.designs.map((d, i) => ({ i: d.front, label: `${i + 1}. ${Number(d.qty).toLocaleString('en-KE')} pieces` })),
        ...[...new Set(piece.designs.map((d) => d.back).filter((i) => i !== null))].map((i) => {
          const of = piece.designs.map((d, k) => (d.back === i ? k + 1 : 0)).filter(Boolean);
          return { i, label: of.length === piece.designs.length ? 'Back of all' : `Back of ${of.join(', ')}` };
        }),
      ]
    : piece && piece.designs
      ? [piece.designs[0].front, piece.designs[0].back].filter((i) => i !== null).map((i, k, l) => ({ i, label: l.length > 1 ? ['Front', 'Back'][k] : '' }))
      : renders.map((_, i) => ({ i, label: pages.length === 2 ? ['Front', 'Back'][i] : pages.length > 1 ? `Page ${pages[i] + 1}` : '' }));
  const cols = shots.length > 12 ? 3 : shots.length > 4 ? 2 : 1;
  const cellW = (W - 2 * PAD - (cols - 1) * 24) / cols;
  const pics = shots.map(({ i, label }) => {
    const { canvas } = renders[i];
    const s = Math.min(cellW / canvas.width, 1300 / cols / canvas.height);
    return { canvas, label, w: Math.round(canvas.width * s), h: Math.round(canvas.height * s) };
  });
  const rows = [];
  for (let i = 0; i < pics.length; i += cols) {
    const list = pics.slice(i, i + cols);
    rows.push({ list, h: Math.max(...list.map((p) => p.h)) + (list.some((p) => p.label) ? 50 : 20) + 16 });
  }
  const headH = 96;
  const footH = 40 + lines.length * 38 + 60;
  const height = headH + rows.reduce((a, r) => a + r.h, 0) + footH;

  const c = document.createElement('canvas');
  c.width = W;
  c.height = height;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, height);

  g.fillStyle = '#111111';
  g.font = '700 34px system-ui, Arial, sans-serif';
  g.textBaseline = 'middle';
  g.fillText(fitText(g, heading, W - 2 * PAD), PAD, headH / 2);

  let y = headH;
  for (const row of rows) {
    const top = y + (row.list.some((p) => p.label) ? 50 : 20);
    row.list.forEach((p, c1) => {
      const left = PAD + c1 * (cellW + 24);
      if (p.label) {
        g.fillStyle = '#555555';
        g.font = '600 26px system-ui, Arial, sans-serif';
        g.fillText(fitText(g, p.label, cellW), left, y + 22);
      }
      const x = Math.round(left + (cellW - p.w) / 2);
      g.drawImage(p.canvas, x, top, p.w, p.h);
      g.strokeStyle = '#bbbbbb';
      g.lineWidth = 2;
      g.strokeRect(x, top, p.w, p.h);
    });
    y += row.h;
  }

  y += 40;
  g.fillStyle = '#111111';
  g.font = '500 28px system-ui, Arial, sans-serif';
  for (const line of lines) {
    g.fillText(fitText(g, line, W - 2 * PAD), PAD, y);
    y += 38;
  }
  g.fillStyle = '#666666';
  g.font = '400 22px system-ui, Arial, sans-serif';
  g.fillText('Check spelling, numbers and colours. Colours on a screen can differ a little from print.', PAD, y + 20);

  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('The proof picture could not be made.'))), 'image/jpeg', 0.88));
}

// The piece as it is after cutting: white border, cropping and size as they will be.
function finished(render, out, { page, fit }, px) {
  const k = px / Math.max(out.w, out.h);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(out.w * k));
  canvas.height = Math.max(1, Math.round(out.h * k));
  drawPiece(canvas.getContext('2d'), render, fit, page, 0, 0, k);
  return { canvas };
}

function fitText(g, text, max) {
  let t = String(text || '');
  while (t.length > 4 && g.measureText(t).width > max) t = `${t.slice(0, -2)}…`;
  return t;
}
