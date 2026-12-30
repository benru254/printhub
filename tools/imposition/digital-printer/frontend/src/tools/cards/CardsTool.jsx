import { useEffect, useMemo, useRef, useState } from 'react';
import {
  planCards, countsBySheet, getCardWarnings, buildCardsPdf, detectProduct,
  cardStartState, makeSavedDefault, defaultKey, fmtSize, fmtMm, runIsWhole,
} from '@engine';
import OrderPanel from '../../components/OrderPanel.jsx';
import { orderStart } from '../../lib/orderRecipe.js';
import { useRenders } from '../../hooks/useRenders.js';
import { store } from '../../lib/storage.js';
import { downloadBytes } from '../../lib/download.js';
import Segmented from '../../components/Segmented.jsx';
import TutorNote from '../../components/TutorNote.jsx';
import FileDrop from '../../components/FileDrop.jsx';
import PrintSizeCard from './PrintSizeCard.jsx';
import SheetCard from './SheetCard.jsx';
import AdvancedPanel from './AdvancedPanel.jsx';
import SheetPreview from './SheetPreview.jsx';
import FinishedPreview from './FinishedPreview.jsx';
import BleedCard from './BleedCard.jsx';
import ShapeCard from './ShapeCard.jsx';
import { useSafeZone, insideBorder } from './useSafeZone.js';
import { useContour } from './useContour.js';
import { previewBleedCanvases, printBleedArt } from './bleedArt.js';
import { spotPieces, kindText } from './sheetSpots.js';
import DesignsCard from './DesignsCard.jsx';

const VIEWS = [
  { value: 'finished', label: 'Finished pieces' },
  { value: 'sheet', label: 'Print sheet' },
];

const savedDefaultFor = (printerId, kind) => store.get('cardDefaults', {})[defaultKey(printerId, kind)] || null;

