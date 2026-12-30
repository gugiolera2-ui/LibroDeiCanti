// Indietro, home, gruppi aperti e schermo acceso.
import { view, state } from './stato.js';
import { render } from './app.js';


// Navigazione: il tasto Indietro del telefono torna alla schermata
// precedente invece di chiudere l'app.
let homeReturn = null;
export function enterList() {
  if (state.view === 'list') return;
  homeReturn = { scroll: window.scrollY, open: openGroups() };
  state.tempo = 'all';
  state.view = 'list';
  history.pushState({ screen: 'list' }, '');
}
export function showHome() {
  state.view = 'home'; state.query = ''; state.songId = null; state.tempo = 'all';
  render();
  reopenGroups(homeReturn?.open ?? []);
  const scroll = homeReturn?.scroll ?? 0;
  requestAnimationFrame(() => window.scrollTo(0, scroll));
}
export function leaveSong() {
  const back = state.returnTo;
  state.songId = null; state.page = 0;
  if (back) {
    state.view = back.view; state.category = back.category;
    state.query = back.query;
  }
  render();
  if (back) {
    reopenGroups(back.open ?? []);
    requestAnimationFrame(() => window.scrollTo(0, back.scroll));
  }
}
export function avviaNavigazione() {
  history.scrollRestoration = 'manual';
  history.replaceState(null, '');
  window.addEventListener('popstate', () => {
    if (state.songId) leaveSong(); else if (state.view !== 'home') showHome();
  });
  document.addEventListener('visibilitychange', keepAwake);
}

// 3 Schermo sempre acceso mentre è aperto un canto (se il telefono lo consente).
let wakeLock = null;
 let wakePending = false;
export async function keepAwake() {
  if (!navigator.wakeLock || wakePending) return;
  wakePending = true;
  try {
    if (state.songId && document.visibilityState === 'visible') {
      if (!wakeLock || wakeLock.released) wakeLock = await navigator.wakeLock.request('screen');
    } else if (wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; /* batteria scarica o permesso negato */ }
  wakePending = false;
  if (!state.songId && wakeLock) keepAwake();
}

function groupName(d) {
  return d.querySelector('summary').firstChild.textContent.trim();
}
export function openGroups() {
  return [...view.querySelectorAll('details[open]')].map(groupName);
}
export function reopenGroups(names) {
  view.querySelectorAll('details').forEach((d) => {
    if (names.includes(groupName(d))) d.open = true;
  });
}
