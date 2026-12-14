/* Home Maintenance: pure logic (dates, due maths, stats, .ics, backup). No DOM, so it runs in Node tests too.
   Dates are 'YYYY-MM-DD' strings in the user's local calendar; arithmetic uses UTC day numbers, so DST never shifts a day. */

export const APP = 'home-maintenance';
export const DEFAULT_AREAS = ['Kitchen', 'Bathroom', 'Living room', 'Bedroom', 'Outdoor', 'Whole house'];
export const UNITS = { day: ['day', 'days'], week: ['week', 'weeks'], month: ['month', 'months'], year: ['year', 'years'] };
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/* A seasonal task ("every October") done up to this many months before its month counts for that year. */
export const SEASON_EARLY_MONTHS = 2;
export const SOON_DAYS = 30;

/* ---------- Dates ---------- */

export const pad = n => String(n).padStart(2, '0');
export function parseISO(s) { const [y, m, d] = String(s).split('-').map(Number); return { y, m, d }; }
export function isValidISO(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const { y, m, d } = parseISO(s);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}
export const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const dayNum = s => { const { y, m, d } = parseISO(s); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
export const fromDayNum = n => new Date(n * 864e5).toISOString().slice(0, 10);
export const addDays = (s, n) => fromDayNum(dayNum(s) + n);
export const daysBetween = (a, b) => dayNum(b) - dayNum(a);
export const maxISO = (...ds) => ds.filter(Boolean).sort().pop() || '';
export function addMonths(s, n) {
  const { y, m, d } = parseISO(s);
  const t = y * 12 + (m - 1) + n;
  const ny = Math.floor(t / 12), nm = t - ny * 12 + 1;
  return `${String(ny).padStart(4, '0')}-${pad(nm)}-${pad(Math.min(d, daysInMonth(ny, nm)))}`;
}
export const endOfMonth = s => { const { y, m } = parseISO(s); return `${y}-${pad(m)}-${pad(daysInMonth(y, m))}`; };

/* Today's date in a time zone (default: the device's own). */
export function todayISO(now = new Date(), timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
    const g = t => parts.find(p => p.type === t).value;
    return `${g('year')}-${g('month')}-${g('day')}`;
  } catch (e) {
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }
}
/* Monday = 0 … Sunday = 6 (1970-01-01, day 0, was a Thursday). */
export const weekdayMon0 = s => ((dayNum(s) + 3) % 7 + 7) % 7;
export const weekStart = s => addDays(s, -weekdayMon0(s));
export const weekEnd = s => addDays(s, 6 - weekdayMon0(s));

/* ---------- Intervals and due dates ---------- */

export function normEvery(e) {
  if (e && e.unit === 'season') { const month = Math.round(Number(e.month)); return { unit: 'season', month: month >= 1 && month <= 12 ? month : 10 }; }
  const unit = e && UNITS[e.unit] ? e.unit : 'month';
  const n = Math.max(1, Math.min(999, Math.round(Number(e && e.n) || 1)));
  return { unit, n };
}

/* Form validation: used by the add/edit form BEFORE normEvery, so a bad value is reported instead of silently swapped.
   Each returns { ok: true, value } or { ok: false, error }. */
