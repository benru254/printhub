import { useState } from 'react';

const TEXT = {
  shared: { title: 'One back for all', sub: 'Many names, the same back' },
  pairs: { title: 'Front, back, front, back', sub: 'Every design has its own back' },
  fronts: { title: 'All are fronts', sub: 'Printed on one side' },
  one: { title: 'Only the first two pages', sub: 'One front and one back' },
};

// "How do your pages belong together?" The system guesses; one tap corrects it.
//   reading = { mode, back, sure }   pictures[i] = small picture of page i
export default function PagesPicker({ reading, pictures, offersBoth, onChange }) {
  const n = pictures.length;
  const modes = offersBoth ? (n === 2 ? ['one', 'fronts'] : ['shared', ...(n % 2 === 0 ? ['pairs'] : []), 'fronts', 'one']) : ['fronts', 'one'];
  const [open, setOpen] = useState(!reading.sure);
  const title = (m) => (m === 'one' && n === 2 ? { title: 'A front and a back', sub: 'One design, both sides' } : m === 'one' && !offersBoth ? { title: 'Only the first page', sub: 'Leave the others out' } : m === 'fronts' && n === 2 ? { title: 'Two different designs', sub: 'Each printed on one side' } : TEXT[m]);

  return (
    <div className="pages-picker">
      <div className="pages-found">
        <span><strong>{n} pages.</strong> {reading.mode ? title(reading.mode).title : 'Choose how they belong together'}{reading.mode === 'shared' ? `: page ${reading.back + 1} is the back` : ''}.</span>
        {!open && <button type="button" className="link-btn" onClick={() => setOpen(true)}>Not right?</button>}
      </div>
      {open && (
        <>
          {!reading.sure && <p className="hint">We are not sure. Please check:</p>}
          <div className="row-choices" role="radiogroup" aria-label="How your pages belong together">
            {modes.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={reading.mode === m} className={`row-choice ${reading.mode === m ? 'row-choice-on' : ''}`} onClick={() => onChange({ mode: m, back: m === 'shared' ? reading.back ?? n - 1 : null, sure: true })}>
                <span className="row-choice-top"><span>{title(m).title}</span></span>
                <span className="row-choice-note">{title(m).sub}</span>
              </button>
            ))}
          </div>
          {reading.mode === 'shared' && (
            <>
              <div className="field-label spaced">Tap the page that is the back</div>
              <div className="page-grid" role="radiogroup" aria-label="The page that is the back">
                {pictures.map((p, i) => (
                  <button key={i} type="button" role="radio" aria-checked={reading.back === i} aria-label={`Page ${i + 1}`} className={`page-pick ${reading.back === i ? 'page-pick-on' : ''}`} onClick={() => onChange({ mode: 'shared', back: i, sure: true })}>
                    <img src={p} alt="" />
                    <span>{reading.back === i ? 'Back' : i + 1}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
