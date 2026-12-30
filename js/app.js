// Libro dei Canti — testi con accordi, trasposizione e notazione IT/INT.
import { openPrintDialog, keepChordsWithText } from './print.js';
import { SONGS } from './songs.js';
import {
  capoSuggestion, isMinorKey, keyName, keyPc, transposeChord, parseChord, transposeFreeChordLine, unwrapBracketAnnotations, mergeChordLine,
} from './chords.js';
import { backupCounts, buildBackup, migrateAliases, parseBackup } from './backup.js';
import { almost, hash, inTempo, watchStorage, itDate, offerUndo, shareText, snapshot, TEMPI, undoLast,
  validScalette } from './extra.js';
import { diagram } from './diagrammi.js';
import { PARTS, liturgicalDay, nextCelebration, partsFor, rank } from './liturgia.js';
import { fileIdFromLink, newEntry, pickFile, signIn, syncNow } from './drive.js';
import { addedSongs, deriveEdits, deriveFavorites, mergeEntries,
  seedDescriptors } from './sync.js';

watchStorage();
const view = document.querySelector('#view');
// Canti importati da pacchetti privati: vivono solo su questo telefono.
let importedSongs = [];
try { importedSongs = JSON.parse(localStorage.getItem('canti_imported') ?? '[]'); }
catch { importedSongs = []; }
let songEdits = {};
try { songEdits = JSON.parse(localStorage.getItem('canti_edits') ?? '{}'); }
catch { songEdits = {}; }
let favorites = new Set();
try { favorites = new Set(JSON.parse(localStorage.getItem('canti_favorites') ?? '[]')); }
catch { favorites = new Set(); }
let scaletta = [];
try { scaletta = JSON.parse(localStorage.getItem('canti_scaletta') ?? '[]'); }
catch { scaletta = []; }
let transposeMemory = {};
try { transposeMemory = JSON.parse(localStorage.getItem('canti_transpose') ?? '{}'); }
catch { transposeMemory = {}; }
let recent = [];
try { recent = JSON.parse(localStorage.getItem('canti_recent') ?? '[]'); }
catch { recent = []; }
let scalette = [];
try { scalette = validScalette(JSON.parse(localStorage.getItem('canti_scalette') ?? '[]')); }
catch { scalette = []; }
function saveScalette() {
  localStorage.setItem('canti_scalette', JSON.stringify(scalette));
}
const SCALETTA_KEYS = ['canti_scaletta', 'canti_scalette', 'canti_transpose', 'canti_parts'];
// La parte della Messa scelta per un canto (se messo da «Suggerisci»).
let partChoice = {};
try { partChoice = JSON.parse(localStorage.getItem('canti_parts') ?? '{}') ?? {}; }
catch { partChoice = {}; }
function savePartChoice() {
  localStorage.setItem('canti_parts', JSON.stringify(partChoice));
}
const RESTORE_KEYS = ['canti_imported', 'canti_edits', 'canti_favorites', 'canti_recent',
  'canti_font', 'canti_leading', 'canti_chord_hl', 'canti_custom_colors', 'canti_theme', 'canti_home_style', 'canti_notation',
  'canti_rit', 'canti_hidden', 'canti_books_off', 'canti_nochords', 'canti_speed', ...SCALETTA_KEYS];
function saveScaletta() {
  localStorage.setItem('canti_scaletta', JSON.stringify(scaletta));
}
// Prossimo canto presente davvero: un id rimasto da un pacchetto
// rimosso non deve buttare fuori dal canto durante la celebrazione.
function nextInScaletta(id) {
  const idx = scaletta.indexOf(id);
  if (idx === -1) return null;
  const present = new Set(allSongs().map((x) => x.id));
  return scaletta.slice(idx + 1).find((x) => present.has(x)) ?? null;
}
function toggleFavorite(id) {
  if (favorites.has(id)) favorites.delete(id); else favorites.add(id);
  localStorage.setItem('canti_favorites', JSON.stringify([...favorites]));
  queueShared('favorite', { songId: id, value: favorites.has(id) });
}
let hiddenSongs = new Set();
try { hiddenSongs = new Set(JSON.parse(localStorage.getItem('canti_hidden') ?? '[]')); }
catch { hiddenSongs = new Set(); }
const allSongs = () => [...SONGS, ...importedSongs]
  .filter((s) => !hiddenSongs.has(s.id))
  .map((s) => (songEdits[s.id] ? { ...s, ...songEdits[s.id] } : s));
const state = {
  notation: localStorage.getItem('canti_notation') ?? 'it',
  query: '', category: 'all', tempo: 'all',
  hideChords: localStorage.getItem('canti_nochords') === '1', view: 'home', songId: null, returnTo: null, transpose: 0, fontScale: Number(localStorage.getItem('canti_font') ?? 1) || 1,
  theme: localStorage.getItem('canti_theme') ?? 'pergamena', page: 0,
  leading: Number(localStorage.getItem('canti_leading') ?? 1.5) || 1.5,
  chordHl: localStorage.getItem('canti_chord_hl') === '1', more: null,
};

