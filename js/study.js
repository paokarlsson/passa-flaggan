// Pluggläget: korten, frågorna och schemat som bestämmer när ett kort kommer
// tillbaka. Samma upplägg som Pluggkorten i Kluriga kartan. Inget här rör DOM,
// så allt går att testa i Node.
//
// Varje kort har ett fast id, till exempel "flagga:se" eller "stad:fr". Själva
// frågan byggs på nytt varje gång kortet visas, så att felsvaren och deras
// ordning varierar. Frågorna har samma format som i categories.js.
import { CONTINENTS, byNearness } from './categories.js';
import { QuestionSource, clashes, flagDistance } from './questions.js';
import { pick, shuffle } from './random.js';

// Ämnena heter som kategorierna, så att de får samma färger.
export const TOPICS = [
  { id: 'flaggor', title: 'Flaggor', kinds: ['flagga', 'namn'], has: () => true },
  { id: 'huvudstad', title: 'Huvudstäder', kinds: ['stad', 'land'], has: (c) => c.huvudstadFelsvar !== null },
  { id: 'varldsdel', title: 'Världsdelar', kinds: ['del'], has: (c) => !c.tvaVarldsdelar },
  { id: 'siluett', title: 'Siluetter', kinds: ['form'], has: (c) => c.siluett },
];

export const WORLD = 'Hela världen';
export const REGIONS = [WORLD, ...CONTINENTS];

// Alla kort. item är landet som kortet handlar om. Två kort om samma land visas
// inte tätt efter varandra som nya, för då kan det ena ge bort det andra.
export function buildDeck(countries) {
  return TOPICS.flatMap((t) =>
    countries
      .filter(t.has)
      .flatMap((c) =>
        t.kinds.map((kind) => ({ id: `${kind}:${c.id}`, topic: t.id, kind, item: c.id, kand: c.kand, region: c.kontinent })),
      ),
  );
}

// I en enda världsdel är svaret på världsdelsfrågorna alltid detsamma.
export const topicAvailable = (topic, region) => topic !== 'varldsdel' || region === WORLD;

export const selectCards = (deck, topics, region) =>
  deck.filter(
    (c) => topics.includes(c.topic) && topicAvailable(c.topic, region) && (region === WORLD || c.region === region),
  );

// ---------- Frågorna ----------

const WRONG = 3; // felsvar per fråga
const NEAREST = 8; // felsvaren lottas bland så här många av de mest lika

export class StudyQuestions {
  constructor(countries, rng = Math.random) {
    this.rng = rng;
    this.countries = countries;
    this.byId = new Map(countries.map((c) => [c.id, c]));
    this.flags = new QuestionSource(countries, rng);
  }

  make(card) {
    const a = this.byId.get(card.item);
    return { category: card.topic, kind: card.kind, answer: a, ...this[card.kind](a) };
  }

  // Länder som får vara felsvar: inte mycket mer okända än rätt svar, för då avslöjar de sig.
  others(a) {
    return this.countries.filter((c) => c !== a && c.kand <= Math.max(3, a.kand + 1));
  }

  // De länder som har lägst poäng, lottade bland de närmaste.
  closest(list, score) {
    const sorted = list.map((c) => [c, score(c)]).sort((x, y) => x[1] - y[1]);
    return shuffle(this.rng, sorted.slice(0, NEAREST).map(([c]) => c)).slice(0, WRONG);
  }

  options(correct, wrong, toOption) {
    const all = shuffle(this.rng, [correct, ...wrong]);
    return { options: all.map(toOption), correctIndex: all.indexOf(correct) };
  }

  // Flaggor som liknar, helst från samma världsdel. Identiska flaggor är aldrig med tillsammans.
  similarFlags(a) {
    const score = (c) =>
      flagDistance(a, c) - (a.liknar.includes(c.id) ? 60 : 0) - (c.kontinent === a.kontinent ? 40 : 0);
    const pool = this.others(a).filter((c) => !clashes(a.id, c.id));
    const unique = pool.filter((c) => !pool.some((o) => clashes(o.id, c.id) && o.id < c.id));
    return this.closest(unique, score);
  }

  flagga(a) {
    return {
      ask: null,
      subject: { flag: a },
      after: 'Vilket land?',
      optionStyle: 'text',
      ...this.options(a, this.similarFlags(a), (c) => ({ text: c.namn })),
      reveal: { label: 'Flaggan tillhör', name: a.namn, flag: a },
    };
  }

