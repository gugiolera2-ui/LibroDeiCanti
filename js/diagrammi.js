// 🎸 Diagrammi degli accordi: posizioni aperte, altrimenti barré.
import { parseChord, keyName } from './chords.js';

// Corde dalla 6ª (Mi basso) alla 1ª; -1 = corda da non suonare.
const OPEN = {
  '0:': 'x32010', '2:': 'xx0232', '4:': '022100', '7:': '320003', '9:': 'x02220',
  '2:m': 'xx0231', '4:m': '022000', '9:m': 'x02210',
  '0:7': 'x32310', '2:7': 'xx0212', '4:7': '020100', '7:7': '320001', '9:7': 'x02020', '11:7': 'x21202',
  '2:m7': 'xx0211', '4:m7': '020000', '9:m7': 'x02010',
  '0:maj7': 'x32000', '2:maj7': 'xx0222', '5:maj7': 'xx3210', '7:maj7': '320002', '9:maj7': 'x02120',
  '2:sus4': 'xx0233', '4:sus4': '022200', '9:sus4': 'x02230',
  '2:sus2': 'xx0230', '9:sus2': 'x02200',
};
// Forme mobili: tasti relativi al barré, con radice sulla 6ª (E) o 5ª (A).
const E = { '': '022100', m: '022000', 7: '020100', m7: '020000', maj7: '0x110x',
  sus4: '022200', 7.4: '020200', 6: '022120', m6: '022020', dim: '01202x',
  aug: '03211x', sus2: '024400', 9: '020102', add9: '024100' };
const A = { '': 'x02220', m: 'x02210', 7: 'x02020', m7: 'x02010', maj7: 'x02120',
  sus4: 'x02230', 7.4: 'x02030', sus2: 'x02200', 6: 'x02222', m6: 'x02212',
  dim: 'x0121x', aug: 'x03221', 9: 'x02000', add9: 'x02420' };
A[9] = 'x02423'; E.add9 = '022102';

export function quality(suffix) {
  const s = String(suffix).replace(/[()\s]/g, '').toLowerCase().replace(/^-/, 'm')
    .replace(/^min/, 'm');
  const table = { '': '', 5: '', m: 'm', 7: '7', m7: 'm7', '7+': 'maj7', maj7: 'maj7',
    maj: 'maj7', 4: 'sus4', sus: 'sus4', sus4: 'sus4', 2: 'sus2', sus2: 'sus2',
    '4/7': '7.4', '7/4': '7.4', 47: '7.4', '7sus4': '7.4', 6: '6', m6: 'm6',
    dim: 'dim', '°': 'dim', '+': 'aug', aug: 'aug', '5+': 'aug', 9: '9',
    add9: 'add9' };
  return s in table ? { q: table[s], exact: true }
    : { q: /^m(?!aj)/.test(s) ? 'm' : '', exact: false };
}
const parse = (t) => [...t].map((c) => (c === 'x' ? -1 : Number(c)));

export function shapeFor(pc, q) {
  if (OPEN[`${pc}:${q}`]) return parse(OPEN[`${pc}:${q}`]);
  const found = [[E, 4], [A, 9]].filter(([set]) => set[q]).map(([set, root]) => {
    const fret = (pc - root + 12) % 12 || 12;
    return parse(set[q]).map((f) => (f < 0 ? -1 : f + fret));
  });
  found.sort((a, b) => Math.max(...a) - Math.max(...b));
  return found[0] ?? null;
}

export function diagram(text) {
  const chord = parseChord(text);
  if (!chord) return null;
  const { q, exact } = quality(chord.suffix);
  const frets = shapeFor(chord.pc, q);
  if (!frets) return null;
  const top = Math.max(...frets);
  const first = top <= 4 ? 1 : Math.min(...frets.filter((f) => f > 0));
  const x = (i) => 30 + i * 22;
  const y = (row) => 34 + row * 28;
  let svg = '';
  for (let i = 0; i < 6; i++) svg += `<line x1="${x(i)}" y1="${y(0)}" x2="${x(i)}" y2="${y(5)}"/>`;
  for (let r = 0; r <= 5; r++) {
    svg += `<line x1="${x(0)}" y1="${y(r)}" x2="${x(5)}" y2="${y(r)}"${r === 0 && first === 1 ? ' stroke-width="5"' : ''}/>`;
  }
  frets.forEach((f, i) => {
    if (f < 0) svg += `<text x="${x(i)}" y="24">×</text>`;
    else if (f === 0) svg += `<circle cx="${x(i)}" cy="19" r="5" fill="none"/>`;
    else svg += `<circle class="dot" cx="${x(i)}" cy="${y(f - first) + 14}" r="8"/>`;
  });
  if (first > 1) svg += `<text x="10" y="${y(0) + 19}">${first}°</text>`;
  const notes = [];
  if (chord.bassPc !== null) notes.push(`al basso: ${keyName(chord.bassPc, false)}`);
  if (!exact) notes.push('diagramma dell’accordo base');
  return { svg: `<svg viewBox="0 0 160 180" width="200" role="img">${svg}</svg>`,
    note: notes.join(' · ') };
}