const esc = (v) => String(v ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;');

function setNotation(notation) {
  state.notation = notation;
  localStorage.setItem('canti_notation', notation);
  document.querySelector('#notation-it').classList.toggle('active', notation === 'it');
  document.querySelector('#notation-int').classList.toggle('active', notation === 'int');
  render();
}
document.querySelector('#notation-it').addEventListener('click', () => setNotation('it'));
document.querySelector('#notation-int').addEventListener('click', () => setNotation('int'));

const THEMES = [
  ['pergamena', '📜 Pergamena', '#e8d8b0', '#2c1a08'],
  ['steampunk', '⚙️ Steampunk', '#1a1a1a', '#f0e2c4'],
  ['bosco', '🌲 Bosco', '#0d1a0d', '#d8f0c8'],
  ['drago', '🐉 Drago', '#1a0808', '#f2d8d8'],
  ['ghiaccio', '❄️ Ghiaccio', '#080e1a', '#d8eaf8'],
  ['avvento', '🕯️ Avvento', '#160f24', '#e6dcf8'],
  ['scuro', '🌑 Scuro', '#000000', '#f2f2f2'],
];
// Colori personalizzati: fondo, testo, accordi.
let customColors = {};
try { customColors = JSON.parse(localStorage.getItem('canti_custom_colors') ?? '{}'); }
catch { customColors = {}; }
// I selettori colore devono mostrare il colore effettivo del tema quando
// non c'è un personalizzato: altrimenti restano sul vecchio colore e
// risceglierlo non genera nessun evento, quindi non viene salvato.
function syncColorPickers() {
  const cs = getComputedStyle(document.documentElement);
  const effective = {
    bg: customColors.bg ?? cs.getPropertyValue('--bg').trim(),
    text: customColors.text ?? cs.getPropertyValue('--text').trim(),
    chord: customColors.chord ?? cs.getPropertyValue('--accent').trim(),
  };
  for (const [id, key] of [['#color-bg', 'bg'], ['#color-text', 'text'],
                           ['#color-chord', 'chord']]) {
    const input = document.querySelector(id);
    if (input && /^#[0-9a-f]{6}$/i.test(effective[key])) input.value = effective[key];
  }
}
function setTheme(theme, keepCustom = false) {
  state.theme = theme;
  // Un tema predefinito azzera i colori personalizzati: in memoria,
  // in archivio e nei selettori, o il prossimo salvataggio li resuscita.
  for (const v of ['--bg', '--card', '--text', '--chord']) {
    document.documentElement.style.removeProperty(v);
  }
  if (!keepCustom) {
    for (const k of Object.keys(customColors)) delete customColors[k];
    localStorage.removeItem('canti_custom_colors');
  }
  localStorage.setItem('canti_theme', theme);
  document.documentElement.dataset.theme = theme;
  const bg = getComputedStyle(document.documentElement)
    .getPropertyValue('--bg').trim();
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', bg);
  document.querySelectorAll('.theme-swatch').forEach((el) =>
    el.classList.toggle('active', el.dataset.theme === theme));
  syncColorPickers();
}
const swatches = document.querySelector('#theme-swatches');
swatches.innerHTML = THEMES.map(([id, label, bg, fg]) =>
  `<button type="button" class="theme-swatch" data-theme="${id}"
     style="background:${bg};color:${fg}">${label}</button>`).join('');
swatches.querySelectorAll('.theme-swatch').forEach((el) =>
  el.addEventListener('click', () => setTheme(el.dataset.theme)));
document.querySelector('#settings-open').addEventListener('click', () =>
{ renderBooks(); document.querySelector('#settings').showModal(); });
setTheme(state.theme, true);
// Stile dei riquadri della home: solo aspetto, cambia subito via CSS.
function setHomeStyle(style) {
  const value = style === 'vetrate' ? 'vetrate' : 'riquadri';
  localStorage.setItem('canti_home_style', value);
  document.documentElement.dataset.home = value;
  document.querySelectorAll('[data-home-style]').forEach((b) => {
    b.classList.toggle('active', b.dataset.homeStyle === value);
    b.setAttribute('aria-pressed', String(b.dataset.homeStyle === value));
  });
}
setHomeStyle(localStorage.getItem('canti_home_style'));
document.querySelectorAll('[data-home-style]').forEach((b) =>
  b.addEventListener('click', () => setHomeStyle(b.dataset.homeStyle)));
function applyCustomColors() {
  const root = document.documentElement.style;
  if (customColors.bg) { root.setProperty('--bg', customColors.bg);
    root.setProperty('--card', customColors.bg); }
  if (customColors.text) root.setProperty('--text', customColors.text);
  if (customColors.chord) root.setProperty('--chord', customColors.chord);
  syncColorPickers();
}
for (const [id, key] of [['#color-bg', 'bg'], ['#color-text', 'text'],
                         ['#color-chord', 'chord']]) {
  const save = (e) => {
    customColors[key] = e.target.value;
    localStorage.setItem('canti_custom_colors', JSON.stringify(customColors));
    applyCustomColors();
  };
  document.querySelector(id)?.addEventListener('input', save);
  document.querySelector(id)?.addEventListener('change', save);
}
document.querySelector('#color-reset')?.addEventListener('click', () => {
  for (const k of Object.keys(customColors)) delete customColors[k];
  setTheme(state.theme);
});
applyCustomColors();
// --- Editor canti con validazione ---
const editDialog = document.querySelector('#edit-dialog');
function validateSong(title, key, body) {
  const errors = [];
  if (!title.trim()) errors.push('Titolo mancante.');
  if (!body.trim()) errors.push('Testo vuoto.');
  if (!parseChord(key)) errors.push(`Tonalità non riconosciuta: "${key}".`);
  const open = (body.match(/\[/g) ?? []).length;
  const close = (body.match(/\]/g) ?? []).length;
  if (open !== close) errors.push(`Parentesi quadre sbilanciate: ${open} aperte, ${close} chiuse.`);
  const unknown = new Set();
  for (const line of body.split('\n')) {
    for (const m of unwrapBracketAnnotations(line).matchAll(/\[([^\]]+)\]/g)) {
      if (!parseChord(m[1])) unknown.add(m[1]);
    }
  }
  if (unknown.size) errors.push('Accordi non riconosciuti: ' + [...unknown].join(', '));
  return errors;
}
function openEditor() {
  const song = allSongs().find((x) => x.id === state.songId);
  if (!song) return;
  document.querySelector('#edit-title').value = song.title;
  document.querySelector('#edit-category').value = song.category;
  document.querySelector('#category-list').innerHTML =
    [...LITURGICAL_ORDER, 'Canti vari'].map((c) =>
      `<option value="${esc(c)}">`).join('');
  document.querySelector('#edit-key').value = song.key;
  document.querySelector('#edit-body').value = song.body;
  document.querySelector('#edit-errors').textContent = '';
  editDialog.showModal();
}
// L'intestazione di un elenco aperto resta ferma sotto il titolo dell'app.
// Chiudendolo da in fondo, si torna alla sua riga invece di restare spersi.
const header = document.querySelector('header');
new ResizeObserver(() => document.documentElement.style
  .setProperty('--header-h', `${header.offsetHeight}px`)).observe(header);
view.addEventListener('click', (e) => {
  const summary = e.target.closest('.area > details[open] > summary');
  if (!summary) return;
  const group = summary.parentElement;
  if (group.getBoundingClientRect().top < header.offsetHeight) {
    requestAnimationFrame(() => group.scrollIntoView({ block: 'start' }));
  }
});
document.addEventListener('click', (e) => {
  const sectionBtn = e.target.closest('[data-section]');
  if (sectionBtn) {
    state.category = sectionBtn.dataset.section;
    state.view = 'list'; renderList(); return;
  }
  const favStar = e.target.closest('[data-fav]');
  if (favStar) {
    e.stopPropagation(); toggleFavorite(favStar.dataset.fav); render(); return;
  }
  const addBtn = e.target.closest('[data-scaletta-add]');
  if (addBtn) {
    e.stopPropagation();
    const id = addBtn.dataset.scalettaAdd;
    toggleInScaletta(id); render(); return;
  }
  const removeBtn = e.target.closest('[data-scaletta-remove]');
  if (removeBtn) {
    e.stopPropagation();
    scaletta = scaletta.filter((x) => x !== removeBtn.dataset.scalettaRemove);
    saveScaletta(); state.songId = null; render(); return;
  }
  if (e.target.id === 'scaletta-clear') {
    if (confirm('Svuotare la scaletta della celebrazione?')) {
      snapshot('Svuota scaletta', SCALETTA_KEYS);
      scaletta = []; partChoice = {}; savePartChoice(); saveScaletta(); renderHome(); offerUndo('Scaletta svuotata');
    }
    return;
  }
  const moveBtn = e.target.closest('[data-scaletta-move]');
  if (moveBtn) {
    e.stopPropagation();
    const i = scaletta.indexOf(moveBtn.dataset.scalettaMove);
    const j = i + Number(moveBtn.dataset.dir);
    if (i >= 0 && j >= 0 && j < scaletta.length) {
      [scaletta[i], scaletta[j]] = [scaletta[j], scaletta[i]];
      saveScaletta(); state.songId = null; render();
    }
    return;
  }
  const songBtn = e.target.closest('[data-song]');
  if (songBtn && state.songId !== songBtn.dataset.song && !e.target.closest('[data-fav]') && !e.target.closest('[data-scaletta-remove]') && !e.target.closest('[data-scaletta-add]') && !e.target.closest('[data-scaletta-move]')) {
    state.returnTo = { view: state.view, category: state.category,
      query: state.query, scroll: window.scrollY, open: openGroups() };
    state.songId = songBtn.dataset.song; state.transpose = transposeMemory[state.songId] ?? 0;
    recent = [state.songId, ...recent.filter((x) => x !== state.songId)].slice(0, 8);
    localStorage.setItem('canti_recent', JSON.stringify(recent));
    history.pushState({ screen: 'song' }, '');
    render();
    window.scrollTo(0, 0); return;
  }
  if (e.target.id === 'edit-song') openEditor();
  if (e.target.id === 'fav-song') {
    toggleFavorite(state.songId);
    e.target.textContent = favorites.has(state.songId) ? '⭐' : '☆';
  }
});
document.querySelector('#edit-validate').addEventListener('click', () => {
  const errors = validateSong(
    document.querySelector('#edit-title').value,
    document.querySelector('#edit-key').value,
    document.querySelector('#edit-body').value);
  document.querySelector('#edit-errors').textContent =
    errors.length ? '⚠️ ' + errors.join(' ') : '✓ Tutto valido: accordi riconosciuti, parentesi bilanciate.';
});
document.querySelector('#edit-hide').addEventListener('click', () => {
  if (!confirm('Nascondere questo canto dagli elenchi? Potrai farlo ricomparire dal backup o cancellando i dati.')) return;
  hiddenSongs.add(state.songId);
  localStorage.setItem('canti_hidden', JSON.stringify([...hiddenSongs]));
  editDialog.close(); state.songId = null; state.view = 'home'; render();
});
document.querySelector('#edit-save').addEventListener('click', () => {
  const title = document.querySelector('#edit-title').value;
  const category = document.querySelector('#edit-category').value;
  const key = document.querySelector('#edit-key').value;
  const body = document.querySelector('#edit-body').value;
  const errors = validateSong(title, key, body);
  if (errors.length) {
    document.querySelector('#edit-errors').textContent = '⚠️ ' + errors.join(' ');
    return;
  }
  const current = allSongs().find((x) => x.id === state.songId);
  const lines = (v) => String(v ?? '').replace(/\r\n?/g, '\n');
  const patch = Object.fromEntries(Object.entries({ title, category, key, body })
    .filter(([field, value]) => lines(value) !== lines(current?.[field])));
  if (Object.keys(patch).length) {
    songEdits[state.songId] = { ...songEdits[state.songId], ...patch };
    localStorage.setItem('canti_edits', JSON.stringify(songEdits));
    queueShared('edit', { songId: state.songId, patch, base: dbEntries.length });
  }
  editDialog.close();
  render();
});
document.querySelector('#edit-reset').addEventListener('click', () => {
  const id = state.songId;
  // Originale grezzo: i 24 pubblici da SONGS, gli importati dalla base
  // (che resta grezza anche online: le modifiche stanno nel registro).
  const original = SONGS.find((x) => x.id === id)
    ?? importedSongs.find((x) => x.id === id);
  delete songEdits[id];
  localStorage.setItem('canti_edits', JSON.stringify(songEdits));
  // Online il ripristino va condiviso, altrimenti la modifica nel
  // registro resta e alla sincronizzazione successiva ritorna.
  if (original) {
    queueShared('edit', { songId: id, base: dbEntries.length,
      patch: { title: original.title, category: original.category,
        key: original.key, body: original.body } });
  }
  editDialog.close();
  render();
});
document.querySelector('#edit-close').addEventListener('click', () => editDialog.close());
// Backup personale: esporta/ripristina tutto ciò che vive solo qui.
function currentBackup() {
  return buildBackup({
    imported: importedSongs, edits: songEdits, favorites: [...favorites],
    scaletta, scalette, recent, transpose: transposeMemory,
    rits: allRits(), parts: partChoice, hidden: [...hiddenSongs],
    booksOff: [...hiddenBooks()],
    prefs: { homeStyle: document.documentElement.dataset.home,
      notation: state.notation, theme: state.theme,
      fontScale: state.fontScale, customColors, leading: state.leading,
      chordHl: state.chordHl, hideChords: state.hideChords,
      speed: Number(localStorage.getItem('canti_speed')) || 3 },
  });
}
function restoreBackup(backup) {
  const c = backupCounts(backup);
  const when = backup.exportedAt ? ` del ${backup.exportedAt.slice(0, 10)}` : '';
  if (!confirm(`Ripristinare il backup${when}? Sostituisce i dati attuali ` +
      `su questo telefono: ${c.imported} canti importati, ${c.favorites} ` +
      `stelline, ${c.edits} modifiche, scaletta di ${c.scaletta} canti.`)) return false;
  snapshot('Ripristina backup', RESTORE_KEYS);
  if (backup.scalette) { scalette = backup.scalette; saveScalette(); }
  importedSongs = backup.imported;
  songEdits = backup.edits;
  favorites = new Set(backup.favorites);
  scaletta = backup.scaletta;
  recent = backup.recent;
  transposeMemory = backup.transpose ?? {};
  localStorage.setItem('canti_transpose', JSON.stringify(transposeMemory));
  localStorage.setItem('canti_imported', JSON.stringify(importedSongs));
  localStorage.setItem('canti_edits', JSON.stringify(songEdits));
  localStorage.setItem('canti_favorites', JSON.stringify([...favorites]));
  saveScaletta();
  localStorage.setItem('canti_recent', JSON.stringify(recent));
  const keep = (key, value) => {
    if (value !== undefined) localStorage.setItem(key, value);
  };
  keep('canti_rit', backup.rits && JSON.stringify(backup.rits));
  if (backup.parts) { partChoice = { ...backup.parts }; savePartChoice(); }
  if (backup.hidden) {
    hiddenSongs = new Set(backup.hidden);
    keep('canti_hidden', JSON.stringify(backup.hidden));
  }
  keep('canti_books_off', backup.booksOff && JSON.stringify(backup.booksOff));
  const { leading, chordHl, hideChords, speed } = backup.prefs;
  if (leading !== undefined) { state.leading = leading; keep('canti_leading', leading); }
  if (chordHl !== undefined) { state.chordHl = chordHl; keep('canti_chord_hl', chordHl ? '1' : '0'); }
  if (hideChords !== undefined) {
    state.hideChords = hideChords; keep('canti_nochords', hideChords ? '1' : '0');
  }
  keep('canti_speed', speed);
  state.fontScale = Math.max(.8, Math.min(2, backup.prefs.fontScale));
  localStorage.setItem('canti_font', String(state.fontScale));
  for (const k of Object.keys(customColors)) delete customColors[k];
  Object.assign(customColors, backup.prefs.customColors);
  if (Object.keys(customColors).length) {
    localStorage.setItem('canti_custom_colors', JSON.stringify(customColors));
  } else localStorage.removeItem('canti_custom_colors');
  if (backup.prefs.homeStyle) setHomeStyle(backup.prefs.homeStyle);
  setTheme(backup.prefs.theme, true);
  applyCustomColors();
  setNotation(backup.prefs.notation);
  state.view = 'home'; state.songId = null; state.query = '';
  render();
  alert('Backup ripristinato: stelline, modifiche, scaletta e canti importati sono di nuovo al loro posto.');
  document.querySelector('#settings').close();
  offerUndo('Backup ripristinato');
  return true;
}
document.querySelector('#export-backup')?.addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(currentBackup())],
    { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `libro-dei-canti-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});
document.querySelector('#restore-backup')?.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const backup = parseBackup(JSON.parse(await file.text()));
    if (!backup) throw new Error('formato');
    restoreBackup(backup);
  } catch {
    alert('File non valido: serve un backup del Libro dei Canti (.json).');
  }
  e.target.value = '';
});
// File di smistamento: cambia solo la categoria di canti già presenti,
// come «Modifica canto» (quindi online va anche nella banca dati).
function applyCategories(list) {
  const byId = new Map(allSongs().map((s) => [s.id, { ...s, ...songEdits[s.id] }]));
  const found = list.filter((x) => typeof x?.category === 'string' && x.category
    && byId.has(x.id) && (!x.ifTitle
      || byId.get(x.id).title.toLowerCase().includes(x.ifTitle.toLowerCase())));
  const todo = found.filter((x) => byId.get(x.id).category !== x.category);
  if (!todo.length) {
    alert(`Nessuna categoria da cambiare (${found.length} canti già a posto).`);
    return;
  }
  if (!confirm(`Cambiare la categoria di ${todo.length} canti?`
    + (dbMode === 'online' ? '\nLa banca dati è online: cambia anche su Drive, per tutti.'
      : '\nSei in Locale: cambia solo su questo telefono.'))) return;
  for (const { id, category } of todo) {
    songEdits[id] = { ...songEdits[id], category };
    queueShared('edit', { songId: id, patch: { category }, base: dbEntries.length });
  }
  localStorage.setItem('canti_edits', JSON.stringify(songEdits));
  render();
  alert(`Categoria cambiata a ${todo.length} canti.`);
}
// Importa canzoniere privato (file JSON consegnato da Muse).
document.querySelector('#import-pack')?.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const pack = JSON.parse(await file.text());
    // Se per sbaglio si sceglie un backup da qui, lo si ripristina
    // invece di rispondere "file non valido".
    const backup = parseBackup(pack);
    if (backup) { restoreBackup(backup); e.target.value = ''; return; }
    const songs = Array.isArray(pack) ? pack : pack.songs;
    if (!Array.isArray(songs)) throw new Error('formato');
    if (Array.isArray(pack.categories)) {
      applyCategories(pack.categories); e.target.value = ''; return;
    }
    const known = new Set(importedSongs.map((x) => x.id));
    let added = 0;
    for (const song of songs) {
      if (typeof song?.id === 'string' && typeof song?.title === 'string' && typeof song?.body === 'string' && song.id && song.title && song.body && !known.has(song.id)) {
        importedSongs.push(song); known.add(song.id); added += 1;
      }
    }
    localStorage.setItem('canti_imported', JSON.stringify(importedSongs));
    // Pacchetto ripulito dai doppioni: stelline/modifiche/scaletta/
    // trasposizioni sul doppione rimosso passano al canto tenuto.
    let migrationNote = '';
    if (pack.aliases && typeof pack.aliases === 'object') {
      const present = new Set(importedSongs.map((x) => x.id));
      const aliases = Object.fromEntries(Object.entries(pack.aliases)
        .filter(([, to]) => present.has(to)));
      const m = migrateAliases({ favorites: [...favorites],
        scaletta, recent, edits: songEdits, transpose: transposeMemory },
        aliases);
      favorites = new Set(m.favorites); scaletta = m.scaletta;
      recent = m.recent; songEdits = m.edits;
      transposeMemory = m.transpose;
      localStorage.setItem('canti_favorites', JSON.stringify([...favorites]));
      saveScaletta();
      localStorage.setItem('canti_recent', JSON.stringify(recent));
      localStorage.setItem('canti_edits', JSON.stringify(songEdits));
      localStorage.setItem('canti_transpose', JSON.stringify(transposeMemory));
      const tot = m.moved.favorites + m.moved.edits + m.moved.scaletta
        + m.moved.transpose;
      if (tot) migrationNote = ` ${tot} dati personali migrati dai ` +
        'doppioni rimossi ai canti tenuti (stelline, modifiche, ' +
        'scaletta, trasposizioni).';
      if (m.moved.conflicts) migrationNote +=
        ` ${m.moved.conflicts} conflitti: tenuta la versione già sul canto tenuto.`;
    }
    alert(`Canzoniere importato: ${added} canti aggiunti, ` +
      `${importedSongs.length} importati in totale su questo telefono.` +
      migrationNote);
    render();
  } catch {
    alert('File non valido: serve un pacchetto canzoniere .json.');
  }
  e.target.value = '';
});
document.querySelector('#clear-stars')?.addEventListener('click', () => {
  // Anche le stelline presenti solo nel registro condiviso vanno spente,
  // altrimenti tornerebbero alla sincronizzazione successiva.
  const ids = [...new Set([...favorites, ...deriveFavorites(dbEntries, [...favorites])])];
  if (!ids.length) { alert('Non ci sono stelline da togliere.'); return; }
  const online = dbMode === 'online';
  if (!confirm(`Togliere tutte le ${ids.length} stelline?\n`
    + (online ? 'La banca dati è online: spariscono anche per chi la condivide.'
      : 'Sei in modalità locale: se poi colleghi un file online, le sue stelline tornano.'))) return;
  const typed = prompt('Per procedere scrivi CONFERMA');
  if (typed === null) return;
  if (typed.trim().toUpperCase() !== 'CONFERMA') {
    alert('Parola non corretta: nessuna stellina è stata tolta.'); return;
  }
  favorites = new Set();
  localStorage.setItem('canti_favorites', '[]');
  if (online) {
    for (const songId of ids) {
      const entry = newEntry('favorite', { songId, value: false }, authorName());
      dbEntries.push(entry); dbOutbox.push(entry);
    }
    saveDbState(); syncOnline();
  }
  render();
});
document.querySelector('#remove-imported')?.addEventListener('click', () => {
  if (!importedSongs.length) { alert('Nessun canto importato.'); return; }
  if (confirm(`Rimuovere i ${importedSongs.length} canti importati da questo telefono?`)) {
    snapshot('Rimuovi importati', ['canti_imported']);
    importedSongs = [];
    localStorage.removeItem('canti_imported');
    render();
    document.querySelector('#settings').close();
    offerUndo('Canti importati rimossi');
  }
});
const setFontGlobal = (delta) => {
  state.fontScale = Math.max(.8, Math.min(2, state.fontScale + delta));
  localStorage.setItem('canti_font', String(state.fontScale));
  render();
};
document.querySelector('#font-down').addEventListener('click', () => setFontGlobal(-.1));
document.querySelector('#font-up').addEventListener('click', () => setFontGlobal(.1));
document.querySelector('#reset-key').addEventListener('click', () => {
  state.transpose = 0;
  if (state.songId) { delete transposeMemory[state.songId];
    localStorage.setItem('canti_transpose', JSON.stringify(transposeMemory)); }
  render();
});
// Un foglio di stampa: titolo, tonalità (quella scelta per il canto) e testo.
function printSheet(song) {
  const semitones = transposeMemory[song.id] ?? 0;
  const targetPc = keyPc(song.key) + semitones;
  const minor = isMinorKey(song.key);
  return `<h2 class="song-title">${esc(song.title)}</h2>
    <p class="song-meta">${esc(song.category)} · tonalità ${esc(keyName(targetPc, minor, state.notation))}</p>
    <div class="print-body">${songRows(song, semitones, targetPc, minor).body}</div>`;
}
document.querySelector('#print-songs').addEventListener('click', () => {
  document.querySelector('#settings').close();
  openPrintDialog({ songs: allSongs(), scaletta, favorites: [...favorites],
    current: state.songId, hideChords: state.hideChords, sheet: printSheet });
});

const LITURGICAL_ORDER = ['Ingresso','Atto penitenziale','Gloria','Salmi',
  'Acclamazione al Vangelo','Offertorio','Santo','Mistero della fede','Dossologia','Padre nostro',
  'Scambio della pace','Agnello di Dio','Comunione','Finale',
  'Canti a Maria','Avvento e Natale','Quaresima e Pasqua','Ordinario',
  'Matrimonio','Canti per bambini'];
// I contenitori senza una parte precisa valgono tutti «Canti vari», che
// sparisce se il canto ha già un'altra categoria. I dati non cambiano.
const GENERIC = new Set(['canti vari', 'canti per la liturgia', 'altri']);
const SAME_AS = { avvento: 'Avvento e Natale', natale: 'Avvento e Natale',
  pasqua: 'Quaresima e Pasqua', mariani: 'Canti a Maria' };
function cats(song) {
  const list = [...new Set(String(song.category ?? '').split(',')
    .map((c) => c.trim()).filter(Boolean)
    .map((c) => GENERIC.has(c.toLowerCase()) ? 'Canti vari'
      : SAME_AS[c.toLowerCase()]
        ?? LITURGICAL_ORDER.find((k) => k.toLowerCase() === c.toLowerCase()) ?? c))];
  const precise = list.filter((c) => c !== 'Canti vari');
  return precise.length ? precise : list;
}
// 📚 Libri d'origine: si sceglie quali mostrare (su questo dispositivo).
// I canti con la stellina restano sempre visibili, di qualunque libro.
const bookName = (song) => String(song.author ?? '')
  .replace(/\s*(n\.\s*)?[A-Z]?\d+\w?\s*$/i, '').trim();
function bookList(songs) {
  const count = new Map();
  for (const s of songs) count.set(bookName(s), (count.get(bookName(s)) ?? 0) + 1);
  const big = [...count].filter(([name, n]) => name && n >= 10).sort((a, b) => b[1] - a[1]);
  const rest = songs.length - big.reduce((sum, [, n]) => sum + n, 0);
  return rest ? [...big, ['Altri', rest]] : big;
}
function hiddenBooks() {
  try { return new Set(JSON.parse(localStorage.getItem('canti_books_off') ?? '[]')); }
  catch { return new Set(); }
}
function shownSongs() {
  const songs = allSongs();
  const off = hiddenBooks();
  if (!off.size) return songs;
  const books = new Set(bookList(songs).map(([name]) => name));
  return songs.filter((s) => favorites.has(s.id)
    || !off.has(books.has(bookName(s)) ? bookName(s) : 'Altri'));
}
function renderBooks() {
  const off = hiddenBooks();
  document.querySelector('#books').innerHTML = bookList(allSongs())
    .map(([name, n]) => `<label class="book"><input type="checkbox" value="${esc(name)}"
      ${off.has(name) ? '' : 'checked'}> <span>${esc(name)}</span> <span class="tag">${n}</span></label>`)
    .join('');
}
document.querySelector('#books').addEventListener('change', () => {
  const off = [...document.querySelectorAll('#books input:not(:checked)')].map((i) => i.value);
  localStorage.setItem('canti_books_off', JSON.stringify(off));
  render();
});

function songRow(song) {
  return `<button type="button" class="song-row" data-song="${esc(song.id)}">
    <span><b>${esc(song.title)}</b><br>
      <span class="muted">${esc(cats(song).join(' · '))} · ${esc(song.author)}</span></span>
    <span class="fav" data-scaletta-add="${esc(song.id)}" title="Aggiungi alla scaletta">${scaletta.includes(song.id) ? '📋✓' : '📋'}</span>
    <span class="fav" data-fav="${esc(song.id)}" title="Preferito">${favorites.has(song.id) ? '⭐' : '☆'}</span>
    <span class="tag">${esc(keyName(keyPc(song.key), isMinorKey(song.key), state.notation))}</span>
  </button>`;
}
function wireRows() {
  // Un solo sistema di eventi: la delega globale su document.
  // I listener per-riga scattavano prima e aprivano il canto anche
  // toccando 📋/↑/↓/✕/☆.
}
// Disegna la pagina senza togliere dal DOM la casella di ricerca se ci si
// sta scrivendo: sostituirla chiuderebbe la tastiera del telefono.
// Barra fissa dell'elenco: dice in quale lettera si è. Compare solo
// quando la prima lettera è già passata sotto l'intestazione.
function currentLetter(bar) {
  const limit = document.querySelector('header').offsetHeight + bar.offsetHeight + 4;
  let found = null;
  for (const h of view.querySelectorAll('h4.letter')) {
    if (h.getBoundingClientRect().top > limit) break;
    found = h;
  }
  return found;
}
function updateLetterBar() {
  const bar = view.querySelector('.letter-bar');
  if (!bar) return;
  bar.hidden = false;
  const h = currentLetter(bar);
  // Nei risultati di una ricerca non ci sono lettere: la barra compare
  // quando la casella è uscita di vista, senza il tasto dell'indice.
  const searching = !view.querySelector('h4.letter');
  bar.querySelector('#letter-start').hidden = searching;
  bar.hidden = searching
    ? view.querySelector('#search').getBoundingClientRect().bottom
      > document.querySelector('header').offsetHeight
    : !h;
  bar.querySelector('.az').hidden = true;
  bar.querySelector('#letter-start').setAttribute('aria-expanded', 'false');
  if (h) bar.querySelector('#letter-start').textContent = `🔤 ${h.textContent} ▾`;
}
window.addEventListener('scroll', updateLetterBar, { passive: true });
function mount(html) {
  const input = view.querySelector('#search');
  const box = input?.parentElement;
  if (!input || document.activeElement !== input || box.parentElement !== view) {
    view.innerHTML = html;
    return;
  }
  const next = document.createElement('template');
  next.innerHTML = html;
  const nextBox = next.content.querySelector('.filters');
  if (!nextBox) { view.innerHTML = html; return; }
  const nodes = [...next.content.childNodes];
  const at = nodes.indexOf(nextBox);
  while (box.previousSibling) box.previousSibling.remove();
  while (box.nextSibling) box.nextSibling.remove();
  while (input.nextSibling) input.nextSibling.remove();
  nextBox.querySelector('#search').remove();
  box.append(...nextBox.childNodes);
  box.before(...nodes.slice(0, at));
  box.after(...nodes.slice(at + 1));
}
// Icone della home: disegni a tratto, prendono i colori del tema.
const HOME_ICONS = {
  recent: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3.2 2"/>',
  list: '<path d="M9.5 6.5H19M9.5 12H19M9.5 17.5H19"/><path d="M5 6.5h.01M5 12h.01M5 17.5h.01" stroke-width="3"/>',
  star: '<path d="m12 3.8 2.5 5.2 5.7.7-4.2 3.9 1.1 5.6-5.1-2.8-5.1 2.8L8 13.6 3.8 9.7l5.7-.7z"/>',
  candle: '<path d="M12 3c2 2.200 2.3 4.300 0 5.500-2.300-1.200-2-3.300 0-5.500z"/><path d="M9 11.500h6V20H9zM6.500 20h11"/>',
  book: '<path d="M12 6.500C10 5 7 4.700 4 5.300V18c3-.6 6-.3 8 1.200 2-1.500 5-1.8 8-1.200V5.300c-3-.6-6-.3-8 1.200zM12 6.500v12.700"/>',
  note: '<path d="M9 17.500V6l10-2v11.500"/><circle cx="6.500" cy="17.500" r="2.500"/><circle cx="16.500" cy="15.500" r="2.500"/>',
};
const homeTitle = (icon, label) => `<span class="home-title"><span class="home-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${HOME_ICONS[icon]}</svg></span>${label}</span>`;

function renderHome() {
  document.body.classList.remove('song-open');
  keepAwake();
  const songs = allSongs();
  const favs = songs.filter((x) => favorites.has(x.id));
  const groups = [];
  for (const cat of LITURGICAL_ORDER) {
    const inCat = favs.filter((x) => cats(x).includes(cat));
    if (inCat.length) groups.push([cat, inCat]);
  }
  const others = favs.filter((x) => !cats(x).some((c) => LITURGICAL_ORDER.includes(c)));
  if (others.length) groups.push(['Altri preferiti', others]);
  const counts = new Map();
  const shown = shownSongs();
  for (const song of shown) for (const c of cats(song)) {
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  const sections = [...counts.entries()].sort((a, b) => {
    const rank = (c) => c === 'Canti vari' ? 100
      : LITURGICAL_ORDER.includes(c) ? LITURGICAL_ORDER.indexOf(c) : 99;
    return rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]);
  });
  // La casella sta fuori da .home, come nell'elenco: mount() la lascia al
  // suo posto e la tastiera non si chiude alla prima lettera.
  mount(`<div class="filters">
      <input id="search" type="search" placeholder="Cerca un canto…" value="${esc(state.query)}">
    </div><div class="home">
    ${recent.length ? `<section class="area area-recent"><details class="fav-group"><summary>${homeTitle('recent', 'Ultimi aperti')} <span class="tag">${recent.length}</span></summary>
      ${recent.map((id) => songs.find((x) => x.id === id)).filter(Boolean).map(songRow).join('')}</details></section>` : ''}
    ${hiddenBooks().size ? `<p class="muted">📚 Libri filtrati: ${shown.length} canti su ${songs.length}, stelline comprese. Si cambia in ⚙️.</p>` : ''}
    <section class="area area-scaletta tile"><details class="fav-group"><summary>${homeTitle('list', 'Scaletta della celebrazione')} <span class="tag">${scaletta.length}</span></summary>
    ${dayBanner(massDay())}
    <button type="button" class="btn" id="suggest-open">✨ Suggerisci i canti</button>
    <div class="slots">${scalettaRows(songs, massDay())}</div>
    ${scaletta.length ? `
      <div class="controls">
      <button type="button" class="btn" id="scaletta-share">📤 Condividi</button>
      <button type="button" class="btn" id="scaletta-link">🔗 Con link</button>
      <button type="button" class="btn" id="scaletta-save">💾 Salva</button>
      <button type="button" class="btn" id="scaletta-clear">Svuota scaletta</button></div>`
      : ''}
    ${scalette.length ? `<details class="fav-group"><summary>🗂️ Scalette salvate <span class="tag">${scalette.length}</span></summary>
      ${scalette.map((s, i) => `<div class="saved-row"><span><b>${esc(itDate(s.date))}${s.name ? ` · ${esc(s.name)}` : ''}</b><br>
        <span class="muted">${s.ids.length} canti</span></span>
        <button type="button" class="btn" data-load="${i}">Apri</button>
        <button type="button" class="btn" data-delete="${i}" aria-label="Elimina">🗑️</button></div>`).join('')}</details>` : ''}</details></section>
    <section class="area area-fav tile"><details class="fav-group"><summary>${homeTitle('star', 'Preferiti per parte della Messa')} <span class="tag">${favs.length}</span></summary>
      ${favs.length ? groups.map(([cat, list]) => `<details class="fav-group"><summary>${esc(cat)} <span class="tag">${list.length}</span></summary>${list.map(songRow).join('')}</details>`).join('')
      : '<p class="muted">Metti una stellina ☆ ai canti che usi: qui li ritrovi raggruppati per parte della Messa.</p>'}</details></section>
    <section class="area area-tempo tile"><details class="fav-group"><summary>${homeTitle('candle', 'Tempo liturgico')}</summary><div class="controls">
    ${TEMPI.map((t) => `<button type="button" class="btn" data-tempo="${t}">${t}</button>`).join('')}</div></details></section>
    <section class="area area-sections tile"><details class="fav-group"><summary>${homeTitle('book', 'Sezioni')} <span class="tag">${sections.length}</span></summary>
    ${sections.map(([c, n]) => `<button type="button" class="song-row" data-section="${esc(c)}">
      <span><b>${esc(c)}</b></span><span class="tag">${n}</span></button>`).join('')}</details></section>
    <button type="button" class="song-row home-all" data-section="all">
      ${homeTitle('note', '<b>Tutti i canti</b>')}<span class="tag">${shown.length}</span></button></div>`);
  view.querySelector('#search').oninput = (e) => {
    state.query = e.target.value;
    if (state.query) { enterList(); state.category = 'all'; renderList(); }
  };
  view.querySelectorAll('[data-section]').forEach((b) =>
    b.addEventListener('click', () => {
      enterList(); state.category = b.dataset.section; renderList(); window.scrollTo(0, 0);
    }));
  view.querySelectorAll('[data-tempo]').forEach((b) =>
    b.addEventListener('click', () => {
      enterList(); state.category = 'all'; state.tempo = b.dataset.tempo;
      renderList(); window.scrollTo(0, 0);
    }));
  wireScalette();
  wireRows(renderHome);
}
// Parte della Messa di ogni canto in scaletta. Se un canto ne ha più
// d'una, si sceglie la prima che non torna indietro rispetto al canto
// precedente (es. «Comunione, Finale» dopo la Comunione resta coerente).
function massParts(songs) {
  let last = -1;
  return songs.map((song) => {
    const list = cats(song);
    const part = partChoice[song.id]
      ?? list.find((c) => LITURGICAL_ORDER.indexOf(c) >= last) ?? list[0];
    last = Math.max(last, LITURGICAL_ORDER.indexOf(part));
    return part ?? 'Canto';
  });
}
// Aggiunge o toglie: il canto va al suo posto nell'ordine della Messa.
function toggleInScaletta(id, part) {
  if (scaletta.includes(id)) {
    scaletta = scaletta.filter((x) => x !== id);
    delete partChoice[id];
  } else {
    const songs = allSongs();
    const list = scaletta.map((x) => songs.find((s) => s.id === x)).filter(Boolean);
    const parts = massParts(list);
    const song = songs.find((s) => s.id === id);
    const own = part ?? (song ? cats(song).find((c) => PARTS.includes(c)) : null);
    if (part) partChoice[id] = part;
    const at = own ? parts.findIndex((p) => PARTS.indexOf(p) > PARTS.indexOf(own)) : -1;
    scaletta = [...scaletta];
    scaletta.splice(at === -1 ? scaletta.length : scaletta.indexOf(list[at].id), 0, id);
  }
  savePartChoice(); saveScaletta();
}
// Righe della scaletta: i canti scelti e, al loro posto, le parti vuote.
function scalettaRows(songs, day) {
  const list = scaletta.map((id) => songs.find((x) => x.id === id)).filter(Boolean);
  const parts = massParts(list);
  const empty = partsFor(day).filter((p) => !parts.includes(p.part));
  const free = (p) => `<button type="button" class="slot-empty" data-suggest="${esc(p.part)}">
    <span>${esc(p.label)}</span><span>＋</span></button>`;
  const rows = [];
  list.forEach((song, i) => {
    const at = PARTS.indexOf(parts[i]);
    while (empty.length && at !== -1 && PARTS.indexOf(empty[0].part) < at) rows.push(free(empty.shift()));
    rows.push(`<button type="button" class="song-row" data-song="${esc(song.id)}">
          <span><span class="muted">${esc(parts[i])}</span><br>
          <b>${esc(song.title)}</b></span>
          <span class="fav" data-scaletta-move="${esc(song.id)}" data-dir="-1" title="Sposta su">↑</span>
          <span class="fav" data-scaletta-move="${esc(song.id)}" data-dir="1" title="Sposta giù">↓</span>
          <span class="fav" data-scaletta-remove="${esc(song.id)}" title="Togli dalla scaletta">✕</span>
          </button>`);
  });
  return [...rows, ...empty.map(free)].join('');
}

