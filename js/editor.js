// Modifica di un canto.
import { SONGS } from './songs.js';
import { parseChord, unwrapBracketAnnotations } from './chords.js';
import { S } from './condivise.js';
import { allSongs, state, esc } from './stato.js';
import { LITURGICAL_ORDER } from './libri.js';
import { render } from './app.js';
import { dbEntries, queueShared } from './banca.js';

// Lo stesso dialogo serve a modificare un canto e a scriverne uno nuovo.
let isNew = false;
function setEditorMode(nuovo) {
  isNew = nuovo;
  document.querySelector('#edit-heading').textContent =
    nuovo ? '➕ Nuovo canto' : '✏️ Modifica canto';
  document.querySelector('#new-help').hidden = !nuovo;
  document.querySelector('#edit-help').hidden = nuovo;
  document.querySelector('#edit-hide').hidden = nuovo;
  document.querySelector('#edit-reset').hidden = nuovo;
  document.querySelector('#edit-save').textContent =
    nuovo ? '💾 Salva canto' : '💾 Salva modifica';
  document.querySelector('#category-list').innerHTML =
    [...LITURGICAL_ORDER, 'Canti vari'].map((c) =>
      `<option value="${esc(c)}">`).join('');
  document.querySelector('#edit-errors').textContent = '';
}

// --- Editor canti con validazione ---
const editDialog = document.querySelector('#edit-dialog');
function validateSong(title, key, body) {
  const errors = [];
  if (!title.trim()) errors.push('Titolo mancante.');
  if (!body.trim()) errors.push('Testo vuoto.');
  if (!parseChord(key)) errors.push(`Tonalità non riconosciuta: "${key}".`);
  const open = (body.match(/\[/g) ?? []).length;
  const close = (body.match(/\]/g) ?? []).length;
  if (open !== close) errors.push(`Parentesi quadre sbilanciate: ${open} aperte, ${close} chiuse.`);
  const unknown = new Set();
  for (const line of body.split('\n')) {
    for (const m of unwrapBracketAnnotations(line).matchAll(/\[([^\]]+)\]/g)) {
      if (!parseChord(m[1])) unknown.add(m[1]);
    }
  }
  if (unknown.size) errors.push('Accordi non riconosciuti: ' + [...unknown].join(', '));
  return errors;
}
export function openEditor() {
  const song = allSongs().find((x) => x.id === state.songId);
  if (!song) return;
  document.querySelector('#edit-title').value = song.title;
  document.querySelector('#edit-category').value = song.category;
  setEditorMode(false);
  document.querySelector('#edit-key').value = song.key;
  document.querySelector('#edit-body').value = song.body;
  editDialog.showModal();
}
export function openNewSong() {
  setEditorMode(true);
  for (const f of ['title', 'category', 'key', 'body']) {
    document.querySelector(`#edit-${f}`).value = '';
  }
  document.querySelector('#settings').close();
  editDialog.showModal();
}
// Se la tonalità è lasciata vuota si prende il primo accordo del testo.
function firstChord(body) {
  for (const line of body.split('\n')) {
    const bracket = line.match(/\[([^\]]+)\]/);
    if (bracket && parseChord(bracket[1])) return bracket[1];
    const words = line.trim().split(/\s+/);
    if (words[0] && words.every((w) => parseChord(w))) return words[0];
  }
  return '';
}
function saveNewSong(title, category, key, body) {
  const same = allSongs().find((x) =>
    x.title.trim().toLowerCase() === title.trim().toLowerCase());
  if (same && !confirm(`Esiste già «${same.title}». Salvare comunque un altro canto con lo stesso titolo?`)) return;
  const song = { id: `nuovo-${Date.now().toString(36)}`, title: title.trim(),
    author: '', category: category.trim() || 'Canti vari', key: key.trim(),
    body: body.replace(/\r\n?/g, '\n') };
  S.importedSongs.push(song);
  localStorage.setItem('canti_imported', JSON.stringify(S.importedSongs));
  queueShared('add-song', { song: { ...song } });
  editDialog.close();
  state.returnTo = { view: 'home', category: state.category, query: '',
    scroll: 0, open: [] };
  state.songId = song.id; state.transpose = 0;
  history.pushState({ screen: 'song' }, '');
  render();
  window.scrollTo(0, 0);
}
export function avviaEditor() {
  document.querySelector('#new-song').addEventListener('click', openNewSong);
  const keyValue = () => {
    const key = document.querySelector('#edit-key').value;
    return isNew && !key.trim()
      ? firstChord(document.querySelector('#edit-body').value) : key;
  };
  document.querySelector('#edit-validate').addEventListener('click', () => {
    const errors = validateSong(
      document.querySelector('#edit-title').value,
      keyValue(),
      document.querySelector('#edit-body').value);
    document.querySelector('#edit-errors').textContent =
      errors.length ? '⚠️ ' + errors.join(' ') : '✓ Tutto valido: accordi riconosciuti, parentesi bilanciate.';
  });
  document.querySelector('#edit-hide').addEventListener('click', () => {
    if (!confirm('Nascondere questo canto dagli elenchi? Potrai farlo ricomparire dal backup o cancellando i dati.')) return;
    S.hiddenSongs.add(state.songId);
    localStorage.setItem('canti_hidden', JSON.stringify([...S.hiddenSongs]));
    editDialog.close(); state.songId = null; state.view = 'home'; render();
  });
  document.querySelector('#edit-save').addEventListener('click', () => {
    const title = document.querySelector('#edit-title').value;
    const category = document.querySelector('#edit-category').value;
    const key = keyValue();
    const body = document.querySelector('#edit-body').value;
    const errors = validateSong(title, key, body);
    if (errors.length) {
      document.querySelector('#edit-errors').textContent = '⚠️ ' + errors.join(' ');
      return;
    }
    if (isNew) { saveNewSong(title, category, key, body); return; }
    const current = allSongs().find((x) => x.id === state.songId);
    const lines = (v) => String(v ?? '').replace(/\r\n?/g, '\n');
    const patch = Object.fromEntries(Object.entries({ title, category, key, body })
      .filter(([field, value]) => lines(value) !== lines(current?.[field])));
    if (Object.keys(patch).length) {
      S.songEdits[state.songId] = { ...S.songEdits[state.songId], ...patch };
      localStorage.setItem('canti_edits', JSON.stringify(S.songEdits));
      queueShared('edit', { songId: state.songId, patch, base: dbEntries.length });
    }
    editDialog.close();
    render();
  });
  document.querySelector('#edit-reset').addEventListener('click', () => {
    const id = state.songId;
    // Originale grezzo: i 24 pubblici da SONGS, gli importati dalla base
    // (che resta grezza anche online: le modifiche stanno nel registro).
    const original = SONGS.find((x) => x.id === id)
      ?? S.importedSongs.find((x) => x.id === id);
    delete S.songEdits[id];
    localStorage.setItem('canti_edits', JSON.stringify(S.songEdits));
    // Online il ripristino va condiviso, altrimenti la modifica nel
    // registro resta e alla sincronizzazione successiva ritorna.
    if (original) {
      queueShared('edit', { songId: id, base: dbEntries.length,
        patch: { title: original.title, category: original.category,
          key: original.key, body: original.body } });
    }
    editDialog.close();
    render();
  });
  document.querySelector('#edit-close').addEventListener('click', () => editDialog.close());
}
