// Backup personale del Libro dei Canti: tutto ciò che vive solo sul
// telefono (importati, modifiche, stelline, scaletta, preferenze) in
// un unico file JSON, esportabile e ripristinabile.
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
    prefs: {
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
    prefs: raw.prefs,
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