// ---- ✨ Canti suggeriti per la domenica ----
let massDate = null;
const todayIso = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};
const massDay = () => liturgicalDay(massDate ?? nextCelebration(todayIso()));
const dayLabel = (day) => `${itDate(day.iso)} · ${day.name} · anno ${day.cycle}`;
const dayBanner = (day) => `<p class="day-banner lit-${day.color}">${esc(dayLabel(day))}
  <span class="muted">· colore ${day.color}</span></p>`;
const suggestDialog = document.querySelector('#suggest-dialog');
const shownMore = new Set();
function renderSuggestions() {
  const day = massDay();
  document.querySelector('#suggest-date').value = day.iso;
  const banner = document.querySelector('#suggest-day');
  banner.textContent = `${day.name} · anno ${day.cycle} · colore ${day.color}`;
  banner.className = `day-banner lit-${day.color}`;
  document.querySelector('#suggest-link').href = 'https://www.chiesacattolica.it/liturgia-del-giorno/?data-liturgia='
    + day.iso.replaceAll('-', '');
  // Cosa si è cantato nelle quattro settimane prima, dalle scalette salvate.
  const lastUsed = new Map();
  const from = Date.parse(day.iso) - 28 * 864e5;
  for (const s of [...scalette].sort((a, b) => a.date.localeCompare(b.date))) {
    if (s.date < day.iso && Date.parse(s.date) >= from) {
      for (const id of s.ids) lastUsed.set(id, itDate(s.date));
    }
  }
  const songs = shownSongs();
  const options = { day, readings: document.querySelector('#suggest-readings').value,
    favorites, lastUsed, cats, tempoOf: (song) => TEMPI.find((t) => inTempo(song, t)) };
  const all = allSongs();
  const chosen = scaletta.map((id) => all.find((x) => x.id === id)).filter(Boolean);
  const parts = massParts(chosen);
  document.querySelector('#suggest-list').innerHTML = partsFor(day).map(({ part, label }) => {
    const found = rank(songs, { ...options, part });
    const max = shownMore.has(part) ? 12 : 3;
    const picked = chosen.filter((s, i) => parts[i] === part);
    return `<h4 class="letter" data-part="${esc(part)}">${esc(label)}${picked.length
      ? ` <span class="muted">✓ ${esc(picked.map((s) => s.title).join(', '))}</span>` : ''}</h4>
      ${found.slice(0, max).map(({ song, why }) => `<div class="saved-row">
        <details><summary><b>${esc(song.title)}</b><br><span class="muted">${esc(why || song.author)}</span></summary>
        <p class="preview">${esc(song.body.replace(/\[[^\]]*\]/g, '').slice(0, 280))}…</p></details>
        <button type="button" class="btn${scaletta.includes(song.id) ? ' active' : ''}" data-pick="${esc(song.id)}"
          data-for="${esc(part)}" aria-label="${scaletta.includes(song.id) ? 'Togli' : 'Aggiungi'}">${scaletta.includes(song.id) ? '✓' : '＋'}</button></div>`).join('')
        || '<p class="muted">Nessun canto adatto nei libri scelti.</p>'}
      ${found.length > max && !shownMore.has(part)
        ? `<button type="button" class="btn btn-mini" data-more="${esc(part)}">Altri</button>` : ''}`;
  }).join('');
}
function openSuggestions(part) {
  shownMore.clear();
  renderSuggestions();
  suggestDialog.showModal();
  const target = part && suggestDialog.querySelector(`[data-part="${part}"]`);
  if (target) target.scrollIntoView({ block: 'start' });
  else suggestDialog.scrollTop = 0;
}
suggestDialog.addEventListener('click', (e) => {
  const pick = e.target.closest('[data-pick]');
  const more = e.target.closest('[data-more]');
  if (!pick && !more) return;
  if (pick) toggleInScaletta(pick.dataset.pick, pick.dataset.for);
  else shownMore.add(more.dataset.more);
  const top = suggestDialog.scrollTop;
  renderSuggestions();
  suggestDialog.scrollTop = top;
});
document.querySelector('#suggest-date').addEventListener('change', (e) => {
  massDate = e.target.value || null; shownMore.clear(); renderSuggestions();
});
document.querySelector('#suggest-readings').addEventListener('input', () => renderSuggestions());
document.querySelector('#suggest-close').addEventListener('click', () => suggestDialog.close());
suggestDialog.addEventListener('close', () => { if (!state.songId) render(); });

