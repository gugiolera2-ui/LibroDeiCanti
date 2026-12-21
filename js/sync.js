// Motore di unione per la banca dati online del Libro dei Canti (prototipo).
// Principio: il file condiviso su Drive contiene il pacchetto base + un
// registro di modifiche. Ogni modifica ha un id unico; unire due copie =
// unione degli id, mai sovrascrittura cieca. Chi scrive tiene le proprie
// modifiche in una "coda in uscita" finché non le rivede nel file online:
// se due salvataggi simultanei si pestano, la modifica mancante viene
// ri-unita al giro successivo e non si perde.

export function mergeEntries(localEntries = [], remoteEntries = []) {
  const byId = new Map();
  for (const e of [...remoteEntries, ...localEntries]) {
    if (e && e.id && !byId.has(e.id)) byId.set(e.id, e);
  }
  return [...byId.values()].sort((a, b) =>
    (a.ts - b.ts) || String(a.id).localeCompare(String(b.id)));
}

// Applica il registro ai canti base. Per ogni canto e ogni campo vince
// l'ultima modifica; se due persone toccano lo stesso campo dello stesso
// canto partendo dalla stessa versione, è un conflitto vero e va segnalato.
export function applyEntries(songs, entries, baseFavorites = []) {
  const out = new Map(songs.map(s => [s.id, { ...s }]));
  const favorites = new Set(baseFavorites);
  const lastSeen = new Map(); // "songId:campo" -> entry applicata
  const conflicts = [];
  for (const e of mergeEntries(entries)) {
    if (e.type === 'add-song' && e.song?.id) {
      if (!out.has(e.song.id)) out.set(e.song.id, { ...e.song });
      continue;
    }
    // Stelline condivise (decisione di Antonio, 2026-12-21): ogni tocco è
    // una voce esplicita con value true/false, così anche togliere la
    // stellina si propaga e non "risorge" alla sincronizzazione successiva.
    // Per canto vince l'ultima voce, chiunque l'abbia messa.
    if (e.type === 'favorite' && e.songId && typeof e.value === 'boolean') {
      if (e.value) favorites.add(e.songId); else favorites.delete(e.songId);
      continue;
    }
    if (e.type !== 'edit' || !out.has(e.songId)) continue;
    const song = out.get(e.songId);
    for (const [field, value] of Object.entries(e.patch ?? {})) {
      const key = `${e.songId}:${field}`;
      const prev = lastSeen.get(key);
      if (prev && prev.author !== e.author && (e.base ?? 0) <= (prev.base ?? 0)
          && JSON.stringify(prev.patch[field]) !== JSON.stringify(value)) {
        conflicts.push({ songId: e.songId, field, kept: e, overwritten: prev });
      }
      song[field] = value;
      lastSeen.set(key, e);
    }
  }
  return { songs: [...out.values()], favorites: [...favorites], conflicts };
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
