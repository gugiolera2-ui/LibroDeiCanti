// Notazione, temi, colori e stile della home.
import { state } from './stato.js';
import { renderBooks } from './libri.js';
import { render } from './app.js';


export function setNotation(notation) {
  state.notation = notation;
  localStorage.setItem('canti_notation', notation);
  document.querySelector('#notation-it').classList.toggle('active', notation === 'it');
  document.querySelector('#notation-int').classList.toggle('active', notation === 'int');
  render();
}
export function avviaAspetto() {
  document.querySelector('#notation-it').addEventListener('click', () => setNotation('it'));
  document.querySelector('#notation-int').addEventListener('click', () => setNotation('int'));
  swatches.innerHTML = THEMES.map(([id, label, bg, fg]) =>
    `<button type="button" class="theme-swatch" data-theme="${id}"
       style="background:${bg};color:${fg}">${label}</button>`).join('');
  swatches.querySelectorAll('.theme-swatch').forEach((el) =>
    el.addEventListener('click', () => setTheme(el.dataset.theme)));
  document.querySelector('#settings-open').addEventListener('click', () =>
  { renderBooks(); document.querySelector('#settings').showModal(); });
  const tabs = document.querySelectorAll('[data-set-tab]');
  const groups = document.querySelectorAll('#settings .set-group');
  tabs.forEach((tab, i) => tab.addEventListener('click', () => {
    groups.forEach((g, n) => { g.open = n === i; });
    tabs.forEach((t) => {
      t.classList.toggle('active', t === tab);
      t.toggleAttribute('aria-current', t === tab);
    });
    document.querySelector('#settings').scrollTop = 0;
  }));
  setTheme(state.theme, true);
  setHomeStyle(localStorage.getItem('canti_home_style'));
  document.querySelectorAll('[data-home-style]').forEach((b) =>
    b.addEventListener('click', () => setHomeStyle(b.dataset.homeStyle)));
  for (const [id, key] of [['#color-bg', 'bg'], ['#color-text', 'text'],
                           ['#color-chord', 'chord']]) {
    const save = (e) => {
      customColors[key] = e.target.value;
      localStorage.setItem('canti_custom_colors', JSON.stringify(customColors));
      applyCustomColors();
    };
    document.querySelector(id)?.addEventListener('input', save);
    document.querySelector(id)?.addEventListener('change', save);
  }
  document.querySelector('#color-reset')?.addEventListener('click', () => {
    for (const k of Object.keys(customColors)) delete customColors[k];
    setTheme(state.theme);
  });
  applyCustomColors();
}

const THEMES = [
  ['pergamena', '📜 Pergamena', '#e8d8b0', '#2c1a08'],
  ['steampunk', '⚙️ Steampunk', '#1a1a1a', '#f0e2c4'],
  ['bosco', '🌲 Bosco', '#0d1a0d', '#d8f0c8'],
  ['drago', '🐉 Drago', '#1a0808', '#f2d8d8'],
  ['ghiaccio', '❄️ Ghiaccio', '#080e1a', '#d8eaf8'],
  ['avvento', '🕯️ Avvento', '#160f24', '#e6dcf8'],
  ['scuro', '🌑 Scuro', '#000000', '#f2f2f2'],
];
// Colori personalizzati: fondo, testo, accordi.
export let customColors = {};
try { customColors = JSON.parse(localStorage.getItem('canti_custom_colors') ?? '{}'); }
catch { customColors = {}; }
// I selettori colore devono mostrare il colore effettivo del tema quando
// non c'è un personalizzato: altrimenti restano sul vecchio colore e
// risceglierlo non genera nessun evento, quindi non viene salvato.
function syncColorPickers() {
  const cs = getComputedStyle(document.documentElement);
  const effective = {
    bg: customColors.bg ?? cs.getPropertyValue('--bg').trim(),
    text: customColors.text ?? cs.getPropertyValue('--text').trim(),
    chord: customColors.chord ?? cs.getPropertyValue('--accent').trim(),
  };
  for (const [id, key] of [['#color-bg', 'bg'], ['#color-text', 'text'],
                           ['#color-chord', 'chord']]) {
    const input = document.querySelector(id);
    if (input && /^#[0-9a-f]{6}$/i.test(effective[key])) input.value = effective[key];
  }
}
export function setTheme(theme, keepCustom = false) {
  state.theme = theme;
  // Un tema predefinito azzera i colori personalizzati: in memoria,
  // in archivio e nei selettori, o il prossimo salvataggio li resuscita.
  for (const v of ['--bg', '--card', '--text', '--chord']) {
    document.documentElement.style.removeProperty(v);
  }
  if (!keepCustom) {
    for (const k of Object.keys(customColors)) delete customColors[k];
    localStorage.removeItem('canti_custom_colors');
  }
  localStorage.setItem('canti_theme', theme);
  document.documentElement.dataset.theme = theme;
  const bg = getComputedStyle(document.documentElement)
    .getPropertyValue('--bg').trim();
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', bg);
  document.querySelectorAll('.theme-swatch').forEach((el) =>
    el.classList.toggle('active', el.dataset.theme === theme));
  syncColorPickers();
}
const swatches = document.querySelector('#theme-swatches');
// Stile dei riquadri della home: solo aspetto, cambia subito via CSS.
export function setHomeStyle(style) {
  const value = style === 'vetrate' ? 'vetrate' : 'riquadri';
  localStorage.setItem('canti_home_style', value);
  document.documentElement.dataset.home = value;
  document.querySelectorAll('[data-home-style]').forEach((b) => {
    b.classList.toggle('active', b.dataset.homeStyle === value);
    b.setAttribute('aria-pressed', String(b.dataset.homeStyle === value));
  });
}
export function applyCustomColors() {
  const root = document.documentElement.style;
  if (customColors.bg) { root.setProperty('--bg', customColors.bg);
    root.setProperty('--card', customColors.bg); }
  if (customColors.text) root.setProperty('--text', customColors.text);
  if (customColors.chord) root.setProperty('--chord', customColors.chord);
  syncColorPickers();
}
