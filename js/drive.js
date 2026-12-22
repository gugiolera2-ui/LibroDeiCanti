// Banca dati online su Google Drive: un unico file condiviso,
// permesso leggero drive.file, scelta del file con Picker una volta sola.
// Condivise: modifiche ai canti e stelline. Personali (mai qui):
// scaletta, trasposizioni, recenti, tema, colori, carattere.
import { mergeEntries, applyEntries, unconfirmed, seedDescriptors } from './sync.js';

export const CLIENT_ID =
  '962052964842-8pgnjftdmnof77m9ipqmgill6oom6ta0.apps.googleusercontent.com';
export const APP_ID = CLIENT_ID.split('-')[0];
// Chiave Picker ristretta ai siti dell'app e a docs.google.com.
export const API_KEY = 'AIzaSyBF8ArzppTeGWWQH_mIvlZIjA-hdExyNVY';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DB_NAME = 'Libro dei Canti — banca dati.json';

const loading = new Map();
const load = (src) => {
  if (!loading.has(src)) {
    loading.set(src, new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = res;
      s.onerror = () => { loading.delete(src); s.remove();
        rej(new Error('Google non raggiungibile')); };
      document.head.append(s);
    }));
  }
  return loading.get(src);
};

// L'accesso Google dura circa un'ora e vive solo in memoria. La finestra
// di accesso si apre solo dopo un tocco: senza, i telefoni la bloccano.
const GSI = 'https://accounts.google.com/gsi/client';
let tokenClient = null;
let accessToken = null;
let expiresAt = 0;
const hasToken = () => accessToken !== null && Date.now() < expiresAt;

export async function signIn() {
  // Se lo script è già pronto non si aspetta nulla: il tocco vale ancora.
  if (!globalThis.google?.accounts?.oauth2) await load(GSI);
  if (!tokenClient) {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID, scope: SCOPE,
      callback: () => {},
    });
  }
  return new Promise((resolve, reject) => {
    tokenClient.callback = (r) => {
      if (r.error) return reject(new Error(r.error));
      accessToken = r.access_token;
      expiresAt = Date.now() + (Number(r.expires_in || 3600) - 60) * 1000;
      hideLogin();
      resolve(accessToken);
    };
    tokenClient.error_callback = (e) => reject(new Error(
      e?.type === 'popup_closed' ? 'finestra di accesso chiusa'
        : 'finestra di accesso bloccata'));
    tokenClient.requestAccessToken({ prompt: '' });
  });
}

let loginButton = null;
function hideLogin() { loginButton?.remove(); }
function showLogin() {
  if (typeof window === 'undefined') return;
  if (!loginButton) {
    loginButton = document.createElement('button');
    loginButton.type = 'button';
    loginButton.className = 'btn no-print';
    loginButton.style.cssText = 'position:fixed;top:8px;left:50%;'
      + 'transform:translateX(-50%);z-index:50;white-space:nowrap';
    loginButton.addEventListener('click', () => {
      signIn().then(() => document.querySelector('#db-sync').click())
        .catch((e) => { loginButton.textContent = `⚠️ ${e.message}: riprova`; });
    });
  }
  loginButton.textContent = '☁️ Tocca per sincronizzare';
  // Con una finestra di dialogo aperta il pulsante va messo al suo interno.
  (document.querySelector('dialog[open]') ?? document.body).append(loginButton);
}

async function api(path, options = {}) {
  if (!hasToken()) { showLogin(); throw new Error('serve l’accesso Google'); }
  const r = await fetch(`https://www.googleapis.com/${path}`, {
    ...options, cache: 'no-store',
    headers: { Authorization: `Bearer ${accessToken}`,
      ...(options.headers ?? {}) },
  });
  if (r.status === 401) {
    accessToken = null; showLogin();
    throw new Error('accesso Google scaduto');
  }
  if (!r.ok) throw new Error(`Drive ${r.status}`);
  return r;
}

// Sincronizza quando si torna sull'app o torna la rete.
if (typeof window !== 'undefined') {
  const online = () => localStorage.getItem('canti_db_mode') === 'online'
    && localStorage.getItem('canti_db_file');
  const resume = () => {
    if (document.visibilityState !== 'visible' || !online()) return;
    document.querySelector('#db-sync')?.click();
  };
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  document.querySelector('#db-local')?.addEventListener('click', hideLogin);
  document.querySelector('#db-disconnect')?.addEventListener('click', () => {
    if (!online()) hideLogin(); });
  // Script di Google pronto prima del primo tocco.
  if (localStorage.getItem('canti_db_mode') !== 'local') {
    load(GSI).catch(() => {});
  }
}

// Picker: l'amico sceglie una volta il file condiviso da Antonio.
// Dal link di condivisione di Drive all'identificativo del file.
export function fileIdFromLink(text) {
  const t = String(text ?? '').trim();
  const m = t.match(/\/(?:file\/)?d\/([\w-]{20,})/) ?? t.match(/[?&]id=([\w-]{20,})/)
    ?? t.match(/^([\w-]{20,})$/);
  return m ? m[1] : null;
}

