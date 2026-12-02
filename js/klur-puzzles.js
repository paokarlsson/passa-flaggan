// Kluringarna i Kluriga kartan. Varje sort har en generator som tar en nivå
// 1–5 och ger en färdig uppgift som ren data. Inget här rör DOM.
//
// En uppgift:
//   ask       frågan
//   rule      liten hjälptext under frågan (t.ex. nyckeln till koden)
//   show      det man tittar på: ord, text, delar, följd, skugga …
//   answer    hur man svarar: choice, tiles, shapes, map eller mapset
//   solution  rätt svar som text
//   explain   förklaringen efteråt
//   reveal    extra att visa efteråt (karta, markerad mening …)
import { randInt, pick, shuffle } from './random.js';
import { GATOR, ORDMATTE, GOMDA, MONSTER, INLAND, PART_NAMES, TYPES } from './klur-data.js';
import { inRings, distToRings, insideCrop, partCrop } from './klur-map.js';

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZÅÄÖ';
const VOWELS = 'AEIOUYÅÄÖ';

export const up = (s) => s.toLocaleUpperCase('sv');
export const lettersOf = (s) => up(s).replace(/[^A-ZÅÄÖ]/g, '');

const WHICH = { landskap: 'Vilket landskap', river: 'Vilken älv', lake: 'Vilken sjö' };
const THE = { landskap: 'landskapet', river: 'älven', lake: 'sjön' };
const A = { landskap: 'ett landskap', river: 'en älv', lake: 'en sjö' };
const sv = (a, b) => a.localeCompare(b, 'sv');

// ---------- Världen: allt kluringarna behöver veta om kartan ----------

export function buildWorld(geo) {
  const info = new Map();
  for (const it of geo.items) {
    const letters = lettersOf(it.id);
    const o = { id: it.id, kind: it.kind, letters, len: letters.length, first: letters[0] };
    if (it.kind === 'landskap') {
      o.part = it.part;
      o.neighbors = it.neighbors;
      o.island = it.neighbors.length === 0;
      o.endsLand = letters.endsWith('LAND');
      o.inland = INLAND.includes(it.id);
    }
    info.set(it.id, o);
  }
  const ids = (list) => list.map((it) => it.id);
  const w = {
    geo,
    info,
    names: ids(geo.items),
    landskap: ids(geo.landskap),
    rivers: ids(geo.rivers),
    lakes: ids(geo.lakes),
  };
  // Vatten per landskap. "sure" är det som säkert stämmer (står i datan),
  // "maybe" är allt som över huvud taget nuddar landskapet på kartan.
  // Ledtrådar ges bara om det säkra, men uteslutning görs med det möjliga,
  // så att ingen annan lösning går att försvara.
  w.water = new Map(w.landskap.map((id) => [id, { sure: new Set(), maybe: new Set() }]));
  for (const it of [...geo.rivers, ...geo.lakes]) {
    for (const id of it.kind === 'river' ? it.through : it.in) w.water.get(id).sure.add(it.id);
    const pts = it.rings.flat();
    for (const l of geo.landskap) {
      const [x0, y0, x1, y1] = l.box;
      const hit = pts.some(([x, y]) => x >= x0 - 3 && x <= x1 + 3 && y >= y0 - 3 && y <= y1 + 3 && near(l, [x, y]));
      if (hit) w.water.get(l.id).maybe.add(it.id);
    }
    for (const id of it.kind === 'river' ? it.through : it.in) w.water.get(id).maybe.add(it.id);
  }
  return w;
}

// Ligger punkten i landskapet, eller högst 3 km utanför?
function near(l, [x, y]) {
  if (inRings([x, y], l.rings)) return true;
  for (const [dx, dy] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) {
    if (inRings([x + dx, y + dy], l.rings)) return true;
  }
  return false;
}

// ---------- Hjälpare ----------

function choice(rng, correct, wrong) {
  const options = shuffle(rng, [correct, ...wrong]);
  return { kind: 'choice', options, correct: options.indexOf(correct) };
}

function tiles(rng, name, extra = 0) {
  const need = [...lettersOf(name)];
  const decoys = Array.from({ length: extra }, () => pick(rng, [...'AELNRSTÅÄÖ']));
  let letters = shuffle(rng, [...need, ...decoys]);
  if (letters.join('').startsWith(need.join(''))) letters = letters.reverse();
  return { kind: 'tiles', word: up(name), letters };
}

const common = (a, b) => {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
};
const rev = (s) => [...s].reverse().join('');

// Tre andra namn som liknar det rätta: samma sort, ungefär lika långa och
// gärna med samma början eller slut.
function lookalikes(rng, w, id, { n = 3, pool = w.names, not = [] } = {}) {
  const me = w.info.get(id);
  return pool
    .filter((x) => x !== id && !not.includes(x))
    .map((x) => {
      const o = w.info.get(x);
      let s = Math.abs(o.len - me.len) + rng() * 2;
      if (o.kind !== me.kind) s += 6;
      if (common(o.letters, me.letters) >= 4) s -= 5;
      if (common(rev(o.letters), rev(me.letters)) >= 4) s -= 2;
      if (o.first === me.first) s -= 1;
      return [s, x];
    })
    .sort((p, q) => p[0] - q[0])
    .slice(0, n)
    .map((p) => p[1]);
}

const maxLen = (w, n, pool = w.names) => pool.filter((x) => w.info.get(x).len <= n);

