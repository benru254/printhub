// WHERE TO DELIVER, on the map. Either the phone's own location, or a Google Maps link the
// customer pastes (from Maps, or a location shared on WhatsApp).

const inWorld = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
const round = (n) => Math.round(n * 1e6) / 1e6; // about 10 cm

// Only real Google Maps addresses: staff tap this link, so it can never lead anywhere else.
const MAP_HOSTS = /^(maps\.app\.goo\.gl|goo\.gl|(maps\.|www\.)?google\.(com|co\.(ke|ug|tz|za|uk)|rw|et))$/;

/** A pasted text -> { lat, lng } or { link }, or null when there is no place in it. */
export function readPlace(text) {
  const t = String(text || '').trim();
  const plain = t.match(/^(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})$/);
  if (plain && inWorld(Number(plain[1]), Number(plain[2]))) return { lat: round(Number(plain[1])), lng: round(Number(plain[2])) };
  const found = t.match(/https:\/\/[^\s<>"']+/i);
  if (!found) return null;
  let url;
  try {
    url = new URL(found[0]);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || url.username || url.port || !MAP_HOSTS.test(host)) return null;
  if (/^(www\.)?google\./.test(host) && !url.pathname.startsWith('/maps')) return null;
  if (host === 'goo.gl' && !url.pathname.startsWith('/maps')) return null;
  const whole = decodeURIComponent(url.href.replace(/%(?![0-9a-f]{2})/gi, '%25'));
  const at = whole.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || whole.match(/[?&](?:q|query|ll|destination)=(?:loc:)?(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/) || whole.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (at && inWorld(Number(at[1]), Number(at[2]))) return { lat: round(Number(at[1])), lng: round(Number(at[2])) };
  return { link: url.href.slice(0, 500) };
}

/** What a phone sent -> a clean place or null. { lat, lng, acc? } or { link } */
export function cleanPlace(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.link) return readPlace(raw.link);
  const lat = Number(raw.lat);
  const lng = Number(raw.lng);
  if (raw.lat == null || raw.lng == null || !inWorld(lat, lng)) return null;
  const acc = Math.round(Number(raw.acc));
  return { lat: round(lat), lng: round(lng), ...(acc > 0 && acc < 100000 ? { acc } : {}) };
}

// The address that opens the place in Google Maps.
export const mapUrl = (place) => (place ? place.link || `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}` : '');
