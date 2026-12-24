// Wind at a point: a quick estimate of the wind where someone stands, from the buildings round them,
// with no simulation. It is a widget of its own while it is tried out: nothing else uses its figures.
//
// How it works: the model is read once into a plan of the levels one would stand at (windVoxels, as
// the CFD widget reads it). From a point, rays go out level all round it, noting how far off the
// first building is, how tall, and the skyline. Turned so that they start upwind, those make up the
// features, and a small neural network (windpointmodel.js) turns them into the speed ratio: the wind
// 1.5 m up as a share of what it would be there in the open. It was trained on runs of the CFD
// widget's own solver over made-up sites (tools/windpoint/), so it can only be as good as that is.
//
// It takes well under a millisecond a direction, so it also gives the ratio for all 16 directions.
// The features here are the ones it was trained on: change them, and it must be trained again.

import { windVoxels, windOpen, windColumnAt, compass16, WIND_TERRAINS, WIND_PEDESTRIAN } from './wind.js';
import { sunVector } from './sun.js';
import { ColourScales } from './colourscales.js';
import { WIND_POINT_MODEL } from './windpointmodel.js';

export const RAYS = 72, SECTORS = 24, REACH = 250;  // rays all round; what they are averaged into; m
const CELL = 1.5, WINDOW = 500, MOVED = 100;        // m: the plan's cells, its largest side, and how far off its middle a point may be
const STEP_UP = 2.2;                                // m: a rise of more than this from one cell to the next is a wall, not a slope
const START = 1.1 * CELL;                           // m: the rays start clear of the point's own cell, which may be part wall

// The plan round `at` (model xy) of the model between mn and mx: all of it, or a window of it where
// it is larger. Gives { G (as windGrid's), stand (model z to stand at, per column), mpu, at, whole }.
export async function pointPlan({ meshes, mn, mx, at, mpu, tick = null }) {
  const cell = CELL / mpu, half = WINDOW / 2 / mpu, lo = [], n = [];
  let whole = true;
  for (const k of [0, 1]) {
    const all = mx[k] - mn[k] <= 2 * half, a = all ? mn[k] : at[k] - half, b = all ? mx[k] : at[k] + half;
    if (!all) whole = false;
    lo.push(a - cell);
    n.push(Math.ceil((b - a) / cell) + 2);
  }
  const G = { nx: n[0], ny: n[1], nz: Math.ceil((mx[2] - mn[2]) / cell) + 2, dx: CELL, cell, dir: [1, 0], left: [0, 1], s0: lo[0], t0: lo[1], floor: mn[2] };
  const { stand } = await windVoxels(G, meshes, mpu, tick);
  for (let c = 0; c < stand.length; c++) if (!Number.isFinite(stand[c])) stand[c] = G.floor; // no ground modelled
  return { G, stand, mpu, at: [...at], whole };
}

// What is round the point p (model units, on the surface stood on): for each ray (anticlockwise from
// the model's x axis) t, the distance to the first building (m; REACH for none), h, its height
// above the point, sky, the skyline's angle (radians), and wake, how deep in the lee of whatever is that
// way (0 to 1). Null on a wall; roof: true on a roof, which it was not trained for.
export function lookRound(plan, p) {
  const { G, stand, mpu } = plan, { nx, ny, cell } = G, x0 = (p[0] - G.s0) / cell, y0 = (p[1] - G.t0) / cell;
  // On the ground there, or beside a wall, in the next column.
  let on = false;
  for (let j = -1; j <= 1 && !on; j++) for (let i = -1; i <= 1; i++) {
    const a = Math.floor(x0) + i, b = Math.floor(y0) + j;
    if (a >= 0 && b >= 0 && a < nx && b < ny ? Math.abs(stand[a + nx * b] - p[2]) * mpu < 1 : Math.abs(G.floor - p[2]) * mpu < 1) { on = true; break; }
  }
  if (!on) return null;
  const t = new Float32Array(RAYS).fill(REACH), h = new Float32Array(RAYS), sky = new Float32Array(RAYS), wake = new Float32Array(RAYS);
  let drops = 0;
  for (let r = 0; r < RAYS; r++) {
    const a = (r / RAYS) * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a);
    let level = p[2], base = null, start = 0, top = 0, met = false;
    const leave = () => {
      const H = (top - p[2]) * mpu;
      if (H <= 0) return;
      if (t[r] === REACH) { t[r] = start; h[r] = H; }
      sky[r] = Math.max(sky[r], Math.atan(H / start));
      wake[r] = Math.max(wake[r], Math.exp(-start / (4 * H)));
    };
    for (let d = START; d < REACH; d += CELL / 2) {
      const i = Math.floor(x0 + (dx * d) / CELL), j = Math.floor(y0 + (dy * d) / CELL);
      if (i < 0 || j < 0 || i >= nx || j >= ny) break;
      const z = stand[i + nx * j], up = (z - level) * mpu;
      if (base === null) {
        if (up > STEP_UP) { base = level; start = d; top = z; met = true; } else {
          if (up < -STEP_UP && !met) { met = true; drops++; }
          level = z;
        }
      } else if ((z - base) * mpu < STEP_UP) { leave(); base = null; level = z; } else if (z > top) top = z;
    }
    if (base !== null) leave();
  }
  return { t, h, sky, wake, roof: drops > 0.6 * RAYS };
}

