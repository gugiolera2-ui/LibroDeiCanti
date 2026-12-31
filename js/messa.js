// Scaletta della Messa, suggerimenti e condivisione.
import { isMinorKey, keyName, keyPc } from './chords.js';
import {
  fold, hash, inTempo, score, itDate, offerUndo, shareText, snapshot, TEMPI, undoLast,
} from './extra.js';
import {
  PARTS, liturgicalDay, nextCelebration, partsFor, rank,
} from './liturgia.js';
import { S } from './condivise.js';
import {
  view, saveScalette, SCALETTA_KEYS, savePartChoice, saveScaletta, allSongs, state, esc,
} from './stato.js';
import { LITURGICAL_ORDER, cats, shownSongs } from './libri.js';
import { render } from './app.js';

// Parte della Messa di ogni canto in scaletta. Se un canto ne ha più
// d'una, si sceglie la prima che non torna indietro rispetto al canto
// precedente (es. «Comunione, Finale» dopo la Comunione resta coerente).
function massParts(songs) {
  let last = -1;
  return songs.map((song) => {
    const list = cats(song);
    const part = S.partChoice[song.id]
      ?? list.find((c) => LITURGICAL_ORDER.indexOf(c) >= last) ?? list[0];
    last = Math.max(last, LITURGICAL_ORDER.indexOf(part));
    return part ?? 'Canto';
  });
}
// Aggiunge o toglie: il canto va al suo posto nell'ordine della Messa.
export function toggleInScaletta(id, part) {
  if (S.scaletta.includes(id)) {
    S.scaletta = S.scaletta.filter((x) => x !== id);
    delete S.partChoice[id];
  } else {
    const songs = allSongs();
    const list = S.scaletta.map((x) => songs.find((s) => s.id === x)).filter(Boolean);
    const parts = massParts(list);
    const song = songs.find((s) => s.id === id);
    const own = part ?? (song ? cats(song).find((c) => PARTS.includes(c)) : null);
    if (part) S.partChoice[id] = part;
    const at = own ? parts.findIndex((p) => PARTS.indexOf(p) > PARTS.indexOf(own)) : -1;
    S.scaletta = [...S.scaletta];
    S.scaletta.splice(at === -1 ? S.scaletta.length : S.scaletta.indexOf(list[at].id), 0, id);
  }
  savePartChoice(); saveScaletta();
}
// Righe della scaletta: i canti scelti e, al loro posto, le parti vuote.
export function scalettaRows(songs, day) {
  const list = S.scaletta.map((id) => songs.find((x) => x.id === id)).filter(Boolean);
  const parts = massParts(list);
  const empty = partsFor(day).filter((p) => !parts.includes(p.part));
  const free = (p) => `<button type="button" class="slot-empty" data-suggest="${esc(p.part)}">
    <span><span class="slot-part">${esc(p.label)}</span><br>da scegliere</span><span class="slot-add">＋</span></button>`;
  const rows = [];
  list.forEach((song, i) => {
    const at = PARTS.indexOf(parts[i]);
    while (empty.length && at !== -1 && PARTS.indexOf(empty[0].part) < at) rows.push(free(empty.shift()));
    rows.push(`<button type="button" class="song-row slot-done" data-song="${esc(song.id)}">
          <span><span class="slot-part">✓&nbsp;${esc(parts[i])}</span><br>
          <b>${esc(song.title)}</b></span>
          <span class="fav" data-scaletta-move="${esc(song.id)}" data-dir="-1" title="Sposta su">↑</span>
          <span class="fav" data-scaletta-move="${esc(song.id)}" data-dir="1" title="Sposta giù">↓</span>
          <span class="fav" data-scaletta-remove="${esc(song.id)}" title="Togli dalla scaletta">✕</span>
          </button>`);
  });
  const count = list.length
    ? `<p class="slot-count">✓ ${list.length} ${list.length === 1 ? 'canto scelto' : 'canti scelti'}${
      empty.length ? ` · ${empty.length} ${empty.length === 1 ? 'parte' : 'parti'} da scegliere` : ''}</p>`
    : '';
  return [count, ...rows, ...empty.map(free)].join('');
}

// ---- ✨ Canti suggeriti per la domenica ----
let massDate = null;
const todayIso = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};
export const massDay = () => liturgicalDay(massDate ?? nextCelebration(todayIso()));
const dayLabel = (day) => `${itDate(day.iso)} · ${day.name} · anno ${day.cycle}`;
export const dayBanner = (day) => `<p class="day-banner lit-${day.color}">${esc(dayLabel(day))}
  <span class="muted">· colore ${day.color}</span></p>`;
