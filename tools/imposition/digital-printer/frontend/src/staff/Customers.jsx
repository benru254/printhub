import { useEffect, useState } from 'react';
import { formatMoney } from '@engine';
import { api, STATUS_LABELS } from '../lib/api.js';
import { waLink, restockMessage } from '../lib/whatsapp.js';
import { agoText } from '../lib/days.js';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'owing', label: 'Money open' },
  { value: 'quiet', label: 'Time to restock' },
];

const shopUrl = () => `${window.location.origin}${window.location.pathname}`;

// The shop's customers: who buys, who owes, and who has gone quiet. Repeat customers are
// the business, so "Time to restock" lists people with 2 or more orders and nothing for 45 days,
// with a WhatsApp message ready to send.
export function CustomerList({ shop, onOpen }) {
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [list, setList] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      api(`/customers?filter=${filter}&q=${encodeURIComponent(q)}&limit=300`, { auth: true })
        .then((r) => alive && setList(r.customers))
        .catch((e) => alive && setError(e.message));
    }, q ? 300 : 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [filter, q]);

  return (
    <div className="staff-list">
      <input className="num wide-select" type="search" placeholder="Search name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="group-row">
        {FILTERS.map((f) => (
          <button key={f.value} type="button" className={`group ${filter === f.value ? 'group-on' : ''}`} onClick={() => setFilter(f.value)}>{f.label}</button>
        ))}
      </div>
      {filter === 'owing' && <p className="hint">Customers who still have to pay, and customers you must give money back to.</p>}
      {filter === 'quiet' && <p className="hint">Bought 2 or more times, nothing in the last 45 days. A short message often brings them back.</p>}
      {error && <p className="error">{error}</p>}
      {list && !list.length && <p className="hint empty-list">Nobody here.</p>}
      <ul className="order-rows">
        {(list || []).map((c) => (
          <li key={c.id} className="card my-order">
            <button type="button" className="job-main" onClick={() => onOpen(c.id)}>
              <span className="order-row-top">
                <strong>{c.name}</strong>
                {c.owes > 0 && <span className="due-late">owes {formatMoney(c.owes)}</span>}
                {c.giveBack > 0 && <span className="due-late">give back {formatMoney(c.giveBack)}</span>}
              </span>
              <span className="order-row-sub">{c.phone} · {c.orders} {c.orders === 1 ? 'order' : 'orders'}{c.lastOrderAt ? ` · last ${agoText(c.lastOrderAt)}` : ''} · spent {formatMoney(c.paid)}</span>
            </button>
            {c.quiet && (
              <a className="ghost-btn as-link" href={waLink(c.phone, restockMessage(c.name, null, shopUrl(), shop.shop.name))} target="_blank" rel="noreferrer">WhatsApp: time to restock?</a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// The customer's own login: made by them with a PIN. The shop confirms it is really them
// (after a call to this number) and helps when the PIN is forgotten.
function AccountCard({ customer: c, onChange }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const a = c.account || {};
  async function act(what) {
    setBusy(true);
    setError('');
    try {
      const r = await api(`/customers/${c.id}/account/${what}`, { method: 'POST', auth: true, json: {} });
      setCode(r.code || '');
      onChange(r.account);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (!a.exists) return <div className="card"><div className="field-label">Customer’s account</div><p className="hint">No PIN yet. They make one on their phone under My orders.</p></div>;
  return (
    <div className="card">
      <div className="field-label">Customer’s account</div>
      <p className="hint">Has a PIN since {new Date(a.since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}{a.locked ? ' · locked now, too many wrong tries' : ''}.</p>
      {a.verified ? <p className="ok-text">✓ Confirmed by the shop. Counter orders show in their account too.</p> : (
        <p className="hint">Not confirmed: anyone can type a phone number. Call {c.phone} and ask if they made the account. Then their counter orders show there as well.</p>
      )}
      {code && (
        <>
          <p className="hint">Read this code to them on the phone. It works once, for 24 hours. They choose a new PIN under My orders → I forgot my PIN.</p>
          <p className="reset-code">{code.slice(0, 3)} {code.slice(3)}</p>
        </>
      )}
      <div className="contact-row">
        {!a.verified && <button type="button" className="ghost-btn" disabled={busy} onClick={() => act('confirm')}>I called: it is them</button>}
        <button type="button" className="ghost-btn" disabled={busy} onClick={() => act('reset')}>They forgot the PIN</button>
      </div>
      <p className="hint">Only give a code when YOU called the number above, never to someone who calls from another number.</p>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

export function CustomerDetail({ id, shop, onBack, onOrder }) {
  const [c, setC] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api(`/customers/${id}`, { auth: true }).then((r) => setC(r.customer)).catch((e) => setError(e.message));
  }, [id]);

  if (!c) return <div className="staff-detail"><button type="button" className="back-btn" onClick={onBack}>‹ Customers</button>{error ? <p className="error">{error}</p> : <p className="hint">Loading…</p>}</div>;
  const last = c.orders.find((o) => o.status !== 'cancelled');

  return (
    <div className="staff-detail">
      <button type="button" className="back-btn" onClick={onBack}>‹ Customers</button>
      <div className="card">
        <div className="track-title">{c.name}</div>
        <p className="hint">{c.phone} · customer since {new Date(c.createdAt).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}</p>
        <div className="money-row">
          <div><span className="hint">Orders</span><strong>{c.orders.length}</strong></div>
          <div><span className="hint">Paid so far</span><strong>{formatMoney(c.paid)}</strong></div>
          <div className={c.owes > 0 ? 'money-owed' : 'money-clear'}><span className="hint">Owes</span><strong>{formatMoney(c.owes)}</strong></div>
          {c.giveBack > 0 && <div className="money-owed"><span className="hint">Give back</span><strong>{formatMoney(c.giveBack)}</strong></div>}
        </div>
        <div className="contact-row">
          <a className="ghost-btn" href={`tel:${c.phone}`}>Call</a>
          <a className="ghost-btn" href={waLink(c.phone, `Hello ${c.name.split(' ')[0]}, `)} target="_blank" rel="noreferrer">WhatsApp</a>
          <a className="ghost-btn" href={waLink(c.phone, restockMessage(c.name, last, shopUrl(), shop.shop.name))} target="_blank" rel="noreferrer">“Time to restock?”</a>
        </div>
      </div>
      <AccountCard customer={c} onChange={(account) => setC({ ...c, account })} />
      <ul className="order-rows">
        {c.orders.map((o) => (
          <li key={o.id}>
            <button type="button" className="order-row" onClick={() => onOrder(o.id)}>
              <span className="order-row-top">
                <strong>{o.title} · {Number(o.quantity).toLocaleString('en-KE')}</strong>
                <span className={`status-pill small status-${o.status}`}>{STATUS_LABELS[o.status] || o.status}</span>
              </span>
              {o.detail && <span className="order-row-sub">{o.detail}</span>}
              <span className="order-row-sub order-row-money">
                <span>{o.code} · {agoText(o.createdAt)}</span>
                {o.total > 0 && <span className={o.total - o.paid > 0 && o.status !== 'cancelled' ? 'money-owed' : 'money-clear'}>{formatMoney(o.total)}{o.total - o.paid > 0 && o.status !== 'cancelled' ? ` · ${formatMoney(o.total - o.paid)} to pay` : ''}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
