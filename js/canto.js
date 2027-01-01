// La pagina del canto: diagrammi, scorrimento, pagine.
import { keepChordsWithText } from './print.js';
import { capoSuggestion, isMinorKey, keyName, keyPc } from './chords.js';
import { diagram } from './diagrammi.js';
import { S } from './condivise.js';
import { view, nextInScaletta, allSongs, state, esc } from './stato.js';
import { toggleInScaletta } from './messa.js';
import { ritTimes, openRitDialog, songRows, introChords } from './testo.js';
import { leaveSong, keepAwake } from './navigazione.js';
import { render } from './app.js';


// 🎸 Tocco su un accordo: il diagramma. Le zone ai bordi per voltare
// pagina stanno sopra al testo, perciò si guarda cosa c'è sotto il dito.
const chordDialog = document.querySelector('#chord-dialog');
export function avviaCanto() {
  view.addEventListener('click', (e) => {
    if (!state.songId || !e.target.closest('#pager')) return;
    const chord = document.elementsFromPoint(e.clientX, e.clientY)
      .map((el) => el.closest('.chord')).find(Boolean);
    const name = chord?.textContent.trim().replace(/^[([]+|[.,;:\])]+$/g, '').split(/\s+/)[0];
    const found = name && diagram(name);
    if (!found) return;
    e.stopPropagation();
    chordDialog.querySelector('h3').textContent = name;
    chordDialog.querySelector('.diagram').innerHTML = found.svg;
    chordDialog.querySelector('p').textContent = found.note;
    chordDialog.showModal();
  }, true);
  chordDialog.addEventListener('click', () => chordDialog.close());
}

