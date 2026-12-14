import assert from 'node:assert/strict';
import * as C from '../core.js';

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (e) { failed++; console.error(`✗ ${name}\n  ${e.message}`); }
}
const task = (every, last = '', extra = {}) => C.normTask({ id: 't1', name: 'Job', area: 'Kitchen', every, last, start: '2026-01-01', ...extra });
const due = (every, last) => C.schedule(task(every, last)).due;

/* ---------- next-due maths ---------- */
test('days', () => { assert.equal(due({ unit: 'day', n: 10 }, '2026-12-25'), '2027-01-04'); });
test('weeks', () => { assert.equal(due({ unit: 'week', n: 2 }, '2026-12-28'), '2027-01-11'); });
test('months', () => { assert.equal(due({ unit: 'month', n: 3 }, '2026-11-15'), '2027-02-15'); });
test('years', () => { assert.equal(due({ unit: 'year', n: 2 }, '2026-06-10'), '2028-06-10'); });
test('month-end: 31 Jan + 1 month = 28 Feb (2027) / 29 Feb (2028)', () => {
  assert.equal(due({ unit: 'month', n: 1 }, '2027-01-31'), '2027-02-28');
  assert.equal(due({ unit: 'month', n: 1 }, '2028-01-31'), '2028-02-29');
  assert.equal(due({ unit: 'month', n: 1 }, '2026-03-31'), '2026-04-30');
  assert.equal(due({ unit: 'month', n: 1 }, '2026-12-31'), '2027-01-31');
});
test('leap day: 29 Feb + 1 year = 28 Feb; + 4 years = 29 Feb', () => {
  assert.equal(due({ unit: 'year', n: 1 }, '2028-02-29'), '2029-02-28');
  assert.equal(due({ unit: 'year', n: 4 }, '2028-02-29'), '2032-02-29');
  assert.equal(due({ unit: 'day', n: 1 }, '2028-02-28'), '2028-02-29');
});
test('every October: done in October -> next October', () => {
  assert.equal(due({ unit: 'season', month: 10 }, '2026-10-15'), '2027-10-01');
  assert.equal(due({ unit: 'season', month: 10 }, '2026-10-31'), '2027-10-01');
});
test('every October: done up to 2 months early counts for that year', () => {
  assert.equal(due({ unit: 'season', month: 10 }, '2026-08-05'), '2027-10-01');
  assert.equal(due({ unit: 'season', month: 10 }, '2026-07-31'), '2026-10-01');
  assert.equal(due({ unit: 'season', month: 10 }, '2026-05-01'), '2026-10-01');
});
test('every October: never done', () => {
  assert.equal(C.schedule(task({ unit: 'season', month: 10 }, '', { start: '2026-10-20' })).due, '2026-10-01');
  assert.equal(C.schedule(task({ unit: 'season', month: 10 }, '', { start: '2026-11-01' })).due, '2027-10-01');
  assert.equal(C.schedule(task({ unit: 'season', month: 1 }, '', { start: '2026-12-04' })).due, '2027-01-01');
});
test('every October: status in season, then overdue after 31 Oct', () => {
  const t = task({ unit: 'season', month: 10 }, '2025-10-10');
  let st = C.status(t, '2026-10-20');
  assert.equal(st.bucket, 'week'); assert.equal(st.inSeason, true); assert.equal(C.dueLabel(st), 'Due now · 11 days left');
  st = C.status(t, '2026-11-03');
  assert.equal(st.bucket, 'overdue'); assert.equal(C.dueLabel(st), '3 days overdue');
  st = C.status(t, '2026-09-10');
  assert.equal(st.bucket, 'soon'); assert.equal(C.dueLabel(st), 'Due in 21 days');
});
test('never-done interval task is due on its start date', () => {
  const st = C.status(task({ unit: 'month', n: 1 }, '', { start: '2026-12-04' }), '2026-12-04');
  assert.equal(st.due, '2026-12-04'); assert.equal(C.dueLabel(st), 'Due today'); assert.equal(st.bucket, 'week');
});