export const MAX_INTERVAL = 999, MAX_MINUTES = 9999, MAX_COST = 1000000;
export function validateInterval(raw) {
  const t = String(raw ?? '').trim();
  if (!t) return { ok: false, error: `Enter a whole number from 1 to ${MAX_INTERVAL}.` };
  const n = Number(t.replace(',', '.'));
  if (!isFinite(n)) return { ok: false, error: `Enter a whole number from 1 to ${MAX_INTERVAL}.` };
  if (!Number.isInteger(n)) return { ok: false, error: 'Use a whole number, like 2.' };
  if (n < 1) return { ok: false, error: 'Must be at least 1.' };
  if (n > MAX_INTERVAL) return { ok: false, error: `Must be ${MAX_INTERVAL} or less.` };
  return { ok: true, value: n };
}
export function validateMinutes(raw) {
  const t = String(raw ?? '').trim();
  if (!t) return { ok: true, value: null };
  const n = Number(t.replace(',', '.'));
  if (!isFinite(n)) return { ok: false, error: 'Enter whole minutes, like 30.' };
  if (!Number.isInteger(n)) return { ok: false, error: 'Use whole minutes, like 30.' };
  if (n < 1) return { ok: false, error: 'Must be at least 1, or leave empty.' };
  if (n > MAX_MINUTES) return { ok: false, error: `Must be ${MAX_MINUTES} or less.` };
  return { ok: true, value: n };
}
export function validateCost(raw) {
  const t = String(raw ?? '').trim();
  if (!t) return { ok: true, value: null };
  const n = parseNum(t);
  if (n == null) return { ok: false, error: 'Enter an amount like 12,50.' };
  if (n < 0) return { ok: false, error: "Can't be negative." };
  if (n > MAX_COST) return { ok: false, error: `Must be ${MAX_COST.toLocaleString('en-GB')} or less.` };
  if (Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) return { ok: false, error: 'Use at most 2 decimals.' };
  return { ok: true, value: n };
}

export function everyLabel(e) {
  e = normEvery(e);
  if (e.unit === 'season') return `Every ${MONTHS[e.month - 1]}`;
  if (e.n === 1) return { day: 'Every day', week: 'Every week', month: 'Every month', year: 'Every year' }[e.unit];
  if (e.unit === 'month' && e.n === 12) return 'Every year';
  return `Every ${e.n} ${UNITS[e.unit][1]}`;
}

/* The 1st of `month` in the first year whose window (SEASON_EARLY_MONTHS before) opens after `last`. */
export function seasonDueAfter(last, month) {
  for (let Y = parseISO(last).y - 1; ; Y++) {
    const due = `${Y}-${pad(month)}-01`;
    if (dayNum(addMonths(due, -SEASON_EARLY_MONTHS)) > dayNum(last)) return due;
  }
}
/* For a seasonal task never done: the first occurrence whose month has not ended by `start`. */
export function seasonDueFrom(start, month) {
  for (let Y = parseISO(start).y; ; Y++) {
    const due = `${Y}-${pad(month)}-01`;
    if (dayNum(endOfMonth(due)) >= dayNum(start)) return due;
  }
}

export function dueFromLast(every, last) {
  const e = normEvery(every);
  switch (e.unit) {
    case 'day': return addDays(last, e.n);
    case 'week': return addDays(last, 7 * e.n);
    case 'month': return addMonths(last, e.n);
    case 'year': return addMonths(last, 12 * e.n);
    default: return seasonDueAfter(last, e.month);
  }
}

/* Where a task stands: due (when it becomes due), deadline (after which it is overdue),
   and the start of the current interval (for the progress ring). */
export function schedule(task) {
  const e = normEvery(task.every);
  const from = task.last || task.start;
  let due;
  if (task.last) due = dueFromLast(e, task.last);
  else due = e.unit === 'season' ? seasonDueFrom(task.start, e.month) : task.start;
  let deadline = e.unit === 'season' ? endOfMonth(due) : due;
  if (task.snooze && isValidISO(task.snooze) && task.snooze > due) {
    due = task.snooze;
    if (task.snooze > deadline) deadline = task.snooze;
  }
  return { due, deadline, from };
}

export function status(task, today) {
  const { due, deadline, from } = schedule(task);
  const toDue = daysBetween(today, due), toDeadline = daysBetween(today, deadline);
  let bucket;
  if (toDeadline < 0) bucket = 'overdue';
  else if (dayNum(due) <= dayNum(weekEnd(today))) bucket = 'week';
  else if (toDue <= SOON_DAYS) bucket = 'soon';
  else bucket = 'later';
  const total = daysBetween(from, due);
  const progress = bucket === 'overdue' || toDue <= 0 ? 1 : total <= 0 ? 1 : Math.min(1, Math.max(0, daysBetween(from, today) / total));
  return { due, deadline, from, bucket, toDue, toDeadline, progress, inSeason: due !== deadline && toDue <= 0 && toDeadline >= 0 };
}

