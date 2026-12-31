// Backup, importazione, pulizie e stampa.
import { openPrintDialog } from './print.js';
import { isMinorKey, keyName, keyPc } from './chords.js';
import {
  backupCounts, buildBackup, migrateAliases, parseBackup,
} from './backup.js';
import { offerUndo, snapshot } from './extra.js';
import { SONGS } from './songs.js';
import { newEntry } from './drive.js';
import { deriveFavorites } from './sync.js';
import { S } from './condivise.js';
import {
  saveScalette, savePartChoice, RESTORE_KEYS, saveScaletta, allSongs, state, esc,
} from './stato.js';
import {
  setNotation, customColors, setTheme, setHomeStyle, applyCustomColors,
} from './aspetto.js';
import { hiddenBooks } from './libri.js';
import { allRits, songRows } from './testo.js';
import { render } from './app.js';
import {
  dbMode, dbFileId, dbEntries, dbOutbox, authorName, saveDbState, queueShared,
  syncOnline,
} from './banca.js';

// Backup personale: esporta/ripristina tutto ciò che vive solo qui.
function currentBackup() {
  return buildBackup({
    imported: S.importedSongs, edits: S.songEdits, favorites: [...S.favorites],
    scaletta: S.scaletta, scalette: S.scalette, recent: S.recent, transpose: S.transposeMemory,
    rits: allRits(), parts: S.partChoice, hidden: [...S.hiddenSongs],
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
  if (backup.scalette) { S.scalette = backup.scalette; saveScalette(); }
  S.importedSongs = backup.imported;
  S.songEdits = backup.edits;
  S.favorites = new Set(backup.favorites);
  S.scaletta = backup.scaletta;
  S.recent = backup.recent;
  S.transposeMemory = backup.transpose ?? {};
  localStorage.setItem('canti_transpose', JSON.stringify(S.transposeMemory));
  localStorage.setItem('canti_imported', JSON.stringify(S.importedSongs));
  localStorage.setItem('canti_edits', JSON.stringify(S.songEdits));
  localStorage.setItem('canti_favorites', JSON.stringify([...S.favorites]));
  saveScaletta();
  localStorage.setItem('canti_recent', JSON.stringify(S.recent));
  const keep = (key, value) => {
    if (value !== undefined) localStorage.setItem(key, value);
  };
  keep('canti_rit', backup.rits && JSON.stringify(backup.rits));
  if (backup.parts) { S.partChoice = { ...backup.parts }; savePartChoice(); }
  if (backup.hidden) {
    S.hiddenSongs = new Set(backup.hidden);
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
// Pochi canti nuovi con la banca dati online: si può metterli in quella
// condivisa. I canzonieri interi restano sul telefono.
function shareImported(songs) {
  if (dbMode !== 'online' || !dbFileId || songs.length > 10) return;
  const publicIds = new Set(SONGS.map((s) => s.id));
  const todo = songs.filter((s) => !publicIds.has(s.id));
  if (!todo.length || !confirm('Aggiungere anche alla banca dati su Drive?\n\n'
    + todo.map((s) => `• ${s.title}`).join('\n')
    + '\n\nLo vedrà anche chi condivide la banca dati.')) return;
  for (const s of todo) {
    queueShared('add-song', { song: { id: s.id, title: s.title,
      author: String(s.author ?? ''), category: String(s.category ?? 'Canti vari'),
      key: String(s.key ?? ''), body: s.body } });
  }
}
export function avviaSalvataggi() {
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
      const known = new Set(S.importedSongs.map((x) => x.id));
      let added = 0;
      const fresh = [];
      for (const song of songs) {
        if (typeof song?.id === 'string' && typeof song?.title === 'string' && typeof song?.body === 'string' && song.id && song.title && song.body && !known.has(song.id)) {
          S.importedSongs.push(song); known.add(song.id); added += 1; fresh.push(song);
        }
      }
      localStorage.setItem('canti_imported', JSON.stringify(S.importedSongs));
      // Pacchetto ripulito dai doppioni: stelline/modifiche/scaletta/
      // trasposizioni sul doppione rimosso passano al canto tenuto.
      let migrationNote = '';
      if (pack.aliases && typeof pack.aliases === 'object') {
        const present = new Set(S.importedSongs.map((x) => x.id));
        const aliases = Object.fromEntries(Object.entries(pack.aliases)
          .filter(([, to]) => present.has(to)));
        const m = migrateAliases({ favorites: [...S.favorites],
          scaletta: S.scaletta, recent: S.recent, edits: S.songEdits, transpose: S.transposeMemory },
          aliases);
        S.favorites = new Set(m.favorites); S.scaletta = m.scaletta;
        S.recent = m.recent; S.songEdits = m.edits;
        S.transposeMemory = m.transpose;
        localStorage.setItem('canti_favorites', JSON.stringify([...S.favorites]));
        saveScaletta();
        localStorage.setItem('canti_recent', JSON.stringify(S.recent));
        localStorage.setItem('canti_edits', JSON.stringify(S.songEdits));
        localStorage.setItem('canti_transpose', JSON.stringify(S.transposeMemory));
        const tot = m.moved.favorites + m.moved.edits + m.moved.scaletta
          + m.moved.transpose;
        if (tot) migrationNote = ` ${tot} dati personali migrati dai ` +
          'doppioni rimossi ai canti tenuti (stelline, modifiche, ' +
          'scaletta, trasposizioni).';
        if (m.moved.conflicts) migrationNote +=
          ` ${m.moved.conflicts} conflitti: tenuta la versione già sul canto tenuto.`;
      }
      alert(`Canzoniere importato: ${added} canti aggiunti, ` +
        `${S.importedSongs.length} importati in totale su questo telefono.` +
        migrationNote);
      shareImported(fresh);
      render();
    } catch {
      alert('File non valido: serve un pacchetto canzoniere .json.');
    }
    e.target.value = '';
  });
  document.querySelector('#clear-stars')?.addEventListener('click', () => {
    // Anche le stelline presenti solo nel registro condiviso vanno spente,
    // altrimenti tornerebbero alla sincronizzazione successiva.
    const ids = [...new Set([...S.favorites, ...deriveFavorites(dbEntries, [...S.favorites])])];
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
    S.favorites = new Set();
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
    if (!S.importedSongs.length) { alert('Nessun canto importato.'); return; }
    if (confirm(`Rimuovere i ${S.importedSongs.length} canti importati da questo telefono?`)) {
      snapshot('Rimuovi importati', ['canti_imported']);
      S.importedSongs = [];
      localStorage.removeItem('canti_imported');
      render();
      document.querySelector('#settings').close();
      offerUndo('Canti importati rimossi');
    }
  });
  document.querySelector('#print-songs').addEventListener('click', () => {
    document.querySelector('#settings').close();
    openPrintDialog({ songs: allSongs(), scaletta: S.scaletta, favorites: [...S.favorites],
      current: state.songId, hideChords: state.hideChords, sheet: printSheet });
  });
}
// File di smistamento: cambia solo la categoria di canti già presenti,
// come «Modifica canto» (quindi online va anche nella banca dati).
function applyCategories(list) {
  const byId = new Map(allSongs().map((s) => [s.id, { ...s, ...S.songEdits[s.id] }]));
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
    S.songEdits[id] = { ...S.songEdits[id], category };
    queueShared('edit', { songId: id, patch: { category }, base: dbEntries.length });
  }
  localStorage.setItem('canti_edits', JSON.stringify(S.songEdits));
  render();
  alert(`Categoria cambiata a ${todo.length} canti.`);
}
// Un foglio di stampa: titolo, tonalità (quella scelta per il canto) e testo.
function printSheet(song) {
  const semitones = S.transposeMemory[song.id] ?? 0;
  const targetPc = keyPc(song.key) + semitones;
  const minor = isMinorKey(song.key);
  return `<h2 class="song-title">${esc(song.title)}</h2>
    <p class="song-meta">${esc(song.category)} · tonalità ${esc(keyName(targetPc, minor, state.notation))}</p>
    <div class="print-body">${songRows(song, semitones, targetPc, minor).body}</div>`;
}