const suggestDialog = document.querySelector('#suggest-dialog');
const shownMore = new Set();
// Testo cercato in ogni parte, e come disegnarne i risultati.
const searches = new Map();
let searchRows = () => '';
let onlyPart = null;
function renderSuggestions() {
  const day = massDay();
  document.querySelector('#suggest-date').value = day.iso;
  const banner = document.querySelector('#suggest-day');
  banner.textContent = `${day.name} · anno ${day.cycle} · colore ${day.color}`;
  banner.className = `day-banner lit-${day.color}`;
  document.querySelector('#suggest-link').href = 'https://www.chiesacattolica.it/liturgia-del-giorno/?data-liturgia='
    + day.iso.replaceAll('-', '');
  // Cosa si è cantato nelle quattro settimane prima, dalle scalette salvate.
  const lastUsed = new Map();
  const from = Date.parse(day.iso) - 28 * 864e5;
  for (const s of [...S.scalette].sort((a, b) => a.date.localeCompare(b.date))) {
    if (s.date < day.iso && Date.parse(s.date) >= from) {
      for (const id of s.ids) lastUsed.set(id, itDate(s.date));
    }
  }
  const songs = shownSongs();
  const options = { day, readings: document.querySelector('#suggest-readings').value,
    favorites: S.favorites, lastUsed, cats, tempoOf: (song) => TEMPI.find((t) => inTempo(song, t)) };
  const all = allSongs();
  const chosen = S.scaletta.map((id) => all.find((x) => x.id === id)).filter(Boolean);
  const parts = massParts(chosen);
  const choice = (song, part, why) => {
    const on = S.scaletta.includes(song.id);
    return `<div class="saved-row choice${on ? ' chosen' : ''}">
        <details><summary><b>${esc(song.title)}</b><br><span class="muted">${esc(why || song.author)}</span></summary>
        <p class="preview">${esc(song.body.replace(/\[[^\]]*\]/g, '').slice(0, 280))}…</p></details>
        <button type="button" class="btn pick" data-pick="${esc(song.id)}" data-for="${esc(part)}"
          aria-label="${on ? 'Togli' : 'Aggiungi'} ${esc(song.title)}">${on ? '✓ Scelto' : '＋ Scegli'}</button></div>`;
  };
  searchRows = (part) => {
    const query = fold(searches.get(part) ?? '');
    if (!query) return '';
    const found = all.map((song) => [score(song, query), song]).filter(([n]) => n > 0)
      .sort((a, b) => b[0] - a[0] || a[1].title.localeCompare(b[1].title));
    return (found.slice(0, 20).map(([, song]) => choice(song, part)).join('')
      || '<p class="muted">Nessun canto trovato.</p>')
      + (found.length > 20 ? `<p class="muted">Altri ${found.length - 20}: scrivi qualche parola in più.</p>` : '')
      + '<p class="muted other-head">Proposte</p>';
  };
  const shown = partsFor(day).filter((p) => !onlyPart || p.part === onlyPart);
  document.querySelector('#suggest-list').innerHTML = shown.map(({ part, label }) => {
    const found = rank(songs, { ...options, part });
    const max = shownMore.has(part) ? 12 : 3;
    const picked = chosen.filter((s, i) => parts[i] === part);
    // I canti già scelti stanno in cima; sotto, solo le altre proposte.
    const others = found.filter(({ song }) => !picked.some((s) => s.id === song.id));
    return `<h4 class="part-head${picked.length ? ' done' : ''}" data-part="${esc(part)}">
        <span>${esc(label)}</span><small>${picked.length ? '✓ scelto' : 'da scegliere'}</small></h4>
      ${picked.map((song) => choice(song, part)).join('')}
      <input type="search" class="part-search" data-search="${esc(part)}"
        value="${esc(searches.get(part) ?? '')}" placeholder="🔍 Cerca in tutti i canti…"
        aria-label="Cerca in tutti i canti per ${esc(label)}">
      <div class="part-results">${searchRows(part)}</div>
      ${picked.length && others.length ? '<p class="muted other-head">Altre proposte</p>' : ''}
      ${others.slice(0, max).map(({ song, why }) => choice(song, part, why)).join('')
        || (picked.length ? '' : '<p class="muted">Nessun canto adatto nei libri scelti.</p>')}
      ${others.length > max && !shownMore.has(part)
        ? `<button type="button" class="btn btn-mini" data-more="${esc(part)}">Altri</button>` : ''}`;
  }).join('') + (onlyPart ? '<button type="button" class="btn" data-all-parts>Vedi tutte le parti</button>' : '');
}
function openSuggestions(part) {
  shownMore.clear(); searches.clear();
  onlyPart = part ?? null;
  renderSuggestions();
  suggestDialog.showModal();
  suggestDialog.scrollTop = 0;
}
export function avviaMessa() {
  suggestDialog.addEventListener('click', (e) => {
    const pick = e.target.closest('[data-pick]');
    const more = e.target.closest('[data-more]');
    if (e.target.closest('[data-all-parts]')) {
      onlyPart = null; renderSuggestions(); suggestDialog.scrollTop = 0; return;
    }
    if (!pick && !more) return;
    if (pick) { toggleInScaletta(pick.dataset.pick, pick.dataset.for); searches.delete(pick.dataset.for); }
    else shownMore.add(more.dataset.more);
    const top = suggestDialog.scrollTop;
    renderSuggestions();
    suggestDialog.scrollTop = top;
  });
  // Si ridisegnano solo i risultati, così la tastiera resta aperta.
  suggestDialog.addEventListener('input', (e) => {
    const input = e.target.closest('[data-search]');
    if (!input) return;
    searches.set(input.dataset.search, input.value);
    input.nextElementSibling.innerHTML = searchRows(input.dataset.search);
    input.scrollIntoView({ block: 'start' });
  });
  document.querySelector('#suggest-date').addEventListener('change', (e) => {
    massDate = e.target.value || null; shownMore.clear(); renderSuggestions();
  });
  document.querySelector('#suggest-readings').addEventListener('input', () => renderSuggestions());
  document.querySelector('#suggest-close').addEventListener('click', () => suggestDialog.close());
  suggestDialog.addEventListener('close', () => { if (!state.songId) render(); });
  window.addEventListener('hashchange', openSharedScaletta);
  document.querySelector('#save-ok').addEventListener('click', () => {
    const date = document.querySelector('#save-date').value;
    const name = document.querySelector('#save-name').value.trim();
    if (!date) { alert('Scegli una data.'); return; }
    const same = S.scalette.findIndex((s) => s.date === date && s.name === name);
    if (same !== -1) {
      if (!confirm('C’è già una scaletta con questa data e questo nome. Sostituirla?')) return;
      snapshot('Sostituisci scaletta salvata', SCALETTA_KEYS);
      S.scalette.splice(same, 1);
    }
    const transpose = Object.fromEntries(S.scaletta.filter((id) => S.transposeMemory[id])
      .map((id) => [id, S.transposeMemory[id]]));
    const parts = Object.fromEntries(S.scaletta.filter((id) => S.partChoice[id])
      .map((id) => [id, S.partChoice[id]]));
    S.scalette = [...S.scalette, { date, name, ids: [...S.scaletta], transpose, parts }]
      .sort((a, b) => b.date.localeCompare(a.date));
    saveScalette();
    document.querySelector('#save-dialog').close();
    render();
  });
  document.querySelector('#save-cancel').addEventListener('click',
    () => document.querySelector('#save-dialog').close());
  document.querySelector('#undo-last').addEventListener('click', undoLast);
}

