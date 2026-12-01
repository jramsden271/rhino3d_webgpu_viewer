// Sun exposure: how often each part of some surfaces can see the sun over a period, ignoring
// cloud. The surfaces are a layer's objects, joined and cut into small triangles (mesh.js) whose
// corners are the points tested; the renderer tests them against the model, as seen from the sun
// at each time.

import { mulRM } from './extract.js';
import { dateFromDayOfYear, dayOfYear, daysInYear, solarPosition, sunVector } from './sun.js';
import { Meshes } from './mesh.js';

export const EXPOSURE_STEPS = [5, 10, 15, 20, 30, 60]; // minutes between times
export const EXPOSURE_SPACINGS = [0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10]; // metres between points, at most
// Spacings worked out from the area tested, to give about this many points.
export const EXPOSURE_AUTO_SPACINGS = [
  { id: 'coarse', label: 'Coarse', points: 1e4 },
  { id: 'medium', label: 'Medium', points: 1e5 },
  { id: 'fine', label: 'Fine', points: 1e6 },
];
export const EXPOSURE_RADII = [0, 10, 25, 50, 100, 200, 500]; // metres round the picked point (0: all of the layer)
// The most points a surface may have. Not a GPU limit (that is about 4.2 million, the most one
// compute pass can take): preparing the surface freezes the page, for a few seconds at this size,
// and splitting normals at sharp edges can add points after this check and briefly needs a lot of
// memory, so this leaves room.
const EXPOSURE_MAX_POINTS = 2e6;
export const EXPOSURE_LIFT = 0.03; // metres: the results are drawn this far in front of the surface
// Metres, at most, across a texel of the depth maps from the sun. Not tied to the grid spacing:
// each point is tested a texel or two off its surface, and at a coarse spacing that would lift
// points under a canopy out into the sun.
export const EXPOSURE_TEXEL = 0.25;
const EXPOSURE_UP_ONLY = 45; // degrees from straight up, at most, for Ground/roof only

// The periods offered round the Date and Time widgets' date and time, both ends included. A date span
// runs on round the end of the year (the sun's path repeats), so 1 January ±3 days starts on
// 29 December; a time span stops at the ends of the day.
export const EXPOSURE_DATE_SPANS = [
  { id: 'day', label: 'Single day', half: 0 },
  { id: 'week', label: '1 week (±3 days)', half: 3 },
  { id: 'month', label: '1 month (±15 days)', half: 15 },
  { id: 'quarter', label: '3 months (±45 days)', half: 45 },
  { id: 'calendar', label: 'Calendar month' },
  { id: 'year', label: 'All year' },
];
export const EXPOSURE_TIME_SPANS = [
  { id: 'now', label: 'Current time', half: 0 },
  { id: 'hour', label: '1 hour (±30 min)', half: 0.5 },
  { id: 'hours3', label: '3 hours (±1.5 h)', half: 1.5 },
  { id: 'hours6', label: '6 hours (±3 h)', half: 3 },
  { id: 'day', label: 'All day' },
];

// The days of a date span round doy, in order from the first: [doy, ...] (1-based).
export function exposureDays(span, doy, year) {
  const n = daysInYear(year), wrap = (d) => ((d - 1 + n) % n) + 1;
  if (span === 'year') return Array.from({ length: n }, (_, i) => i + 1);
  if (span === 'calendar') {
    const { month } = dateFromDayOfYear(year, doy), first = dayOfYear(year, month, 1);
    const last = month === 12 ? n : dayOfYear(year, month + 1, 1) - 1;
    return Array.from({ length: last - first + 1 }, (_, i) => first + i);
  }
  const half = EXPOSURE_DATE_SPANS.find((s) => s.id === span)?.half ?? 0;
  return Array.from({ length: 2 * half + 1 }, (_, i) => wrap(doy - half + i));
}

// The hours of a time span round hour: [from, to], within the day.
export function exposureHours(span, hour) {
  if (span === 'day') return [0, 24];
  const half = EXPOSURE_TIME_SPANS.find((s) => s.id === span)?.half ?? 0;
  return [Math.max(0, hour - half), Math.min(24, hour + half)];
}

// The times in a period, as [{ doy, hour }]: each of days (a list), at hours from the first to the
// last of hours every step minutes, both ends included.
export function exposureTimes({ days, hours, step }) {
  const [h0, h1] = [Math.min(...hours), Math.max(...hours)];
  const m0 = Math.round(h0 * 60), m1 = Math.round(h1 * 60), out = [];
  for (const doy of days) for (let m = m0; m <= m1; m += step) out.push({ doy, hour: m / 60 });
  return out;
}

