// Admin: the faster options (same day, next day...) and the delivery areas with their prices.
export function SpeedsEditor({ speeds, currency, onChange }) {
  const set = (i, patch) => onChange(speeds.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  return (
    <>
      <p className="hint">A customer only sees an option that is faster than normal for that product, that you can still make today, and that is not too big.</p>
      {speeds.map((s, i) => (
        <div key={s.id} className="svc">
          <label className="switch-row"><strong>{s.name || 'New option'}</strong><input type="checkbox" className="switch" aria-label={`${s.name || 'New option'} is offered`} checked={s.active !== false} onChange={(e) => set(i, { active: e.target.checked })} /></label>
          <div className="speed-grid">
            <label>Name<input className="num" maxLength={40} value={s.name} onChange={(e) => set(i, { name: e.target.value })} /></label>
            <label>Working days (0 = same day)<input className="num" type="number" min="0" max="30" value={s.days} onChange={(e) => set(i, { days: e.target.value })} /></label>
            <label>Order before<input className="num" type="time" value={s.before || ''} onChange={(e) => set(i, { before: e.target.value })} /></label>
            <label>Ready by<input className="num" type="time" value={s.by || ''} onChange={(e) => set(i, { by: e.target.value })} /></label>
            <label>Costs % more<input className="num" type="number" min="0" step="any" value={s.pct} onChange={(e) => set(i, { pct: e.target.value })} /></label>
            <label>Plus a fixed {currency}<input className="num" type="number" min="0" step="any" value={s.fee} onChange={(e) => set(i, { fee: e.target.value })} /></label>
            <label>Only up to … sheets (0 = any)<input className="num" type="number" min="0" value={s.maxSheets} onChange={(e) => set(i, { maxSheets: e.target.value })} /></label>
          </div>
          <button type="button" className="link-btn" onClick={() => onChange(speeds.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      <button type="button" className="link-btn" onClick={() => onChange([...speeds, { id: `speed${Date.now() % 1000000}`, name: '', days: 0, before: '11:00', by: '17:00', pct: 30, fee: 0, maxSheets: 100 }])}>+ Add a faster option</button>
    </>
  );
}

export function AreasEditor({ areas, currency, onChange }) {
  const set = (i, patch) => onChange(areas.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  return (
    <>
      <p className="hint">The customer picks an area and sees the price ({currency}). “Another place” is always there: then you tell them the price.</p>
      {areas.map((a, i) => (
        <div key={a.id} className="paper-row">
          <input className="num" aria-label="Area" placeholder="Area, e.g. Kilimani" maxLength={60} value={a.name} onChange={(e) => set(i, { name: e.target.value })} />
          <input className="num" aria-label={`Delivery price to ${a.name}`} type="number" inputMode="decimal" min="0" step="any" value={a.fee} onChange={(e) => set(i, { fee: e.target.value })} />
          <button type="button" className="ghost-btn" aria-label={`Remove ${a.name}`} onClick={() => onChange(areas.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <button type="button" className="link-btn" onClick={() => onChange([...areas, { id: `area${Date.now() % 1000000}`, name: '', fee: 0 }])}>+ Add an area</button>
    </>
  );
}
