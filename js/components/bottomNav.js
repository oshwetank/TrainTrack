/**
 * View router + bottom navigation (ISM-07).
 *
 * The router is the single owner of which view is on screen: home, the
 * journey tracker, the search overlay, alerts or settings. Nothing else sets
 * a view container's `display`. Exactly one view is visible at a time;
 * transitions come from routeTransition() in stateMachines.js, and each view
 * can register onShow/onHide hooks for its own setup and teardown (e.g. the
 * tracker stops its timer and closes its session when it is hidden — however
 * it is left).
 */

import { initAlertsView }   from './alertsView.js';
import { initSettingsView } from './settingsView.js';
import { routeTransition }  from '../utils/stateMachines.js';

const VIEW_EL = {
  home:     () => document.querySelector('.home-container'),
  tracker:  () => document.getElementById('journeyTracker'),
  search:   () => document.getElementById('searchContainer'),
  alerts:   () => document.getElementById('alertsView'),
  settings: () => document.getElementById('settingsView'),
};
const VIEW_DISPLAY = { search: 'flex' };          /* default: block */
const FADES        = new Set(['alerts', 'settings']);

let _current = 'home';
const _scrollY = {};   /* last scroll position per view (only Home is restored) */
const _hooks = {
  alerts:   { onShow: el => initAlertsView(el) },
  settings: { onShow: el => initSettingsView(el) },
};

/** Add onShow/onHide hooks for a view (merged with any already set) */
export function registerViewHooks(view, hooks) {
  _hooks[view] = { ...(_hooks[view] ?? {}), ...hooks };
}

export function currentView() {
  return _current;
}

function _syncNav(navView) {
  document.querySelectorAll('.bottom-nav .nav-item').forEach(n => {
    const active = n.dataset.view === navView;
    n.classList.toggle('active', active);
    if (active) n.setAttribute('aria-current', 'page');
    else        n.removeAttribute('aria-current');
  });
}

/** Show `view`, hiding whichever view is current. No-op if already shown. */
export function showView(view) {
  const t = routeTransition(_current, view);
  if (!t) return false;

  const prevEl = VIEW_EL[t.hide]();
  _scrollY[t.hide] = window.scrollY;
  _current = t.show;                       /* commit first: hooks may route again */

  if (prevEl) {
    prevEl.style.display = 'none';
    prevEl.classList.remove('view-active');
  }
  _hooks[t.hide]?.onHide?.(prevEl);

  const el = VIEW_EL[t.show]();
  if (el) {
    el.style.display = VIEW_DISPLAY[t.show] ?? 'block';
    if (FADES.has(t.show)) {
      /* Double rAF puts the element in the render tree at opacity 0 before
         the transition. Guard: only if this view is still current (ISM-07a). */
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (_current === t.show) el.classList.add('view-active');
      }));
    }
  }
  _syncNav(t.nav);
  /* Open every screen at its top (the tracker used to open halfway down,
     wherever the train list had been scrolled); return to Home where you were */
  window.scrollTo(0, t.show === 'home' ? (_scrollY.home ?? 0) : 0);
  _hooks[t.show]?.onShow?.(el);
  return true;
}

export function initBottomNav() {
  ['alertsView', 'settingsView'].forEach(id => {
    document.getElementById(id)?.classList.add('view-transition');
  });

  /* Start from a known state: only home visible */
  Object.entries(VIEW_EL).forEach(([view, getEl]) => {
    const el = getEl();
    if (el && view !== 'home') el.style.display = 'none';
  });
  _current = 'home';
  _syncNav('home');

  document.querySelectorAll('.bottom-nav .nav-item').forEach(item => {
    item.addEventListener('click', () => showView(item.dataset.view));
  });
}

/** Kept for existing callers: return to the home view */
export function setActiveViewToHome() {
  showView('home');
}
