// 🕯️ Calendario liturgico (rito romano, Italia), parti della Messa e
// canti suggeriti. Tutto calcolato sul telefono.

const DAY = 864e5;
const utc = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
const plus = (date, n) => new Date(date.getTime() + n * DAY);
const same = (a, b) => a.getTime() === b.getTime();
export const isoDate = (date) => date.toISOString().slice(0, 10);

export function easter(y) {
  const a = y % 19; const b = Math.floor(y / 100); const c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4)
    - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return utc(y, Math.floor(n / 31), (n % 31) + 1);
}
// Prima domenica di Avvento: la quarta domenica prima di Natale.
function advent(y) {
  const xmas = utc(y, 12, 25);
  return plus(xmas, -(xmas.getUTCDay() || 7) - 21);
}

export function liturgicalDay(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = utc(y, m, d);
  const sunday = date.getUTCDay() === 0;
  const adv = advent(y);
  const year = date >= adv ? y + 1 : y;
  const cycle = 'CAB'[year % 3];
  const pa = easter(y);
  const ash = plus(pa, -46);
  const pentecost = plus(pa, 49);
  // Battesimo del Signore: la domenica dopo l'Epifania.
  const epiphany = utc(y, 1, 6);
  const baptism = plus(epiphany, 7 - epiphany.getUTCDay());
  const king = plus(advent(y), -7);
  const diff = (from) => Math.round((date - from) / DAY);
  const week = (from) => Math.floor(diff(from) / 7) + 1;
  let season = 'Ordinario';
  if (date >= utc(y, 12, 25) || date <= baptism) season = 'Natale';
  else if (date >= adv) season = 'Avvento';
  else if (date >= ash && date < pa) season = 'Quaresima';
  else if (date >= pa && date <= pentecost) season = 'Pasqua';

  let name = '';
  let feast = false; // ha il Gloria anche in Avvento o Quaresima
  let marian = false;
  const on = (mm, dd) => m === mm && d === dd;
  if (on(12, 25)) name = 'Natale del Signore';
  else if (on(1, 1)) { name = 'Maria Santissima Madre di Dio'; marian = true; }
  else if (on(1, 6)) name = 'Epifania del Signore';
  else if (same(date, baptism)) name = 'Battesimo del Signore';
  else if (season === 'Natale' && m === 12 && (sunday ? d > 25
    : d === 30 && utc(y, 12, 25).getUTCDay() === 0)) name = 'Santa Famiglia';
  else if (on(8, 15)) { name = 'Assunzione di Maria'; marian = true; }
  else if (on(11, 1)) name = 'Tutti i Santi';
  else if (on(12, 8)) { name = 'Immacolata Concezione'; marian = true; feast = true; }
  else if (same(date, ash)) name = 'Mercoledì delle Ceneri';
  else if (same(date, plus(pa, -7))) name = 'Domenica delle Palme';
  else if (same(date, pa)) name = 'Pasqua di Risurrezione';
  else if (same(date, plus(pa, 42))) name = 'Ascensione del Signore';
  else if (same(date, pentecost)) name = 'Pentecoste';
  else if (same(date, plus(pa, 56))) name = 'Santissima Trinità';
  else if (same(date, plus(pa, 63))) name = 'Corpus Domini';
  else if (same(date, king)) name = 'Cristo Re';
  else if (on(2, 2)) name = 'Presentazione del Signore';
  else if (on(6, 24)) name = 'Natività di san Giovanni Battista';
  else if (on(6, 29)) name = 'Santi Pietro e Paolo';
  else if (on(8, 6)) name = 'Trasfigurazione del Signore';
  else if (on(9, 14)) name = 'Esaltazione della santa Croce';
  else if (on(11, 2)) name = 'Commemorazione dei defunti';
  else if (on(11, 9)) name = 'Dedicazione della Basilica Lateranense';
  else if (sunday) {
    if (season === 'Avvento') name = `${week(adv)}ª domenica di Avvento`;
    else if (season === 'Quaresima') name = `${week(plus(ash, 4))}ª domenica di Quaresima`;
    else if (season === 'Pasqua') name = `${week(pa)}ª domenica di Pasqua`;
    else if (season === 'Natale') name = 'Domenica del tempo di Natale';
    else {
      const n = date < ash ? week(baptism) : 34 - Math.round((king - date) / (7 * DAY));
      name = `${n}ª domenica del Tempo Ordinario`;
    }
  } else name = season === 'Ordinario' ? 'Tempo Ordinario' : `Tempo di ${season}`;
  // Colore dei paramenti.
  let color = { Avvento: 'viola', Quaresima: 'viola', Natale: 'bianco',
    Pasqua: 'bianco', Ordinario: 'verde' }[season];
  if (/Palme|Pentecoste|Pietro e Paolo|santa Croce/.test(name)) color = 'rosso';
  else if (/defunti|Ceneri/.test(name)) color = 'viola';
  else if (/^3ª domenica di Avvento|^4ª domenica di Quaresima/.test(name)) color = 'rosa';
  else if (marian || /Trinità|Corpus|Cristo Re|Tutti i Santi|Presentazione|Battista|Trasfigurazione|Lateranense/.test(name)) color = 'bianco';
  return { iso, cycle, season, name, marian, color,
    feast: feast || on(3, 19) || on(3, 25), sunday };
}

