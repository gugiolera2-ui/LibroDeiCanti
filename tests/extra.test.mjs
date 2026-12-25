import test from 'node:test';
import assert from 'node:assert/strict';
import { almost } from '../js/extra.js';

const words = new Set('alleluia eucaristia signore pace io sono con te'.split(' '));
test('refusi perdonati', () => {
  for (const q of ['aleluia', 'alelluia', 'eucarestia', 'singore', 'allel', 'signroe pace']) {
    assert.ok(almost(q, words), q);
  }
});
test('parole diverse o corte non bastano', () => {
  for (const q of ['gloria', 'pane nuovo', 'tu', 'alleluia gloria']) {
    assert.ok(!almost(q, words), q);
  }
});