// Väljer ur en handskriven lista: helst rätt nivå (hellre lättare än svårare)
// och helst något som inte redan har visats.
function fromList(rng, list, level, seen, keyOf) {
  const cost = (e) => (e.l <= level ? level - e.l : e.l - level + 0.5) + (seen.has(keyOf(e)) ? 1.5 : 0);
  const best = Math.min(...list.map(cost));
  const e = pick(
    rng,
    list.filter((x) => cost(x) === best),
  );
  seen.add(keyOf(e));
  return e;
}

// Svarsalternativ med tal, i storleksordning.
function numChoice(rng, a, spread) {
  const options = [String(a), ...numberOptions(rng, a, spread)].sort((p, q) => p - q);
  return { kind: 'choice', options, correct: options.indexOf(String(a)) };
}

// ---------- Ordlekar ----------

function baklanges(w, rng, level) {
  const spell = level >= 3;
  const id = pick(rng, maxLen(w, [0, 7, 9, 8, 9, 10][level]));
  const me = w.info.get(id);
  let text = rev(up(id));
  if (level >= 2) text = text.replace(/ /g, '');
  return {
    ask: spell ? `Vänd på ordet och stava ${THE[me.kind]} rätt.` : `${WHICH[me.kind]} står här baklänges?`,
    show: { kind: 'word', text },
    answer: spell ? tiles(rng, id, level >= 5 ? 2 : 0) : choice(rng, id, lookalikes(rng, w, id)),
    solution: id,
    explain: `${text} baklänges blir ${up(id)}.`,
  };
}

const skeleton = (s, gap) => [...up(s)].map((c) => (VOWELS.includes(c) ? gap : c)).join('');

function vokaltjuven(w, rng, level) {
  const gap = level === 3 || level === 5 ? '' : '_';
  const spell = level >= 4;
  const pool = maxLen(w, [0, 7, 13, 13, 9, 10][level]).filter((x) => {
    const sk = skeleton(x, gap);
    return /[A-ZÅÄÖ]/.test(sk) && w.names.every((y) => y === x || skeleton(y, gap) !== sk);
  });
  const id = pick(rng, pool);
  const me = w.info.get(id);
  const text = skeleton(id, gap);
  return {
    ask: spell ? `Vokaltjuven har varit framme. Stava hela ${THE[me.kind]}.` : `Vokalerna är stulna. ${WHICH[me.kind]} är det?`,
    show: { kind: 'word', text },
    answer: spell ? tiles(rng, id) : choice(rng, id, lookalikes(rng, w, id)),
    solution: id,
    explain: `${text} med vokalerna tillbaka blir ${up(id)}.`,
  };
}

function scramble(rng, s) {
  for (let i = 0; i < 20; i++) {
    const t = shuffle(rng, [...s]).join('');
    if (t !== s && common(t, s) < 3) return t;
  }
  return rev(s);
}

function soppa(w, rng, level) {
  const spell = level >= 3;
  const id = pick(rng, maxLen(w, [0, 6, 9, 7, 9, 10][level]));
  const me = w.info.get(id);
  const text = scramble(rng, me.letters);
  return {
    ask: spell ? `Lägg bokstäverna i rätt ordning. Det blir ${A[me.kind]}.` : `Bokstäverna har hamnat huller om buller. ${WHICH[me.kind]} är det?`,
    show: spell ? null : { kind: 'word', text },
    answer: spell ? tiles(rng, id, level >= 5 ? 2 : 0) : choice(rng, id, lookalikes(rng, w, id)),
    solution: id,
    explain: spell ? `Det blev ${up(id)}.` : `${text} blir ${up(id)}.`,
  };
}

function flatan(w, rng, level) {
  const pool = maxLen(w, [0, 7, 7, 9, 8, 10][level]).filter((x) => !x.includes(' '));
  const a = pick(rng, pool);
  const la = w.info.get(a).letters;
  const b = pick(
    rng,
    pool.filter((x) => x !== a && Math.abs(w.info.get(x).len - la.length) <= 2),
  );
  const lb = w.info.get(b).letters;
  // Varje bokstav minns vilket namn den kom från.
  const out = [];
  let i = 0;
  let j = 0;
  while (i < la.length || j < lb.length) {
    let takeA;
    if (i >= la.length) takeA = false;
    else if (j >= lb.length) takeA = true;
    else if (level >= 4) takeA = rng() < (la.length - i) / (la.length - i + lb.length - j);
    else takeA = (i + j) % 2 === 0;
    out.push(takeA ? [la[i++], 0] : [lb[j++], 1]);
  }
  const text = out.map(([c, src]) => (level === 1 && src === 1 ? c.toLocaleLowerCase('sv') : c)).join('');
  const pair = (x, y) => [x, y].sort(sv).join(' + ');
  const a2 = lookalikes(rng, w, a, { n: 1, pool, not: [b] })[0];
  const b2 = lookalikes(rng, w, b, { n: 1, pool, not: [a, a2] })[0];
  return {
    ask:
      level === 1
        ? 'Två namn har flätats ihop, det ena med små bokstäver. Vilka två?'
        : level >= 4
          ? 'Två namn har flätats ihop huller om buller, men bokstäverna står i rätt ordning. Vilka två?'
          : 'Två namn har flätats ihop, varannan bokstav från varje. Vilka två?',
    show: { kind: 'word', text, mixed: true },
    answer: choice(rng, pair(a, b), [pair(a, b2), pair(a2, b), pair(a2, b2)]),
    solution: pair(a, b),
    explain: `${up(a)} och ${up(b)} gömde sig i ${up(text)}.`,
  };
}

