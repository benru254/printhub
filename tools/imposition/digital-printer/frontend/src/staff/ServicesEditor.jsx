import { SERVICE_UNITS } from '@engine';

// Admin: services the shop offers on top of a product (round corners, folding, creasing...).
// The shop chooses the name, the price and HOW it is charged; the price sum does the rest.
export default function ServicesEditor({ services, products, currency, onChange }) {
  const set = (i, patch) => onChange(services.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const toggle = (i, id) => {
    const now = services[i].products || [];
    set(i, { products: now.includes(id) ? now.filter((x) => x !== id) : [...now, id] });
  };
  return (
    <div>
      {services.map((s, i) => (
        <div key={s.id} className="svc">
          <label className="switch-row">
            <strong>{s.name || 'New service'}</strong>
            <input type="checkbox" className="switch" aria-label={`${s.name || 'New service'} is offered`} checked={s.active !== false} onChange={(e) => set(i, { active: e.target.checked })} />
          </label>
          <label className="price-field"><span>Name</span><input className="num" maxLength={50} placeholder="Rounded corners" value={s.name} onChange={(e) => set(i, { name: e.target.value })} /></label>
          <label className="price-field"><span>Explain it to the customer<small> · optional</small></span><input className="num" maxLength={80} value={s.note || ''} onChange={(e) => set(i, { note: e.target.value })} /></label>
          <label className="price-field"><span>How do you charge it?</span>
            <select className="select" value={s.per} onChange={(e) => set(i, { per: e.target.value })}>
              {Object.entries(SERVICE_UNITS).map(([id, u]) => <option key={id} value={id}>{u.label}</option>)}
            </select>
          </label>
          <label className="price-field"><span>{s.per === 'percent' ? 'Percent' : `Price (${currency})`}<small> · {SERVICE_UNITS[s.per] ? SERVICE_UNITS[s.per].short : ''}</small></span><input className="num" type="number" inputMode="decimal" min="0" step="any" value={s.price} onChange={(e) => set(i, { price: e.target.value })} /></label>
          <label className="price-field"><span>Smallest charge<small> · empty = none</small></span><input className="num" type="number" inputMode="decimal" min="0" step="any" value={s.min ?? ''} onChange={(e) => set(i, { min: e.target.value })} /></label>
          <div className="field-label spaced">Offered with <small className="hint inline-hint">none ticked = every product</small></div>
          <div className="pe-picks">
            {products.map((p) => {
              const on = (s.products || []).includes(p.id);
              return <button key={p.id} type="button" aria-pressed={on} className={`group ${on ? 'group-on' : ''}`} onClick={() => toggle(i, p.id)}>{p.name}</button>;
            })}
          </div>
          <button type="button" className="link-btn" onClick={() => onChange(services.filter((_, j) => j !== i))}>Remove this service</button>
        </div>
      ))}
      <button type="button" className="link-btn" onClick={() => onChange([...services, { id: `service${Date.now() % 1000000}`, name: '', per: 'piece', price: 0, products: [] }])}>+ Add a service</button>
    </div>
  );
}
