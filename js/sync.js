// Motore di unione per la banca dati online del Libro dei Canti.
// Principio: il file condiviso su Drive contiene il pacchetto base grezzo
// + un registro di modifiche. Ogni modifica ha un id unico; unire due
// copie = unione degli id, mai sovrascrittura cieca. Chi scrive tiene le
// proprie modifiche in una "coda in uscita" finché non le rivede nel file
// online: se due salvataggi simultanei si pestano, la modifica mancante
// viene ri-unita al giro successivo e non si perde.
//
// Sul telefono, canti importati = base grezza remota; modifiche e
// stelline si DERIVANO dal registro a ogni sincronizzazione (deriveEdits,
// deriveFavorites), così una vecchia copia locale non copre mai una
// modifica più recente di un amico. Le modifiche locali senza nessuna
// voce nel registro restano come strato personale sul telefono.

export function mergeEntries(localEntries = [], remoteEntries = []) {
  const byId = new Map();
  for (const e of [...remoteEntries, ...localEntries]) {
    if (e && e.id && !byId.has(e.id)) byId.set(e.id, e);
  }
  return [...byId.values()].sort((a, b) =>
    (a.ts - b.ts) || String(a.id).localeCompare(String(b.id)));
}

// Ultima patch per canto dal registro, campo per campo. Vale per tutti
// i canti, anche i 24 pubblici che non stanno nella base importata:
// le loro modifiche si propagano come le altre.
export function latestEdits(entries = []) {
  const edits = {};
  for (const e of mergeEntries(entries)) {
    if (e.type !== 'edit' || !e.songId
        || !e.patch || typeof e.patch !== 'object') continue;
    edits[e.songId] = { ...(edits[e.songId] ?? {}), ...e.patch };
  }
  return edits;
}

// Modifiche da mostrare: quelle del registro, più le modifiche locali
// per canti che nel registro non hanno nessuna voce (strato personale:
// es. modifiche fatte in Locale prima di unirsi al file di un amico, che
// non vengono seminate per non sovrascrivere il lavoro altrui). Se un
// canto ha voci nel registro, vince il registro: la copia locale vecchia
// non copre la modifica più recente di un amico.
export function deriveEdits(entries = [], localEdits = {}) {
  const shared = latestEdits(entries);
  const out = { ...shared };
  for (const [songId, patch] of Object.entries(localEdits ?? {})) {
    if (!(songId in shared)) out[songId] = patch;
  }
  return out;
}

// Stelline condivise (decisione di Antonio, 2026-12-21): ogni tocco è
// una voce esplicita con value true/false, così anche togliere la
// stellina si propaga e non "risorge" alla sincronizzazione successiva.
// Per canto vince l'ultima voce, chiunque l'abbia messa. Le stelline
// locali contano solo per canti senza nessuna voce nel registro
// (semina sicura: una stellina tolta da un amico non risorge).
export function deriveFavorites(entries = [], localFavorites = []) {
  const withEntry = new Set();
  const favorites = new Set();
  for (const e of mergeEntries(entries)) {
    if (e.type !== 'favorite' || !e.songId
        || typeof e.value !== 'boolean') continue;
    withEntry.add(e.songId);
    if (e.value) favorites.add(e.songId); else favorites.delete(e.songId);
  }
  for (const songId of localFavorites) {
    if (!withEntry.has(songId)) favorites.add(songId);
  }
  return [...favorites];
}

