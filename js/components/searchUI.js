import { LINE_NAMES } from '../utils/dataUtils.js';

const RECENT_KEY = 'tt_recent_searches';
const RECENT_LIMIT = 5;

function getRecent() {
  try {
    const recent = JSON.parse(localStorage.getItem(RECENT_KEY));
    return Array.isArray(recent) ? recent : [];
  } catch { return []; }
}

function saveRecent(recent) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(recent)); }
  catch {}
}

export function initSearch({ search, onSelect, onBack, onAnyDestination }) {
  const input = document.getElementById('searchInput');
  const title = document.getElementById('searchTitle');
  const context = document.getElementById('searchContext');
  const clear = document.getElementById('btnClearSearch');
  const clearHistory = document.getElementById('btnClearRecents');
  const heading = document.getElementById('searchResultsTitle');
  const list = document.getElementById('searchResults');
  const status = document.getElementById('searchStatus');
  let options = [];
  let mode;

  function render() {
    const query = input.value.trim().toLowerCase();
    const recent = getRecent().map(item => item && options.find(s => s.code === item.code && s.line === item.line)).filter(Boolean);
    const showingRecent = !query && recent.length > 0;
    const startsWithQuery = station => station.name.toLowerCase().startsWith(query) || station.code.toLowerCase().startsWith(query);
    const matches = query
      ? options.filter(s => startsWithQuery(s) || s.name.toLowerCase().includes(query))
        .sort((a, b) => Number(startsWithQuery(b)) - Number(startsWithQuery(a)))
      : showingRecent ? recent : options;
    const results = matches.slice(0, 30);
    clear.hidden = !input.value;
    clearHistory.hidden = !!query || getRecent().length === 0;
    heading.textContent = query ? 'Search results' : showingRecent ? 'Recent stations' : 'Stations';
    list.replaceChildren();
    status.textContent = results.length ? `${matches.length} stations${matches.length > results.length ? ', showing the first 30' : ''}` : 'No matching stations';

    if (!results.length) {
      const empty = document.createElement('li');
      empty.className = 'search-placeholder';
      empty.textContent = query ? `No stations found for “${input.value.trim()}”.` : 'No stations available.';
      list.append(empty);
      return;
    }

    for (const station of results) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      const icon = document.createElement('span');
      const details = document.createElement('span');
      const name = document.createElement('span');
      const line = document.createElement('span');
      button.className = 'search-result-item';
      button.type = 'button';
      button.dataset.line = station.line;
      icon.className = 'search-result-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = station.line.startsWith('metro_') ? 'M' : LINE_NAMES[station.line][0];
      details.className = 'search-result-details';
      name.className = 'search-result-name';
      name.textContent = station.name;
      line.className = 'search-result-line';
      line.textContent = LINE_NAMES[station.line];
      details.append(name, line);
      button.append(icon, details);
      item.append(button);
      list.append(item);
      button.addEventListener('click', () => {
        const others = getRecent().filter(s => s && (s.code !== station.code || s.line !== station.line));
        saveRecent([station, ...others].slice(0, RECENT_LIMIT));
        onSelect(station, mode);
      });
    }
  }

  document.getElementById('btnSearchBack').addEventListener('click', onBack);
  clear.addEventListener('click', () => {
    input.value = '';
    render();
    input.focus();
  });
  clearHistory.addEventListener('click', () => {
    saveRecent([]);
    render();
    input.focus();
  });
  input.addEventListener('input', render);
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      list.querySelector('button')?.focus();
    }
    if (event.key === 'Enter') { event.preventDefault(); list.querySelector('button')?.click(); }
  });
  list.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const item = event.target.closest('li');
      const next = event.key === 'ArrowDown' ? item?.nextElementSibling : item?.previousElementSibling;
      (next?.querySelector('button') ?? (event.key === 'ArrowUp' ? input : null))?.focus();
    }
  });
  const any = document.getElementById('btnClearDestination');
  any.addEventListener('click', onAnyDestination);

  return (view, prefs, reset = true) => {
    mode = view;
    const destination = view === 'search-to';
    const allStations = search.getStations();
    const selectedLine = allStations.filter(s => s.line === prefs.line && (!destination || s.code !== prefs.from));
    options = destination ? selectedLine : [...selectedLine, ...allStations.filter(s => s.line !== prefs.line)];
    title.textContent = destination ? 'Choose destination' : 'Choose departure station';
    context.hidden = !destination;
    any.hidden = !destination || !prefs.to;
    if (destination) context.textContent = `${search.getByCode(prefs.from, prefs.line)?.name ?? prefs.from} · ${LINE_NAMES[prefs.line]}`;
    if (reset) input.value = '';
    render();
    return input;
  };
}