// The sun's directions in model space at the times when it is up. loc: { lat, lon, utcOffset,
// year, north }.
export function exposureSunDirs(times, loc) {
  const dirs = [];
  for (const { doy, hour } of times) {
    const p = solarPosition({ ...loc, doy, hour });
    if (p.altitude > 0) dirs.push(sunVector(p.azimuth, p.altitude, loc.north));
  }
  return dirs;
}

// The sky dome for irradiance: Tregenza's 145 patches, in bands of 12° of altitude from the
// horizon (30, 30, 24, 24, 18, 12 and 6 patches round), and a cap at the zenith. Each:
// { dir (model space, towards it), alt, az (degrees), omega (its solid angle, steradians) }.
const TREGENZA = [30, 30, 24, 24, 18, 12, 6];
export function skyPatches(north) {
  const out = [], rad = Math.PI / 180;
  TREGENZA.forEach((n, r) => {
    const a0 = 12 * r, alt = a0 + 6, omega = (2 * Math.PI * (Math.sin((a0 + 12) * rad) - Math.sin(a0 * rad))) / n;
    for (let k = 0; k < n; k++) out.push({ alt, az: (360 * k) / n, omega, dir: sunVector((360 * k) / n, alt, north) });
  });
  out.push({ alt: 90, az: 0, omega: 2 * Math.PI * (1 - Math.sin(84 * rad)), dir: [0, 0, 1] });
  return out;
}

// The cumulative sky over a period: for each patch, the radiation from it summed over the times
// (W/m², falling square-on on a surface facing it; divide by the count of times for the mean).
// direct: each time's sun (direct normal radiation) goes to the patch it is in. diffuse: the
// sky's (diffuse horizontal radiation) spread over the dome as an even (isotropic) sky, so that a
// level surface with the whole sky in view gets all of it. weatherAt(doy, hour): the weather
// file's { directNormal, diffuseHorizontal } then, or null. Also the summed diffuse horizontal.
export function exposureSkyMatrix(times, weatherAt, loc, patches) {
  const n = patches.length, direct = new Float64Array(n), diffuse = new Float64Array(n), rad = Math.PI / 180;
  let dhi = 0;
  for (const { doy, hour } of times) {
    const w = weatherAt(doy, hour);
    if (!w) continue;
    dhi += Math.max(0, w.diffuseHorizontal || 0);
    const dni = Math.max(0, w.directNormal || 0);
    if (!dni) continue;
    const p = solarPosition({ ...loc, doy, hour });
    if (p.altitude <= 0) continue;
    const s = sunVector(p.azimuth, p.altitude, loc.north);
    let best = 0, near = -2;
    for (let i = 0; i < n; i++) {
      const d = patches[i].dir, c = d[0] * s[0] + d[1] * s[1] + d[2] * s[2];
      if (c > near) { near = c; best = i; }
    }
    direct[best] += dni;
  }
  const level = patches.reduce((a, p) => a + p.omega * Math.sin(p.alt * rad), 0);
  for (let i = 0; i < n; i++) diffuse[i] = (dhi * patches[i].omega) / level;
  return { direct, diffuse, dhi };
}

// Area-weighted statistics of values at a surface's points: { area, mean, max }.
export function exposureAreaStats({ pos, idx }, values) {
  let area = 0, sum = 0, max = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const i = idx[t], j = idx[t + 1], k = idx[t + 2], a = i * 3, b = j * 3, c = k * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const s = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    area += s;
    sum += (s * (values[i] + values[j] + values[k])) / 3;
  }
  for (let i = 0; i < values.length; i++) if (values[i] > max) max = values[i];
  return { area, mean: area > 0 ? sum / area : 0, max };
}

// The meshes of the objects wanted: [{ pos, idx, xf }], one list for each object (a block
// instance's geometry all goes with it). want(o, i): whether object i is wanted, such as for being on
// a chosen layer; skip(i): leave out object i (hidden). Hatches are left out while they are not shown
// (model.showHatches false).
export function exposureMeshes(model, want, skip) {
  const out = [];
  const walk = (defId, xf, list, depth, active) => {
    const def = model.defs.get(defId);
    if (!def || depth > 24 || active.has(defId)) return;
    active.add(defId);
    for (const e of def.entries) {
      if (e.hatch && model.showHatches === false) continue;
      if (e.k === 'inst') walk(e.idef, mulRM(xf, e.xf), list, depth + 1, active);
      else if (e.k === 'mesh') for (const p of e.parts) list.push({ pos: p.pos, idx: p.idx, xf });
    }
    active.delete(defId);
  };
  model.objects.forEach((o, i) => {
    if (!want(o, i) || skip(i) || (o.hatch && model.showHatches === false)) return;
    const list = [];
    if (o.k === 'mesh') for (const p of o.parts) list.push({ pos: p.pos, idx: p.idx, xf: o.xf });
    else if (o.k === 'inst') walk(o.idef, o.xf, list, 0, new Set());
    if (list.length) out.push(list);
  });
  return out;
}