function scalettaText(withLink) {
  const songs = allSongs();
  const list = scaletta.map((id) => songs.find((x) => x.id === id)).filter(Boolean);
  const parts = massParts(list);
  const rows = list
    .map((song, i) => {
      const minor = isMinorKey(song.key);
      const pc = keyPc(song.key) + (transposeMemory[song.id] ?? 0);
      return `${parts[i]}:\n${song.title} (${keyName(pc, minor, state.notation)})`;
    });
  const text = ['📋 Scaletta', '', rows.join('\n\n')];
  if (withLink) {
    // Link corto: per ogni canto un'impronta di 8 caratteri e, se serve,
    // la trasposizione (+2, -3).
    const code = list.map((song) => {
      const n = transposeMemory[song.id] ?? 0;
      return hash(song.id) + (n ? (n > 0 ? `+${n}` : String(n)) : '');
    }).join('.');
    text.push('', 'Apri la scaletta:', `${location.origin}${location.pathname}#s=${code}`);
  }
  return text.join('\n');
}
// Legge il link corto (e anche quello lungo delle versioni precedenti).
function readSharedItems(code) {
  if (!/^[0-9a-f]{8}/.test(code)) {
    return JSON.parse(decodeURIComponent(code)).filter((x) =>
      Array.isArray(x) && typeof x[0] === 'string' && Number.isInteger(x[1]));
  }
  const byHash = new Map(allSongs().map((s) => [hash(s.id), s.id]));
  return code.split('.').map((part) => {
    const m = /^([0-9a-f]{8})([+-]\d{1,2})?$/.exec(part);
    if (!m) throw new Error('link rovinato');
    return [byHash.get(m[1]) ?? `?${m[1]}`, Number(m[2] ?? 0)];
  });
}
// Scaletta ricevuta con un link (tutto dopo il #, non va a nessun server).
function openSharedScaletta() {
  if (!location.hash.startsWith('#s=')) return;
  let items = [];
  try {
    items = readSharedItems(location.hash.slice(3)).slice(0, 60);
  } catch { alert('Il link della scaletta è incompleto o rovinato.'); }
  history.replaceState(null, '', location.pathname);
  if (!items.length) return;
  const present = new Set(allSongs().map((x) => x.id));
  const found = items.filter(([id]) => present.has(id));
  const missing = items.length - found.length;
  if (!found.length) {
    alert('I canti di questa scaletta non ci sono ancora su questo dispositivo: collega prima la banca dati comune, poi riapri il link.');
    return;
  }
  if (!confirm(`Aprire la scaletta ricevuta (${found.length} canti)?`
    + (missing ? ` ${missing} non ci sono su questo dispositivo.` : '')
    + (scaletta.length ? ' Sostituisce quella attuale.' : '')
    + '\n\nLe tonalità saranno quelle del mittente.')) return;
  snapshot('Apri scaletta ricevuta', SCALETTA_KEYS);
  scaletta = [...new Set(found.map(([id]) => id))];
  partChoice = {}; savePartChoice();
  for (const [id, n] of found) {
    if (n) transposeMemory[id] = ((n % 12) + 12) % 12 > 6 ? (((n % 12) + 12) % 12) - 12 : ((n % 12) + 12) % 12;
    else delete transposeMemory[id];
  }
  localStorage.setItem('canti_transpose', JSON.stringify(transposeMemory));
  saveScaletta();
  state.view = 'home'; state.songId = null; state.query = '';
  render();
  offerUndo('Scaletta aperta');
}
window.addEventListener('hashchange', openSharedScaletta);
function wireScalette() {
  view.querySelector('#suggest-open')?.addEventListener('click', () => openSuggestions());
  view.querySelectorAll('[data-suggest]').forEach((b) =>
    b.addEventListener('click', () => openSuggestions(b.dataset.suggest)));
  view.querySelector('#scaletta-share')?.addEventListener('click', () => shareText(scalettaText(false)));
  view.querySelector('#scaletta-link')?.addEventListener('click', () => shareText(scalettaText(true)));
  view.querySelector('#scaletta-save')?.addEventListener('click', () => {
    document.querySelector('#save-date').value = massDay().iso;
    document.querySelector('#save-name').value = '';
    document.querySelector('#save-dialog').showModal();
  });
  view.querySelectorAll('[data-load]').forEach((b) => b.addEventListener('click', () => {
    const saved = scalette[Number(b.dataset.load)];
    if (scaletta.length && !confirm('Sostituire la scaletta attuale con quella salvata?')) return;
    snapshot('Apri scaletta salvata', SCALETTA_KEYS);
    scaletta = [...saved.ids];
    partChoice = { ...saved.parts }; savePartChoice(); massDate = saved.date;
    for (const id of saved.ids) {
      if (saved.transpose?.[id]) transposeMemory[id] = saved.transpose[id];
      else delete transposeMemory[id];
    }
    localStorage.setItem('canti_transpose', JSON.stringify(transposeMemory));
    saveScaletta(); render(); offerUndo('Scaletta aperta');
  }));
  view.querySelectorAll('[data-delete]').forEach((b) => b.addEventListener('click', () => {
    if (!confirm('Eliminare questa scaletta salvata?')) return;
    snapshot('Elimina scaletta salvata', SCALETTA_KEYS);
    scalette.splice(Number(b.dataset.delete), 1);
    saveScalette(); render(); offerUndo('Scaletta eliminata');
  }));
}
document.querySelector('#save-ok').addEventListener('click', () => {
  const date = document.querySelector('#save-date').value;
  const name = document.querySelector('#save-name').value.trim();
  if (!date) { alert('Scegli una data.'); return; }
  const same = scalette.findIndex((s) => s.date === date && s.name === name);
  if (same !== -1) {
    if (!confirm('C’è già una scaletta con questa data e questo nome. Sostituirla?')) return;
    snapshot('Sostituisci scaletta salvata', SCALETTA_KEYS);
    scalette.splice(same, 1);
  }
  const transpose = Object.fromEntries(scaletta.filter((id) => transposeMemory[id])
    .map((id) => [id, transposeMemory[id]]));
  const parts = Object.fromEntries(scaletta.filter((id) => partChoice[id])
    .map((id) => [id, partChoice[id]]));
  scalette = [...scalette, { date, name, ids: [...scaletta], transpose, parts }]
    .sort((a, b) => b.date.localeCompare(a.date));
  saveScalette();
  document.querySelector('#save-dialog').close();
  render();
});
document.querySelector('#save-cancel').addEventListener('click',
  () => document.querySelector('#save-dialog').close());
