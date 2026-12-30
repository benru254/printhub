import { useMemo, useState } from 'react';
import SheetPreview from '../tools/cards/SheetPreview.jsx';
import { previewBleedCanvases } from '../tools/cards/bleedArt.js';
import { spotPieces, kindText } from '../tools/cards/sheetSpots.js';
import Segmented from '../components/Segmented.jsx';

// The customer's own design on the shop's print sheet: the same plan the operator prints.
//   renders = pictures in the order of plan.art
export default function SheetView({ plan, renders, unit }) {
  const [side, setSide] = useState(0);
  const [which, setWhich] = useState(0);
  const made = useMemo(() => previewBleedCanvases(plan, renders), [plan, renders]);
  const kinds = plan.run ? plan.run.kinds : null;
  const kind = kinds ? kinds[Math.min(which, kinds.length - 1)] : null;
  const pieceAt = useMemo(() => (plan.designs ? spotPieces(plan, kind, side, renders, made) : undefined), [plan, kind, side, renders, made]);
  const { layout, sheet } = plan;
  if (!layout.count) return null;
  const sheets = plan.sheetsNeeded;

  return (
    <div className="sheet-view">
      <p className="hint">
        <strong>{layout.count} {unit}</strong> fit on one big sheet ({sheet.label}, {sheet.w} × {sheet.h} mm). We print {sheets} {sheets === 1 ? 'sheet' : 'sheets'} and cut along the blue lines.
      </p>
      {plan.twoSided && <Segmented options={[{ value: 0, label: 'Front side' }, { value: 1, label: 'Back side' }]} value={side} onChange={setSide} label="Side of the sheet" />}
      {kinds && kinds.length > 1 && (
        <div className="sheet-stepper">
          <button type="button" className="ghost-btn" aria-label="Previous sheet" disabled={which <= 0} onClick={() => setWhich(which - 1)}>‹</button>
          <span>{kind.count} × {kindText(kind)}</span>
          <button type="button" className="ghost-btn" aria-label="Next sheet" disabled={which >= kinds.length - 1} onClick={() => setWhich(which + 1)}>›</button>
        </div>
      )}
      <SheetPreview plan={plan} renders={renders} side={side} bleedArt={plan.designs ? null : made} pieceAt={pieceAt} />
    </div>
  );
}
