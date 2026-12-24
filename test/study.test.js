import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONTINENTS } from '../js/categories.js';
import { clashes } from '../js/questions.js';
import {
  TOPICS,
  REGIONS,
  WORLD,
  AGAIN_AFTER,
  LATER_AFTER,
  MAX_LEARNING,
  KNOWN_BOX,
  StudyQuestions,
  buildDeck,
  selectCards,
  newSession,
  present,
  grade,
  nextCard,
  extraCard,
  stats,
  nextDue,
  whenText,
} from '../js/study.js';

const countries = JSON.parse(readFileSync(new URL('../data/countries.json', import.meta.url)));
const deck = buildDeck(countries);
const byId = new Map(countries.map((c) => [c.id, c]));
const ALL = TOPICS.map((t) => t.id);
const DAY = 864e5;

function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Spelar högst n kort. right(card, i) avgör om svaret blir rätt. Ger korten i ordning.
function play(cards, saved, session, n, right, now = 0, rng = seeded(3)) {
  const shown = [];
  for (let i = 0; i < n; i++) {
    const card = nextCard(cards, saved, session, now, rng);
    if (!card) break;
    present(session, card);
    shown.push(card);
    saved[card.id] = grade(saved[card.id], right(card, i), now, session);
  }
  return shown;
}

// Ett svar på ett enskilt kort.
function answer(rec, right, now, early) {
  const s = newSession();
  present(s, deck[0]);
  return grade(rec, right, now, s, early);
}

// ---------- Korten ----------

test('alla länder har flaggkort, och id:na är unika', () => {
  const ids = new Set(deck.map((c) => c.id));
  assert.equal(ids.size, deck.length);
  for (const c of countries) for (const kind of ['flagga', 'namn']) assert.ok(ids.has(`${kind}:${c.id}`));
  assert.ok(!ids.has('stad:il'), 'omstridda huvudstäder är inte med');
  assert.ok(!ids.has('del:ru'), 'länder i två världsdelar är inte med');
});

test('varje kort ger en fråga med ett rätt svar och olika alternativ', () => {
  const questions = new StudyQuestions(countries, seeded(1));
  for (let round = 0; round < 5; round++) {
    for (const card of deck) {
      const q = questions.make(card);
      const keys = q.options.map((o) => o.text ?? o.flag.id);
      assert.equal(new Set(keys).size, keys.length, `${card.id}: ${keys}`);
      assert.equal(keys.length, card.kind === 'del' ? 6 : 4, card.id);
      const a = byId.get(card.item);
      const correct = { flagga: a.namn, namn: a.id, stad: a.huvudstad, land: a.namn, del: a.kontinent, form: a.namn };
      assert.equal(keys[q.correctIndex], correct[card.kind], card.id);
      for (const other of a.ovrigaHuvudstader) assert.ok(!keys.includes(other), `${card.id}: ${other}`);
    }
  }
});

test('identiska flaggor är aldrig alternativ i samma fråga', () => {
  const questions = new StudyQuestions(countries, seeded(2));
  for (let round = 0; round < 10; round++) {
    for (const card of deck.filter((c) => c.topic === 'flaggor')) {
      const q = questions.make(card);
      const ids = q.options.map((o) => o.flag?.id ?? countries.find((c) => c.namn === o.text).id);
      for (const x of ids) for (const y of ids) assert.ok(!clashes(x, y), `${card.id}: ${x} och ${y}`);
    }
  }
});

test('valet av världsdel ger bara kort därifrån, och inga världsdelskort', () => {
  for (const region of CONTINENTS) {
    const cards = selectCards(deck, ALL, region);
    assert.ok(cards.length > 0, region);
    assert.ok(cards.every((c) => byId.get(c.item).kontinent === region && c.topic !== 'varldsdel'));
    for (const t of ALL.filter((id) => id !== 'varldsdel')) assert.ok(cards.some((c) => c.topic === t), `${region} ${t}`);
  }
  assert.equal(selectCards(deck, ALL, WORLD).length, deck.length);
  assert.deepEqual(REGIONS, [WORLD, ...CONTINENTS]);
});

// ---------- Schemat ----------

