import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeEntries, applyEntries, unconfirmed, isShared } from '../js/sync.js';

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
