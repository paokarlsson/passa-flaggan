// Sverigepusslet: dra landskapen på plats. I galet läge ligger bitarna
// vridna och måste snurras rätt först.
import { cropFor, shapeSvg, LAND_COLORS } from './klur-map.js';
import { PART_NAMES } from './klur-data.js';
import { shuffle } from './random.js';
import { vibrate } from './audio.js';
import { esc } from './view.js';
import * as icon from './icons.js';

const TRAY = 6; // bitar som ligger framme samtidigt
const SNAP_PX = 30; // så nära rätt plats räcker
const LIFT_PX = 46; // biten svävar ovanför fingret så att den syns
const DRAG_PX = 8; // längre rörelse än så är ett drag, annars ett tryck

const BOARDS = [
  { id: 'G', name: 'Götaland' },
  { id: 'S', name: 'Svealand' },
  { id: 'N', name: 'Norrland' },
  { id: 'A', name: 'Hela Sverige' },
];

const clock = (ms) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function createPussel({ app, getGeo, audio, startConfetti, save, persist, toHub, setScreen }) {
  let view = 'menu'; // 'menu' | 'board' | 'done'
  let opt = { board: 'G', crazy: false, borders: true, ...(save.pusselOpt ?? {}) };
  let game = null;
  let drag = null;
  let ticker = null;

  const geo = () => getGeo();
  const key = () => `${opt.board}${opt.crazy ? '-galet' : ''}${opt.borders ? '' : '-utan'}`;
  const idsFor = (board) => geo().landskap.filter((l) => board === 'A' || l.part === board).map((l) => l.id);

  // ---------- Skärmar ----------

  function render() {
    if (view === 'menu') renderMenu();
    else if (view === 'board') renderBoard();
    else renderDone();
    setScreen(view === 'done' ? 'klur-win' : 'klur-pussel', view === 'done' ? 'vinnare' : view === 'menu' ? 'meny' : null);
  }

  function renderMenu() {
    const best = save.pussel ?? {};
    app.innerHTML = `
      <section class="screen klur-hub pz-menu">
        <button type="button" class="back" data-act="pz-hub">‹ Kluriga kartan</button>
        <header class="logo"><h1>Sverigepusslet</h1>
          <p class="tagline">Dra landskapen till rätt plats på kartan.</p></header>
        <div class="chooser">
          <h2 class="section-title">Vilket pussel?</h2>
          <div class="pz-boards">
            ${BOARDS.map((b) => {
              const n = idsFor(b.id).length;
              return `<button type="button" class="count ${opt.board === b.id ? 'on' : ''}" data-act="pz-board" data-v="${b.id}">
                ${b.name}<small>${n} bitar</small></button>`;
            }).join('')}
          </div>
          <h2 class="section-title">Hur svårt?</h2>
          <div class="pz-boards">
            <button type="button" class="count ${opt.borders ? 'on' : ''}" data-act="pz-borders" aria-pressed="${opt.borders}">
              Visa gränser<small>${opt.borders ? 'på' : 'av'}</small></button>
            <button type="button" class="count ${opt.crazy ? 'on' : ''}" data-act="pz-crazy" aria-pressed="${opt.crazy}">
              Galet läge<small>${opt.crazy ? 'bitarna är vridna' : 'av'}</small></button>
          </div>
          <p class="hint">${best[key()] ? `Bästa tid: ${clock(best[key()])}` : 'Ingen tid än. Sätt den första!'}</p>
        </div>
        <button type="button" class="btn big" data-act="pz-start">Börja pussla</button>
      </section>`;
  }

  function start() {
    const g = geo();
    const ids = idsFor(opt.board);
    game = {
      ids,
      crop: opt.board === 'A' ? g.view : cropFor(g, ids, 0.05),
      queue: shuffle(Math.random, ids),
      tray: [],
      placed: [],
      rot: Object.fromEntries(ids.map((id) => [id, opt.crazy ? 90 * (1 + Math.floor(Math.random() * 3)) : 0])),
      misses: 0,
      started: performance.now(),
      elapsed: 0,
      toast: 'Dra en bit till rätt plats',
    };
    while (game.tray.length < TRAY && game.queue.length) game.tray.push(game.queue.pop());
    view = 'board';
    audio.keepAlive();
    render();
    clearInterval(ticker);
    ticker = setInterval(tick, 500);
  }

  function tick() {
    if (view !== 'board' || !game) return clearInterval(ticker);
    if (document.visibilityState === 'visible') game.elapsed += 500;
    const el = app.querySelector('.pz-clock');
    if (el) el.textContent = clock(game.elapsed);
  }

  function boardSvg() {
    const g = geo();
    const [x, y, w, h] = game.crop;
    const slots = game.ids.map((id) => g.byId.get(id));
    const others = g.landskap.filter((l) => !game.ids.includes(l.id));
    let o = `<svg class="kmap pz-svg" viewBox="${[x, y, w, h].map((n) => Math.round(n)).join(' ')}" aria-hidden="true"><g class="kmap-g">`;
    o += `<rect x="${x - 2000}" y="${y - 2000}" width="${w + 4000}" height="${h + 4000}" fill="#d4f0ff"/>`;
    o += others.map((l) => `<path class="pz-other" d="${l.d}"/>`).join('');
    // Först en tjock kontur runt alltihop, sedan de vita platserna ovanpå.
    o += slots.map((l) => `<path class="pz-edge" d="${l.d}"/>`).join('');
    o += slots.map((l) => `<path class="pz-slot ${opt.borders ? 'lined' : ''}" d="${l.d}"/>`).join('');
    o += `<g class="pz-placed">${game.placed.map((id) => placedPath(g.byId.get(id))).join('')}</g>`;
    o += g.lakes.map((s) => `<path class="pz-lake" d="${s.d}" fill-rule="evenodd"/>`).join('');
    o += '<g class="pz-ghost"></g></g></svg>';
    return o;
  }

  const placedPath = (l, fresh = false) => `<path class="pz-in ${fresh ? 'fresh' : ''}" d="${l.d}" fill="${LAND_COLORS[l.color]}"/>`;

  const pieceBtn = (id) => {
    const l = geo().byId.get(id);
    return `<button type="button" class="pz-piece" data-id="${esc(id)}" aria-label="${esc(id)}">
      ${shapeSvg(l.rings, { rot: game.rot[id], fill: LAND_COLORS[l.color], cls: 'pz-shape' })}
      <span>${esc(id)}</span></button>`;
  };

  function trayHtml() {
    return game.tray.map(pieceBtn).join('') + Array.from({ length: Math.max(0, Math.min(TRAY, game.ids.length) - game.tray.length) }, () => '<span class="pz-empty"></span>').join('');
  }

  function renderBoard() {
    const tall = game.crop[3] / game.crop[2] > 1.5;
    app.innerHTML = `
      <section class="screen klur-pussel ${tall ? 'tall' : ''}">
        <header class="topbar">
          <span class="holder"><strong>${esc(BOARDS.find((b) => b.id === opt.board).name)}</strong> · <span class="pz-count">${game.placed.length}</span> av ${game.ids.length}</span>
          <span class="pz-clock chip">${clock(game.elapsed)}</span>
          <button type="button" class="pause" data-act="pz-quit" aria-label="Avsluta">${icon.close()}</button>
        </header>
        <div class="pz-board">${boardSvg()}</div>
        <p class="pz-toast">${esc(game.toast)}</p>
        <div class="pz-tray">${trayHtml()}</div>
        ${opt.crazy ? '<p class="hint pz-hint">Tryck på en bit för att vrida den.</p>' : ''}
      </section>`;
  }

  function renderDone() {
    const best = save.pussel?.[key()];
    app.innerHTML = `
      <section class="screen center klur-done">
        <canvas class="confetti"></canvas>
        ${icon.trophy(120)}
        <p class="klur-big">Pusslet är lagt!</p>
        <p class="lead">${esc(BOARDS.find((b) => b.id === opt.board).name)} på <strong>${clock(game.elapsed)}</strong></p>
        <p class="hint">${game.record ? 'Nytt rekord!' : `Bästa tid: ${clock(best)}`}${game.misses ? ` · ${game.misses} felsläpp` : ' · inga felsläpp'}</p>
        <button type="button" class="btn big" data-act="pz-start">Lägg igen</button>
        <button type="button" class="btn ghost" data-act="pz-menu">Byt pussel</button>
        <button type="button" class="btn ghost" data-act="pz-hub">Till menyn</button>
      </section>`;
    startConfetti(app.querySelector('.confetti'));
  }

  // ---------- Dra och släpp ----------

  function toast(text) {
    game.toast = text;
    const el = app.querySelector('.pz-toast');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  }

  // Var på kartan pekar fingret? Ger kartkoordinater och kartenheter per pixel.
  function toMap(ev) {
    const g = app.querySelector('.pz-svg .kmap-g');
    const m = g.getScreenCTM().inverse();
    const p = new DOMPoint(ev.clientX, ev.clientY - (drag.lift ?? 0)).matrixTransform(m);
    return { x: p.x, y: p.y, scale: Math.hypot(m.a, m.b) };
  }

  function down(ev) {
    if (view !== 'board' || drag) return;
    const btn = ev.target.closest?.('.pz-piece');
    if (!btn) return;
    ev.preventDefault();
    drag = {
      id: btn.dataset.id,
      btn,
      pointer: ev.pointerId,
      x0: ev.clientX,
      y0: ev.clientY,
      moved: false,
      lift: ev.pointerType === 'mouse' ? 0 : LIFT_PX,
    };
    btn.setPointerCapture?.(ev.pointerId);
  }

  function move(ev) {
    if (!drag || ev.pointerId !== drag.pointer) return;
    if (!drag.moved) {
      if (Math.hypot(ev.clientX - drag.x0, ev.clientY - drag.y0) < DRAG_PX) return;
      drag.moved = true;
      drag.btn.classList.add('lifted');
    }
    const l = geo().byId.get(drag.id);
    const p = toMap(ev);
    drag.dx = p.x - l.mid[0];
    drag.dy = p.y - l.mid[1];
    drag.scale = p.scale;
    const ghost = app.querySelector('.pz-ghost');
    const rot = game.rot[drag.id];
    ghost.innerHTML = `<path class="pz-in" d="${l.d}" fill="${LAND_COLORS[l.color]}"
      transform="translate(${drag.dx.toFixed(1)} ${drag.dy.toFixed(1)})${rot ? ` rotate(${rot} ${l.mid[0].toFixed(1)} ${l.mid[1].toFixed(1)})` : ''}"/>`;
  }

  function up(ev) {
    if (!drag || ev.pointerId !== drag.pointer) return;
    const d = drag;
    drag = null;
    d.btn.classList.remove('lifted');
    const ghost = app.querySelector('.pz-ghost');
    if (ghost) ghost.innerHTML = '';
    if (ev.type === 'pointercancel') return;
    if (!d.moved) {
      if (opt.crazy) turn(d.id, d.btn);
      else toast('Dra biten upp på kartan');
      return;
    }
    const near = Math.hypot(d.dx, d.dy) < SNAP_PX * d.scale;
    if (near && game.rot[d.id] % 360 === 0) return place(d.id);
    if (near) toast('Rätt plats! Men vrid biten först.');
    else toast('Inte där. Prova igen!');
    game.misses++;
    vibrate(30);
    d.btn.classList.remove('nope');
    void d.btn.offsetWidth;
    d.btn.classList.add('nope');
  }

  function turn(id, btn) {
    game.rot[id] = (game.rot[id] + 90) % 360;
    btn.outerHTML = pieceBtn(id);
    vibrate(8);
  }

  function place(id) {
    const g = geo();
    game.placed.push(id);
    game.tray[game.tray.indexOf(id)] = game.queue.pop() ?? null;
    game.tray = game.tray.filter(Boolean);
    audio.correct();
    vibrate(15);
    if (game.placed.length === game.ids.length) return finish();
    app.querySelector('.pz-placed').insertAdjacentHTML('beforeend', placedPath(g.byId.get(id), true));
    app.querySelector('.pz-count').textContent = game.placed.length;
    app.querySelector('.pz-tray').innerHTML = trayHtml();
    toast(`${id} sitter!`);
  }

  function finish() {
    clearInterval(ticker);
    audio.endMatch();
    save.pussel ??= {};
    const before = save.pussel[key()];
    game.record = !before || game.elapsed < before;
    if (game.record) save.pussel[key()] = Math.max(1000, game.elapsed);
    persist();
    view = 'done';
    render();
  }

  function quit() {
    clearInterval(ticker);
    audio.endMatch();
    drag = null;
    game = null;
    view = 'menu';
  }

  for (const [type, fn] of [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up]]) {
    app.addEventListener(type, fn);
  }

  // ---------- Ut ----------

  function click(act, el) {
    if (act === 'pz-board') opt.board = el.dataset.v;
    else if (act === 'pz-borders') opt.borders = !opt.borders;
    else if (act === 'pz-crazy') opt.crazy = !opt.crazy;
    else if (act === 'pz-start') return start();
    else if (act === 'pz-menu' || act === 'pz-quit') quit();
    else if (act === 'pz-hub') {
      quit();
      return toHub();
    } else return;
    save.pusselOpt = opt;
    persist();
    render();
  }

  return {
    render,
    click,
    open() {
      view = 'menu';
      render();
    },
    // Bakåt: från brädet till pusselmenyn, därifrån till Kluriga kartans meny.
    back() {
      if (view === 'menu') return false;
      quit();
      render();
      return true;
    },
    busy: () => view === 'board',
    stop: quit,
  };
}
