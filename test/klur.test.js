import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGeo, parsePath, hitTest, inRings, insideCrop, mapSvg, shapeSvg } from '../js/klur-map.js';
import { buildWorld, makePuzzle, makeRoute, isRight, lettersOf, hiddenSpan, TYPE_IDS } from '../js/klur-puzzles.js';
import { GATOR, ORDMATTE, GOMDA, MONSTER, INLAND, TYPES } from '../js/klur-data.js';

const data = JSON.parse(readFileSync(new URL('../data/sverige.json', import.meta.url)));
const geo = buildGeo(data);
const world = buildWorld(geo);
const names = world.names;

// Deterministisk slump (mulberry32) så att testerna går att upprepa.
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Många uppgifter av en sort, jämnt över nivåerna.
function* many(type, n = 400, seed = 7) {
  const rng = seeded(seed);
  const seen = new Set();
  for (let i = 0; i < n; i++) yield makePuzzle(world, type, 1 + (i % 5), rng, seen);
}

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZÅÄÖ';
const sorted = (s) => [...s].sort().join('');

// ---------- Kartan ----------

test('banor tolkas som absolut start och relativa steg', () => {
  const rings = parsePath('M10 20l5 0 0-5.5-.5 .5zM1 1l2 2');
  assert.deepEqual([...rings[0]], [[10, 20], [15, 20], [15, 14.5], [14.5, 15]]);
  assert.equal(rings[0].closed, true);
  assert.deepEqual([...rings[1]], [[1, 1], [3, 3]]);
  assert.equal(rings[1].closed, false);
});

test('kartan har 25 landskap, 14 älvar och 9 sjöar', () => {
  assert.equal(geo.landskap.length, 25);
  assert.equal(geo.rivers.length, 14);
  assert.equal(geo.lakes.length, 9);
  assert.equal(new Set(names).size, 48);
});

test('ett tryck mitt i ett landskap träffar just det landskapet', () => {
  for (const l of geo.landskap) assert.equal(hitTest(geo, l.center, 'landskap', 5)?.id, l.id, l.id);
});

test('ett tryck på en sjö eller älv snäpper till den närmaste', () => {
  for (const s of geo.lakes) assert.equal(hitTest(geo, s.anchor, 'lake', 10)?.id, s.id, s.id);
  for (const r of geo.rivers) {
    const mid = r.rings[0][Math.floor(r.rings[0].length / 2)];
    assert.equal(hitTest(geo, mid, 'river', 10)?.id, r.id, r.id);
  }
  assert.equal(hitTest(geo, [5, 5], 'lake', 10), null);
});

test('grannar i datan är ömsesidiga och landskapen utan kust finns', () => {
  for (const l of geo.landskap) {
    for (const n of l.neighbors) assert.ok(geo.byId.get(n).neighbors.includes(l.id), `${l.id} – ${n}`);
  }
  for (const id of INLAND) assert.equal(geo.byId.get(id)?.kind, 'landskap', id);
});

