// Testo con accordi e ritornello.
import {
  transposeChord, transposeFreeChordLine, unwrapBracketAnnotations,
  mergeChordLine,
} from './chords.js';
import { hash } from './extra.js';
import { state, esc } from './stato.js';
import { render } from './app.js';


// Quanti accordi ha l'introduzione scritta in cima al canto (0 se non c'è).
export function introChords(body) {
  const rows = []; // accordi per ogni riga di soli accordi in cima al canto
  const word = String.raw`(?:introduzione|intro|int\.?)`;
  const note = String.raw`(?:\(\s*(?:x\s*\d|\d\s*(?:v\.?|volte))\s*\))`;
  const label = new RegExp(`^\\s*${word}\\s*${note}?\\s*[:\\-]?\\s*`, 'i');
  let labelled = false;
  let end = ''; // la riga che chiude il blocco: vuota, titolo o testo
  for (const raw of String(body).split('\n')) {
    let line = unwrapBracketAnnotations(raw);
    if (label.test(line)) { labelled = true; line = line.replace(label, ''); }
    if (!line.trim()) { if (rows.length && !label.test(raw)) break; continue; }
    let count = 0;
    if (line.includes('[')) {
      const rest = line.replace(/\[[^\]]*\]/g, '').replace(new RegExp(note, 'gi'), '');
      if (/^[\s(),.|+\-]*$/.test(rest)) count = line.match(/\[[^\]]*\]/g).length;
    } else {
      const free = transposeFreeChordLine(line, 0, 'it');
      if (free?.every((x) => x.chord || !/\p{L}/u.test(x.text))) count = free.filter((x) => x.chord).length;
    }
    if (!count) { end = line; break; }
    rows.push(count);
  }
  // Senza la scritta «Intro», gli accordi attaccati al testo sono quelli del verso.
  if (!labelled && /\S/.test(end) && !/^\s*(rit|strofa|\d)/i.test(end)) return 0;
  return rows.reduce((a, b) => a + b, 0);
}

function renderLine(rawLine, semitones, targetKeyPc, minor = false) {
  const line = unwrapBracketAnnotations(rawLine);
  // Accordi in testo libero (introduzioni, finali, righe di soli
  // accordi): si colorano e vengono trasposti con tutto il canto.
  const free = transposeFreeChordLine(
    line, semitones, state.notation, targetKeyPc, minor);
  if (free) {
    const html = free.map((seg) => (seg.chord
      ? `<span class="chord">${esc(seg.text)}</span>` : esc(seg.text))).join('');
    return `<p class="song-line${free.every((seg) => seg.chord || !/\p{L}/u.test(seg.text))
      ? ' only-chords' : ''}">${html}</p>`;
  }
  if (!line.includes('[') && line !== rawLine) {
    return `<p class="song-line">${esc(line.trim())}</p>`;
  }
  if (/^(\[[^\]]+\]\s*)+$/.test(line.trim())) {
    return [...line.matchAll(/\[([^\]]+)\]/g)]
      .map((m) => `<span class="chord">${esc(transposeChord(m[1], semitones, state.notation, targetKeyPc, minor))}</span>`)
      .join(' ')
      .replace(/^[\s\S]*$/, '<p class="song-line only-chords">$&</p>');
  }
  // ChordPro: [Accordo]sillaba — ogni accordo sopra la sua sillaba.
  const parts = line.split(/(\[[^\]]+\])/).filter(Boolean);
  let html = '';
  let word = ''; // segmenti della parola in corso: non va mai spezzata
  const closeWord = () => {
    if (word) html += `<span class="word">${word}</span>`;
    word = '';
  };
  const add = (segment, text) => { word += segment; if (/\s$/.test(text)) closeWord(); };
  let pendingChord = null;
  const flush = (text) => {
    const segment = `<span class="chorded"><span class="chord">${pendingChord ? esc(transposeChord(pendingChord, semitones, state.notation, targetKeyPc, minor)) : ''}</span><span class="syllable">${esc(text) || '\u200b'}</span></span>`;
    add(segment, text);
    pendingChord = null;
  };
  for (const part of parts) {
    if (part.startsWith('[')) {
      if (pendingChord) flush('');
      pendingChord = part.slice(1, -1);
    } else {
      // Spezza in parole per andare a capo bene, accordo sulla prima.
      const words = part.split(/(?<= )/);
      words.forEach((piece, i) => {
        if (i === 0) flush(piece);
        else add(`<span class="chorded"><span class="chord"></span><span class="syllable">${esc(piece)}</span></span>`, piece);
      });
    }
  }
  if (pendingChord) flush('');
  closeWord();
  return `<p class="song-line">${html}</p>`;
}

