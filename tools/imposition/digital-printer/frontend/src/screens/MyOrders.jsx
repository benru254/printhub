import { useState } from 'react';
import { formatMoney } from '@engine';
import { api } from '../lib/api.js';
import { customer, trackHref, rememberKeys, pictureUrl } from '../lib/customer.js';
import PinCard from '../components/PinCard.jsx';
import { store } from '../lib/storage.js';
import { useMyOrders } from '../hooks/useMyOrders.js';
import { agoText } from '../lib/days.js';
import ReorderDialog from '../components/ReorderDialog.jsx';
import { needsYou } from '../lib/orderNeeds.js';

const WAYS = {
  pin: { button: 'Log in', secret: 'Your PIN' },
  code: { button: 'Show my orders', secret: 'An order code' },
  reset: { button: 'Save my new PIN', secret: 'The code from the shop' },
};

// "My orders": every order of this customer with a picture, on any phone. This phone remembers
// its own orders; another phone logs in with the phone number and the PIN.
export default function MyOrders({ shop }) {
  const { data, loading, reload } = useMyOrders();
  const [way, setWay] = useState('pin');
  const [form, setForm] = useState(() => ({ phone: customer.get().phone || '', secret: '', pin: '' }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(null);
  const change = (w) => {
    setWay(w);
    setError('');
    setForm({ ...form, secret: '', pin: '' });
  };

  async function login(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const json = way === 'pin' ? { phone: form.phone, pin: form.secret } : way === 'code' ? { phone: form.phone, code: form.secret } : { phone: form.phone, code: form.secret, pin: form.pin };
      const r = await api(way === 'reset' ? '/me/reset' : '/me/login', { method: 'POST', json, customer: true });
      store.set('customerToken', r.customerToken);
      customer.setHasPin(way !== 'code');
      customer.set({ name: r.customer ? r.customer.name : '', phone: form.phone });
      rememberKeys(r.orders);
      await reload();
    } catch (err) {
      setError(err.message);
      if (err.data && err.data.needs === 'pin') setWay('pin');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="start track">
      <a className="back-btn as-link" href="#/">‹ {shop.shop.name}</a>
      <h1 className="start-title">My orders</h1>

      {loading && <p className="hint">Loading…</p>}

      {!loading && !data && (
        <form className="card" onSubmit={login}>
          <p className="hint">{way === 'pin' ? 'Log in to see your past work and order again.' : way === 'code' ? 'Enter your phone number and the code of any of your orders. It is in the message we sent you.' : 'Call the shop from your own number. They give you a code of 6 numbers, and you choose a new PIN here.'}</p>
          <label className="field-label spaced" htmlFor="mo-phone">Phone number</label>
          <input id="mo-phone" className="num wide-select" type="tel" inputMode="tel" autoComplete="tel" placeholder="0712 345 678" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <label className="field-label spaced" htmlFor="mo-secret">{WAYS[way].secret}</label>
          {way === 'code'
            ? <input id="mo-secret" className="num wide-select" placeholder="PH-7K4QX2" autoCapitalize="characters" autoComplete="off" value={form.secret} onChange={(e) => setForm({ ...form, secret: e.target.value })} />
            : <input id="mo-secret" className="num pin-input" type={way === 'pin' ? 'password' : 'text'} inputMode="numeric" autoComplete="off" maxLength={way === 'pin' ? 4 : 6} placeholder={way === 'pin' ? '••••' : '••••••'} value={form.secret} onChange={(e) => setForm({ ...form, secret: e.target.value.replace(/\D/g, '') })} />}
          {way === 'reset' && (
            <>
              <label className="field-label spaced" htmlFor="mo-new">Your new PIN</label>
              <input id="mo-new" className="num pin-input" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="••••" value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, '') })} />
            </>
          )}
          <button type="submit" className="primary spaced-top" disabled={busy || !form.phone || !form.secret || (way === 'reset' && form.pin.length !== 4)}>{busy ? 'Checking…' : WAYS[way].button}</button>
          {error && <p className="error">{error}</p>}
          <div className="start-links">
            {way !== 'pin' && <button type="button" className="link-btn" onClick={() => change('pin')}>I have a PIN</button>}
            {way !== 'code' && <button type="button" className="link-btn" onClick={() => change('code')}>I have no PIN yet</button>}
            {way !== 'reset' && <button type="button" className="link-btn" onClick={() => change('reset')}>I forgot my PIN</button>}
          </div>
        </form>
      )}

      {data && (
        <>
          <p className="hint">{data.customer.name} · {data.customer.phone}</p>
          {!data.customer.hasPin && <PinCard onDone={reload} />}
          {!data.orders.length && <p className="hint empty-list">No orders yet.</p>}
          <ul className="order-rows">
            {data.orders.map((o) => {
              const todo = needsYou(o);
              return (
                <li key={o.code} className="card my-order">
                  <a className="my-order-main my-order-row" href={trackHref(o.code, o.key)}>
                    {o.picture && <img className="my-order-pic" loading="lazy" src={pictureUrl(o.code, o.key)} alt="" />}
                    <span className="my-order-text">
                    <span className="order-row-top">
                      <strong>{o.title} · {Number(o.quantity).toLocaleString('en-KE')}</strong>
                      <span className={`status-pill small status-${o.status}`}>{o.statusText.split(' — ')[0]}</span>
                    </span>
                    {o.detail && <span className="order-row-sub">{o.detail}</span>}
                    <span className="order-row-sub">{o.code} · {agoText(o.createdAt)}{o.total > 0 ? ` · ${formatMoney(o.total)}${o.total - o.paid > 0 && o.status !== 'cancelled' ? ` · ${formatMoney(o.total - o.paid)} to pay` : ' · paid'}` : ''}</span>
                    {todo && <span className="todo-line">{todo} ›</span>}
                    </span>
                  </a>
                  {o.status !== 'cancelled' && <button type="button" className="ghost-btn" onClick={() => setAgain(o)}>Order again</button>}
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              customer.forget();
              reload();
            }}
          >
            {data.customer.hasPin ? 'Log out on this phone' : 'This is not my phone: forget my orders here'}
          </button>
        </>
      )}

      {again && <ReorderDialog order={again} access={{ key: again.key }} shop={shop} onClose={() => { setAgain(null); reload(); }} />}
    </main>
  );
}
