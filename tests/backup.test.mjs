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