// A rough count of the points a spacing gives on an area (from refining test surfaces), and the
// spacing that gives about that many.
const POINTS_PER_SQUARE = 2.6;
export const exposurePointEstimate = (area, spacing) => (POINTS_PER_SQUARE * area) / (spacing * spacing);
export const exposureSpacingFor = (area, points) => Math.sqrt((POINTS_PER_SQUARE * area) / points);

// The surface to test: objects (from exposureMeshes) each turned to face up, or down with flip
// (one facing as much down as up, such as a closed object or a wall, keeps the file's sides, or the
// others with flip), then joined and cut so that no edge is longer than spacing (or, given points instead, the
// spacing that gives about that many points on the area tested). upOnly keeps
// only the faces that, turned up, face within EXPOSURE_UP_ONLY of straight up (before flip). Lengths
// are in model units. within { x, y, r }: only the parts within r of (x, y) in plan (cut to a
// square round it first, so that a big face is not refined all over). Gives
// { pos, nrm (Float32Arrays, at the surface), shown (positions lift in front of it), idx, area, spacing }
// or { error } ('outside': nothing within r).
export function exposureSurface(objects, { spacing, points = 0, flip, upOnly, lift, weldTol, within = null }) {
  if (!objects.length) return { error: 'empty' };
  const faced = objects.map((list) => {
    const m = Meshes.join(list), step = Math.max(1, Math.floor(m.idx.length / 3 / 2000));
    const z = Meshes.areaNormal(m, step)[2], up = Math.abs(z) < 0.01 * Meshes.area(m, step) || z > 0;
    let faced = up ? m : Meshes.flip(m);
    if (upOnly) faced = Meshes.keepFacing(faced, [0, 0, 1], EXPOSURE_UP_ONLY);
    if (within) faced = Meshes.clipBox(faced, within.x - within.r, within.y - within.r, within.x + within.r, within.y + within.r);
    return flip ? Meshes.flip(faced) : faced;
  });
  const joined = Meshes.weld(Meshes.join(faced), weldTol), area = Meshes.area(joined);
  if (!joined.idx.length) return { error: within ? 'outside' : upOnly ? 'noneUp' : 'empty' };
  if (points) spacing = exposureSpacingFor(within ? areaWithin(joined, within) : area, points);
  if (exposurePointEstimate(area, spacing) > EXPOSURE_MAX_POINTS * 1.5) return { error: 'tooMany', area };
  let fine = Meshes.refine(joined, spacing, EXPOSURE_MAX_POINTS);
  if (!fine) return { error: 'tooMany', area };
  if (within) fine = Meshes.keepWithin(fine, within.x, within.y, within.r);
  // Given points, once more at a spacing scaled from the count that came out, if it is well off
  // (long thin triangles, or how the edges fall, can give twice as many).
  const n = fine.pos.length / 3;
  if (points && (n > points * 1.4 || n < points / 1.4)) {
    const again = Meshes.refine(joined, spacing * Math.sqrt(n / points), EXPOSURE_MAX_POINTS);
    if (again) {
      spacing *= Math.sqrt(n / points);
      fine = within ? Meshes.keepWithin(again, within.x, within.y, within.r) : again;
    }
  }
  if (!fine.idx.length) return { error: 'outside' };
  const m = Meshes.sortVertices(Meshes.splitNormals(fine)), nrm = m.nrm, pos = Float32Array.from(m.pos), shown = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i++) shown[i] = pos[i] + nrm[i] * lift;
  return { pos, nrm, shown, idx: m.idx, area, spacing };
}

// The area of a surface (cut to the square round within) inside its circle: cut coarsely first, so
// that the circle's edge goes through small triangles. The square's area times π/4 if that is too much.
function areaWithin(m, { x, y, r }) {
  const coarse = Meshes.refine(m, r / 20, 2e5);
  return coarse ? Meshes.area(Meshes.keepWithin(coarse, x, y, r)) : (Meshes.area(m) * Math.PI) / 4;
}

// The area of a surface (from exposureSurface) and how much of it is in sun on average, from the
// percentage at each point (values), in model units squared.
export function exposureSummary({ pos, idx }, values) {
  let area = 0, exposed = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const i = idx[t], j = idx[t + 1], k = idx[t + 2], a = i * 3, b = j * 3, c = k * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const s = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    area += s;
    exposed += (s * (Math.min(100, values[i]) + Math.min(100, values[j]) + Math.min(100, values[k]))) / 300;
  }
  return { area, exposed };
}