export function renderSong(song) {
  document.body.classList.add('song-open');
  keepAwake();
  const originalPc = keyPc(song.key);
  const minor = isMinorKey(song.key);
  const targetPc = originalPc + state.transpose;
  const capo = capoSuggestion(((targetPc % 12) + 12) % 12, minor);
  const { rit, body } = songRows(song, state.transpose, targetPc, minor);
  // Solo pagine, come un ePub: barra minima in basso, tutto il resto
  // è la pagina del canto. Comandi secondari nella rotella.
  view.innerHTML = `
    <div class="song-tools no-print">
      <button type="button" class="btn" id="scroll-toggle" aria-label="Scorri" title="Scorri">▶</button>
      <button type="button" class="btn" id="rit-setup" aria-label="Ritornello" title="Ritornello">🔁${rit ? ` ×${ritTimes(rit.after)}` : ''}</button>
      <button type="button" class="btn" id="chords-toggle" aria-label="${state.hideChords ? 'Mostra gli accordi' : 'Solo testo'}">${state.hideChords ? '🎸' : '🙈'}</button>
      <a class="btn" id="listen" target="_blank" rel="noopener"
         href="https://www.youtube.com/results?search_query=${esc(encodeURIComponent(`${song.title} canto`))}" aria-label="Ascolta" title="Ascolta">🎧</a>
      <button type="button" class="btn" id="font-minus" title="Testo più piccolo" aria-label="Testo più piccolo">A−</button>
      <button type="button" class="btn" id="font-plus" title="Testo più grande" aria-label="Testo più grande">A+</button>
    </div>
    <div class="pager" id="pager">
      <div class="song-body paged" id="song-body" style="--fs:${state.fontScale};--lh:${state.leading}">
        <h2 class="song-title">${esc(song.title)}</h2>
        <p class="muted song-meta">${esc(song.category)} · tonalità
          ${esc(keyName(targetPc, minor, state.notation))}${capo
            ? ` · 🎸 capo ${capo.capo}° in ${esc(keyName(capo.shape, minor, state.notation))}` : ''}</p>
        ${body}
      </div>
      <button type="button" class="tap-zone left" id="page-prev"
              aria-label="Pagina precedente"></button>
      <button type="button" class="tap-zone right" id="page-next"
              aria-label="Pagina successiva"></button>
    </div>
    ${localStorage.getItem('canti_hint') ? '' :
      '<p class="hint" id="hint">Tocca ai bordi o scorri lateralmente per voltare pagina · pizzica per ingrandire · tocca un accordo per il diagramma · −/+ cambia tonalità di un semitono · 📋 scaletta · ⋯ testo, interlinea e altro</p>'}
    <div class="page-bar no-print">
      <button type="button" class="btn btn-mini" id="down" aria-label="Abbassa tonalità">−</button>
      <span class="key-mini">${esc(keyName(targetPc, minor, state.notation))}</span>
      <button type="button" class="btn btn-mini" id="up" aria-label="Alza tonalità">+</button>
      <span id="page-label">1</span>
      <div class="page-track"><div id="page-fill"></div></div>
      <button type="button" class="btn btn-mini${S.scaletta.includes(song.id) ? ' active' : ''}" id="scaletta-song" title="Scaletta della celebrazione">📋</button>
      ${nextInScaletta(song.id)
        ? '<button type="button" class="btn btn-mini" id="scaletta-next" title="Canto successivo in scaletta">⏭</button>' : ''}
      <button type="button" class="btn btn-mini" id="fit-page" title="Adatta a una pagina" aria-label="Adatta a una pagina">⛶</button>
      <button type="button" class="btn btn-mini" id="more" title="Altri comandi" aria-label="Altri comandi"
              aria-expanded="${state.more === song.id}">⋯</button>
      <button type="button" class="btn btn-mini" id="fav-song" title="Preferito" aria-label="Preferito">${S.favorites.has(song.id) ? '⭐' : '☆'}</button>
      <button type="button" class="btn" id="back" title="Home" aria-label="Home, indice dei canti">🏠</button>
    </div>
    <div class="more-menu no-print" id="more-menu"${state.more === song.id ? '' : ' hidden'}>
      <div class="more-row"><span>Interlinea</span>
        <button type="button" class="btn" id="lh-minus" aria-label="Righe più vicine">−</button>
        <button type="button" class="btn" id="lh-plus" aria-label="Righe più distanti">+</button></div>
      <button type="button" class="btn${state.chordHl ? ' active' : ''}" id="chord-hl" aria-pressed="${state.chordHl}">🖍️ Evidenzia accordi</button>
      <button type="button" class="btn" id="reset-key"${state.transpose ? '' : ' disabled'}>🎼 Tonalità originale</button>
      <button type="button" class="btn" id="edit-song">✏️ Modifica canto</button>
    </div>`;
  keepChordsWithText(view.querySelector('#song-body'));
  const on = (id, fn) => view.querySelector(id).addEventListener('click', fn);
  const menu = view.querySelector('#more-menu');
  const showMenu = (open) => {
    state.more = open ? song.id : null;
    menu.hidden = !open;
    view.querySelector('#more').setAttribute('aria-expanded', open);
  };
  on('#more', () => showMenu(menu.hidden));
  view.querySelector('#pager').addEventListener('pointerdown', () => showMenu(false));
  const spacing = (delta) => {
    state.leading = Math.round(Math.min(2.2, Math.max(1.2, state.leading + delta)) * 10) / 10;
    localStorage.setItem('canti_leading', state.leading); state.page = 0; render();
  };
  on('#lh-minus', () => spacing(-.1));
  on('#lh-plus', () => spacing(.1));
  on('#chord-hl', () => {
    state.chordHl = !state.chordHl;
    localStorage.setItem('canti_chord_hl', state.chordHl ? '1' : '0'); render();
  });
  on('#back', () => {
    if (history.state?.screen === 'song') history.back(); else leaveSong();
  });
  on('#down', () => { state.transpose = ((state.transpose - 1 + 6) % 12 + 12) % 12 - 6;
    S.transposeMemory[song.id] = state.transpose;
    localStorage.setItem('canti_transpose', JSON.stringify(S.transposeMemory));
    render(); });
  on('#up', () => { state.transpose = ((state.transpose + 1 + 6) % 12 + 12) % 12 - 6;
    S.transposeMemory[song.id] = state.transpose;
    localStorage.setItem('canti_transpose', JSON.stringify(S.transposeMemory));
    render(); });
  on('#reset-key', () => {
    state.transpose = 0; delete S.transposeMemory[song.id];
    localStorage.setItem('canti_transpose', JSON.stringify(S.transposeMemory));
    render();
  });
  on('#fit-page', () => fitToPage());
  // Senza ridisegnare la pagina, così lo scorrimento non si interrompe.
  const resize = (delta) => {
    state.fontScale = Math.round(Math.min(2.2, Math.max(.6, state.fontScale + delta)) * 100) / 100;
    localStorage.setItem('canti_font', state.fontScale);
    view.querySelector('#song-body').style.setProperty('--fs', state.fontScale);
    setupPager();
  };
  on('#font-minus', () => resize(-.1));
  on('#font-plus', () => resize(.1));
  on('#scaletta-song', () => {
    toggleInScaletta(song.id); render();
  });
  view.querySelector('#scaletta-next')?.addEventListener('click', () => {
    const next = nextInScaletta(song.id);
    if (next) { state.songId = next; state.transpose = S.transposeMemory[next] ?? 0; state.page = 0;
      S.recent = [next, ...S.recent.filter((x) => x !== next)].slice(0, 8);
      localStorage.setItem('canti_recent', JSON.stringify(S.recent)); render(); }
  });
  view.querySelector('#hint')?.addEventListener('click', (e) => {
    localStorage.setItem('canti_hint', '1'); e.target.remove();
  });
  setupPager();
  setupPinch();
  setupTools();
}