export function dueLabel(st) {
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (st.bucket === 'overdue') return `${plural(-st.toDeadline, 'day')} overdue`;
  if (st.inSeason) return st.toDeadline === 0 ? 'Due today (last day)' : `Due now · ${plural(st.toDeadline, 'day')} left`;
  const d = st.toDue;
  if (d <= 0) return 'Due today';
  if (d === 1) return 'Due tomorrow';
  if (d <= 45) return `Due in ${d} days`;
  if (d <= 90) return `Due in ${Math.round(d / 7)} weeks`;
  const months = Math.round(d / 30.44);
  return months >= 24 && months % 12 === 0 ? `Due in ${months / 12} years` : `Due in ${plural(months, 'month')}`;
}

/* Snooze from the later of today and the current due date. */
export function snoozeDate(task, days, today) {
  const { due } = schedule(task);
  return addDays(maxISO(today, due), days);
}

export const BUCKETS = [
  ['overdue', 'Overdue'],
  ['week', 'Due this week'],
  ['soon', 'Coming up'],
  ['later', 'Later'],
];

export function bucketize(tasks, today, filter = {}) {
  const out = { overdue: [], week: [], soon: [], later: [] };
  for (const t of tasks) {
    if (filter.area && t.area !== filter.area) continue;
    if (filter.who && (t.who || '').trim().toLowerCase() !== filter.who.toLowerCase()) continue;
    const st = status(t, today);
    out[st.bucket].push({ task: t, st });
  }
  const by = (a, b) => (a.st.deadline < b.st.deadline ? -1 : a.st.deadline > b.st.deadline ? 1 : a.task.name.localeCompare(b.task.name));
  for (const k in out) out[k].sort(by);
  return out;
}

/* ---------- Mutations (operate on the data object) ---------- */

