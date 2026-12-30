import { formatMoney, readyDate, speedClosed, shopClock, wallTime, dayName } from '@engine';
import PlacePicker from './PlacePicker.jsx';

const at = (date, tz) => {
  const w = wallTime(date, tz);
  return `${String(Math.floor(w.min / 60)).padStart(2, '0')}:${String(w.min % 60).padStart(2, '0')}`;
};

// When it is ready (normal, or a faster option with its price and cut-off time) and where it
// goes. All times are the shop's times.
//   to = { delivery, area, address, place }
export default function WhenWhere({ quote, pl, shop, speed, onSpeed, to, onTo, problem }) {
  const { tz } = shopClock(shop);
  const now = new Date();
  const text = (d) => `${dayName(d, now, tz)} by ${at(d, tz)}`;
  const money = (n) => formatMoney(n, pl.currency);
  const standard = readyDate(now, quote.standardDays ?? quote.days, shop);
  const areas = pl.delivery.areas;
  const fees = areas.map((a) => a.fee);

  return (
    <>
      <div className="art-options two" role="radiogroup" aria-label="How fast">
        <button type="button" role="radio" aria-checked={speed === 'standard'} className={`art-option ${speed === 'standard' ? 'art-on' : ''}`} onClick={() => onSpeed('standard')}>
          <span className="art-title">Ready {text(standard)}</span>
          <span className="art-sub">normal price</span>
        </button>
        {(quote.speeds || []).map((s) => {
          const closed = speedClosed(s, now, shop);
          const ready = readyDate(now, s.days, shop, s);
          if (!closed && ready >= standard) return null; // not faster at this hour
          return (
            <button key={s.id} type="button" role="radio" aria-checked={speed === s.id} disabled={!!closed} className={`art-option ${speed === s.id ? 'art-on' : ''}`} onClick={() => onSpeed(s.id)}>
              <span className="art-title">{s.name}{closed ? '' : `: ${text(ready)}`}</span>
              <span className="art-sub">{closed || `+ ${money(s.amount)}${s.before && s.days === 0 ? ` · order before ${s.before}` : ''}`}</span>
            </button>
          );
        })}
      </div>

      {pl.delivery.enabled && (
        <>
          <div className="art-options two spaced" role="radiogroup" aria-label="Collect or deliver">
            <button type="button" role="radio" aria-checked={to.delivery === 'collect'} className={`art-option ${to.delivery === 'collect' ? 'art-on' : ''}`} onClick={() => onTo({ delivery: 'collect' })}>
              <span className="art-title">I’ll collect</span>
              <span className="art-sub">{shop.address || 'at the shop'}</span>
            </button>
            <button type="button" role="radio" aria-checked={to.delivery === 'deliver'} className={`art-option ${to.delivery === 'deliver' ? 'art-on' : ''}`} onClick={() => onTo({ delivery: 'deliver' })}>
              <span className="art-title">Deliver to me</span>
              <span className="art-sub">{areas.length === 1 ? `+ ${money(fees[0])} · ${areas[0].name}` : `from ${money(Math.min(...fees))}`}</span>
            </button>
          </div>
          {to.delivery === 'deliver' && (
            <>
              <label className="field-label spaced" htmlFor="wz-area">Which area?</label>
              <select id="wz-area" className="select wide-select" value={to.area} onChange={(e) => onTo({ area: e.target.value })}>
                <option value="">Choose your area</option>
                {areas.map((a) => <option key={a.id} value={a.id}>{a.name} · {money(a.fee)}</option>)}
                <option value="other">Another place (the shop tells you the price)</option>
              </select>
              <label className="field-label spaced" htmlFor="wz-address">Where exactly?</label>
              <input id="wz-address" className="num wide-select" autoComplete="street-address" placeholder="Building, street, a landmark, house number" maxLength={300} value={to.address} onChange={(e) => onTo({ address: e.target.value })} />
              <PlacePicker place={to.place} onChange={(place) => onTo({ place })} />
              {problem && <p className="error">{problem}</p>}
            </>
          )}
        </>
      )}
    </>
  );
}
