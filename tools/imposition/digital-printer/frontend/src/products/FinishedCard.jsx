import { useEffect, useRef } from 'react';
import { drawPiece } from '../tools/cards/drawPiece.js';

// One side of the finished piece, exactly as it will be cut (white border, cropping, size).
//   item = { page, fit } of a cards plan, or null: this side stays white
export default function FinishedCard({ out, item, render, label, maxH = 230 }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const k = Math.min(1000 / Math.max(out.w, out.h), 12);
    c.width = Math.max(1, Math.round(out.w * k));
    c.height = Math.max(1, Math.round(out.h * k));
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    if (item && render) drawPiece(g, render, item.fit, item.page, 0, 0, k);
  }, [out.w, out.h, item, render]);
  return (
    <figure className="finished-card">
      <canvas ref={ref} role="img" aria-label={`${label}${item ? '' : ', white'}`} style={{ maxHeight: maxH, aspectRatio: `${out.w} / ${out.h}` }} />
      <figcaption>{label}{item ? '' : ' · stays white'}</figcaption>
    </figure>
  );
}