function kod(w, rng, level) {
  const id = pick(rng, maxLen(w, [0, 6, 7, 8, 8, 8][level]));
  const me = w.info.get(id);
  const map = (fn, sep = '') =>
    [...up(id)]
      .map((c) => (ALPHA.includes(c) ? fn(ALPHA.indexOf(c)) : sep ? '/' : ' '))
      .join(sep);
  const shift = (k) => map((i) => ALPHA[(i + k + 29) % 29]);
  const [text, rule] = [
    null,
    [shift(1), 'Varje bokstav har bytts mot nästa i alfabetet. A har blivit B.'],
    [shift(-1), 'Varje bokstav har bytts mot den före i alfabetet. B har blivit A.'],
    [shift(2), 'Varje bokstav har hoppat två steg framåt i alfabetet. A har blivit C.'],
    [map((i) => String(i + 1), ' '), 'A = 1, B = 2, C = 3 och så vidare till Ö = 29.'],
    [map((i) => ALPHA[28 - i]), 'Alfabetet är bak och fram. A har blivit Ö, B har blivit Ä.'],
  ][level];
  return {
    ask: `Knäck koden. ${WHICH[me.kind]} är det?`,
    rule,
    show: { kind: 'word', text, small: level === 4 },
    answer: choice(rng, id, lookalikes(rng, w, id)),
    solution: id,
    explain: `${text} betyder ${up(id)}.`,
  };
}

// Var i meningen gömmer sig namnet? Ger [start, slut) i meningens tecken.
export function hiddenSpan(sentence, name) {
  const idx = [];
  let flat = '';
  [...sentence].forEach((c, i) => {
    const u = up(c);
    if (/[A-ZÅÄÖ]/.test(u)) {
      flat += u;
      idx.push(i);
    }
  });
  const at = flat.indexOf(lettersOf(name));
  if (at < 0) return null;
  return [idx[at], idx[at + lettersOf(name).length - 1] + 1];
}

function gomda(w, rng, level, seen) {
  const e = fromList(rng, GOMDA, level, seen, (x) => 'gomda:' + x.a);
  const me = w.info.get(e.a);
  return {
    ask: `${{ landskap: 'Ett landskap', river: 'En älv', lake: 'En sjö' }[me.kind]} gömmer sig i meningen. ${me.kind === 'landskap' ? 'Vilket' : 'Vilken'}?`,
    show: { kind: 'text', text: e.s },
    answer: choice(rng, e.a, lookalikes(rng, w, e.a)),
    solution: e.a,
    explain: 'Namnet smög sig över ordgränserna.',
    reveal: { sentence: e.s, mark: hiddenSpan(e.s, e.a) },
  };
}

function ordmatte(w, rng, level, seen) {
  const e = fromList(rng, ORDMATTE, level, seen, (x) => 'ordmatte:' + x.a);
  const me = w.info.get(e.a);
  const spell = level >= 4 && me.len <= 10;
  return {
    ask: spell ? 'Lös ledtrådarna, lägg ihop och stava svaret.' : 'Lös ledtrådarna och lägg ihop. Vad blir det?',
    show: { kind: 'parts', parts: e.p.map((p) => (Array.isArray(p) ? { clue: p[0] } : { text: p })) },
    answer: spell ? tiles(rng, e.a, 1) : choice(rng, e.a, lookalikes(rng, w, e.a)),
    solution: e.a,
    explain: `${e.p.map((p) => (Array.isArray(p) ? p[1] : p)).join(' + ')} = ${up(e.a)}`,
  };
}

function gator(w, rng, level, seen) {
  const e = fromList(rng, GATOR, level, seen, (x) => 'gator:' + x.q);
  return {
    ask: e.q,
    long: true,
    show: null,
    answer: choice(rng, e.a, e.w),
    solution: e.a,
    explain: e.e,
  };
}

// ---------- Mönster ----------

function numberOptions(rng, a, spread = [1, 2, 3, 4]) {
  const wrong = new Set();
  for (const d of shuffle(rng, spread.flatMap((x) => [x, -x]))) {
    if (a + d > 0 && wrong.size < 3) wrong.add(String(a + d));
  }
  return [...wrong];
}

function numberSeq(rng, level) {
  const run = (n, start, next) => {
    const out = [start];
    while (out.length < n) out.push(next(out[out.length - 1], out.length, out));
    return out;
  };
  const kinds = {
    1: () => {
      const k = randInt(rng, 2, 5);
      return [run(5, randInt(rng, 1, 9), (x) => x + k), `Plus ${k} varje gång.`];
    },
    2: () => {
      if (rng() < 0.5) {
        const k = randInt(rng, 3, 7);
        return [run(5, randInt(rng, 40, 60), (x) => x - k), `Minus ${k} varje gång.`];
      }
      return [run(5, randInt(rng, 1, 3), (x) => x * 2), 'Dubbelt så mycket varje gång.'];
    },
    3: () => {
      if (rng() < 0.5) return [run(6, randInt(rng, 1, 5), (x, i) => x + i), 'Hoppen växer: plus 1, plus 2, plus 3 …'];
      const a = randInt(rng, 1, 3);
      const b = randInt(rng, 5, 9);
      return [run(7, randInt(rng, 1, 5), (x, i) => x + (i % 2 ? a : b)), `Varannan gång plus ${a}, varannan gång plus ${b}.`];
    },
    4: () => {
      const r = rng();
      if (r < 0.34) return [run(6, 1, (x, i) => (i + 1) * (i + 1)), '1 × 1, 2 × 2, 3 × 3 och så vidare.'];
      if (r < 0.67) return [run(7, 1, (x, i, all) => (i < 2 ? 1 : all[i - 1] + all[i - 2])), 'Lägg ihop de två talen före.'];
      return [run(5, randInt(rng, 1, 2), (x) => x * 3), 'Tre gånger så mycket varje gång.'];
    },
    5: () => {
      const r = rng();
      if (r < 0.34) return [[2, 3, 5, 7, 11, 13, 17], 'Primtal: tal som bara går att dela med 1 och sig självt.'];
      if (r < 0.67) return [run(6, 1, (x) => x * 2 + 1), 'Dubbla och lägg till 1.'];
      const k = randInt(rng, 2, 9) * 10;
      return [[1, k, 2, k * 2, 3, k * 3, 4], `Två mönster i ett: 1, 2, 3 … och ${k}, ${k * 2}, ${k * 3} …`];
    },
  };
  const [all, e] = kinds[level]();
  const a = all[all.length - 1];
  const step = Math.max(1, Math.abs(a - all[all.length - 2]));
  const spread = step > 6 ? [1, 2, step, 10] : [1, 2, 3, 4];
  return { items: all.slice(0, -1).map(String), a: String(a), w: numberOptions(rng, a, spread), e };
}

