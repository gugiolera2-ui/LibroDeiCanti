// Modifica di un canto.
import { SONGS } from './songs.js';
import { parseChord, unwrapBracketAnnotations } from './chords.js';
import { S } from './condivise.js';
import { allSongs, state, esc } from './stato.js';
import { LITURGICAL_ORDER } from './libri.js';
import { render } from './app.js';
import { dbEntries, queueShared } from './banca.js';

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
  document.querySelector('#category-list').innerHTML =
    [...LITURGICAL_ORDER, 'Canti vari'].map((c) =>
      `<option value="${esc(c)}">`).join('');
  document.querySelector('#edit-key').value = song.key;
  document.querySelector('#edit-body').value = song.body;
  document.querySelector('#edit-errors').textContent = '';
  editDialog.showModal();
}
export function avviaEditor() {
  document.querySelector('#edit-validate').addEventListener('click', () => {
    const errors = validateSong(
      document.querySelector('#edit-title').value,
      document.querySelector('#edit-key').value,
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
    const key = document.querySelector('#edit-key').value;
    const body = document.querySelector('#edit-body').value;
    const errors = validateSong(title, key, body);
    if (errors.length) {
      document.querySelector('#edit-errors').textContent = '⚠️ ' + errors.join(' ');
      return;
    }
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
