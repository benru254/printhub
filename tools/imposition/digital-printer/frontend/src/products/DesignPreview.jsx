import { lazy, Suspense, useState } from 'react';
import PagesPicker from '../components/PagesPicker.jsx';
import FinishedCard from './FinishedCard.jsx';

const SheetView = lazy(() => import('./SheetView.jsx'));

// "This is what you get": front and back as they will be cut, for every design in the file.
//   plan = the cards plan of this order (made from the same settings the operator starts from)
export default function DesignPreview({ file, reading, art, plan, offersBoth, both, unit, onReading, onSwap }) {
  const [at, setAt] = useState(0);
  const [sheet, setSheet] = useState(false);
  const i = Math.min(at, art.length - 1);
  const many = art.length > 1;
  const itemOf = (page) => plan.art.find((a) => a.page.index === page) || null;
  const renders = plan.art.map((a) => file.renders[a.page.index]);
  const [front, back] = art[i];

  return (
    <div className="design-preview">
      {file.pages > 1 && <PagesPicker reading={reading} pictures={file.pictures} offersBoth={offersBoth} onChange={(r) => { setAt(0); onReading(r); }} />}
      {many && (
        <div className="design-tabs" role="tablist" aria-label="Your designs">
          {art.map((a, k) => (
            <button key={k} type="button" role="tab" aria-selected={k === i} aria-label={`Design ${k + 1}`} className={`design-tab ${k === i ? 'design-tab-on' : ''}`} onClick={() => setAt(k)}>
              <img src={file.pictures[a[0]]} alt="" /><span>{k + 1}</span>
            </button>
          ))}
        </div>
      )}
      <div className={`finished-pair ${plan.out.w >= plan.out.h ? 'finished-wide' : ''}`}>
        <FinishedCard out={plan.out} item={itemOf(front)} render={file.renders[front]} label={many ? `Design ${i + 1}, front` : both ? 'Front' : 'Your design'} />
        {both && <FinishedCard out={plan.out} item={back === null ? null : itemOf(back)} render={back === null ? null : file.renders[back]} label={many ? `Design ${i + 1}, back` : 'Back'} />}
      </div>
      <div className="contact-row">
        {!many && both && back !== null && <button type="button" className="ghost-btn" onClick={onSwap}>⇅ Swap front and back</button>}
        {plan.layout.count > 0 && <button type="button" className="ghost-btn" aria-expanded={sheet} onClick={() => setSheet(!sheet)}>{sheet ? 'Hide the print sheet' : 'See it on the print sheet'}</button>}
      </div>
      {sheet && <Suspense fallback={<p className="hint">Loading…</p>}><SheetView plan={plan} renders={renders} unit={unit} /></Suspense>}
    </div>
  );
}