function sen(w, rng, level, seen) {
  const makers = [() => numberSeq(rng, level), () => fromList(rng, MONSTER, level, seen, (x) => 'sen:' + x.items.join(''))];
  let ask = 'Vad kommer sen?';
  if (level >= 2) {
    // Älvarna eller sjöarna i tur och ordning norrifrån.
    makers.push(() => {
      const river = rng() < 0.6;
      const list = river ? w.rivers : w.lakes;
      const i = randInt(rng, 0, list.length - 4);
      ask = `${river ? 'Älvarna' : 'Sjöarna'} står i ordning från norr till söder. Vilken kommer sen?`;
      const rest = list.filter((x, k) => k < i || k > i + 3);
      return {
        items: list.slice(i, i + 3),
        a: list[i + 3],
        w: shuffle(rng, rest).slice(0, 3),
        e: `${list.slice(i, i + 4).join(', ')}. Så ligger de från norr till söder.`,
      };
    });
  }
  if (level >= 3) {
    // Landskapen i bokstavsordning. Fel svar kommer tidigare i alfabetet.
    makers.push(() => {
      const list = [...w.landskap].sort(sv);
      const i = randInt(rng, 3, list.length - 4);
      return {
        items: list.slice(i, i + 3),
        a: list[i + 3],
        w: shuffle(rng, list.slice(0, i)).slice(0, 3),
        e: 'Landskapen står i bokstavsordning.',
      };
    });
  }
  if (level >= 4) {
    // Namnen blir en bokstav längre för varje steg.
    makers.push(() => {
      const byLen = (n) => w.names.filter((x) => w.info.get(x).len === n);
      const n = randInt(rng, 5, 10);
      return {
        items: [0, 1, 2].map((k) => pick(rng, byLen(n + k))),
        a: pick(rng, byLen(n + 3)),
        w: shuffle(
          rng,
          w.names.filter((x) => w.info.get(x).len !== n + 3 && Math.abs(w.info.get(x).len - n - 3) <= 2),
        ).slice(0, 3),
        e: `Namnen blir en bokstav längre varje gång: ${n}, ${n + 1}, ${n + 2} och sedan ${n + 3} bokstäver.`,
      };
    });
  }
  const s = pick(rng, makers)();
  return {
    ask,
    show: { kind: 'seq', items: s.items },
    answer: choice(rng, s.a, s.w),
    solution: s.a,
    explain: s.e,
  };
}

// ---------- Udda fågeln ----------

// Egenskaper som kan göra någon till udda fågel utan att det var meningen.
const FEATURES = [
  (o) => o.kind,
  (o) => o.part ?? '-',
  (o) => (o.kind === 'landskap' ? o.island : '-'),
  (o) => (o.kind === 'landskap' ? o.endsLand : '-'),
  (o) => o.first,
  (o) => o.len,
  (o) => /ÄLV/.test(o.letters),
];

// Finns det en annan egenskap där tre är lika och en fjärde avviker?
function otherOdd(w, items, odd) {
  for (const f of FEATURES) {
    const vals = items.map((x) => f(w.info.get(x)));
    for (const x of items) {
      if (x === odd) continue;
      const mine = f(w.info.get(x));
      const rest = vals.filter((v) => v !== mine);
      if (rest.length === 3 && rest.every((v) => v === rest[0])) return true;
    }
  }
  return false;
}