// Semina iniziale, come descrittori {type, ...} da firmare con newEntry.
// Creando il file (includeEdits): entrano le stelline e le modifiche già
// fatte sul telefono, altrimenti gli amici non le vedrebbero mai.
// Unendosi a un file esistente: solo le stelline locali per canti senza
// nessuna voce favorite nel registro (unione sicura, niente
// resurrezioni); le modifiche locali preesistenti NON si seminano, per
// non sovrascrivere il lavoro degli amici: restano strato personale.
// In entrambi i casi non si duplica ciò che ha già una voce nel registro.
export function seedDescriptors({ favorites = [], edits = {},
  remoteEntries = [], includeEdits = false } = {}) {
  const favoriteWithEntry = new Set();
  const editWithEntry = new Set();
  for (const e of remoteEntries) {
    if (!e?.songId) continue;
    if (e.type === 'favorite') favoriteWithEntry.add(e.songId);
    if (e.type === 'edit') editWithEntry.add(e.songId);
  }
  const out = [];
  for (const songId of favorites) {
    if (!favoriteWithEntry.has(songId)) {
      out.push({ type: 'favorite', songId, value: true });
    }
  }
  if (includeEdits) {
    for (const [songId, patch] of Object.entries(edits ?? {})) {
      if (!editWithEntry.has(songId)
          && patch && typeof patch === 'object' && Object.keys(patch).length) {
        out.push({ type: 'edit', songId, patch: { ...patch }, base: 0 });
      }
    }
  }
  return out;
}

// Canti aggiunti da un amico con una voce add-song: stanno nel registro,
// non nella base grezza, e vanno rimessi tra gli importati sul telefono.
export function addedSongs(entries = []) {
  const byId = new Map();
  for (const e of mergeEntries(entries)) {
    if (e.type === 'add-song' && e.song?.id && !byId.has(e.song.id)) {
      byId.set(e.song.id, { ...e.song });
    }
  }
  return [...byId.values()];
}

// Applica il registro ai canti base. Per ogni canto e ogni campo vince
// l'ultima modifica; se due persone toccano lo stesso campo dello stesso
// canto partendo dalla stessa versione, è un conflitto vero e va
// segnalato. Le modifiche a canti fuori base (i 24 pubblici) non
// aggiungono canti qui, ma i conflitti si rilevano lo stesso e la patch
// si ricava con latestEdits.
export function applyEntries(songs, entries, baseFavorites = []) {
  const out = new Map(songs.map(s => [s.id, { ...s }]));
  const lastSeen = new Map(); // "songId:campo" -> entry applicata
  const conflicts = [];
  for (const e of mergeEntries(entries)) {
    if (e.type === 'add-song' && e.song?.id) {
      if (!out.has(e.song.id)) out.set(e.song.id, { ...e.song });
      continue;
    }
    if (e.type === 'favorite') continue; // vedi deriveFavorites
    if (e.type !== 'edit' || !e.songId) continue;
    const song = out.get(e.songId);
    for (const [field, value] of Object.entries(e.patch ?? {})) {
      const key = `${e.songId}:${field}`;
      const prev = lastSeen.get(key);
      if (prev && prev.author !== e.author && (e.base ?? 0) <= (prev.base ?? 0)
          && JSON.stringify(prev.patch[field]) !== JSON.stringify(value)) {
        conflicts.push({ songId: e.songId, field, kept: e, overwritten: prev });
      }
      if (song) song[field] = value;
      lastSeen.set(key, e);
    }
  }
  return { songs: [...out.values()],
    favorites: deriveFavorites(entries, baseFavorites), conflicts };
}

// Modifiche mie non ancora confermate nel file online: da ri-unire e
// riscrivere, così un salvataggio simultaneo di un amico non le cancella.
export function unconfirmed(outbox = [], remoteEntries = []) {
  const remoteIds = new Set(remoteEntries.map(e => e.id));
  return outbox.filter(e => !remoteIds.has(e.id));
}

// Condivise: modifiche al repertorio e stelline (Antonio, 2026-12-21: il
// lavoro di classificazione si divide tra amici). Personali: scaletta,
// trasposizioni, recenti, tema e carattere — restano sul telefono (o nel
// backup personale), non entrano nella banca dati comune.
export const SHARED_TYPES = new Set(['edit', 'add-song', 'favorite']);
export function isShared(entry) { return SHARED_TYPES.has(entry?.type); }
