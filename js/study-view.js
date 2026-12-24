// Skärmarna i pluggläget: valet av ämnen och världsdel, frågorna och pauserna.
// Vilka kort som kommer när bestäms i study.js.
import {
  TOPICS,
  REGIONS,
  WORLD,
  KNOWN_BOX,
  StudyQuestions,
  buildDeck,
  selectCards,
  topicAvailable,
  newSession,
  present,
  grade,
  nextCard,
  extraCard,
  stats,
  nextDue,
  whenText,
} from './study.js';
import { esc, flagImg, categoryLabel, promptHtml, answersHtml, revealHtml } from './view.js';
import { vibrate } from './audio.js';
import { pick } from './random.js';
import * as icon from './icons.js';

const STORAGE_KEY = 'passa-flaggan:plugg';
const ROUND = 20; // kort mellan pauserna
const GUARD_MS = 450; // spärr så att ett dubbeltryck inte hoppar över facit
const RIGHT = ['Rätt!', 'Snyggt!', 'Precis!', 'Helt rätt!'];
const WRONG = ['Inte riktigt.', 'Nja, inte den.', 'Tyvärr, fel.'];

function load() {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    // Ingen lagring tillgänglig, börja från början.
  }
  const topics = Array.isArray(saved?.topics) ? saved.topics.filter((id) => TOPICS.some((t) => t.id === id)) : [];
  return {
    cards: saved?.cards ?? {},
    topics: topics.length ? topics : ['flaggor'],
    region: REGIONS.includes(saved?.region) ? saved.region : WORLD,
  };
}

