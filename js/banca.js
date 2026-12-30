// Banca dati Locale/Online.
import { SONGS } from './songs.js';
import {
  fileIdFromLink, newEntry, pickFile, signIn, syncNow,
} from './drive.js';
import {
  addedSongs, deriveEdits, deriveFavorites, mergeEntries, seedDescriptors,
} from './sync.js';
import { S } from './condivise.js';
import { renderBooks } from './libri.js';
import { render } from './app.js';

// --- Banca dati Locale/Online ---
// Il modo Online si salva solo dopo un collegamento riuscito: se il
// login fallisce o la scelta del file viene annullata si resta nel modo
// precedente e non viene creato nessun file. Online senza file
// collegato (stato possibile da v1.14.0) non crea nulla da solo:
// invita a collegarsi da ⚙️.
export let dbMode = localStorage.getItem('canti_db_mode');
export let dbFileId = localStorage.getItem('canti_db_file');
export let dbEntries = [];
export let dbOutbox = [];
try { dbEntries = JSON.parse(localStorage.getItem('canti_db_entries') ?? '[]'); } catch { dbEntries = []; }
try { dbOutbox = JSON.parse(localStorage.getItem('canti_db_outbox') ?? '[]'); } catch { dbOutbox = []; }
export function authorName() {
  let a = localStorage.getItem('canti_author');
  if (!a) { a = prompt('Il tuo nome, per firmare le modifiche condivise:') || 'anonimo';
    localStorage.setItem('canti_author', a); }
  return a;
}
export function saveDbState() {
  localStorage.setItem('canti_db_entries', JSON.stringify(dbEntries));
  localStorage.setItem('canti_db_outbox', JSON.stringify(dbOutbox));
  if (dbFileId) localStorage.setItem('canti_db_file', dbFileId);
  else localStorage.removeItem('canti_db_file');
}
function dbStatus(msg) {
  const el = document.querySelector('#db-status');
  if (el) el.textContent = msg;
}
export function dbStatusIdle() {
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
export function queueShared(type, data) {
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
  const r = await syncNow({ fileId: dbFileId, baseSongs: S.importedSongs,
    entries: dbEntries, outbox: dbOutbox, favorites: [...S.favorites],
    edits: S.songEdits,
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
  S.importedSongs = [...baseById.values()];
  S.songEdits = deriveEdits(dbEntries, S.songEdits);
  S.favorites = new Set(deriveFavorites(dbEntries, [...S.favorites]));
  localStorage.setItem('canti_imported', JSON.stringify(S.importedSongs));
  localStorage.setItem('canti_edits', JSON.stringify(S.songEdits));
  localStorage.setItem('canti_favorites', JSON.stringify([...S.favorites]));
  saveDbState();
  dbStatus(`☁️ Online: ${S.importedSongs.length} canti importati, `
    + `${dbEntries.length} modifiche condivise`
    + (r.conflicts.length ? ` · ⚠️ ${r.conflicts.length} conflitti (vince l'ultima modifica)` : '')
    + (dbOutbox.length ? ` · ${dbOutbox.length} in coda` : ''));
  render();
}
export async function syncOnline() {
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
      const seeds = seedDescriptors({ favorites: [...S.favorites],
        edits: S.songEdits, remoteEntries: dbEntries, includeEdits: true });
      const seedStars = seeds.filter((s) => s.type === 'favorite').length;
      const seedEdits = seeds.filter((s) => s.type === 'edit').length;
      const ok = confirm('Creare un nuovo file condiviso su Drive?\n\n'
        + 'Conterrà:\n'
        + `• ${S.importedSongs.length} canti importati\n`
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
export function avviaBanca() {
  document.querySelector('#db-local')?.addEventListener('click', goLocal);
  document.querySelector('#db-online')?.addEventListener('click', () => goOnline());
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
}
const linkDialog = document.querySelector('#link-dialog');
function openLinkDialog() {
  document.querySelector('#link-input').value = '';
  document.querySelector('#link-error').textContent = '';
  linkDialog.showModal();
}
