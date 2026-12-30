import { offerUndo, snapshot } from './extra.js';
import { S } from './condivise.js';
import {
  view, SCALETTA_KEYS, savePartChoice, saveScaletta, toggleFavorite, allSongs, state, avviaStato,
} from './stato.js';
import { setNotation, avviaAspetto } from './aspetto.js';
import { openEditor, avviaEditor } from './editor.js';
import { renderHome, renderList, avviaElenchi } from './elenchi.js';
import { toggleInScaletta, openSharedScaletta, avviaMessa } from './messa.js';
import { renderSong, avviaCanto } from './canto.js';
import { openGroups, reopenGroups, avviaNavigazione } from './navigazione.js';
import {
  dbMode, dbFileId, dbStatusIdle, syncOnline, avviaBanca,
} from './banca.js';
import { avviaSalvataggi } from './salvataggi.js';
import { avviaLibri } from './libri.js';

// L'intestazione di un elenco aperto resta ferma sotto il titolo dell'app.
// Chiudendolo da in fondo, si torna alla sua riga invece di restare spersi.
const header = document.querySelector('header');

export function render() {
  if (S.scroller) { cancelAnimationFrame(S.scroller.frame); S.scroller = null; }
  document.querySelector('#scroll-bar')?.remove();
  document.body.classList.toggle('no-chords', state.hideChords);
  document.body.classList.toggle('chord-hl', state.chordHl);
  const song = allSongs().find((s) => s.id === state.songId);
  const open = openGroups();
  const active = document.activeElement;
  const caret = active?.id === 'search' ? active.selectionStart : null;
  if (song) renderSong(song); else if (state.view === 'home') renderHome(); else renderList();
  reopenGroups(open);
  const search = view.querySelector('#search');
  if (caret !== null && search) {
    search.focus(); search.setSelectionRange(caret, caret);
  }
}

// Avvio: ogni parte si collega nello stesso ordine di sempre.
avviaStato();
avviaAspetto();
new ResizeObserver(() => document.documentElement.style
  .setProperty('--header-h', `${header.offsetHeight}px`)).observe(header);
view.addEventListener('click', (e) => {
  const summary = e.target.closest('.area > details[open] > summary');
  if (!summary) return;
  const group = summary.parentElement;
  if (group.getBoundingClientRect().top < header.offsetHeight) {
    requestAnimationFrame(() => group.scrollIntoView({ block: 'start' }));
  }
});
document.addEventListener('click', (e) => {
  const favStar = e.target.closest('[data-fav]');
  if (favStar) {
    e.stopPropagation(); toggleFavorite(favStar.dataset.fav); render(); return;
  }
  const addBtn = e.target.closest('[data-scaletta-add]');
  if (addBtn) {
    e.stopPropagation();
    const id = addBtn.dataset.scalettaAdd;
    toggleInScaletta(id); render(); return;
  }
  const removeBtn = e.target.closest('[data-scaletta-remove]');
  if (removeBtn) {
    e.stopPropagation();
    S.scaletta = S.scaletta.filter((x) => x !== removeBtn.dataset.scalettaRemove);
    saveScaletta(); state.songId = null; render(); return;
  }
  if (e.target.id === 'scaletta-clear') {
    if (confirm('Svuotare la scaletta della celebrazione?')) {
      snapshot('Svuota scaletta', SCALETTA_KEYS);
      S.scaletta = []; S.partChoice = {}; savePartChoice(); saveScaletta(); renderHome(); offerUndo('Scaletta svuotata');
    }
    return;
  }
  const moveBtn = e.target.closest('[data-scaletta-move]');
  if (moveBtn) {
    e.stopPropagation();
    const i = S.scaletta.indexOf(moveBtn.dataset.scalettaMove);
    const j = i + Number(moveBtn.dataset.dir);
    if (i >= 0 && j >= 0 && j < S.scaletta.length) {
      [S.scaletta[i], S.scaletta[j]] = [S.scaletta[j], S.scaletta[i]];
      saveScaletta(); state.songId = null; render();
    }
    return;
  }
  const songBtn = e.target.closest('[data-song]');
  if (songBtn && state.songId !== songBtn.dataset.song && !e.target.closest('[data-fav]') && !e.target.closest('[data-scaletta-remove]') && !e.target.closest('[data-scaletta-add]') && !e.target.closest('[data-scaletta-move]')) {
    state.returnTo = { view: state.view, category: state.category,
      query: state.query, scroll: window.scrollY, open: openGroups() };
    state.songId = songBtn.dataset.song; state.transpose = S.transposeMemory[state.songId] ?? 0;
    S.recent = [state.songId, ...S.recent.filter((x) => x !== state.songId)].slice(0, 8);
    localStorage.setItem('canti_recent', JSON.stringify(S.recent));
    history.pushState({ screen: 'song' }, '');
    render();
    window.scrollTo(0, 0); return;
  }
  if (e.target.id === 'edit-song') openEditor();
  if (e.target.id === 'fav-song') {
    toggleFavorite(state.songId);
    e.target.textContent = S.favorites.has(state.songId) ? '⭐' : '☆';
  }
});
avviaEditor();
avviaSalvataggi();
avviaLibri();
avviaElenchi();
avviaMessa();
avviaCanto();
avviaNavigazione();
document.querySelector('#credits').textContent =
  'Libro dei Canti v1.41.0 · © 2026 Antonio Zuccolo · Licenza GPL-3.0 · '
  + 'Canti tradizionali e di pubblico dominio; armonizzazioni per chitarra.';
avviaBanca();
if (!dbMode) document.querySelector('#db-choice')?.showModal();
else if (dbMode === 'online' && dbFileId) syncOnline();
else dbStatusIdle();
setNotation(state.notation);
openSharedScaletta();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then((r) => r.update()).catch(() => {});
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return; reloading = true; window.location.reload();
  });
}
