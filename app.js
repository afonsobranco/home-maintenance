import * as C from './core.js';

/* ---------- Storage (keys prefixed: the origin is shared with the hub and other tools) ---------- */
const K = { data: 'home-maintenance-data', theme: 'home-maintenance-theme', ui: 'home-maintenance-ui' };
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
};
function loadJSON(k, fallback) { try { const v = JSON.parse(store.get(k)); return v ?? fallback; } catch (e) { return fallback; } }

let data = C.normData(loadJSON(K.data, null));
let ui = { tab: 'home', area: '', who: '', bannerUntil: 0, ...loadJSON(K.ui, {}) };
let saveWarned = false;
function persist() {
  if (!store.set(K.data, JSON.stringify(data)) && !saveWarned) { saveWarned = true; toast("Couldn't save on this device (storage full or blocked). Export a backup."); }
}
/* Every normal save also tells Tuna Sync (Google Drive) that something changed. Pulls from Drive use persist(), so they never echo back. */
function save() {
  persist();
  try { window.TunaSync?.changed('home-maintenance'); } catch (e) { /* sync is optional */ }
}
const saveUI = () => store.set(K.ui, JSON.stringify({ area: ui.area, who: ui.who, bannerUntil: ui.bannerUntil }));
const today = () => C.todayISO();

/* ---------- Helpers ---------- */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (id, cls = 'i') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const plural = (n, w, ws = w + 's') => `${n} ${n === 1 ? w : ws}`;
const taskById = id => data.tasks.find(t => t.id === id);
function ring(p, cls = 'ring', size = 44) {
  const r = size === 44 ? 19 : 22.5, c = 2 * Math.PI * r, mid = size / 2;
  return `<svg class="${cls}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle class="trk" cx="${mid}" cy="${mid}" r="${r}"/><circle class="val" cx="${mid}" cy="${mid}" r="${r}" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - p)).toFixed(2)}"${p <= 0 ? ' style="opacity:0"' : ''}/></svg>`;
}
function ago(ms) {
  const d = Math.floor((Date.now() - ms) / 864e5);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
}
/* ---------- Files out: Download always, Share where the device can share files ---------- */
const canShareFiles = (() => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] })); } catch (e) { return false; } })();
async function shareFile(name, text, type) {
  try { await navigator.share({ files: [new File([text], name, { type })], title: name }); }
  catch (e) { if (e && e.name !== 'AbortError') toast("Couldn't open the share sheet. Use Download instead."); }
}
function offerFile(name, text, type, msg) {
  download(name, text, type);
  if (canShareFiles) toast(msg, () => shareFile(name, text, type), 'Share'); else toast(msg);
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const slug = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'job';

/* ---------- Toast + undo ---------- */
let toastTimer;
function hideToast() { clearTimeout(toastTimer); $('#toast').hidden = true; }
/* One line. `action` adds a button (Undo by default): 5s with a button, 4s without. */
function toast(msg, action, label = 'Undo') {
  const el = $('#toast'), btn = $('#toast-btn');
  $('#toast-text').textContent = msg;
  btn.hidden = !action;
  btn.textContent = label;
  btn.onclick = action ? () => { el.hidden = true; action(); } : null;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, action ? 5000 : 4000);
}
/* Every change goes through commit(): snapshot, change, save, render, and offer Undo. */
function commit(msg, fn) {
  const snap = JSON.stringify(data);
  fn();
  save(); render(); refreshDetail();
  if (msg) toast(msg, () => { data = C.normData(JSON.parse(snap)); save(); render(); refreshDetail(); toast('Undone'); });
}

/* ---------- Theme ---------- */
const mq = matchMedia('(prefers-color-scheme: dark)');
const effectiveTheme = () => document.documentElement.dataset.theme || (mq.matches ? 'dark' : 'light');
function paintThemeBtn() {
  const dark = effectiveTheme() === 'dark';
  const b = $('#theme-btn');
  b.innerHTML = icon(dark ? 'sun' : 'moon');
  b.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  b.title = b.getAttribute('aria-label');
  // theme-color follows the effective theme (the toggle as well as the system setting), not just the system one.
  document.querySelectorAll('meta[name="theme-color"]').forEach((m, i) => { if (i) m.remove(); });
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) { m.removeAttribute('media'); m.content = dark ? '#0b1218' : '#f3f6f9'; }
}
$('#theme-btn').addEventListener('click', () => {
  const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
  if ((next === 'dark') === mq.matches) { delete document.documentElement.dataset.theme; store.del(K.theme); }
  else { document.documentElement.dataset.theme = next; store.set(K.theme, next); }
  paintThemeBtn();
});
mq.addEventListener?.('change', paintThemeBtn);