function udda(w, rng, level) {
  const L = (f) => w.landskap.filter((x) => f(w.info.get(x)));
  const three = (list) => shuffle(rng, list).slice(0, 3);
  const rules = {
    kind: () => {
      const kinds = shuffle(rng, ['landskap', 'river', 'lake']);
      const pool = (k) => (k === 'landskap' ? w.landskap : k === 'river' ? w.rivers : w.lakes);
      const odd = pick(rng, pool(kinds[1]));
      return { rest: three(pool(kinds[0])), odd, e: `${odd} är ${A[kinds[1]]}. De andra är ${{ landskap: 'landskap', river: 'älvar', lake: 'sjöar' }[kinds[0]]}.` };
    },
    // Älvar och sjöar som låter likadant.
    water: () => {
      const river = rng() < 0.5;
      const rest = three(river ? ['Ljungan', 'Ljusnan', 'Dalälven', 'Klarälven', 'Vindelälven'] : ['Siljan', 'Hornavan', 'Mälaren', 'Vänern', 'Vättern', 'Hjälmaren']);
      const odd = pick(rng, river ? ['Siljan', 'Hornavan', 'Mälaren', 'Vänern'] : ['Ljungan', 'Ljusnan']);
      return { rest, odd, e: `${odd} är ${river ? 'en sjö' : 'en älv'}. De andra är ${river ? 'älvar' : 'sjöar'}.` };
    },
    part: () => {
      const [p, q] = shuffle(rng, ['G', 'S', 'N']);
      const odd = pick(rng, L((o) => o.part === q));
      return { rest: three(L((o) => o.part === p)), odd, e: `${odd} ligger i ${PART_NAMES[q]}. De andra ligger i ${PART_NAMES[p]}.` };
    },
    island: () => {
      const odd = pick(rng, L((o) => o.island));
      return { rest: three(L((o) => !o.island && o.endsLand)), odd, e: `${odd} är en ö. De andra sitter ihop med fastlandet.` };
    },
    land: () => {
      const flip = rng() < 0.5;
      const odd = pick(rng, L((o) => o.endsLand === flip && !o.island));
      return {
        rest: three(L((o) => o.endsLand !== flip && !o.island)),
        odd,
        e: flip ? `${odd} slutar på -land. Det gör inte de andra.` : `${odd} slutar inte på -land som de andra.`,
      };
    },
    first: () => {
      const letter = pick(rng, ['V', 'S', 'L', 'H', 'D']);
      const odd = pick(rng, w.names.filter((x) => w.info.get(x).first !== letter));
      return { rest: three(w.names.filter((x) => w.info.get(x).first === letter)), odd, e: `${odd} börjar inte på ${letter}.` };
    },
    lapp: () => {
      const odd = pick(rng, ['Siljan', 'Storsjön', 'Mälaren', 'Hjälmaren']);
      return { rest: ['Torneträsk', 'Stora Lulevatten', 'Hornavan'], odd, e: `${odd} ligger inte i Lappland. Det gör de andra tre.` };
    },
    coast: () => {
      const inland = rng() < 0.5;
      const odd = pick(rng, L((o) => o.inland === inland && !o.island));
      return {
        rest: three(L((o) => o.inland !== inland && !o.island)),
        odd,
        e: inland ? `${odd} har ingen kust mot havet. Det har de andra.` : `${odd} har kust mot havet. Det har inte de andra.`,
      };
    },
    length: () => {
      const n = pick(rng, [7, 8]);
      const odd = pick(rng, w.names.filter((x) => Math.abs(w.info.get(x).len - n) === 1));
      return { rest: three(w.names.filter((x) => w.info.get(x).len === n)), odd, e: `${odd} har ${w.info.get(odd).len} bokstäver. De andra har ${n}.` };
    },
    // Här står regeln i frågan, annars blir det för svårt.
    border: () => {
      const hub = pick(rng, L((o) => o.neighbors.length >= 4));
      const nb = w.info.get(hub).neighbors;
      const near2 = w.landskap.filter((x) => x !== hub && !nb.includes(x) && w.info.get(x).neighbors.some((y) => nb.includes(y)));
      const odd = pick(rng, near2);
      return { rest: three(nb), odd, ask: `Tre av de här gränsar till ${hub}. Vilket gör det inte?`, open: true, e: `${odd} gränsar inte till ${hub}.` };
    },
    mouth: () => {
      const sea = w.geo.rivers.filter((r) => /^(Botten|Kattegatt)/.test(r.mouth));
      const odd = pick(rng, w.geo.rivers.filter((r) => !sea.includes(r)));
      return {
        rest: three(sea.map((r) => r.id)),
        odd: odd.id,
        ask: 'Tre av älvarna rinner ut i havet. Vilken gör inte det?',
        open: true,
        e: `${odd.id} rinner ut i ${odd.mouth.replace(' vid ', ', vid ')}.`,
      };
    },
  };
  const byLevel = [null, ['kind', 'island'], ['water', 'part', 'land'], ['part', 'first', 'lapp', 'land'], ['coast', 'border', 'first', 'length'], ['coast', 'border', 'mouth', 'length']][level];
  for (let tries = 0; tries < 200; tries++) {
    const name = pick(rng, byLevel);
    const r = rules[name]();
    const items = [...r.rest, r.odd];
    if (r.rest.length < 3 || !r.odd || new Set(items).size !== 4) continue;
    if (!r.open && name !== 'kind' && name !== 'water' && otherOdd(w, items, r.odd)) continue;
    return {
      ask: r.ask ?? 'Vilken hör inte hit?',
      show: null,
      answer: choice(rng, r.odd, r.rest),
      solution: r.odd,
      explain: r.e,
    };
  }
  throw new Error('udda: hittade ingen uppgift');
}

// ---------- Bokstavsjakten ----------

