// Kartan i Kluriga kartan: tolkar kartdatans kompakta banor, räknar ut
// träffytor och bygger SVG. Inget här rör DOM, så allt går att testa i Node.
//
// Kartan är i SWEREF 99 TM, 1 enhet = 1 km. Banorna i data/sverige.json har
// formen "M x y l dx dy dx dy … z", med en absolut startpunkt per delbana.

const NUM = /-?(?:\d+\.?\d*|\.\d+)/g;

// Fem fyllnadsfärger. Grannlandskap har aldrig samma (färgindex finns i datan).
export const LAND_COLORS = ['#ffd23f', '#7fe3bd', '#c3adff', '#ff9a8c', '#fff1b8'];
const SEA = '#d4f0ff';
const WATER = '#3f9dea';

// "M x y l dx dy … z" → en lista av delbanor, var och en en lista av punkter.
export function parsePath(d) {
  const rings = [];
  for (const part of d.split('M')) {
    const nums = part.match(NUM);
    if (!nums) continue;
    let x = Number(nums[0]);
    let y = Number(nums[1]);
    const ring = [[x, y]];
    for (let i = 2; i + 1 < nums.length; i += 2) {
      x += Number(nums[i]);
      y += Number(nums[i + 1]);
      ring.push([x, y]);
    }
    ring.closed = /z\s*$/i.test(part);
    rings.push(ring);
  }
  return rings;
}

export function bboxOf(rings) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const ring of rings) {
    for (const [x, y] of ring) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return [x0, y0, x1, y1];
}

// Ligger punkten i ytan? Jämn-udda-regeln, så hål räknas som utanför.
export function inRings([px, py], rings) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

// Kortaste avståndet från punkten till banans linjer.
export function distToRings([px, py], rings) {
  let best = Infinity;
  for (const ring of rings) {
    const n = ring.length;
    const last = ring.closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const [ax, ay] = ring[i];
      const [bx, by] = ring[(i + 1) % n];
      const dx = bx - ax;
      const dy = by - ay;
      const len = dx * dx + dy * dy;
      let t = len ? ((px - ax) * dx + (py - ay) * dy) / len : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
      if (d < best) best = d;
    }
  }
  return best;
}

// Bygger ett uppslagsverk över kartans 48 saker. kind: 'landskap', 'river' eller 'lake'.
export function buildGeo(data) {
  const items = [];
  const add = (kind, list, prefix) =>
    list.forEach((it, i) => {
      const rings = parsePath(it.d);
      const box = bboxOf(rings);
      items.push({
        ...it,
        kind,
        key: prefix + i,
        rings,
        box,
        mid: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2],
      });
    });
  add('landskap', data.landskap, 'l');
  add('river', data.rivers, 'r');
  add('lake', data.lakes, 's');
  const byId = new Map(items.map((it) => [it.id, it]));
  const byKey = new Map(items.map((it) => [it.key, it]));
  const of = (kind) => items.filter((it) => it.kind === kind);
  return {
    view: data.view,
    sweden: data.sweden,
    items,
    byId,
    byKey,
    landskap: of('landskap'),
    rivers: of('river'),
    lakes: of('lake'),
    attribution: data.attribution,
  };
}

// Utsnitt som rymmer de angivna sakerna, med luft runt om. [x, y, w, h]
export function cropFor(geo, ids, pad = 0.06) {
  const box = bboxOf(ids.flatMap((id) => geo.byId.get(id).rings));
  const w = box[2] - box[0];
  const h = box[3] - box[1];
  const m = Math.max(w, h) * pad;
  return [box[0] - m, box[1] - m, w + 2 * m, h + 2 * m];
}

// Ett utsnitt per landsdel. De används när man ska trycka på kartan, så att
// älvar och små landskap blir stora nog för ett finger.
export function partCrop(geo, part) {
  return cropFor(
    geo,
    geo.landskap.filter((l) => l.part === part).map((l) => l.id),
  );
}

// Ligger saken (nästan) helt inom utsnittet?
export function insideCrop(item, [x, y, w, h], slack = 0.12) {
  const [x0, y0, x1, y1] = item.box;
  const sx = (x1 - x0) * slack + 4;
  const sy = (y1 - y0) * slack + 4;
  return x0 >= x - sx && y0 >= y - sy && x1 <= x + w + sx && y1 <= y + h + sy;
}

// Vad träffar ett tryck? Letar bland saker av rätt sort och snäpper till den
// närmaste inom tol kartenheter. Landskap och sjöar räknas som träff när
// punkten ligger i ytan.
export function hitTest(geo, pt, kind, tol, only = null) {
  let best = null;
  let bestD = tol;
  for (const it of geo.items) {
    if (it.kind !== kind) continue;
    if (only && !only.has(it.id)) continue;
    const d = kind !== 'river' && inRings(pt, it.rings) ? 0 : distToRings(pt, it.rings);
    if (d < bestD || (d === 0 && bestD === 0 && best && area(it) < area(best))) {
      best = it;
      bestD = d;
    }
  }
  return best;
}

const area = (it) => (it.box[2] - it.box[0]) * (it.box[3] - it.box[1]);

const r1 = (n) => Math.round(n * 10) / 10;
const escXml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Vrider (hela kvartsvarv) och spegelvänder ett utsnitt runt dess mitt.
// Ger den nya viewBoxen och transformen för innehållet.
function frame([x, y, w, h], rot, flip) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const quarter = rot % 180 !== 0;
  const W = quarter ? h : w;
  const H = quarter ? w : h;
  const t = [];
  if (rot) t.push(`rotate(${rot} ${r1(cx)} ${r1(cy)})`);
  if (flip) t.push(`translate(${r1(2 * cx)} 0) scale(-1 1)`);
  return { viewBox: [cx - W / 2, cy - H / 2, W, H].map(r1).join(' '), transform: t.join(' ') };
}

