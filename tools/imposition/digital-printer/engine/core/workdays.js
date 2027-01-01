// WHEN IS IT READY? Opening hours, closed dates and cut-off times, always in the SHOP's time
// zone: the server may stand in Europe and the phone may be set wrong, but "before 11:00"
// means 11:00 on the shop's wall.
//
// clock = shopClock(shop):
//   tz      'Africa/Nairobi'
//   week    7 days from Sunday: [open, close] like ['08:00', '18:00'], or null = closed
//   closed  [{ date, name }]  date = 'MM-DD' (every year), 'YYYY-MM-DD' (once), 'easter-2', 'easter+1'

export const DEFAULT_TZ = 'Africa/Nairobi';
export const DEFAULT_WEEK = [null, ['08:00', '18:00'], ['08:00', '18:00'], ['08:00', '18:00'], ['08:00', '18:00'], ['08:00', '18:00'], ['08:00', '14:00']];
// Kenyan public holidays with a known date. Idd-ul-Fitr and others are announced: the shop adds them.
export const DEFAULT_CLOSED_DATES = [
  { date: '01-01', name: 'New Year’s Day' }, { date: 'easter-2', name: 'Good Friday' }, { date: 'easter+1', name: 'Easter Monday' },
  { date: '05-01', name: 'Labour Day' }, { date: '06-01', name: 'Madaraka Day' }, { date: '10-10', name: 'Mazingira Day' },
  { date: '10-20', name: 'Mashujaa Day' }, { date: '12-12', name: 'Jamhuri Day' }, { date: '12-25', name: 'Christmas Day' }, { date: '12-26', name: 'Boxing Day' },
];

const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;
export const cleanTime = (v) => (TIME.test(String(v || '').trim()) ? String(v).trim().padStart(5, '0') : null);
const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

export function cleanClosedDays(value, fallback = [0]) {
  if (!Array.isArray(value)) return fallback;
  const days = [...new Set(value.map((d) => Math.floor(Number(d))).filter((d) => d >= 0 && d <= 6))].sort();
  return days.length >= 7 ? fallback : days; // closed every day makes no sense
}

export function cleanWeek(value, closedDays) {
  if (!Array.isArray(value) || value.length !== 7) {
    // A shop saved before opening hours existed: the usual hours, closed on its closed days.
    const closed = cleanClosedDays(closedDays, [0]);
    return DEFAULT_WEEK.map((h, d) => (closed.includes(d) ? null : h || ['08:00', '18:00']));
  }
  const week = value.map((h) => {
    const open = h && cleanTime(h[0]);
    const close = h && cleanTime(h[1]);
    return open && close && minutes(close) > minutes(open) ? [open, close] : null;
  });
  return week.some(Boolean) ? week : DEFAULT_WEEK;
}

export function cleanClosedDates(value) {
  if (!Array.isArray(value)) return DEFAULT_CLOSED_DATES;
  return value
    .map((d) => ({ date: String((d && d.date) || '').trim(), name: String((d && d.name) || '').trim().slice(0, 40) }))
    .filter((d) => /^(\d{4}-)?(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d.date) || /^easter[+-]\d{1,2}$/.test(d.date))
    .slice(0, 60);
}

export function cleanTimeZone(value) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: String(value || DEFAULT_TZ) });
    return String(value || DEFAULT_TZ);
  } catch {
    return DEFAULT_TZ;
  }
}

export function shopClock(shop = {}) {
  return { tz: cleanTimeZone(shop.timezone), week: cleanWeek(shop.week, shop.closedDays), closed: cleanClosedDates(shop.closedDates) };
}

// The wall clock of the shop at a moment: { y, m, d, wd, min } (min = minutes since midnight).
export function wallTime(date, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
  }).formatToParts(new Date(date)).map((x) => [x.type, Number(x.value)]));
  return { y: p.year, m: p.month, d: p.day, wd: new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay(), min: p.hour * 60 + p.minute };
}

// The moment a wall clock shows a day and time.
function moment(day, min, tz) {
  const want = Date.UTC(day.y, day.m - 1, day.d, 0, min);
  let t = want;
  for (let i = 0; i < 2; i++) {
    const w = wallTime(t, tz);
    t += want - Date.UTC(w.y, w.m - 1, w.d, 0, w.min);
  }
  return new Date(t);
}

