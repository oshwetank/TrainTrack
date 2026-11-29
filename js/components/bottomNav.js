const SCREENS = { home: 'homeView', rail: 'railView', alerts: 'alertsView', settings: 'settingsView' };

const SHEETS = {
  'search-from': ['searchContainer', 'home'],
  'search-to': ['searchContainer', 'home'],
  journey: ['journeyTracker', 'home'],
  'rail-train': ['railTrainView', 'rail'],
};

export function initBottomNav(onViewChange) {
  const nav = [...document.querySelectorAll('.bottom-nav .nav-item')];
  const screens = Object.entries(SCREENS).map(([view, id]) => [view, document.getElementById(id)]);
  const sheets = new Map(Object.values(SHEETS).map(([id, parent]) =>
    [document.getElementById(id), parent]));
  let activeHash;
  let returnFocus;
  let base = 'home';

  function render() {
    const hash = location.hash.slice(1);
    if (hash === activeHash) return;
    const [requested, ...encoded] = hash.split('/');
    const parts = encoded.map(part => {
      try { return decodeURIComponent(part); }
      catch { return ''; }
    });
    const layer = Object.hasOwn(SHEETS, requested) ? SHEETS[requested] : null;
    const view = layer || Object.hasOwn(SCREENS, requested) ? requested : 'home';
    const initial = activeHash === undefined;
    const previous = activeHash?.split('/')[0];
    const nextBase = layer?.[1] ?? view;
    const sheet = layer && document.getElementById(layer[0]);
    activeHash = hash;

    for (const dialog of sheets.keys()) {
      if (dialog !== sheet && dialog.open) dialog.close();
    }
    screens.forEach(([name, element]) => { element.hidden = name !== nextBase; });
    nav.forEach(button => {
      const current = button.dataset.view === nextBase;
      button.classList.toggle('active', current);
      if (current) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });

    if (base !== nextBase) window.scrollTo(0, 0);
    base = nextBase;
    const target = onViewChange(view, history.state?.train, parts);
    if (activeHash !== hash) return;
    if (sheet) {
      if (!sheet.open) sheet.showModal();
      sheet.scrollTop = 0;
    }

    if (!initial || view !== 'home') {
      const restoring = !layer && Object.hasOwn(SHEETS, previous) && SHEETS[previous][1] === view;
      const focus = restoring && returnFocus?.getClientRects().length ? returnFocus : target;
      focus?.focus({ preventScroll: true });
    }
    if (!layer) returnFocus = null;
  }

  function go(view, { train, parts = [], trigger, replace = false } = {}) {
    const hash = [view, ...(train ? [train.id] : parts).map(encodeURIComponent)].join('/');
    if (hash === activeHash) return;
    if (trigger) returnFocus = trigger;
    const previousView = replace ? history.state?.previousView : activeHash?.split('/')[0] || 'home';
    history[replace ? 'replaceState' : 'pushState']({ train, previousView }, '', `#${hash}`);
    render();
  }

  function backTo(target) {
    if (history.state?.previousView === target) history.back();
    else go(target, { replace: true });
  }

  for (const [sheet, parent] of sheets) {
    sheet.addEventListener('click', event => {
      if (event.target.closest('[data-sheet-done]')) backTo(parent);
    });
    sheet.addEventListener('cancel', event => {
      event.preventDefault();
      backTo(parent);
    });
  }
  nav.forEach(button => button.addEventListener('click', () => go(button.dataset.view)));
  window.addEventListener('popstate', render);
  window.addEventListener('hashchange', render);
  return { render, go, backHome: () => backTo('home'), backTo };
}
