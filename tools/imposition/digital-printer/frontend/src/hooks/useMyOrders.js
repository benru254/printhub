import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { customer, knownOrders, rememberKeys } from '../lib/customer.js';
import { store } from '../lib/storage.js';

// The orders this phone may see: its own account, and every order whose tracking link it knows
// (also one the shop typed in at the counter).
// Returns { data: { customer, orders } | null, loading, reload }.
const known = () => knownOrders().filter((o) => o.key).map(({ code, key }) => ({ code, key }));
const any = () => !!customer.token() || known().length > 0;

export function useMyOrders() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(any);

  const reload = useCallback(() => {
    if (!any()) {
      setData(null);
      setLoading(false);
      return Promise.resolve(null);
    }
    return api('/me/orders', { method: 'POST', json: { keys: known() }, customer: true })
      .then((r) => {
        rememberKeys(r.orders);
        if (r.customer) customer.setHasPin(r.customer.hasPin);
        if (r.lastPlace) customer.setPlace(r.lastPlace);
        setData(r.orders.length || (r.customer && r.customer.hasPin) ? r : null);
        return r;
      })
      .catch((e) => {
        if (e.status === 401) { // the token ran out, or the PIN was changed: log in again
          store.set('customerToken', null);
          customer.setHasPin(false);
        }
        setData(null);
        return null;
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, loading, reload };
}