// Con fileId il selettore mostra solo quel file: chi ha il link lo
// conferma con un tocco (richiesto da Google per dare accesso).
export async function pickFile(fileId) {
  await load('https://apis.google.com/js/api.js');
  await new Promise((res) => gapi.load('picker', res));
  if (!hasToken()) await signIn();
  return new Promise((resolve) => {
    const view = new google.picker.DocsView()
      .setMimeTypes('application/json').setIncludeFolders(false);
    if (fileId) view.setFileIds(fileId);
    new google.picker.PickerBuilder()
      .setAppId(APP_ID).setDeveloperKey(API_KEY)
      .setOAuthToken(accessToken).addView(view)
      .setCallback((data) => {
        if (data.action === google.picker.Action.PICKED) {
          resolve({ id: data.docs[0].id, name: data.docs[0].name });
        } else if (data.action === google.picker.Action.CANCEL) resolve(null);
      })
      .build().setVisible(true);
  });
}

export async function downloadDb(fileId) {
  const r = await api(`drive/v3/files/${fileId}?alt=media`);
  return r.json();
}

export async function uploadDb(fileId, db) {
  const body = JSON.stringify(db);
  if (!fileId) {
    const boundary = 'libro-canti';
    const meta = { name: DB_NAME, mimeType: 'application/json' };
    const multipart = `--${boundary}\r\nContent-Type: application/json\r\n\r\n`
      + `${JSON.stringify(meta)}\r\n--${boundary}\r\n`
      + `Content-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
    const r = await api('upload/drive/v3/files?uploadType=multipart', {
      method: 'POST', body: multipart,
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    });
    return (await r.json()).id;
  }
  await api(`upload/drive/v3/files/${fileId}?uploadType=media`, {
    method: 'PATCH', body,
    headers: { 'Content-Type': 'application/json' },
  });
  return fileId;
}

export function newEntry(type, data, author) {
  return { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    ts: Date.now(), author: author || 'anonimo', type, ...data };
}

// Sincronizzazione incrementale: scarica, unisce registro locale e
// online per id, applica, riscrive solo se ci sono voci nuove mie.
// La coda in uscita si svuota solo quando le voci si rivedono online:
// un salvataggio simultaneo di un amico non cancella le mie modifiche.
//
// Creare il file è una scelta esplicita (create: true, dopo la conferma
// con i conteggi): senza fileId e senza create non si crea nulla, così
// un amico che annulla la scelta del file non si ritrova un file vuoto
// suo al posto di quello condiviso. Alla creazione si seminano nel
// registro stelline e modifiche già presenti sul telefono; unendosi a
// un file esistente si seminano solo le stelline senza voce nel
// registro (vedi seedDescriptors). Restituisce anche baseSongs grezza:
// sul telefono gli importati restano la base, modifiche e stelline si
// derivano dal registro.
export async function syncNow({ fileId, baseSongs, entries, outbox,
  favorites = [], edits = {}, author = 'anonimo', create = false }) {
  if (!fileId && !create) {
    throw new Error('Nessun file collegato: scegli o crea il file '
      + 'da ⚙️ Banca dati. Nulla è stato creato.');
  }
  const remote = fileId ? await downloadDb(fileId) : null;
  if (remote && remote.format !== 'libro-canti-db') {
    throw new Error('Il file scelto non è una banca dati del Libro '
      + 'dei Canti: non è stato toccato.');
  }
  const remoteEntries = remote?.entries ?? [];
  const stillOut = unconfirmed(outbox, remoteEntries);
  let merged = mergeEntries(entries, mergeEntries(remoteEntries, stillOut));
  const seeds = seedDescriptors({ favorites, edits,
    remoteEntries: merged, includeEdits: !remote })
    .map(({ type, ...data }) => newEntry(type, data, author));
  if (seeds.length) merged = mergeEntries(merged, seeds);
  const effectiveBase = remote?.baseSongs ?? baseSongs;
  // I canzonieri importati solo su questo telefono restano sul telefono:
  // non vanno nel file condiviso e la sincronizzazione non li cancella.
  const withLocal = (shared) => {
    const ids = new Set(shared.map((s) => s.id));
    return [...shared, ...(baseSongs ?? []).filter((s) => !ids.has(s.id))];
  };
  const applied = applyEntries(effectiveBase, merged, favorites);
  const mine = [...stillOut, ...seeds];
  let id = fileId;
  if (!remote || mine.length || merged.length !== remoteEntries.length) {
    id = await uploadDb(fileId, {
      format: 'libro-canti-db', version: 1,
      baseSongs: effectiveBase, entries: merged,
    });
    // Verifica: rileggi e conferma le mie voci, altrimenti restano in coda.
    const check = await downloadDb(id);
    const missing = unconfirmed(mine, check.entries ?? []);
    if (missing.length) {
      const again = mergeEntries(check.entries ?? [], missing);
      await uploadDb(id, { ...check, entries: again });
      const againBase = check.baseSongs ?? effectiveBase;
      return { fileId: id, baseSongs: withLocal(againBase), entries: again,
        outbox: missing, ...applyEntries(againBase, again, favorites) };
    }
  }
  return { fileId: id, baseSongs: withLocal(effectiveBase), entries: merged,
    outbox: [], ...applied };
}