test('kartan och skuggorna blir giltig SVG-text', () => {
  const svg = mapSvg(geo, { rot: 90, flip: true, labels: [{ at: [10, 10], text: 'A & B' }], pin: [5, 5] });
  assert.match(svg, /^<svg class="kmap/);
  assert.match(svg, /A &amp; B/);
  assert.equal((svg.match(/class="ls /g) ?? []).length, 25);
  const shape = shapeSvg(geo.byId.get('Gotland').rings, { rot: 45, flip: true });
  const nums = shape.match(/-?\d+(\.\d+)?/g).map(Number);
  assert.ok(Math.max(...nums) <= 100 && Math.min(...nums) >= 0);
});

// ---------- Alla sorter ----------

test('varje sort ger uppgifter med exakt ett rätt svar på alla nivåer', () => {
  for (const type of TYPE_IDS) {
    for (const p of many(type)) {
      const where = `${type} nivå ${p.level}: ${p.ask}`;
      const a = p.answer;
      assert.ok(p.ask && p.explain && p.solution, where);
      if (a.kind === 'choice') {
        assert.equal(a.options.length, 4, where);
        assert.equal(new Set(a.options).size, 4, `${where} ${a.options}`);
        assert.equal(a.options[a.correct], p.solution, where);
        assert.ok(isRight(p, a.correct) && !isRight(p, (a.correct + 1) % 4), where);
      } else if (a.kind === 'tiles') {
        const need = lettersOf(p.solution);
        assert.equal(lettersOf(a.word), need, where);
        const pool = [...a.letters];
        for (const c of need) {
          assert.ok(pool.includes(c), `${where}: saknar ${c}`);
          pool.splice(pool.indexOf(c), 1);
        }
        assert.ok(need.length <= 10, `${where}: för långt ord för brickor`);
        assert.ok(isRight(p, need) && !isRight(p, need.slice(1)), where);
      } else if (a.kind === 'shapes') {
        assert.equal(new Set(a.options.map((o) => o.id)).size, 4, where);
        assert.equal(a.options[a.correct].id, p.solution, where);
      } else if (a.kind === 'map') {
        const target = geo.byId.get(a.target);
        assert.equal(target.kind, a.pick, where);
        if (a.map.crop) assert.ok(insideCrop(target, a.map.crop, 0.05), `${where}: utanför utsnittet`);
        assert.ok(isRight(p, a.target) && !isRight(p, 'Ingenstans'), where);
        assert.ok(p.reveal.map.classes[a.target], where);
      } else {
        assert.equal(a.kind, 'mapset', where);
        assert.equal(new Set(a.targets).size, a.targets.length, where);
        assert.ok(isRight(p, [...a.targets].reverse()) && !isRight(p, a.targets.slice(1)), where);
      }
    }
  }
});

test('menyn har en ruta per sort', () => {
  assert.equal(new Set(TYPE_IDS).size, TYPES.length);
  for (const t of TYPES) assert.ok(t.title && t.blurb && (t.glyph || t.shape), t.id);
});

// ---------- Ordlekar ----------

test('baklänges: ordet läst bakifrån är svaret', () => {
  for (const p of many('baklanges')) {
    assert.equal([...lettersOf(p.show.text)].reverse().join(''), lettersOf(p.solution));
  }
});

test('vokaltjuven: bara ett enda namn passar konsonanterna', () => {
  const VOWELS = 'AEIOUYÅÄÖ';
  for (const p of many('vokaltjuven')) {
    const gap = p.show.text.includes('_') ? '_' : '';
    const skeleton = (s) => [...s.toLocaleUpperCase('sv')].map((c) => (VOWELS.includes(c) ? gap : c)).join('');
    assert.deepEqual(
      names.filter((n) => skeleton(n) === p.show.text),
      [p.solution],
    );
  }
});

test('bokstavssoppan innehåller precis svarets bokstäver', () => {
  for (const p of many('soppa')) {
    const given = p.show ? p.show.text : p.answer.letters.join('');
    if (p.show) assert.equal(sorted(given), sorted(lettersOf(p.solution)));
    assert.notEqual(given, lettersOf(p.solution));
  }
});

// Går texten att dela upp i a och b med bokstäverna i rätt ordning?
function interleaves(text, a, b) {
  const memo = new Map();
  const go = (i, j) => {
    if (i === a.length && j === b.length) return true;
    const key = i * 100 + j;
    if (memo.has(key)) return memo.get(key);
    const c = text[i + j];
    const ok = (i < a.length && a[i] === c && go(i + 1, j)) || (j < b.length && b[j] === c && go(i, j + 1));
    memo.set(key, ok);
    return ok;
  };
  return text.length === a.length + b.length && go(0, 0);
}

test('flätan: bara det rätta paret går att fläta till texten', () => {
  for (const p of many('flatan')) {
    const text = lettersOf(p.show.text);
    const fits = p.answer.options.filter((o) => {
      const [a, b] = o.split(' + ').map(lettersOf);
      return interleaves(text, a, b);
    });
    assert.deepEqual(fits, [p.solution], p.show.text);
  }
});

test('hemlig kod: koden går att knäcka med regeln som visas', () => {
  const decode = {
    1: (c) => ALPHA[(ALPHA.indexOf(c) + 28) % 29],
    2: (c) => ALPHA[(ALPHA.indexOf(c) + 1) % 29],
    3: (c) => ALPHA[(ALPHA.indexOf(c) + 27) % 29],
    5: (c) => ALPHA[28 - ALPHA.indexOf(c)],
  };
  for (const p of many('kod')) {
    const plain =
      p.level === 4
        ? p.show.text.split(' ').filter((x) => x !== '/').map((n) => ALPHA[n - 1]).join('')
        : [...p.show.text].filter((c) => c !== ' ').map(decode[p.level]).join('');
    assert.equal(plain, lettersOf(p.solution), `nivå ${p.level}: ${p.show.text}`);
    assert.ok(p.rule);
  }
});

test('gömda namn: varje mening gömmer sitt namn och inget annat', () => {
  for (const g of GOMDA) {
    const flat = lettersOf(g.s);
    assert.deepEqual(
      names.filter((n) => flat.includes(lettersOf(n))),
      [g.a],
      g.s,
    );
    const [i0, i1] = hiddenSpan(g.s, g.a);
    assert.equal(lettersOf(g.s.slice(i0, i1)), lettersOf(g.a), g.s);
    // Namnet ska inte stå utskrivet som ett eget ord.
    assert.ok(!g.s.toLocaleLowerCase('sv').split(/[^a-zåäö]+/).includes(g.a.toLocaleLowerCase('sv')), g.s);
  }
});

test('ordmatte: delarna blir tillsammans svaret', () => {
  for (const e of ORDMATTE) {
    assert.ok(names.includes(e.a), e.a);
    assert.equal(e.p.map((x) => (Array.isArray(x) ? x[1] : x)).join(''), lettersOf(e.a), e.a);
    assert.ok(e.p.some(Array.isArray), `${e.a} saknar ledtråd`);
  }
});

test('gåtorna har ett rätt svar och tre olika fel svar', () => {
  for (const g of GATOR) {
    assert.equal(g.w.length, 3, g.q);
    assert.equal(new Set([g.a, ...g.w]).size, 4, g.q);
    assert.ok(g.l >= 1 && g.l <= 5 && g.e, g.q);
  }
  assert.equal(new Set(GATOR.map((g) => g.q)).size, GATOR.length);
  for (let l = 1; l <= 5; l++) assert.ok(GATOR.some((g) => g.l === l), `nivå ${l}`);
});

test('mönstren har ett svar som inte finns bland de felaktiga', () => {
  for (const m of MONSTER) assert.ok(!m.w.includes(m.a) && m.w.length === 3 && new Set(m.w).size === 3, m.items.join(' '));
  for (const p of many('sen')) {
    assert.ok(p.show.items.length >= 3);
    assert.equal(p.answer.options.filter((o) => o === p.solution).length, 1);
  }
});

test('bokstavsjakten räknar rätt', () => {
  for (const p of many('rakna')) {
    const m = p.ask.match(/^Hur många (.) hittar du\?$/);
    if (m) assert.equal(String([...p.show.words.join('')].filter((c) => c === m[1]).length), p.solution, p.show.words.join(' '));
    else if (p.show) {
      const s = lettersOf(p.show.words[0]);
      assert.equal(s[(s.length - 1) / 2], p.solution);
    }
  }
});

// ---------- Udda fågeln och Detektiven ----------

test('udda fågeln: svaret finns med och regeln stämmer med kartan', () => {
  const partOf = (id) => geo.byId.get(id).part;
  for (const p of many('udda', 600)) {
    const rest = p.answer.options.filter((o) => o !== p.solution);
    assert.equal(rest.length, 3);
    const border = p.ask.match(/gränsar till (.+)\. Vilket/);
    if (border) {
      const nb = geo.byId.get(border[1]).neighbors;
      assert.ok(rest.every((x) => nb.includes(x)) && !nb.includes(p.solution), p.ask);
    }
    if (/rinner ut i havet/.test(p.ask)) {
      const sea = (id) => /^(Botten|Kattegatt)/.test(geo.byId.get(id).mouth);
      assert.ok(rest.every(sea) && !sea(p.solution), p.solution);
    }
    if (/ligger i (Götaland|Svealand|Norrland)\. De andra/.test(p.explain)) {
      assert.equal(new Set(rest.map(partOf)).size, 1, p.explain);
      assert.notEqual(partOf(p.solution), partOf(rest[0]), p.explain);
    }
    if (/kust mot havet/.test(p.explain)) {
      const inland = INLAND.includes(p.solution);
      assert.ok(rest.every((x) => INLAND.includes(x) !== inland), p.explain);
    }
  }
});

// Tolkar en ledtråd på nytt, oberoende av generatorn, och säger vilka landskap den stämmer på.
function matches(clue) {
  const L = geo.landskap;
  const len = (l) => lettersOf(l.id).length;
  const rules = [
    [/^Jag ligger i (.+)\.$/, (m) => (l) => ({ Götaland: 'G', Svealand: 'S', Norrland: 'N' })[m[1]] === l.part],
    [/^Jag är en ö\.$/, () => (l) => l.neighbors.length === 0],
    [/^Jag gränsar till (.+)\.$/, (m) => (l) => l.neighbors.includes(m[1])],
    [/^Jag gränsar inte till (.+)\.$/, (m) => (l) => !l.neighbors.includes(m[1])],
    [/^Jag har (\d+) grannlandskap\.$/, (m) => (l) => l.neighbors.length === Number(m[1])],
    [/^Jag har ingen kust mot havet\.$/, () => (l) => INLAND.includes(l.id)],
    [/^Jag har kust mot havet\.$/, () => (l) => !INLAND.includes(l.id)],
    [/^Mitt namn slutar på -land\.$/, () => (l) => l.id.endsWith('land')],
    [/^Mitt namn slutar inte på -land\.$/, () => (l) => !l.id.endsWith('land')],
    [/^Mitt namn har (\d+) bokstäver\.$/, (m) => (l) => len(l) === Number(m[1])],
    [/^(.+) rinner genom mig\.$/, (m) => (l) => geo.byId.get(m[1]).through.includes(l.id)],
    [/^(?:En bit av sjön|Sjön) (.+) ligger hos mig\.$/, (m) => (l) => geo.byId.get(m[1]).in.includes(l.id)],
  ];
  for (const [re, make] of rules) {
    const m = clue.match(re);
    if (m) return L.filter(make(m)).map((l) => l.id);
  }
  throw new Error(`okänd ledtråd: ${clue}`);
}

test('detektiven: ledtrådarna pekar ut ett enda landskap, och alla behövs', () => {
  for (const p of many('detektiven', 600)) {
    const sets = p.show.clues.map(matches);
    const left = (list) => geo.landskap.map((l) => l.id).filter((id) => list.every((s) => s.includes(id)));
    assert.deepEqual(left(sets), [p.solution], p.show.clues.join(' '));
    assert.ok(sets.length >= 2 && sets.length <= 4);
    // Vattenledtrådar utesluter med flit lite försiktigare i spelet än här
    // (allt som nuddar landskapet räknas), så bara de andra kontrolleras.
    if (!p.show.clues.some((c) => /rinner genom|ligger hos/.test(c))) {
      sets.forEach((_, i) => assert.ok(left(sets.filter((__, k) => k !== i)).length > 1, `onödig ledtråd: ${p.show.clues[i]}`));
    }
  }
});

// ---------- Kartlekarna ----------

test('felkartan: precis de utpekade landskapen har fel namn', () => {
  for (const p of many('felkartan')) {
    const a = p.answer;
    const labels = a.map.labels;
    assert.deepEqual(labels.map((l) => l.text).sort(), [...a.only].sort());
    assert.deepEqual(labels.filter((l) => l.text !== l.id).map((l) => l.id).sort(), [...a.targets].sort());
    assert.equal(a.targets.length, p.level >= 4 ? 3 : 2);
    assert.ok(p.reveal.map.labels.every((l) => l.text === l.id));
  }
});

test('zoomen: pricken sitter i rätt landskap och en bit gräns syns alltid', () => {
  for (const p of many('zoomen')) {
    const it = geo.byId.get(p.solution);
    const { crop, pin } = p.show.map;
    assert.ok(inRings(pin, it.rings), p.solution);
    const edge = it.rings.flat().some(([x, y]) => x > crop[0] && x < crop[0] + crop[2] && y > crop[1] && y < crop[1] + crop[3]);
    assert.ok(edge, `${p.solution}: ingen gräns i bild`);
  }
});

test('skuggan: på högsta nivån väljer man bland fyra olika skuggor', () => {
  const kinds = new Set();
  for (const p of many('skuggan')) kinds.add(p.answer.kind);
  assert.deepEqual([...kinds].sort(), ['choice', 'shapes']);
});

// ---------- Resan norrut ----------

test('resan går genom grannlandskap från Skåne till Lappland', () => {
  const rng = seeded(3);
  const routes = new Set();
  for (let i = 0; i < 50; i++) {
    const route = makeRoute(world, rng, 15);
    assert.equal(route.length, 15);
    assert.equal(route[0], 'Skåne');
    assert.equal(route[14], 'Lappland');
    assert.equal(new Set(route).size, 15);
    for (let k = 1; k < route.length; k++) assert.ok(geo.byId.get(route[k]).neighbors.includes(route[k - 1]), route.join(' → '));
    routes.add(route.join());
  }
  assert.ok(routes.size > 10, 'vägen ska variera');
});
