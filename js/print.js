// 🖨️ Stampa in PDF dei canti scelti: un canto per foglio A4, col
// carattere più grande che ci sta. Il PDF lo salva la finestra di stampa.
const esc = (v) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const plain = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const MAX_PT = 34; const MIN_PT = 9;

// Accordi scritti su righe separate: stanno nello stesso blocco del
// loro testo, così un cambio di colonna o di pagina non li divide.
function chordsOnly(el) {
  if (!el.querySelector('.chord')) return false;
  const copy = el.cloneNode(true);
  copy.querySelectorAll('.chord').forEach((c) => c.remove());
  return !/\p{L}/u.test(copy.textContent);
}
const isGap = (el) => el.classList.contains('stanza-gap');
export function keepChordsWithText(box) {
  const rows = [...box.children];
  for (let i = 0; i < rows.length; i += 1) {
    if (!chordsOnly(rows[i])) continue;
    let j = i; let gap = false;
    while (rows[j + 1] && (isGap(rows[j]) || chordsOnly(rows[j]))) { j += 1; gap ||= isGap(rows[j]); }
    // Giro di accordi staccato da una riga vuota: vale per tutta la strofa.
    if (gap) while (rows[j + 1] && !isGap(rows[j + 1]) && !chordsOnly(rows[j + 1])) j += 1;
    const keep = document.createElement('div');
    keep.className = 'keep';
    rows[i].before(keep);
    keep.append(...rows.slice(i, j + 1));
    i = j;
  }
}

// Prova una disposizione e dice il carattere più grande che sta nel foglio.
function bestSize(page, body, columns, wrap) {
  body.style.columnCount = columns;
  page.classList.toggle('wrap', wrap);
  const fits = (pt) => {
    page.style.fontSize = `${pt}pt`;
    if (body.scrollWidth > body.clientWidth + 1 || body.scrollHeight > body.clientHeight + 1) return false;
    return wrap || [...body.querySelectorAll('.song-line, .section-label')]
      .every((el) => el.scrollWidth <= el.clientWidth + 1);
  };
  let low = MIN_PT; let high = MAX_PT;
  if (!fits(low)) return 0;
  while (high - low > .25) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid; else high = mid;
  }
  return low;
}

export function fitPage(page) {
  const body = page.querySelector('.print-body');
  keepChordsWithText(body);
  // Se una riga di accordi sta proprio sopra le sue parole, andare a capo
  // li sposterebbe. Un giro di accordi staccato può invece andare a capo.
  const above = !page.closest('.no-chords') && [...body.querySelectorAll('.keep')].some((keep) => {
    const rows = [...keep.children];
    return rows.some((row, i) => i && !isGap(row) && !chordsOnly(row) && chordsOnly(rows[i - 1]));
  });
  // Prima le righe come sono scritte; si va a capo solo se serve a
  // non scendere sotto i 13 punti.
  let options = [1, 2].map((c) => ({ c, wrap: false, pt: bestSize(page, body, c, false) }));
  if (Math.max(...options.map((o) => o.pt)) < (above ? MIN_PT : 13)) {
    options = options.concat([1, 2].map((c) => ({ c, wrap: true, pt: bestSize(page, body, c, true) })));
  }
  const best = options.reduce((a, b) => (b.pt > a.pt ? b : a));
  body.style.columnCount = best.pt ? best.c : 1;
  page.classList.toggle('wrap', best.pt ? best.wrap : true);
  page.classList.toggle('long', !best.pt); // non ci sta: continua su altri fogli
  page.style.fontSize = `${best.pt || 11}pt`;
}

export function openPrintDialog({ songs, scaletta, favorites, current, hideChords, sheet }) {
  document.querySelector('#print-dialog')?.remove();
  const byId = new Map(songs.map((s) => [s.id, s]));
  const sorted = [...songs].sort((a, b) => a.title.localeCompare(b.title, 'it'));
  const picked = new Set(current ? [current] : scaletta.filter((id) => byId.has(id)));
  const dialog = document.createElement('dialog');
  dialog.id = 'print-dialog';
  dialog.innerHTML = `<h3>🖨️ Stampa in PDF</h3>
    <p class="muted">Un canto per foglio, scritto più grande possibile.</p>
    <div class="controls">
      <button type="button" class="btn" data-set="scaletta">📋 Scaletta</button>
      <button type="button" class="btn" data-set="favorites">⭐ Preferiti</button>
      <button type="button" class="btn" data-set="none">Azzera</button></div>
    <input type="search" placeholder="Cerca un canto da aggiungere…">
    <div class="print-list"></div>
    <label><input type="checkbox" data-chords ${hideChords ? '' : 'checked'}> Con gli accordi</label>
    <div class="controls"><button type="button" class="btn" data-go></button>
      <button type="button" class="btn" data-cancel>Annulla</button></div>`;
  const search = dialog.querySelector('input[type="search"]');
  const list = dialog.querySelector('.print-list');
  const go = dialog.querySelector('[data-go]');
  const count = () => {
    go.disabled = !picked.size;
    go.textContent = `Crea PDF (${picked.size})`;
  };
  const show = () => {
    const q = plain(search.value.trim());
    const rows = q ? sorted.filter((s) => plain(s.title).includes(q)).slice(0, 40)
      : [...picked].map((id) => byId.get(id));
    list.innerHTML = rows.map((s) => `<label><input type="checkbox" value="${esc(s.id)}"${picked.has(s.id) ? ' checked' : ''}>
      <span>${esc(s.title)}</span></label>`).join('')
      || `<p class="muted">${q ? 'Nessun canto con questo titolo.' : 'Nessun canto scelto: cerca qui sopra.'}</p>`;
    count();
  };
  search.addEventListener('input', show);
  list.addEventListener('change', (e) => {
    if (e.target.checked) picked.add(e.target.value); else picked.delete(e.target.value);
    count();
  });
  dialog.addEventListener('click', (e) => {
    const set = e.target.closest('[data-set]')?.dataset.set;
    if (set) {
      if (set === 'none') picked.clear();
      else for (const id of set === 'scaletta' ? scaletta : favorites) if (byId.has(id)) picked.add(id);
      search.value = ''; show();
    }
    if (e.target.closest('[data-cancel]')) dialog.close();
    if (e.target.closest('[data-go]')) {
      const chords = dialog.querySelector('[data-chords]').checked;
      dialog.close();
      printSongs([...picked].map((id) => byId.get(id)), chords, sheet);
    }
  });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  show();
  dialog.showModal();
}

export function printSongs(songs, chords, sheet) {
  document.querySelector('#print-area')?.remove();
  const area = document.createElement('div');
  area.id = 'print-area';
  area.className = chords ? '' : 'no-chords';
  area.innerHTML = songs.map((song) => `<section class="print-page">${sheet(song)}</section>`).join('');
  document.body.append(area);
  area.querySelectorAll('.print-page').forEach(fitPage);
  document.body.classList.add('printing');
  // Si toglie al tocco successivo: su Android «fine stampa» può arrivare
  // prima che il PDF sia pronto.
  setTimeout(() => window.addEventListener('pointerdown', () => {
    document.body.classList.remove('printing'); area.remove();
  }, { once: true }), 1000);
  window.print();
}
