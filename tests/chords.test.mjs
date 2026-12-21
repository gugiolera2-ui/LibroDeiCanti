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

import { transposeFreeChordLine } from '../js/chords.js';

const freeText = (line, semi = 2, notation = 'it', target = 9, minor = false) => {
  const segs = transposeFreeChordLine(line, semi, notation, target, minor);
  return segs ? segs.map((s) => s.text).join('') : null;
};

test('accordi liberi: introduzioni, finali e righe di soli accordi', () => {
  assert.equal(freeText('Intro: Fa Do Re-7'), 'Intro: Sol Re Mim7');
  assert.equal(freeText('Fin: Sol Do Sol'), 'Fin: La Re La');
  assert.equal(freeText('Strum. Si4 Si Do Re'), 'Strum. Do#4 Do# Re Mi');
  assert.equal(freeText('Fa#-7 Si-7 La4 La'), 'Sol#m7 Do#m7 Si4 Si');
  assert.equal(freeText('(Re Sol La)'), '(Mi La Si)');
  assert.equal(freeText('INTRO: MI LA DO#- LA'), 'INTRO: Fa# Si Re#m Si');
  // Suffissi staccati e barra-estensione non si perdono.
  assert.equal(freeText('RE 7 MI- LA'), 'Mi7 Fa#m Si');
  assert.equal(freeText('Intro: Re La4/7'), 'Intro: Mi Si4/7');
  assert.equal(transposeChord('La4/7', 2, 'it', 9), 'Si4/7');
  // Notazione internazionale anche sulle righe libere.
  assert.equal(freeText('Intro: Fa Do', 0, 'int', 5), 'Intro: F C');
  // Testo normale: nessuna trasposizione, nessuna riga libera.
  assert.equal(freeText('Signore, ascolta la nostra preghiera'), null);
  assert.equal(freeText('Fin. non ci lascia mai'), null);
  assert.equal(freeText('E sia la pace, e sia la gioia'), null);
});
