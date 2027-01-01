// Tempo liturgico, scalette salvate, condivisione e Annulla.
export const TEMPI = ['Avvento', 'Natale', 'Quaresima', 'Pasqua'];
// Canti dei canzonieri privati riconosciuti da un'impronta dell'id,
// così nel codice pubblico non compaiono i loro titoli.
const BY_HASH = {"3c0097b1":"Avvento","0e2fca96":"Avvento","8ee8dba4":"Avvento","3f67a640":"Avvento","ec8a4eb5":"Avvento","3e28bc8e":"Avvento","07b0fa79":"Avvento","8f62e17f":"Avvento","a849e49d":"Avvento","28be12b5":"Avvento","24c75ea1":"Natale","971e153d":"Natale","b3f01295":"Natale","f3b84aca":"Natale","12c7450c":"Natale","22fb04df":"Natale","de896911":"Natale","1d9a8fb5":"Natale","6193f614":"Natale","083c02f6":"Natale","75d9e6b0":"Natale","85e609be":"Natale","a06aa370":"Natale","3d78e03d":"Natale","6662fabc":"Natale","9114e4f7":"Natale","0681a1d7":"Natale","54a8e55c":"Natale","f854405d":"Quaresima","c565ef0e":"Quaresima","3a1ca986":"Quaresima","0aece938":"Quaresima","a4e95843":"Quaresima","95f9fbcb":"Quaresima","9b9e4c56":"Quaresima","38bba5e0":"Quaresima","b0373cfe":"Pasqua","4aeff8d4":"Pasqua","0b02da4e":"Pasqua","aaa3d605":"Pasqua","fa964b47":"Pasqua","fcbf4910":"Pasqua","48f040d8":"Pasqua","b2511e0f":"Pasqua","0b9bbd34":"Pasqua","0fbbd996":"Pasqua","bf048c29":"Pasqua","714d0f60":"Pasqua","456a5418":"Pasqua","b078680d":"Pasqua","f2d90329":"Pasqua","013ef7eb":"Pasqua","3ecca5d6":"Pasqua"};
export function hash(s) {
  let x = 0x811c9dc5;
  for (const c of s) x = Math.imul(x ^ c.codePointAt(0), 0x01000193) >>> 0;
  return x.toString(16).padStart(8, '0');
}
export const inTempo = (song, tempo) => BY_HASH[hash(song.id)] === tempo
  || String(song.category ?? '').includes(tempo);

export function validScalette(v) {
  return (Array.isArray(v) ? v : []).filter((s) => s && typeof s.name === 'string'
    && typeof s.date === 'string' && Array.isArray(s.ids)
    && s.ids.every((x) => typeof x === 'string'));
}
export const itDate = (iso) => iso.split('-').reverse().join('/');

export async function shareText(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}

// Copia di sicurezza prima di una cancellazione (un livello).
function store(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('libro-canti', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('undo');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('undo', mode);
      const req = run(tx.objectStore('undo'));
      tx.oncomplete = () => { open.result.close(); resolve(req.result); };
      tx.onerror = () => { open.result.close(); reject(tx.error); };
    };
  });
}
export function snapshot(label, keys) {
  const values = Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)]));
  return store('readwrite', (s) => s.put({ label, values, at: Date.now() }, 'last'))
    .then(() => true, () => false);
}
export const lastSnapshot = () => store('readonly', (s) => s.get('last')).catch(() => null);
export async function undoLast() {
  const last = await lastSnapshot();
  if (!last) { alert('Non c’è niente da annullare.'); return; }
  const time = new Date(last.at).toLocaleString('it-IT');
  if (!confirm(`Annullare «${last.label}» (${time})? Si torna a com’era prima.`)) return;
  try {
    for (const [k, v] of Object.entries(last.values)) {
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
    }
  } catch { alert('Spazio del telefono insufficiente: annullamento non riuscito.'); return; }
  await store('readwrite', (s) => s.delete('last'));
  location.reload();
}
export function offerUndo(label) {
  document.querySelector('#undo-bar')?.remove();
  const bar = document.createElement('div');
  bar.id = 'undo-bar';
  const text = document.createElement('span');
  text.textContent = `${label}: fatto.`;
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'btn'; button.textContent = '↩️ Annulla';
  button.onclick = undoLast;
  bar.append(text, button);
  document.body.append(bar);
  setTimeout(() => bar.remove(), 10000);
}

// Ricerca che perdona i refusi: una lettera sbagliata, mancante, in più o
// scambiata con la vicina (due dalle 8 lettere). Le parole corte, esatte.
function distance(a, b) {
  let before = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], before[j - 2] + 1);
      }
    }
    before = prev;
    prev = row;
  }
  return prev[b.length];
}

/** Vero se ogni parola cercata compare, anche con un refuso, fra quelle del testo. */
export function almost(query, words) {
  return query.split(' ').filter(Boolean).every((word) => {
    if (words.has(word)) return true;
    const allowed = word.length >= 8 ? 2 : word.length >= 4 ? 1 : 0;
    for (const other of words) {
      // Le parole a metà (mentre si scrive) valgono come inizio.
      if (other.startsWith(word)) return true;
      if (allowed && Math.abs(other.length - word.length) <= allowed
        && distance(word, other) <= allowed) return true;
    }
    return false;
  });
}

// Se il telefono non riesce a salvare, lo si dice: prima taceva.
export function watchStorage() {
  const save = Storage.prototype.setItem;
  Storage.prototype.setItem = function setItem(key, value) {
    try { save.call(this, key, value); }
    catch (error) { showStorageWarning(); throw error; }
  };
}
function showStorageWarning() {
  if (document.querySelector('#storage-warning')) return;
  const bar = document.createElement('div');
  bar.id = 'storage-warning';
  bar.setAttribute('role', 'alert');
  const text = document.createElement('span');
  text.textContent = '⚠️ Salvataggio non riuscito: memoria del telefono piena o bloccata. '
    + 'L’ultima modifica potrebbe perdersi: fai un backup da ⚙️.';
  const close = document.createElement('button');
  close.type = 'button'; close.className = 'btn'; close.textContent = 'Ho capito';
  close.onclick = () => bar.remove();
  bar.append(text, close);
  (document.querySelector('dialog[open]') ?? document.body).append(bar);
}

// Ricerca nei canti, uguale in «Tutti i canti» e nei canti per la Messa.
export const norm = (t) => t.toLowerCase().normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, ' ');
// Accordi e punteggiatura via: «terr[Sol]a, silenziosa» si trova
// scrivendo «terra silenziosa».
export const fold = (t) => norm(t.replace(/\[[^\]]*\]/g, '')).replace(/j/g, 'i')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Quanto il canto risponde alla ricerca (già passata da fold); 0 = per niente. */
export function score(song, query) {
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
}