// Cards, labels & stickers: the same design repeated across a sheet.
export default function CardsTool({
  job, onBack, onFiles, busy, loadError, tips,
  customSheets, onAddCustomSheet, onRemoveCustomSheet,
  printers, printer, onPrinter, onManagePrinters, initial = null, ctx,
}) {
  const { geometry, pdf, imageInfo } = job;
  // The kind of product in the file (used for "my default", e.g. business cards).
  const original = detectProduct(geometry.pages[0].trimMm, geometry.pageCount);

  const [start] = useState(() => orderStart(initial, cardStartState(printer, savedDefaultFor(printer.id, original.kind))));
  const [base, setBase] = useState(start.base);
  const [overrides, setOverrides] = useState(start.overrides);
  const [view, setView] = useState('finished');
  const [side, setSide] = useState(0);
  const [design, setDesign] = useState(0); // several designs in one file: the one on the screen
  const [sheetNo, setSheetNo] = useState(0); // and which of the different sheets
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [jobDismissed, setJobDismissed] = useState([]);
  const [hasDefault, setHasDefault] = useState(() => !!savedDefaultFor(printer.id, original.kind));

  // Another printer chosen: start again from its sheet and saved default (keep size and copies).
  const lastPrinter = useRef(printer.id);
  useEffect(() => {
    if (lastPrinter.current === printer.id) return;
    lastPrinter.current = printer.id;
    const saved = savedDefaultFor(printer.id, original.kind);
    const s = cardStartState(printer, saved);
    setBase((b) => ({ ...s.base, size: b.size, fitMode: b.fitMode, copies: saved ? s.base.copies : b.copies }));
    setOverrides(s.overrides);
    setHasDefault(!!saved);
    setView('sheet');
  }, [printer, original.kind]);

  // If the printer's sheets were edited, never use a sheet it can't take.
  const safeBase = printer.sheets.includes(base.sheet) ? base : { ...base, sheet: printer.defaultSheet };

  // 1) Check the edges of the finished design (safe zone + does colour touch the edge).
  //    This only depends on size and fit, so it is checked on a plan without made bleed.
  const checkPlan = useMemo(
    () => planCards({ geometry, base: safeBase, overrides, customSheets, printer }),
    [geometry, safeBase, overrides, customSheets, printer]
  );
  // Every page that gets printed, in the order of plan.art (front and back, or all designs).
  const allPages = useMemo(() => ({ ...checkPlan, sides: checkPlan.art.map((a) => a.page), fits: checkPlan.art.map((a) => a.fit) }), [checkPlan]);
  const renders = useRenders(pdf, allPages.sides.map((p) => p.index), Math.round(Math.min(1000, Math.max(360, 9000 / allPages.sides.length))));
  const safety = useSafeZone(pdf, allPages, renders);
  const inkTouches = !!safety && safety.some((s) => s && s.ink && s.ink.touches);
  const edgeMixed = !!safety && safety.some((s) => s && s.edge && !s.edge.one);
  const inkNear = !!safety && safety.some((s) => s && (s.text.length > 0 || s.regions.length > 0));

  // Cut line around the design (shape "Follow design").
  const contour = useContour(pdf, checkPlan, {
    enabled: safeBase.shape === 'contour',
    offset: safeBase.contourOffset ?? 2,
    ignoreWhite: safeBase.contourIgnoreWhite !== false,
  });

  // 2) The real plan, which may make bleed when colour touches the edge.
  const plan = useMemo(
    () => planCards({ geometry, base: safeBase, overrides, customSheets, printer, inkTouches, inkNear, edgeMixed, contour, design }),
    [geometry, safeBase, overrides, customSheets, printer, inkTouches, inkNear, edgeMixed, contour, design]
  );
  // The design on the screen: its own pictures and its own check.
  const shown = plan.designs ? plan.designs[Math.min(design, plan.designs.length - 1)] : null;
  const mine = (list) => (shown && list ? [shown.front, shown.back].filter((i) => i !== null).map((i) => list[i]) : list);
  const viewRenders = useMemo(() => mine(renders), [renders, plan]); // eslint-disable-line react-hooks/exhaustive-deps
  const viewSafety = useMemo(() => mine(safety), [safety, plan]); // eslint-disable-line react-hooks/exhaustive-deps
  const many = !!plan.run;
  const trouble = (i) => i !== null && !!safety && !!safety[i] && (safety[i].text.length > 0 || safety[i].regions.length > 0);
  const problems = many && !(plan.border && plan.border.shrunk) ? plan.designs.map((d) => trouble(d.front) || trouble(d.back)) : [];
  const shownSafety = insideBorder(plan, viewSafety);
  const bleedPreview = useMemo(() => previewBleedCanvases(plan, renders), [plan, renders]);
  const kinds = many ? plan.run.kinds : null;
  const kind = kinds ? kinds[Math.min(sheetNo, kinds.length - 1)] : null;
  const pieceAt = useMemo(() => (plan.designs ? spotPieces(plan, kind, side, renders, bleedPreview) : undefined), [plan, kind, side, renders, bleedPreview]);
  const counts = useMemo(
    () => countsBySheet(plan, printer.sheets, customSheets, safeBase.orientation),
    [plan, printer.sheets, customSheets, safeBase.orientation]
  );

  const product = detectProduct(plan.out, geometry.pageCount);
  const { layout, sheet, settings, twoSided } = plan;
  const sheetName = `${sheet.label}${sheet.orientation === 'landscape' ? ' landscape' : ''}`;
  const notes = getCardWarnings({ plan, geometry, imageInfo, safety: viewSafety }).filter(
    (n) => !tips.dismissed.includes(n.id) && !jobDismissed.includes(n.id)
  );

  // General tips hide for good; notes about this file only hide for this job.
  function dismiss(id) {
    const note = notes.find((n) => n.id === id);
    if (note && note.learn) tips.dismiss(id);
    else setJobDismissed((list) => [...list, id]);
  }

  // Change settings. Size changes show the finished pieces; sheet changes show the sheet.
  function update(patch) {
    setBase({ ...safeBase, ...patch });
    if ('size' in patch || 'fitMode' in patch || 'shape' in patch || 'radius' in patch || 'contourOffset' in patch || 'contourIgnoreWhite' in patch) setView('finished');
    if ('cutter' in patch) setView('sheet');
    if ('sheet' in patch || 'orientation' in patch || 'marks' in patch || 'makeBleed' in patch || 'edge' in patch) setView('sheet');
  }

  function changeOverrides(next) {
    setOverrides(next);
    setView(next.safe !== overrides.safe ? 'finished' : 'sheet');
  }

  function addCustom(sheetDef) {
    onAddCustomSheet(sheetDef);
    update({ sheet: sheetDef.id });
  }

  function removeCustom(id) {
    onRemoveCustomSheet(id);
    if (safeBase.sheet === id) update({ sheet: printer.defaultSheet });
  }

  const defaults = {
    label: original.label,
    exists: hasDefault,
    save() {
      const all = store.get('cardDefaults', {});
      all[defaultKey(printer.id, original.kind)] = makeSavedDefault(safeBase, overrides);
      store.set('cardDefaults', all);
      setHasDefault(true);
    },
    forget() {
      const all = store.get('cardDefaults', {});
      delete all[defaultKey(printer.id, original.kind)];
      store.set('cardDefaults', all);
      setHasDefault(false);
    },
  };

  // The print-ready PDF and its file name (downloaded, or saved straight to an order).
  async function buildOutput() {
    const bleedArt = await printBleedArt(pdf, plan); // null when no bleed is made
    const bytes = await buildCardsPdf({
      sourceBytes: job.bytes,
      plan,
      bleedArt,
      title: `${job.name} - ${layout.count}-up ${sheetName}`,
    });
    return { bytes, name: `${job.name}_${fmtMm(plan.out.w)}x${fmtMm(plan.out.h)}_${layout.count}up_${sheet.label}${sheet.orientation === 'landscape' ? '-L' : ''}.pdf` };
  }

  async function download() {
    setDownloading(true);
    setError('');
    try {
      const out = await buildOutput();
      downloadBytes(out.bytes, out.name);
    } catch (e) {
      setError(e.message || 'Could not build the PDF.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <main className="tool-screen">
      <div className="toolbar">
        <button type="button" className="back-btn" onClick={onBack}>‹ Your file</button>
        <span className="toolbar-title">Cards, labels & stickers</span>
      </div>

      <div className="work">
        <section className="preview-col">
          <div className="summary">
            <div className="summary-main">
              {layout.count > 0 ? (
                <>
                  {product.label}: <strong>{layout.count} per {sheetName} sheet</strong>
                  {plan.workAndTurn ? ', work and turn' : twoSided ? ', front and back' : ''}
                </>
              ) : (
                <>Doesn’t fit on {sheetName}</>
              )}
            </div>
            <div className="summary-sub">
              {fmtSize(plan.out.w, plan.out.h)}
              {plan.border ? ` · ${fmtMm(plan.border.mm)} mm white border` : plan.edge === 'touch' ? ' · touching' : settings.bleedUsed > 0 ? ` · ${fmtMm(settings.bleedUsed)} mm bleed` : ' · no bleed'}
              {plan.resized ? ' · resized' : ''}
              {layout.rotated ? ' · turned to fit more' : ''}
              {` · ${printer.name}`}
            </div>
          </div>

          <Segmented options={VIEWS} value={view} onChange={setView} label="Preview" />

          {view === 'finished' ? (
            <FinishedPreview plan={plan} renders={viewRenders} copies={shown ? shown.qty : settings.copies} unit={product.unit} safety={shownSafety} />
          ) : (
            <>
              {twoSided && !plan.workAndTurn && (
                <Segmented
                  options={[
                    { value: 0, label: 'Front' },
                    { value: 1, label: 'Back' },
                  ]}
                  value={side}
                  onChange={setSide}
                  label="Side"
                />
              )}
              {kinds && kinds.length > 1 && (
                <div className="sheet-stepper">
                  <button type="button" className="ghost-btn" aria-label="Previous sheet" disabled={sheetNo <= 0} onClick={() => setSheetNo(sheetNo - 1)}>‹</button>
                  <span>{kind.count} × {kindText(kind)}</span>
                  <button type="button" className="ghost-btn" aria-label="Next sheet" disabled={sheetNo >= kinds.length - 1} onClick={() => setSheetNo(sheetNo + 1)}>›</button>
                </div>
              )}
              <SheetPreview plan={plan} renders={renders} side={plan.workAndTurn ? 0 : side} bleedArt={plan.designs ? null : bleedPreview} pieceAt={pieceAt} />
              <div className="legend">
                {plan.workAndTurn && <span><i className="lg lg-join" /> turn the sheet over on this line</span>}
                <span><i className="lg lg-cut" /> cut line</span>
                <span><i className="lg lg-margin" /> printer can’t print outside</span>
              </div>
            </>
          )}
        </section>

        <section className="controls-col">
          {(geometry.pageCount > 2 || (plan.designs && geometry.pageCount > 1)) && (
            <DesignsCard pdf={pdf} pageCount={geometry.pageCount} designs={safeBase.designs || null} copies={safeBase.copies} problems={problems} at={design} onAt={(i) => { setDesign(i); setView('finished'); }}
              wanted={ctx.order && ctx.order.summary && ctx.order.summary.split ? ctx.order.summary.split : null}
              onChange={(designs) => { setDesign(0); setSheetNo(0); update({ designs, copies: designs.reduce((a, d) => a + d.qty, 0) }); }} />
          )}

          <PrintSizeCard plan={plan} base={safeBase} onChange={update} imageInfo={imageInfo} />

          {ctx.pro && <BleedCard plan={plan} base={safeBase} onChange={update} checking={!safety} />}

          <ShapeCard plan={plan} base={safeBase} onChange={update} fileName={job.name} />

          <div className="card copies">
            <label className="field-label" htmlFor="copies">How many {product.unit}?</label>
            <input
              id="copies"
              type="number"
              inputMode="numeric"
              min="1"
              className="num num-big"
              value={settings.copies}
              disabled={many}
              onChange={(e) => {
                const copies = Math.max(1, Math.floor(Number(e.target.value)) || 1);
                update({ copies, ...(safeBase.designs ? { designs: safeBase.designs.map((d) => ({ ...d, qty: copies })) } : {}) });
              }}
            />
            {layout.count > 0 && (
              <div className="copies-result">
                = <strong>{plan.sheetsNeeded} {sheet.label} {plan.sheetsNeeded === 1 ? 'sheet' : 'sheets'}</strong>
                {twoSided ? ' (double-sided)' : ''}
                {many && (
                  <p className="note-warn run-note">
                    {runIsWhole(plan)
                      ? `Print the PDF ONE time (1 copy): all ${plan.sheetsNeeded} sheets are in it, in this order: ${kinds.map((k) => `${k.count} × ${kindText(k)}`).join(', ')}.`
                      : `Each different sheet is in the PDF once. Print: ${kinds.map((k, i) => `${plan.twoSided ? `pages ${2 * i + 1}–${2 * i + 2}` : `page ${i + 1}`} × ${k.count}`).join(', ')}.`}
                  </p>
                )}
                <span className="hint"> · {layout.count * plan.sheetsNeeded} {product.unit} printed · {layout.wastePct}% of paper unused</span>
              </div>
            )}
          </div>

          {notes.length > 0 && (
            <div className="notes">
              {notes.map((n) => (
                <TutorNote key={n.id} note={n} onDismiss={dismiss} />
              ))}
            </div>
          )}

          {ctx.pro && (
            <SheetCard
              base={safeBase}
              onChange={update}
              counts={counts}
              customSheets={customSheets}
              onAddCustom={addCustom}
              onRemoveCustom={removeCustom}
              printers={printers}
              printer={printer}
              onPrinter={onPrinter}
              onManagePrinters={onManagePrinters}
            />
          )}

          {ctx.pro && (
            <AdvancedPanel
              settings={settings}
              overrides={overrides}
              setOverrides={changeOverrides}
              onResetTips={() => {
                tips.reset();
                setJobDismissed([]);
              }}
              printerName={printer.name}
              defaults={defaults}
            />
          )}

          {ctx.pro && (
            <details className="card" open={safeBase.pressMarks || safeBase.workAndTurn}>
              <summary className="field-label">Offset press</summary>
              <label className="switch-row">
                <span className="adv-label">
                  <span>Colour bar and registration marks</span>
                  <span className="hint">A strip along the top of the sheet for the press operator. The pieces start 8 mm lower.</span>
                </span>
                <input type="checkbox" className="switch" checked={!!safeBase.pressMarks} onChange={(e) => update({ pressMarks: e.target.checked })} />
              </label>
              <label className="switch-row">
                <span className="adv-label">
                  <span>Work and turn</span>
                  <span className="hint">
                    {twoSided
                      ? 'Fronts and backs side by side on one set of plates: print, turn the pile over left to right, print again, cut in half. Half the plates.'
                      : 'For front-and-back jobs. This file has one side.'}
                  </span>
                </span>
                <input type="checkbox" className="switch" disabled={!twoSided} checked={!!safeBase.workAndTurn && twoSided} onChange={(e) => update({ workAndTurn: e.target.checked })} />
              </label>
              <p className="hint">Choose your press under the printer button (top right): add a printer from the “Offset press” starting point, with its sheet and gripper.</p>
            </details>
          )}

          {(error || loadError) && <p className="error">{error || loadError}</p>}

          <OrderPanel
            ctx={ctx}
            job={job}
            tool="cards"
            title={product.label}
            quantity={settings.copies}
            recipe={{ v: 1, tool: 'cards', printer: { id: printer.id, name: printer.name }, base: safeBase, overrides }}
            summary={{ size: fmtSize(plan.out.w, plan.out.h), sheet: plan.sheet.label, perSheet: layout.count, sheets: plan.sheetsNeeded, pages: geometry.pageCount }}
            spec={{
              groups: [{ label: 'Printing', sheets: plan.sheetsNeeded, sheetW: sheet.w, sheetH: sheet.h, sides: plan.twoSided ? 2 : 1, sticker: plan.shape.cutter === 'plotter' }],
              cut: plan.shape.cutter === 'plotter' ? 'contour' : 'guillotine',
              artworks: plan.designs ? plan.designs.length : 1,
            }}
            defaultPaper="card300"
            proofPiece={plan}
            outputs={[{ kind: 'imposed', label: 'print-ready PDF', build: buildOutput }]}
            initial={initial}
            disabled={!layout.count}
          />

          <div className="actions">
            <button type="button" className={ctx.pro && !ctx.order ? 'primary' : 'ghost-btn wide-btn'} onClick={download} disabled={!layout.count || downloading}>
              {downloading ? 'Building PDF…' : 'Download print-ready PDF'}
            </button>
            <FileDrop onFiles={onFiles} busy={busy} compact />
          </div>
        </section>
      </div>
    </main>
  );
}
