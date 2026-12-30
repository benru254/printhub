// Talks to the PrintHub server (/api, see server/). In development Vite passes /api on to port 5181.
import { store } from './storage.js';

const TOKEN_KEY = 'staffToken';

export const staffToken = {
  get: () => store.get(TOKEN_KEY, null),
  set: (t) => store.set(TOKEN_KEY, t),
  clear: () => store.set(TOKEN_KEY, null),
};

// The page is open but the shop server behind it gave no proper answer. Say what to do.
function noAnswer(status) {
  if (status === 502 || status === 503 || status === 504 || status === 404) {
    // On the shop's own computer or Wi-Fi: the person reading this can fix it.
    if (/^(localhost|127\.|10\.|192\.168\.|172\.)/.test(window.location.hostname)) {
      const port = window.location.port;
      return `The shop server is not running, so nothing was sent. On the shop computer, double-click start-printhub.bat and keep its window open${port && port !== '5181' ? `, then open http://${window.location.hostname}:5181 (not ${port})` : ''}. Then try again.`;
    }
    return 'The shop is not answering right now, so nothing was sent. Please try again in a few minutes.';
  }
  return `Something went wrong in the shop system (${status}). Please try again.`;
}

// auth: true = send the staff login.  customer: true = send the customer's own token (my orders).
export async function api(path, { method = 'GET', json, form, auth = false, customer = false } = {}) {
  const headers = {};
  if (auth && staffToken.get()) headers.authorization = `Bearer ${staffToken.get()}`;
  else if (customer && store.get('customerToken', null)) headers.authorization = `Bearer ${store.get('customerToken', null)}`;
  let body;
  if (json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) {
    body = form;
  }
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body });
  } catch {
    throw new Error('Cannot reach the shop server. Check your internet, or that the server is running.');
  }
  const type = res.headers.get('content-type') || '';
  if (!res.ok) {
    const data = type.includes('json') ? await res.json().catch(() => ({})) : {};
    const err = new Error(data.error || noAnswer(res.status));
    err.status = res.status;
    err.data = data; // e.g. { needs: 'allowOwing' } when the server wants a yes first
    if (res.status === 401 && auth) staffToken.clear();
    throw err;
  }
  return type.includes('json') ? res.json() : res.blob();
}

// The tools that can be reopened from an order (recipe.tool).
export const ORDER_TOOLS = {
  cards: 'Cards, labels & stickers',
  cutstack: 'Numbered books & tickets',
  booklet: 'Booklet',
  perfectbound: 'Book (glued spine)',
  largeformat: 'Banners & large prints',
};

export const STATUS_LABELS = {
  new: 'New',
  checking: 'Checking',
  needs_customer: 'Needs customer',
  proof: 'Proof sent',
  approved: 'Approved',
  printing: 'Printing',
  ready: 'Ready',
  collected: 'Collected',
  cancelled: 'Cancelled',
};

export function formatWhen(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