/* ---------- snooze ---------- */
test('snooze an overdue job: from today', () => {
  const t = task({ unit: 'month', n: 1 }, '2026-10-01'); // due 1 Nov
  assert.equal(C.snoozeDate(t, 3, '2026-12-04'), '2026-12-07');
  t.snooze = '2026-12-07';
  const st = C.status(t, '2026-12-04');
  assert.equal(st.due, '2026-12-07'); assert.equal(st.bucket, 'soon'); assert.equal(C.dueLabel(st), 'Due in 3 days'); // Mon = next week
});
test('snooze a job not yet due: from its due date; snooze again stacks', () => {
  const t = task({ unit: 'month', n: 1 }, '2026-11-20'); // due 20 Dec
  assert.equal(C.snoozeDate(t, 7, '2026-12-04'), '2026-12-27');
  t.snooze = '2026-12-27';
  assert.equal(C.snoozeDate(t, 3, '2026-12-04'), '2026-12-30');
});
test('an old snooze earlier than due is ignored; marking done clears it', () => {
  const t = task({ unit: 'month', n: 1 }, '2026-11-20', { snooze: '2026-12-01' });
  assert.equal(C.schedule(t).due, '2026-12-20');
  const d = { ...C.emptyData(), tasks: [t] };
  t.snooze = '2027-01-10';
  C.markDone(d, 't1', { date: '2026-12-04' });
  assert.equal(t.snooze, ''); assert.equal(C.schedule(t).due, '2027-01-04');
});
test('snoozing a seasonal job past the month end moves the deadline', () => {
  const t = task({ unit: 'season', month: 10 }, '2025-10-10', { snooze: '2026-11-05' });
  const st = C.status(t, '2026-11-02');
  assert.equal(st.deadline, '2026-11-05'); assert.notEqual(st.bucket, 'overdue');
});

/* ---------- buckets and week boundaries (Europe/Lisbon, Monday-first) ---------- */
test('week start/end Monday to Sunday', () => {
  assert.equal(C.weekStart('2026-12-04'), '2026-11-30'); // Friday
  assert.equal(C.weekEnd('2026-12-04'), '2026-12-06');
  assert.equal(C.weekStart('2026-12-06'), '2026-11-30'); // Sunday
  assert.equal(C.weekStart('2026-12-07'), '2026-12-07'); // Monday
});
test('bucketing around the week boundary', () => {
  const t = task({ unit: 'day', n: 7 }, '2026-11-30'); // due Mon 7 Dec
  assert.equal(C.status(t, '2026-12-05').bucket, 'soon');  // Saturday: next week
  assert.equal(C.status(t, '2026-12-06').bucket, 'soon');  // Sunday: still next week
  assert.equal(C.status(t, '2026-12-07').bucket, 'week');  // Monday: due today
  assert.equal(C.status(t, '2026-12-08').bucket, 'overdue');
  assert.equal(C.dueLabel(C.status(t, '2026-12-08')), '1 day overdue');
  const t2 = task({ unit: 'day', n: 6 }, '2026-11-30'); // due Sun 6 Dec
  assert.equal(C.status(t2, '2026-11-30').bucket, 'week');
  assert.equal(C.status(t2, '2026-11-29').bucket, 'soon');
});
test('coming up = within 30 days; later after', () => {
  const t = task({ unit: 'day', n: 40 }, '2026-12-04'); // due 13 Jan
  assert.equal(C.status(t, '2026-12-04').bucket, 'later');
  assert.equal(C.status(t, '2026-12-14').bucket, 'soon');
});
test('Lisbon today: DST start (Sun 29 Mar 2026) – 23:30 UTC Sunday is Monday in Lisbon, new week', () => {
  assert.equal(C.todayISO(new Date('2026-03-28T23:30:00Z'), 'Europe/Lisbon'), '2026-03-28'); // WET, Sat
  assert.equal(C.todayISO(new Date('2026-03-29T22:59:00Z'), 'Europe/Lisbon'), '2026-03-29'); // WEST 23:59 Sun
  const mon = C.todayISO(new Date('2026-03-29T23:30:00Z'), 'Europe/Lisbon');
  assert.equal(mon, '2026-03-30');
  assert.equal(C.weekStart(mon), '2026-03-30');
  const t = task({ unit: 'day', n: 1 }, '2026-03-29'); // due Mon 30 Mar
  assert.equal(C.status(t, C.todayISO(new Date('2026-03-29T22:30:00Z'), 'Europe/Lisbon')).bucket, 'soon');
  assert.equal(C.status(t, mon).bucket, 'week');
});
test('Lisbon today: DST end (Sun 25 Oct 2026) – the long day stays Sunday', () => {
  assert.equal(C.todayISO(new Date('2026-10-24T23:30:00Z'), 'Europe/Lisbon'), '2026-10-25'); // WEST 00:30 Sun
  assert.equal(C.todayISO(new Date('2026-10-25T23:30:00Z'), 'Europe/Lisbon'), '2026-10-25'); // WET 23:30 Sun
  assert.equal(C.todayISO(new Date('2026-10-26T00:00:00Z'), 'Europe/Lisbon'), '2026-10-26');
  assert.equal(C.daysBetween('2026-10-24', '2026-10-26'), 2);
  assert.equal(C.daysBetween('2026-03-28', '2026-03-30'), 2);
  assert.equal(C.addDays('2026-10-25', 1), '2026-10-26');
});
test('progress through the interval', () => {
  const t = task({ unit: 'day', n: 10 }, '2026-12-01');
  assert.equal(C.status(t, '2026-12-01').progress, 0);
  assert.equal(C.status(t, '2026-12-06').progress, 0.5);
  assert.equal(C.status(t, '2026-12-15').progress, 1);
});
test('labels', () => {
  const t = task({ unit: 'year', n: 1 }, '2026-12-04');
  assert.equal(C.dueLabel(C.status(t, '2026-12-04')), 'Due in 12 months');
  assert.equal(C.dueLabel(C.status(t, '2027-11-04')), 'Due in 30 days');
  assert.equal(C.dueLabel(C.status(t, '2027-12-03')), 'Due tomorrow');
  assert.equal(C.dueLabel(C.status(task({ unit: 'day', n: 60 }, '2026-12-04'), '2026-12-04')), 'Due in 9 weeks');
});
test('filters by area and person', () => {
  const a = task({ unit: 'day', n: 1 }, '2026-12-01', { id: 'a', area: 'Kitchen', who: 'Ana' });
  const b = task({ unit: 'day', n: 1 }, '2026-12-01', { id: 'b', area: 'Bathroom', who: 'Rui' });
  const c = task({ unit: 'day', n: 1 }, '2026-12-01', { id: 'c', area: 'Kitchen' });
  const count = f => Object.values(C.bucketize([a, b, c], '2026-12-04', f)).flat().length;
  assert.equal(count({}), 3); assert.equal(count({ area: 'Kitchen' }), 2); assert.equal(count({ who: 'ana' }), 1); assert.equal(count({ area: 'Kitchen', who: 'Rui' }), 0);
  assert.deepEqual(C.people([a, b, c, { who: 'ana ' }]), ['ana', 'Rui']);
});