export const newId = () => (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

export function emptyData() {
  return { version: 1, areas: [...DEFAULT_AREAS], tasks: [], history: [], settings: { lastBackup: 0, notify: false, lastNotified: '' } };
}

export function makeTask(fields, today) {
  return normTask({ id: newId(), created: Date.now(), start: today, ...fields });
}

export function markDone(data, taskId, { date, note = '', cost = null, who = '' }) {
  const t = data.tasks.find(x => x.id === taskId);
  if (!t || !isValidISO(date)) return null;
  const entry = { id: newId(), taskId, name: t.name, area: t.area, date, note: String(note || '').trim(), cost: typeof cost === 'number' && isFinite(cost) && cost >= 0 ? cost : null, who: String(who || t.who || '').trim() };
  data.history.push(entry);
  t.last = maxISO(t.last, date);
  t.snooze = '';
  return entry;
}

export function deleteHistory(data, entryId) {
  const i = data.history.findIndex(h => h.id === entryId);
  if (i < 0) return;
  const [entry] = data.history.splice(i, 1);
  const t = data.tasks.find(x => x.id === entry.taskId);
  if (t) recomputeLast(data, t);
}

/* Last done = the later of the date typed on the task (lastSet) and its history. */
export function recomputeLast(data, t) {
  t.last = maxISO(t.lastSet, ...data.history.filter(h => h.taskId === t.id).map(h => h.date));
}

export function deleteTask(data, taskId) {
  data.tasks = data.tasks.filter(t => t.id !== taskId);
  // History stays (it carries the task name), so stats and spending keep their past.
}

export const people = tasks => [...new Map(tasks.map(t => (t.who || '').trim()).filter(Boolean).map(w => [w.toLowerCase(), w])).values()].sort((a, b) => a.localeCompare(b));

/* ---------- Stats ---------- */

export function stats(data, today) {
  const ym = today.slice(0, 7), y = today.slice(0, 4);
  const sum = list => list.reduce((s, h) => s + (h.cost || 0), 0);
  const month = data.history.filter(h => h.date.slice(0, 7) === ym);
  const year = data.history.filter(h => h.date.slice(0, 4) === y);
  const byArea = new Map();
  for (const h of year) { const a = byArea.get(h.area) || { area: h.area, count: 0, cost: 0 }; a.count++; a.cost += h.cost || 0; byArea.set(h.area, a); }
  return {
    monthCount: month.length, monthCost: sum(month),
    yearCount: year.length, yearCost: sum(year),
    totalCount: data.history.length, totalCost: sum(data.history),
    byArea: [...byArea.values()].sort((a, b) => b.count - a.count || a.area.localeCompare(b.area)),
    history: [...data.history].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
  };
}

/* ---------- Formatting (pt-PT dates and money, English words) ---------- */

export function fmtDate(iso) { if (!isValidISO(iso)) return '–'; const { y, m, d } = parseISO(iso); return `${pad(d)}/${pad(m)}/${y}`; }
export function fmtDateShort(iso) { if (!isValidISO(iso)) return '–'; const { m, d } = parseISO(iso); return `${pad(d)}/${pad(m)}`; }
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const fmtWeekday = iso => WD[weekdayMon0(iso)];
export function money(n) {
  try { return new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(n || 0); }
  catch (e) { return `${(n || 0).toFixed(2)} €`; }
}
export function fmtMinutes(min) {
  min = Math.round(Number(min) || 0);
  if (min <= 0) return '';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
/* pt-PT or plain number input: "12,50", "1 234,5", "12.5" */
export function parseNum(s) {
  if (typeof s === 'number') return isFinite(s) ? s : null;
  let t = String(s ?? '').trim().replace(/[\s\u00a0€]/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  return isFinite(n) ? n : null;
}
export const numField = n => (n == null || n === '' ? '' : String(n).replace('.', ','));

/* ---------- Validation / normalisation ---------- */

const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const numOrNull = v => { const n = parseNum(v); return n == null || n < 0 ? null : n; };

export function normTask(t) {
  return {
    id: str(t.id, 80) || newId(),
    name: str(t.name, 120) || 'Untitled job',
    area: str(t.area, 60) || 'Whole house',
    every: normEvery(t.every),
    start: isValidISO(t.start) ? t.start : todayISO(),
    last: isValidISO(t.last) ? t.last : '',
    lastSet: isValidISO(t.lastSet) ? t.lastSet : t.lastSet === '' ? '' : isValidISO(t.last) ? t.last : '',
    snooze: isValidISO(t.snooze) ? t.snooze : '',
    notes: str(t.notes, 2000),
    link: /^https?:\/\//i.test(str(t.link, 500)) ? str(t.link, 500) : '',
    cost: numOrNull(t.cost),
    minutes: numOrNull(t.minutes),
    who: str(t.who, 60),
    template: str(t.template, 60),
    created: Number(t.created) || Date.now(),
  };
}

function normEntry(h) {
  if (!h || !isValidISO(h.date) || !str(h.taskId, 80)) return null;
  return { id: str(h.id, 80) || newId(), taskId: str(h.taskId, 80), name: str(h.name, 120), area: str(h.area, 60), date: h.date, note: str(h.note, 1000), cost: numOrNull(h.cost), who: str(h.who, 60) };
}

export function normData(d) {
  const base = emptyData();
  if (!d || typeof d !== 'object') return base;
  const tasks = Array.isArray(d.tasks) ? d.tasks.filter(t => t && typeof t === 'object').map(normTask) : [];
  const history = Array.isArray(d.history) ? d.history.map(normEntry).filter(Boolean) : [];
  const areas = Array.isArray(d.areas) ? [...new Set(d.areas.map(a => str(a, 60)).filter(Boolean))] : [...DEFAULT_AREAS];
  for (const t of tasks) if (!areas.includes(t.area)) areas.push(t.area);
  const s = d.settings || {};
  return { version: 1, areas, tasks, history, settings: { lastBackup: Number(s.lastBackup) || 0, notify: !!s.notify, lastNotified: isValidISO(s.lastNotified) ? s.lastNotified : '' } };
}

/* ---------- Backup ---------- */

/* The backup as a plain object with nothing time-dependent in it: the manual backup file and the Drive copy share this one format.
   Settings (backup reminder, notification permission) are per device and stay out of it. */
export function backupObject(data) {
  return { app: APP, version: 1, data: { areas: data.areas, tasks: data.tasks, history: data.history } };
}

export function toBackup(data, now = new Date()) {
  const { app, version, data: body } = backupObject(data);
  return JSON.stringify({ app, version, exported: now.toISOString(), data: body }, null, 2);
}

export function parseBackup(text) {
  let obj;
  try { obj = JSON.parse(text); } catch (e) { return { ok: false, error: "This file isn't valid JSON." }; }
  if (!obj || obj.app !== APP || !obj.data || !Array.isArray(obj.data.tasks)) return { ok: false, error: "This doesn't look like a Home Maintenance backup." };
  return { ok: true, data: normData(obj.data), exported: obj.exported || '' };
}

export function previewImport(cur, inc) {
  const ids = new Set(cur.tasks.map(t => t.id)), hids = new Set(cur.history.map(h => h.id));
  return {
    tasks: inc.tasks.length, history: inc.history.length,
    newTasks: inc.tasks.filter(t => !ids.has(t.id)).length,
    updatedTasks: inc.tasks.filter(t => ids.has(t.id)).length,
    newHistory: inc.history.filter(h => !hids.has(h.id)).length,
  };
}

export function mergeData(cur, inc) {
  const out = normData(cur);
  const tasks = new Map(out.tasks.map(t => [t.id, t]));
  for (const t of inc.tasks) {
    const mine = tasks.get(t.id);
    tasks.set(t.id, mine ? { ...t, last: maxISO(mine.last, t.last) } : t);
  }
  const hist = new Map(out.history.map(h => [h.id, h]));
  for (const h of inc.history) if (!hist.has(h.id)) hist.set(h.id, h);
  out.tasks = [...tasks.values()];
  out.history = [...hist.values()];
  for (const t of out.history) {
    const task = tasks.get(t.taskId);
    if (task) task.last = maxISO(task.last, t.date);
  }
  out.areas = [...new Set([...out.areas, ...inc.areas])];
  return normData(out);
}

export function replaceData(cur, inc) {
  const out = normData(inc);
  out.settings = { ...cur.settings };
  return out;
}

/* ---------- iCalendar (.ics) ---------- */

function icsEscape(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }

/* Fold lines at 75 octets (RFC 5545 §3.1), never splitting a UTF-8 character. */
export function icsFold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = '', bytes = 0, limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > limit) { out.push(cur); cur = ''; bytes = 0; limit = 74; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const ymd = s => s.replace(/-/g, '');
const stamp = now => now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/* RRULE matching the interval, from a first occurrence on `start`. Month-end and 29 February stay on the
   month's last day instead of skipping months, like the app's own maths. */
export function rrule(every, start) {
  const e = normEvery(every);
  const iv = n => (n > 1 ? `;INTERVAL=${n}` : '');
  const { m, d } = parseISO(start);
  switch (e.unit) {
    case 'day': return `FREQ=DAILY${iv(e.n)}`;
    case 'week': return `FREQ=WEEKLY${iv(e.n)}`;
    case 'season': return `FREQ=YEARLY;BYMONTH=${e.month};BYMONTHDAY=1`;
    case 'year': return m === 2 && d === 29 ? `FREQ=YEARLY${iv(e.n)};BYMONTH=2;BYMONTHDAY=-1` : `FREQ=YEARLY${iv(e.n)}`;
    default: {
      const base = `FREQ=MONTHLY${iv(e.n)}`;
      if (d >= 31) return base + ';BYMONTHDAY=-1';
      if (d >= 29) { const days = []; for (let x = 28; x <= d; x++) days.push(x); return `${base};BYMONTHDAY=${days.join(',')};BYSETPOS=-1`; }
      return base;
    }
  }
}

export function taskEvent(task, today, now = new Date()) {
  const st = status(task, today);
  // An overdue job starts today, so the calendar shows it now rather than in the past. A seasonal rule only
  // allows the 1st of its month, so an overdue seasonal job starts next year and gets a one-off date today (RDATE).
  const seasonOverdue = task.every.unit === 'season' && st.bucket === 'overdue';
  const start = task.every.unit === 'season' ? (seasonOverdue ? addMonths(st.due.slice(0, 8) + '01', 12) : st.due) : maxISO(st.due, today);
  const desc = [
    `${everyLabel(task.every)} · ${task.area}`,
    task.who && `Who: ${task.who}`,
    task.minutes && `Time: about ${fmtMinutes(task.minutes)}`,
    task.cost != null && `Cost: about ${money(task.cost)}`,
    task.notes,
    task.link,
    'From Home Maintenance. Re-export after changes to keep your calendar in step.',
  ].filter(Boolean).join('\n');
  return [
    'BEGIN:VEVENT',
    `UID:${task.id}@${APP}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART;VALUE=DATE:${ymd(start)}`,
    `DTEND;VALUE=DATE:${ymd(addDays(start, 1))}`,
    `RRULE:${rrule(task.every, start)}`,
    ...(seasonOverdue ? [`RDATE;VALUE=DATE:${ymd(today)}`] : []),
    `SUMMARY:${icsEscape(task.name)}`,
    `DESCRIPTION:${icsEscape(desc)}`,
    `CATEGORIES:${icsEscape(task.area)}`,
    ...(task.link ? [`URL:${task.link}`] : []),
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(task.name)}`,
    'TRIGGER;RELATED=START:PT9H', // 09:00 on the day (all-day events start at 00:00)
    'END:VALARM',
    'END:VEVENT',
  ];
}

export function toICS(tasks, today, now = new Date()) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//afonsobranco//Home Maintenance//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Home maintenance'];
  for (const t of tasks) lines.push(...taskEvent(t, today, now));
  lines.push('END:VCALENDAR');
  return lines.map(icsFold).join('\r\n') + '\r\n';
}

/* ---------- Starter templates ---------- */

const GAS = "Gas appliance: follow your installer's or supplier's recommendation for how often to service it.";
export const TEMPLATES = [
  { key: 'ac-filter', name: 'Clean AC filters', area: 'Living room', every: { unit: 'month', n: 3 }, minutes: 20, notes: 'Rinse the indoor unit filters in lukewarm water and let them dry fully.' },
  { key: 'ac-service', name: 'Service the air conditioning', area: 'Whole house', every: { unit: 'season', month: 5 }, minutes: 60, notes: 'Before summer: outdoor unit clean, drain and gas check by a technician.' },
  { key: 'coffee', name: 'Descale the coffee machine', area: 'Kitchen', every: { unit: 'month', n: 2 }, minutes: 15, notes: 'Use the descaler the manufacturer recommends; run two rinse cycles after.' },
  { key: 'kettle', name: 'Descale the kettle', area: 'Kitchen', every: { unit: 'month', n: 2 }, minutes: 10, notes: 'Half water, half white vinegar (or citric acid), boil, leave 30 min, rinse.' },
  { key: 'dishwasher', name: 'Clean the dishwasher filter', area: 'Kitchen', every: { unit: 'month', n: 1 }, minutes: 10 },
  { key: 'washer', name: 'Washing machine: drum clean and door seal', area: 'Kitchen', every: { unit: 'month', n: 1 }, minutes: 15, notes: 'Empty hot cycle (60–90 °C); wipe the door seal and detergent drawer; check the pump filter.' },
  { key: 'fridge-coils', name: 'Vacuum the fridge coils', area: 'Kitchen', every: { unit: 'year', n: 1 }, minutes: 20, notes: 'Unplug first. Dusty coils make the fridge work harder.' },
  { key: 'fridge', name: 'Clean the fridge and check door seals', area: 'Kitchen', every: { unit: 'month', n: 3 }, minutes: 30 },
  { key: 'freezer', name: 'Defrost the freezer', area: 'Kitchen', every: { unit: 'year', n: 1 }, minutes: 90 },
  { key: 'hood', name: 'Degrease the extractor-hood filter', area: 'Kitchen', every: { unit: 'month', n: 1 }, minutes: 15, notes: 'Metal filters can go in the dishwasher. Charcoal filters are replaced, usually every 3–6 months.' },
  { key: 'oven', name: 'Deep-clean the oven', area: 'Kitchen', every: { unit: 'month', n: 3 }, minutes: 60 },
  { key: 'water-filter', name: 'Change the water filter cartridge', area: 'Kitchen', every: { unit: 'month', n: 2 }, minutes: 5, notes: "Check the cartridge maker's interval: jug filters are often 4 weeks, under-sink ones 6–12 months." },
  { key: 'boiler', name: 'Service the boiler / esquentador', area: 'Whole house', every: { unit: 'year', n: 1 }, minutes: 60, notes: GAS },
  { key: 'smoke-test', name: 'Test smoke and CO alarms', area: 'Whole house', every: { unit: 'month', n: 1 }, minutes: 5, notes: 'Press the test button on each alarm.' },
  { key: 'smoke-battery', name: 'Replace smoke/CO alarm batteries', area: 'Whole house', every: { unit: 'year', n: 1 }, minutes: 15, notes: 'Sealed 10-year alarms: replace the whole unit by its end-of-life date instead.' },
  { key: 'rcd', name: 'Test the RCD (diferencial) button', area: 'Whole house', every: { unit: 'month', n: 6 }, minutes: 5, notes: 'Press the T button on the switchboard; it should trip. Switch it back on.' },
  { key: 'radiators', name: 'Bleed the radiators', area: 'Whole house', every: { unit: 'season', month: 10 }, minutes: 30, notes: 'Before the heating season, with the heating off and cool.' },
  { key: 'window-seals', name: 'Check window seals and silicone', area: 'Whole house', every: { unit: 'season', month: 9 }, minutes: 30, notes: 'Look for gaps, mould or cracked silicone before the rainy season.' },
  { key: 'dehumidifier', name: 'Clean the dehumidifier filter', area: 'Whole house', every: { unit: 'week', n: 2 }, minutes: 5 },
  { key: 'robot', name: 'Clean the robot vacuum brushes and filter', area: 'Whole house', every: { unit: 'week', n: 2 }, minutes: 10 },
  { key: 'shower-heads', name: 'Descale shower heads and taps', area: 'Bathroom', every: { unit: 'month', n: 3 }, minutes: 20, notes: 'Soak in white vinegar for an hour, then rinse.' },
  { key: 'drains', name: 'Clean the drains', area: 'Bathroom', every: { unit: 'month', n: 3 }, minutes: 15, notes: 'Remove hair from the traps; boiling water and bicarbonate help.' },
  { key: 'bath-fan', name: 'Clean the bathroom extractor fan', area: 'Bathroom', every: { unit: 'month', n: 6 }, minutes: 15 },
  { key: 'grout', name: 'Re-seal grout and silicone', area: 'Bathroom', every: { unit: 'year', n: 2 }, minutes: 120 },
  { key: 'mattress', name: 'Rotate the mattress', area: 'Bedroom', every: { unit: 'month', n: 3 }, minutes: 10 },
  { key: 'pillows', name: 'Wash pillows and duvet', area: 'Bedroom', every: { unit: 'month', n: 6 }, minutes: 20 },
  { key: 'gutters', name: 'Clear the gutters', area: 'Outdoor', every: { unit: 'season', month: 10 }, minutes: 60, notes: 'After the leaves fall and before the winter rain.' },
  { key: 'shutters', name: 'Clean windows and shutters (estores)', area: 'Outdoor', every: { unit: 'month', n: 6 }, minutes: 90 },
  { key: 'irrigation', name: 'Check garden hoses and irrigation', area: 'Outdoor', every: { unit: 'season', month: 4 }, minutes: 30 },
  { key: 'chimney', name: 'Sweep the chimney', area: 'Living room', every: { unit: 'season', month: 9 }, minutes: 90, notes: 'Have it swept before the first fire of the season.' },
];

/* Templates to tasks. `mode` 'today' starts the clock today; 'now' makes them due straight away. */
export function tasksFromTemplates(keys, mode, today) {
  return TEMPLATES.filter(t => keys.includes(t.key)).map(tp => makeTask({
    name: tp.name, area: tp.area, every: tp.every, notes: tp.notes || '', minutes: tp.minutes ?? null, template: tp.key,
    last: mode === 'today' ? today : '', lastSet: mode === 'today' ? today : '',
  }, today));
}
