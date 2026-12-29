import { useState } from 'react';
import { formatMoney } from '@engine';
import { api, formatWhen } from '../lib/api.js';

const METHODS = [
  { value: 'mpesa', label: 'M-Pesa' },
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank' },
  { value: 'card', label: 'Card' },
];

const ENTRY = { charge: 'Price', payment: 'Paid', refund: 'Refund' };

// Price, payments and balance of one order. Every figure comes from the ledger on the server:
// nothing is ever edited or deleted, a mistake is fixed with a new line.
export default function MoneyCard({ order, onChange }) {
  const m = order.money;
  const cur = (order.quote && order.quote.currency) || 'KES';
  // A cancelled order costs nothing: what was paid goes back to the customer.
  const cancelled = order.status === 'cancelled';
  const due = cancelled ? -m.paid : m.balance;
  const listPrice = order.quote ? order.quote.listTotal || order.quote.total : 0;
  const agreed = listPrice > 0 && m.total > 0 && Math.abs(m.total - listPrice) >= 0.01;
  const [price, setPrice] = useState('');
  const [reason, setReason] = useState('');
  const [pay, setPay] = useState({ amount: '', method: 'mpesa', reference: '' });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [showLines, setShowLines] = useState(false);
  const [claimAmount, setClaimAmount] = useState({});
  const pending = (order.claimList || []).filter((c) => c.status === 'pending');
  const lines = order.quote ? [...(order.quote.lines || []), ...(order.quote.extras || [])] : [];

  const decide = (c, action) =>
    act(`claim-${c.id}`, () => api(`/orders/${order.id}/claims/${c.id}`, { method: 'POST', auth: true, json: { action, amount: Number(claimAmount[c.id] ?? c.amount) || undefined } }));

  async function act(label, fn) {
    setBusy(label);
    setError('');
    try {
      const r = await fn();
      onChange(r.order);
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy('');
    }
  }

  const sendPrice = (e) => {
    e.preventDefault();
    act('price', () => api(`/orders/${order.id}/price`, { method: 'PUT', auth: true, json: { amount: Number(price), note: reason } })).then((ok) => ok && (setPrice(''), setReason('')));
  };
  const sendPay = (kind) =>
    act(kind, () => api(`/orders/${order.id}/payments`, { method: 'POST', auth: true, json: { kind, amount: Number(pay.amount), method: pay.method, reference: pay.reference } })).then(
      (ok) => ok && setPay({ amount: '', method: pay.method, reference: '' })
    );

  return (
    <div className="card">
      <div className="field-label">Money</div>
      {pending.map((c) => (
        <div key={c.id} className="claim">
          <p>
            <strong>{order.customerName} says they paid</strong> by M-Pesa, code <strong>{c.reference}</strong>
            {c.amount ? <> · {formatMoney(c.amount, cur)}</> : null}. Check your M-Pesa messages for this code.
          </p>
          <div className="money-inputs">
            <input className="num" type="number" inputMode="decimal" min="1" step="any" aria-label="Amount that came in" placeholder="Amount that came in" value={claimAmount[c.id] ?? c.amount ?? ''} onChange={(e) => setClaimAmount({ ...claimAmount, [c.id]: e.target.value })} />
            <button type="button" className="primary slim" disabled={!!busy || !(Number(claimAmount[c.id] ?? c.amount) > 0)} onClick={() => decide(c, 'confirm')}>{busy === `claim-${c.id}` ? 'Saving…' : 'It came in'}</button>
            <button type="button" className="ghost-btn" disabled={!!busy} onClick={() => decide(c, 'reject')}>Not received</button>
          </div>
        </div>
      ))}
      <div className="money-row">
        <div><span className="hint">Price</span><strong>{formatMoney(m.total, cur)}</strong></div>
        <div><span className="hint">Paid</span><strong>{formatMoney(m.paid, cur)}</strong></div>
        <div className={due !== 0 ? 'money-owed' : 'money-clear'}>
          <span className="hint">{due < 0 ? 'Give back' : 'Balance'}</span>
          <strong>{formatMoney(Math.abs(due), cur)}</strong>
        </div>
      </div>

      {due < 0 && <p className="note-warn">{cancelled ? 'This order was cancelled after it was paid.' : 'The customer paid more than the price.'} Give back {formatMoney(-due, cur)}, then record it below as a refund.</p>}
      {!cancelled && m.depositDue > 0 && <p className="hint">Deposit before printing: {formatMoney(m.depositDue, cur)} still to come.</p>}

      {lines.length > 0 && (
        <>
          <button type="button" className="link-btn" onClick={() => setShowLines(!showLines)}>
            {showLines ? 'Hide' : 'Show'} how the estimate ({formatMoney(order.quote.total, cur)}) adds up
          </button>
          {showLines && (
            <ul className="price-lines">
              {lines.map((l, i) => (
                <li key={i}><span>{l.label}{l.detail ? <small> · {l.detail}</small> : null}</span><span>{formatMoney(l.amount, cur)}</span></li>
              ))}
              {order.quote.discount > 0 && <li className="price-less"><span>Quantity discount {order.quote.discountPct}%</span><span>−{formatMoney(order.quote.discount, cur)}</span></li>}
            </ul>
          )}
        </>
      )}

      <form className="money-form" onSubmit={(e) => { e.preventDefault(); sendPay('payment'); }}>
        <div className="field-label spaced">Record a payment</div>
        <div className="money-inputs">
          <input className="num" type="number" inputMode="decimal" min="1" step="any" placeholder={due !== 0 ? String(Math.abs(due)) : 'Amount'} aria-label="Amount" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
          <select className="select" aria-label="How it was paid" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
            {METHODS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
          </select>
        </div>
        {pay.method !== 'cash' && (
          <input className="num wide-select spaced-top" placeholder={pay.method === 'mpesa' ? 'M-Pesa code, e.g. TKA1B2C3D4' : 'Reference'} aria-label="Reference" autoCapitalize="characters" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} />
        )}
        <div className="contact-row">
          <button type="submit" className="primary slim" disabled={!pay.amount || !!busy}>{busy === 'payment' ? 'Saving…' : 'Record payment'}</button>
          {m.paid > 0 && <button type="button" className="ghost-btn" disabled={!pay.amount || !!busy} onClick={() => sendPay('refund')}>Give back (refund)</button>}
        </div>
      </form>

      <form className="money-form" onSubmit={sendPrice}>
        <div className="field-label spaced">Change the price</div>
        <div className="money-inputs">
          <input className="num" type="number" inputMode="decimal" min="0" step="any" placeholder="New total" aria-label="New total price" value={price} onChange={(e) => setPrice(e.target.value)} />
          <input className="num" placeholder="Why? (customer sees this)" aria-label="Reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <button type="submit" className="ghost-btn spaced-top" disabled={price === '' || !!busy}>{busy === 'price' ? 'Saving…' : 'Set final price'}</button>
        {agreed && (
          <label className="switch-row">
            <span className="adv-label">
              <span>Use this price again when they reorder</span>
              <span className="hint">Price list: {formatMoney(listPrice, cur)} · agreed: {formatMoney(m.total, cur)}</span>
            </span>
            <input type="checkbox" className="switch" checked={order.keepPrice !== false} disabled={!!busy} onChange={(e) => act('keep', () => api(`/orders/${order.id}/price`, { method: 'PUT', auth: true, json: { amount: m.total, keep: e.target.checked } }))} />
          </label>
        )}
      </form>

      {error && <p className="error">{error}</p>}

      {m.entries.length > 0 && (
        <ul className="ledger">
          {m.entries.map((e) => (
            <li key={e.id}>
              <span>
                {ENTRY[e.kind]}{e.method ? ` · ${e.method === 'mpesa' ? 'M-Pesa' : e.method}` : ''}{e.reference ? ` ${e.reference}` : ''}
                <small> · {formatWhen(e.at)}{e.staffName ? ` · ${e.staffName}` : ''}{e.note ? ` · ${e.note}` : ''}</small>
              </span>
              <span>{e.kind === 'refund' || (e.kind === 'charge' && e.amount < 0) ? '−' : ''}{formatMoney(Math.abs(e.amount), cur)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
