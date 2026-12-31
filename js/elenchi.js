// Home ed elenco dei canti.
import { isMinorKey, keyName, keyPc } from './chords.js';
import { almost, inTempo, itDate, TEMPI } from './extra.js';
import { S } from './condivise.js';
import { view, allSongs, state, esc } from './stato.js';
import { LITURGICAL_ORDER, cats, hiddenBooks, shownSongs } from './libri.js';
import { scalettaRows, massDay, dayBanner, wireScalette } from './messa.js';
import { enterList, showHome, keepAwake } from './navigazione.js';


function songRow(song) {
  return `<button type="button" class="song-row" data-song="${esc(song.id)}">
    <span><b>${esc(song.title)}</b><br>
      <span class="muted">${esc(cats(song).join(' · '))} · ${esc(song.author)}</span></span>
    <span class="fav" data-scaletta-add="${esc(song.id)}" title="Aggiungi alla scaletta">${S.scaletta.includes(song.id) ? '📋✓' : '📋'}</span>
    <span class="fav" data-fav="${esc(song.id)}" title="Preferito">${S.favorites.has(song.id) ? '⭐' : '☆'}</span>
    <span class="tag">${esc(keyName(keyPc(song.key), isMinorKey(song.key), state.notation))}</span>
  </button>`;
}
function wireRows() {
  // Un solo sistema di eventi: la delega globale su document.
  // I listener per-riga scattavano prima e aprivano il canto anche
  // toccando 📋/↑/↓/✕/☆.
}
// Disegna la pagina senza togliere dal DOM la casella di ricerca se ci si
// sta scrivendo: sostituirla chiuderebbe la tastiera del telefono.
// Barra fissa dell'elenco: dice in quale lettera si è. Compare solo
// quando la prima lettera è già passata sotto l'intestazione.
function currentLetter(bar) {
  const limit = document.querySelector('header').offsetHeight + bar.offsetHeight + 4;
  let found = null;
  for (const h of view.querySelectorAll('h4.letter')) {
    if (h.getBoundingClientRect().top > limit) break;
    found = h;
  }
  return found;
}
function updateLetterBar() {
  const bar = view.querySelector('.letter-bar');
  if (!bar) return;
  bar.hidden = false;
  const h = currentLetter(bar);
  // Nei risultati di una ricerca non ci sono lettere: la barra compare
  // quando la casella è uscita di vista, senza il tasto dell'indice.
  const searching = !view.querySelector('h4.letter');
  bar.querySelector('#letter-start').hidden = searching;
  bar.hidden = searching
    ? view.querySelector('#search').getBoundingClientRect().bottom
      > document.querySelector('header').offsetHeight
    : !h;
  bar.querySelector('.az').hidden = true;
  bar.querySelector('#letter-start').setAttribute('aria-expanded', 'false');
  if (h) bar.querySelector('#letter-start').textContent = `🔤 ${h.textContent} ▾`;
}
export function avviaElenchi() {
  window.addEventListener('scroll', updateLetterBar, { passive: true });
}
function mount(html) {
  const input = view.querySelector('#search');
  const box = input?.parentElement;
  if (!input || document.activeElement !== input || box.parentElement !== view) {
    view.innerHTML = html;
    return;
  }
  const next = document.createElement('template');
  next.innerHTML = html;
  const nextBox = next.content.querySelector('.filters');
  if (!nextBox) { view.innerHTML = html; return; }
  const nodes = [...next.content.childNodes];
  const at = nodes.indexOf(nextBox);
  while (box.previousSibling) box.previousSibling.remove();
  while (box.nextSibling) box.nextSibling.remove();
  while (input.nextSibling) input.nextSibling.remove();
  nextBox.querySelector('#search').remove();
  box.append(...nextBox.childNodes);
  box.before(...nodes.slice(0, at));
  box.after(...nodes.slice(at + 1));
}
// Icone della home: disegni a tratto, prendono i colori del tema.
const HOME_ICONS = {
  recent: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3.2 2"/>',
  list: '<path d="M9.5 6.5H19M9.5 12H19M9.5 17.5H19"/><path d="M5 6.5h.01M5 12h.01M5 17.5h.01" stroke-width="3"/>',
  star: '<path d="m12 3.8 2.5 5.2 5.7.7-4.2 3.9 1.1 5.6-5.1-2.8-5.1 2.8L8 13.6 3.8 9.7l5.7-.7z"/>',
  candle: '<path d="M12 3c2 2.200 2.3 4.300 0 5.500-2.300-1.200-2-3.300 0-5.500z"/><path d="M9 11.500h6V20H9zM6.500 20h11"/>',
  book: '<path d="M12 6.500C10 5 7 4.700 4 5.300V18c3-.6 6-.3 8 1.200 2-1.500 5-1.8 8-1.200V5.300c-3-.6-6-.3-8 1.200zM12 6.500v12.700"/>',
  search: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="m15.500 15.500 5 5"/>',
  note: '<path d="M9 17.500V6l10-2v11.500"/><circle cx="6.500" cy="17.500" r="2.500"/><circle cx="16.500" cy="15.500" r="2.500"/>',
};
const homeTitle = (icon, label) => `<span class="home-title"><span class="home-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${HOME_ICONS[icon]}</svg></span>${label}</span>`;

