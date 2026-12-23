/* The only file to edit for deployment settings. */
export const VERSION = '2.0.0';          // keep in step with CACHE in sw.js
/* Your Cloudflare Worker (proxy/). It holds the RailRadar key as a secret, so
   the key never appears in this app. Live delays are off until you switch them
   on in Settings; the timetable works without them. */
export const LIVE_URL = 'https://traintrack-proxy.oshwetank.workers.dev/proxy';
/* National holidays on which the railways normally run fewer trains. Any other
   day can be switched by hand in Settings. Month-day. */
export const HOLIDAYS = { '01-26': 'Republic Day', '08-15': 'Independence Day', '10-02': 'Gandhi Jayanti' };