/* ---------- mark done / history ---------- */
test('mark done, backdated entry does not move last back, delete restores', () => {
  const d = { ...C.emptyData(), tasks: [task({ unit: 'month', n: 1 }, '2026-10-01')] };
  const e1 = C.markDone(d, 't1', { date: '2026-12-04', note: 'All good', cost: '12,5' });
  assert.equal(e1.cost, null); // markDone takes numbers; the UI parses
  assert.equal(e1.note, 'All good');
  const e2 = C.markDone(d, 't1', { date: '2026-11-20', cost: 8 });
  assert.equal(d.tasks[0].last, '2026-12-04');
  assert.equal(d.history.length, 2);
  C.deleteHistory(d, e1.id);
  assert.equal(d.tasks[0].last, '2026-11-20');
  C.deleteHistory(d, e2.id);
  assert.equal(d.tasks[0].last, '2026-10-01');
  assert.equal(C.markDone(d, 'nope', { date: '2026-12-04' }), null);
  assert.equal(C.markDone(d, 't1', { date: '2026-02-30' }), null);
});
test('stats: month, year, totals', () => {
  const d = { ...C.emptyData(), tasks: [task({ unit: 'month', n: 1 })] };
  C.markDone(d, 't1', { date: '2026-12-02', cost: 10 });
  C.markDone(d, 't1', { date: '2026-06-02', cost: 5.5 });
  C.markDone(d, 't1', { date: '2025-06-02', cost: 100 });
  const s = C.stats(d, '2026-12-04');
  assert.deepEqual([s.monthCount, s.monthCost, s.yearCount, s.yearCost, s.totalCount, s.totalCost], [1, 10, 2, 15.5, 3, 115.5]);
  assert.equal(s.history[0].date, '2026-12-02');
});

/* ---------- formatting ---------- */
test('pt-PT formatting and parsing', () => {
  assert.equal(C.fmtDate('2026-12-04'), '04/12/2026');
  assert.match(C.money(1234.5), /1\s?234,50\s€/);
  assert.equal(C.parseNum('1 234,50'), 1234.5); assert.equal(C.parseNum('12.5'), 12.5); assert.equal(C.parseNum(''), null); assert.equal(C.parseNum('abc'), null);
  assert.equal(C.fmtMinutes(90), '1 h 30 min'); assert.equal(C.fmtMinutes(45), '45 min'); assert.equal(C.fmtMinutes(120), '2 h');
  assert.equal(C.everyLabel({ unit: 'week', n: 2 }), 'Every 2 weeks'); assert.equal(C.everyLabel({ unit: 'season', month: 10 }), 'Every October'); assert.equal(C.everyLabel({ unit: 'month', n: 1 }), 'Every month');
});