document.querySelector('#undo-last').addEventListener('click', undoLast);

function renderList() {
  document.body.classList.remove('song-open');
  keepAwake();
  const categories = [...new Set(shownSongs().flatMap(cats))].sort();
  const norm = (t) => t.toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, ' ');
  // Accordi e punteggiatura via: «terr[Sol]a, silenziosa» si trova
  // scrivendo «terra silenziosa».
  const fold = (t) => norm(t.replace(/\[[^\]]*\]/g, '')).replace(/j/g, 'i')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const query = fold(state.query).trim();
  const inCat = (song) => (state.tempo === 'all' || inTempo(song, state.tempo))
    && (state.category === 'all' || (state.category === '⭐ Preferiti'
      ? favorites.has(song.id) : cats(song).includes(state.category)));
  const score = (song) => {
    if (!query) return 1;
    const title = fold(song.title);
    if (title.includes(query)) return 3;
    if (query.split(/\s+/).every((w) => title.includes(w))) return 2;
    const body = fold(song.body);
    if (body.includes(query)) return 1;
    // Ricordo impreciso: tutte le parole, anche non di fila.
    const words = query.split(' ').filter((w) => w.length > 2);
    const all = new Set(body.split(' '));
    if (words.length > 1 && words.every((w) => all.has(w))) return .5;
    // Refusi: «aleluia», «eucarestia». Sempre in coda ai risultati esatti.
    if (query.length < 4) return 0;
    if (almost(query, new Set(title.split(' ')))) return .4;
    return almost(query, all) ? .3 : 0;
  };
  const results = shownSongs().filter(inCat)
    .map((song) => [score(song), song]).filter(([n]) => n > 0)
    .sort((a, b) => b[0] - a[0] || a[1].title.localeCompare(b[1].title))
    .map(([, song]) => song);
  mount(`
    <button type="button" class="btn" id="go-home">🏠 Home</button><p class="muted">${shownSongs().length} canti con accordi per chitarra.
      Ogni canto si traspone in qualsiasi tonalità e gli accordi si
      ricodificano su tutto il testo.</p>
    <div class="filters">
      <input id="search" type="search" placeholder="Cerca un canto…"
             value="${esc(state.query)}">
      <select id="category">
        <option value="all">Tutte le sezioni</option>
        <option ${state.category === '⭐ Preferiti' ? 'selected' : ''}>⭐ Preferiti</option>
        ${categories.map((c) => `<option ${state.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
      </select>
      <select id="tempo" aria-label="Tempo liturgico">
        <option value="all">Tutti i tempi</option>
        ${TEMPI.map((t) => `<option ${state.tempo === t ? 'selected' : ''}>${t}</option>`).join('')}
      </select>
    </div>
    ${results.length ? `<div class="letter-bar" hidden>
      <button type="button" class="btn" id="letter-start" aria-label="Indice delle lettere" aria-expanded="false"></button>
      <button type="button" class="btn" id="list-search" aria-label="Cerca un canto">🔍 Cerca</button>
      <button type="button" class="btn" id="list-top" aria-label="Torna all'inizio">⬆️ Inizio</button>
      <div class="az" hidden></div>
    </div>` : ''}
    ${results.map((song, i) => `${!query && (i === 0
        || norm(results[i - 1].title)[0] !== norm(song.title)[0])
        ? `<h4 class="letter">${esc(norm(song.title)[0].toUpperCase())}</h4>` : ''}
      <button type="button" class="song-row" data-song="${esc(song.id)}">
        <span><b>${esc(song.title)}</b><br>
          <span class="muted">${esc(song.category)} · ${esc(song.author)}</span></span>
        <span class="fav" data-fav="${esc(song.id)}" title="Preferito">${favorites.has(song.id) ? '⭐' : '☆'}</span><span class="tag">${esc(keyName(keyPc(song.key), isMinorKey(song.key), state.notation))}</span>
      </button>`).join('')
      || '<p class="muted">Nessun canto trovato.</p>'}`);
    view.querySelector('#go-home')?.addEventListener('click', () => {
    if (history.state?.screen === 'list') history.back(); else showHome();
  });
  view.querySelector('#list-top')?.addEventListener('click', () => window.scrollTo(0, 0));
  view.querySelector('#list-search')?.addEventListener('click', () => {
    window.scrollTo(0, 0);
    view.querySelector('#search').focus({ preventScroll: true });
  });
  view.querySelector('#letter-start')?.addEventListener('click', () => {
    const bar = view.querySelector('.letter-bar');
    const az = bar.querySelector('.az');
    if (az.hidden) {
      const current = currentLetter(bar)?.textContent;
      az.innerHTML = [...view.querySelectorAll('h4.letter')].map((h) =>
        `<button type="button" class="btn${h.textContent === current ? ' current' : ''}">${esc(h.textContent)}</button>`).join('');
    }
    az.hidden = !az.hidden;
    bar.querySelector('#letter-start').setAttribute('aria-expanded', String(!az.hidden));
  });
  view.querySelector('.az')?.addEventListener('click', (event) => {
    const letter = event.target.closest('button')?.textContent;
    const h = [...view.querySelectorAll('h4.letter')].find((x) => x.textContent === letter);
    if (!h) return;
    const bar = view.querySelector('.letter-bar');
    bar.querySelector('.az').hidden = true;
    window.scrollTo(0, h.getBoundingClientRect().top + window.scrollY
      - document.querySelector('header').offsetHeight - bar.offsetHeight);
    updateLetterBar();
  });
  updateLetterBar();
  view.querySelector('#search').oninput = (e) => {
    state.query = e.target.value;
    renderList();
  };
  view.querySelector('#category').addEventListener('change', (e) => {
    state.category = e.target.value; renderList();
  });
  view.querySelector('#tempo').addEventListener('change', (e) => {
    state.tempo = e.target.value; renderList();
  });
}

function renderLine(rawLine, semitones, targetKeyPc, minor = false) {
  const line = unwrapBracketAnnotations(rawLine);
  // Accordi in testo libero (introduzioni, finali, righe di soli
  // accordi): si colorano e vengono trasposti con tutto il canto.
  const free = transposeFreeChordLine(
    line, semitones, state.notation, targetKeyPc, minor);
  if (free) {
    const html = free.map((seg) => (seg.chord
      ? `<span class="chord">${esc(seg.text)}</span>` : esc(seg.text))).join('');
    return `<p class="song-line${free.every((seg) => seg.chord || !/\p{L}/u.test(seg.text))
      ? ' only-chords' : ''}">${html}</p>`;
  }
  if (!line.includes('[') && line !== rawLine) {
    return `<p class="song-line">${esc(line.trim())}</p>`;
  }
  if (/^(\[[^\]]+\]\s*)+$/.test(line.trim())) {
    return [...line.matchAll(/\[([^\]]+)\]/g)]
      .map((m) => `<span class="chord">${esc(transposeChord(m[1], semitones, state.notation, targetKeyPc, minor))}</span>`)
      .join(' ')
      .replace(/^[\s\S]*$/, '<p class="song-line only-chords">$&</p>');
  }
  // ChordPro: [Accordo]sillaba — ogni accordo sopra la sua sillaba.
  const parts = line.split(/(\[[^\]]+\])/).filter(Boolean);
  let html = '';
  let word = ''; // segmenti della parola in corso: non va mai spezzata
  const closeWord = () => {
    if (word) html += `<span class="word">${word}</span>`;
    word = '';
  };
  const add = (segment, text) => { word += segment; if (/\s$/.test(text)) closeWord(); };
  let pendingChord = null;
  const flush = (text) => {
    const segment = `<span class="chorded"><span class="chord">${pendingChord ? esc(transposeChord(pendingChord, semitones, state.notation, targetKeyPc, minor)) : ''}</span><span class="syllable">${esc(text) || '\u200b'}</span></span>`;
    add(segment, text);
    pendingChord = null;
  };
  for (const part of parts) {
    if (part.startsWith('[')) {
      if (pendingChord) flush('');
      pendingChord = part.slice(1, -1);
    } else {
      // Spezza in parole per andare a capo bene, accordo sulla prima.
      const words = part.split(/(?<= )/);
      words.forEach((piece, i) => {
        if (i === 0) flush(piece);
        else add(`<span class="chorded"><span class="chord"></span><span class="syllable">${esc(piece)}</span></span>`, piece);
      });
    }
  }
  if (pendingChord) flush('');
  closeWord();
  return `<p class="song-line">${html}</p>`;
}