function rakna(w, rng, level) {
  const count = (s, c) => [...s].filter((x) => x === c).length;
  if (level === 4 && rng() < 0.6) {
    const id = pick(rng, w.names.filter((x) => w.info.get(x).len % 2 === 1 && w.info.get(x).len >= 7));
    const s = w.info.get(id).letters;
    const mid = (s.length - 1) / 2;
    const wrong = [...new Set([s[mid - 1], s[mid + 1], s[mid - 2], s[mid + 2], 'A', 'E', 'N'])].filter((c) => c !== s[mid]).slice(0, 3);
    return {
      ask: 'Vilken bokstav står precis i mitten?',
      show: { kind: 'words', words: [up(id)] },
      answer: choice(rng, s[mid], wrong),
      solution: s[mid],
      explain: `${s.slice(0, mid)} · ${s[mid]} · ${s.slice(mid + 1)}. Lika många bokstäver på var sida.`,
    };
  }
  if (level === 5 && rng() < 0.5) {
    const vowels = (x) => [...w.info.get(x).letters].filter((c) => VOWELS.includes(c)).length;
    for (let tries = 0; tries < 100; tries++) {
      const four = shuffle(rng, w.names.filter((x) => w.info.get(x).len >= 8 && w.info.get(x).len <= 11)).slice(0, 4);
      const sorted = [...four].sort((p, q) => vowels(q) - vowels(p));
      if (vowels(sorted[0]) === vowels(sorted[1])) continue;
      return {
        ask: 'Vilket namn har flest vokaler?',
        show: null,
        answer: choice(rng, sorted[0], sorted.slice(1)),
        solution: sorted[0],
        explain: `${sorted[0]} har ${vowels(sorted[0])} vokaler. Ingen annan har fler än ${vowels(sorted[1])}.`,
      };
    }
  }
  const n = [0, 1, 2, 3, 4, 5][level];
  for (let tries = 0; tries < 200; tries++) {
    const words = shuffle(rng, level === 1 ? w.names.filter((x) => w.info.get(x).len >= 7) : w.names).slice(0, n);
    const all = words.map((x) => w.info.get(x).letters).join('');
    const letter = pick(rng, [...new Set(all)]);
    const total = count(all, letter);
    if (total < Math.max(2, n)) continue;
    return {
      ask: `Hur många ${letter} hittar du?`,
      show: { kind: 'words', words: words.map(up) },
      answer: numChoice(rng, total, [1, 2, 3]),
      solution: String(total),
      explain:
        n === 1
          ? `${letter} finns ${total} gånger i ${words[0]}.`
          : `${letter} finns ${total} gånger: ${words.map((x) => `${count(w.info.get(x).letters, letter)} i ${x}`).join(', ')}.`,
    };
  }
  throw new Error('rakna: hittade ingen uppgift');
}

// ---------- Detektiven ----------

function detektiven(w, rng, level) {
  const all = w.landskap.map((x) => w.info.get(x));
  for (let tries = 0; tries < 300; tries++) {
    const me = pick(rng, all);
    const wet = w.water.get(me.id);
    const clues = [];
    const add = (rank, minLevel, text, test) => level >= minLevel && clues.push({ rank, text, test });
    add(0, 1, `Jag ligger i ${PART_NAMES[me.part]}.`, (o) => o.part === me.part);
    if (me.island) add(1, 1, 'Jag är en ö.', (o) => o.island);
    for (const x of me.neighbors) add(3, 1, `Jag gränsar till ${x}.`, (o) => o.neighbors.includes(x));
    for (const x of wet.sure) {
      const it = w.geo.byId.get(x);
      const text = it.kind === 'river' ? `${x} rinner genom mig.` : it.in.length > 1 ? `En bit av sjön ${x} ligger hos mig.` : `Sjön ${x} ligger hos mig.`;
      add(3, 1, text, (o) => w.water.get(o.id).maybe.has(x));
    }
    add(1, 2, me.inland ? 'Jag har ingen kust mot havet.' : 'Jag har kust mot havet.', (o) => o.inland === me.inland);
    add(1, 2, me.endsLand ? 'Mitt namn slutar på -land.' : 'Mitt namn slutar inte på -land.', (o) => o.endsLand === me.endsLand);
    add(2, 3, `Mitt namn har ${me.len} bokstäver.`, (o) => o.len === me.len);
    const twoAway = w.landskap.filter((x) => x !== me.id && !me.neighbors.includes(x) && w.info.get(x).neighbors.some((y) => me.neighbors.includes(y)));
    for (const x of shuffle(rng, twoAway).slice(0, 2)) add(2, 3, `Jag gränsar inte till ${x}.`, (o) => !o.neighbors.includes(x));
    if (!me.island) add(2, 4, `Jag har ${me.neighbors.length} grannlandskap.`, (o) => o.neighbors.length === me.neighbors.length);

    // De svåra nivåerna får inga grannar eller vatten serverade.
    const pool = shuffle(rng, level >= 4 ? clues.filter((c) => c.rank < 3) : clues);
    let left = all;
    let chosen = [];
    for (const c of pool) {
      const next = left.filter(c.test);
      if (next.length === left.length) continue;
      chosen.push(c);
      left = next;
      if (left.length === 1 || chosen.length === 4) break;
    }
    if (left.length !== 1) continue;
    // Plocka bort ledtrådar som inte behövs.
    for (const c of [...chosen]) {
      const without = chosen.filter((x) => x !== c);
      if (without.length && all.filter((o) => without.every((x) => x.test(o))).length === 1) chosen = without;
    }
    if (chosen.length < 2) continue;
    chosen.sort((p, q) => p.rank - q.rank);
    const others = all
      .filter((o) => o !== me)
      .map((o) => [chosen.filter((c) => c.test(o)).length + rng(), o.id])
      .sort((p, q) => q[0] - p[0])
      .slice(0, 3)
      .map((p) => p[1]);
    const onMap = level >= 4;
    return {
      ask: onMap ? 'Vilket landskap är jag? Tryck på mig.' : 'Vilket landskap är jag?',
      show: { kind: 'clues', clues: chosen.map((c) => c.text) },
      answer: onMap ? { kind: 'map', pick: 'landskap', target: me.id, map: { plain: true, rivers: false } } : choice(rng, me.id, others),
      solution: me.id,
      explain: `Bara ${me.id} stämmer med alla ledtrådar.`,
      reveal: onMap ? { map: { classes: { [me.id]: 'right' }, labels: [label(w, me.id)], rivers: false, fontSize: textSize(w.geo.view, 19) } } : undefined,
    };
  }
  throw new Error('detektiven: hittade ingen uppgift');
}

