import { cleanWeek, cleanClosedDates, hoursText, cleanTime } from '@engine';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dateText = (d) => (d === 'easter-2' ? 'Easter (Friday)' : d === 'easter+1' ? 'Easter (Monday)' : d.length === 5
  ? `${new Date(`2024-${d}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}, every year`
  : new Date(`${d}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }));

// Admin: opening hours for each day and the dates the shop is closed. Ready dates and
// same-day cut-off times follow these.
export default function HoursEditor({ shop, onChange }) {
  const week = shop.week && shop.week.length === 7 ? shop.week : cleanWeek(null, shop.closedDays);
  const dates = shop.closedDates || cleanClosedDates(null);
  const setDay = (d, h) => onChange({ week: week.map((x, i) => (i === d ? h : x)) });
  return (
    <>
      <div className="field-label spaced">Opening hours <small className="hint inline-hint">ready dates follow these</small></div>
      {[1, 2, 3, 4, 5, 6, 0].map((d) => (
        <div key={d} className="hours-row">
          <span>{DAYS[d]}</span>
          <input type="checkbox" className="switch" aria-label={`Open on ${DAYS[d]}`} checked={!!week[d]} onChange={(e) => setDay(d, e.target.checked ? ['08:00', '18:00'] : null)} />
          {week[d] ? (
            <>
              <input className="num" type="time" aria-label={`${DAYS[d]} opens`} value={cleanTime(week[d][0]) || ''} onChange={(e) => setDay(d, [e.target.value, week[d][1]])} />
              <span aria-hidden>–</span>
              <input className="num" type="time" aria-label={`${DAYS[d]} closes`} value={cleanTime(week[d][1]) || ''} onChange={(e) => setDay(d, [week[d][0], e.target.value])} />
            </>
          ) : <span className="hint">closed</span>}
        </div>
      ))}
      <p className="hint">Customers read: {hoursText(cleanWeek(week))}</p>
      <details className="help">
        <summary>Closed dates and holidays ({dates.length})</summary>
        <div>
          {dates.map((d, i) => (
            <p key={d.date + i} className="switch-row"><span>{d.name || 'Closed'} · {dateText(d.date)}</span><button type="button" className="link-btn" onClick={() => onChange({ closedDates: dates.filter((_, j) => j !== i) })}>Remove</button></p>
          ))}
          <p>Holidays like Idd-ul-Fitr move every year: add them when they are announced.</p>
          <div className="tester-row hd-row">
            <input id="hd-name" className="num" placeholder="Name, e.g. Idd-ul-Fitr" maxLength={40} aria-label="Name of the closed date" />
            <input id="hd-date" className="num" type="date" aria-label="Closed date" />
          </div>
          <button
            type="button"
            className="ghost-btn spaced-top"
            onClick={() => {
              const name = document.getElementById('hd-name');
              const date = document.getElementById('hd-date');
              if (!date.value) return;
              onChange({ closedDates: [...dates, { name: name.value.trim(), date: date.value }] });
              name.value = '';
              date.value = '';
            }}
          >
            Add this date
          </button>
        </div>
      </details>
    </>
  );
}
