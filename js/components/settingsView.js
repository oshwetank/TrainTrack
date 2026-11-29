export function initSettingsView(container, { prefs, version, onChange, onRemindersEnabled }) {
  const darkMode = prefs.theme === null
    ? matchMedia('(prefers-color-scheme: dark)').matches
    : prefs.theme === true || prefs.theme === 'dark';
  let walkTime = Math.min(60, Math.max(1, Number(prefs.walkTime) || 10));

  function toggle(id, name, description, value) {
    return `<button type="button" class="setting-row setting-toggle" id="${id}" role="switch" aria-checked="${value}" aria-labelledby="${id}-name" aria-describedby="${id}-desc">
      <span class="setting-label">
        <span class="setting-name" id="${id}-name">${name}</span>
        <span class="setting-desc" id="${id}-desc">${description}</span>
      </span>
      <span class="toggle-switch" aria-hidden="true"></span>
    </button>`;
  }

  container.innerHTML = `
    <header class="view-header"><h1 tabindex="-1">Settings</h1></header>
    <div class="settings-list">
      <section class="settings-section">
        <h2 class="settings-section-title">Display</h2>
        ${toggle('toggle-clock', '24-hour clock', 'Use 24-hour time for schedules', prefs.clock24)}
        ${toggle('toggle-theme', 'Dark mode', 'Use a dark colour scheme', darkMode)}
      </section>
      <section class="settings-section">
        <h2 class="settings-section-title">Journey</h2>
        <div class="setting-row">
          <div class="setting-label">
            <span class="setting-name">Walk time to station</span>
            <span class="setting-desc">Used for departure reminders</span>
          </div>
          <div class="walk-time-control">
            <button type="button" class="walk-btn" id="walkMinus" aria-label="Decrease walk time">−</button>
            <output class="walk-value" id="walkValue" aria-label="Walk time"></output>
            <button type="button" class="walk-btn" id="walkPlus" aria-label="Increase walk time">+</button>
          </div>
        </div>
        ${toggle('toggle-autoref', 'Auto-refresh live data', 'Refresh live train status every 60 seconds', prefs.autoref)}
        <div class="setting-row">
          <div class="setting-label">
            <span class="setting-name">Departure reminders</span>
            <span class="setting-desc" id="reminderStatus" role="status"></span>
          </div>
          <button type="button" class="btn btn-secondary" id="enableReminders">Enable</button>
        </div>
      </section>
      <section class="settings-section">
        <h2 class="settings-section-title">About</h2>
        <a class="setting-row" href="./privacy.html">Privacy policy</a>
        <div class="setting-row no-interact"><span class="setting-name">Version</span><span class="setting-value-text">v${version}</span></div>
        <div class="setting-row no-interact"><span class="setting-name">Data source</span><span class="setting-value-text">RailRadar and bundled timetables</span></div>
      </section>
    </div>`;

  function wireToggle(id, onToggle) {
    const control = container.querySelector(`#${id}`);
    control.addEventListener('click', () => {
      const next = control.getAttribute('aria-checked') !== 'true';
      control.setAttribute('aria-checked', String(next));
      onToggle(next);
    });
  }

  wireToggle('toggle-clock', clock24 => onChange({ clock24 }));
  wireToggle('toggle-autoref', autoref => onChange({ autoref }));
  wireToggle('toggle-theme', dark => {
    const theme = dark ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    onChange({ theme });
  });

  const decrease = container.querySelector('#walkMinus');
  const increase = container.querySelector('#walkPlus');
  const value = container.querySelector('#walkValue');
  function renderWalkTime() {
    value.value = `${walkTime} min`;
    decrease.disabled = walkTime === 1;
    increase.disabled = walkTime === 60;
  }
  function changeWalkTime(delta) {
    walkTime = Math.min(60, Math.max(1, walkTime + delta));
    renderWalkTime();
    onChange({ walkTime });
  }
  decrease.addEventListener('click', () => changeWalkTime(-1));
  increase.addEventListener('click', () => changeWalkTime(1));
  renderWalkTime();

  const enable = container.querySelector('#enableReminders');
  const status = container.querySelector('#reminderStatus');
  function renderReminderPermission() {
    const permission = window.Notification?.permission;
    enable.hidden = permission !== 'default';
    status.textContent = ({
      granted: 'Enabled while TrainTrack is open',
      denied: 'Blocked in your browser settings',
      default: 'Get a reminder while TrainTrack is open',
    })[permission] ?? 'Unavailable in this browser';
  }
  enable.addEventListener('click', async () => {
    enable.disabled = true;
    try {
      if (await Notification.requestPermission() === 'granted') onRemindersEnabled();
    } catch {
      status.textContent = 'Could not request notification permission';
      enable.disabled = false;
      return;
    }
    enable.disabled = false;
    renderReminderPermission();
  });
  renderReminderPermission();
  return container.querySelector('h1');
}