// Dove torna il ritornello: si ricorda canto per canto, su questo dispositivo.
// Le righe sono quelle del testo; se il testo cambia, l'impostazione decade.
function allRits() {
  try { return JSON.parse(localStorage.getItem('canti_rit') ?? '{}'); }
  catch { return {}; }
}
// Righe del ritornello scritto nel testo: da «Rit.» alla riga vuota o
// alla strofa successiva.
function markRefrain(lines, rows) {
  let inside = false;
  return rows.map((html, i) => {
    const text = lines[i].replace(/\[[^\]]*\]/g, '').trim();
    if (/^[([]?\s*(rit\.|rit:|ritornello|rit$)/i.test(text)) inside = true;
    else if (!lines[i].trim() || /^(\d+\s*[.)°^]|strofa|bridge|finale?\b)/i.test(text)) inside = false;
    return inside ? `<div class="rit-line">${html}</div>` : html;
  });
}
function ritFor(song) {
  const rit = allRits()[song.id];
  return rit && rit.check === hash(song.body) ? rit : null;
}
const ritTimes = (after) => Object.values(after).reduce((a, b) => a + b, 0);
const RIT_LABEL = /^\s*(\d\W\s*)?(\[[^\]]*\]\s*)*(rit\b|ritornello|coro\b|r[.:])/i;
// Righe da toccare: solo quelle con parole; gli accordi sopra stanno con loro.
function ritUnits(body) {
  const units = []; let start = null; let gap = true;
  body.split('\n').forEach((line, i) => {
    if (!line.trim()) { gap = true; start = null; return; }
    const bare = line.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
    const free = transposeFreeChordLine(line, 0, state.notation, 0, false);
    const chords = !/\p{L}/u.test(bare)
      || (free && free.every((seg) => seg.chord || !/\p{L}/u.test(seg.text)));
    start ??= i;
    if (chords) return;
    units.push({ start, end: i, text: bare, gap, label: RIT_LABEL.test(line) });
    start = null; gap = false;
  });
  return units;
}
// Dove torna di solito: alla fine di ogni strofa; se non ce ne sono, in fondo.
function guessReturns(units, from, to) {
  const after = {};
  units.forEach((u, i) => {
    const next = units[i + 1];
    const stanzaEnd = !next || next.gap;
    if (stanzaEnd && (i < from || i > to) && !next?.label) after[i] = 1;
  });
  if (!Object.keys(after).length) after[units.length - 1] = 1;
  return after;
}
// Proposta: il ritornello segnato «Rit.» e un ritorno dopo ogni strofa.
function guessRit(units) {
  const from = units.findIndex((u) => u.label);
  if (from < 0) return { from: null, to: null, after: {} };
  let to = from;
  while (units[to + 1] && !units[to + 1].gap && !units[to + 1].label
    && !/^\d/.test(units[to + 1].text)) to += 1;
  // Senza righe vuote non si capisce dove finisce: lo si sceglie a mano.
  if (!units.some((u, i) => i && u.gap)) return { from: null, to: null, after: {} };
  return { from, to, after: guessReturns(units, from, to) };
}
function openRitDialog(song) {
  const units = ritUnits(song.body);
  if (!units.length) return;
  const saved = ritFor(song);
  let { from, to, after } = saved ? {
    from: units.findIndex((u) => u.start === saved.from),
    to: units.findIndex((u) => u.end === saved.to),
    after: Object.fromEntries(Object.entries(saved.after)
      .map(([line, n]) => [units.findIndex((u) => u.end === Number(line)), n])),
  } : guessRit(units);
  let picking = from === null ? 'from' : null;
  const dialog = document.createElement('dialog');
  dialog.id = 'rit-dialog';
  dialog.innerHTML = `<h3>🔁 Ritornello</h3><p class="rit-help"></p>
    <div class="rit-lines">${units.map((u, i) => `<button type="button" data-u="${i}"
      class="${u.gap && i ? 'gap' : ''}"><span>${esc(u.text)}</span><b></b></button>`).join('')}</div>
    <div class="controls"><button type="button" class="btn" data-ok>Salva</button>
    <button type="button" class="btn" data-repick>Cambia ritornello</button>
    <button type="button" class="btn" data-off>Togli</button>
    <button type="button" class="btn" data-cancel>Annulla</button></div>`;
  const show = () => {
    dialog.querySelector('.rit-help').textContent = picking === 'from'
      ? 'Tocca la PRIMA riga del ritornello.'
      : picking === 'to' ? 'Ora tocca l’ULTIMA riga del ritornello.'
        : ritTimes(after)
          ? `Torna ${ritTimes(after)} volte, dove vedi 🔁. Tocca una riga per aggiungere o togliere, poi Salva.`
          : 'Ora tocca la riga dopo la quale si ricanta.';
    dialog.querySelectorAll('[data-u]').forEach((row, i) => {
      row.classList.toggle('rit', from !== null && i >= from && i <= (to ?? from));
      row.querySelector('b').textContent = after[i] ? `🔁${after[i] > 1 ? `×${after[i]}` : ''}` : '';
    });
    // Senza un punto di ritorno non c'è niente da salvare.
    dialog.querySelector('[data-ok]').disabled = picking !== null || !ritTimes(after);
  };
  const close = (all) => {
    localStorage.setItem('canti_rit', JSON.stringify(all));
    dialog.close(); state.page = 0; render();
  };
  dialog.addEventListener('click', (e) => {
    const row = e.target.closest('[data-u]');
    if (row) {
      const i = Number(row.dataset.u);
      if (picking === 'from') { from = i; to = null; after = {}; picking = 'to'; }
      else if (picking === 'to') {
        to = Math.max(i, from); from = Math.min(i, from); picking = null;
        after = guessReturns(units, from, to); // così si vede subito dove torna
      }
      else after[i] = ((after[i] ?? 0) + 1) % 4;
      show();
    }
    if (e.target.closest('[data-repick]')) { picking = 'from'; from = null; to = null; show(); }
    if (e.target.closest('[data-ok]')) {
      const all = allRits();
      const at = Object.fromEntries(Object.entries(after).filter(([, n]) => n)
        .map(([i, n]) => [units[i].end, n]));
      if (ritTimes(at)) {
        all[song.id] = { check: hash(song.body), from: units[from].start, to: units[to].end, after: at };
      } else delete all[song.id];
      close(all);
    }
    if (e.target.closest('[data-off]')) { const all = allRits(); delete all[song.id]; close(all); }
    if (e.target.closest('[data-cancel]')) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  show();
  dialog.showModal();
}

// 🎸 Tocco su un accordo: il diagramma. Le zone ai bordi per voltare
// pagina stanno sopra al testo, perciò si guarda cosa c'è sotto il dito.
const chordDialog = document.querySelector('#chord-dialog');
view.addEventListener('click', (e) => {
  if (!state.songId || !e.target.closest('#pager')) return;
  const chord = document.elementsFromPoint(e.clientX, e.clientY)
    .map((el) => el.closest('.chord')).find(Boolean);
  const name = chord?.textContent.trim().replace(/^[([]+|[.,;:\])]+$/g, '').split(/\s+/)[0];
  const found = name && diagram(name);
  if (!found) return;
  e.stopPropagation();
  chordDialog.querySelector('h3').textContent = name;
  chordDialog.querySelector('.diagram').innerHTML = found.svg;
  chordDialog.querySelector('p').textContent = found.note;
  chordDialog.showModal();
}, true);
chordDialog.addEventListener('click', () => chordDialog.close());

// Testo del canto in HTML: serve alla pagina del canto e alla stampa.
function songRows(song, semitones, targetPc, minor) {
  const renderRow = (line) => {
    if (!line.trim()) return '<div class="stanza-gap"></div>';
    if (/^(Rit\.|Ritornello|Strofa|Coro)/i.test(line.trim()) && !line.includes('[')) {
      return `<p class="section-label">${esc(line.trim())}</p>`;
    }
    return renderLine(line, semitones, targetPc, minor);
  };
  const lines = song.body.split('\n');
  // Accordi su riga separata: si uniscono alle parole sottostanti. Il
  // numero delle righe non cambia (serve al ritornello).
  const shown = [...lines];
  for (let i = 0; i + 1 < lines.length; i += 1) {
    const merged = mergeChordLine(lines[i], lines[i + 1]);
    if (merged !== null) { shown[i] = null; shown[i + 1] = merged; i += 1; }
  }
  const rows = markRefrain(lines, shown.map((line) => (line === null ? '' : renderRow(line))));
  // 🔁 Il ritornello scritto una volta sola si ripete dove si canta.
  const rit = ritFor(song);
  const body = rows.map((html, i) => {
    let again = '';
    if (rit) {
      const copy = rows.slice(rit.from, rit.to + 1).join('').replaceAll('class="rit-line"', '');
      again = `<div class="rit-again"><p class="section-label">🔁 Ritornello</p>${copy}</div>`
        .repeat(rit.after[i] ?? 0);
    }
    return html + again;
  }).join('');
  return { rit, body };
}

function renderSong(song) {
  document.body.classList.add('song-open');
  keepAwake();
  const originalPc = keyPc(song.key);
  const minor = isMinorKey(song.key);
  const targetPc = originalPc + state.transpose;
  const capo = capoSuggestion(((targetPc % 12) + 12) % 12, minor);
  const { rit, body } = songRows(song, state.transpose, targetPc, minor);
  // Solo pagine, come un ePub: barra minima in basso, tutto il resto
  // è la pagina del canto. Comandi secondari nella rotella.
  view.innerHTML = `
    <div class="song-tools no-print">
      <button type="button" class="btn" id="scroll-toggle" aria-label="Scorri" title="Scorri">▶</button>
      <button type="button" class="btn" id="rit-setup">🔁 Rit.${rit ? ` ×${ritTimes(rit.after)}` : ''}</button>
      <button type="button" class="btn" id="chords-toggle">${state.hideChords ? '🎸 Accordi' : '🙈 Solo testo'}</button>
      <a class="btn" id="listen" target="_blank" rel="noopener"
         href="https://www.youtube.com/results?search_query=${esc(encodeURIComponent(`${song.title} canto`))}" aria-label="Ascolta" title="Ascolta">🎧</a>
    </div>
    <div class="pager" id="pager">
      <div class="song-body paged" id="song-body" style="--fs:${state.fontScale};--lh:${state.leading}">
        <h2 class="song-title">${esc(song.title)}</h2>
        <p class="muted song-meta">${esc(song.category)} · tonalità
          ${esc(keyName(targetPc, minor, state.notation))}${capo
            ? ` · 🎸 capo ${capo.capo}° in ${esc(keyName(capo.shape, minor, state.notation))}` : ''}</p>
        ${body}
      </div>
      <button type="button" class="tap-zone left" id="page-prev"
              aria-label="Pagina precedente"></button>
      <button type="button" class="tap-zone right" id="page-next"
              aria-label="Pagina successiva"></button>
    </div>
    ${localStorage.getItem('canti_hint') ? '' :
      '<p class="hint" id="hint">Tocca ai bordi o scorri lateralmente per voltare pagina · pizzica per ingrandire · tocca un accordo per il diagramma · −/+ cambia tonalità di un semitono · 📋 scaletta · ⋯ testo, interlinea e altro</p>'}
    <div class="page-bar no-print">
      <button type="button" class="btn btn-mini" id="down" aria-label="Abbassa tonalità">−</button>
      <span class="key-mini">${esc(keyName(targetPc, minor, state.notation))}</span>
      <button type="button" class="btn btn-mini" id="up" aria-label="Alza tonalità">+</button>
      <span id="page-label">1</span>
      <div class="page-track"><div id="page-fill"></div></div>
      <button type="button" class="btn btn-mini" id="fav-song" title="Preferito">${favorites.has(song.id) ? '⭐' : '☆'}</button>
      <button type="button" class="btn btn-mini${scaletta.includes(song.id) ? ' active' : ''}" id="scaletta-song" title="Scaletta della celebrazione">📋</button>
      ${nextInScaletta(song.id)
        ? '<button type="button" class="btn btn-mini" id="scaletta-next" title="Canto successivo in scaletta">⏭</button>' : ''}
      <button type="button" class="btn btn-mini" id="fit-page" title="Adatta a una pagina" aria-label="Adatta a una pagina">⛶</button>
      <button type="button" class="btn btn-mini" id="more" title="Altri comandi" aria-label="Altri comandi"
              aria-expanded="${state.more === song.id}">⋯</button>
      <button type="button" class="btn" id="back" title="Home" aria-label="Home, indice dei canti">🏠</button>
    </div>
    <div class="more-menu no-print" id="more-menu"${state.more === song.id ? '' : ' hidden'}>
      <div class="more-row"><span>Testo</span>
        <button type="button" class="btn" id="font-minus" title="Testo più piccolo">A−</button>
        <button type="button" class="btn" id="font-plus" title="Testo più grande">A+</button></div>
      <div class="more-row"><span>Interlinea</span>
        <button type="button" class="btn" id="lh-minus" aria-label="Righe più vicine">−</button>
        <button type="button" class="btn" id="lh-plus" aria-label="Righe più distanti">+</button></div>
      <button type="button" class="btn${state.chordHl ? ' active' : ''}" id="chord-hl" aria-pressed="${state.chordHl}">🖍️ Evidenzia accordi</button>
      <button type="button" class="btn" id="edit-song">✏️ Modifica canto</button>
    </div>`;
  keepChordsWithText(view.querySelector('#song-body'));
  const on = (id, fn) => view.querySelector(id).addEventListener('click', fn);
  const menu = view.querySelector('#more-menu');
  const showMenu = (open) => {
    state.more = open ? song.id : null;
    menu.hidden = !open;
    view.querySelector('#more').setAttribute('aria-expanded', open);
  };
  on('#more', () => showMenu(menu.hidden));
  view.querySelector('#pager').addEventListener('pointerdown', () => showMenu(false));
  const spacing = (delta) => {
    state.leading = Math.round(Math.min(2.2, Math.max(1.2, state.leading + delta)) * 10) / 10;
    localStorage.setItem('canti_leading', state.leading); state.page = 0; render();
  };
  on('#lh-minus', () => spacing(-.1));
  on('#lh-plus', () => spacing(.1));
  on('#chord-hl', () => {
    state.chordHl = !state.chordHl;
    localStorage.setItem('canti_chord_hl', state.chordHl ? '1' : '0'); render();
  });
  on('#back', () => {
    if (history.state?.screen === 'song') history.back(); else leaveSong();
  });
  on('#down', () => { state.transpose = ((state.transpose - 1 + 6) % 12 + 12) % 12 - 6;
    transposeMemory[song.id] = state.transpose;
    localStorage.setItem('canti_transpose', JSON.stringify(transposeMemory));
    render(); });
  on('#up', () => { state.transpose = ((state.transpose + 1 + 6) % 12 + 12) % 12 - 6;
    transposeMemory[song.id] = state.transpose;
    localStorage.setItem('canti_transpose', JSON.stringify(transposeMemory));
    render(); });
  on('#fit-page', () => fitToPage());
  on('#font-minus', () => { state.fontScale = Math.max(.6, state.fontScale - .1);
    localStorage.setItem('canti_font', state.fontScale); render(); });
  on('#font-plus', () => { state.fontScale = Math.min(2.2, state.fontScale + .1);
    localStorage.setItem('canti_font', state.fontScale); render(); });
  on('#scaletta-song', () => {
    toggleInScaletta(song.id); render();
  });
  view.querySelector('#scaletta-next')?.addEventListener('click', () => {
    const next = nextInScaletta(song.id);
    if (next) { state.songId = next; state.transpose = transposeMemory[next] ?? 0; state.page = 0;
      recent = [next, ...recent.filter((x) => x !== next)].slice(0, 8);
      localStorage.setItem('canti_recent', JSON.stringify(recent)); render(); }
  });
  view.querySelector('#hint')?.addEventListener('click', (e) => {
    localStorage.setItem('canti_hint', '1'); e.target.remove();
  });
  setupPager();
  setupPinch();
  setupTools();
}

// Scorrimento automatico: la pagina diventa un foglio verticale che
// sale da solo; la velocità scelta resta memorizzata.
let scroller = null;
function stopScroll() {
  if (!scroller) return;
  cancelAnimationFrame(scroller.frame);
  scroller = null;
  view.querySelector('#pager')?.classList.remove('scrolling');
  document.querySelector('#scroll-bar')?.remove();
  setupPager();
}
function startScroll() {
  const pager = view.querySelector('#pager');
  if (!pager || scroller) return;
  let speed = Math.min(10, Math.max(1, Number(localStorage.getItem('canti_speed')) || 3));
  pager.classList.add('scrolling');
  pager.scrollTop = 0;
  const bar = document.createElement('div');
  bar.id = 'scroll-bar';
  bar.innerHTML = `<button type="button" class="btn" data-s="-1" aria-label="Più lento">🐢</button>
    <span></span><button type="button" class="btn" data-s="1" aria-label="Più veloce">🐇</button>
    <button type="button" class="btn" data-s="0">⏹ Stop</button>`;
  const label = bar.querySelector('span');
  // Prima il foglio sta fermo il tempo di cantare mezza schermata, poi
  // prende velocità piano: così le prime righe non scappano via.
  let waited = 0; let moving = 0; // waited: da 0 a 1; moving: ms di scorrimento
  let intro = 8000; // ms in più, per suonare l'introduzione
  const show = () => {
    const left = Math.ceil(intro / 1000 + (1 - waited) * pager.clientHeight / 2 / (speed * 5));
    const text = waited < 1 ? `⏳${left} · ${speed}` : String(speed);
    if (label.textContent !== text) label.textContent = text;
  };
  show();
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-s]');
    if (!b) return;
    if (b.dataset.s === '0') { stopScroll(); return; }
    speed = Math.min(10, Math.max(1, speed + Number(b.dataset.s)));
    localStorage.setItem('canti_speed', String(speed));
    show();
  });
  document.body.append(bar);
  let last = null; let pos = 0; let expected = 0;
  scroller = { frame: 0 };
  const step = (now) => {
    if (!scroller) return;
    // Se sposti il foglio col dito, si riparte da dove l'hai lasciato.
    if (Math.abs(pager.scrollTop - expected) > 3) { pos = pager.scrollTop; waited = 1; intro = 0; }
    const ms = last === null ? 0 : Math.min(now - last, 100);
    if (intro > 0) {
      intro = Math.max(0, intro - ms);
    } else if (waited < 1) {
      waited = Math.min(1, waited + ms / (1000 * pager.clientHeight / 2 / (speed * 5)));
    } else {
      // In 10 secondi si passa da un quinto alla velocità scelta.
      moving += ms;
      pos += (speed * 5 * ms * Math.min(1, .2 + moving / 12500)) / 1000;
    }
    show();
    last = now;
    pager.scrollTop = pos; expected = pager.scrollTop;
    scroller.frame = requestAnimationFrame(step);
  };
  scroller.frame = requestAnimationFrame(step);
}
function setupTools() {
  view.querySelector('#scroll-toggle')?.addEventListener('click', startScroll);
  view.querySelector('#rit-setup')?.addEventListener('click', () => {
    stopScroll(); openRitDialog(allSongs().find((x) => x.id === state.songId));
  });
  view.querySelector('#chords-toggle')?.addEventListener('click', () => {
    state.hideChords = !state.hideChords;
    localStorage.setItem('canti_nochords', state.hideChords ? '1' : '0');
    state.page = 0; render();
  });
}