  namn(a) {
    return {
      ask: 'Vilken flagga har',
      subject: { text: `${a.namn}?` },
      after: null,
      optionStyle: 'flag',
      ...this.options(a, this.similarFlags(a), (c) => ({ flag: c })),
      reveal: { label: 'Rätt flagga för', name: a.namn, flag: a },
    };
  }

  // Ett par av datans lömska felsvar (största staden, tidigare huvudstad) och
  // sedan huvudstäder i närheten.
  stad(a) {
    const taken = new Set([a.huvudstad, ...a.ovrigaHuvudstader]);
    const wrong = [];
    const near = byNearness(this.rng, a, this.others(a), this.byId).map((c) => c.huvudstad);
    for (const city of [...shuffle(this.rng, a.huvudstadFelsvar).slice(0, 2), ...near]) {
      if (wrong.length === WRONG) break;
      if (!taken.has(city)) wrong.push(city), taken.add(city);
    }
    return {
      ask: 'Vad heter huvudstaden i',
      subject: { text: `${a.namn}?` },
      after: null,
      optionStyle: 'text',
      ...this.options(a.huvudstad, wrong, (text) => ({ text })),
      reveal: { label: `Huvudstaden i ${a.namn} är`, name: a.huvudstad, flag: a },
    };
  }

  land(a) {
    const near = byNearness(this.rng, a, this.others(a), this.byId).slice(0, NEAREST);
    return {
      ask: null,
      subject: { text: a.huvudstad, pin: true },
      after: 'är huvudstad i…',
      optionStyle: 'text',
      ...this.options(a, shuffle(this.rng, near).slice(0, WRONG), (c) => ({ text: c.namn })),
      reveal: { label: `${a.huvudstad} är huvudstad i`, name: a.namn, flag: a },
    };
  }

  // Alla världsdelar, alltid i samma ordning.
  del(a) {
    return {
      ask: 'I vilken världsdel ligger',
      subject: { text: `${a.namn}?`, flag: a, small: true },
      after: null,
      optionStyle: 'text',
      options: CONTINENTS.map((text) => ({ text })),
      correctIndex: CONTINENTS.indexOf(a.kontinent),
      reveal: { label: `${a.namn} ligger i`, name: a.kontinent, flag: a },
    };
  }

  form(a) {
    const shape = (c) => c.form.reduce((s, v, i) => s + Math.abs(v - a.form[i]), 0) / a.form.length;
    const score = (c) => shape(c) - (a.grannar.includes(c.id) ? 15 : 0) - (c.kontinent === a.kontinent ? 10 : 0);
    return {
      ask: null,
      subject: { silhouette: a },
      after: 'Vilket land har formen?',
      optionStyle: 'text',
      ...this.options(a, this.closest(this.others(a).filter((c) => c.siluett), score), (c) => ({ text: c.namn })),
      reveal: { label: 'Formen är', name: a.namn, silhouette: a },
    };
  }
}

// ---------- Schemat ----------
//
// Varje kort ligger i en låda, box 0–6. Box 0 och 1 är kort man håller på att
// lära sig: de kommer igen i samma omgång, efter några andra kort. Från box 2
// kommer kortet tillbaka efter allt fler dagar.
//
//   Fel svar                box 0, kortet kommer igen efter 3 andra kort.
//   Rätt i box 0            box 1, en gång till efter 4 andra kort.
//   Rätt i box 1 eller mer  en låda upp och tillbaka om DAYS[box] dagar.

export const DAYS = [0, 0, 1, 3, 7, 16, 35];
export const AGAIN_AFTER = 3;
export const LATER_AFTER = 4;
export const MAX_LEARNING = 5; // så många kort åt gången lär man sig innan nya släpps in
export const KNOWN_BOX = 2; // från den här lådan räknas kortet som kunnat
const MAX_BOX = DAYS.length - 1;
const DAY = 864e5;
// Ett kort som ska komma om en dag ska gå att ta redan på morgonen, även om
// man pluggade på kvällen.
const EARLY = 8 * 3600e3;

export const newSession = () => ({ turn: 0, wait: new Map(), recent: [], right: 0, wrong: 0, extra: false });

// Kortet visas nu.
export function present(session, card) {
  session.recent = [...session.recent.slice(-9), card];
}