const nextDay = (day) => {
  const t = new Date(Date.UTC(day.y, day.m - 1, day.d + 1));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), wd: t.getUTCDay() };
};

function easter(y) {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const e = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const f = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - e - (c % 4)) % 7;
  const g = Math.floor((a + 11 * e + 22 * f) / 451);
  const n = e + f - 7 * g + 114;
  return Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}

// The name of the closed date a day falls on, or null.
export function closedDateName(day, clock) {
  const md = `${String(day.m).padStart(2, '0')}-${String(day.d).padStart(2, '0')}`;
  const after = Math.round((Date.UTC(day.y, day.m - 1, day.d) - easter(day.y)) / 86400000);
  const hit = clock.closed.find((c) => c.date === md || c.date === `${day.y}-${md}` || (c.date.startsWith('easter') && Number(c.date.slice(6)) === after));
  return hit ? hit.name || 'closed' : null;
}

const hours = (day, clock) => (closedDateName(day, clock) ? null : clock.week[day.wd]);

// The day work can start: today while the shop is open (or opens later today), else the next open day.
// latest = minutes after which an order counts for the next day (a cut-off), or null = closing time.
function startDay(now, clock, latest = null) {
  let day = wallTime(now, clock.tz);
  const h = hours(day, clock);
  if (!h || day.min >= (latest ?? minutes(h[1]))) {
    do day = nextDay(day); while (!hours(day, clock));
  }
  return day;
}

/**
 * When an order made at `from` is ready: `days` working days after the day work starts.
 * shop = the shop's settings (or an old list of closed days).
 * opts.by = ready at this time (never after closing), opts.before = the cut-off time.
 */
export function readyDate(from, days, shop, { by = null, before = null } = {}) {
  const clock = shopClock(Array.isArray(shop) ? { closedDays: shop, closedDates: [] } : shop || {});
  let day = startDay(from, clock, before ? minutes(before) : null);
  let left = Math.max(0, Math.floor(Number(days)) || 0);
  while (left > 0) {
    day = nextDay(day);
    if (hours(day, clock)) left -= 1;
  }
  const close = minutes(hours(day, clock)[1]);
  return moment(day, by ? Math.min(minutes(by), close) : close, clock.tz);
}

/**
 * Can this speed still be chosen? speed = { days, before, by }.
 * Same day needs an open shop today and an order before the cut-off (grace = extra minutes,
 * for a customer who was still typing). Returns '' or the reason in plain words.
 */
export function speedClosed(speed, now, shop, grace = 0) {
  if (Number(speed.days) > 0) return '';
  const clock = shopClock(shop || {});
  const day = wallTime(now, clock.tz);
  const h = hours(day, clock);
  if (!h) return 'We are closed today';
  const last = Math.min(speed.before ? minutes(speed.before) : minutes(h[1]), minutes(h[1]));
  return day.min >= last + grace ? `Order before ${speed.before || h[1]}` : '';
}

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// "Mon–Fri 08:00–18:00, Sat 08:00–14:00"
export function hoursText(week) {
  const out = [];
  for (const d of [1, 2, 3, 4, 5, 6, 0]) {
    const h = week[d];
    if (!h) continue;
    const text = `${h[0]}–${h[1]}`;
    const last = out[out.length - 1];
    if (last && last.text === text && last.next === d) Object.assign(last, { to: d, next: (d + 1) % 7 });
    else out.push({ from: d, to: d, next: (d + 1) % 7, text });
  }
  return out.map((r) => `${DAY[r.from]}${r.from === r.to ? '' : `–${DAY[r.to]}`} ${r.text}`).join(', ');
}

// "today", "tomorrow", "Tuesday 17 Nov" on the shop's calendar
export function dayName(date, now = new Date(), tz = DEFAULT_TZ) {
  const a = wallTime(date, tz);
  const b = wallTime(now, tz);
  const diff = Math.round((Date.UTC(a.y, a.m - 1, a.d) - Date.UTC(b.y, b.m - 1, b.d)) / 86400000);
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  return new Date(date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: tz });
}