/* ---------- Tabs ---------- */
const TABS = ['home', 'history', 'settings'];
function setTab(tab, fromHash) {
  const prev = ui.tab;
  ui.tab = TABS.includes(tab) ? tab : 'home';
  const changed = ui.tab !== prev;
  for (const t of TABS) $(`#view-${t}`).hidden = t !== ui.tab;
  $$('[data-tab]').forEach(b => { if (b.dataset.tab === ui.tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $('#fab').hidden = ui.tab === 'settings';
  if (!fromHash) history.replaceState(null, '', ui.tab === 'home' ? location.pathname + location.search : '#' + ui.tab);
  window.scrollTo(0, 0);
  if (changed) hideToast();
}
$$('[data-tab]').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));

/* ---------- Home: what's due ---------- */
function taskRow({ task: t, st }) {
  const label = C.dueLabel(st);
  let sub;
  if (t.snooze && t.snooze === st.due) sub = `<span class="snoozed">Snoozed to ${C.fmtDateShort(t.snooze)}</span>`;
  else if (st.bucket === 'overdue') sub = `was due ${C.fmtDateShort(st.inSeason ? st.due : st.deadline)}`;
  else if (st.inSeason) sub = `by ${C.fmtWeekday(st.deadline)} ${C.fmtDateShort(st.deadline)}`;
  else sub = `${C.fmtWeekday(st.due)} ${st.bucket === 'later' ? C.fmtDate(st.due) : C.fmtDateShort(st.due)}`;
  const meta = [t.area, C.everyLabel(t.every), t.who].filter(Boolean).map(esc).join(' · ');
  return `<li class="b-${st.bucket}"><div class="task">
    <button type="button" class="ring-btn" data-done="${esc(t.id)}" aria-label="Mark “${esc(t.name)}” done today" title="Mark done today">${ring(st.progress)}${icon('check')}</button>
    <button type="button" class="task-main" data-open="${esc(t.id)}">
      <span class="task-text"><span class="nm">${esc(t.name)}</span><span class="meta">${meta}</span></span>
      <span class="when">${esc(label)}<small>${sub}</small></span>
    </button></div></li>`;
}

function renderHome() {
  const has = data.tasks.length > 0;
  $('#empty').hidden = has;
  $('#home-main').hidden = !has;
  const t = today();
  const all = C.bucketize(data.tasks, t);
  const overdue = all.overdue.length;
  const tc = $('#tab-count'); tc.hidden = !overdue; tc.textContent = overdue;
  renderBanner();
  if (!has) return;

  const areas = data.areas.filter(a => data.tasks.some(x => x.area === a));
  if (ui.area && !areas.includes(ui.area)) ui.area = '';
  const ppl = C.people(data.tasks);
  if (ui.who && !ppl.some(p => p.toLowerCase() === ui.who.toLowerCase())) ui.who = '';
  $('#filters').innerHTML =
    `<button type="button" class="chip" data-area="" aria-pressed="${!ui.area}">All rooms</button>` +
    areas.map(a => `<button type="button" class="chip" data-area="${esc(a)}" aria-pressed="${ui.area === a}">${esc(a)} <small>${data.tasks.filter(x => x.area === a).length}</small></button>`).join('') +
    (ppl.length ? `<label class="sr-only" for="who-filter">Filter by person</label><select id="who-filter" class="chip${ui.who ? ' on' : ''}"><option value="">Anyone</option>${ppl.map(p => `<option${p.toLowerCase() === ui.who.toLowerCase() ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select>` : '');
  $('#filters').hidden = areas.length < 2 && !ppl.length;

  const b = C.bucketize(data.tasks, t, { area: ui.area, who: ui.who });
  const filtered = !!(ui.area || ui.who);
  const sums = [['overdue', 'Overdue', b.overdue.length], ['week', 'This week', b.week.length], ['soon', 'Next 30 days', b.soon.length]];
  $('#summary').innerHTML = sums.map(([k, l, n]) => `<button type="button" class="sum ${k}${n ? '' : ' zero'}" data-jump="${k}"><b>${n}</b><span>${l}</span></button>`).join('');

  let html = '';
  if (!b.overdue.length && !b.week.length) {
    html += `<div class="card allclear" style="margin-top:18px"><span class="badge">${icon('check')}</span><div><b>Nothing due this week${filtered ? ' here' : ''}.</b><div class="hint">${b.soon.length ? `Next up: ${esc(b.soon[0].task.name)}, ${esc(C.dueLabel(b.soon[0].st).replace(/^Due /, ''))}.` : 'Enjoy the free time.'}</div></div></div>`;
  }
  for (const [k, label] of C.BUCKETS) {
    if (!b[k].length) continue;
    html += `<div class="section-h ${k}" id="sec-${k}"><h2>${label}</h2><span>${plural(b[k].length, 'job')}</span></div><div class="card"><ul class="tasks">${b[k].map(taskRow).join('')}</ul></div>`;
  }
  if (filtered && !Object.values(b).some(x => x.length)) html = `<div class="card card-pad" style="margin-top:18px"><p class="hint" style="margin:0">No jobs match these filters.</p></div>`;
  $('#buckets').innerHTML = html;
}

$('#filters').addEventListener('click', e => {
  const c = e.target.closest('[data-area]');
  if (!c) return;
  ui.area = c.dataset.area; saveUI(); renderHome();
});
$('#filters').addEventListener('change', e => { if (e.target.id === 'who-filter') { ui.who = e.target.value; saveUI(); renderHome(); } });
$('#summary').addEventListener('click', e => {
  const k = e.target.closest('[data-jump]')?.dataset.jump;
  const sec = k && document.getElementById('sec-' + k);
  if (sec) sec.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
});
$('#buckets').addEventListener('click', e => {
  const d = e.target.closest('[data-done]');
  if (d) { quickDone(d.dataset.done, d); return; }
  const o = e.target.closest('[data-open]');
  if (o) openDetail(o.dataset.open);
});

function quickDone(id, btn) {
  const t = taskById(id);
  if (!t) return;
  const go = () => commit(`“${t.name}” done`, () => { C.markDone(data, id, { date: today() }); });
  if (btn && !matchMedia('(prefers-reduced-motion: reduce)').matches) { btn.classList.add('done'); btn.disabled = true; setTimeout(go, 280); }
  else go();
}

/* ---------- Backup reminder ---------- */
function backupState() {
  const last = data.settings.lastBackup;
  const firstCreated = Math.min(...data.tasks.map(t => t.created), Date.now());
  const due = data.tasks.length > 0 && (last ? Date.now() - last > 30 * 864e5 : Date.now() - firstCreated > 7 * 864e5);
  return { last, due };
}
function renderBanner() {
  const { last, due } = backupState();
  const show = due && Date.now() > (ui.bannerUntil || 0);
  $('#backup-banner').hidden = !show;
  if (show) $('#backup-banner-text').textContent = last ? `Last backup ${ago(last)}.` : "You haven't backed up your jobs yet.";
}
$('#banner-backup').addEventListener('click', exportBackup);
$('#banner-dismiss').addEventListener('click', () => { ui.bannerUntil = Date.now() + 7 * 864e5; saveUI(); renderBanner(); });

/* ---------- Detail ---------- */
let detailId = null;
function openDetail(id) {
  detailId = id;
  if (!renderDetail()) return;
  const dlg = $('#detail-dlg');
  if (!dlg.open) dlg.showModal();
}
function refreshDetail() {
  const dlg = $('#detail-dlg');
  if (dlg.open && !renderDetail()) dlg.close();
}
function renderDetail() {
  const t = taskById(detailId);
  if (!t) return false;
  const td = today(), st = C.status(t, td);
  const hist = data.history.filter(h => h.taskId === t.id).sort((a, b) => (a.date < b.date ? 1 : -1));
  $('#d-title').innerHTML = `${esc(t.name)}<span class="sub">${esc(t.area)} · ${esc(C.everyLabel(t.every))}</span>`;
  const dueTxt = st.inSeason ? `In season until ${C.fmtWeekday(st.deadline)} ${C.fmtDate(st.deadline)}` : st.bucket === 'overdue' ? `Was due ${C.fmtWeekday(st.deadline)} ${C.fmtDate(st.deadline)}` : `Next due ${C.fmtWeekday(st.due)} ${C.fmtDate(st.due)}`;
  const facts = [
    ['Last done', t.last ? C.fmtDate(t.last) : 'Not yet'],
    ['How often', C.everyLabel(t.every)],
    t.who && ['Who', t.who],
    t.cost != null && ['Est. cost', C.money(t.cost)],
    t.minutes && ['Est. time', C.fmtMinutes(t.minutes)],
    hist.some(h => h.cost) && ['Spent so far', C.money(hist.reduce((s, h) => s + (h.cost || 0), 0))],
  ].filter(Boolean);
  $('#d-body').innerHTML = `
    <div class="detail-status b-${st.bucket}">${ring(st.progress, 'ring-static', 52)}
      <div><div class="big" style="color:var(--${st.bucket === 'overdue' ? 'danger' : st.bucket === 'week' ? 'warn' : 'text'})">${esc(C.dueLabel(st))}</div><div class="hint">${dueTxt}${t.snooze && t.snooze === st.due ? ' (snoozed)' : ''}</div></div></div>
    <div class="act-grid">
      <button type="button" class="btn primary" data-d="done">${icon('check')}Done today</button>
      <button type="button" class="btn" data-d="done-on">Done on…</button>
    </div>
    <div class="snooze-row"><span class="lbl">${icon('snooze')} Snooze</span>
      <button type="button" class="btn small" data-snooze="3">3 days</button><button type="button" class="btn small" data-snooze="7">1 week</button><button type="button" class="btn small" data-snooze="14">2 weeks</button>
      ${t.snooze && t.snooze === st.due ? `<button type="button" class="btn small ghost" data-d="unsnooze">Clear</button>` : ''}</div>
    <hr style="border:0;border-top:1px solid var(--border);margin:12px 0 14px">
    <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    ${t.notes ? `<p class="notes">${esc(t.notes)}</p>` : ''}
    ${t.link ? `<p style="margin:0 0 14px"><a href="${esc(t.link)}" target="_blank" rel="noopener noreferrer" class="btn small">${icon('link')}How-to link</a></p>` : ''}
    <div class="card-h" style="margin:6px 0 2px"><h2>History</h2><span class="aside">${hist.length ? plural(hist.length, 'time') : ''}</span></div>
    ${hist.length ? `<ul class="rows">${hist.map(histRow).join('')}</ul>` : `<p class="hint">Not logged yet. Tap “Done today” when you do it.</p>`}
    <div class="act-row">
      <button type="button" class="btn small" data-d="edit">${icon('edit')}Edit</button>
      <button type="button" class="btn small" data-d="ics" aria-label="Add to calendar">${icon('cal')}Calendar</button>
      <button type="button" class="btn small danger" data-d="delete">${icon('trash')}Delete</button>
    </div>`;
  return true;
}
function histRow(h) {
  const { y, m, d } = C.parseISO(h.date);
  const mon = new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' });
  const meta = [h.note, h.who].filter(Boolean).map(esc).join(' · ');
  return `<li><div class="row"><span class="dt"><b>${d}</b><span>${mon}</span></span>
    <span class="row-main"><span class="nm">${esc(h.name)}</span><span class="meta">${meta || esc(h.area) + ' · ' + C.fmtDate(h.date)}</span></span>
    ${h.cost ? `<span class="row-right">${C.money(h.cost)}</span>` : ''}
    <button type="button" class="icon-btn sm plain" data-del-hist="${esc(h.id)}" aria-label="Remove ${esc(h.name)} on ${C.fmtDate(h.date)} from history" title="Remove from history">${icon('trash')}</button></div></li>`;
}
$('#d-body').addEventListener('click', e => {
  const t = taskById(detailId);
  if (!t) return;
  const sn = e.target.closest('[data-snooze]');
  if (sn) {
    const days = Number(sn.dataset.snooze);
    commit(`Snoozed ${days === 3 ? '3 days' : days === 7 ? 'a week' : '2 weeks'}`, () => { t.snooze = C.snoozeDate(t, days, today()); });
    return;
  }
  const dh = e.target.closest('[data-del-hist]');
  if (dh) { commit('Removed from history', () => C.deleteHistory(data, dh.dataset.delHist)); return; }
  const act = e.target.closest('[data-d]')?.dataset.d;
  if (act === 'done') { commit(`“${t.name}” done`, () => C.markDone(data, t.id, { date: today() })); }
  else if (act === 'done-on') openDone(t.id);
  else if (act === 'unsnooze') commit('Snooze cleared', () => { t.snooze = ''; });
  else if (act === 'edit') openTaskForm(t.id);
  else if (act === 'ics') offerFile(`${slug(t.name)}.ics`, C.toICS([t], today()), 'text/calendar', 'Calendar file downloaded');
  else if (act === 'delete') {
    // No confirm: deleting is undoable, so go straight ahead and offer Undo.
    $('#detail-dlg').close();
    commit(`“${t.name}” deleted`, () => C.deleteTask(data, t.id));
  }
});

/* ---------- Done on another day ---------- */
let doneId = null;
function openDone(id) {
  const t = taskById(id);
  if (!t) return;
  doneId = id;
  $('#done-sub').textContent = t.name;
  const d = $('#done-date'); d.value = today(); d.max = today();
  $('#done-cost').value = t.cost != null ? C.numField(t.cost) : '';
  for (const [i, er] of DONE_FIELDS) setErr(i, er, '');
  $('#done-note').value = '';
  $('#done-dlg').showModal();
}
const DONE_FIELDS = [['done-date', 'done-date-err'], ['done-cost', 'done-cost-err']];
const doneChecks = {
  'done-date': () => { const el = $('#done-date'), v = el.value; return el.validity.badInput || !C.isValidISO(v) ? 'Enter a full date.' : v > today() ? "Pick a date that isn't in the future." : ''; },
  'done-cost': () => C.validateCost($('#done-cost').value).error || '',
};
DONE_FIELDS.forEach(([i, er]) => $('#' + i).addEventListener('input', () => { if ($('#' + i).getAttribute('aria-invalid') === 'true') setErr(i, er, doneChecks[i]()); }));
$('#done-form').addEventListener('submit', e => {
  e.preventDefault();
  let first = null;
  for (const [i, er] of DONE_FIELDS) { const msg = doneChecks[i](); setErr(i, er, msg); if (msg && !first) first = i; }
  if (first) { $('#' + first).focus(); return; }
  const t = taskById(doneId);
  const date = $('#done-date').value, cost = C.validateCost($('#done-cost').value).value;
  $('#done-dlg').close();
  commit(`“${t.name}” logged for ${C.fmtDate(date)}`, () => C.markDone(data, doneId, { date, note: $('#done-note').value, cost }));
});

/* ---------- Add / edit job ---------- */
/* Inline errors: text under the field, tied to it with aria-describedby (set in the HTML) and aria-invalid. The error line keeps its height. */
function setErr(inputId, errId, msg) {
  const el = $('#' + inputId);
  $('#' + errId).textContent = msg || '';
  if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
  return !msg;
}
let editId = null, everyKind = 'interval';
$('#f-month').innerHTML = C.MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');
function setKind(k) {
  everyKind = k;
  $$('#task-form [data-kind]').forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === k));
  $('#f-interval').hidden = k !== 'interval';
  $('#f-season').hidden = k !== 'season';
  if (k !== 'interval') setErr('f-n', 'f-n-err', '');
}
$$('#task-form [data-kind]').forEach(b => b.addEventListener('click', () => setKind(b.dataset.kind)));
function fillAreas(sel) {
  $('#f-area').innerHTML = data.areas.map(a => `<option${a === sel ? ' selected' : ''}>${esc(a)}</option>`).join('') + '<option value="__new">New area…</option>';
  $('#f-area-new').hidden = true;
}
$('#f-area').addEventListener('change', e => { const n = e.target.value === '__new'; $('#f-area-new').hidden = !n; if (n) $('#f-area-new').focus(); else setErr('f-area-new', 'f-area-err', ''); });

function openTaskForm(id) {
  const t = id ? taskById(id) : null;
  editId = t ? t.id : null;
  $('#task-title').textContent = t ? 'Edit job' : 'Add a job';
  $('#task-save').textContent = t ? 'Save changes' : 'Add job';
  $('#f-name').value = t?.name || '';
  fillAreas(t?.area || ui.area || data.areas[0]);
  const e = t?.every || { unit: 'month', n: 3 };
  setKind(e.unit === 'season' ? 'season' : 'interval');
  $('#f-n').value = e.unit === 'season' ? 1 : e.n;
  $('#f-unit').value = e.unit === 'season' ? 'year' : e.unit;
  $('#f-month').value = e.unit === 'season' ? e.month : 10;
  $('#f-last').value = t?.last || '';
  $('#f-last').max = today();
  const hasHist = t && data.history.some(h => h.taskId === t.id);
  $('#f-last-hint').textContent = hasHist ? 'The later of this date and your history counts.' : "Leave empty if you don't know: it'll be due now.";
  $('#f-cost').value = t?.cost != null ? C.numField(t.cost) : '';
  $('#f-min').value = t?.minutes ?? '';
  $('#f-who').value = t?.who || '';
  $('#who-list').innerHTML = C.people(data.tasks).map(p => `<option value="${esc(p)}">`).join('');
  $('#f-link').value = t?.link || '';
  $('#f-notes').value = t?.notes || '';
  $('#f-area-new').value = '';
  for (const [i, er] of TASK_FIELDS) setErr(i, er, '');
  $('#task-dlg').showModal();
  if (!t) $('#f-name').focus();
}
const TASK_FIELDS = [['f-name', 'f-name-err'], ['f-area-new', 'f-area-err'], ['f-n', 'f-n-err'], ['f-last', 'f-last-err'], ['f-cost', 'f-cost-err'], ['f-min', 'f-min-err'], ['f-link', 'f-link-err']];
const fixLink = v => { v = v.trim(); return v && !/^https?:\/\//i.test(v) && /^[\w-]+(\.[\w-]+)+/.test(v) ? 'https://' + v : v; };
const taskChecks = {
  'f-name': () => ($('#f-name').value.trim() ? '' : 'Give the job a name.'),
  'f-area-new': () => ($('#f-area').value === '__new' && !$('#f-area-new').value.trim() ? 'Enter a name for the new area.' : ''),
  // A number input holds '' for junk like "e", so read badInput too: it must be reported, not read as empty.
  'f-n': () => (everyKind !== 'interval' ? '' : C.validateInterval($('#f-n').validity.badInput ? 'x' : $('#f-n').value).error || ''),
  'f-last': () => { const el = $('#f-last'), v = el.value; return el.validity.badInput || (v && !C.isValidISO(v)) ? 'Enter a full date.' : v > today() ? "Pick a date that isn't in the future." : ''; },
  'f-cost': () => C.validateCost($('#f-cost').value).error || '',
  'f-min': () => C.validateMinutes($('#f-min').validity.badInput ? 'x' : $('#f-min').value).error || '',
  'f-link': () => { const l = fixLink($('#f-link').value); return l && !/^https?:\/\/\S+$/i.test(l) ? 'Use a full address starting with https://' : ''; },
};
// Clear each error as soon as the value is fixed.
TASK_FIELDS.forEach(([i, er]) => $('#' + i).addEventListener('input', () => { if ($('#' + i).getAttribute('aria-invalid') === 'true') setErr(i, er, taskChecks[i]()); }));
$('#task-form').addEventListener('submit', e => {
  e.preventDefault();
  // Show every error at once, focus the first.
  let first = null;
  for (const [i, er] of TASK_FIELDS) { const msg = taskChecks[i](); setErr(i, er, msg); if (msg && !first) first = i; }
  if (first) { $('#' + first).focus(); return; }
  const name = $('#f-name').value.trim(), link = fixLink($('#f-link').value);
  let area = $('#f-area').value;
  if (area === '__new') area = $('#f-area-new').value.trim().slice(0, 60);
  const every = everyKind === 'season' ? { unit: 'season', month: Number($('#f-month').value) } : C.normEvery({ unit: $('#f-unit').value, n: C.validateInterval($('#f-n').value).value });
  const last = $('#f-last').value;
  const fields = {
    name, area, every, notes: $('#f-notes').value, link, who: $('#f-who').value,
    cost: C.validateCost($('#f-cost').value).value, minutes: C.validateMinutes($('#f-min').value).value,
    lastSet: last,
  };
  $('#task-dlg').close();
  commit(editId ? 'Job updated' : `“${name}” added`, () => {
    if (!data.areas.includes(area)) data.areas.push(area);
    if (editId) {
      const i = data.tasks.findIndex(t => t.id === editId);
      const old = data.tasks[i];
      const nt = C.normTask({ ...old, ...fields });
      if (JSON.stringify(old.every) !== JSON.stringify(nt.every) || old.last !== last) nt.snooze = '';
      C.recomputeLast(data, nt);
      data.tasks[i] = nt;
    } else {
      const nt = C.makeTask({ ...fields, last: fields.lastSet }, today());
      data.tasks.push(nt);
    }
  });
});

/* ---------- Templates ---------- */
let tplMode = 'today';
function openTemplates() {
  const added = new Set(data.tasks.map(t => t.template).filter(Boolean));
  const groups = new Map();
  const order = a => C.DEFAULT_AREAS.indexOf(a);
  for (const tp of [...C.TEMPLATES].sort((a, b) => order(a.area) - order(b.area))) { if (!groups.has(tp.area)) groups.set(tp.area, []); groups.get(tp.area).push(tp); }
  $('#tpl-list').innerHTML = [...groups].map(([area, list]) => `<div class="tpl-area">${esc(area)}</div>` + list.map(tp => {
    const on = added.has(tp.key);
    return `<label class="tpl${on ? ' added' : ''}"><input type="checkbox" value="${tp.key}"${on ? ' checked disabled' : ''}><span class="t"><b>${esc(tp.name)}</b><small>${esc(C.everyLabel(tp.every))}${tp.minutes ? ' · ~' + C.fmtMinutes(tp.minutes) : ''}${on ? ' · already added' : ''}</small></span></label>`;
  }).join('')).join('');
  updateTplBtn();
  $('#tpl-dlg').showModal();
}
function updateTplBtn() {
  const n = $$('#tpl-list input:checked:not(:disabled)').length;
  const b = $('#tpl-add'); b.disabled = !n; b.textContent = n ? `Add ${plural(n, 'job')}` : 'Tick some jobs to add';
}
$('#tpl-list').addEventListener('change', updateTplBtn);
$$('#tpl-mode [data-mode]').forEach(b => b.addEventListener('click', () => { tplMode = b.dataset.mode; $$('#tpl-mode [data-mode]').forEach(x => x.setAttribute('aria-pressed', x === b)); }));
$('#tpl-form').addEventListener('submit', e => {
  e.preventDefault();
  const keys = $$('#tpl-list input:checked:not(:disabled)').map(i => i.value);
  if (!keys.length) return;
  $('#tpl-dlg').close();
  setTab('home'); // before commit(), so switching tab doesn't dismiss the Undo toast
  commit(`${plural(keys.length, 'job')} added`, () => {
    for (const t of C.tasksFromTemplates(keys, tplMode, today())) { data.tasks.push(t); if (!data.areas.includes(t.area)) data.areas.push(t.area); }
  });
});

/* ---------- History & stats ---------- */
function renderHistory() {
  const s = C.stats(data, today());
  const monthName = new Date().toLocaleString('en-GB', { month: 'long' });
  $('#kpis').innerHTML = [
    [`Done in ${monthName}`, s.monthCount, s.monthCost ? `${C.money(s.monthCost)} spent` : 'Nothing spent'],
    [`Done in ${today().slice(0, 4)}`, s.yearCount, s.yearCost ? `${C.money(s.yearCost)} spent` : 'Nothing spent'],
    ['Spent all time', C.money(s.totalCost), `${plural(s.totalCount, 'job')} logged`],
  ].map(([l, v, sub]) => `<div class="kpi"><div class="lbl">${l}</div><div class="val">${v}</div><div class="sub">${sub}</div></div>`).join('');
  const max = Math.max(1, ...s.byArea.map(a => a.count));
  $('#by-area-card').hidden = !s.byArea.length;
  $('#by-area').innerHTML = s.byArea.map(a => `<div class="areabar"><span class="nm">${esc(a.area || 'Other')}</span><span class="amt">${plural(a.count, 'job')}${a.cost ? ' · ' + C.money(a.cost) : ''}</span><span class="track"><span style="width:${(a.count / max) * 100}%"></span></span></div>`).join('');
  $('#hist-count').textContent = s.history.length ? plural(s.history.length, 'entry', 'entries') : '';
  if (!s.history.length) { $('#hist-list').innerHTML = `<li><p class="hint" style="margin:4px 0">Nothing logged yet. Tap the ring next to a job when you've done it.</p></li>`; return; }
  let html = '', cur = '';
  for (const h of s.history.slice(0, 300)) {
    const ym = h.date.slice(0, 7);
    if (ym !== cur) {
      cur = ym;
      const { y, m } = C.parseISO(h.date);
      const inMonth = s.history.filter(x => x.date.startsWith(ym));
      const cost = inMonth.reduce((a, x) => a + (x.cost || 0), 0);
      html += `<li class="month-li"><div class="month-h"><span>${C.MONTHS[m - 1]} ${y}</span><span>${cost ? C.money(cost) : ''}</span></div></li>`;
    }
    html += histRow(h);
  }
  $('#hist-list').innerHTML = html;
}
$('#hist-list').addEventListener('click', e => {
  const dh = e.target.closest('[data-del-hist]');
  if (dh) commit('Removed from history', () => C.deleteHistory(data, dh.dataset.delHist));
});

/* ---------- Settings ---------- */
let renamingArea = null;
function renderSettings() {
  $('#areas').innerHTML = data.areas.map(a => {
    const n = data.tasks.filter(t => t.area === a).length;
    if (a === renamingArea) return `<form class="set-row" data-rename-form="${esc(a)}"><label class="sr-only" for="rename-input">New name for ${esc(a)}</label><input class="field" id="rename-input" value="${esc(a)}" maxlength="60" autocomplete="off"><button type="submit" class="btn small primary">Save</button><button type="button" class="btn small ghost" data-rename-cancel>Cancel</button></form>`;
    return `<div class="set-row"><span class="nm">${esc(a)}<small>${n ? plural(n, 'job') : 'No jobs'}</small></span>
      <button type="button" class="icon-btn sm plain" data-rename="${esc(a)}" aria-label="Rename ${esc(a)}" title="Rename">${icon('edit')}</button>
      <button type="button" class="icon-btn sm plain" data-del-area="${esc(a)}" aria-label="Delete ${esc(a)}" title="${n ? 'Move its jobs to another area first' : 'Delete'}"${n ? ' disabled style="opacity:.35"' : ''}>${icon('trash')}</button></div>`;
  }).join('');
  const last = data.settings.lastBackup;
  $('#last-backup').textContent = last ? `Last backup ${ago(last)}` : 'Never backed up';
  const nt = $('#notify-toggle'), hint = $('#notify-hint');
  if (!('Notification' in window)) { nt.checked = false; nt.disabled = true; hint.textContent = "This browser doesn't support notifications. Use the calendar export instead."; }
  else if (Notification.permission === 'denied') { nt.checked = false; hint.textContent = 'Notifications are blocked for this site. Allow them in your browser settings to use this.'; }
  else { nt.checked = data.settings.notify && Notification.permission === 'granted'; hint.textContent = 'A notification when you open the app and something is overdue, at most once a day.'; }
  $('#ics-all').disabled = !data.tasks.length; $('#ics-share').disabled = !data.tasks.length;
}
$('#areas').addEventListener('click', e => {
  const r = e.target.closest('[data-rename]');
  if (r) { renamingArea = r.dataset.rename; renderSettings(); $('#rename-input')?.select(); return; }
  if (e.target.closest('[data-rename-cancel]')) { renamingArea = null; renderSettings(); return; }
  const d = e.target.closest('[data-del-area]');
  if (d && !d.disabled) { const a = d.dataset.delArea; commit(`“${a}” deleted`, () => { data.areas = data.areas.filter(x => x !== a); }); }
});
$('#areas').addEventListener('submit', e => {
  e.preventDefault();
  const from = e.target.dataset.renameForm, to = $('#rename-input').value.trim().slice(0, 60);
  renamingArea = null;
  if (!to || to === from) { renderSettings(); return; }
  if (data.areas.includes(to)) { toast(`“${to}” already exists`); renderSettings(); return; }
  commit(`Renamed to “${to}”`, () => {
    data.areas = data.areas.map(a => (a === from ? to : a));
    for (const t of data.tasks) if (t.area === from) t.area = to;
    for (const h of data.history) if (h.area === from) h.area = to;
    if (ui.area === from) ui.area = to;
  });
});
const areaErr = () => { const v = $('#area-new').value.trim(); return !v ? 'Type a name for the area.' : data.areas.some(a => a.toLowerCase() === v.toLowerCase()) ? `“${v}” already exists.` : ''; };
$('#area-new').addEventListener('input', () => { if ($('#area-new').getAttribute('aria-invalid') === 'true') setErr('area-new', 'area-new-err', areaErr()); });
$('#area-form').addEventListener('submit', e => {
  e.preventDefault();
  const msg = areaErr();
  setErr('area-new', 'area-new-err', msg);
  if (msg) { $('#area-new').focus(); return; }
  const v = $('#area-new').value.trim().slice(0, 60);
  $('#area-new').value = '';
  commit(`“${v}” added`, () => data.areas.push(v));
});
$('#notify-toggle').addEventListener('change', async e => {
  if (!e.target.checked) { commit('', () => { data.settings.notify = false; }); return; }
  try {
    const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    commit('', () => { data.settings.notify = p === 'granted'; });
    toast(p === 'granted' ? "You'll get a notification when something is overdue." : 'Notifications were not allowed.');
  } catch (err) { e.target.checked = false; toast("Couldn't turn on notifications here."); }
});
$('#ics-all').addEventListener('click', () => {
  if (!data.tasks.length) return;
  download('home-maintenance.ics', C.toICS(data.tasks, today()), 'text/calendar');
  toast(`${plural(data.tasks.length, 'job')} exported to .ics`);
});
$('#ics-share').hidden = !canShareFiles;
$('#share-json').hidden = !canShareFiles;
$('#ics-share').addEventListener('click', () => { if (data.tasks.length) shareFile('home-maintenance.ics', C.toICS(data.tasks, today()), 'text/calendar'); });
$('#share-json').addEventListener('click', () => shareFile(`home-maintenance-backup-${today()}.json`, C.toBackup(data), 'application/json'));

function exportBackup() {
  download(`home-maintenance-backup-${today()}.json`, C.toBackup(data), 'application/json');
  data.settings.lastBackup = Date.now();
  save(); render();
  toast('Backup downloaded');
}
$('#export-json').addEventListener('click', exportBackup);
let pending = null;
$('#import-json').addEventListener('click', () => $('#import-file').click());
$('#import-file').addEventListener('change', async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  const res = C.parseBackup(await f.text());
  if (!res.ok) { toast(res.error); return; }
  pending = res.data;
  const p = C.previewImport(data, pending);
  const when = res.exported && !isNaN(new Date(res.exported)) ? ` from ${C.fmtDate(C.todayISO(new Date(res.exported)))}` : '';
  $('#im-body').innerHTML = `<p style="margin:0 0 10px">Backup${when}: <b>${plural(p.tasks, 'job')}</b> and <b>${plural(p.history, 'history entry', 'history entries')}</b>.</p>
    <p class="hint" style="margin:0 0 8px"><b>Merge</b> keeps what's here and adds ${plural(p.newTasks, 'new job')} and ${plural(p.newHistory, 'entry', 'entries')}${p.updatedTasks ? `, and refreshes ${plural(p.updatedTasks, 'job')} already here` : ''}.</p>
    <p class="hint" style="margin:0"><b>Replace all</b> swaps the ${plural(data.tasks.length, 'job')} here for the backup. You can undo either straight after.</p>`;
  $('#import-dlg').showModal();
});
$('#im-merge').addEventListener('click', () => { $('#import-dlg').close(); commit('Backup merged', () => { data = C.mergeData(data, pending); }); });
$('#im-replace').addEventListener('click', () => { $('#import-dlg').close(); commit('Backup restored', () => { data = C.replaceData(data, pending); }); });
$('#wipe').addEventListener('click', async () => {
  if (!data.tasks.length && !data.history.length) { toast('Nothing to delete'); return; }
  if (await confirmDlg('Delete everything?', `All ${plural(data.tasks.length, 'job')} and ${plural(data.history.length, 'history entry', 'history entries')} on this device will be removed. Export a backup first if you might want them back.`, 'Delete everything')) {
    commit('Everything deleted', () => { const s = data.settings; data = C.emptyData(); data.settings = s; });
  }
});

/* ---------- Confirm: only for bulk / unrecoverable actions (wipe everything). A compact dialog with a red button. ---------- */
function confirmDlg(title, text, yes) {
  return new Promise(resolve => {
    const d = $('#confirm-dlg');
    $('#cf-title').textContent = title; $('#cf-text').textContent = text; $('#cf-yes').textContent = yes;
    const done = v => { d.close(); $('#cf-yes').onclick = $('#cf-no').onclick = null; d.onclose = null; resolve(v); };
    $('#cf-yes').onclick = () => done(true);
    $('#cf-no').onclick = () => done(false);
    d.onclose = () => resolve(false);

    d.showModal();
  });
}

/* ---------- Dialog plumbing ---------- */
$$('dialog').forEach(d => {
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
  d.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => d.close()));
});
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]');
  if (!a) return;
  if (a.dataset.act === 'templates') openTemplates();
  if (a.dataset.act === 'add') openTaskForm();
});
$('#fab').addEventListener('click', () => openTaskForm());

