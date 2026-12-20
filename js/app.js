// Libro dei Canti — testi con accordi, trasposizione e notazione IT/INT.
import { SONGS } from './songs.js';
import {
  capoSuggestion, isMinorKey, keyName, keyPc, transposeChord,
} from './chords.js';

const view = document.querySelector('#view');
const state = {
  notation: localStorage.getItem('canti_notation') ?? 'it',
  query: '', category: 'all', songId: null, transpose: 0, fontScale: Number(localStorage.getItem('canti_font') ?? 1) || 1,
  theme: localStorage.getItem('canti_theme') ?? 'pergamena',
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

const THEMES = [
  ['pergamena', '📜 Pergamena', '#e8d8b0', '#2c1a08'],
  ['steampunk', '⚙️ Steampunk', '#1a1a1a', '#f0e2c4'],
  ['bosco', '🌲 Bosco', '#0d1a0d', '#d8f0c8'],
  ['drago', '🐉 Drago', '#1a0808', '#f2d8d8'],
  ['ghiaccio', '❄️ Ghiaccio', '#080e1a', '#d8eaf8'],
  ['avvento', '🕯️ Avvento', '#160f24', '#e6dcf8'],
];
function setTheme(theme) {
  state.theme = theme;
  localStorage.setItem('canti_theme', theme);
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll('.theme-swatch').forEach((el) =>
    el.classList.toggle('active', el.dataset.theme === theme));
}
const swatches = document.querySelector('#theme-swatches');
swatches.innerHTML = THEMES.map(([id, label, bg, fg]) =>
  `<button type="button" class="theme-swatch" data-theme="${id}"
     style="background:${bg};color:${fg}">${label}</button>`).join('');
swatches.querySelectorAll('.theme-swatch').forEach((el) =>
  el.addEventListener('click', () => setTheme(el.dataset.theme)));
document.querySelector('#settings-open').addEventListener('click', () =>
  document.querySelector('#settings').showModal());
setTheme(state.theme);

function renderList() {
  document.body.classList.remove('song-open');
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
  document.body.classList.add('song-open');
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
    <button type="button" class="btn btn-mini no-print" id="back">← Indice</button>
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
        <div class="song-body full" id="song-body" style="--fs:${state.fontScale}">${body}</div>`;
  const on = (id, fn) => view.querySelector(id).addEventListener('click', fn);
  on('#back', () => { state.songId = null; render(); });
  on('#down', () => { state.transpose -= 1; render(); });
  on('#up', () => { state.transpose += 1; render(); });
  on('#reset', () => { state.transpose = 0; render(); });
  const setFont = (delta) => {
    state.fontScale = Math.max(.8, Math.min(2, state.fontScale + delta));
    localStorage.setItem('canti_font', String(state.fontScale));
    const el = view.querySelector('#song-body');
    if (el) el.style.setProperty('--fs', state.fontScale);
  };
  on('#font-down', () => setFont(-.1));
  on('#font-up', () => setFont(.1));
  on('#print', () => window.print());
  setupPinch();
}

// Pizzico a due dita sul canto: carattere più grande/piccolo con
// riadattamento del testo, come un ePub. La scelta resta memorizzata.
function setupPinch() {
  const el = view.querySelector('#song-body');
  if (!el) return;
  let dist = null;
  el.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 2) return;
    e.preventDefault();
    const [a, b] = e.touches;
    const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (dist !== null && Math.abs(d - dist) > 36) {
      state.fontScale = Math.max(.8, Math.min(2,
        state.fontScale + (d > dist ? .1 : -.1)));
      localStorage.setItem('canti_font', String(state.fontScale));
      dist = d;
      el.style.setProperty('--fs', state.fontScale);
    } else if (dist === null) dist = d;
  }, { passive: false });
  el.addEventListener('touchend', () => { dist = null; });
}

function render() {
  const song = SONGS.find((s) => s.id === state.songId);
  if (song) renderSong(song); else renderList();
}

document.querySelector('#credits').textContent =
  'Libro dei Canti v1.4.0 · © 2026 Antonio Zuccolo · Licenza GPL-3.0 · '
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
