// Libro dei Canti — testi con accordi, trasposizione e notazione IT/INT.
import { SONGS } from './songs.js';
import {
  capoSuggestion, isMinorKey, keyName, keyPc, transposeChord,
} from './chords.js';

const view = document.querySelector('#view');
const state = {
  notation: localStorage.getItem('canti_notation') ?? 'it',
  query: '', category: 'all', songId: null, transpose: 0, fontScale: 1,
};

const esc = (v) => String(v ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function setNotation(notation) {
  state.notation = notation;
  localStorage.setItem('canti_notation', notation);
  document.querySelector('#notation-it').classList.toggle('active', notation === 'it');
  document.querySelector('#notation-int').classList.toggle('active', notation === 'int');
  render();
}
document.querySelector('#notation-it').addEventListener('click', () => setNotation('it'));
document.querySelector('#notation-int').addEventListener('click', () => setNotation('int'));

function renderList() {
  const categories = [...new Set(SONGS.map((s) => s.category))].sort();
  const query = state.query.toLowerCase();
  const results = SONGS.filter((song) =>
    (state.category === 'all' || song.category === state.category)
    && (!query || song.title.toLowerCase().includes(query)
      || song.body.toLowerCase().includes(query)));
  view.innerHTML = `
    <p class="muted">${SONGS.length} canti con accordi per chitarra.
      Ogni canto si traspone in qualsiasi tonalità e gli accordi si
      ricodificano su tutto il testo.</p>
    <div class="filters">
      <input id="search" type="search" placeholder="Cerca un canto…"
             value="${esc(state.query)}">
      <select id="category">
        <option value="all">Tutte le sezioni</option>
        ${categories.map((c) => `<option ${state.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
      </select>
    </div>
    ${results.map((song) => `
      <button type="button" class="song-row" data-song="${esc(song.id)}">
        <span><b>${esc(song.title)}</b><br>
          <span class="muted">${esc(song.category)} · ${esc(song.author)}</span></span>
        <span class="tag">${esc(keyName(keyPc(song.key), isMinorKey(song.key), state.notation))}</span>
      </button>`).join('')
      || '<p class="muted">Nessun canto trovato.</p>'}`;
  view.querySelector('#search').addEventListener('input', (e) => {
    state.query = e.target.value;
    const pos = e.target.selectionStart;
    renderList();
    const input = view.querySelector('#search');
    input.focus(); input.setSelectionRange(pos, pos);
  });
  view.querySelector('#category').addEventListener('change', (e) => {
    state.category = e.target.value; renderList();
  });
  view.querySelectorAll('[data-song]').forEach((button) =>
    button.addEventListener('click', () => {
      state.songId = button.dataset.song; state.transpose = 0; render();
      window.scrollTo(0, 0);
    }));
}

function renderLine(line, semitones, targetKeyPc) {
  // ChordPro: [Accordo]sillaba — ogni accordo sopra la sua sillaba.
  const parts = line.split(/(\[[^\]]+\])/).filter(Boolean);
  let html = '';
  let pendingChord = null;
  const flush = (text) => {
    html += `<span class="chorded"><span class="chord">${pendingChord ? esc(transposeChord(pendingChord, semitones, state.notation, targetKeyPc)) : ''}</span><span class="syllable">${esc(text)}</span></span>`;
    pendingChord = null;
  };
  for (const part of parts) {
    if (part.startsWith('[')) {
      if (pendingChord) flush('');
      pendingChord = part.slice(1, -1);
    } else {
      // Spezza in parole per andare a capo bene, accordo sulla prima.
      const words = part.split(/(?<= )/);
      words.forEach((word, i) => {
        if (i === 0) flush(word);
        else html += `<span class="chorded"><span class="chord"></span><span class="syllable">${esc(word)}</span></span>`;
      });
    }
  }
  if (pendingChord) flush('');
  return `<p class="song-line">${html}</p>`;
}

function renderSong(song) {
  const originalPc = keyPc(song.key);
  const minor = isMinorKey(song.key);
  const targetPc = originalPc + state.transpose;
  const capo = capoSuggestion(((targetPc % 12) + 12) % 12, minor);
  const body = song.body.split('\n').map((line) => {
    if (!line.trim()) return '<div class="stanza-gap"></div>';
    if (/^(Rit\.|Ritornello|Strofa|Coro)/i.test(line.trim())) {
      return `<p class="section-label">${esc(line.trim())}</p>`;
    }
    return renderLine(line, state.transpose, targetPc);
  }).join('');
  view.innerHTML = `
    <button type="button" class="btn no-print" id="back">← Indice</button>
    <h2>${esc(song.title)}</h2>
    <p class="muted">${esc(song.category)} · ${esc(song.author)} ·
      tonalità originale ${esc(keyName(originalPc, minor, state.notation))}</p>
    <div class="controls no-print">
      <button type="button" class="btn" id="down" aria-label="Abbassa di un semitono">−</button>
      <span class="key-display">Tonalità: ${esc(keyName(targetPc, minor, state.notation))}</span>
      <button type="button" class="btn" id="up" aria-label="Alza di un semitono">+</button>
      <button type="button" class="btn" id="reset">Originale</button>
      <button type="button" class="btn" id="font-down">A−</button>
      <button type="button" class="btn" id="font-up">A+</button>
      <button type="button" class="btn" id="print">🖨️ Stampa</button>
    </div>
    ${capo ? `<p class="muted no-print">🎸 Capotasto: suona in
      <b>${esc(keyName(capo.shape, false, state.notation))}</b> con capo al
      ${capo.capo}° tasto.</p>` : ''}
    <div class="song-body" style="font-size:${state.fontScale}rem">${body}</div>`;
  const on = (id, fn) => view.querySelector(id).addEventListener('click', fn);
  on('#back', () => { state.songId = null; render(); });
  on('#down', () => { state.transpose -= 1; render(); });
  on('#up', () => { state.transpose += 1; render(); });
  on('#reset', () => { state.transpose = 0; render(); });
  on('#font-down', () => { state.fontScale = Math.max(.8, state.fontScale - .1); render(); });
  on('#font-up', () => { state.fontScale = Math.min(1.8, state.fontScale + .1); render(); });
  on('#print', () => window.print());
}

function render() {
  const song = SONGS.find((s) => s.id === state.songId);
  if (song) renderSong(song); else renderList();
}

document.querySelector('#credits').textContent =
  'Libro dei Canti v1.0.1 · © 2026 Antonio Zuccolo · Licenza GPL-3.0 · '
  + 'Canti tradizionali e di pubblico dominio; armonizzazioni per chitarra.';
setNotation(state.notation);
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then((r) => r.update()).catch(() => {});
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return; reloading = true; window.location.reload();
  });
}