// Massimizza: carattere più grande possibile restando in una pagina.
// Se risulta troppo piccolo, pizzico/A+ allargano comunque (più pagine).
function fitToPage() {
  const pager = view.querySelector('#pager');
  const bodyEl = view.querySelector('#song-body');
  if (!pager || !bodyEl) return;
  const width = pager.clientWidth;
  bodyEl.style.columnWidth = `${width - 36}px`;
  bodyEl.style.transform = 'none';
  let best = .5;
  for (let scale = .5; scale <= 2.001; scale += .05) {
    bodyEl.style.setProperty('--fs', scale.toFixed(2));
    // Forza il layout e conta le pagine risultanti.
    const pages = Math.round(bodyEl.scrollWidth / width);
    if (pages <= 1) best = scale; else break;
  }
  state.fontScale = Number(best.toFixed(2));
  state.page = 0;
  localStorage.setItem('canti_font', String(state.fontScale));
  bodyEl.style.setProperty('--fs', state.fontScale);
  view.querySelector('#hint')?.addEventListener('click', (e) => {
    localStorage.setItem('canti_hint', '1'); e.target.remove();
  });
  setupPager();
}

// Pagine ePub: impaginazione a colonne a tutta pagina, sfoglia con
// tocco ai bordi, swipe o frecce. Nessuno scorrimento verticale.
function setupPager() {
  const pager = view.querySelector('#pager');
  const bodyEl = view.querySelector('#song-body');
  const label = view.querySelector('#page-label');
  const fill = view.querySelector('#page-fill');
  if (!pager || !bodyEl) return;
  let pages = 1;
  const measure = () => {
    const width = pager.clientWidth;
    if (!width || pager.classList.contains('scrolling')) return;
    bodyEl.style.columnWidth = `${width - 36}px`;
    pages = Math.max(1, Math.round(bodyEl.scrollWidth / width));
    state.page = Math.min(state.page, pages - 1);
    bodyEl.style.transform = `translateX(${-state.page * width}px)`;
    if (label) label.textContent = `${state.page + 1}/${pages}`;
    if (fill) fill.style.width = `${((state.page + 1) / pages) * 100}%`;
  };
  const go = (delta) => {
    state.page = Math.max(0, Math.min(pages - 1, state.page + delta));
    measure();
  };
  if (!pager.dataset.wired) {
    pager.dataset.wired = '1';
    view.querySelector('#page-next').addEventListener('click', () => go(1));
    view.querySelector('#page-prev').addEventListener('click', () => go(-1));
    view.querySelector('#page-next-btn')?.addEventListener('click', () => go(1));
    view.querySelector('#page-prev-btn')?.addEventListener('click', () => go(-1));
    let swipeX = null; let swiped = false;
    pager.addEventListener('pointerdown', (e) => { swipeX = e.clientX; swiped = false; });
    pager.addEventListener('pointerup', (e) => {
      if (swipeX === null) return;
      const dx = e.clientX - swipeX;
      if (Math.abs(dx) > 42) { swiped = true; go(dx < 0 ? 1 : -1); }
      swipeX = null;
    });
    pager.addEventListener('click', (e) => {
      if (swiped) { e.stopPropagation(); e.preventDefault(); swiped = false; }
    }, true);
    window.addEventListener('resize', () =>
      requestAnimationFrame(() => requestAnimationFrame(measure)));
  }
  requestAnimationFrame(() => requestAnimationFrame(measure));
  setTimeout(measure, 120);
}

// Pizzico a due dita sul canto: carattere più grande/piccolo con
// riadattamento del testo, come un ePub. La scelta resta memorizzata.
function setupPinch() {
  const el = view.querySelector('#song-body');
  if (!el) return;
  let dist = null;
  el.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 2) return;
    e.preventDefault();
    const [a, b] = e.touches;
    const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (dist !== null && Math.abs(d - dist) > 36) {
      state.fontScale = Math.max(.8, Math.min(2,
        state.fontScale + (d > dist ? .1 : -.1)));
      localStorage.setItem('canti_font', String(state.fontScale));
      dist = d;
      el.style.setProperty('--fs', state.fontScale); setupPager();
    } else if (dist === null) dist = d;
  }, { passive: false });
  el.addEventListener('touchend', () => { dist = null; });
}