// The network's inputs for the wind from `up` (radians from the model's x axis, towards where it
// blows from): each sector's means, from upwind round to its left. mirror: as if seen in a mirror.
export const FEATURES = SECTORS * 5;
export function pointFeatures(look, up, out = new Float32Array(FEATURES), mirror = false) {
  const per = RAYS / SECTORS, r0 = Math.round((up / (2 * Math.PI)) * RAYS);
  for (let s = 0; s < SECTORS; s++) {
    let near = 0, close = 0, high = 0, sky = 0, wake = 0;
    for (let k = 0; k < per; k++) {
      const o = s * per + k - (per - 1) / 2, r = (((r0 + (mirror ? -o : o)) % RAYS) + RAYS) % RAYS;
      near += Math.exp(-look.t[r] / 25); close += Math.exp(-look.t[r] / 6);
      high += Math.min(look.h[r], 60) / 20; sky += look.sky[r]; wake += look.wake[r];
    }
    out[s] = near / per; out[SECTORS + s] = close / per; out[2 * SECTORS + s] = high / per; out[3 * SECTORS + s] = sky / per; out[4 * SECTORS + s] = wake / per;
  }
  return out;
}

// The networks (several, averaged), unpacked from windpointmodel.js: each layer's weights as 16-bit
// whole numbers times a scale.
let nets = null;
function unpack() {
  const read = ({ n, scale, data }) => {
    const s = atob(data), out = new Float32Array(n);
    for (let i = 0; i < n; i++) { const v = s.charCodeAt(2 * i) | (s.charCodeAt(2 * i + 1) << 8); out[i] = (v > 32767 ? v - 65536 : v) * scale; }
    return out;
  };
  const M = WIND_POINT_MODEL;
  return { mean: read(M.mean), std: read(M.std), nets: M.nets.map((L) => L.map(({ w, b }) => ({ w: read(w), b: read(b) }))) };
}
// The speed ratio for a set of features.
export function speedRatio(f) {
  nets ??= unpack();
  let sum = 0;
  for (const net of nets.nets) {
    let x = new Float32Array(f.length);
    for (let i = 0; i < f.length; i++) x[i] = (f[i] - nets.mean[i]) / nets.std[i];
    net.forEach(({ w, b }, l) => {
      const y = Float32Array.from(b), m = b.length;
      for (let i = 0; i < x.length; i++) if (x[i]) for (let j = 0; j < m; j++) y[j] += x[i] * w[i * m + j];
      if (l < net.length - 1) for (let j = 0; j < m; j++) if (y[j] < 0) y[j] = 0;
      x = y;
    });
    sum += x[0];
  }
  return Math.min(2, Math.max(0.02, sum / nets.nets.length));
}
// The speed ratio at a point looked round (lookRound), for the wind from `up` (radians, as pointFeatures).
const buffer = new Float32Array(FEATURES);
export const ratioAt = (look, up) => (look.t.every((t) => t === REACH) ? 1 : speedRatio(pointFeatures(look, up, buffer)));
// How far off it usually is (two times in three), for an estimate of that size: found on sites kept
// out of the training.
export function ratioSpread(ratio) {
  const { at, off } = WIND_POINT_MODEL.spread;
  let i = 1;
  while (i < at.length - 1 && ratio > at[i]) i++;
  const k = Math.min(1, Math.max(0, (ratio - at[i - 1]) / (at[i] - at[i - 1])));
  return off[i - 1] + (off[i] - off[i - 1]) * k;
}

