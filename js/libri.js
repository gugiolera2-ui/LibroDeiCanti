// Categorie e libri visibili.
import { S } from './condivise.js';
import { allSongs, esc } from './stato.js';
import { render } from './app.js';


export const LITURGICAL_ORDER = ['Ingresso','Atto penitenziale','Gloria','Salmi',
  'Acclamazione al Vangelo','Offertorio','Santo','Mistero della fede','Dossologia','Padre nostro',
  'Scambio della pace','Agnello di Dio','Comunione','Finale',
  'Canti a Maria','Avvento e Natale','Quaresima e Pasqua','Ordinario',
  'Matrimonio','Canti per bambini'];
// I contenitori senza una parte precisa valgono tutti «Canti vari», che
// sparisce se il canto ha già un'altra categoria. I dati non cambiano.
const GENERIC = new Set(['canti vari', 'canti per la liturgia', 'altri']);
const SAME_AS = { avvento: 'Avvento e Natale', natale: 'Avvento e Natale',
  pasqua: 'Quaresima e Pasqua', mariani: 'Canti a Maria' };
export function cats(song) {
  const list = [...new Set(String(song.category ?? '').split(',')
    .map((c) => c.trim()).filter(Boolean)
    .map((c) => GENERIC.has(c.toLowerCase()) ? 'Canti vari'
      : SAME_AS[c.toLowerCase()]
        ?? LITURGICAL_ORDER.find((k) => k.toLowerCase() === c.toLowerCase()) ?? c))];
  const precise = list.filter((c) => c !== 'Canti vari');
  return precise.length ? precise : list;
}
// 📚 Libri d'origine: si sceglie quali mostrare (su questo dispositivo).
// I canti con la stellina restano sempre visibili, di qualunque libro.
const bookName = (song) => String(song.author ?? '')
  .replace(/\s*(n\.\s*)?[A-Z]?\d+\w?\s*$/i, '').trim();
function bookList(songs) {
  const count = new Map();
  for (const s of songs) count.set(bookName(s), (count.get(bookName(s)) ?? 0) + 1);
  const big = [...count].filter(([name, n]) => name && n >= 10).sort((a, b) => b[1] - a[1]);
  const rest = songs.length - big.reduce((sum, [, n]) => sum + n, 0);
  return rest ? [...big, ['Altri', rest]] : big;
}
export function hiddenBooks() {
  try { return new Set(JSON.parse(localStorage.getItem('canti_books_off') ?? '[]')); }
  catch { return new Set(); }
}
export function shownSongs() {
  const songs = allSongs();
  const off = hiddenBooks();
  if (!off.size) return songs;
  const books = new Set(bookList(songs).map(([name]) => name));
  return songs.filter((s) => S.favorites.has(s.id)
    || !off.has(books.has(bookName(s)) ? bookName(s) : 'Altri'));
}
export function renderBooks() {
  const off = hiddenBooks();
  document.querySelector('#books').innerHTML = bookList(allSongs())
    .map(([name, n]) => `<label class="book"><input type="checkbox" value="${esc(name)}"
      ${off.has(name) ? '' : 'checked'}> <span>${esc(name)}</span> <span class="tag">${n}</span></label>`)
    .join('');
}
export function avviaLibri() {
  document.querySelector('#books').addEventListener('change', () => {
    const off = [...document.querySelectorAll('#books input:not(:checked)')].map((i) => i.value);
    localStorage.setItem('canti_books_off', JSON.stringify(off));
    render();
  });
}
