import test from 'node:test';
import assert from 'node:assert/strict';
import { capoSuggestion, keyName, parseChord, transposeChord } from '../js/chords.js';
import { SONGS } from '../js/songs.js';

test('trasposizione e notazione', () => {
  assert.equal(transposeChord('Sol', 2, 'it', 9), 'La');
  assert.equal(transposeChord('Lam', 3, 'int', 0), 'Cm');
  assert.equal(transposeChord('Sib', 2, 'it', 0), 'Do');
  assert.equal(transposeChord('Do/Mi', 2, 'int', 2), 'D/F#');
  assert.equal(transposeChord('Fa', 1, 'it', 10), 'Solb');
  assert.equal(keyName(10, false, 'it'), 'Sib');
  assert.equal(keyName(10, false, 'int'), 'Bb');
});

test('capotasto', () => {
  assert.deepEqual(capoSuggestion(10, false), { shape: 9, capo: 1 });
  assert.deepEqual(capoSuggestion(0, true), { shape: 9, capo: 3 }); // Dom = Lam capo 3
  assert.deepEqual(capoSuggestion(2, true), { shape: 9, capo: 5 }); // Rem = Lam capo 5 (aperta, non Sim barrè)
});

test('tutti gli accordi dei canti sono validi', () => {
  assert.equal(SONGS.length, 24);
  for (const song of SONGS) {
    assert.ok(parseChord(song.key), `${song.title} tonalità`);
    for (const match of song.body.matchAll(/\[([^\]]+)\]/g)) {
      assert.ok(parseChord(match[1]), `${song.title}: ${match[1]}`);
    }
  }
});

test('ortografia nelle tonalità minori (relativa maggiore)', () => {
  // Lam +3 = Dom: Sol diventa Sib, non La#
  assert.equal(transposeChord('Sol', 3, 'it', 0, true), 'Sib');
  assert.equal(transposeChord('Sol', 3, 'int', 0, true), 'Bb');
  // Lam +5 = Rem: Do diventa Fa, Lam diventa Rem
  assert.equal(transposeChord('Lam', 5, 'it', 2, true), 'Rem');
  assert.equal(keyName(0, true, 'it'), 'Dom');
  assert.equal(keyName(2, true, 'it'), 'Rem');
  assert.equal(keyName(8, true, 'it'), 'Sol#m');
  // Maggiori invariate
  assert.equal(transposeChord('Fa', 1, 'it', 10, false), 'Solb');
});
