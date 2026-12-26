// Backup personale del Libro dei Canti: tutto ciò che vive solo sul
// telefono (importati, modifiche, stelline, scaletta, preferenze) in
// un unico file JSON, esportabile e ripristinabile.
import { validScalette } from './extra.js';

export const BACKUP_TYPE = 'libro-dei-canti-backup';

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const stringArray = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const THEMES = new Set(['pergamena','steampunk','bosco','drago','ghiaccio','avvento','scuro']);
const transposeMap = (v) => {
  const out = {};
  if (isPlainObject(v)) for (const [id, n] of Object.entries(v)) {
    const semis = ((Math.trunc(Number(n)) % 12) + 12) % 12;
    const norm = semis > 6 ? semis - 12 : semis;
    if (Number.isFinite(norm) && norm !== 0) out[id] = norm;
  }
  return out;
};
// Voci aggiunte dopo: entrano solo se presenti, così un backup vecchio
// lascia sul telefono quelle che ha già.
const isLine = (n) => Number.isInteger(n) && n >= 0;
const validRit = (r) => isPlainObject(r) && typeof r.check === 'string'
  && isLine(r.from) && isLine(r.to) && isPlainObject(r.after)
  && Object.entries(r.after).every(([line, n]) => /^\d+$/.test(line)
    && Number.isInteger(n) && n >= 1 && n <= 9);
const onlyValid = (v, valid) => Object.fromEntries(Object.entries(isPlainObject(v) ? v : {})
  .filter(([, x]) => valid(x)));
const extras = (data) => ({
  ...(isPlainObject(data.rits) ? { rits: onlyValid(data.rits, validRit) } : {}),
  ...(isPlainObject(data.parts)
    ? { parts: onlyValid(data.parts, (x) => typeof x === 'string') } : {}),
  ...(Array.isArray(data.hidden) ? { hidden: stringArray(data.hidden) } : {}),
  ...(Array.isArray(data.booksOff) ? { booksOff: stringArray(data.booksOff) } : {}),
});
const extraPrefs = (p = {}) => ({
  ...(Number(p.leading) ? { leading: Math.min(2.2, Math.max(1.2, Number(p.leading))) } : {}),
  ...(typeof p.chordHl === 'boolean' ? { chordHl: p.chordHl } : {}),
  ...(typeof p.hideChords === 'boolean' ? { hideChords: p.hideChords } : {}),
  ...(Number(p.speed) ? { speed: Math.min(10, Math.max(1, Math.round(Number(p.speed)))) } : {}),
});

const validSong = (s) => isPlainObject(s)
  && typeof s.id === 'string' && s.id
  && typeof s.title === 'string' && s.title
  && typeof s.body === 'string' && s.body
  && ['category','author','key'].every((k) => s[k] === undefined || typeof s[k] === 'string');
const validEdit = (e) => isPlainObject(e)
  && ['title','category','key','body'].every((k) => e[k] === undefined || typeof e[k] === 'string');

export function buildBackup(data, exportedAt = new Date().toISOString()) {
  return {
    type: BACKUP_TYPE,
    version: 1,
    exportedAt,
    imported: Array.isArray(data.imported) ? data.imported.filter(validSong) : [],
    edits: isPlainObject(data.edits) ? data.edits : {},
    favorites: stringArray(data.favorites),
    scaletta: stringArray(data.scaletta),
    recent: stringArray(data.recent).slice(0, 8),
    transpose: transposeMap(data.transpose),
    ...(Array.isArray(data.scalette) ? { scalette: validScalette(data.scalette) } : {}),
    ...extras(data),
    prefs: {
      ...extraPrefs(data.prefs),
      notation: data.prefs?.notation === 'int' ? 'int' : 'it',
      theme: THEMES.has(data.prefs?.theme) ? data.prefs.theme : 'pergamena',
      fontScale: Number(data.prefs?.fontScale) || 1,
      customColors: isPlainObject(data.prefs?.customColors) ? data.prefs.customColors : {},
    },
  };
}