// render: ritar om hela appen (som i sin tur anropar html() här).
export function createStudy({ countries, audio, flash, render }) {
  const deck = buildDeck(countries);
  const questions = new StudyQuestions(countries);
  const save = load();
  let view = 'start'; // 'start' | 'ask' | 'answer' | 'pause' | 'done'
  let session = null;
  let run = null; // kortet som visas: { card, q, early, right, given, verdict, note, guard }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
    } catch {
      // Fullt eller avstängt: plugga vidare utan att spara.
    }
  }

  const selected = () => selectCards(deck, save.topics, save.region);

  function show(next) {
    view = next;
    render();
    window.scrollTo(0, 0);
  }

  // ---------- Skärmar ----------

  function startHtml() {
    const now = Date.now();
    const rows = TOPICS.map((t) => {
      const available = topicAvailable(t.id, save.region);
      const on = available && save.topics.includes(t.id);
      const s = stats(selectCards(deck, [t.id], save.region), save.cards, now);
      const info = available
        ? `${s.known} av ${s.total} kan du${s.due ? ` · ${s.due} på tur` : ''}`
        : `Bara när du pluggar ${WORLD.toLowerCase()}`;
      return `
        <button type="button" class="study-topic cat-${t.id}" data-topic="${t.id}" aria-pressed="${on}" ${available ? '' : 'disabled'}>
          <span class="study-check" aria-hidden="true">${on ? '✓' : ''}</span>
          <span class="study-name">${t.title}</span>
          <span class="study-bar" aria-hidden="true"><i style="width: ${s.total ? (100 * s.known) / s.total : 0}%"></i></span>
          <span class="study-info">${info}</span>
        </button>`;
    }).join('');
    const all = stats(selected(), save.cards, now);
    const go = all.due ? `Plugga! ${all.due} på tur` : all.fresh ? 'Plugga!' : 'Öva ändå';
    return `
      <section class="screen study-start">
        <button type="button" class="back">← Välj spel</button>
        <header class="logo">
          <h1>Pluggläge</h1>
          <p class="tagline">Svarar du fel kommer kortet snart igen. Kan du det kommer det tillbaka om några dagar, sedan allt mer sällan.</p>
        </header>
        <section class="categories study-regions">
          <p class="section-title">Var i världen?</p>
          <div class="region-grid" role="radiogroup" aria-label="Var i världen?">
            ${REGIONS.map(
              (r) => `<button type="button" class="count region ${r === save.region ? 'on' : ''}" data-region="${r}"
                role="radio" aria-checked="${r === save.region}">${r}</button>`,
            ).join('')}
          </div>
        </section>
        <div class="study-topics" role="group" aria-label="Vad vill du plugga?">${rows}</div>
        <button type="button" class="btn big study-go">${go}</button>
      </section>`;
  }

  function cardHtml() {
    const { q } = run;
    const revealed = view === 'answer';
    const number = session.turn + (revealed ? 0 : 1);
    return `
      <section class="screen question study-card ${revealed ? 'revealed' : ''} cat-${q.category}">
        <header class="topbar">
          <span class="holder"><strong>Kort ${number}</strong> · ${session.right} rätt · ${session.wrong} fel</span>
          <button type="button" class="pause study-quit" aria-label="Sluta plugga">${icon.close()}</button>
        </header>
        <p class="cat-chip cat-${q.category}">${categoryLabel(q.category)}</p>
        <div class="prompt">${promptHtml(q)}</div>
        ${revealed ? resultHtml() : answersHtml(q)}
      </section>`;
  }

  function resultHtml() {
    const { q, right, given, verdict, note } = run;
    const o = q.options[given];
    const chosen = right
      ? ''
      : `<p class="study-given">${
          o.flag ? `Du valde ${flagImg(o.flag, 'flag thumb')} ${esc(o.flag.namn)}` : `Du svarade ${esc(o.text)}`
        }</p>`;
    return `
      <div class="study-result" role="status">
        <p class="study-verdict ${right ? 'right' : 'miss'}">${verdict}</p>
        ${chosen}
        ${revealHtml(q.reveal)}
        <p class="hint">${note}</p>
      </div>
      <button type="button" class="btn big study-next">Nästa</button>`;
  }

  function summaryHtml() {
    const s = stats(selected(), save.cards, Date.now());
    return `
      <p class="sticker lead">${session.right} rätt och ${session.wrong} fel</p>
      <p class="hint">Du kan ${s.known} av ${s.total} kort.</p>`;
  }

  const pauseHtml = () => `
    <section class="screen center study-pause">
      ${icon.cards(130)}
      <p class="chip">Bra kämpat!</p>
      ${summaryHtml()}
      <button type="button" class="btn big study-more">Fortsätt</button>
      <button type="button" class="btn ghost study-stop">Klar för nu</button>
    </section>`;

  function doneHtml() {
    const due = nextDue(selected(), save.cards);
    return `
      <section class="screen center study-done">
        <canvas class="confetti"></canvas>
        <div class="trophy">${icon.trophy(130)}</div>
        <p class="chip">Allt pluggat!</p>
        ${summaryHtml()}
        <p class="hint">Inga fler kort är på tur. Nästa kommer ${whenText(due, Date.now())}.</p>
        <button type="button" class="btn big study-stop">Klar för nu</button>
        <button type="button" class="btn ghost study-extra">Öva ändå</button>
      </section>`;
  }

  // ---------- Korten ----------

  function nextOrStop() {
    const cards = selected();
    let card = nextCard(cards, save.cards, session, Date.now());
    let early = false;
    if (!card && session.extra) {
      card = extraCard(cards, save.cards, session);
      early = true;
    }
    if (!card) {
      show('done');
      return;
    }
    present(session, card);
    run = { card, early, q: questions.make(card) };
    show('ask');
  }

  function answer(given) {
    const { card, q, early } = run;
    const now = Date.now();
    const right = given === q.correctIndex;
    const before = save.cards[card.id];
    const after = grade(before, right, now, session, early);
    save.cards[card.id] = after;
    persist();

    let note = `Kortet kommer tillbaka ${whenText(after.due, now)}.`;
    if (!right) note = 'Kortet kommer snart igen.';
    else if (after.box < KNOWN_BOX) note = 'Kortet kommer en gång till, så att det sitter.';
    else if (early && before.box >= KNOWN_BOX) note = 'Bra repeterat!';
    run = { ...run, given, right, note, verdict: pick(Math.random, right ? RIGHT : WRONG), guard: performance.now() + GUARD_MS };

    if (right) {
      audio.correct();
      vibrate(40);
    } else {
      audio.wrong();
      vibrate([80, 40, 80]);
    }
    flash(right ? 'right' : 'wrong', right ? 'RÄTT!' : 'FEL!');
    show('answer');
  }

  return {
    // Skärmens namn, för bakgrundsfärg och musik.
    screen: () => `study-${view === 'answer' ? (run.right ? 'right' : 'wrong') : view}`,

    html() {
      if (view === 'ask' || view === 'answer') return cardHtml();
      if (view === 'pause') return pauseHtml();
      if (view === 'done') return doneHtml();
      return startHtml();
    },

    click(t) {
      const has = (name) => t.classList.contains(name);
      if (has('region')) {
        save.region = t.dataset.region;
        // Minst ett ämne som går att plugga måste vara valt.
        if (!save.topics.some((id) => topicAvailable(id, save.region))) save.topics = [...save.topics, 'flaggor'];
        persist();
        render();
      } else if (has('study-topic')) {
        const id = t.dataset.topic;
        const topics = save.topics.includes(id) ? save.topics.filter((x) => x !== id) : [...save.topics, id];
        if (!topics.some((x) => topicAvailable(x, save.region))) return;
        save.topics = topics;
        persist();
        render();
      } else if (has('study-go')) {
        session = newSession();
        // Inget på tur och inget nytt: då blir det Öva ändå direkt.
        const s = stats(selected(), save.cards, Date.now());
        session.extra = !s.due && !s.fresh;
        nextOrStop();
      } else if (has('answer') && view === 'ask') {
        answer(Number(t.dataset.i));
      } else if (has('study-next')) {
        if (performance.now() < run.guard) return;
        if (session.turn % ROUND === 0) show('pause');
        else nextOrStop();
      } else if (has('study-more')) {
        nextOrStop();
      } else if (has('study-extra')) {
        session.extra = true;
        nextOrStop();
      } else if (has('study-quit')) {
        show(session.turn ? 'pause' : 'start');
      } else if (has('study-stop')) {
        show('start');
      }
    },

    // Bakåt: från korten till startskärmen. false = redan där, gå till lobbyn.
    back() {
      if (view === 'start') return false;
      view = 'start';
      return true;
    },

    // Hur det går, till kortet i lobbyn.
    tag() {
      const s = stats(deck, save.cards, Date.now());
      if (s.due) return `${s.due} kort på tur`;
      return s.known ? `Du kan ${s.known} kort` : 'För dig själv, i din takt';
    },
  };
}
