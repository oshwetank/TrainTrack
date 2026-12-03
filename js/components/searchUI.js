import { escapeHTML } from '../utils/dataUtils.js';
import { showView, registerViewHooks, currentView } from './bottomNav.js';

/**
 * Station picker for the journey card's From and To fields.
 * Visibility is owned by the router (bottomNav.js); this module only fills
 * and reads the overlay. Stations are listed once per name, with every line
 * they are on ("Andheri — Western · Harbour · Metro 1").
 */

const RECENT_KEY   = 'tt_recent_searches';
const RECENT_LIMIT = 6;

/* Shown before typing, after any recent picks */
const POPULAR = ['Churchgate', 'Dadar', 'Andheri', 'Borivali', 'CSMT', 'Thane', 'Kurla', 'Panvel', 'Vashi', 'Ghatkopar'];

const LINE_LABEL = {
  western: 'Western', central: 'Central', harbour: 'Harbour', trans_harbour: 'Trans-Harbour',
  metro_aqua: 'Metro 1', metro_red: 'Metro 2A', metro_yellow: 'Metro 7',
};

function _getRecent() {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY)) ?? []; }
  catch { return []; }
}

function _addRecent(station) {
  const recent = _getRecent().filter(s => s.name !== station.name);
  recent.unshift({ code: station.code, name: station.name, line: station.line });
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(recent.slice(0, RECENT_LIMIT))); }
  catch {}
}

let _open = () => {};

/** Open the picker for 'from' or 'to' */
export function openStationSearch(field) {
  _open(field === 'to' ? 'to' : 'from');
}

export function initSearch(App, Store, SearchModule) {
  const searchContainer = document.getElementById('searchContainer');
  const btnSearchBack   = document.getElementById('btnSearchBack');
  const searchInput     = document.getElementById('searchInput');
  const btnClearSearch  = document.getElementById('btnClearSearch');
  const searchResults   = document.getElementById('searchResults');
  const searchTitle     = document.getElementById('searchTitle');

  if (!searchContainer || !searchInput) return;

  let field = 'from';

  registerViewHooks('search', {
    onShow: () => {
      searchInput.setAttribute('aria-expanded', 'true');
      setTimeout(() => { if (currentView() === 'search') searchInput.focus(); }, 50);
      renderResults(searchInput.value);
    },
    onHide: () => searchInput.setAttribute('aria-expanded', 'false'),
  });

  _open = (f) => {
    field = f;
    const label = f === 'to' ? 'Where are you going?' : 'Where are you starting from?';
    if (searchTitle) searchTitle.textContent = label;
    searchInput.placeholder = f === 'to' ? 'To station (e.g. Churchgate)' : 'From station (e.g. Andheri)';
    searchInput.setAttribute('aria-label', label);
    searchInput.value = '';
    btnClearSearch.style.display = 'none';
    showView('search');
  };

  function closeSearch() { showView('home'); }

  function clearSearch() {
    searchInput.value = '';
    searchInput.focus();
    btnClearSearch.style.display = 'none';
    renderResults('');
  }

  function handleStationSelect(station) {
    _addRecent(station);
    const prefs = Store.getPrefs();
    if (field === 'to') {
      Store.savePrefs({ to: station.code });
    } else {
      /* Picking the current To as From would make an empty trip: swap instead */
      const swap = SearchModule.nameOf(prefs.to) === station.name;
      Store.savePrefs({ from: station.code, to: swap ? prefs.from : prefs.to });
    }
    closeSearch();
    window.dispatchEvent(new CustomEvent('traintrack:station-changed'));
    /* After choosing From, go straight on to To if it isn't set yet */
    if (field === 'from' && !Store.getPrefs().to) setTimeout(() => _open('to'), 0);
  }

  function _lineChips(lines) {
    return lines.map(l => `<span class="line-chip line-${escapeHTML(l.replace(/_/g, '-'))}">${escapeHTML(LINE_LABEL[l] ?? l)}</span>`).join('');
  }

  function _buildResultItem(station, isRecent = false) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `search-result-item${isRecent ? ' search-result-recent' : ''}`;
    el.innerHTML = `
      <div class="search-result-details">
        <span class="search-result-name">${escapeHTML(station.name)}</span>
        <span class="search-result-lines">${_lineChips(station.lines ?? [station.line])}</span>
      </div>`;
    el.addEventListener('click', () => handleStationSelect(station));
    return el;
  }

  function _heading(text) {
    const h = document.createElement('p');
    h.className = 'search-section-title';
    h.textContent = text;
    return h;
  }

  function renderResults(query) {
    searchResults.innerHTML = '';

    if (!query) {
      const recent = _getRecent()
        .map(r => SearchModule.queryNames(r.name).find(s => s.name === r.name))
        .filter(Boolean);
      const shown = new Set(recent.map(s => s.name));
      const popular = POPULAR
        .map(n => SearchModule.queryNames(n).find(s => s.name === n))
        .filter(s => s && !shown.has(s.name));
      if (recent.length) {
        searchResults.appendChild(_heading('Recent'));
        recent.forEach(s => searchResults.appendChild(_buildResultItem(s, true)));
      }
      if (popular.length) {
        searchResults.appendChild(_heading('Popular stations'));
        popular.forEach(s => searchResults.appendChild(_buildResultItem(s)));
      }
      return;
    }

    const results = SearchModule.queryNames(query);
    if (results.length === 0) {
      searchResults.innerHTML = `
        <div class="search-placeholder">
          <span class="search-icon" aria-hidden="true">🚫</span>
          <p>No stations found for "${escapeHTML(query)}"</p>
        </div>`;
      return;
    }

    results.forEach(s => searchResults.appendChild(_buildResultItem(s, false)));
  }

  btnSearchBack.addEventListener('click', closeSearch);
  btnClearSearch.addEventListener('click', clearSearch);

  searchInput.addEventListener('input', (e) => {
    const val = e.target.value;
    btnClearSearch.style.display = val.length > 0 ? 'block' : 'none';
    renderResults(val);
  });
}