export function renderHome() {
  document.body.classList.remove('song-open');
  keepAwake();
  const songs = allSongs();
  const favs = songs.filter((x) => S.favorites.has(x.id));
  const groups = [];
  for (const cat of LITURGICAL_ORDER) {
    const inCat = favs.filter((x) => cats(x).includes(cat));
    if (inCat.length) groups.push([cat, inCat]);
  }
  const others = favs.filter((x) => !cats(x).some((c) => LITURGICAL_ORDER.includes(c)));
  if (others.length) groups.push(['Altri preferiti', others]);
  const counts = new Map();
  const shown = shownSongs();
  for (const song of shown) for (const c of cats(song)) {
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  const sections = [...counts.entries()].sort((a, b) => {
    const rank = (c) => c === 'Canti vari' ? 100
      : LITURGICAL_ORDER.includes(c) ? LITURGICAL_ORDER.indexOf(c) : 99;
    return rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]);
  });
  // La casella sta fuori da .home, come nell'elenco: mount() la lascia al
  // suo posto e la tastiera non si chiude alla prima lettera.
  mount(`<div class="filters">
      <input id="search" type="search" placeholder="Cerca un canto…" value="${esc(state.query)}">
      <span class="home-icon search-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${HOME_ICONS.search}</svg></span>
    </div><div class="home">
    ${hiddenBooks().size ? `<p class="muted">📚 Filtro libri: ${shown.length} canti su ${songs.length} (⚙️)</p>` : ''}
    <h3 class="moment-title"><span class="moment-icon" aria-hidden="true">⛪</span> Preparo la Messa</h3>
    <section class="area area-scaletta tile"><details class="fav-group"><summary>${homeTitle('list', 'Scaletta della celebrazione')} <span class="tag">${S.scaletta.length}</span></summary>
    ${dayBanner(massDay())}
    <button type="button" class="btn" id="suggest-open">✨ Suggerisci i canti</button>
    <div class="slots">${scalettaRows(songs, massDay())}</div>
    ${S.scaletta.length ? `
      <div class="controls">
      <button type="button" class="btn" id="scaletta-share">📤 Condividi</button>
      <button type="button" class="btn" id="scaletta-link">🔗 Con link</button>
      <button type="button" class="btn" id="scaletta-save">💾 Salva</button>
      <button type="button" class="btn" id="scaletta-clear">Svuota scaletta</button></div>`
      : ''}
    ${S.scalette.length ? `<details class="fav-group"><summary>🗂️ Scalette salvate <span class="tag">${S.scalette.length}</span></summary>
      ${S.scalette.map((s, i) => `<div class="saved-row"><span><b>${esc(itDate(s.date))}${s.name ? ` · ${esc(s.name)}` : ''}</b><br>
        <span class="muted">${s.ids.length} canti</span></span>
        <button type="button" class="btn" data-load="${i}">Apri</button>
        <button type="button" class="btn" data-delete="${i}" aria-label="Elimina">🗑️</button></div>`).join('')}</details>` : ''}</details></section>
    <section class="area area-fav tile"><details class="fav-group"><summary>${homeTitle('star', 'Preferiti per parte della Messa')} <span class="tag">${favs.length}</span></summary>
      ${favs.length ? groups.map(([cat, list]) => `<details class="fav-group"><summary>${esc(cat)} <span class="tag">${list.length}</span></summary>${list.map(songRow).join('')}</details>`).join('')
      : '<p class="muted">Metti una stellina ☆ ai canti che usi: qui li ritrovi raggruppati per parte della Messa.</p>'}</details></section>
    <h3 class="moment-title"><span class="moment-icon" aria-hidden="true">🎸</span> Cerco e suono</h3>
    ${S.recent.length ? `<section class="area area-recent"><details class="fav-group"><summary>${homeTitle('recent', 'Ultimi aperti')} <span class="tag">${S.recent.length}</span></summary>
      ${S.recent.map((id) => songs.find((x) => x.id === id)).filter(Boolean).map(songRow).join('')}</details></section>` : ''}
    <section class="area area-sections tile"><details class="fav-group"><summary>${homeTitle('book', 'Sezioni')} <span class="tag">${sections.length}</span></summary>
    ${sections.map(([c, n]) => `<button type="button" class="song-row" data-section="${esc(c)}">
      <span><b>${esc(c)}</b></span><span class="tag">${n}</span></button>`).join('')}</details></section>
    <button type="button" class="song-row home-all" data-section="all">
      ${homeTitle('note', '<b>Tutti i canti</b>')}<span class="tag">${shown.length}</span></button></div>`);
  view.querySelector('#search').oninput = (e) => {
    state.query = e.target.value;
    if (state.query) { enterList(); state.category = 'all'; renderList(); }
  };
  view.querySelectorAll('[data-section]').forEach((b) =>
    b.addEventListener('click', () => {
      enterList(); state.category = b.dataset.section; renderList(); window.scrollTo(0, 0);
    }));
  wireScalette();
  wireRows(renderHome);
}