test('nya kort börjar med de mest kända länderna', () => {
  const shown = play(selectCards(deck, ['flaggor'], WORLD), {}, newSession(), 60, () => true);
  assert.ok(shown.every((c) => c.kand === 1));
});

test('ett kort man missar kommer igen efter tre andra kort', () => {
  const shown = play(deck, {}, newSession(), 12, (_, i) => i > 0);
  assert.equal(shown.indexOf(shown[0], 1), AGAIN_AFTER + 1);
});

test('ett nytt kort kommer en gång till samma omgång, sedan i morgon', () => {
  const cards = selectCards(deck, ['siluett'], 'Sydamerika');
  const saved = {};
  const shown = play(cards, saved, newSession(), 100, () => true);
  assert.equal(shown.length, 2 * cards.length);
  assert.equal(shown.indexOf(shown[0], 1), LATER_AFTER + 1);
  assert.equal(nextCard(cards, saved, newSession(), 0), null);
  assert.ok(nextCard(cards, saved, newSession(), DAY));
  assert.deepEqual(stats(cards, saved, 0), { total: 12, known: 12, due: 0, fresh: 0 });
});

test('omgången tar inte slut förrän det sista kortet sitter', () => {
  const cards = selectCards(deck, ['siluett'], 'Oceanien');
  const saved = {};
  const missed = cards[0].id;
  let misses = 0;
  play(cards, saved, newSession(), 100, (c) => c.id !== missed || ++misses > 6);
  assert.ok(cards.every((c) => saved[c.id].box === KNOWN_BOX));
});

test('högst fem kort lärs in samtidigt, och kort om samma land kommer inte tätt som nya', () => {
  const saved = {};
  const session = newSession();
  const rng = seeded(9);
  const shown = [];
  for (let i = 0; i < 300; i++) {
    const learning = Object.values(saved).filter((r) => r.box < KNOWN_BOX).length;
    const [card] = play(deck, saved, session, 1, () => rng() < 0.6, 0, rng);
    if (!shown.includes(card)) {
      assert.ok(learning < MAX_LEARNING);
      assert.ok(!shown.slice(-6).some((c) => c.item === card.item), card.id);
    }
    assert.notEqual(card, shown.at(-1));
    shown.push(card);
  }
});

test('rätt svar ger allt längre tid till nästa gång, fel svar börjar om', () => {
  let r;
  let now = 0;
  const gaps = [];
  for (let i = 0; i < 7; i++) {
    r = answer(r, true, now);
    gaps.push(Math.round((r.due - now) / DAY));
    now = r.due;
  }
  assert.deepEqual(gaps, [0, 1, 3, 7, 16, 35, 35]);
  assert.equal(answer(r, false, now).box, 0);
});

test('Öva ändå går igenom alla kort, de svagaste först, utan att flytta upp dem', () => {
  const r = { box: 3, due: 5 * DAY, right: 2, wrong: 0 };
  assert.equal(answer(r, true, 0, true).box, 3);
  assert.equal(answer(r, false, 0, true).box, 0);

  const cards = selectCards(deck, ['siluett'], 'Sydamerika');
  const saved = Object.fromEntries(cards.map((c, i) => [c.id, { ...r, box: i === 7 ? 2 : 3 }]));
  const session = newSession();
  const shown = cards.map(() => {
    const card = extraCard(cards, saved, session);
    present(session, card);
    saved[card.id] = grade(saved[card.id], true, 0, session, true);
    return card;
  });
  assert.equal(shown[0], cards[7]);
  assert.equal(new Set(shown).size, cards.length);
});

test('när nästa kort kommer', () => {
  const [a, b] = deck;
  assert.equal(nextDue([a, b], {}), null);
  assert.equal(nextDue([a, b], { [a.id]: { box: 3, due: 2 * DAY }, [b.id]: { box: 2, due: DAY } }), DAY);
  assert.equal(whenText(0, 0), 'nu');
  assert.equal(whenText(3 * 3600e3, 0), 'om 3 timmar');
  assert.equal(whenText(16 * 3600e3 - 5000, 0), 'i morgon');
  assert.equal(whenText(7 * DAY, 0), 'om 7 dagar');
});
