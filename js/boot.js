try {
  const theme = JSON.parse(localStorage.getItem('__theme'));
  if (theme === true || theme === 'dark') document.documentElement.dataset.theme = 'dark';
  else if (theme === false || theme === 'light') document.documentElement.dataset.theme = 'light';
} catch (e) {}

if (location.hostname !== 'traintrack.invalid' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // Relative path resolves correctly regardless of hosting base (root or /TrainTrack/)
    navigator.serviceWorker.register('./sw.js')
      .then(reg => console.log('[SW] Registered:', reg.scope))
      .catch(err => console.warn('[SW] Registration failed:', err));
  });
}