// Scorrimento automatico: la pagina diventa un foglio verticale che
// sale da solo; la velocità scelta resta memorizzata.
S.scroller = null;
function stopScroll() {
  if (!S.scroller) return;
  cancelAnimationFrame(S.scroller.frame);
  S.scroller = null;
  view.querySelector('#pager')?.classList.remove('scrolling');
  document.querySelector('#scroll-bar')?.remove();
  setupPager();
}
function startScroll() {
  const pager = view.querySelector('#pager');
  if (!pager || S.scroller) return;
  // La velocità si ricorda canto per canto; un canto nuovo parte dall'ultima usata.
  const id = state.songId;
  const speeds = JSON.parse(localStorage.getItem('canti_speeds') ?? '{}');
  let speed = Math.min(10, Math.max(1, Number(speeds[id] ?? localStorage.getItem('canti_speed')) || 3));
  pager.classList.add('scrolling');
  pager.scrollTop = 0;
  const bar = document.createElement('div');
  bar.id = 'scroll-bar';
  bar.innerHTML = `<div class="wait-row"><button type="button" class="btn" data-w="-5" aria-label="Attesa più corta">−5</button>
      <b></b><button type="button" class="btn" data-w="5" aria-label="Attesa più lunga">+5</button></div>
    <button type="button" class="btn" data-s="-1" aria-label="Più lento">🐢</button>
    <span></span><button type="button" class="btn" data-s="1" aria-label="Più veloce">🐇</button>
    <button type="button" class="btn" data-pause aria-label="Pausa">⏸</button>
    <button type="button" class="btn" data-s="0" aria-label="Stop">⏹</button>`;
  const label = bar.querySelector('span');
  const waitRow = bar.querySelector('.wait-row');
  // Prima il foglio sta fermo: il tempo dell'introduzione (1,5 s per accordo
  // scritto, da 3 a 12 s; 4 s se non c'è) più quello di cantare un quarto di
  // schermata. Con −5/+5 si corregge, e il canto se lo ricorda.
  const waits = JSON.parse(localStorage.getItem('canti_waits') ?? '{}');
  const chords = introChords(allSongs().find((x) => x.id === id)?.body ?? '');
  const intro = chords ? Math.min(12, Math.max(3, chords * 1.5)) : 4;
  let wait = waits[id] ?? Math.min(25, Math.round(intro + pager.clientHeight / 4 / (speed * 5))); // secondi
  let waited = 0; let moving = 0; // waited: ms già attesi; moving: ms di scorrimento
  const show = () => {
    const left = Math.max(0, Math.ceil(wait - waited / 1000));
    const text = `⏳ ${left}s`;
    waitRow.hidden = left === 0;
    if (waitRow.children[1].textContent !== text) waitRow.children[1].textContent = text;
    if (label.textContent !== String(speed)) label.textContent = String(speed);
  };
  show();
  bar.addEventListener('click', (e) => {
    const pause = e.target.closest('[data-pause]');
    if (pause && S.scroller) {
      S.scroller.paused = !S.scroller.paused;
      pause.textContent = S.scroller.paused ? '▶' : '⏸';
      pause.setAttribute('aria-label', S.scroller.paused ? 'Riprendi' : 'Pausa');
      // Alla ripresa si riparte piano, come all'inizio.
      if (!S.scroller.paused) moving = 0;
      return;
    }
    const w = e.target.closest('[data-w]');
    if (w) {
      // Si corregge quello che resta, e si salva la durata totale.
      const left = Math.max(0, wait - waited / 1000 + Number(w.dataset.w));
      wait = Math.round(waited / 1000 + left);
      localStorage.setItem('canti_waits', JSON.stringify({ ...waits, [id]: wait }));
      show(); return;
    }
    const b = e.target.closest('[data-s]');
    if (!b) return;
    if (b.dataset.s === '0') { stopScroll(); return; }
    speed = Math.min(10, Math.max(1, speed + Number(b.dataset.s)));
    localStorage.setItem('canti_speed', String(speed));
    localStorage.setItem('canti_speeds', JSON.stringify({ ...speeds, [id]: speed }));
    show();
  });
  document.body.append(bar);
  let last = null; let pos = 0; let expected = 0;
  S.scroller = { frame: 0 };
  const step = (now) => {
    if (!S.scroller) return;
    // Se sposti il foglio col dito, si riparte da dove l'hai lasciato.
    if (Math.abs(pager.scrollTop - expected) > 3) { pos = pager.scrollTop; waited = wait * 1000; }
    const ms = last === null || S.scroller.paused ? 0 : Math.min(now - last, 100);
    if (waited < wait * 1000) {
      waited += ms;
    } else {
      // In 10 secondi si passa da un quinto alla velocità scelta.
      moving += ms;
      pos += (speed * 5 * ms * Math.min(1, .2 + moving / 12500)) / 1000;
    }
    show();
    last = now;
    pager.scrollTop = pos; expected = pager.scrollTop;
    S.scroller.frame = requestAnimationFrame(step);
  };
  S.scroller.frame = requestAnimationFrame(step);
}
function setupTools() {
  view.querySelector('#scroll-toggle')?.addEventListener('click', startScroll);
  view.querySelector('#rit-setup')?.addEventListener('click', () => {
    stopScroll(); openRitDialog(allSongs().find((x) => x.id === state.songId));
  });
  view.querySelector('#chords-toggle')?.addEventListener('click', () => {
    state.hideChords = !state.hideChords;
    localStorage.setItem('canti_nochords', state.hideChords ? '1' : '0');
    state.page = 0; render();
  });
}

