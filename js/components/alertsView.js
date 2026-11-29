import { escapeHTML, LINE_NAMES, timeoutSignal } from '../utils/dataUtils.js';
import { formatTime } from '../utils/timeUtils.js';

const SEVERITY = { high: 'High', medium: 'Medium', low: 'Low', info: 'Info' };
const dateFormat = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeZone: 'Asia/Kolkata',
});

function formatDate(timestamp) {
  return dateFormat.format(timestamp);
}

function alertStatus(alert, now) {
  const start = Date.parse(alert.start_time);
  const end = Date.parse(alert.end_time);
  if (Number.isFinite(end) && end <= now) return 'past';
  if (Number.isFinite(start) && start > now) return 'scheduled';
  return alert.status === 'scheduled' && !Number.isFinite(start) ? 'scheduled' : 'active';
}

export function initAlertsView(container, { stationName, clock24, openRailChanges }) {
  container.innerHTML = `
    <header class="view-header">
      <h1 tabindex="-1">Service alerts</h1>
      <p class="view-subtitle">Disruptions and scheduled work in the available feed.</p>
    </header>
    <button type="button" class="btn btn-secondary rail-button" id="btnRailChanges">RailRadar service changes</button>
    <div class="alert-tabs" aria-label="Filter service alerts" role="group">
      <button type="button" class="line-tab active" data-filter="current" aria-pressed="true">Current &amp; upcoming</button>
      <button type="button" class="line-tab" data-filter="past" aria-pressed="false">Past alerts</button>
    </div>
    <p class="view-subtitle alert-feed-date" hidden></p>
    <div class="alerts-list" id="alertsList"></div>`;

  container.querySelector('#btnRailChanges').addEventListener('click', openRailChanges);
  const list = container.querySelector('#alertsList');
  const date = container.querySelector('.alert-feed-date');
  const buttons = [...container.querySelectorAll('[data-filter]')];
  let data;
  let filter = 'current';

  function render() {
    if (!data) return;
    const now = Date.now();
    const entries = (data.disruptions ?? [])
      .map(alert => ({ alert, status: alertStatus(alert, now) }))
      .filter(entry => (entry.status === 'past') === (filter === 'past'));
    if (!entries.length) {
      list.innerHTML = `<div class="empty-state" role="status">
        <strong>${filter === 'past' ? 'No past alerts in this feed' : 'No current or upcoming alerts in this feed'}</strong>
      </div>`;
      return;
    }

    list.innerHTML = entries.map(({ alert, status }) => {
      const severity = Object.hasOwn(SEVERITY, alert.severity) ? alert.severity : 'info';
      const stations = alert.affected_stations ?? alert.affectedStations ?? [];
      const start = Date.parse(alert.start_time);
      const when = Number.isFinite(start) ? `${formatDate(start)} · ${formatTime(start, clock24)} IST` : '';
      return `<article class="alert-card sev-${severity}">
        <div class="alert-header">
          <div class="alert-meta">
            <span class="alert-line-tag">${escapeHTML(LINE_NAMES[alert.line] ?? alert.line)}</span>
            <span class="alert-status">${status}</span>
          </div>
          <span class="alert-sev-badge sev-${severity}">${SEVERITY[severity]}</span>
        </div>
        <h2 class="alert-title">${escapeHTML(alert.title ?? 'Service alert')}</h2>
        ${when ? `<p class="view-subtitle">${when}</p>` : ''}
        <p class="alert-message">${escapeHTML(alert.message ?? '')}</p>
        ${stations.length ? `<p class="alert-stations">Affected stations · ${stations.map(code => escapeHTML(stationName(code, alert.line))).join(', ')}</p>` : ''}
        ${alert.alternate_mode ? `<p class="alert-stations">Alternatives · ${escapeHTML(alert.alternate_mode)}</p>` : ''}
      </article>`;
    }).join('');
  }

  async function load() {
    list.innerHTML = '<div class="loading-state" role="status"><div class="spinner" aria-hidden="true"></div><p>Loading alerts…</p></div>';
    try {
      const response = await fetch('./disruptions.json', { signal: timeoutSignal(5000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result = await response.json();
      if (!Array.isArray(result.disruptions)) throw new Error('Missing alerts');
      data = result;
      const generated = Date.parse(data.meta?.generated);
      date.hidden = !Number.isFinite(generated);
      if (!date.hidden) date.textContent = `Feed updated ${formatDate(generated)}`;
      render();
    } catch {
      list.innerHTML = `<div class="empty-state" role="status">
        <strong>Service alerts unavailable</strong>
        <p class="empty-hint">Check your connection and try again.</p>
        <button class="btn btn-secondary" type="button">Retry alerts</button>
      </div>`;
      list.querySelector('button').addEventListener('click', load);
    }
  }

  buttons.forEach(button => button.addEventListener('click', () => {
    filter = button.dataset.filter;
    buttons.forEach(item => {
      const selected = item === button;
      item.classList.toggle('active', selected);
      item.setAttribute('aria-pressed', String(selected));
    });
    render();
  }));
  load();
  return container.querySelector('h1');
}