function scalettaText(withLink) {
  const songs = allSongs();
  const list = S.scaletta.map((id) => songs.find((x) => x.id === id)).filter(Boolean);
  const parts = massParts(list);
  const rows = list
    .map((song, i) => {
      const minor = isMinorKey(song.key);
      const pc = keyPc(song.key) + (S.transposeMemory[song.id] ?? 0);
      return `${parts[i]}:\n${song.title} (${keyName(pc, minor, state.notation)})`;
    });
  const text = ['📋 Scaletta', '', rows.join('\n\n')];
  if (withLink) {
    // Link corto: per ogni canto un'impronta di 8 caratteri e, se serve,
    // la trasposizione (+2, -3).
    const code = list.map((song) => {
      const n = S.transposeMemory[song.id] ?? 0;
      return hash(song.id) + (n ? (n > 0 ? `+${n}` : String(n)) : '');
    }).join('.');
    text.push('', 'Apri la scaletta:', `${location.origin}${location.pathname}#s=${code}`);
  }
  return text.join('\n');
}
// Legge il link corto (e anche quello lungo delle versioni precedenti).
function readSharedItems(code) {
  if (!/^[0-9a-f]{8}/.test(code)) {
    return JSON.parse(decodeURIComponent(code)).filter((x) =>
      Array.isArray(x) && typeof x[0] === 'string' && Number.isInteger(x[1]));
  }
  const byHash = new Map(allSongs().map((s) => [hash(s.id), s.id]));
  return code.split('.').map((part) => {
    const m = /^([0-9a-f]{8})([+-]\d{1,2})?$/.exec(part);
    if (!m) throw new Error('link rovinato');
    return [byHash.get(m[1]) ?? `?${m[1]}`, Number(m[2] ?? 0)];
  });
}
// Scaletta ricevuta con un link (tutto dopo il #, non va a nessun server).
export function openSharedScaletta() {
  if (!location.hash.startsWith('#s=')) return;
  let items = [];
  try {
    items = readSharedItems(location.hash.slice(3)).slice(0, 60);
  } catch { alert('Il link della scaletta è incompleto o rovinato.'); }
  history.replaceState(null, '', location.pathname);
  if (!items.length) return;
  const present = new Set(allSongs().map((x) => x.id));
  const found = items.filter(([id]) => present.has(id));
  const missing = items.length - found.length;
  if (!found.length) {
    alert('I canti di questa scaletta non ci sono ancora su questo dispositivo: collega prima la banca dati comune, poi riapri il link.');
    return;
  }
  if (!confirm(`Aprire la scaletta ricevuta (${found.length} canti)?`
    + (missing ? ` ${missing} non ci sono su questo dispositivo.` : '')
    + (S.scaletta.length ? ' Sostituisce quella attuale.' : '')
    + '\n\nLe tonalità saranno quelle del mittente.')) return;
  snapshot('Apri scaletta ricevuta', SCALETTA_KEYS);
  S.scaletta = [...new Set(found.map(([id]) => id))];
  S.partChoice = {}; savePartChoice();
  for (const [id, n] of found) {
    if (n) S.transposeMemory[id] = ((n % 12) + 12) % 12 > 6 ? (((n % 12) + 12) % 12) - 12 : ((n % 12) + 12) % 12;
    else delete S.transposeMemory[id];
  }
  localStorage.setItem('canti_transpose', JSON.stringify(S.transposeMemory));
  saveScaletta();
  state.view = 'home'; state.songId = null; state.query = '';
  render();
  offerUndo('Scaletta aperta');
}
export function wireScalette() {
  view.querySelector('#suggest-open')?.addEventListener('click', () => openSuggestions());
  view.querySelectorAll('[data-suggest]').forEach((b) =>
    b.addEventListener('click', () => openSuggestions(b.dataset.suggest)));
  view.querySelector('#scaletta-share')?.addEventListener('click', () => shareText(scalettaText(false)));
  view.querySelector('#scaletta-link')?.addEventListener('click', () => shareText(scalettaText(true)));
  view.querySelector('#scaletta-save')?.addEventListener('click', () => {
    document.querySelector('#save-date').value = massDay().iso;
    document.querySelector('#save-name').value = '';
    document.querySelector('#save-dialog').showModal();
  });
  view.querySelectorAll('[data-load]').forEach((b) => b.addEventListener('click', () => {
    const saved = S.scalette[Number(b.dataset.load)];
    if (S.scaletta.length && !confirm('Sostituire la scaletta attuale con quella salvata?')) return;
    snapshot('Apri scaletta salvata', SCALETTA_KEYS);
    S.scaletta = [...saved.ids];
    S.partChoice = { ...saved.parts }; savePartChoice(); massDate = saved.date;
    for (const id of saved.ids) {
      if (saved.transpose?.[id]) S.transposeMemory[id] = saved.transpose[id];
      else delete S.transposeMemory[id];
    }
    localStorage.setItem('canti_transpose', JSON.stringify(S.transposeMemory));
    saveScaletta(); render(); offerUndo('Scaletta aperta');
  }));
  view.querySelectorAll('[data-delete]').forEach((b) => b.addEventListener('click', () => {
    if (!confirm('Eliminare questa scaletta salvata?')) return;
    snapshot('Elimina scaletta salvata', SCALETTA_KEYS);
    S.scalette.splice(Number(b.dataset.delete), 1);
    saveScalette(); render(); offerUndo('Scaletta eliminata');
  }));
}