// ---------- Kartan ----------

function label(w, id, text = id) {
  const it = w.geo.byId.get(id);
  if (it.kind !== 'landskap') return { id, text, at: it.anchor };
  const far = Math.hypot(it.label[0] - it.center[0], it.label[1] - it.center[1]) > 30;
  const inside = inRings(it.label, it.rings);
  return { id, text, at: it.label, from: far && !inside ? it.center : undefined };
}

// Textstorlek i kartenheter som blir ungefär px bildpunkter hög på en mobil,
// där kartan är runt 360 bildpunkter bred och högst 480 hög.
const textSize = ([, , w, h], px) => px / Math.min(360 / w, 480 / h);

const BIG_LAKES = ['Vänern', 'Vättern', 'Mälaren', 'Siljan', 'Hjälmaren', 'Storsjön'];
const EASY_SHAPES = ['Skåne', 'Gotland', 'Öland', 'Småland', 'Lappland', 'Dalarna', 'Jämtland', 'Värmland', 'Uppland', 'Norrbotten'];

function skuggan(w, rng, level) {
  const pool = level === 1 ? EASY_SHAPES : level >= 3 ? [...w.landskap, ...BIG_LAKES] : w.landskap;
  const id = pick(rng, pool);
  const me = w.info.get(id);
  const same = (me.kind === 'lake' ? BIG_LAKES : w.landskap.filter((x) => level === 1 || w.info.get(x).part === me.part)).filter((x) => x !== id);
  const wrong = shuffle(rng, same).slice(0, 3);
  const turn = () => ({ rot: pick(rng, [45, 90, 135, 180, 225, 270, 315]), flip: rng() < 0.5 });
  if (level === 5) {
    const options = shuffle(rng, [id, ...wrong]).map((x) => ({ id: x, ...turn() }));
    return {
      ask: `Skuggorna har snurrat runt. Vilken är ${id}?`,
      show: null,
      answer: { kind: 'shapes', options, correct: options.findIndex((o) => o.id === id) },
      solution: id,
      explain: `Så här ser ${id} ut på rätt håll.`,
      reveal: { shape: id },
    };
  }
  const rot = level >= 3 ? pick(rng, [90, 180, 270]) : 0;
  const flip = level >= 4;
  return {
    ask:
      level >= 4
        ? `Skuggan är både vriden och spegelvänd. ${WHICH[me.kind]} är det?`
        : level === 3
          ? `Skuggan har snurrat. ${WHICH[me.kind]} är det?`
          : `${WHICH[me.kind]} kastar den här skuggan?`,
    show: { kind: 'shape', id, rot, flip },
    answer: choice(rng, id, wrong),
    solution: id,
    explain: rot || flip ? `Så här ser ${id} ut på rätt håll.` : `Det var ${id}.`,
    reveal: rot || flip ? { shape: id } : undefined,
  };
}

function galna(w, rng, level) {
  const part = pick(rng, ['G', 'S', 'N']);
  const crop = partCrop(w.geo, part);
  const inPart = { landskap: w.geo.landskap.filter((l) => l.part === part) };
  for (const kind of ['river', 'lake']) {
    inPart[kind] = w.geo.items.filter((it) => it.kind === kind && insideCrop(it, crop, 0.02));
  }
  let kind = pick(rng, [null, ['landskap'], ['landskap'], ['landskap', 'lake'], ['lake', 'river', 'landskap'], ['river', 'river', 'lake']][level]);
  if (!inPart[kind].length) kind = 'landskap';
  const target = pick(rng, inPart[kind]).id;
  const rot = level === 3 ? 180 : level >= 4 ? pick(rng, level === 5 ? [90, 180, 270] : [90, 270]) : 0;
  const flip = level === 2 || level === 5;
  const how = [null, 'Hitta rätt på kartan.', 'Kartan är spegelvänd.', 'Kartan är upp och ner.', 'Kartan ligger på sidan.', 'Kartan är både vriden och spegelvänd.'][level];
  const map = { crop, rot, flip, plain: level >= 4 };
  return {
    ask: `${how} Tryck på ${target}.`,
    show: null,
    answer: { kind: 'map', pick: kind, target, map },
    solution: target,
    explain: rot || flip ? `Här ligger ${target} när kartan är på rätt håll.` : `Här ligger ${target}.`,
    reveal: { map: { crop, classes: { [target]: 'right' }, labels: [label(w, target)], fontSize: textSize(crop, 19) } },
  };
}

