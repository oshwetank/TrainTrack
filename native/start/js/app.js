/* The Android app opens here first. Version 1.x left a service worker on phones that keeps
   showing its own old screens, whatever is installed on top. It answers this address with its
   old page too, but that page then loads THIS file, which removes it and opens the new app. */
(async () => {
  try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch { /* none */ }
  try { for (const k of await caches.keys()) await caches.delete(k); } catch { /* none */ }
  location.replace('/');
})();