// The upwind direction for the wind from `from` (compass degrees), as pointFeatures takes it.
export const upwindAngle = (from, north) => { const v = sunVector(from, 0, north); return Math.atan2(v[1], v[0]); };

const WORDS = [[0.3, 'Very sheltered'], [0.6, 'Sheltered'], [0.85, 'Partly sheltered'], [1.1, 'About as in the open'], [Infinity, 'Windier than in the open']];
const inWords = (r) => WORDS.find(([to]) => r < to)[1];

// The widget. app gives what it needs from the viewer (see main.js).
export function createWindPointTool(app) {
  const $ = app.$;
  const W = {
    panel: false, source: 'epw', dir: 225, speed: 5, terrain: 'suburban', cursor: true,
    // The plan and the model it is of; making: the key of the one being made; look: the latest point
    // looked round, { key, look }.
    plan: null, planKey: null, making: null, look: null, drawn: null,
  };

  const fromEpw = () => W.source === 'epw' && app.hasEpw();
  function wind() {
    if (!fromEpw()) return { from: W.dir, speed: W.speed, epw: false };
    const w = app.weatherNow();
    return w && w.windDirection != null && w.windSpeed != null ? { from: w.windDirection, speed: w.windSpeed, epw: true } : null;
  }

  // The plan for the model as shown, good for the point p; null while it is being made.
  function planFor(p) {
    const key = app.modelKey(), P = W.plan;
    const far = P && !P.whole && Math.max(Math.abs(p[0] - P.at[0]), Math.abs(p[1] - P.at[1])) * P.mpu > MOVED;
    if (P && W.planKey === key && !far) return P;
    if (W.making === null) makePlan(key, p);
    // One for the same model still does while a nearer one is made.
    return P && W.planKey === key ? P : null;
  }
  async function makePlan(key, p) {
    W.making = key;
    const model = app.model, tick = () => new Promise((r) => setTimeout(r, 0));
    await tick(); // so that the widget can say so first
    let plan = null;
    try {
      const [mn, mx] = app.visibleBounds();
      if (app.model === model && mn.every(Number.isFinite)) plan = await pointPlan({ meshes: app.windMeshes(), mn, mx, at: p, mpu: app.mpu(), tick });
    } finally {
      if (W.making === key) W.making = null;
    }
    if (app.model !== model || key !== app.modelKey()) { app.redraw(); return; } // changed meanwhile: made again when next asked for
    W.plan = plan; W.planKey = key; W.look = null; W.drawn = null;
    sync();
    app.hoverRefresh();
  }

  // The estimate at p for the wind w: { ratio, off, mps, look }, or { missing: 'plan' | 'wall' | 'roof' }.
  function estimate(p, w, keep = false) {
    const plan = planFor(p);
    if (!plan) return { missing: 'plan' };
    const key = p.map((v) => (v * plan.mpu).toFixed(2)).join();
    const look = keep && W.look?.key === key ? W.look.look : lookRound(plan, p);
    if (keep) W.look = { key, look };
    if (!look) return { missing: 'wall' };
    if (look.roof) return { missing: 'roof' };
    const ratio = ratioAt(look, upwindAngle(w.from, app.north()));
    return { ratio, off: ratioSpread(ratio), mps: ratio * windOpen(W.terrain) * w.speed, look };
  }

  // --- The widget ---

  function toggle() {
    W.panel = !W.panel;
    W.drawn = null;
    $('windPointPanel').hidden = !W.panel;
    app.setToolOpen(W.panel);
    sync();
    app.hoverRefresh();
  }

  const scale = () => ColourScales.preferred('windRatio');

  // The ratio for the wind from each of 16 directions, as a rose: each wedge's length and colour.
  function roseSvg(look, from) {
    const R = 46, full = 1.4, wedges = [];
    const xy = (deg, r) => { const a = (deg * Math.PI) / 180; return `${(Math.sin(a) * r).toFixed(1)} ${(-Math.cos(a) * r).toFixed(1)}`; };
    for (let k = 0; k < 16; k++) {
      const deg = k * 22.5, v = ratioAt(look, upwindAngle(deg, app.north())), r = Math.max(2, (Math.min(v, full) / full) * R);
      wedges.push(`<path d="M0 0L${xy(deg - 10, r)}A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${xy(deg + 10, r)}Z" fill="${ColourScales.css(scale(), v)}"><title>From the ${compass16(deg)}: ${v.toFixed(2)} × open ground</title></path>`);
    }
    const open = (R / full).toFixed(1);
    return `<svg class="wp-rose" viewBox="-62 -62 124 124" role="img" aria-label="The speed ratio here for the wind from each direction">
      <circle class="ring" r="${R}"/>${wedges.join('')}<circle class="ring open" r="${open}"/>
      <path class="now" d="M0 ${-R - 1}l4.5 -8h-9Z" transform="rotate(${from.toFixed(1)})"/>
      <text y="-55">N</text><text x="56">E</text><text y="56">S</text><text x="-56">W</text></svg>`;
  }

  function sync() {
    if (!W.panel) return;
    const model = app.model, w = wind(), at = model ? app.point() : null;
    $('windPointSource').querySelector('[value="epw"]').disabled = !app.hasEpw();
    $('windPointSource').value = fromEpw() ? 'epw' : 'custom';
    $('windPointCustom').hidden = fromEpw();
    $('windPointDir').value = W.dir;
    $('windPointDirOut').value = `${compass16(W.dir)} · ${Math.round(W.dir)}°`;
    $('windPointSpeed').value = W.speed;
    $('windPointSpeedOut').value = `${W.speed.toFixed(1)} m/s`;
    $('windPointTerrain').value = W.terrain;
    $('windPointCursor').checked = W.cursor;
    app.setHtml($('windPointWind'), !w ? 'The weather file has no wind at this time. Choose <b>Set by hand</b>.'
      : w.epw ? `From the <b>${compass16(w.from)}</b> (${Math.round(w.from)}°) at <b>${w.speed.toFixed(1)} m/s</b>, 10 m up, at ${app.whenText()}` : '');
    const e = at && w ? estimate(at.p, w, true) : null, read = $('windPointRead');
    read.style.setProperty('--cat', e?.ratio != null ? ColourScales.css(scale(), e.ratio) : 'transparent');
    app.setHtml(read, !model ? '<span class="fine">Open a model to see the wind in it.</span>'
      : !at ? app.placeHtml()
        : !e ? '<span class="fine">No wind to work from.</span>'
          : e.missing === 'plan' ? '<span class="fine">Reading the model…</span>'
            : e.missing ? `<span class="fine">${e.missing === 'roof' ? 'On a roof: it only covers the ground so far.' : 'Not on the ground there.'}</span>`
              : `<div class="wp-main"><b>${e.mps.toFixed(1)}</b> m/s <span class="wp-word">${inWords(e.ratio)}</span></div>
      <div class="fine">${e.ratio.toFixed(2)} × open ground, probably ${Math.max(0, e.ratio - e.off).toFixed(1)} to ${(e.ratio + e.off).toFixed(1)}</div>`);
    app.setHtml($('windPointWhere'), at ? `${at.who}, ${WIND_PEDESTRIAN} m up · a quick estimate, not a simulation` : '');
    app.setHtml($('windPointRose'), e?.look ? `${roseSvg(e.look, w.from)}<div class="fine">How this spot takes the wind from each direction. The ring is open ground; the arrow is the wind now.</div>` : '');
    const cfd = e?.look && app.cfdAt(at.p);
    app.setHtml($('windPointCfd'), !cfd ? '' : Math.abs(((cfd.from - w.from + 540) % 360) - 180) > 12
      ? `The CFD widget's run is for the wind from the ${compass16(cfd.from)}, so it can't be compared.`
      : `CFD widget here: <b>${cfd.ratio.toFixed(2)}</b> × open ground${cfd.done ? '' : ' so far'} (this estimate: ${e.ratio.toFixed(2)})`);
  }

  // Each frame drawn: works it out again if the place, the wind, the model or a CFD run has changed.
  function frame() {
    if (!W.panel || !app.model) return;
    const now = performance.now();
    const w = wind(), at = app.point(), cfd = at && app.cfdAt(at.p);
    const key = [at?.who, at?.p.map((v) => v.toFixed(3)), w?.from, w?.speed, app.modelKey(), app.north(), W.making, cfd?.ratio, cfd?.done].join('|');
    if (W.drawn?.key === key || now - (W.drawn?.at || 0) < 100) { if (W.drawn && W.drawn.key !== key) app.later(); return; }
    W.drawn = { key, at: now };
    sync();
  }

  function reset() {
    W.plan = W.planKey = W.look = W.drawn = null;
    sync();
  }

  function help() {
    app.Dialog.open({ title: 'Wind at a point', html: true, width: 460, body: `<p>A quick estimate of the wind where the selected person stands, where you are while walking, or under the cursor, 1.5 m above the ground. It is there at once, where <b>Wind (CFD-lite)</b> takes seconds or minutes.</p>
      <p><b>How it works</b>: it looks round the point at how far off the buildings are and how tall, compared with where the wind comes from. A small model, trained on runs of the CFD widget's solver over ${WIND_POINT_MODEL.sites} made-up sites, turns that into the <b>speed ratio</b>: the wind there as a share of what it would be in the open. The speed in m/s takes the site's terrain into account, as the CFD widget does.</p>
      <p><b>How far to trust it</b>: on sites it had not seen, it was ${WIND_POINT_MODEL.error.toFixed(2)} off the solver's speed ratio on average. "Probably" gives the range the solver's answer falls in about two times in three. The solver itself has not been checked against measurements yet.</p>
      <p><b>The rose</b> shows the speed ratio here for the wind from each direction. Long wedges are the directions this spot is open to.</p>
      <p>What it leaves out:</p>
      <ul><li>Trees, and canopies or anything else overhead.</li><li>Roofs, balconies and other places off the ground.</li><li>Hills: slopes are followed, but not how they turn or speed up the wind. It was trained on level ground.</li>
      <li>Buildings more than 250 m away.</li></ul>
      <p>If the CFD widget has been run for about the same wind direction, its result at the same spot is shown for comparison. Nothing else uses these figures: thermal comfort still goes by its wind factor.</p>` });
  }

  function bind() {
    const on = (id, type, f) => $(id).addEventListener(type, f);
    on('windPointClose', 'click', () => W.panel && toggle());
    on('windPointHelp', 'click', help);
    const changed = (set) => (e) => { set(e.target); W.drawn = null; sync(); app.hoverRefresh(); };
    on('windPointSource', 'change', changed((el) => { W.source = el.value; }));
    on('windPointDir', 'input', changed((el) => { W.dir = +el.value; }));
    on('windPointSpeed', 'input', changed((el) => { W.speed = +el.value; }));
    $('windPointTerrain').innerHTML = WIND_TERRAINS.map((t) => `<option value="${t.id}" title="${t.title}">${t.label}</option>`).join('');
    on('windPointTerrain', 'change', changed((el) => { W.terrain = el.value; }));
    on('windPointCursor', 'change', changed((el) => { W.cursor = el.checked; }));
    on('windPointRead', 'click', (e) => { if (e.target.closest('[data-place]')) app.placePerson(); });
  }

  // For the readout under the cursor: a section of its card for the spot p, or null.
  function readAt(p) {
    const w = wind(), e = w && estimate(p, w);
    if (!e || e.ratio == null) return null;
    return { title: 'Wind (quick estimate)', foot: `Wind from ${compass16(w.from)}, ${WIND_PEDESTRIAN} m up`, rows: [
      { label: 'Wind speed', value: `about ${e.mps.toFixed(1)} m/s`, on: true, swatch: ColourScales.css(scale(), e.ratio) },
      { label: 'Speed ratio', value: `${e.ratio.toFixed(2)} ± ${e.off.toFixed(1)} × open ground`, on: false, swatch: null }] };
  }

  return { state: W, bind, toggle, sync, frame, reset, readAt, live: () => W.panel && W.cursor && !!app.model };
}

// What a CFD run (wind.js's state.run) holds at p, for comparison: { ratio, from, done }, or null.
export function cfdRunAt(r, p) {
  if (!r?.ratio) return null;
  const c = windColumnAt(r.grid, p[0], p[1]), top = c < 0 ? NaN : r.mapTops[c];
  return Number.isFinite(top) && Number.isFinite(r.ratio[c]) && Math.abs(p[2] - top) <= 1.5 * r.grid.cell ? { ratio: r.ratio[c], from: r.from, done: r.done } : null;
}
