import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeEntries, applyEntries, unconfirmed, isShared,
  latestEdits, deriveEdits, deriveFavorites, seedDescriptors,
  addedSongs } from '../js/sync.js';
import { syncNow } from '../js/drive.js';

const base = [
  { id: 'a', title: 'Alto e glorioso Dio', category: 'Ingresso', body: 'x' },
  { id: 'b', title: 'Alleluia delle candeline', category: 'Canti vari', body: 'y' },
];
const e1 = { id: '1', ts: 100, author: 'Antonio', type: 'edit', songId: 'b', base: 0, patch: { category: 'Acclamazione al Vangelo' } };
const e2 = { id: '2', ts: 200, author: 'Marco', type: 'edit', songId: 'a', base: 0, patch: { title: 'Alto e glorioso Dio (rev)' } };

test('unione per id, senza doppioni, ordine deterministico', () => {
  assert.deepEqual(mergeEntries([e2, e1], [e1]).map(e => e.id), ['1', '2']);
});

test('modifiche di due persone a canti diversi convivono', () => {
  const { songs, conflicts } = applyEntries(base, [e1, e2]);
  assert.equal(songs.find(s => s.id === 'b').category, 'Acclamazione al Vangelo');
  assert.equal(songs.find(s => s.id === 'a').title, 'Alto e glorioso Dio (rev)');
  assert.equal(conflicts.length, 0);
});

test('stesso canto e stesso campo da due autori: conflitto segnalato, vince l ultima', () => {
  const e3 = { id: '3', ts: 300, author: 'Marco', type: 'edit', songId: 'b', base: 0, patch: { category: 'Gloria' } };
  const { songs, conflicts } = applyEntries(base, [e1, e3]);
  assert.equal(songs.find(s => s.id === 'b').category, 'Gloria');
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].overwritten.author, 'Antonio');
});

test('salvataggio simultaneo: la modifica non confermata resta da riscrivere', () => {
  assert.deepEqual(unconfirmed([e1, e2], [e2]).map(e => e.id), ['1']);
  assert.deepEqual(unconfirmed([e1], [e1, e2]), []);
});

test('stelline condivise, scaletta e trasposizioni personali', () => {
  assert.equal(isShared(e1), true);
  assert.equal(isShared({ type: 'favorite' }), true);
  assert.equal(isShared({ type: 'scaletta' }), false);
  assert.equal(isShared({ type: 'transpose' }), false);
  assert.equal(isShared({ type: 'theme' }), false);
});

test('stellina messa da un amico compare, tolta si propaga senza risorgere', () => {
  const star = { id: '4', ts: 400, author: 'Marco', type: 'favorite', songId: 'b', value: true };
  const unstar = { id: '5', ts: 500, author: 'Antonio', type: 'favorite', songId: 'b', value: false };
  assert.deepEqual(applyEntries(base, [star]).favorites, ['b']);
  assert.deepEqual(applyEntries(base, [star, unstar]).favorites, []);
  // Riunire una copia vecchia che ha solo la stellina non la resuscita.
  const merged = mergeEntries([star], [star, unstar]);
  assert.deepEqual(applyEntries(base, merged).favorites, []);
});

test('canto aggiunto da un amico entra nel repertorio', () => {
  const add = { id: '9', ts: 400, author: 'Marco', type: 'add-song', song: { id: 'c', title: 'Nuovo', category: 'Ingresso', body: 'z' } };
  assert.equal(applyEntries(base, [add]).songs.length, 3);
});

test('semina alla creazione: stelline e modifiche esistenti entrano nel file', () => {
  const seeds = seedDescriptors({
    favorites: ['a', 'b'],
    edits: { b: { category: 'Acclamazione al Vangelo' } },
    remoteEntries: [], includeEdits: true,
  });
  assert.deepEqual(seeds, [
    { type: 'favorite', songId: 'a', value: true },
    { type: 'favorite', songId: 'b', value: true },
    { type: 'edit', songId: 'b', base: 0,
      patch: { category: 'Acclamazione al Vangelo' } },
  ]);
});

