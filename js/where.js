/* Asking the phone where it is. When that fails, say why, and lead the person to the switch that is off. */
import { sheet, icon, $ } from './ui.js';
const ua = navigator.userAgent || '', IOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), ANDROID = /Android/.test(ua);
/* Our own small piece in the Android app: it can see the location switch, and open it. */
const phone = () => window.Capacitor?.Plugins?.Phone;
const ask = o => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => ok([p.coords.latitude, p.coords.longitude]), no, o) : no(new Error('none')));
/* A precise answer first. Indoors that can fail, so then take a rough one. */
export const locate = (age = 30000) => ask({ enableHighAccuracy: true, timeout: 12000, maximumAge: age }).catch(e => { if (e?.code === 1 || !e?.code) throw e; return ask({ enableHighAccuracy: false, timeout: 8000, maximumAge: age && 120000 }); });

const app = () => !!window.Capacitor, home = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const HELP = {
  off: () => ['Switch on location', 'Your phone’s location is off, so the app cannot tell where you are.', IOS ? ['Open Settings, then Privacy & Security, then Location Services', 'Switch it on at the top'] : ANDROID ? ['Swipe down from the top of the screen', 'Tap Location so that it lights up'] : ['On Windows: Settings, Privacy & security, Location', 'Switch on location services, for the browser too']],
  blocked: () => ['Allow location', IOS ? 'Location is off, or not allowed for this app.' : 'This app is not allowed to use your location yet.', IOS ? ['Open Settings, then Privacy & Security, then Location Services, and check that it is on', `In the same list tap ${app() ? 'TrainTrack' : 'Safari Websites'} and choose While Using the App`] : ANDROID ? home() ? ['Hold the TrainTrack icon on your home screen and tap App info', 'Tap Permissions, then Location, then Allow'] : ['Tap the small icon left of the web address', 'Tap Permissions, then Location, and choose Allow'] : ['Click the small icon left of the web address', 'Set Location to Allow']],
  weak: () => ['No location yet', 'Your phone could not work out where it is. This happens indoors and in tunnels.', ['Check that Location is switched on', 'Go near a window or door']],
  none: () => ['No location here', 'This device cannot tell where it is. Choose your station from the list instead.', []],
};
/* Resolves true when it is worth trying again. */
function help(kind) {
  const [title, text, steps] = HELP[kind](), P = phone(), go = P && kind === 'off' ? ['Turn on location', () => P.openLocation()] : P && kind === 'blocked' ? ['Open app settings', () => P.openApp()] : app() && IOS && kind === 'blocked' ? ['Open Settings', () => new Promise(r => { document.addEventListener('visibilitychange', function f() { if (!document.hidden) { document.removeEventListener('visibilitychange', f); r(); } }); window.open('app-settings:'); })] : null;
  return new Promise(done => {
    const d = sheet(title, `<div class="askloc"><span class="bigpin" aria-hidden="true">${icon('pin')}</span><p>${text}</p></div>${go ? '' : steps.length ? `<ol class="steps">${steps.map(s => `<li>${s}</li>`).join('')}</ol>` : ''}${kind === 'none' ? '' : `<button class="btn main" data-try>${go ? go[0] : 'Try again'}</button>`}<button class="btn quiet" data-close>${kind === 'none' ? 'OK' : 'Not now'}</button><p class="small muted">Your exact location stays on this phone.</p>`, true);
    let ok = false; d.addEventListener('close', () => done(ok)); const t = $('[data-try]', d); if (t) t.onclick = async () => { t.disabled = true; if (go) await Promise.resolve(go[1]()).catch(() => {}); ok = true; d.close(); };
  });
}
const closed = why => Object.assign(new Error('closed'), { closed: true, why });
/* Is the phone's own location switch on? true, false, or null when a web page cannot see it. */
export const switchedOn = async () => { try { const s = await phone()?.location?.(); return s ? s.on : null; } catch { return null; } };
/* Android can switch it on with one tap, without leaving the app. Older phones get the sheet that opens Settings. */
async function turnOn() { const P = phone(); if (!P?.turnOnLocation) return help('off'); try { return (await P.turnOnLocation()).on === true; } catch { return help('off'); } }
const permission = async () => { try { return (await navigator.permissions.query({ name: 'geolocation' })).state; } catch { return ''; } };
/* Where am I? Asks for the switch to be turned on when it is off. Fails only when the person says "not now". */
export async function findMe(age) {
  for (;;) {
    const s = await Promise.resolve(phone()?.location?.()).catch(() => null); if (s && s.on === false) { if (!await turnOn()) throw closed('off'); continue; }
    try { return await locate(age); } catch (e) {
      const kind = !navigator.geolocation ? 'none' : e?.code === 1 ? !s && await permission() === 'granted' ? 'off' : 'blocked' : e?.code === 2 && !s ? 'off' : 'weak';
      if (!await help(kind) || kind === 'none') throw closed(kind);
    }
  }
}
/* Has the person already said yes? Then following can go on by itself after the app was closed. */
export const allowed = async () => { try { const s = await phone()?.location?.(); if (s) return s.on && s.allowed; return (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted'; } catch { return false; } };
/* A rough place without asking anything, or null. Only for people who said yes to sharing (js/people.js). */
export const quietly = async () => { if (!await allowed()) return null; try { return await ask({ enableHighAccuracy: false, timeout: 5000, maximumAge: 300000 }); } catch { return null; } };
/* Lets the phone put its own question once, after a yes. Whatever the answer is, it is fine. */
export const prompt = () => ask({ enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }).catch(() => null);