/* ---------- Notifications on open ---------- */
async function maybeNotify() {
  try {
    if (!data.settings.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
    const td = today();
    if (data.settings.lastNotified === td) return;
    const over = C.bucketize(data.tasks, td).overdue;
    if (!over.length) return;
    const title = over.length === 1 ? `Overdue: ${over[0].task.name}` : `${over.length} home jobs are overdue`;
    const body = over.slice(0, 4).map(o => `${o.task.name} (${C.dueLabel(o.st)})`).join('\n');
    const opts = { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'home-maintenance-overdue' };
    const reg = 'serviceWorker' in navigator ? await Promise.race([navigator.serviceWorker.getRegistration(), new Promise(r => setTimeout(r, 1500))]) : null;
    if (reg && reg.showNotification) await reg.showNotification(title, opts); else new Notification(title, opts);
    data.settings.lastNotified = td; save();
  } catch (e) { /* notifications are optional */ }
}

/* ---------- Render ---------- */
function render() { renderHome(); renderHistory(); renderSettings(); }

// Re-render when the day changes while the app stays open (e.g. installed PWA resumed next morning).
let renderedDay = today();
document.addEventListener('visibilitychange', () => { if (!document.hidden && today() !== renderedDay) { renderedDay = today(); render(); } });
window.addEventListener('storage', e => { if (e.key === K.data) { data = C.normData(loadJSON(K.data, null)); render(); refreshDetail(); } });
window.addEventListener('hashchange', () => routeHash());
function routeHash() {
  const h = location.hash.slice(1);
  if (h === 'add') { history.replaceState(null, '', location.pathname); setTab('home'); openTaskForm(); return; }
  setTab(TABS.includes(h) ? h : 'home', true);
}

/* ---------- Drive sync (Tuna Sync) ---------- */
function registerSync() {
  const ts = window.TunaSync;
  if (!ts || !ts.register) return; // the shared script is missing (offline first visit, blocked): the app works as before
  const replaceData = (next) => {
    data = next;
    persist();
    // The data under the screen was replaced: drop the old undo and any dialog that was editing the old copy.
    hideToast();
    for (const id of ['task-dlg', 'detail-dlg', 'done-dlg', 'tpl-dlg', 'import-dlg', 'confirm-dlg']) { const d = $('#' + id); if (d && d.open) d.close(); }
    pending = null;
    render();
  };
  ts.register({
    app: 'home-maintenance', title: 'Home Maintenance', schemaVersion: 1,
    // Same shape as the manual backup file (minus its export time): jobs, areas and history. Settings (backup reminder,
    // notification permission) belong to the device, so they are neither uploaded nor overwritten by a pull.
    exportData: () => JSON.parse(JSON.stringify(C.backupObject(data))),
    importData: (d) => {
      if (!d) return replaceData(C.replaceData(data, C.emptyData()));
      const res = C.parseBackup(JSON.stringify(d)); // the same validator as "Import backup"
      if (!res.ok) throw new Error(res.error);
      replaceData(C.replaceData(data, res.data));
    },
    clearData: () => replaceData(C.replaceData(data, C.emptyData())),
    isEmpty: (d) => !d || !d.data || (!(d.data.tasks || []).length && !(d.data.history || []).length),
    summarize: (d) => `${plural(((d.data || {}).tasks || []).length, 'job')} · ${plural(((d.data || {}).history || []).length, 'history entry', 'history entries')}`,
  });
}

paintThemeBtn();
render();
routeHash();
registerSync();
maybeNotify();
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
