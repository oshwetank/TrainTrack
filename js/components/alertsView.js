import { escapeHTML, stationName, timeoutSignal } from '../utils/dataUtils.js';
import { resourceInitial, resourceReducer, usableData, shouldFetch } from '../utils/stateMachines.js';

const SEV_LABEL = { high: 'High', medium: 'Medium', low: 'Low', info: 'Info' };
const SEV_CLASS = { high: 'sev-high', medium: 'sev-medium', low: 'sev-low', info: 'sev-info' };
const SEV_RANK  = { high: 0, medium: 1, low: 2, info: 3 };

const LINE_LABEL = {
  western: 'Western', central: 'Central', harbour: 'Harbour', trans_harbour: 'Trans-Harbour',
  metro_aqua: 'Metro 1', metro_red: 'Metro 2A', metro_yellow: 'Metro 7',
};

/* recurrence → which IST weekdays (0 = Sun) and how to describe it */
const RECURRENCE = {
  weekly_sunday:    { days: [0],             label: 'Every Sunday' },
  weekdays:         { days: [1, 2, 3, 4, 5], label: 'Weekdays' },
  weekday_mornings: { days: [1, 2, 3, 4, 5], label: 'Weekday mornings' },
  daily:            { days: [0, 1, 2, 3, 4, 5, 6], label: 'Daily' },
};

/* ISM-06: an explicit resource record. A failed load is its own state —
   never cached as "no disruptions" — and is retried on the next open. */
const ALERTS_TTL_MS = 30 * 60_000;
let _rec = resourceInitial();
let _inflight = null;

/* Resolves to the disruptions data, or null when it couldn't be loaded */
async function loadDisruptions() {
  const now = Date.now();
  const policy = { ttlMs: ALERTS_TTL_MS, maxAgeMs: ALERTS_TTL_MS, autoref: true, visible: true };
  if (!shouldFetch(_rec, now, policy)) {
    return _inflight ?? usableData(_rec, now, ALERTS_TTL_MS) ?? _rec.data;
  }
  _rec = resourceReducer(_rec, { type: 'FETCH_START' });
  _inflight = (async () => {
    try {
      const res = await fetch('./disruptions.json', { signal: timeoutSignal(8000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      _rec = resourceReducer(_rec, { type: 'FETCH_OK', data, now: Date.now() });
      return data;
    } catch {
      _rec = resourceReducer(_rec, { type: 'FETCH_FAIL', status: null, now: Date.now(), backoffMs: 0 });
      return _rec.data;   /* an older good copy, if any */
    } finally {
      _inflight = null;
    }
  })();
  return _inflight;
}

/* Current weekday and minutes-since-midnight in Mumbai, whatever the device timezone */
function _nowIST(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(p => [p.type, p.value]));
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return { day, mins: Number(parts.hour) * 60 + Number(parts.minute) };
}

/* "2026-04-13T00:00:00+05:30" → "00:00" (times in the file are IST) */
function _clock(iso) {
  return typeof iso === 'string' && iso.length >= 16 ? iso.slice(11, 16) : null;
}
function _mins(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Work out what an alert means right now. Returns null for one-off alerts
 * that have already ended (they are hidden), otherwise
 * { active: boolean, when: string }.
 */
export function describeAlert(d, now = new Date()) {
  const startT = _clock(d.start_time);
  const endT   = _clock(d.end_time);
  const rec    = d.recurrence ? RECURRENCE[d.recurrence] : null;

  if (rec && startT && endT) {
    const { day, mins } = _nowIST(now);
    const s = _mins(startT), e = _mins(endT);
    const inWindow = s <= e ? mins >= s && mins < e : mins >= s || mins < e;
    return { active: rec.days.includes(day) && inWindow, when: `${rec.label} · ${startT}–${endT}` };
  }

  const start = d.start_time ? new Date(d.start_time) : null;
  const end   = d.end_time ? new Date(d.end_time) : null;
  if (end && !isNaN(end) && end < now) return null;            /* over */
  if (start && !isNaN(start) && start > now) {
    const date = start.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
    return { active: false, when: `${date} · ${startT ?? ''}${endT ? '–' + endT : ''}` };
  }
  return { active: d.status === 'active' || !!start, when: endT ? `Until ${endT}` : '' };
}

export async function initAlertsView(container) {
  container.innerHTML = `
    <div class="view-header">
      <h2>Service Alerts</h2>
      <p class="view-subtitle">Active disruptions and mega-block schedule</p>
    </div>
    <div class="alerts-list" id="alertsList">
      <div class="loading-state"><div class="spinner"></div><p>Loading alerts…</p></div>
    </div>`;

  const data = await loadDisruptions();
  const list  = container.querySelector('#alertsList');

  if (!data) {
    list.innerHTML = `
      <div class="empty-state" role="alert">
        <span class="empty-icon" aria-hidden="true">⚠️</span>
        <p>Couldn’t load service alerts.</p>
        <p class="empty-hint">Check your connection.</p>
        <button class="station-link" type="button" id="btnRetryAlerts">Try again</button>
      </div>`;
    list.querySelector('#btnRetryAlerts')?.addEventListener('click', () => initAlertsView(container));
    return;
  }

  const subtitle = container.querySelector('.view-subtitle');
  const updated = data.meta?.generated;
  if (subtitle && updated) {
    const date = new Date(updated).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    subtitle.textContent = `Disruptions and mega-block schedule · updated ${date}`;
  }

  const now = new Date();
  const items = (data.disruptions ?? [])
    .map(d => ({ d, info: describeAlert(d, now) }))
    .filter(x => x.info)
    .sort((a, b) => (b.info.active - a.info.active) ||
      ((SEV_RANK[a.d.severity] ?? 9) - (SEV_RANK[b.d.severity] ?? 9)));

  if (items.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon" aria-hidden="true">✅</span>
        <p>No active disruptions.</p>
        <p class="empty-hint">All lines running normally.</p>
      </div>`;
    return;
  }

  list.innerHTML = items.map(({ d, info }) => {
    const sev      = (d.severity || 'info').toLowerCase();
    const sevClass = SEV_CLASS[sev] ?? 'sev-info';
    const line     = escapeHTML(LINE_LABEL[d.line] ?? (d.line ?? '').replace(/_/g, '-'));
    const stations = d.affected_stations ?? d.affectedStations ?? [];
    return `
      <div class="alert-card ${sevClass}">
        <div class="alert-header">
          <div class="alert-meta">
            <span class="alert-line-tag">${line}</span>
            <span class="alert-status${info.active ? ' is-active' : ''}">${info.active ? 'ACTIVE NOW' : 'SCHEDULED'}</span>
          </div>
          <span class="alert-sev-badge ${sevClass}">${SEV_LABEL[sev] ?? 'Info'}</span>
        </div>
        <h3 class="alert-title">${escapeHTML(d.title ?? 'Service Alert')}</h3>
        ${info.when ? `<p class="alert-when">${escapeHTML(info.when)}</p>` : ''}
        <p class="alert-message">${escapeHTML(d.message ?? '')}</p>
        ${stations.length ? `<p class="alert-stations">Affected: ${stations.map(c => escapeHTML(stationName(c))).join(', ')}</p>` : ''}
        ${d.alternate_mode ? `<p class="alert-stations">Alternative: ${escapeHTML(d.alternate_mode)}</p>` : ''}
      </div>`;
  }).join('');
}