export function renderList() {
  document.body.classList.remove('song-open');
  keepAwake();
  const categories = [...new Set(shownSongs().flatMap(cats))].sort();
  const norm = (t) => t.toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, ' ');
  // Accordi e punteggiatura via: «terr[Sol]a, silenziosa» si trova
  // scrivendo «terra silenziosa».
  const fold = (t) => norm(t.replace(/\[[^\]]*\]/g, '')).replace(/j/g, 'i')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const query = fold(state.query).trim();
  const inCat = (song) => (state.tempo === 'all' || inTempo(song, state.tempo))
    && (state.category === 'all' || (state.category === '⭐ Preferiti'
      ? S.favorites.has(song.id) : cats(song).includes(state.category)));
  const score = (song) => {
    if (!query) return 1;
    const title = fold(song.title);
    if (title.includes(query)) return 3;
    if (query.split(/\s+/).every((w) => title.includes(w))) return 2;
    const body = fold(song.body);
    if (body.includes(query)) return 1;
    // Ricordo impreciso: tutte le parole, anche non di fila.
    const words = query.split(' ').filter((w) => w.length > 2);
    const all = new Set(body.split(' '));
    if (words.length > 1 && words.every((w) => all.has(w))) return .5;
    // Refusi: «aleluia», «eucarestia». Sempre in coda ai risultati esatti.
    if (query.length < 4) return 0;
    if (almost(query, new Set(title.split(' ')))) return .4;
    return almost(query, all) ? .3 : 0;
  };
  const results = shownSongs().filter(inCat)
    .map((song) => [score(song), song]).filter(([n]) => n > 0)
    .sort((a, b) => b[0] - a[0] || a[1].title.localeCompare(b[1].title))
    .map(([, song]) => song);
  mount(`
    <button type="button" class="btn" id="go-home">🏠 Home</button><p class="muted">${shownSongs().length} canti con accordi per chitarra.
      Ogni canto si traspone in qualsiasi tonalità e gli accordi si
      ricodificano su tutto il testo.</p>
    <div class="filters">
      <input id="search" type="search" placeholder="Cerca un canto…"
             value="${esc(state.query)}">
      <select id="category">
        <option value="all">Tutte le sezioni</option>
        <option ${state.category === '⭐ Preferiti' ? 'selected' : ''}>⭐ Preferiti</option>
        ${categories.map((c) => `<option ${state.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
      </select>
      <select id="tempo" aria-label="Tempo liturgico">
        <option value="all">Tutti i tempi</option>
        ${TEMPI.map((t) => `<option ${state.tempo === t ? 'selected' : ''}>${t}</option>`).join('')}
      </select>
    </div>
    ${results.length ? `<div class="letter-bar" hidden>
      <button type="button" class="btn" id="letter-start" aria-label="Indice delle lettere" aria-expanded="false"></button>
      <button type="button" class="btn" id="list-search" aria-label="Cerca un canto">🔍 Cerca</button>
      <button type="button" class="btn" id="list-top" aria-label="Torna all'inizio">⬆️ Inizio</button>
      <div class="az" hidden></div>
    </div>` : ''}
    ${results.map((song, i) => `${!query && (i === 0
        || norm(results[i - 1].title)[0] !== norm(song.title)[0])
        ? `<h4 class="letter">${esc(norm(song.title)[0].toUpperCase())}</h4>` : ''}
      ${songRow(song)}`).join('')
      || '<p class="muted">Nessun canto trovato.</p>'}`);
    view.querySelector('#go-home')?.addEventListener('click', () => {
    if (history.state?.screen === 'list') history.back(); else showHome();
  });
  view.querySelector('#list-top')?.addEventListener('click', () => window.scrollTo(0, 0));
  view.querySelector('#list-search')?.addEventListener('click', () => {
    window.scrollTo(0, 0);
    view.querySelector('#search').focus({ preventScroll: true });
  });
  view.querySelector('#letter-start')?.addEventListener('click', () => {
    const bar = view.querySelector('.letter-bar');
    const az = bar.querySelector('.az');
    if (az.hidden) {
      const current = currentLetter(bar)?.textContent;
      az.innerHTML = [...view.querySelectorAll('h4.letter')].map((h) =>
        `<button type="button" class="btn${h.textContent === current ? ' current' : ''}">${esc(h.textContent)}</button>`).join('');
    }
    az.hidden = !az.hidden;
    bar.querySelector('#letter-start').setAttribute('aria-expanded', String(!az.hidden));
  });
  view.querySelector('.az')?.addEventListener('click', (event) => {
    const letter = event.target.closest('button')?.textContent;
    const h = [...view.querySelectorAll('h4.letter')].find((x) => x.textContent === letter);
    if (!h) return;
    const bar = view.querySelector('.letter-bar');
    bar.querySelector('.az').hidden = true;
    window.scrollTo(0, h.getBoundingClientRect().top + window.scrollY
      - document.querySelector('header').offsetHeight - bar.offsetHeight);
    updateLetterBar();
  });
  updateLetterBar();
  view.querySelector('#search').oninput = (e) => {
    state.query = e.target.value;
    renderList();
  };
  view.querySelector('#category').addEventListener('change', (e) => {
    state.category = e.target.value; renderList();
  });
  view.querySelector('#tempo').addEventListener('change', (e) => {
    state.tempo = e.target.value; renderList();
  });
}
