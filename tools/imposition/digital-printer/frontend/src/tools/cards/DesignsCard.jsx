import { useEffect, useState } from 'react';
import { guessPages, artFor } from '@engine';
import { lookOf, pictureOf } from '../../lib/readPages.js';
import PagesPicker from '../../components/PagesPicker.jsx';

// Operator: several designs in one file. How the pages belong together, and how many of each.
//   designs = base.designs ([{ front, back, qty }] with page numbers) or null
//   wanted = how many the order asks for: [100, 200] or null
export default function DesignsCard({ pdf, pageCount, designs, wanted, copies, problems, at, onAt, onChange }) {
  const [pages, setPages] = useState(null); // { pictures, looks }
  const [reading, setReading] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const pictures = [];
      const looks = [];
      for (let i = 0; i < Math.min(pageCount, 101); i++) {
        const r = await pdf.render(i, 240);
        pictures.push(pictureOf(r.canvas));
        looks.push(lookOf(r.canvas));
      }
      if (alive) setPages({ pictures, looks });
    })().catch(() => {});
    return () => {
      alive = false;
    };
  }, [pdf, pageCount]);

  function use(how) {
    setReading(how);
    const art = artFor(how.mode, pages.pictures.length, how.back ?? undefined);
    onChange(art.map(([front, back], i) => ({
      front, back,
      qty: wanted && wanted.length === art.length ? wanted[i] : designs && designs.length === art.length ? designs[i].qty : Math.max(1, Math.round(copies / (designs ? designs.length : 1))),
    })));
  }
  // What the settings say now, in the words of the picker.
  function now() {
    if (reading) return reading;
    if (!designs) return { mode: null, back: null, sure: true };
    const backs = [...new Set(designs.map((d) => d.back))];
    if (designs.length === 1) return { mode: 'one', back: null, sure: true };
    if (backs.length === 1) return backs[0] === null ? { mode: 'fronts', back: null, sure: true } : { mode: 'shared', back: backs[0], sure: true };
    return { mode: 'pairs', back: null, sure: true };
  }

  if (!pages) return <div className="card"><p className="hint">Reading {pageCount} pages…</p></div>;
  return (
    <div className="card">
      <div className="field-label">Designs in this file</div>
      <PagesPicker key={reading ? 'chosen' : 'start'} reading={now()} pictures={pages.pictures} offersBoth onChange={use} />
      {!designs && <button type="button" className="ghost-btn spaced-top" onClick={() => use({ ...guessPages(pages.looks), sure: true })}>Lay out all pages</button>}
      {designs && designs.length > 1 && designs.map((d, i) => (
        <div key={i} className="name-row">
          <button type="button" className={`name-label link-btn ${at === i ? 'name-on' : ''}`} onClick={() => onAt(i)}>
            <img src={pages.pictures[d.front]} alt="" />Design {i + 1}{problems[i] ? ' ⚠' : ''}
          </button>
          <input className="num" type="number" inputMode="numeric" min="1" aria-label={`How many of design ${i + 1}`} value={d.qty} onChange={(e) => onChange(designs.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Math.floor(Number(e.target.value)) || 1) } : x)))} />
          <span />
        </div>
      ))}
    </div>
  );
}