test('semina in unione: solo stelline senza voce, niente resurrezioni, modifiche non seminate', () => {
  const remote = [
    { id: '10', ts: 100, author: 'Marco', type: 'favorite', songId: 'a', value: true },
    { id: '11', ts: 200, author: 'Marco', type: 'favorite', songId: 'a', value: false },
    { id: '12', ts: 300, author: 'Marco', type: 'favorite', songId: 'b', value: true },
  ];
  // Antonio ha le stelline su a (tolta da Marco: non risorge), b (già
  // nel registro: niente doppione) e c (mai vista online: si semina).
  const seeds = seedDescriptors({
    favorites: ['a', 'b', 'c'],
    edits: { c: { category: 'Finale' } },
    remoteEntries: remote, includeEdits: false,
  });
  assert.deepEqual(seeds, [{ type: 'favorite', songId: 'c', value: true }]);
});

test('semina: non duplica ciò che ha già una voce nel registro', () => {
  const seeds = seedDescriptors({
    favorites: ['b'],
    edits: { b: { category: 'Acclamazione al Vangelo' } },
    remoteEntries: [e1,
      { id: '13', ts: 400, author: 'Antonio', type: 'favorite', songId: 'b', value: true }],
    includeEdits: true,
  });
  assert.deepEqual(seeds, []);
});

test('latestEdits: ultima patch per canto, anche fuori dalla base importata', () => {
  const pub1 = { id: '20', ts: 100, author: 'Antonio', type: 'edit', songId: 'pubblico', base: 0, patch: { category: 'Finale', title: 'Vecchio' } };
  const pub2 = { id: '21', ts: 200, author: 'Marco', type: 'edit', songId: 'pubblico', base: 1, patch: { title: 'Nuovo' } };
  assert.deepEqual(latestEdits([pub2, pub1, e1]), {
    pubblico: { category: 'Finale', title: 'Nuovo' },
    b: { category: 'Acclamazione al Vangelo' },
  });
});

test('deriveEdits: il registro vince sulla copia locale vecchia, lo strato personale resta', () => {
  const friend = { id: '22', ts: 500, author: 'Marco', type: 'edit', songId: 'b', base: 0, patch: { category: 'Gloria' } };
  const local = {
    b: { category: 'Canti vari', title: 'Titolo locale vecchio' },
    a: { category: 'Offertorio' }, // nessuna voce nel registro: personale
  };
  assert.deepEqual(deriveEdits([friend], local), {
    b: { category: 'Gloria' },
    a: { category: 'Offertorio' },
  });
});

test('deriveFavorites: dal registro, stelline locali solo senza voce', () => {
  const starB = { id: '23', ts: 100, author: 'Marco', type: 'favorite', songId: 'b', value: true };
  const unstarA = { id: '24', ts: 200, author: 'Marco', type: 'favorite', songId: 'a', value: false };
  // a tolta da Marco non risorge dalla copia locale; c locale senza
  // voce resta; b arriva dal registro.
  assert.deepEqual(deriveFavorites([starB, unstarA], ['a', 'c']).sort(),
    ['b', 'c']);
  assert.deepEqual(deriveFavorites([], ['a']), ['a']);
});

test('modifica a un canto pubblico: non entra nella base, conflitto rilevato', () => {
  const p1 = { id: '25', ts: 100, author: 'Antonio', type: 'edit', songId: 'pubblico', base: 0, patch: { category: 'Finale' } };
  const p2 = { id: '26', ts: 200, author: 'Marco', type: 'edit', songId: 'pubblico', base: 0, patch: { category: 'Gloria' } };
  const { songs, conflicts } = applyEntries(base, [p1, p2]);
  assert.equal(songs.length, 2);
  assert.equal(conflicts.length, 1);
  assert.equal(latestEdits([p1, p2]).pubblico.category, 'Gloria');
});

test('addedSongs: canti aggiunti dagli amici, senza doppioni', () => {
  const add = { id: '27', ts: 100, author: 'Marco', type: 'add-song', song: { id: 'c', title: 'Nuovo' } };
  assert.deepEqual(addedSongs([add, add]).map(s => s.id), ['c']);
});

test('senza file e senza scelta esplicita di creare, syncNow non crea nulla', async () => {
  await assert.rejects(
    syncNow({ fileId: null, baseSongs: base, entries: [], outbox: [] }),
    /Nessun file collegato/);
});
