import assert from 'node:assert/strict';
import { backupCounts, buildBackup, parseBackup } from '../js/backup.js';

const data = {
  imported: [{ id: 'a', title: 'Canto A', body: '[Do]Testo' }],
  edits: { a: { title: 'Canto A (mio)', category: 'Ingresso', key: 'Do', body: '[Do]Testo' } },
  favorites: ['a', 'b'],
  scaletta: ['b', 'a'],
  recent: ['a'],
  transpose: { a: -2, b: 0 },
  prefs: { notation: 'int', theme: 'ghiaccio', fontScale: 1.3,
    customColors: { chord: '#008000' } },
};

// Round-trip: ciò che si esporta si ripristina identico.
const backup = buildBackup(data, '2026-12-21T12:00:00.000Z');
const restored = parseBackup(JSON.parse(JSON.stringify(backup)));
assert.deepEqual(restored, backup);
assert.deepEqual(backup.transpose, { a: -2 });
assert.deepEqual(backupCounts(restored),
  { imported: 1, edits: 1, favorites: 2, scaletta: 2 });

// Un canzoniere (array o {songs}) non è un backup.
assert.equal(parseBackup([{ id: 'a', title: 'A', body: 'x' }]), null);
assert.equal(parseBackup({ songs: [] }), null);
assert.equal(parseBackup(null), null);

// Dati sporchi vengono normalizzati, non fanno esplodere il ripristino.
const dirty = parseBackup({ type: 'libro-dei-canti-backup',
  imported: [{ id: 'ok', title: 'Ok', body: 'x' }, { id: 'senza-testo' }, null],
  edits: { ok: { title: 'Ok' }, rotto: 'no' },
  favorites: ['ok', 42], scaletta: 'no', recent: ['ok'], transpose: { ok: -2, rotto: 'x', fuori: 99 },
  prefs: { notation: 'boh', fontScale: 'grande', theme: 'inesistente' } });
assert.equal(dirty.imported.length, 1);
assert.deepEqual(Object.keys(dirty.edits), ['ok']);
assert.deepEqual(dirty.favorites, ['ok']);
assert.deepEqual(dirty.scaletta, []);
assert.deepEqual(dirty.transpose, { ok: -2, fuori: 3 }); // 99 mod 12
assert.equal(dirty.prefs.notation, 'it');
assert.equal(dirty.prefs.fontScale, 1);
assert.equal(dirty.prefs.theme, 'pergamena');

console.log('backup.test.mjs: OK');

// Migrazione doppioni: i dati personali sul rimosso passano al tenuto.
import { migrateAliases } from '../js/backup.js';
const mig = migrateAliases({
  favorites: ['rimosso', 'tenuto', 'altro'],
  scaletta: ['rimosso', 'tenuto'],
  recent: ['rimosso'],
  edits: { rimosso: { category: 'Comunione' } },
  transpose: { rimosso: -2 },
}, { rimosso: 'tenuto' });
assert.deepEqual(mig.favorites, ['tenuto', 'altro']);
assert.deepEqual(mig.scaletta, ['tenuto']);
assert.deepEqual(mig.recent, ['tenuto']);
assert.deepEqual(mig.edits, { tenuto: { category: 'Comunione' } });
assert.deepEqual(mig.transpose, { tenuto: -2 });
assert.equal(mig.moved.edits, 1);
// Conflitto: modifica su entrambi, resta quella del tenuto e si conta.
const conf = migrateAliases({
  favorites: [], scaletta: [], recent: [],
  edits: { rimosso: { title: 'Vecchia' }, tenuto: { title: 'Nuova' } },
  transpose: {},
}, { rimosso: 'tenuto' });
assert.deepEqual(conf.edits, { tenuto: { title: 'Nuova' } });
assert.equal(conf.moved.conflicts, 1);
console.log('migrateAliases: OK');

// Ritornelli e preferenze: andata e ritorno, dati sporchi, backup vecchi.
const rit = { check: 'abcd1234', from: 0, to: 3, after: { 7: 1, 11: 2 } };
const full = buildBackup({ ...data, rits: { a: rit, b: { check: 1 }, c: null },
  parts: { a: 'Comunione', b: 5 }, hidden: ['z'], booksOff: ['Libretto 2'],
  prefs: { ...data.prefs, leading: 1.8, chordHl: true, hideChords: false, speed: 7 } });
assert.deepEqual(parseBackup(JSON.parse(JSON.stringify(full))), full);
assert.deepEqual(full.rits, { a: rit });
assert.deepEqual(full.parts, { a: 'Comunione' });
assert.deepEqual([full.hidden, full.booksOff], [['z'], ['Libretto 2']]);
assert.deepEqual([full.prefs.leading, full.prefs.chordHl, full.prefs.hideChords,
  full.prefs.speed], [1.8, true, false, 7]);
for (const key of ['rits', 'parts', 'hidden', 'booksOff']) assert.ok(!(key in backup), key);
for (const key of ['leading', 'chordHl', 'hideChords', 'speed']) {
  assert.ok(!(key in backup.prefs), key);
}
