import { useState } from 'react';
import { pinProblem } from '@engine';
import { api } from '../lib/api.js';
import { customer } from '../lib/customer.js';

// "Choose a PIN": this phone's orders become an account that opens on any phone.
export default function PinCard({ onDone, onLogin }) {
  const [who, setWho] = useState(customer.get);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [taken, setTaken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const weak = pin.length === 4 ? pinProblem(pin, who.phone) : '';

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api('/me/account', { method: 'POST', json: { ...who, pin }, customer: true });
      customer.login(r.customerToken, who);
      setDone(true);
      if (onDone) onDone();
    } catch (err) {
      setError(err.message);
      setTaken(!!(err.data && err.data.needs === 'login'));
    } finally {
      setBusy(false);
    }
  }

  if (done) return <div className="card"><p className="ok-text">✓ Your account is ready. On another phone: My orders → your phone number and PIN.</p></div>;
  return (
    <form className="card" onSubmit={save}>
      <h2 className="step-title">Keep your orders and designs</h2>
      <p className="hint">Choose a PIN of 4 numbers. Then you see your past work and order again from any phone, also when you lose this one.</p>
      {who.phone.replace(/\D/g, '').length < 9 && (
        <>
          <label className="field-label spaced" htmlFor="pc-name">Your name</label>
          <input id="pc-name" className="num wide-select" autoComplete="name" defaultValue={who.name} onBlur={(e) => setWho({ ...who, name: e.target.value })} />
          <label className="field-label spaced" htmlFor="pc-phone">Phone number</label>
          <input id="pc-phone" className="num wide-select" type="tel" autoComplete="tel" placeholder="0712 345 678" defaultValue={who.phone} onBlur={(e) => setWho({ ...who, phone: e.target.value })} />
        </>
      )}
      <label className="field-label spaced" htmlFor="pc-pin">Your PIN</label>
      <input id="pc-pin" className="num pin-input" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="••••" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
      {weak && <p className="error">{weak}</p>}
      {error && <p className="error">{error}</p>}
      {taken && onLogin && <button type="button" className="link-btn" onClick={onLogin}>Log in instead</button>}
      <button type="submit" className="primary spaced-top" disabled={busy || pin.length !== 4 || !!weak}>{busy ? 'Saving…' : 'Save my PIN'}</button>
    </form>
  );
}
