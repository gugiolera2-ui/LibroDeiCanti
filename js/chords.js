// Motore accordi: parsing notazione italiana, trasposizione, notazione internazionale.
const IT_ROOTS = { Do:0,'Do#':1,Reb:1,Re:2,'Re#':3,Mib:3,Mi:4,Fa:5,'Fa#':6,Solb:6,Sol:7,'Sol#':8,Lab:8,La:9,'La#':10,Sib:10,Si:11 };
const INT_ROOTS = { C:0,'C#':1,Db:1,D:2,'D#':3,Eb:3,E:4,F:5,'F#':6,Gb:6,G:7,'G#':8,Ab:8,A:9,'A#':10,Bb:10,B:11 };
const IT_SHARP = ['Do','Do#','Re','Re#','Mi','Fa','Fa#','Sol','Sol#','La','La#','Si'];
const IT_FLAT  = ['Do','Reb','Re','Mib','Mi','Fa','Solb','Sol','Lab','La','Sib','Si'];
const INT_SHARP = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const INT_FLAT  = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
// Tonalità maggiori con bemolli: Fa, Sib, Mib, Lab, Reb (pitch class 5,10,3,8,1)
const FLAT_KEYS = new Set([5,10,3,8,1]);

export function parseChord(text) {
  const m = String(text).trim().match(/^(Do|Re|Mi|Fa|Sol|La|Si|C|D|E|F|G|A|B)(#|b)?([^/]*)(?:\/(.+))?$/);
  if (!m) return null;
  const rootName = m[1] + (m[2] ?? '');
  const pc = IT_ROOTS[rootName] ?? INT_ROOTS[rootName];
  if (pc === undefined) return null;
  let bassPc = null;
  if (m[4]) {
    const b = m[4].match(/^(Do|Re|Mi|Fa|Sol|La|Si|C|D|E|F|G|A|B)(#|b)?$/);
    if (b) bassPc = IT_ROOTS[b[1]+(b[2]??'')] ?? INT_ROOTS[b[1]+(b[2]??'')];
  }
  return { pc, suffix: m[3] ?? '', bassPc };
}

export function keyPc(keyName) {
  const p = parseChord(keyName);
  return p ? p.pc : 0;
}
export function isMinorKey(keyName) { return /m(?!aj)/.test(String(keyName).replace(/^(Do|Re|Mi|Fa|Sol|La|Si)/,'')); }

function spell(pc, notation, preferFlat) {
  const table = notation === 'int'
    ? (preferFlat ? INT_FLAT : INT_SHARP)
    : (preferFlat ? IT_FLAT : IT_SHARP);
  return table[((pc % 12) + 12) % 12];
}

/** Traspone un accordo di N semitoni e lo scrive nella notazione scelta. */
// L'ortografia (diesis/bemolli) segue l'armatura: per le tonalità
// minori conta la relativa maggiore (una terza minore sopra).
function preferFlats(keyPc, minor) {
  const rel = (((keyPc + (minor ? 3 : 0)) % 12) + 12) % 12;
  return FLAT_KEYS.has(rel);
}

export function transposeChord(text, semitones, notation = 'it', targetKeyPc = null, minor = false) {
  const chord = parseChord(text);
  if (!chord) return text;
  const preferFlat = targetKeyPc !== null && preferFlats(targetKeyPc, minor);
  let out = spell(chord.pc + semitones, notation, preferFlat) + chord.suffix;
  if (chord.bassPc !== null && chord.bassPc !== undefined) {
    out += '/' + spell(chord.bassPc + semitones, notation, preferFlat);
  }
  return out;
}

export function keyName(pc, minor, notation = 'it') {
  const preferFlat = preferFlats(pc, minor);
  return spell(pc, notation, preferFlat) + (minor ? 'm' : '');
}

/** Suggerimento capotasto: forma facile + capo per arrivare alla tonalità. */
const EASY_SHAPES = [0, 7, 2, 9, 4, 5]; // Do Sol Re La Mi Fa
const EASY_MINOR_SHAPES = [9, 4, 2, 11]; // Lam Mim Rem Sim
export function capoSuggestion(targetPc, minor) {
  let best = null;
  const shapes = minor ? EASY_MINOR_SHAPES : EASY_SHAPES;
  shapes.forEach((shape, i) => {
    const capo = (((targetPc - shape) % 12) + 12) % 12;
    // Forme aperte prima dei barrè (Sim), anche con capo più alto.
    const score = capo + (minor ? i * 2 : 0);
    if (capo > 0 && capo <= 7 && (!best || score < best.score)) {
      best = { shape, capo, score };
    }
  });
  return best ? { shape: best.shape, capo: best.capo } : null;
}