// Dove torna il ritornello: si ricorda canto per canto, su questo dispositivo.
// Le righe sono quelle del testo; se il testo cambia, l'impostazione decade.
export function allRits() {
  try { return JSON.parse(localStorage.getItem('canti_rit') ?? '{}'); }
  catch { return {}; }
}
// Righe del ritornello scritto nel testo: da «Rit.» alla riga vuota o
// alla strofa successiva.
function markRefrain(lines, rows) {
  let inside = false;
  return rows.map((html, i) => {
    const text = lines[i].replace(/\[[^\]]*\]/g, '').trim();
    if (/^[([]?\s*(rit\.|rit:|ritornello|rit$)/i.test(text)) inside = true;
    else if (!lines[i].trim() || /^(\d+\s*[.)°^]|strofa|bridge|finale?\b)/i.test(text)) inside = false;
    return inside ? `<div class="rit-line">${html}</div>` : html;
  });
}
function ritFor(song) {
  const rit = allRits()[song.id];
  return rit && rit.check === hash(song.body) ? rit : null;
}
export const ritTimes = (after) => Object.values(after).reduce((a, b) => a + b, 0);
const RIT_LABEL = /^\s*(\d\W\s*)?(\[[^\]]*\]\s*)*(rit\b|ritornello|coro\b|r[.:])/i;
// Righe da toccare: solo quelle con parole; gli accordi sopra stanno con loro.
function ritUnits(body) {
  const units = []; let start = null; let gap = true;
  body.split('\n').forEach((line, i) => {
    if (!line.trim()) { gap = true; start = null; return; }
    const bare = line.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
    const free = transposeFreeChordLine(line, 0, state.notation, 0, false);
    const chords = !/\p{L}/u.test(bare)
      || (free && free.every((seg) => seg.chord || !/\p{L}/u.test(seg.text)));
    start ??= i;
    if (chords) return;
    units.push({ start, end: i, text: bare, gap, label: RIT_LABEL.test(line) });
    start = null; gap = false;
  });
  return units;
}
// Dove torna di solito: alla fine di ogni strofa; se non ce ne sono, in fondo.
function guessReturns(units, from, to) {
  const after = {};
  units.forEach((u, i) => {
    const next = units[i + 1];
    const stanzaEnd = !next || next.gap;
    if (stanzaEnd && (i < from || i > to) && !next?.label) after[i] = 1;
  });
  if (!Object.keys(after).length) after[units.length - 1] = 1;
  return after;
}
// Proposta: il ritornello segnato «Rit.» e un ritorno dopo ogni strofa.
function guessRit(units) {
  const from = units.findIndex((u) => u.label);
  if (from < 0) return { from: null, to: null, after: {} };
  let to = from;
  while (units[to + 1] && !units[to + 1].gap && !units[to + 1].label
    && !/^\d/.test(units[to + 1].text)) to += 1;
  // Senza righe vuote non si capisce dove finisce: lo si sceglie a mano.
  if (!units.some((u, i) => i && u.gap)) return { from: null, to: null, after: {} };
  return { from, to, after: guessReturns(units, from, to) };
}
export function openRitDialog(song) {
  const units = ritUnits(song.body);
  if (!units.length) return;
  const saved = ritFor(song);
  let { from, to, after } = saved ? {
    from: units.findIndex((u) => u.start === saved.from),
    to: units.findIndex((u) => u.end === saved.to),
    after: Object.fromEntries(Object.entries(saved.after)
      .map(([line, n]) => [units.findIndex((u) => u.end === Number(line)), n])),
  } : guessRit(units);
  let picking = from === null ? 'from' : null;
  const dialog = document.createElement('dialog');
  dialog.id = 'rit-dialog';
  dialog.innerHTML = `<h3>🔁 Ritornello</h3><p class="rit-help"></p>
    <div class="rit-lines">${units.map((u, i) => `<button type="button" data-u="${i}"
      class="${u.gap && i ? 'gap' : ''}"><span>${esc(u.text)}</span><b></b></button>`).join('')}</div>
    <div class="controls"><button type="button" class="btn" data-ok>Salva</button>
    <button type="button" class="btn" data-repick>Cambia ritornello</button>
    <button type="button" class="btn" data-off>Togli</button>
    <button type="button" class="btn" data-cancel>Annulla</button></div>`;
  const show = () => {
    dialog.querySelector('.rit-help').textContent = picking === 'from'
      ? 'Tocca la PRIMA riga del ritornello.'
      : picking === 'to' ? 'Ora tocca l’ULTIMA riga del ritornello.'
        : ritTimes(after)
          ? `Torna ${ritTimes(after)} volte, dove vedi 🔁. Tocca una riga per aggiungere o togliere, poi Salva.`
          : 'Ora tocca la riga dopo la quale si ricanta.';
    dialog.querySelectorAll('[data-u]').forEach((row, i) => {
      row.classList.toggle('rit', from !== null && i >= from && i <= (to ?? from));
      row.querySelector('b').textContent = after[i] ? `🔁${after[i] > 1 ? `×${after[i]}` : ''}` : '';
    });
    // Senza un punto di ritorno non c'è niente da salvare.
    dialog.querySelector('[data-ok]').disabled = picking !== null || !ritTimes(after);
  };
  const close = (all) => {
    localStorage.setItem('canti_rit', JSON.stringify(all));
    dialog.close(); state.page = 0; render();
  };
  dialog.addEventListener('click', (e) => {
    const row = e.target.closest('[data-u]');
    if (row) {
      const i = Number(row.dataset.u);
      if (picking === 'from') { from = i; to = null; after = {}; picking = 'to'; }
      else if (picking === 'to') {
        to = Math.max(i, from); from = Math.min(i, from); picking = null;
        after = guessReturns(units, from, to); // così si vede subito dove torna
      }
      else after[i] = ((after[i] ?? 0) + 1) % 4;
      show();
    }
    if (e.target.closest('[data-repick]')) { picking = 'from'; from = null; to = null; show(); }
    if (e.target.closest('[data-ok]')) {
      const all = allRits();
      const at = Object.fromEntries(Object.entries(after).filter(([, n]) => n)
        .map(([i, n]) => [units[i].end, n]));
      if (ritTimes(at)) {
        all[song.id] = { check: hash(song.body), from: units[from].start, to: units[to].end, after: at };
      } else delete all[song.id];
      close(all);
    }
    if (e.target.closest('[data-off]')) { const all = allRits(); delete all[song.id]; close(all); }
    if (e.target.closest('[data-cancel]')) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  show();
  dialog.showModal();
}

// Testo del canto in HTML: serve alla pagina del canto e alla stampa.
export function songRows(song, semitones, targetPc, minor) {
  const renderRow = (line) => {
    if (!line.trim()) return '<div class="stanza-gap"></div>';
    if (/^(Rit\.|Ritornello|Strofa|Coro)/i.test(line.trim()) && !line.includes('[')) {
      return `<p class="section-label">${esc(line.trim())}</p>`;
    }
    return renderLine(line, semitones, targetPc, minor);
  };
  const lines = song.body.split('\n');
  // Accordi su riga separata: si uniscono alle parole sottostanti. Il
  // numero delle righe non cambia (serve al ritornello).
  const shown = [...lines];
  for (let i = 0; i + 1 < lines.length; i += 1) {
    const merged = mergeChordLine(lines[i], lines[i + 1]);
    if (merged !== null) { shown[i] = null; shown[i + 1] = merged; i += 1; }
  }
  const rows = markRefrain(lines, shown.map((line) => (line === null ? '' : renderRow(line))));
  // 🔁 Il ritornello scritto una volta sola si ripete dove si canta.
  const rit = ritFor(song);
  const body = rows.map((html, i) => {
    let again = '';
    if (rit) {
      const copy = rows.slice(rit.from, rit.to + 1).join('').replaceAll('class="rit-line"', '');
      again = `<div class="rit-again"><p class="section-label">🔁 Ritornello</p>${copy}</div>`
        .repeat(rit.after[i] ?? 0);
    }
    return html + again;
  }).join('');
  return { rit, body };
}