function felkartan(w, rng, level) {
  const part = pick(rng, ['G', 'S', 'N']);
  const ids = w.landskap.filter((x) => w.info.get(x).part === part);
  const crop = partCrop(w.geo, part);
  const nb = (a, b) => w.info.get(a).neighbors.includes(b);
  let targets;
  for (let tries = 0; tries < 300 && !targets; tries++) {
    const t = shuffle(rng, ids).slice(0, level >= 4 ? 3 : 2);
    if (level === 1 && nb(t[0], t[1])) continue;
    if (level === 3 && !nb(t[0], t[1])) continue;
    if (level === 5 && !(nb(t[0], t[1]) && nb(t[1], t[2]))) continue;
    targets = t;
  }
  targets ??= ids.slice(0, level >= 4 ? 3 : 2);
  // Namnen flyttar ett steg runt bland de utvalda.
  const shown = Object.fromEntries(ids.map((x) => [x, x]));
  targets.forEach((x, i) => (shown[x] = targets[(i + 1) % targets.length]));
  const fills = Object.fromEntries(w.landskap.filter((x) => !ids.includes(x)).map((x) => [x, '#eeeeee']));
  const base = { crop, fills, rivers: false, lakes: false, fontSize: textSize(crop, 14) };
  return {
    ask: targets.length === 2 ? 'Två namn har bytt plats. Tryck på båda landskapen.' : 'Tre namn har hamnat fel. Tryck på alla tre landskapen.',
    show: null,
    answer: { kind: 'mapset', pick: 'landskap', targets, only: ids, map: { ...base, labels: ids.map((x) => label(w, x, shown[x])) } },
    solution: targets.join(', '),
    explain: `${targets.join(targets.length === 2 ? ' och ' : ', ')} hade fått fel namn.`,
    reveal: { map: { ...base, classes: Object.fromEntries(targets.map((x) => [x, 'right'])), labels: ids.map((x) => label(w, x)) } },
  };
}

function zoomen(w, rng, level) {
  const id = pick(rng, level === 1 ? EASY_SHAPES.filter((x) => !w.info.get(x).island) : w.landskap);
  const it = w.geo.byId.get(id);
  const me = w.info.get(id);
  const big = Math.max(it.box[2] - it.box[0], it.box[3] - it.box[1]);
  const [cx, cy] = it.center;
  // Aldrig så nära att bara en enfärgad fläck syns: en bit gräns ska alltid med.
  const size = Math.max(70, big * [0, 1.5, 1.15, 0.85, 0.65, 0.5][level], distToRings(it.center, it.rings) * 2.8);
  const crop = [cx - size / 2, cy - size / 2, size, size];
  const rot = level >= 4 ? pick(rng, [90, 180, 270]) : 0;
  const wrong = [...shuffle(rng, me.neighbors), ...shuffle(rng, w.landskap.filter((x) => x !== id && !me.neighbors.includes(x) && w.info.get(x).part === me.part))].slice(0, 3);
  const wide = Math.min(900, Math.max(480, size * 1.9));
  return {
    ask: rot ? 'Kartan är inzoomad och vriden. I vilket landskap sitter pricken?' : 'Kartan är inzoomad. I vilket landskap sitter pricken?',
    show: { kind: 'map', map: { crop, rot, pin: it.center } },
    answer: choice(rng, id, wrong),
    solution: id,
    explain: `Pricken satt i ${id}.`,
    reveal: {
      zoom: true,
      map: { crop: [cx - wide / 2, cy - wide / 2, wide, wide], pin: it.center, classes: { [id]: 'right' }, labels: [{ id, text: id, at: [cx, cy - wide * 0.11] }], fontSize: wide * 0.075 },
      from: crop,
    },
  };
}

// ---------- Ut ----------

const MAKERS = { baklanges, vokaltjuven, soppa, flatan, kod, gomda, ordmatte, gator, sen, udda, rakna, detektiven, skuggan, galna, felkartan, zoomen };

export const TYPE_IDS = TYPES.map((t) => t.id);

// Sorter där frågan är ett ord eller en rad som tål att vändas på.
export const TWISTABLE = ['baklanges', 'vokaltjuven', 'soppa', 'kod', 'sen', 'rakna'];

export function makePuzzle(world, type, level, rng = Math.random, seen = new Set()) {
  const lv = Math.min(5, Math.max(1, Math.round(level)));
  const p = MAKERS[type](world, rng, lv, seen);
  return { type, level: lv, ...p };
}

// Stämmer svaret? given är ett index (choice, shapes), en sträng (tiles),
// ett id (map) eller en lista av id (mapset).
export function isRight(puzzle, given) {
  const a = puzzle.answer;
  if (a.kind === 'choice' || a.kind === 'shapes') return given === a.correct;
  if (a.kind === 'tiles') return given === lettersOf(a.word);
  if (a.kind === 'map') return given === a.target;
  return Array.isArray(given) && given.length === a.targets.length && a.targets.every((x) => given.includes(x));
}

// ---------- Resan norrut ----------

// En slumpad väg genom grannlandskap från Skåne till Lappland med exakt
// så många stopp som resan har.
export function makeRoute(world, rng = Math.random, stops = 15) {
  const nb = (id) => world.info.get(id).neighbors;
  for (let tries = 0; tries < 500; tries++) {
    const path = ['Skåne'];
    const walk = () => {
      if (path.length === stops) return path[path.length - 1] === 'Lappland';
      for (const next of shuffle(rng, nb(path[path.length - 1]))) {
        if (path.includes(next) || (next === 'Lappland' && path.length !== stops - 1)) continue;
        path.push(next);
        if (walk()) return true;
        path.pop();
      }
      return false;
    };
    if (walk()) return path;
  }
  return ['Skåne', 'Småland', 'Östergötland', 'Södermanland', 'Uppland', 'Västmanland', 'Dalarna', 'Gästrikland', 'Hälsingland', 'Medelpad', 'Härjedalen', 'Jämtland', 'Ångermanland', 'Västerbotten', 'Lappland'];
}
