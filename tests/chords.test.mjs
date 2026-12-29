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

import { unwrapBracketAnnotations } from '../js/chords.js';

test('parentesi non-accordo: intro/fine, sequenze, annotazioni', () => {
  // Intera introduzione/finale tra parentesi: sciolta, poi gli
  // accordi liberi la riconoscono e la trasposono.
  assert.equal(unwrapBracketAnnotations('[INTRO: SOL RE DO]'), 'INTRO: SOL RE DO');
  assert.equal(freeText(unwrapBracketAnnotations('[INTRO: SOL RE DO]')),
    'INTRO: La Mi Re');
  assert.equal(freeText(unwrapBracketAnnotations('[FINE: SOL]')), 'FINE: La');
  assert.equal(freeText(unwrapBracketAnnotations('[DO RE]')), 'Re Mi');
  assert.equal(freeText(unwrapBracketAnnotations('[ Mi- La Re ]')), 'Fa#m Si Mi');
  // In mezzo a una riga di accordi liberi.
  assert.equal(
    freeText(unwrapBracketAnnotations('RE SOL [FINE: DO]')), 'Mi La FINE: Re');
  assert.equal(
    freeText(unwrapBracketAnnotations('DO SOL [1°: FA- FA SOL]')),
    'Re La 1°: Solm Sol La');
  // Parentesi sbilanciate tra righe vicine.
  assert.equal(freeText(unwrapBracketAnnotations('[INTRO: SOL RE')),
    'INTRO: La Mi');
  assert.equal(freeText(unwrapBracketAnnotations('MI- LA- RE7]')),
    'Fa#m Sim Mi7');
  // Annotazioni: testo pulito, niente parentesi.
  assert.equal(unwrapBracketAnnotations('[SOLISTA:]  [CORO:]'), 'SOLISTA:  CORO:');
  assert.equal(unwrapBracketAnnotations('[2 VOLTE IL PRIMO RIT.]'),
    '2 VOLTE IL PRIMO RIT.');
  // Accordi maiuscoli normalizzati; accordi ancorati intatti.
  assert.equal(unwrapBracketAnnotations('[MI]pace [RE7]a voi'), '[Mi]pace [Re7]a voi');
  assert.equal(unwrapBracketAnnotations('Rit.: [Re]Alleluia [La]oh'),
    'Rit.: [Re]Alleluia [La]oh');
  // Sequenza in mezzo al verso: singoli accordi tra parentesi.
  assert.equal(
    unwrapBracketAnnotations('[Fa]luce [BRIDGE: DO SOL]'),
    '[Fa]luce BRIDGE: [Do] [Sol]');
});

test('accordi su riga separata agganciati alle parole', async () => {
  const { mergeChordLine } = await import('../js/chords.js');
  assert.equal(mergeChordLine('Sol        Re', 'Mia roccia tu'), '[Sol]Mia roccia [Re]tu');
  assert.equal(mergeChordLine('Do             Mi-', 'sei pace'), '[Do]sei pace  [Mim]');
  assert.equal(mergeChordLine('Sol Do', ''), null);
  assert.equal(mergeChordLine('Sol Do', 'Re La'), null);
  assert.equal(mergeChordLine('FINE: Sol Do', 'testo qui'), null);
});
