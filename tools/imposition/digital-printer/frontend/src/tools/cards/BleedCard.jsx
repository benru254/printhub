import { fmtMm } from '@engine';
import Segmented from '../../components/Segmented.jsx';

const CHOICES = [
  { value: 'auto', label: 'Auto' },
  { value: 'mirror', label: 'Mirror' },
  { value: 'stretch', label: 'Stretch' },
  { value: 'off', label: 'Off' },
];

const HELP = {
  auto: 'Makes bleed only when colour touches the edge of your design. Recommended.',
  mirror: 'Reflects the outer edge of the design outward. Best for photos, patterns and gradients.',
  stretch: 'Repeats the very edge colour outward. Best for plain colour backgrounds.',
  off: 'No bleed. Only for designs with white edges.',
};

const EDGE_CHOICES = [
  { value: 'auto', label: 'Automatic' },
  { value: 'border', label: 'White border' },
  { value: 'full', label: 'Colour to edge' },
  { value: 'touch', label: 'Colour, touching' },
];
const STRAIGHT_ONLY = ['border', 'touch'];

// Edge and bleed. White border: pieces side by side, the design kept inside a thin strip of
// white paper. Colour to the edge: always with bleed, made when the file has none.
export default function BleedCard({ plan, base, onChange, checking }) {
  const { needsBleed, madeBleed, inkTouches, settings } = plan;
  const choice = base.makeBleed || 'auto';
  // A sticker cutter or a round shape cannot have a straight white border.
  const canBorder = (base.shape || 'rect') === 'rect' && base.cutter !== 'plotter';
  const edge = base.edge === 'full' || (STRAIGHT_ONLY.includes(base.edge) && canBorder) ? base.edge : 'auto';
  const edgePicker = (
    <>
      <div className="field-label">Edge of the design</div>
      <Segmented options={canBorder ? EDGE_CHOICES : EDGE_CHOICES.filter((e) => !STRAIGHT_ONLY.includes(e.value))} value={edge} onChange={(v) => onChange({ edge: v === 'auto' ? null : v })} label="Edge of the design" />
    </>
  );
  if (edge === 'border') {
    return (
      <div className="card">
        {edgePicker}
        <p className="hint spaced">{plan.border
          ? `At least ${fmtMm(plan.border.mm)} mm of white paper around the design${plan.border.shrunk ? `, which is printed at ${Math.round(plan.border.scale * 100)}%` : ' (it is already white there, so it keeps its real size)'}. No bleed needed.`
          : 'This size does not fit on the sheet.'}</p>
      </div>
    );
  }

  if (edge === 'touch') {
    return (
      <div className="card">
        {edgePicker}
        <p className={plan.edgeMixed ? 'note-warn' : 'hint spaced'}>{plan.edgeMixed
          ? 'Careful: the edge of this design has more than one colour. If a cut is a hair off, a line of the next piece shows. “Colour to edge” leaves space between them.'
          : 'The colour runs to the edge and the pieces touch: one cut between two, so more fit on a sheet.'}</p>
      </div>
    );
  }

  let status;
  let ok = false;
  if (!needsBleed) {
    status = `Your file has ${fmtMm(settings.bleedUsed)} mm bleed`;
    ok = true;
  } else if (madeBleed && settings.bleedUsed > 0) {
    status = `Made ${fmtMm(settings.bleedUsed)} mm by ${madeBleed === 'mirror' ? 'mirroring the edges' : 'stretching the edge colours'}`;
    ok = true;
  } else if (choice === 'auto' && checking) {
    status = 'Checking the edges of your design…';
  } else if (choice === 'auto' && !inkTouches) {
    status = 'Not needed: the edges of your design are white';
    ok = true;
  } else {
    status = 'No bleed';
  }

  return (
    <div className="card">
      {edgePicker}
      <div className="field-label spaced">Bleed</div>
      <div className={`bleed-status ${ok ? 'bleed-ok' : ''}`}>
        {ok ? '✓ ' : ''}
        {status}
      </div>
      {needsBleed ? (
        <>
          <p className="hint">Your file has no bleed (extra design past the cut line). We can make it for you.</p>
          <div className="spaced">
            <Segmented options={CHOICES} value={choice} onChange={(v) => onChange({ makeBleed: v, edge: null })} label="Make bleed" />
          </div>
          <p className="hint">{HELP[choice]}</p>
        </>
      ) : (
        <p className="hint">Bleed is extra design past the cut line, so no white edge shows after cutting.</p>
      )}
    </div>
  );
}