/* ---------- .ics ---------- */
const NOW = new Date('2026-12-04T10:00:00Z');
const ev = (every, last, today = '2026-12-04', extra = {}) => C.toICS([task(every, last, extra)], today, NOW);
test('ics structure: VCALENDAR, VEVENT, RRULE, VALARM, CRLF, stable UID', () => {
  const ics = ev({ unit: 'day', n: 10 }, '2026-12-01', '2026-12-04', { notes: 'Use gloves; and goggles, please', link: 'https://example.com/how' });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(ics), 'all line breaks are CRLF');
  for (const s of ['BEGIN:VEVENT', 'END:VEVENT', 'UID:t1@home-maintenance', 'DTSTART;VALUE=DATE:20261211', 'DTEND;VALUE=DATE:20261212', 'RRULE:FREQ=DAILY;INTERVAL=10', 'SUMMARY:Job', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER;RELATED=START:PT9H', 'END:VALARM', 'URL:https://example.com/how'])
    assert.ok(ics.includes(s + '\r\n'), s);
  assert.ok(ics.replace(/\r\n /g, '').includes('Use gloves\\; and goggles\\, please'));
  assert.ok(ics.split('\r\n').every(l => new TextEncoder().encode(l).length <= 75), 'folded at 75 octets');
});
test('ics RRULE per interval type', () => {
  const r = (every, last, today) => ev(every, last, today).match(/RRULE:(.*)\r\n/)[1];
  assert.equal(r({ unit: 'day', n: 1 }, '2026-12-04'), 'FREQ=DAILY');
  assert.equal(r({ unit: 'week', n: 2 }, '2026-12-04'), 'FREQ=WEEKLY;INTERVAL=2');
  assert.equal(r({ unit: 'week', n: 1 }, '2026-12-04'), 'FREQ=WEEKLY');
  assert.equal(r({ unit: 'month', n: 3 }, '2026-12-04'), 'FREQ=MONTHLY;INTERVAL=3');
  assert.equal(r({ unit: 'month', n: 1 }, '2026-12-31', '2026-12-31'), 'FREQ=MONTHLY;BYMONTHDAY=-1'); // starts 31 Jan
  assert.equal(r({ unit: 'month', n: 1 }, '2026-12-30', '2026-12-30'), 'FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1');
  assert.equal(r({ unit: 'year', n: 1 }, '2026-12-04'), 'FREQ=YEARLY');
  assert.equal(r({ unit: 'year', n: 4 }, '2028-02-29', '2028-03-01'), 'FREQ=YEARLY;INTERVAL=4;BYMONTH=2;BYMONTHDAY=-1');
  assert.equal(r({ unit: 'season', month: 10 }, '2026-10-10'), 'FREQ=YEARLY;BYMONTH=10;BYMONTHDAY=1');
});
test('ics start dates: overdue starts today; seasonal starts on the 1st', () => {
  assert.ok(ev({ unit: 'month', n: 1 }, '2026-09-01').includes('DTSTART;VALUE=DATE:20261204'));
  assert.ok(ev({ unit: 'season', month: 10 }, '2026-10-10').includes('DTSTART;VALUE=DATE:20271001'));
  const over = ev({ unit: 'season', month: 10 }, '2025-10-10'); // overdue since 31 Oct 2026
  assert.ok(over.includes('DTSTART;VALUE=DATE:20271001\r\n') && over.includes('RDATE;VALUE=DATE:20261204\r\n'), 'rule stays on the 1st; one-off today');
  assert.ok(!ev({ unit: 'season', month: 10 }, '2026-10-10').includes('RDATE'));
});

/* ---------- templates / backup ---------- */
test('templates: ~25+, valid, gas wording, both start modes', () => {
  assert.ok(C.TEMPLATES.length >= 25);
  assert.equal(new Set(C.TEMPLATES.map(t => t.key)).size, C.TEMPLATES.length);
  for (const t of C.TEMPLATES) assert.ok(C.DEFAULT_AREAS.includes(t.area), t.name);
  assert.match(C.TEMPLATES.find(t => t.key === 'boiler').notes, /installer's or supplier's recommendation/);
  const a = C.tasksFromTemplates(['kettle', 'gutters'], 'today', '2026-12-04');
  assert.equal(a.length, 2); assert.equal(a[0].last, '2026-12-04');
  const b = C.tasksFromTemplates(['kettle'], 'now', '2026-12-04');
  assert.equal(b[0].last, ''); assert.equal(C.status(b[0], '2026-12-04').bucket, 'week');
});
test('backup round trip, merge and replace', () => {
  const d = { ...C.emptyData(), tasks: [task({ unit: 'month', n: 1 }, '2026-10-01')] };
  d.areas.push('Garage');
  C.markDone(d, 't1', { date: '2026-11-01', cost: 3 });
  const text = C.toBackup(d, NOW);
  const p = C.parseBackup(text);
  assert.ok(p.ok);
  assert.deepEqual(p.data.tasks, d.tasks); assert.deepEqual(p.data.history, d.history); assert.ok(p.data.areas.includes('Garage'));
  assert.equal(C.parseBackup('nope').ok, false);
  assert.equal(C.parseBackup('{"app":"garage","data":{"tasks":[]}}').ok, false);
  const other = { ...C.emptyData(), tasks: [task({ unit: 'week', n: 1 }, '', { id: 't2' })] };
  assert.deepEqual(C.previewImport(other, p.data), { tasks: 1, history: 1, newTasks: 1, updatedTasks: 0, newHistory: 1 });
  const merged = C.mergeData(other, p.data);
  assert.equal(merged.tasks.length, 2); assert.equal(merged.history.length, 1);
  assert.equal(C.mergeData(merged, p.data).history.length, 1, 'merging twice does not duplicate');
  const replaced = C.replaceData({ ...other, settings: { lastBackup: 5, notify: true, lastNotified: '' } }, p.data);
  assert.equal(replaced.tasks.length, 1); assert.equal(replaced.settings.lastBackup, 5);
});
test('normTask rejects bad values', () => {
  const t = C.normTask({ name: '  ', every: { unit: 'fortnight', n: -3 }, last: '2026-13-01', link: 'javascript:alert(1)', cost: '-4' });
  assert.equal(t.name, 'Untitled job'); assert.deepEqual(t.every, { unit: 'month', n: 1 }); assert.equal(t.last, ''); assert.equal(t.link, ''); assert.equal(t.cost, null);
});

/* ---------- Drive sync shares the manual backup's format and validator ---------- */
test('backupObject: no time-dependent fields; round-trips through parseBackup unchanged', () => {
  const d = C.emptyData();
  d.tasks = [C.makeTask({ name: 'Descale kettle', area: 'Kitchen', every: { unit: 'month', n: 3 } }, '2026-12-01')];
  C.markDone(d, d.tasks[0].id, { date: '2026-12-05', note: 'done', cost: 4.5 });
  const o = C.backupObject(d);
  assert.ok(!('exported' in o)); assert.ok(!('settings' in o.data));
  const res = C.parseBackup(JSON.stringify(o));
  assert.ok(res.ok);
  const back = C.replaceData(C.emptyData(), res.data);
  assert.deepEqual(C.backupObject(back), o, 'export → import → export is identical');
  const file = JSON.parse(C.toBackup(d, new Date('2026-12-09T10:00:00Z'))); delete file.exported;
  assert.deepEqual(file, JSON.parse(JSON.stringify(o)), 'manual backup file = Drive copy + export time');
});

/* ---------- form validation: bad values are rejected, never swapped ---------- */
test('validateInterval: 0, negative, fractions, empty and junk are rejected (0 used to become "Every month")', () => {
  for (const bad of ['0', '-3', '2.5', '', '  ', 'abc', '1000', '-0', '0.9']) {
    const r = C.validateInterval(bad);
    assert.equal(r.ok, false, `"${bad}" should be rejected`);
    assert.ok(r.error && r.error.length > 3);
  }
  assert.equal(C.validateInterval('1').value, 1);
  assert.equal(C.validateInterval(' 12 ').value, 12);
  assert.equal(C.validateInterval('999').value, 999);
  assert.equal(C.validateInterval('3.0').value, 3);
});
test('validateMinutes: empty is fine, 0 / negative / fractions / too big are rejected', () => {
  assert.deepEqual(C.validateMinutes(''), { ok: true, value: null });
  assert.equal(C.validateMinutes('45').value, 45);
  for (const bad of ['0', '-5', '1.5', 'x', '10000']) assert.equal(C.validateMinutes(bad).ok, false, bad);
});
test('validateCost: pt-PT and plain input accepted; negative, junk, >2 decimals, huge rejected', () => {
  assert.deepEqual(C.validateCost(''), { ok: true, value: null });
  assert.equal(C.validateCost('12,50').value, 12.5);
  assert.equal(C.validateCost('1 234,5').value, 1234.5);
  assert.equal(C.validateCost('0').value, 0);
  for (const bad of ['-1', 'abc', '1,234', '5000000']) assert.equal(C.validateCost(bad).ok, false, bad);
});

console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