// Massimizza: carattere più grande possibile restando in una pagina.
// Se risulta troppo piccolo, pizzico/A+ allargano comunque (più pagine).
function fitToPage() {
  const pager = view.querySelector('#pager');
  const bodyEl = view.querySelector('#song-body');
  if (!pager || !bodyEl) return;
  const width = pager.clientWidth;
  bodyEl.style.columnWidth = `${width - 36}px`;
  bodyEl.style.transform = 'none';
  let best = .5;
  for (let scale = .5; scale <= 2.001; scale += .05) {
    bodyEl.style.setProperty('--fs', scale.toFixed(2));
    // Forza il layout e conta le pagine risultanti.
    const pages = Math.round(bodyEl.scrollWidth / width);
    if (pages <= 1) best = scale; else break;
  }
  state.fontScale = Number(best.toFixed(2));
  state.page = 0;
  localStorage.setItem('canti_font', String(state.fontScale));
  bodyEl.style.setProperty('--fs', state.fontScale);
  view.querySelector('#hint')?.addEventListener('click', (e) => {
    localStorage.setItem('canti_hint', '1'); e.target.remove();
  });
  setupPager();
}

// Pagine ePub: impaginazione a colonne a tutta pagina, sfoglia con
// tocco ai bordi, swipe o frecce. Nessuno scorrimento verticale.
function setupPager() {
  const pager = view.querySelector('#pager');
  const bodyEl = view.querySelector('#song-body');
  const label = view.querySelector('#page-label');
  const fill = view.querySelector('#page-fill');
  if (!pager || !bodyEl) return;
  let pages = 1;
  const measure = () => {
    const width = pager.clientWidth;
    if (!width || pager.classList.contains('scrolling')) return;
    bodyEl.style.columnWidth = `${width - 36}px`;
    pages = Math.max(1, Math.round(bodyEl.scrollWidth / width));
    state.page = Math.min(state.page, pages - 1);
    bodyEl.style.transform = `translateX(${-state.page * width}px)`;
    if (label) label.textContent = `${state.page + 1}/${pages}`;
    if (fill) fill.style.width = `${((state.page + 1) / pages) * 100}%`;
  };
  const go = (delta) => {
    state.page = Math.max(0, Math.min(pages - 1, state.page + delta));
    measure();
  };
  if (!pager.dataset.wired) {
    pager.dataset.wired = '1';
    view.querySelector('#page-next').addEventListener('click', () => go(1));
    view.querySelector('#page-prev').addEventListener('click', () => go(-1));
    view.querySelector('#page-next-btn')?.addEventListener('click', () => go(1));
    view.querySelector('#page-prev-btn')?.addEventListener('click', () => go(-1));
    let swipeX = null; let swiped = false;
    pager.addEventListener('pointerdown', (e) => { swipeX = e.clientX; swiped = false; });
    pager.addEventListener('pointerup', (e) => {
      if (swipeX === null) return;
      const dx = e.clientX - swipeX;
      if (Math.abs(dx) > 42) { swiped = true; go(dx < 0 ? 1 : -1); }
      swipeX = null;
    });
    pager.addEventListener('click', (e) => {
      if (swiped) { e.stopPropagation(); e.preventDefault(); swiped = false; }
    }, true);
    window.addEventListener('resize', () =>
      requestAnimationFrame(() => requestAnimationFrame(measure)));
  }
  requestAnimationFrame(() => requestAnimationFrame(measure));
  setTimeout(measure, 120);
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
      el.style.setProperty('--fs', state.fontScale); setupPager();
    } else if (dist === null) dist = d;
  }, { passive: false });
  el.addEventListener('touchend', () => { dist = null; });
}
