// Kluriga kartan: menyn, frågeskärmen och Resan norrut. Spelet ritar sig
// självt i #app och sköter sina egna tryck. main.js lämnar över när det väljs
// i lobbyn och får tillbaka kontrollen via exit().
import { TYPES, HURRA, AJDA } from './klur-data.js';
import { buildGeo, mapSvg, shapeSvg, hitTest } from './klur-map.js';
import { buildWorld, makePuzzle, makeRoute, isRight, TYPE_IDS } from './klur-puzzles.js';
import { createPussel } from './klur-pussel.js';
import { esc } from './view.js';
import { pick, shuffle } from './random.js';
import { vibrate } from './audio.js';
import * as icon from './icons.js';

const STORE = 'passa-flaggan:klur';
const STOPS = 15; // landskap på Resan norrut
const LIVES = 3;
const ROUND = [1, 1, 2, 2, 3, 3, 4, 5]; // nivåerna i en fri omgång
const TIME_MS = { choice: 40000, shapes: 40000, tiles: 75000, map: 50000, mapset: 60000 };
const GUARD_MS = 450; // spärr så att ett dubbeltryck inte hoppar över facit
const SNAP_PX = { landskap: 14, lake: 30, river: 30 };
const ROUTE_FILL = '#ffe27a';

const TWISTS = {
  flip: 'Upp och ner!',
  mirror: 'Spegelvänt!',
  wobble: 'Jordbävning!',
};
// Ord med bara bokstäver tål allt. Sådant med siffror får bara skaka.
const TWIST_ALL = ['baklanges', 'vokaltjuven', 'soppa'];
const TWIST_SHAKE = ['kod', 'sen', 'rakna', 'flatan'];

const star = (on, size = 18) =>
  `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" fill="${on ? 'var(--sun)' : '#ffffff'}" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/></svg>`;
const stars = (n, size) => `<span class="klur-stars" role="img" aria-label="${n} av 3 stjärnor">${[0, 1, 2].map((i) => star(i < n, size)).join('')}</span>`;
const PIECE =
  '<svg class="icon" width="76" height="76" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h4a2.3 2.3 0 1 1 4 0h4v4a2.3 2.3 0 1 1 0 4v4H4z" fill="var(--paper)" stroke="var(--ink)" stroke-width="1.6" stroke-linejoin="round"/></svg>';

function loadSave() {
  try {
    return { timer: true, stars: {}, ...JSON.parse(localStorage.getItem(STORE)) };
  } catch {
    return { timer: true, stars: {} };
  }
}

