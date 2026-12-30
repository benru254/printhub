import { useState } from 'react';
import { readPlace, mapUrl } from '@engine';

// The exact spot for the rider: the phone's own location, or a Google Maps link.
// Browsers only give the location on a secure address (https), so while PrintHub runs on the
// shop's own Wi-Fi the button is not there and the link is the way.
export default function PlacePicker({ place, onChange }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const canLocate = window.isSecureContext && 'geolocation' in navigator;

  function locate() {
    setBusy(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setBusy(false);
        onChange({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) });
      },
      (e) => {
        setBusy(false);
        setError(e.code === 1 ? 'Your phone did not allow it. Allow location for this page, or paste a Google Maps link below.' : 'We could not find your location. Go near a window and try again, or paste a Google Maps link below.');
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 }
    );
  }

  function paste(v) {
    setText(v);
    setError('');
    if (!v.trim()) return;
    const p = readPlace(v);
    if (p) {
      setText('');
      onChange(p);
    } else if (v.trim().length > 12) setError('That is not a Google Maps link. In Google Maps tap your place, then Share, then Copy.');
  }

  if (place) {
    return (
      <div className="place-box">
        <div className="place-ok">
          <span>✓ Location added{place.acc > 150 ? ` (within about ${place.acc} m: describe the place too)` : ''}. <a href={mapUrl(place)} target="_blank" rel="noreferrer">Check it on the map</a></span>
          <button type="button" className="link-btn" onClick={() => onChange(null)}>Remove</button>
        </div>
      </div>
    );
  }
  return (
    <div className="place-box">
      {canLocate && <button type="button" className="ghost-btn" disabled={busy} onClick={locate}>{busy ? 'Finding you…' : '📍 Use my location now'}</button>}
      <label className="hint" htmlFor="wz-map">{canLocate ? 'Not there now? Paste a Google Maps link' : 'Helps the rider: paste a Google Maps link'} <small>(optional)</small></label>
      <input id="wz-map" className="num wide-select" inputMode="url" placeholder="https://maps.app.goo.gl/…" value={text} onChange={(e) => paste(e.target.value)} />
      {error && <p className="error">{error}</p>}
    </div>
  );
}