// Restituisce il backup normalizzato, o null se il file non è un backup.
// I canti importati senza id/titolo/testo vengono scartati, come
// nell'importazione dei canzonieri.
export function parseBackup(raw) {
  if (!isPlainObject(raw) || raw.type !== BACKUP_TYPE) return null;
  const imported = (Array.isArray(raw.imported) ? raw.imported : [])
    .filter(validSong);
  const edits = {};
  if (isPlainObject(raw.edits)) {
    for (const [id, edit] of Object.entries(raw.edits)) {
      if (validEdit(edit)) edits[id] = edit;
    }
  }
  return buildBackup({
    imported,
    edits,
    favorites: raw.favorites,
    scaletta: raw.scaletta,
    recent: raw.recent,
    transpose: raw.transpose,
    scalette: raw.scalette,
    prefs: raw.prefs,
    rits: raw.rits,
    parts: raw.parts,
    hidden: raw.hidden,
    booksOff: raw.booksOff,
  }, typeof raw.exportedAt === 'string' ? raw.exportedAt : undefined);
}

export function backupCounts(backup) {
  return {
    imported: backup.imported.length,
    edits: Object.keys(backup.edits).length,
    favorites: backup.favorites.length,
    scaletta: backup.scaletta.length,
  };
}

// Migrazione doppioni: un pacchetto ripulito può dichiarare
// aliases {idRimosso: idTenuto}. Stelline, modifiche, scaletta,
// recenti e trasposizioni ricordate sul doppione rimosso passano
// al canto tenuto, così la pulizia non perde nulla di personale.
// Se tenuto e rimosso hanno entrambi una modifica (o trasposizione),
// resta quella del tenuto e il conflitto viene contato, non nascosto.
// I canti nascosti NON migrano: nascondere il doppione non deve
// nascondere il canto tenuto.
export function migrateAliases(data, aliases) {
  const map = {};
  if (isPlainObject(aliases)) {
    for (const [from, to] of Object.entries(aliases)) {
      if (typeof to === 'string' && to && from !== to) map[from] = to;
    }
  }
  const resolve = (id) => {
    let cur = id; const seen = new Set();
    while (map[cur] && !seen.has(cur)) { seen.add(cur); cur = map[cur]; }
    return cur;
  };
  const moved = { favorites: 0, edits: 0, scaletta: 0, recent: 0,
    transpose: 0, conflicts: 0 };
  const mapList = (list, key) => {
    const out = [];
    for (const id of stringArray(list)) {
      const target = resolve(id);
      if (target !== id) moved[key] += 1;
      if (!out.includes(target)) out.push(target);
    }
    return out;
  };
  const favorites = mapList(data.favorites, 'favorites');
  const scaletta = mapList(data.scaletta, 'scaletta');
  const recent = mapList(data.recent, 'recent').slice(0, 8);
  const edits = {};
  if (isPlainObject(data.edits)) {
    // Prima le modifiche già sul tenuto: vincono sui conflitti.
    for (const [id, edit] of Object.entries(data.edits)) {
      if (resolve(id) === id && validEdit(edit)) edits[id] = edit;
    }
    for (const [id, edit] of Object.entries(data.edits)) {
      const target = resolve(id);
      if (target === id || !validEdit(edit)) continue;
      if (edits[target]) moved.conflicts += 1;
      else { edits[target] = edit; moved.edits += 1; }
    }
  }
  const transpose = {};
  const rawTranspose = transposeMap(data.transpose);
  for (const [id, n] of Object.entries(rawTranspose)) {
    if (resolve(id) === id) transpose[id] = n;
  }
  for (const [id, n] of Object.entries(rawTranspose)) {
    const target = resolve(id);
    if (target === id) continue;
    if (transpose[target] !== undefined) moved.conflicts += 1;
    else { transpose[target] = n; moved.transpose += 1; }
  }
  return { favorites, scaletta, recent, edits, transpose, moved };
}