export function createKlur({ app, audio, flash, startConfetti, soundToggle, toggleSound, keepAwake, exit }) {
  const rng = Math.random;
  const save = loadSave();
  const seen = new Set(); // handskrivna kluringar som redan visats
  let active = false;
  let geo = null;
  let world = null;
  let loading = false;
  let failed = false;
  let screen = 'hub'; // 'hub' | 'intro' | 'play' | 'done' | 'pussel'
  let run = null;
  let raf = 0;
  let last = 0;

  const persist = () => {
    try {
      localStorage.setItem(STORE, JSON.stringify(save));
    } catch {
      /* fullt eller avstängt: spela vidare utan att spara */
    }
  };

  function setScreen(name, music) {
    document.body.dataset.screen = name;
    audio.setMusic(music);
  }

  const pussel = createPussel({
    app,
    getGeo: () => geo,
    audio,
    startConfetti,
    save,
    persist,
    setScreen,
    toHub: () => {
      screen = 'hub';
      render();
    },
  });

  const typeMeta = (id) => TYPES.find((t) => t.id === id);

  async function loadData() {
    if (loading) return;
    loading = true;
    try {
      geo = buildGeo(await (await fetch('data/sverige.json')).json());
      world = buildWorld(geo);
    } catch {
      failed = true;
    }
    loading = false;
    if (active) render();
  }

  // ---------- Skärmar ----------

  function render() {
    active = true;
    if (!geo) {
      app.innerHTML = failed
        ? `<section class="screen center"><p class="lead">Kunde inte ladda kartan.</p>
           <button type="button" class="btn big" data-act="retry">Försök igen</button>
           <button type="button" class="btn ghost" data-act="exit">Alla spel</button></section>`
        : '<p class="loading">Laddar kartan …</p>';
      setScreen('klur-hub', 'meny');
      if (!failed) loadData();
      return;
    }
    if (screen === 'pussel') return pussel.render();
    if (screen === 'hub') renderHub();
    else if (screen === 'intro') renderIntro();
    else if (screen === 'play') renderPlay();
    else renderDone();
  }

  function tileGlyph(t) {
    if (t.shape === 'sweden') {
      return `<svg class="kshape" viewBox="0 0 760 1615" aria-hidden="true"><path d="${geo.sweden}" transform="rotate(180 380 807.5)" fill="var(--ink)"/></svg>`;
    }
    if (t.shape) return shapeSvg(geo.byId.get(t.shape).rings);
    return esc(t.glyph);
  }

  function renderHub() {
    const best = save.resa ?? 0;
    const total = TYPE_IDS.reduce((n, id) => n + (save.stars[id] ?? 0), 0) + (save.stars.kaos ?? 0);
    const tile = (id, title, blurb, color, glyph) => `
      <button type="button" class="klur-tile" data-act="fri" data-type="${id}" style="--tile:${color}">
        <span class="klur-glyph">${glyph}</span>
        <span class="klur-tile-title">${esc(title)}</span>
        <span class="klur-tile-blurb">${esc(blurb)}</span>
        ${stars(save.stars[id] ?? 0, 16)}
      </button>`;
    app.innerHTML = `
      <section class="screen klur-hub">
        <button type="button" class="back" data-act="exit">‹ Alla spel</button>
        <header class="logo">
          <h1>Kluriga kartan</h1>
          <p class="tagline">Kluringar, pussel och en karta som har fått fnatt.</p>
        </header>
        <button type="button" class="game-card klur-card resa" data-act="resa">
          <span class="game-icon klur-mini"><svg viewBox="-40 -40 840 1695" aria-hidden="true">
            <path d="${geo.sweden}" fill="var(--paper)" stroke="var(--ink)" stroke-width="34" stroke-linejoin="round"/>
            <path d="M330 1380V420M330 420l-150 190M330 420l150 190" fill="none" stroke="var(--coral)" stroke-width="64" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          <span class="game-text">
            <span class="game-title">Resan norrut</span>
            <span class="game-desc">${STOPS} kluringar från Skåne till Lappland. Svårare för varje stopp, och du har ${LIVES} liv.</span>
            <span class="game-tag">${best >= STOPS ? 'Du har nått Lappland!' : best ? `Rekord: stopp ${best} av ${STOPS}` : 'Hur långt kommer du?'}</span>
          </span>
        </button>
        <button type="button" class="game-card klur-card pussel" data-act="pussel">
          <span class="game-icon">${PIECE}</span>
          <span class="game-text">
            <span class="game-title">Sverigepusslet</span>
            <span class="game-desc">Dra landskapen på plats. Prova galet läge om du vågar.</span>
            <span class="game-tag">Lugnt och pilligt</span>
          </span>
        </button>
        <h2 class="section-title klur-h">Välj klurighet <span>8 frågor · ${total} av ${(TYPE_IDS.length + 1) * 3} stjärnor</span></h2>
        <div class="klur-toggle" role="group" aria-label="Tid">
          <button type="button" class="count ${save.timer ? 'on' : ''}" data-act="timer" data-v="1">Med tid</button>
          <button type="button" class="count ${save.timer ? '' : 'on'}" data-act="timer" data-v="0">Utan tid</button>
        </div>
        <div class="klur-grid">
          ${tile('kaos', 'Blandat kaos', 'Allt på en gång', 'var(--paper)', '?!#')}
          ${TYPES.map((t) => tile(t.id, t.soft ?? t.title, t.blurb, t.color, tileGlyph(t))).join('')}
        </div>
        ${soundToggle()}
        <details class="credits">
          <summary>Om kartan</summary>
          <p>${esc(geo.attribution)}. Landskapens gränser, älvarna och sjöarna är förenklade.</p>
        </details>
      </section>`;
    setScreen('klur-hub', 'meny');
  }

  function routeMap(done, extra = {}) {
    const fills = {};
    run.route.forEach((id, i) => (fills[id] = i < done ? 'var(--mint)' : ROUTE_FILL));
    return mapSvg(geo, {
      plain: true,
      fills,
      rivers: false,
      lakes: false,
      trail: { points: run.route.map((id) => geo.byId.get(id).center), done },
      ...extra,
    });
  }

  function renderIntro() {
    app.innerHTML = `
      <section class="screen klur-intro">
        <button type="button" class="back" data-act="hub">‹ Tillbaka</button>
        <p class="klur-big">Resan norrut</p>
        <div class="klur-duo">
          <div class="klur-mapbox tallmap">${routeMap(0)}</div>
          <div class="klur-side">
            <p class="lead">Från <strong>Skåne</strong> till <strong>Lappland</strong> genom ${STOPS} landskap.</p>
            <ul class="klur-rules">
              <li>En kluring per landskap.</li>
              <li>Svårare för varje stopp.</li>
              <li>${LIVES} liv. Fel svar kostar ett.</li>
              <li>${save.timer ? 'Klockan tickar. Hinner du inte, så smäller det.' : 'Ingen klocka. Tänk i lugn och ro.'}</li>
            </ul>
            <div class="klur-toggle" role="group" aria-label="Tid">
              <button type="button" class="count ${save.timer ? 'on' : ''}" data-act="timer" data-v="1">Med tid</button>
              <button type="button" class="count ${save.timer ? '' : 'on'}" data-act="timer" data-v="0">Utan tid</button>
            </div>
            <button type="button" class="btn ghost" data-act="reroute">Slumpa ny väg</button>
          </div>
        </div>
        <button type="button" class="btn big" data-act="go">Kör!</button>
      </section>`;
    setScreen('klur-hub', 'meny');
  }

  const hearts = (n) =>
    `<span class="hearts" role="img" aria-label="${n} liv kvar">${Array.from({ length: LIVES }, (_, i) => icon.heart(i < n, 22)).join('')}</span>`;
  const dots = (level) =>
    `<span class="klur-level" role="img" aria-label="Nivå ${level} av 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= level ? 'on' : ''}"></i>`).join('')}</span>`;

  function wordSize(text) {
    const n = Math.max(...text.split(' ').map((s) => s.length), Math.ceil(text.length / 2));
    return text.length <= 8 ? 2.7 : text.length <= 12 ? 2.1 : n <= 12 ? 1.8 : 1.5;
  }

  // Det man tittar på: ordet, meningen, skuggan … I facit byts en del ut.
  function showHtml(p, revealed) {
    const s = p.show;
    const twist = run.twist && !revealed ? ` twist-${run.twist}` : '';
    if (revealed && p.reveal?.sentence) {
      const [i0, i1] = p.reveal.mark;
      const t = p.reveal.sentence;
      return `<p class="klur-text">${esc(t.slice(0, i0))}<mark>${esc(t.slice(i0, i1))}</mark>${esc(t.slice(i1))}</p>`;
    }
    if (revealed && p.reveal?.shape) {
      return `<div class="silhouette-sticker klur-shape">${shapeSvg(geo.byId.get(p.reveal.shape).rings, { fill: 'var(--mint)', cls: 'outlined' })}</div>`;
    }
    if (revealed && p.reveal?.zoom) return `<div class="klur-mapbox square zoomout">${mapSvg(geo, p.reveal.map)}</div>`;
    if (!s) return '';
    if (s.kind === 'word') {
      return `<div class="klur-word${s.small ? ' small' : ''}${twist}" style="font-size:${s.small ? 1.5 : wordSize(s.text)}rem">${esc(s.text)}</div>`;
    }
    if (s.kind === 'text') return `<p class="klur-text">${esc(s.text)}</p>`;
    if (s.kind === 'parts') {
      return `<div class="klur-parts">${s.parts
        .map((x) => (x.clue ? `<span class="klur-part clue">${esc(x.clue)}</span>` : `<span class="klur-part lit">${esc(x.text)}</span>`))
        .join('<span class="plus">+</span>')}</div>`;
    }
    if (s.kind === 'seq') {
      return `<div class="klur-seq${twist}">${s.items.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}<span class="chip q">?</span></div>`;
    }
    if (s.kind === 'words') return `<div class="klur-words${twist}">${s.words.map((x) => `<span>${esc(x)}</span>`).join('')}</div>`;
    if (s.kind === 'clues') return `<ul class="klur-clues">${s.clues.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
    if (s.kind === 'shape') {
      return `<div class="silhouette-sticker klur-shape">${shapeSvg(geo.byId.get(s.id).rings, { rot: s.rot, flip: s.flip })}</div>`;
    }
    if (s.kind === 'map') return `<div class="klur-mapbox square">${mapSvg(geo, s.map)}</div>`;
    return '';
  }

  const mapShape = (map) => {
    const c = map.crop ?? geo.view;
    const ratio = (map.rot ?? 0) % 180 ? c[2] / c[3] : c[3] / c[2];
    return ratio > 1.7 ? 'tallmap' : ratio > 1.25 ? 'highmap' : '';
  };

  function answerHtml(p) {
    const a = p.answer;
    if (a.kind === 'choice') {
      const wordy = a.options.some((o) => o.length > 16);
      return `<div class="answers names${wordy ? ' wordy' : ''}">${a.options
        .map((o, i) => `<button type="button" class="answer" data-i="${i}">${esc(o)}</button>`)
        .join('')}</div>`;
    }
    if (a.kind === 'shapes') {
      return `<div class="answers names klur-shapes">${a.options
        .map((o, i) => `<button type="button" class="answer" data-i="${i}" aria-label="Skugga ${i + 1}">${shapeSvg(geo.byId.get(o.id).rings, o)}</button>`)
        .join('')}</div>`;
    }
    if (a.kind === 'tiles') {
      let n = 0;
      const slots = [...a.word].map((c) => (c === ' ' ? '<span class="gap"></span>' : `<button type="button" class="slot" data-slot="${n++}" aria-label="Ruta ${n}"></button>`)).join('');
      return `
        <div class="klur-slots${n > 8 ? ' many' : ''}">${slots}</div>
        <div class="klur-tiles">${a.letters.map((c, i) => `<button type="button" class="ltile" data-tile="${i}">${c}</button>`).join('')}</div>
        <div class="klur-row">
          <button type="button" class="btn" data-act="clear">Sudda</button>
          <button type="button" class="btn big lock" data-act="lock" disabled>Lås svar</button>
        </div>`;
    }
    const need = a.kind === 'map' ? 1 : a.targets.length;
    return `
      <div class="klur-mapbox klur-pick ${mapShape(a.map)}">${mapSvg(geo, a.map)}</div>
      <button type="button" class="btn big lock" data-act="lock" disabled>${need > 1 ? `Välj ${need} landskap` : 'Tryck på kartan'}</button>`;
  }

  function progressHtml() {
    const here = run.route[run.idx];
    let text;
    if (run.right) text = run.cleared >= STOPS ? 'Du är framme i Lappland!' : `${here} är avklarat. Nästa stopp: ${run.route[run.idx + 1]}.`;
    else text = run.lives > 0 ? `${here} släpper inte förbi dig än. ${run.lives} liv kvar.` : `Liven tog slut i ${here}.`;
    return `
      <div class="klur-strip" aria-hidden="true">${run.route.map((_, i) => `<i class="${i < run.cleared ? 'done' : i === run.cleared ? 'here' : ''}"></i>`).join('')}</div>
      <p class="klur-where">${esc(text)}</p>`;
  }

  function revealHtml(p) {
    const a = p.answer;
    let extra = '';
    if (a.kind === 'map' || a.kind === 'mapset') {
      const classes = { ...p.reveal.map.classes };
      for (const id of [].concat(run.given ?? [])) classes[id] ??= 'wrong';
      const map = { ...p.reveal.map, classes };
      extra = `<div class="klur-mapbox ${mapShape(map)}">${mapSvg(geo, map)}</div>`;
    }
    const last = run.mode === 'resa' ? (run.right ? run.cleared >= STOPS : run.lives <= 0) : run.idx + 1 >= run.levels.length;
    return `
      <div class="klur-reveal ${run.right ? 'right' : 'wrong'}">
        <p class="klur-verdict">${esc(run.verdict)}</p>
        ${a.kind === 'mapset' ? '' : `<p class="klur-solution">${esc(p.solution)}</p>`}
        <p class="klur-explain">${esc(p.explain)}</p>
        ${extra}
      </div>
      ${run.mode === 'resa' ? progressHtml() : ''}
      <button type="button" class="btn big" data-act="next">${last ? 'Se hur det gick' : 'Vidare'}</button>`;
  }

  function renderPlay() {
    const p = run.puzzle;
    const t = typeMeta(p.type);
    const revealed = run.phase === 'reveal';
    const where =
      run.mode === 'resa'
        ? `<strong>Stopp ${run.idx + 1}</strong> av ${STOPS} · ${esc(run.route[run.idx])}`
        : `<strong>${esc(run.title)}</strong> · ${run.idx + 1}/${run.levels.length}`;
    app.innerHTML = `
      <section class="screen klur-play is-${run.phase}" data-type="${p.type}">
        <header class="topbar">
          <span class="holder">${where}</span>
          ${run.mode === 'resa' ? hearts(run.lives) : `<span class="klur-score chip">${run.score} rätt</span>`}
          <button type="button" class="pause" data-act="quit" aria-label="Avsluta">${icon.close()}</button>
        </header>
        ${run.timed ? `<div class="klur-timer"><i style="transform:scaleX(${Math.max(0, run.left / run.total)})"></i></div>` : ''}
        <div class="klur-stage">
          <span class="cat-chip klur-chip" style="--cat:${t.color}">${esc(t.title)} ${dots(p.level)}</span>
          ${run.twist && !revealed ? `<span class="klur-twist">${TWISTS[run.twist]}</span>` : ''}
          <p class="klur-ask${p.ask.length > 70 ? ' long' : ''}">${esc(p.ask)}</p>
          ${p.rule ? `<p class="klur-rule">${esc(p.rule)}</p>` : ''}
          ${showHtml(p, revealed)}
        </div>
        <div class="klur-answer">${revealed ? revealHtml(p) : answerHtml(p)}</div>
      </section>`;
    setScreen(revealed ? (run.right ? 'klur-right' : 'klur-wrong') : 'klur-play', null);
    if (revealed && p.reveal?.zoom) zoomOut(app.querySelector('.zoomout svg'), p.reveal.from, p.reveal.map.crop);
  }

  function renderDone() {
    const r = run;
    let body;
    let win = false;
    if (r.mode === 'resa') {
      win = r.cleared >= STOPS;
      const where = r.route[Math.min(r.cleared, STOPS - 1)];
      body = `
        ${win ? icon.trophy(110) : ''}
        <p class="klur-big">${win ? 'Framme i Lappland!' : `Resan tog slut i ${esc(where)}`}</p>
        <div class="klur-duo">
          <div class="klur-mapbox tallmap">${routeMap(r.cleared)}</div>
          <div class="klur-side">
            <p class="lead">${win ? `Alla ${STOPS} stopp, med <strong>${r.lives} liv</strong> kvar.` : `Du klarade <strong>${r.cleared} av ${STOPS}</strong> stopp.`}</p>
            <p class="hint">${r.record ? 'Nytt rekord!' : save.resa ? `Rekord: stopp ${save.resa} av ${STOPS}.` : 'Nästa gång kommer du längre!'}</p>
            <button type="button" class="btn big" data-act="resa">Ny resa</button>
            <button type="button" class="btn ghost" data-act="hub">Till menyn</button>
          </div>
        </div>`;
    } else {
      win = r.stars === 3;
      const cheer = ['Öva lite till, så sitter det.', 'Bra jobbat!', 'Riktigt bra!', 'Alla rätt. Briljant!'][r.stars];
      body = `
        <p class="klur-big">${esc(r.title)}</p>
        ${stars(r.stars, 64)}
        <p class="lead"><strong>${r.score} av ${r.levels.length}</strong> rätt</p>
        <p class="hint">${cheer}</p>
        <button type="button" class="btn big" data-act="again">En gång till</button>
        <button type="button" class="btn ghost" data-act="hub">Till menyn</button>`;
    }
    app.innerHTML = `<section class="screen center klur-done">${win ? '<canvas class="confetti"></canvas>' : ''}${body}</section>`;
    if (win) startConfetti(app.querySelector('.confetti'));
    setScreen(win ? 'klur-win' : 'klur-hub', win ? 'vinnare' : 'meny');
  }

  // Zoomar ut från utsnittet till översikten.
  function zoomOut(svg, from, to) {
    if (!svg) return;
    const t0 = performance.now();
    const step = (now) => {
      if (!svg.isConnected) return;
      const k = Math.min(1, (now - t0) / 900);
      const e = 1 - (1 - k) ** 3;
      svg.setAttribute('viewBox', from.map((v, i) => (v + (to[i] - v) * e).toFixed(1)).join(' '));
      if (k < 1) requestAnimationFrame(step);
    };
    svg.setAttribute('viewBox', from.join(' '));
    requestAnimationFrame(step);
  }

  // ---------- Omgången ----------

  function prepareResa() {
    run = { mode: 'resa', route: makeRoute(world, rng, STOPS) };
    screen = 'intro';
    render();
  }

  function startRun(mode, type) {
    audio.unlock();
    keepAwake();
    const base = { idx: 0, score: 0, bag: [], last: null, guard: 0 };
    if (mode === 'resa') {
      run = { ...base, mode, route: run.route, lives: LIVES, cleared: 0, timed: save.timer };
    } else {
      const title = type === 'kaos' ? 'Blandat kaos' : typeMeta(type).title;
      run = { ...base, mode, type, title, levels: ROUND, timed: false };
    }
    if (run.timed) audio.keepAlive();
    screen = 'play';
    newPuzzle();
    render();
    window.scrollTo(0, 0);
    if (run.timed) startLoop();
  }

  function nextType() {
    if (run.mode === 'fri' && run.type !== 'kaos') return run.type;
    if (!run.bag.length) run.bag = shuffle(rng, TYPE_IDS.filter((id) => id !== run.last));
    return (run.last = run.bag.pop());
  }

  function newPuzzle() {
    const level = run.mode === 'resa' ? Math.ceil((run.idx + 1) / 3) : run.levels[run.idx];
    let puzzle = null;
    for (let tries = 0; tries < 5 && !puzzle; tries++) {
      try {
        puzzle = makePuzzle(world, tries < 4 ? nextType() : 'gator', level, rng, seen);
      } catch {
        puzzle = null; // en generator hittade ingen uppgift: ta en annan sort
      }
    }
    run.puzzle = puzzle;
    run.phase = 'ask';
    run.given = null;
    run.sel = [];
    run.slots = puzzle.answer.kind === 'tiles' ? Array(puzzle.answer.word.replace(/ /g, '').length).fill(-1) : null;
    run.frozen = false;
    // Ibland blir frågan själv galen: upp och ner, spegelvänd eller skakig.
    run.twist = null;
    const wild = run.mode === 'resa' ? level >= 2 : run.type === 'kaos' && run.idx >= 2;
    const fits = puzzle.show && (TWIST_ALL.includes(puzzle.type) || TWIST_SHAKE.includes(puzzle.type));
    if (wild && fits && rng() < 0.4) run.twist = TWIST_ALL.includes(puzzle.type) ? pick(rng, Object.keys(TWISTS)) : 'wobble';
    if (run.timed) run.total = run.left = TIME_MS[puzzle.answer.kind];
  }

  function answer(given) {
    if (!run || run.phase !== 'ask' || run.frozen) return;
    run.given = given;
    settle(isRight(run.puzzle, given));
  }

  function settle(right, timedOut = false) {
    audio.setPulse(false);
    run.phase = 'reveal';
    run.right = right;
    run.guard = performance.now() + GUARD_MS;
    run.verdict = right ? pick(rng, HURRA) : timedOut ? 'Tiden tog slut!' : pick(rng, AJDA);
    if (right) {
      run.score++;
      audio.correct();
      flash('right', 'RÄTT!');
    } else {
      if (timedOut) flash('boom', 'PANG!');
      else {
        audio.wrong();
        flash('wrong', 'FEL!');
      }
      vibrate([60, 40, 120]);
    }
    if (run.mode === 'resa') {
      if (right) run.cleared = run.idx + 1;
      else run.lives--;
    }
    renderPlay();
    app.querySelector('.klur-answer')?.scrollIntoView({ block: 'nearest' });
  }

  // Tiden är ute: allt fryser en stund, sedan smäller det.
  function timeUp() {
    run.frozen = true;
    const r = run;
    const delay = audio.explode();
    document.body.classList.add('frozen');
    setTimeout(() => {
      document.body.classList.remove('frozen');
      if (run !== r || screen !== 'play' || r.phase !== 'ask') return;
      r.frozen = false;
      settle(false, true);
    }, delay);
  }

  function next() {
    if (!run || run.phase !== 'reveal' || performance.now() < run.guard) return;
    if (run.mode === 'resa') {
      if (run.right) {
        if (run.cleared >= STOPS) return finish();
        run.idx++;
      } else if (run.lives <= 0) return finish();
    } else if (++run.idx >= run.levels.length) return finish();
    newPuzzle();
    renderPlay();
    window.scrollTo(0, 0);
  }

  function finish() {
    audio.endMatch();
    if (run.mode === 'resa') {
      run.record = run.cleared > (save.resa ?? 0);
      if (run.record) save.resa = run.cleared;
    } else {
      const share = run.score / run.levels.length;
      run.stars = share === 1 ? 3 : share >= 0.75 ? 2 : share >= 0.5 ? 1 : 0;
      save.stars[run.type] = Math.max(save.stars[run.type] ?? 0, run.stars);
    }
    persist();
    screen = 'done';
    render();
    window.scrollTo(0, 0);
  }

  function stopRun() {
    audio.endMatch();
    document.body.classList.remove('frozen');
    run = null;
  }

  // ---------- Klockan ----------

  function loop(now) {
    raf = 0;
    if (!active || screen !== 'play' || !run?.timed) return;
    const dt = Math.min(250, now - last);
    last = now;
    if (run.phase === 'ask' && !run.frozen) {
      run.left -= dt;
      const share = Math.max(0, run.left / run.total);
      const bar = app.querySelector('.klur-timer i');
      if (bar) {
        bar.style.transform = `scaleX(${share})`;
        bar.classList.toggle('low', share < 0.25);
      }
      audio.setProgress(1 - share);
      audio.setPulse(true);
      if (run.left <= 0) timeUp();
    }
    raf = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }

  // ---------- Svara med brickor och karta ----------

  function paintTiles() {
    const a = run.puzzle.answer;
    app.querySelectorAll('.slot').forEach((el, j) => {
      const t = run.slots[j];
      el.textContent = t < 0 ? '' : a.letters[t];
      el.classList.toggle('full', t >= 0);
    });
    app.querySelectorAll('.ltile').forEach((el, i) => (el.disabled = run.slots.includes(i)));
    app.querySelector('.lock').disabled = run.slots.includes(-1);
  }

  function mapTap(ev, svg) {
    const a = run.puzzle.answer;
    const m = svg.querySelector('.kmap-g').getScreenCTM().inverse();
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m);
    const hit = hitTest(geo, [p.x, p.y], a.pick, SNAP_PX[a.pick] * Math.hypot(m.a, m.b), a.only ? new Set(a.only) : null);
    if (!hit) return;
    const need = a.kind === 'map' ? 1 : a.targets.length;
    if (run.sel.includes(hit.id)) run.sel = run.sel.filter((x) => x !== hit.id);
    else run.sel = [...run.sel, hit.id].slice(-need);
    vibrate(8);
    svg.querySelectorAll('.sel').forEach((el) => el.classList.remove('sel'));
    for (const id of run.sel) svg.querySelector(`[data-k="${geo.byId.get(id).key}"]`)?.classList.add('sel');
    const lock = app.querySelector('.lock');
    lock.disabled = run.sel.length !== need;
    lock.textContent = lock.disabled ? (need > 1 ? `${run.sel.length} av ${need} valda` : 'Tryck på kartan') : 'Lås svar';
  }

  const actions = {
    exit() {
      stopRun();
      active = false;
      exit();
    },
    retry() {
      failed = false;
      render();
    },
    hub() {
      stopRun();
      screen = 'hub';
      render();
      window.scrollTo(0, 0);
    },
    resa: prepareResa,
    reroute() {
      run.route = makeRoute(world, rng, STOPS);
      render();
    },
    timer(t) {
      save.timer = t.dataset.v === '1';
      persist();
      render();
    },
    go: () => startRun('resa'),
    fri: (t) => startRun('fri', t.dataset.type),
    again: () => startRun('fri', run.type),
    pussel() {
      screen = 'pussel';
      pussel.open();
      window.scrollTo(0, 0);
    },
    // Krysset frågar en gång till, så att ett feltryck inte avslutar resan.
    quit(t) {
      if (!t.classList.contains('sure')) {
        t.classList.add('sure');
        t.textContent = 'Sluta?';
        setTimeout(() => {
          if (!t.isConnected) return;
          t.classList.remove('sure');
          t.innerHTML = icon.close();
        }, 2500);
        return;
      }
      actions.hub();
    },
    next,
    clear() {
      run.slots.fill(-1);
      paintTiles();
    },
    lock() {
      const a = run.puzzle.answer;
      if (a.kind === 'tiles') answer(run.slots.map((i) => a.letters[i]).join(''));
      else if (a.kind === 'map') answer(run.sel[0]);
      else answer([...run.sel]);
    },
  };

  app.addEventListener('click', (ev) => {
    if (!active || !ev.target.isConnected) return;
    const asking = screen === 'play' && run?.phase === 'ask' && !run.frozen;
    const svg = ev.target.closest('.klur-pick svg');
    if (svg) {
      if (asking) mapTap(ev, svg);
      return;
    }
    const t = ev.target.closest('button');
    if (!t || t.disabled) return;
    if (t.classList.contains('sound')) return toggleSound();
    if (t.classList.contains('answer')) return asking ? answer(Number(t.dataset.i)) : undefined;
    if (t.dataset.tile !== undefined || t.dataset.slot !== undefined) {
      if (!asking) return;
      if (t.dataset.tile !== undefined) {
        const free = run.slots.indexOf(-1);
        if (free >= 0) run.slots[free] = Number(t.dataset.tile);
      } else run.slots[Number(t.dataset.slot)] = -1;
      vibrate(6);
      return paintTiles();
    }
    const act = t.dataset.act;
    if (!act) return;
    if (act.startsWith('pz-')) return pussel.click(act, t);
    actions[act]?.(t);
  });

  return {
    render,
    // Bakåt i webbläsaren. true = hanterat här, false = lämna spelet.
    back() {
      if (screen === 'pussel' && pussel.back()) return true;
      if (screen === 'hub' || !geo) {
        active = false;
        return false;
      }
      if (screen === 'pussel') pussel.stop();
      stopRun();
      screen = 'hub';
      render();
      return true;
    },
    // Mitt i en omgång? Då ska sidan inte laddas om för en uppdatering.
    busy: () => active && (screen === 'play' || (screen === 'pussel' && pussel.busy())),
  };
}