// Ett svar på kortet som visas. rec är kortets sparade läge, eller undefined
// för ett nytt kort. Ger det nya läget och ändrar omgångens väntelista.
// early: kortet var inte på tur (Öva ändå). Då flyttar ett rätt svar inte upp
// det, men ett fel svar gör att det börjar om.
export function grade(rec, right, now, session, early = false) {
  const r = { box: 0, due: 0, right: 0, wrong: 0, ...rec };
  const id = session.recent.at(-1).id;
  session.turn++;
  if (!right) {
    session.wrong++;
    session.wait.set(id, session.turn + AGAIN_AFTER);
    return { ...r, box: 0, due: now, wrong: r.wrong + 1 };
  }
  session.right++;
  if (early && r.box >= KNOWN_BOX) return { ...r, right: r.right + 1 };
  const box = Math.min(MAX_BOX, r.box + 1);
  if (box < KNOWN_BOX) session.wait.set(id, session.turn + LATER_AFTER);
  else session.wait.delete(id);
  return { ...r, box, due: DAYS[box] ? now + DAYS[box] * DAY - EARLY : now, right: r.right + 1 };
}

// Nästa kort ur de valda korten, eller null när inget är på tur. saved är de
// sparade lägena.
//   1. Kort man håller på att lära sig, som har väntat färdigt.
//   2. Kort som ska repeteras i dag, det som har väntat längst först.
//   3. Ett nytt kort, om man inte redan lär sig MAX_LEARNING kort.
//   4. Ett kort som håller på att läras in, fast det inte har väntat färdigt.
//   5. Ett nytt kort ändå.
//   6. Samma kort igen, om det är det enda som återstår.
export function nextCard(cards, saved, session, now, rng = Math.random) {
  const last = session.recent.at(-1)?.id;
  const close = new Set(session.recent.slice(-6).map((c) => c.item));
  const waitOf = (c) => session.wait.get(c.id) ?? -1;
  const allLearning = cards.filter((c) => saved[c.id]?.box < KNOWN_BOX);
  const learning = allLearning.filter((c) => c.id !== last).sort((a, b) => waitOf(a) - waitOf(b));
  if (learning.length && waitOf(learning[0]) <= session.turn) return learning[0];
  const due = cards
    .filter((c) => saved[c.id]?.box >= KNOWN_BOX && saved[c.id].due <= now)
    .sort((a, b) => saved[a.id].due - saved[b.id].due);
  if (due.length) return due[0];
  const fresh = cards.filter((c) => !saved[c.id]);
  const spaced = fresh.filter((c) => !close.has(c.item));
  if (allLearning.length < MAX_LEARNING && spaced.length) return pickKnown(rng, spaced);
  if (learning.length) return learning[0];
  if (fresh.length) return pickKnown(rng, spaced.length ? spaced : fresh);
  return allLearning[0] ?? null;
}

// Nya kort tas från de mest kända länderna först.
function pickKnown(rng, list) {
  const first = Math.min(...list.map((c) => c.kand));
  return pick(rng, list.filter((c) => c.kand === first));
}

// Öva ändå: när inget är på tur tas de svagaste korten först, och bland dem det
// som snart ska komma. Kort som redan har övats i omgången kommer sist.
export function extraCard(cards, saved, session) {
  const last = session.recent.at(-1)?.id;
  const seen = cards.filter((c) => saved[c.id]);
  const other = seen.filter((c) => c.id !== last);
  const shown = (c) => session.shown?.get(c.id) ?? 0;
  const card =
    (other.length ? other : seen).sort(
      (a, b) => shown(a) - shown(b) || saved[a.id].box - saved[b.id].box || saved[a.id].due - saved[b.id].due,
    )[0] ?? null;
  if (card) (session.shown ??= new Map()).set(card.id, shown(card) + 1);
  return card;
}

// Hur det går: antal kort, hur många man kan, hur många som är på tur nu och
// hur många som är nya.
export function stats(cards, saved, now) {
  let known = 0;
  let due = 0;
  let fresh = 0;
  for (const c of cards) {
    const r = saved[c.id];
    if (!r) fresh++;
    else if (r.box < KNOWN_BOX || r.due <= now) due++;
    if (r?.box >= KNOWN_BOX) known++;
  }
  return { total: cards.length, known, due, fresh };
}

// När nästa av de redan övade korten blir på tur, eller null om inga finns.
export function nextDue(cards, saved) {
  const times = cards.filter((c) => saved[c.id]).map((c) => saved[c.id].due);
  return times.length ? Math.min(...times) : null;
}

// "om 3 timmar", "i morgon" …
export function whenText(due, now) {
  const h = (due - now) / 3600e3;
  if (h <= 0) return 'nu';
  if (h < 1) {
    const min = Math.max(1, Math.round(h * 60));
    return `om ${min} ${min === 1 ? 'minut' : 'minuter'}`;
  }
  if (h < 15) return `om ${Math.round(h)} ${Math.round(h) === 1 ? 'timme' : 'timmar'}`;
  const d = Math.round(h / 24);
  return d <= 1 ? 'i morgon' : `om ${d} dagar`;
}
