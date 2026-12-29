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
  let suffix = m[3] ?? '';
  if (m[4]) {
    const b = m[4].match(/^(Do|Re|Mi|Fa|Sol|La|Si|C|D|E|F|G|A|B)(#|b)?$/);
    if (b) bassPc = IT_ROOTS[b[1]+(b[2]??'')] ?? INT_ROOTS[b[1]+(b[2]??'')];
    // "La4/7", "Do7/4": dopo la barra non c'è un basso ma un'estensione:
    // va conservata nel suffisso, non persa nella trasposizione.
    else suffix += '/' + m[4];
  }
  return { pc, suffix, bassPc };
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

/**
 * Righe di accordi in testo libero, senza parentesi quadre ChordPro:
 * introduzioni/finali ("Intro: Fa Do Re-7", "Fin: Sol Do Sol",
 * "Strum. Si4 Si Do Re") e righe di soli accordi sopra il verso
 * ("Fa#-7 Si-7 La4 La", "(Re Sol La)").
 * Nei canzonieri importati sono centinaia: devono colorarsi e
 * trasporre insieme agli altri accordi, non restare testo morto.
 * Restituisce segmenti [{text, chord}] già trasposti, oppure null
 * se la riga non è una riga di accordi liberi (testo normale).
 */
const FREE_LABEL = /^(\s*(?:int\.?|intro|introduzione|finale|fine|fin\.?|interludio|strum\.?|strumentale|stacco|riff|assolo|ponte|bridge|musicale|muto|oppure|versetto recitato|versetto|recitato|solista|coro)\b\s*(?:con chitarra)?\s*[:\-]?\s*)(.*)$/i;
// Etichette che possono comparire anche in mezzo a una riga di accordi
// liberi ("… RE SOL FINE: DO", "… DO 1°: FA- FA SOL"): neutre, non
// trasformano la riga in testo normale.
const FREE_INLINE_LABEL = /^(?:intro|introduzione|int\.?|fine|finale|fin\.?|bridge|ponte|interludio|strum\.?|strumentale|stacco|riff|assolo|versetto|recitato|solista|coro|rit\.?|ritornello|strofa|prima|seconda|ultima|volta|volte|due|ripete|rip\.?|segue|poi|inizio|cappella|canone|parlato|uomini|donne|coda|\d+°):?$/i;
const FREE_ROOT = '(?:Do|Re|Mi|Fa|Sol|La|Si|C|D|E|F|G|A|B)';
const FREE_CHORD = new RegExp(
  `^(${FREE_ROOT})(#|b)?(-|m|min|maj|dim|aug)?(\\d{0,2})(\\+|sus[24]?|add\\d+|°)?(\\([^)]*\\))?` +
  `(?:\\/(${FREE_ROOT})(#|b)?|\\/(\\d+|#\\d+))?$`, 'i');

function titleRoot(root) {
  return root.length === 1 ? root.toUpperCase()
    : root[0].toUpperCase() + root.slice(1).toLowerCase();
}

// Normalizza un accordo libero ("RE-7" -> "Rem7", "Sol/re" -> "Sol/Re")
// e lo traspone; null se il token non è un accordo in senso stretto
// (così "Signore", "Solo", "Siamo" non vengono scambiati per accordi).
function transposeFreeToken(core, semitones, notation, targetKeyPc, minor) {
  // Alternativa tra parentesi attaccata: "Sol(La)", "La(Sol"
  const alt = core.match(/^(.+?)\((.+?)\)?$/);
  if (alt && !/^\d/.test(alt[2])) {
    const a = transposeFreeToken(alt[1], semitones, notation, targetKeyPc, minor);
    const b = transposeFreeToken(alt[2], semitones, notation, targetKeyPc, minor);
    if (a && b) return `${a}(${b})`;
  }
  // Due accordi attaccati col trattino: "FA#-LA" = Fa#m La, "Mi-Re" = Mim Re
  const joined = core.match(new RegExp(`^(${FREE_ROOT}(?:#|b)?)-(${FREE_ROOT}.*)$`, 'i'));
  if (joined && !core.includes('/')) {
    const a = transposeFreeToken(joined[1] + '-', semitones, notation, targetKeyPc, minor);
    const b = transposeFreeToken(joined[2], semitones, notation, targetKeyPc, minor);
    if (a && b) return `${a} ${b}`;
  }
  const trailingMinor = /\d-$/.test(core);
  const m = (trailingMinor ? core.slice(0, -1) : core).match(FREE_CHORD);
  if (!m) return null;
  const root = titleRoot(m[1]);
  const accidental = (m[2] ?? '').toLowerCase(); // "SiB" = Sib
  if (IT_ROOTS[root + accidental] === undefined
      && INT_ROOTS[root + accidental] === undefined) return null;
  const quality = (m[3] === '-' || trailingMinor) ? 'm' : (m[3] ?? '').toLowerCase();
  const bass = m[7] ? '/' + titleRoot(m[7]) + (m[8] ?? '').toLowerCase()
    : (m[9] ? '/' + m[9] : '');
  const normalized = root + accidental + quality + (m[4] ?? '')
    + (m[5] ?? '').toLowerCase() + (m[6] ?? '') + bass;
  return transposeChord(normalized, semitones, notation, targetKeyPc, minor);
}

export function transposeFreeChordLine(line, semitones, notation = 'it', targetKeyPc = null, minor = false) {
  if (line.includes('[')) return null; // ChordPro: gestito altrove
  const label = line.match(FREE_LABEL);
  const rest = label ? label[2] : line;
  const tokens = rest.split(/(\s+|,)/).filter((t) => t !== '');
  const segments = [];
  if (label) segments.push({ text: label[1], chord: false });
  let chords = 0;
  let others = 0;
  let markedSingle = false;
  for (const tok of tokens) {
    if (/^(\s+|,)$/.test(tok)) { segments.push({ text: tok, chord: false }); continue; }
    // Suffisso staccato dall'estrazione PDF: "RE 7", "Do 7", "Mi4 /7",
    // "La -" (Lam), "Sol# dim": si riattacca all'accordo precedente.
    if (/^(?:3|4|6|7|9|11|13|7\+|\/7|\/9|-|#|\/|dim|aug|sus[24]?)$/i.test(tok)
        || /^\/(?:Do|Re|Mi|Fa|Sol|La|Si)(?:#|b)?$/i.test(tok)) {
      const prev = [...segments].reverse().find((s) => s.chord);
      if (prev) {
        // Toglie il separatore appena aggiunto e fonde il suffisso.
        while (segments.length && !segments[segments.length - 1].chord
               && /^(\s+|,)$/.test(segments[segments.length - 1].text)) segments.pop();
        prev.text += tok === '-' ? 'm' : tok.toLowerCase();
        continue;
      }
    }
    if (/^\(?(?:x\d+|\d+v|\d+°)\)?$/i.test(tok) || tok === '+' || FREE_INLINE_LABEL.test(tok)) {
      segments.push({ text: tok, chord: false }); continue; // (x2), 2v, FINE:: neutri
    }
    const parts = tok.match(/^([(\[]*)(.+?)([)\].,;:!?]*)$/);
    const transposed = parts
      ? transposeFreeToken(parts[2], semitones, notation, targetKeyPc, minor) : null;
    if (transposed) {
      chords += 1;
      if (parts[1] || /[#b\d+\-]/.test(parts[2])) markedSingle = true;
      if (parts[1]) segments.push({ text: parts[1], chord: false });
      segments.push({ text: transposed, chord: true });
      if (parts[3]) segments.push({ text: parts[3], chord: false });
    } else {
      others += 1;
      segments.push({ text: tok, chord: false });
    }
  }
  if (!chords) return null;
  // Con etichetta basta un accordo; senza, la riga deve essere di soli
  // accordi (almeno due, o uno solo ma inequivocabile: "(Si)", "SI7").
  if (label) {
    // Un solo accordo con testo intorno è più probabilmente una parola
    // del verso ("Finale: il creato la tua voce…", dove "la" non è un
    // accordo): con altro testo servono almeno due accordi.
    if (chords >= 2 || !others) return segments;
    return null;
  }
  if (others) return null;
  if (chords >= 2 || markedSingle) return segments;
  return null;
}

/**
 * Nei canzonieri importati le parentesi quadre non contengono sempre
 * un singolo accordo ancorato alla sillaba. Ci sono anche:
 * - intere introduzioni/finali: "[INTRO: SOL RE DO]", "[FINE: SOL]";
 * - più accordi in una parentesi: "[DO RE]";
 * - annotazioni: "[SOLISTA:]", "[2 VOLTE IL PRIMO RIT.]";
 * - accordi maiuscoli: "[MI]", "[RE7]" (il motore li vuole "Mi", "Re7");
 * - parentesi aperte su una riga e chiuse sulla successiva.
 * Senza trattamento vengono stampate tali e quali o come un unico
 * accordo finto che non si traspone. Qui le parentesi "non-accordo"
 * vengono sciolte: la riga risultante passa poi dal riconoscimento
 * degli accordi liberi (o resta testo, se è un'annotazione). Se la
 * riga contiene già accordi ancorati validi, le sequenze dentro le
 * parentesi diventano singoli accordi tra parentesi, così si
 * colorano e si trasposono anche in mezzo al verso.
 */
function singleBracketChord(content) {
  const text = content.trim();
  if (!text || /\s/.test(text)) return null;
  return transposeFreeToken(text, 0, 'it', null, false);
}

// "[INTRO: SOL RE]" -> { label: 'INTRO:', chords: ['Sol','Re'] }
// "[DO RE]" -> { label: '', chords: [...] }; null se non è una
// sequenza di accordi (annotazione testuale).
function bracketChordSequence(content) {
  const text = content.trim();
  const labelMatch = text.match(/^([A-Za-zÀ-ÿ°0-9 .']{1,24}:)\s*(.*)$/);
  const label = labelMatch ? labelMatch[1] : '';
  const rest = labelMatch ? labelMatch[2] : text;
  const tokens = rest.split(/\s+/).filter(Boolean);
  if (!tokens.length) return null;
  const chords = [];
  for (const tok of tokens) {
    if (/^(?:\+|x\d+|\d+v)$/i.test(tok)) { chords.push(tok); continue; }
    const chord = transposeFreeToken(tok.replace(/[.,;]+$/, ''), 0, 'it', null, false);
    if (!chord) return null;
    chords.push(chord);
  }
  return { label, chords };
}

export function unwrapBracketAnnotations(line) {
  let text = String(line);
  // Parentesi sbilanciate (aperte/chiuse sulla riga vicina): via il
  // segno rimasto, il contenuto si giudica come gli altri casi.
  if ((text.match(/\[/g) ?? []).length !== (text.match(/\]/g) ?? []).length) {
    text = text.replace(/^\s*\[/, '').replace(/\]\s*$/, '');
  }
  const groups = [...text.matchAll(/\[([^\]]+)\]/g)];
  if (!groups.length) return text;
  const hasAnchored = groups.some((g) => singleBracketChord(g[1]));
  return text.replace(/\[([^\]]+)\]/g, (whole, content) => {
    const single = singleBracketChord(content);
    if (single) return `[${single}]`; // normalizza "[MI]" -> "[Mi]"
    const seq = bracketChordSequence(content);
    if (seq && hasAnchored) {
      const bracketed = seq.chords
        .map((c) => (/^(?:\+|x\d+|\d+v)$/i.test(c) ? c : `[${c}]`)).join(' ');
      return seq.label ? `${seq.label} ${bracketed}` : bracketed;
    }
    // Senza accordi ancorati: sciogli in testo libero, ci pensa
    // transposeFreeChordLine a riconoscere etichetta e accordi.
    return content.trim();
  });
}

// Riga di soli accordi scritta sopra le parole: ogni accordo si aggancia
// alla sillaba che ha sotto (stessa colonna), così andando a capo restano
// insieme. Restituisce la riga unita, oppure null se non è quel caso.
export function mergeChordLine(chordLine, lyric) {
  if (!/\p{L}/u.test(lyric) || lyric.includes('[') || chordLine.includes('[')) return null;
  if (transposeFreeChordLine(lyric, 0)) return null;
  const found = [];
  for (const m of chordLine.matchAll(/[^\s,]+/g)) {
    const chord = transposeFreeChordLine(`${m[0]} ${m[0]}`, 0)?.find((s) => s.chord);
    if (chord) { found.push({ at: m.index, name: chord.text }); continue; }
    // Suffisso staccato ("Re 7"): va con l'accordo precedente.
    if (found.length && /^(4|6|7|9|11|13|7\+|-)$/.test(m[0])) {
      found[found.length - 1].name += m[0] === '-' ? 'm' : m[0];
      continue;
    }
    return null; // c'è dell'altro (FINE:, x2…): si lascia com'è
  }
  if (!found.length) return null;
  let out = '';
  let done = 0;
  let after = '';
  for (const [n, { at, name }] of found.entries()) {
    let i = Math.max(at, done);
    let word = i;
    while (word < lyric.length && lyric[word] === ' ') word += 1;
    // In uno spazio va alla parola dopo, a meno che quella non spetti
    // all'accordo seguente: allora resta nella pausa.
    if (!(word > i && found[n + 1] && found[n + 1].at <= word + 1)) i = word;
    // A una lettera dall'inizio della parola: è l'inizio della parola.
    if (i < lyric.length && i - 1 > done - 1 && lyric[i - 1] !== ' ' && (i < 2 || lyric[i - 2] === ' ')) i -= 1;
    if (i >= lyric.length) { after += `  [${name}]`; continue; }
    out += `${lyric.slice(done, i)}[${name}]`;
    done = i;
    // Il prossimo accordo sta almeno una lettera più avanti.
    out += lyric[done] ?? '';
    done += 1;
  }
  return (out + lyric.slice(done) + after).replace(/ {3,}/g, '   ');
}
