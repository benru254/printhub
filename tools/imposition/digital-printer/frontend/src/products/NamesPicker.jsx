import { MAX_DESIGNS } from '@engine';

// Several names or designs in one order: one box for each, with how many of it.
//   split = [100, 200, ...] or null (one design)    start = what a new box begins with
//   pictures[i] = the front of design i, when there is a file
//   onChange(split | null, what is left, index that was removed)
export default function NamesPicker({ split, quantity, start, unit, note, pictures, fixed, onChange }) {
  if (!split) {
    if (fixed) return null; // the file says how many designs there are
    return (
      <button type="button" className="link-btn names-open" onClick={() => onChange([quantity, start])}>+ More than one name or design?</button>
    );
  }
  const set = (i, v) => onChange(split.map((n, j) => (j === i ? Math.max(1, Math.floor(Number(v)) || 1) : n)));
  return (
    <div className="names">
      <div className="field-label spaced">How many of each name or design?</div>
      {split.map((n, i) => (
        <div key={i} className="name-row">
          <label htmlFor={`nm-${i}`} className="name-label">{pictures && pictures[i] && <img src={pictures[i]} alt="" />}Design {i + 1}</label>
          <input id={`nm-${i}`} className="num" type="number" inputMode="numeric" min="1" value={n} onChange={(e) => set(i, e.target.value)} />
          <button type="button" className="ghost-btn" aria-label={`Remove design ${i + 1}`} onClick={() => onChange(split.length > 2 ? split.filter((_, j) => j !== i) : null, split.length > 2 ? null : split[i ? 0 : 1], i)}>✕</button>
        </div>
      ))}
      {!fixed && split.length < MAX_DESIGNS && <button type="button" className="link-btn" onClick={() => onChange([...split, start])}>+ Add another</button>}
      <p className="hint">Total: {split.reduce((a, x) => a + x, 0).toLocaleString('en-KE')} {unit}. {note}</p>
    </div>
  );
}