// La prossima celebrazione da preparare: oggi se è domenica o festa.
export function nextCelebration(todayIso) {
  const [y, m, d] = todayIso.split('-').map(Number);
  for (let i = 0; i < 7; i++) {
    const iso = isoDate(plus(utc(y, m, d), i));
    const day = liturgicalDay(iso);
    if (day.sunday || !/^(Tempo |Mercoledì)/.test(day.name)) return iso;
  }
  return todayIso;
}

export const PARTS = ['Ingresso', 'Atto penitenziale', 'Gloria', 'Acclamazione al Vangelo',
  'Offertorio', 'Santo', 'Mistero della fede', 'Scambio della pace', 'Agnello di Dio', 'Comunione', 'Finale'];
export function partsFor(day) {
  const lent = day.season === 'Quaresima';
  const noGloria = (lent || day.season === 'Avvento') && !day.feast;
  return PARTS.filter((p) => !(p === 'Gloria' && noGloria)).map((part) => ({ part,
    label: part === 'Acclamazione al Vangelo' ? (lent ? 'Canto al Vangelo' : 'Alleluia') : part }));
}

const plain = (t) => String(t ?? '').replace(/\[[^\]]*\]/g, '').toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]+/g, ' ');
const SIGNS = {
  Natale: /\b(natale|betlemme|presepe|mangiatoia|gesu bambino|e nato|astro del ciel)\b/,
  Avvento: /\b(maranatha|avvento|vieni signore|vieni gesu|preparate|germoglio|attesa|vegliate)\b/,
  Quaresima: /\b(deserto|cenere|convertici|conversione|perdonami|perdono|croce|pieta di me)\b/,
  Pasqua: /\b(e risorto|risusciti|risuscitato|risurrezione|resurrezione|pasqua|sepolcro)\b/,
};
const STOP = new Set(('quando quello quella questo questa perche allora disse dissero loro nostro '
  + 'nostra vostro vostra signore cristo sempre tutto tutti tutta tutte come dopo prima anche '
  + 'ancora mentre presso verso sopra sotto senza dalla dalle della delle nella nelle sulla '
  + 'sono siamo siete essere stato erano aveva avevano avete fatto fare detto vangelo lettura '
  + 'parola fratelli tempo giorno ascolta offre cosa quale quali molto parole andarono venne vennero').split(' '));
const stems = (t) => new Map(plain(t).split(' ')
  .filter((w) => w.length > 4 && !STOP.has(w)).map((w) => [w.slice(0, 5), w]));

// Punteggio di un canto per una parte della Messa; null = fuori posto.
export function rank(songs, { day, part, readings, favorites, lastUsed, tempoOf, cats }) {
  const words = stems(readings);
  const index = songs.map((s) => ({ s, text: plain(`${s.title} ${s.body}`) }));
  // Le parole che stanno in pochi canti pesano di più.
  const weight = new Map([...words.keys()].map((k) => {
    const n = index.filter((x) => x.text.includes(` ${k}`)).length;
    return [k, n ? Math.log(1 + index.length / n) : 0];
  }));
  const out = [];
  for (const { s, text } of index) {
    const list = cats(s);
    if (!list.includes(part)) continue;
    const head = plain(`${s.title} ${s.category}`);
    const tagged = tempoOf(s);
    const marks = Object.keys(SIGNS).filter((k) => SIGNS[k].test(text));
    const is = (k) => tagged === k || SIGNS[k].test(head);
    // Fuori tempo: Natale e Pasqua lontano dal loro periodo.
    if (day.season !== 'Natale' && (is('Natale') || marks.includes('Natale'))) continue;
    if (day.season !== 'Avvento' && tagged === 'Avvento') continue;
    if (day.season !== 'Quaresima' && tagged === 'Quaresima') continue;
    if (['Avvento', 'Quaresima'].includes(day.season) && (is('Pasqua') || tagged === 'Natale')) continue;
    if (day.season === 'Quaresima' && /\ballelu/.test(text)) continue;
    let score = 0;
    const why = [];
    if (tagged === day.season || String(s.category).includes(day.season)) {
      score += 6; why.push(`tempo di ${day.season}`);
    } else if (marks.includes(day.season)) { score += 3; why.push(`richiama ${day.season}`); }
    if (day.marian && list.includes('Canti a Maria')) { score += 5; why.push('mariano'); }
    const hits = [...words.keys()].filter((k) => text.includes(` ${k}`))
      .sort((a, b) => weight.get(b) - weight.get(a));
    if (hits.length) {
      score += Math.min(8, hits.reduce((t, k) => t + weight.get(k), 0) / 2);
      why.push(`letture: ${hits.slice(0, 3).map((k) => words.get(k)).join(', ')}`);
    }
    if (favorites.has(s.id)) { score += 4; why.push('⭐'); }
    const used = lastUsed.get(s.id);
    if (used) { score -= 3; why.push(`già cantato il ${used}`); }
    // A parità di punti cambiano di domenica in domenica.
    let mix = 0;
    for (const c of `${day.iso}${s.id}`) mix = (Math.imul(mix, 31) + c.charCodeAt(0)) >>> 0;
    out.push({ song: s, score, why: why.join(' · '), mix });
  }
  return out.sort((a, b) => b.score - a.score || a.mix - b.mix);
}
