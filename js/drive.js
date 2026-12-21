// Banca dati online su Google Drive: un unico file condiviso,
// permesso leggero drive.file, scelta del file con Picker una volta sola.
// Condivise: modifiche ai canti e stelline. Personali (mai qui):
// scaletta, trasposizioni, recenti, tema, colori, carattere.
import { mergeEntries, applyEntries, unconfirmed } from './sync.js';

export const CLIENT_ID =
  '962052964842-8pgnjftdmnof77m9ipqmgill6oom6ta0.apps.googleusercontent.com';
export const APP_ID = CLIENT_ID.split('-')[0];
// Chiave Picker ristretta ai siti dell'app e a docs.google.com.
export const API_KEY = 'AIzaSyBF8ArzppTeGWWQH_mIvlZIjA-hdExyNVY';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DB_NAME = 'Libro dei Canti — banca dati.json';

const load = (src) => new Promise((res, rej) => {
  if (document.querySelector(`script[src="${src}"]`)) return res();
  const s = document.createElement('script');
  s.src = src; s.onload = res; s.onerror = rej;
  document.head.append(s);
});

let tokenClient = null;
let accessToken = null;
export async function signIn() {
  await load('https://accounts.google.com/gsi/client');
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
      resolve(accessToken);
    };
    tokenClient.requestAccessToken({ prompt: accessToken ? '' : 'consent' });
  });
}

async function api(path, options = {}) {
  if (!accessToken) await signIn();
  const r = await fetch(`https://www.googleapis.com/${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${accessToken}`,
      ...(options.headers ?? {}) },
  });
  if (r.status === 401) { accessToken = null; return api(path, options); }
  if (!r.ok) throw new Error(`Drive ${r.status}`);
  return r;
}

// Picker: l'amico sceglie una volta il file condiviso da Antonio.
export async function pickFile() {
  await load('https://apis.google.com/js/api.js');
  await new Promise((res) => gapi.load('picker', res));
  if (!accessToken) await signIn();
  return new Promise((resolve) => {
    const view = new google.picker.DocsView()
      .setMimeTypes('application/json').setIncludeFolders(false);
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
export async function syncNow({ fileId, baseSongs, entries, outbox, favorites }) {
  const remote = fileId ? await downloadDb(fileId) : null;
  const remoteEntries = remote?.entries ?? [];
  const stillOut = unconfirmed(outbox, remoteEntries);
  const merged = mergeEntries(entries, mergeEntries(remoteEntries, stillOut));
  const applied = applyEntries(remote?.baseSongs ?? baseSongs, merged, favorites);
  let id = fileId;
  if (!remote || stillOut.length || merged.length !== remoteEntries.length) {
    id = await uploadDb(fileId, {
      format: 'libro-canti-db', version: 1,
      baseSongs: remote?.baseSongs ?? baseSongs, entries: merged,
    });
    // Verifica: rileggi e conferma le mie voci, altrimenti restano in coda.
    const check = await downloadDb(id);
    const missing = unconfirmed(stillOut, check.entries ?? []);
    if (missing.length) {
      const again = mergeEntries(check.entries ?? [], missing);
      await uploadDb(id, { ...check, entries: again });
      return { fileId: id, entries: again, outbox: missing,
        ...applyEntries(check.baseSongs ?? baseSongs, again, favorites) };
    }
  }
  return { fileId: id, entries: merged, outbox: [], ...applied };
}
