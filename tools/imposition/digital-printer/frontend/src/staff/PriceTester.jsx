import { useMemo, useState } from 'react';
import { pricingContext, priceProduct, cleanChoice, laminateChoices, findLaminate, servicesFor, activeProducts, productSizes, formatMoney } from '@engine';

// "What would a customer pay?" with the prices as they are typed right now, BEFORE saving.
export default function PriceTester({ shop, priceList, catalogue }) {
  const products = activeProducts(catalogue);
  const [id, setId] = useState(products[0].id);
  const [raw, setRaw] = useState({ quantity: 100 });
  const product = products.find((p) => p.id === id) || products[0];
  const result = useMemo(() => {
    try {
      const ctx = pricingContext({ priceList, printers: shop.printers, customSheets: shop.customSheets });
      return { ctx, quote: priceProduct(product, raw, ctx) };
    } catch {
      return null; // half-typed
    }
  }, [product, raw, priceList, shop.printers, shop.customSheets]);
  if (!result) return <p className="note-warn">Finish typing the prices to see a test price.</p>;
  const { quote, ctx } = result;
  const pl = ctx.priceList;
  const c = quote.choice || cleanChoice(product, raw);
  const set = (patch) => setRaw({ ...raw, ...patch });
  const cur = pl.currency;
  const films = laminateChoices(product, pl);

  return (
    <div className="tester">
      <strong>Test a price before you save</strong>
      <div className="tester-row">
        <select className="select" aria-label="Product to test" value={product.id} onChange={(e) => { setId(e.target.value); setRaw({ quantity: raw.quantity }); }}>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <input className="num" aria-label="Quantity to test" type="number" min="1" value={raw.quantity} onChange={(e) => set({ quantity: e.target.value })} />
      </div>
      <div className="tester-row">
        <select className="select" aria-label="Size to test" value={c.size} onChange={(e) => set({ size: e.target.value })}>
          {productSizes(product).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        {(product.sides || []).length > 1 ? (
          <select className="select" aria-label="Sides to test" value={c.sides} onChange={(e) => set({ sides: Number(e.target.value) })}>
            <option value={1}>1 side</option><option value={2}>2 sides</option>
          </select>
        ) : <span />}
      </div>
      {(product.papers || []).length > 1 && (
        <div className="tester-row">
          <select className="select" aria-label="Paper to test" value={c.paper} onChange={(e) => set({ paper: e.target.value })}>
            {product.papers.map((p) => <option key={p} value={p}>{(pl.papers.find((x) => x.id === p) || { name: p }).name}</option>)}
          </select>
          <span />
        </div>
      )}
      {films.length > 1 && (
        <div className="tester-row">
          <select className="select" aria-label="Lamination to test" value={c.laminate} onChange={(e) => set({ laminate: e.target.value })}>
            {films.map((f) => <option key={f} value={f}>{f === 'none' ? 'No lamination' : findLaminate(pl, f).name}</option>)}
          </select>
          {c.laminate !== 'none' && c.sides === 1 ? (
            <select className="select" aria-label="Laminated sides to test" value={c.laminateSides || 1} onChange={(e) => set({ laminateSides: Number(e.target.value) })}><option value={1}>1 side</option><option value={2}>2 sides</option></select>
          ) : <span />}
        </div>
      )}
      {servicesFor(product, pl).map((s) => {
        const on = (raw.services || []).includes(s.id);
        return (
          <label key={s.id} className="switch-row"><span>{s.name || 'New service'}</span>
            <input type="checkbox" className="switch" checked={on} onChange={() => set({ services: on ? raw.services.filter((x) => x !== s.id) : [...(raw.services || []), s.id] })} />
          </label>
        );
      })}
      <ul className="price-lines">
        {quote.lines.map((l, i) => <li key={i}><span>{l.label}{l.detail ? <small> · {l.detail}</small> : null}</span><span>{formatMoney(l.amount, cur)}</span></li>)}
        {quote.discount > 0 && <li><span>Quantity discount {quote.discountPct}%</span><span>−{formatMoney(quote.discount, cur)}</span></li>}
        <li><strong>{quote.onRequest ? 'Does not fit on your sheets' : 'The customer pays'}</strong><strong data-testid="test-total">{formatMoney(quote.total, cur)}</strong></li>
      </ul>
      <p className="hint">{quote.ups ? `${quote.ups} fit on one ${quote.sheetLabel || 'sheet'}. ` : ''}{quote.minQty ? `Priced as ${quote.minQty}, the smallest order. ` : ''}Not saved yet: customers still see the old prices.</p>
    </div>
  );
}
