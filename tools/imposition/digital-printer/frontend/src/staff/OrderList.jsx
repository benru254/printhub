import { useEffect, useState } from 'react';
import { formatMoney } from '@engine';
import { api, STATUS_LABELS, ORDER_TOOLS, formatWhen } from '../lib/api.js';
import { dueText } from '../lib/days.js';
import { orderBadges } from './orderBadges.js';

const FILTERS = [
  { value: 'open', label: 'Open' },
  { value: 'new', label: 'New' },
  { value: 'needs_customer', label: 'Needs customer' },
  { value: 'proof', label: 'Proof sent' },
  { value: 'approved', label: 'Approved' },
  { value: 'printing', label: 'Printing' },
  { value: 'ready', label: 'Ready' },
  { value: 'collected', label: 'Collected' },
  { value: 'all', label: 'All' },
];

// Every order, with a status filter and a search box (the board shows only open ones).
export default function OrderList({ onOpen }) {
  const [status, setStatus] = useState('open');
  const [q, setQ] = useState('');
  const [data, setData] = useState({ orders: [], counts: {} });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api(`/orders?status=${status}&q=${encodeURIComponent(q)}`, { auth: true })
        .then((r) => {
          if (!alive) return;
          setData(r);
          setError('');
        })
        .catch((e) => alive && setError(e.message))
        .finally(() => alive && setLoading(false));
    const t = setTimeout(load, q ? 300 : 0);
    const every = setInterval(load, 30000); // new orders show up by themselves
    return () => {
      alive = false;
      clearTimeout(t);
      clearInterval(every);
    };
  }, [status, q]);

  const openCount = Object.entries(data.counts).filter(([s]) => s !== 'collected' && s !== 'cancelled').reduce((a, [, n]) => a + n, 0);

  return (
    <div className="staff-list">
      <input className="num wide-select" type="search" placeholder="Search code, name, phone or title" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips filter-chips">
        {FILTERS.map((f) => {
          const n = f.value === 'open' ? openCount : f.value === 'all' ? null : data.counts[f.value] || 0;
          return (
            <button key={f.value} type="button" className={`chip ${status === f.value ? 'chip-on' : ''}`} onClick={() => setStatus(f.value)}>
              <span>{f.label}{n ? ` (${n})` : ''}</span>
            </button>
          );
        })}
      </div>
      {error && <p className="error">{error}</p>}
      {!loading && !data.orders.length && <p className="hint empty-list">No orders here.</p>}
      <ul className="order-rows">
        {data.orders.map((o) => (
          <li key={o.id}>
            <button type="button" className="order-row" onClick={() => onOpen(o.id)}>
              <span className="order-row-top">
                <strong>{o.code}</strong>
                <span className={`status-pill small status-${o.status}`}>{STATUS_LABELS[o.status] || o.status}</span>
              </span>
              <span className="order-row-title">{o.title || ORDER_TOOLS[o.tool] || o.tool} · {o.quantity}</span>
              <span className="order-row-sub">
                {o.customerName} · {o.customerPhone} · {formatWhen(o.createdAt)}
                {o.assignedName ? ` · ${o.assignedName}` : ''}
              </span>
              {orderBadges(o).length > 0 && (
                <span className="job-badges">{orderBadges(o).map((b) => <span key={b.text} className={`job-badge job-badge-${b.tone}`}>{b.text}</span>)}</span>
              )}
              <span className="order-row-sub order-row-money">
                {o.total > 0 && (
                  <span className={o.total - o.paid > 0 && o.status !== 'cancelled' ? 'money-owed' : 'money-clear'}>
                    {formatMoney(o.total)} · {o.status === 'cancelled' ? 'cancelled' : o.total - o.paid <= 0 ? 'paid' : o.paid > 0 ? `${formatMoney(o.total - o.paid)} to pay` : 'not paid'}
                  </span>
                )}
                {dueText(o.dueAt) && !['ready', 'collected', 'cancelled'].includes(o.status) && (
                  <span className={dueText(o.dueAt).late ? 'due-late' : ''}>{dueText(o.dueAt).text}</span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