// Kartan som SVG.
//   crop      [x, y, w, h], annars hela Sverige
//   rot, flip vrid (0/90/180/270) och spegelvänd
//   plain     alla landskap vita
//   fills     { id: färg } som går före grundfärgen
//   classes   { id: 'klass' } på landskap, älvar och sjöar
//   rivers, lakes  rita vattnet (på som standard)
//   labels    [{ at: [x, y], text, from: [x, y] }], from ger ett streck till platsen
//   hole      id på ett landskap som ritas som ett hål
//   pin       [x, y] en markering
//   trail     { points: [[x, y], …], done: n } en resväg med n avklarade stopp
//   fontSize  textstorlek i kartenheter
export function mapSvg(geo, opt = {}) {
  const crop = opt.crop ?? geo.view;
  const { viewBox, transform } = frame(crop, opt.rot ?? 0, !!opt.flip);
  const cls = opt.classes ?? {};
  const fills = opt.fills ?? {};
  const fs = opt.fontSize ?? Math.max(crop[2], crop[3]) * 0.036;
  let o = `<svg class="kmap ${opt.cls ?? ''}" viewBox="${viewBox}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">`;
  o += `<g class="kmap-g"${transform ? ` transform="${transform}"` : ''}>`;
  o += `<rect class="sea" x="${r1(crop[0] - 2000)}" y="${r1(crop[1] - 2000)}" width="${r1(crop[2] + 4000)}" height="${r1(crop[3] + 4000)}" fill="${SEA}"/>`;
  for (const l of geo.landskap) {
    const c = cls[l.id] ?? '';
    if (opt.hole === l.id) {
      o += `<path class="ls hole" data-k="${l.key}" d="${l.d}"/>`;
      continue;
    }
    const fill = fills[l.id] ?? (opt.plain ? '#ffffff' : LAND_COLORS[l.color]);
    o += `<path class="ls ${c}" data-k="${l.key}" d="${l.d}" fill="${fill}"/>`;
  }
  if (opt.lakes !== false) {
    for (const s of geo.lakes) {
      o += `<path class="lk ${cls[s.id] ?? ''}" data-k="${s.key}" d="${s.d}" fill="${WATER}" fill-rule="evenodd"/>`;
    }
  }
  if (opt.rivers !== false) {
    for (const r of geo.rivers) {
      o += `<path class="rv ${cls[r.id] ?? ''}" data-k="${r.key}" d="${r.d}" fill="none" stroke="${WATER}"/>`;
    }
  }
  if (opt.trail) {
    const { points, done } = opt.trail;
    const r = Math.max(crop[2], crop[3]) * 0.012;
    o += `<polyline class="trail" points="${points.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' ')}"/>`;
    points.forEach(([x, y], i) => {
      o += `<circle class="stop ${i < done ? 'done' : i === done ? 'here' : ''}" cx="${r1(x)}" cy="${r1(y)}" r="${r1(i === done ? r * 1.7 : r)}"/>`;
    });
  }
  for (const lb of opt.labels ?? []) {
    const [x, y] = lb.at;
    if (lb.from) {
      o += `<line class="lead-line" x1="${r1(lb.from[0])}" y1="${r1(lb.from[1])}" x2="${r1(x)}" y2="${r1(y)}"/>`;
    }
    o += `<text class="lbl ${lb.cls ?? ''}" data-id="${escXml(lb.id ?? '')}" x="${r1(x)}" y="${r1(y + fs * 0.35)}" font-size="${r1(fs)}" text-anchor="middle">${escXml(lb.text)}</text>`;
  }
  if (opt.pin) {
    const [x, y] = opt.pin;
    const r = Math.max(crop[2], crop[3]) * 0.03;
    o += `<circle class="pin-dot" cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}"/>`;
  }
  return o + '</g></svg>';
}

// En silhuett, inpassad i en ruta 100 × 100. Kan vridas hur som helst och spegelvändas.
export function shapeSvg(rings, { rot = 0, flip = false, fill = 'var(--ink)', cls = '' } = {}) {
  const [bx0, by0, bx1, by1] = bboxOf(rings);
  const cx = (bx0 + bx1) / 2;
  const cy = (by0 + by1) / 2;
  const a = (rot * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const turned = rings.map((ring) =>
    ring.map(([x, y]) => {
      const dx = (flip ? -1 : 1) * (x - cx);
      const dy = y - cy;
      return [dx * cos - dy * sin, dx * sin + dy * cos];
    }),
  );
  const [x0, y0, x1, y1] = bboxOf(turned);
  const pad = 7;
  const scale = (100 - 2 * pad) / Math.max(x1 - x0, y1 - y0);
  const ox = 50 - ((x0 + x1) / 2) * scale;
  const oy = 50 - ((y0 + y1) / 2) * scale;
  const d = turned
    .map((ring) => 'M' + ring.map(([x, y]) => `${r1(x * scale + ox)} ${r1(y * scale + oy)}`).join(' ') + 'z')
    .join('');
  return `<svg class="kshape ${cls}" viewBox="0 0 100 100" aria-hidden="true"><path d="${d}" fill="${fill}" fill-rule="evenodd"/></svg>`;
}
