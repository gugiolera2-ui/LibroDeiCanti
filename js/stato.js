// Dati del telefono: canti, stelline, scalette e scelte.
import { SONGS } from './songs.js';
import { watchStorage, validScalette } from './extra.js';
import { queueShared } from './banca.js';
import { S } from './condivise.js';

export function avviaStato() {
  watchStorage();
}
export const view = document.querySelector('#view');
// Canti importati da pacchetti privati: vivono solo su questo telefono.
S.importedSongs = [];
try { S.importedSongs = JSON.parse(localStorage.getItem('canti_imported') ?? '[]'); }
catch { S.importedSongs = []; }
S.songEdits = {};
try { S.songEdits = JSON.parse(localStorage.getItem('canti_edits') ?? '{}'); }
catch { S.songEdits = {}; }
S.favorites = new Set();
try { S.favorites = new Set(JSON.parse(localStorage.getItem('canti_favorites') ?? '[]')); }
catch { S.favorites = new Set(); }
S.scaletta = [];
try { S.scaletta = JSON.parse(localStorage.getItem('canti_scaletta') ?? '[]'); }
catch { S.scaletta = []; }
S.transposeMemory = {};
try { S.transposeMemory = JSON.parse(localStorage.getItem('canti_transpose') ?? '{}'); }
catch { S.transposeMemory = {}; }
S.recent = [];
try { S.recent = JSON.parse(localStorage.getItem('canti_recent') ?? '[]'); }
catch { S.recent = []; }
S.scalette = [];
try { S.scalette = validScalette(JSON.parse(localStorage.getItem('canti_scalette') ?? '[]')); }
catch { S.scalette = []; }
export function saveScalette() {
  localStorage.setItem('canti_scalette', JSON.stringify(S.scalette));
}
export const SCALETTA_KEYS = ['canti_scaletta', 'canti_scalette', 'canti_transpose', 'canti_parts'];
// La parte della Messa scelta per un canto (se messo da «Suggerisci»).
S.partChoice = {};
try { S.partChoice = JSON.parse(localStorage.getItem('canti_parts') ?? '{}') ?? {}; }
catch { S.partChoice = {}; }
export function savePartChoice() {
  localStorage.setItem('canti_parts', JSON.stringify(S.partChoice));
}
export const RESTORE_KEYS = ['canti_imported', 'canti_edits', 'canti_favorites', 'canti_recent',
  'canti_font', 'canti_leading', 'canti_chord_hl', 'canti_custom_colors', 'canti_theme', 'canti_home_style', 'canti_notation',
  'canti_rit', 'canti_hidden', 'canti_books_off', 'canti_nochords', 'canti_speed', 'canti_speeds', ...SCALETTA_KEYS];
export function saveScaletta() {
  localStorage.setItem('canti_scaletta', JSON.stringify(S.scaletta));
}
// Prossimo canto presente davvero: un id rimasto da un pacchetto
// rimosso non deve buttare fuori dal canto durante la celebrazione.
export function nextInScaletta(id) {
  const idx = S.scaletta.indexOf(id);
  if (idx === -1) return null;
  const present = new Set(allSongs().map((x) => x.id));
  return S.scaletta.slice(idx + 1).find((x) => present.has(x)) ?? null;
}
export function toggleFavorite(id) {
  if (S.favorites.has(id)) S.favorites.delete(id); else S.favorites.add(id);
  localStorage.setItem('canti_favorites', JSON.stringify([...S.favorites]));
  queueShared('favorite', { songId: id, value: S.favorites.has(id) });
}
S.hiddenSongs = new Set();
try { S.hiddenSongs = new Set(JSON.parse(localStorage.getItem('canti_hidden') ?? '[]')); }
catch { S.hiddenSongs = new Set(); }
export const allSongs = () => [...SONGS, ...S.importedSongs]
  .filter((s) => !S.hiddenSongs.has(s.id))
  .map((s) => (S.songEdits[s.id] ? { ...s, ...S.songEdits[s.id] } : s));
export const state = {
  notation: localStorage.getItem('canti_notation') ?? 'it',
  query: '', category: 'all', tempo: 'all',
  hideChords: localStorage.getItem('canti_nochords') === '1', view: 'home', songId: null, returnTo: null, transpose: 0, fontScale: Number(localStorage.getItem('canti_font') ?? 1) || 1,
  theme: localStorage.getItem('canti_theme') ?? 'pergamena', page: 0,
  leading: Number(localStorage.getItem('canti_leading') ?? 1.5) || 1.5,
  chordHl: localStorage.getItem('canti_chord_hl') === '1', more: null,
};

export const esc = (v) => String(v ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