// Navigazione: il tasto Indietro del telefono torna alla schermata
// precedente invece di chiudere l'app.
let homeReturn = null;
function enterList() {
  if (state.view === 'list') return;
  homeReturn = { scroll: window.scrollY, open: openGroups() };
  state.tempo = 'all';
  state.view = 'list';
  history.pushState({ screen: 'list' }, '');
}
function showHome() {
  state.view = 'home'; state.query = ''; state.songId = null; state.tempo = 'all';
  render();
  reopenGroups(homeReturn?.open ?? []);
  const scroll = homeReturn?.scroll ?? 0;
  requestAnimationFrame(() => window.scrollTo(0, scroll));
}
function leaveSong() {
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
history.scrollRestoration = 'manual';
history.replaceState(null, '');
window.addEventListener('popstate', () => {
  if (state.songId) leaveSong(); else if (state.view !== 'home') showHome();
});

// 3 Schermo sempre acceso mentre è aperto un canto (se il telefono lo consente).
let wakeLock = null; let wakePending = false;
async function keepAwake() {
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
document.addEventListener('visibilitychange', keepAwake);

function groupName(d) {
  return d.querySelector('summary').firstChild.textContent.trim();
}
function openGroups() {
  return [...view.querySelectorAll('details[open]')].map(groupName);
}
function reopenGroups(names) {
  view.querySelectorAll('details').forEach((d) => {
    if (names.includes(groupName(d))) d.open = true;
  });
}

function render() {
  if (scroller) { cancelAnimationFrame(scroller.frame); scroller = null; }
  document.querySelector('#scroll-bar')?.remove();
  document.body.classList.toggle('no-chords', state.hideChords);
  document.body.classList.toggle('chord-hl', state.chordHl);
  const song = allSongs().find((s) => s.id === state.songId);
  const open = openGroups();
  const active = document.activeElement;
  const caret = active?.id === 'search' ? active.selectionStart : null;
  if (song) renderSong(song); else if (state.view === 'home') renderHome(); else renderList();
  reopenGroups(open);
  const search = view.querySelector('#search');
  if (caret !== null && search) {
    search.focus(); search.setSelectionRange(caret, caret);
  }
}

document.querySelector('#credits').textContent =
  'Libro dei Canti v1.37.0 · © 2026 Antonio Zuccolo · Licenza GPL-3.0 · '
  + 'Canti tradizionali e di pubblico dominio; armonizzazioni per chitarra.';
// --- Banca dati Locale/Online ---
// Il modo Online si salva solo dopo un collegamento riuscito: se il
// login fallisce o la scelta del file viene annullata si resta nel modo
// precedente e non viene creato nessun file. Online senza file
// collegato (stato possibile da v1.14.0) non crea nulla da solo:
// invita a collegarsi da ⚙️.
let dbMode = localStorage.getItem('canti_db_mode');
let dbFileId = localStorage.getItem('canti_db_file');
let dbEntries = []; let dbOutbox = [];
try { dbEntries = JSON.parse(localStorage.getItem('canti_db_entries') ?? '[]'); } catch { dbEntries = []; }
try { dbOutbox = JSON.parse(localStorage.getItem('canti_db_outbox') ?? '[]'); } catch { dbOutbox = []; }
function authorName() {
  let a = localStorage.getItem('canti_author');
  if (!a) { a = prompt('Il tuo nome, per firmare le modifiche condivise:') || 'anonimo';
    localStorage.setItem('canti_author', a); }
  return a;
}
function saveDbState() {
  localStorage.setItem('canti_db_entries', JSON.stringify(dbEntries));
  localStorage.setItem('canti_db_outbox', JSON.stringify(dbOutbox));
  if (dbFileId) localStorage.setItem('canti_db_file', dbFileId);
  else localStorage.removeItem('canti_db_file');
}
function dbStatus(msg) {
  const el = document.querySelector('#db-status');
  if (el) el.textContent = msg;
}
function dbStatusIdle() {
  if (dbMode === 'online' && dbFileId) {
    dbStatus(`☁️ Online: file collegato, ${dbEntries.length} modifiche condivise`
      + (dbOutbox.length ? ` · ${dbOutbox.length} in coda` : ''));
  } else if (dbMode === 'online') {
    dbStatus('☁️ Online scelto ma nessun file collegato: tocca '
      + '☁️ Online (Drive) qui sopra per scegliere il file condiviso '
      + 'o crearne uno nuovo. Nulla è stato creato.');
  } else {
    dbStatus('📱 Locale: tutto su questo telefono.');
  }
}
// Accoda una modifica condivisa. Il nome si chiede solo online: in
// Locale stelline e modifiche non devono far comparire nessun prompt.
function queueShared(type, data) {
  if (dbMode !== 'online') return;
  const entry = newEntry(type, data, authorName());
  dbEntries.push(entry); dbOutbox.push(entry); saveDbState();
  syncOnline(); // offline: resta in coda, lo stato lo dice
}
// Una sincronizzazione alla volta: i tocchi durante una sincronizzazione
// in corso ne accodano una sola ripetizione, non una per tocco.
let syncInFlight = null;
let syncAgain = false;
let syncAgainCreate = false;
function runSync({ create = false } = {}) {
  if (syncInFlight) {
    syncAgain = true;
    syncAgainCreate = syncAgainCreate || create;
    return syncInFlight;
  }
  syncInFlight = (async () => {
    try {
      await performSync({ create });
    } finally {
      syncInFlight = null;
      if (syncAgain) {
        const againCreate = syncAgainCreate;
        syncAgain = false; syncAgainCreate = false;
        runSync({ create: againCreate }).catch((e) => dbStatus(
          `☁️ Online: sincronizzazione non riuscita (${e.message})`
          + (dbOutbox.length ? ` · ${dbOutbox.length} modifiche in coda` : '')));
      }
    }
  })();
  return syncInFlight;
}
async function performSync({ create = false } = {}) {
  dbStatus('☁️ Sincronizzazione…');
  const r = await syncNow({ fileId: dbFileId, baseSongs: importedSongs,
    entries: dbEntries, outbox: dbOutbox, favorites: [...favorites],
    edits: songEdits,
    author: localStorage.getItem('canti_author') || 'anonimo', create });
  dbFileId = r.fileId;
  // Voci accodate mentre la sincronizzazione era in corso: non vanno
  // perse sovrascrivendo registro e coda con la foto di inizio giro.
  const confirmedIds = new Set(r.entries.map((e) => e.id));
  const queuedDuring = dbOutbox.filter((e) => !confirmedIds.has(e.id));
  dbEntries = mergeEntries(r.entries, dbEntries);
  dbOutbox = mergeEntries(r.outbox, queuedDuring);
  // Importati = base grezza remota (+ canti aggiunti dagli amici);
  // modifiche e stelline si derivano dal registro, così una copia
  // locale vecchia non copre il lavoro più recente di un amico.
  const publicIds = new Set(SONGS.map((s) => s.id));
  const baseById = new Map();
  for (const s of [...(r.baseSongs ?? []), ...addedSongs(dbEntries)]) {
    if (!publicIds.has(s.id) && !baseById.has(s.id)) baseById.set(s.id, s);
  }
  importedSongs = [...baseById.values()];
  songEdits = deriveEdits(dbEntries, songEdits);
  favorites = new Set(deriveFavorites(dbEntries, [...favorites]));
  localStorage.setItem('canti_imported', JSON.stringify(importedSongs));
  localStorage.setItem('canti_edits', JSON.stringify(songEdits));
  localStorage.setItem('canti_favorites', JSON.stringify([...favorites]));
  saveDbState();
  dbStatus(`☁️ Online: ${importedSongs.length} canti importati, `
    + `${dbEntries.length} modifiche condivise`
    + (r.conflicts.length ? ` · ⚠️ ${r.conflicts.length} conflitti (vince l'ultima modifica)` : '')
    + (dbOutbox.length ? ` · ${dbOutbox.length} in coda` : ''));
  render();
}
async function syncOnline() {
  if (dbMode !== 'online') { dbStatusIdle(); return; }
  if (!dbFileId) { dbStatusIdle(); return; } // mai creare da soli
  try {
    await runSync();
  } catch (e) {
    dbStatus(`☁️ Online: sincronizzazione non riuscita (${e.message})`
      + (dbOutbox.length ? ` · ${dbOutbox.length} modifiche in coda` : ''));
  }
}
let goOnlineInFlight = false;
async function goOnline(linkedId) {
  if (goOnlineInFlight) return;
  goOnlineInFlight = true;
  const prevMode = dbMode;
  const prevDb = { file: dbFileId, entries: dbEntries, outbox: dbOutbox };
  try {
    await signIn();
    if (typeof linkedId === 'string' && linkedId !== dbFileId) {
      const picked = await pickFile(linkedId);
      if (!picked) { dbStatusIdle(); return; }
      // File diverso: registro e coda del vecchio non vanno nel nuovo.
      if (dbFileId) { dbEntries = []; dbOutbox = []; }
      dbFileId = picked.id;
      try {
        authorName();
        await runSync();
      } catch (e) {
        dbFileId = prevDb.file; dbEntries = prevDb.entries; dbOutbox = prevDb.outbox;
        saveDbState();
        throw e;
      }
    } else if (dbFileId) {
      authorName();
      await runSync();
    } else if (confirm('Hai già un file condiviso da scegliere?\n\n'
        + 'OK = scegli il file condiviso da un amico\n'
        + 'Annulla = non ce l\'hai: ti chiederò se crearne uno nuovo '
        + 'dal tuo repertorio')) {
      const picked = await pickFile();
      if (!picked) { dbStatusIdle(); return; } // annullato: modo invariato
      dbFileId = picked.id;
      try {
        authorName();
        await runSync();
      } catch (e) {
        dbFileId = null; // collegamento non riuscito: dimentica la scelta
        throw e;
      }
    } else {
      const seeds = seedDescriptors({ favorites: [...favorites],
        edits: songEdits, remoteEntries: dbEntries, includeEdits: true });
      const seedStars = seeds.filter((s) => s.type === 'favorite').length;
      const seedEdits = seeds.filter((s) => s.type === 'edit').length;
      const ok = confirm('Creare un nuovo file condiviso su Drive?\n\n'
        + 'Conterrà:\n'
        + `• ${importedSongs.length} canti importati\n`
        + `• ${seedStars} stelline condivise\n`
        + `• ${seedEdits} modifiche ai canti condivise\n\n`
        + 'Controlla i numeri: se i canti importati non sono quelli '
        + 'attesi, annulla e importa prima il pacchetto giusto.');
      if (!ok) { dbStatusIdle(); return; } // annullato: modo invariato
      authorName();
      await runSync({ create: true });
    }
    // Solo ora, a collegamento riuscito, il modo Online diventa stabile.
    dbMode = 'online';
    localStorage.setItem('canti_db_mode', 'online');
    saveDbState();
  } catch (e) {
    dbMode = prevMode;
    if (prevMode) localStorage.setItem('canti_db_mode', prevMode);
    else localStorage.removeItem('canti_db_mode');
    dbStatus(`☁️ Collegamento non riuscito: ${e.message}`
      + (prevMode === 'online' ? '' : ' Resti in Locale.'));
  } finally {
    goOnlineInFlight = false;
  }
}
function goLocal() {
  dbMode = 'local'; localStorage.setItem('canti_db_mode', 'local');
  dbStatus('📱 Locale: tutto su questo telefono. '
    + 'Il file condiviso resta collegato per quando torni Online.');
}
// Via d'uscita: dimentica file, registro e coda e torna a Locale,
// senza toccare canti, stelline e modifiche sul telefono. Serve se il
// file è stato creato male o per collegarsi a un altro file.
function disconnectDb() {
  if (syncInFlight) {
    dbStatus('☁️ Sincronizzazione in corso: riprova a scollegare tra un attimo.');
    return;
  }
  if (!dbFileId && dbMode !== 'online') {
    dbStatus('📱 Locale: nessun file collegato da scollegare.');
    return;
  }
  if (!confirm('Scollegare il file condiviso?\n\n'
      + 'L\'app dimentica il file e torna a Locale. Canti, stelline e '
      + 'modifiche restano su questo telefono; il file su Drive non '
      + 'viene cancellato.')) return;
  dbFileId = null; dbEntries = []; dbOutbox = [];
  dbMode = 'local';
  localStorage.setItem('canti_db_mode', 'local');
  saveDbState();
  dbStatus('📱 Locale: file scollegato, tutto resta su questo telefono.');
  render();
}
document.querySelector('#db-local')?.addEventListener('click', goLocal);
document.querySelector('#db-online')?.addEventListener('click', () => goOnline());
const linkDialog = document.querySelector('#link-dialog');
function openLinkDialog() {
  document.querySelector('#link-input').value = '';
  document.querySelector('#link-error').textContent = '';
  linkDialog.showModal();
}
document.querySelector('#db-link').addEventListener('click', openLinkDialog);
document.querySelector('#choice-link').addEventListener('click', () => {
  document.querySelector('#db-choice').close(); goLocal(); openLinkDialog(); });
document.querySelector('#link-cancel').addEventListener('click', () => linkDialog.close());
document.querySelector('#link-ok').addEventListener('click', () => {
  const id = fileIdFromLink(document.querySelector('#link-input').value);
  if (!id) {
    document.querySelector('#link-error').textContent =
      'Non sembra un link a un file di Drive: copialo da Drive con «Copia link».';
    return;
  }
  if (dbFileId && id !== dbFileId && !confirm(
    'Sostituire il file collegato con quello del link?')) return;
  linkDialog.close();
  if (!document.querySelector('#settings').open) { renderBooks(); document.querySelector('#settings').showModal(); }
  goOnline(id);
});
document.querySelector('#db-sync')?.addEventListener('click', syncOnline);
document.querySelector('#db-disconnect')?.addEventListener('click', disconnectDb);
document.querySelector('#choice-local')?.addEventListener('click', () => {
  document.querySelector('#db-choice').close(); goLocal(); });
document.querySelector('#choice-online')?.addEventListener('click', () => {
  document.querySelector('#db-choice').close(); goOnline(); });
if (!dbMode) document.querySelector('#db-choice')?.showModal();
else if (dbMode === 'online' && dbFileId) syncOnline();
else dbStatusIdle();
setNotation(state.notation);
openSharedScaletta();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then((r) => r.update()).catch(() => {});
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return; reloading = true; window.location.reload();
  });
}
