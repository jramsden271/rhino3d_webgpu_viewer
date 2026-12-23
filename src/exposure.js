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

// The sky domes for irradiance (EXPOSURE_DOMES): Tregenza's 145 patches, in 7 bands of 12° of
// altitude from the horizon (30, 30, 24, 24, 18, 12 and 6 patches round) and a cap at the zenith;
// or Reinhart's subdivision of it, 577 patches, each band split in two in altitude and each patch
// in two round (as Radiance's reinhart.cal, MF 2). The sun is counted at the centre of the patch it
// is in, so the finer dome puts it nearer where it is (within about 3°, not 6°).
export const EXPOSURE_DOMES = [
  { id: 'tregenza', mf: 1, label: '145 patches' },
  { id: 'reinhart', mf: 2, label: '577 patches' },
];
// The sky's brightness over the dome (EXPOSURE_SKIES): Perez's all-weather model, brighter round
// the sun and towards the horizon as the weather says; or even all over (isotropic).
export const EXPOSURE_SKIES = [
  { id: 'perez', label: 'Perez' },
  { id: 'even', label: 'Even' },
];

// Light reflected from the ground, for irradiance: the shares of the global horizontal radiation that
// the ground sends back (0: none counted). 0.2 is the usual assumption, as in Ladybug.
export const EXPOSURE_GROUNDS = [
  { id: 0, label: 'None' },
  { id: 0.1, label: '0.1 (asphalt)' },
  { id: 0.2, label: '0.2 (typical)' },
  { id: 0.3, label: '0.3 (concrete)' },
  { id: 0.5, label: '0.5 (very pale)' },
  { id: 0.8, label: '0.8 (fresh snow)' },
];

// The patches of a sky dome (EXPOSURE_DOMES id). Each: { dir (model space, towards it), alt, az
// (degrees, of its centre), omega (its solid angle, steradians) }.
const TREGENZA = [30, 30, 24, 24, 18, 12, 6];
export function skyPatches(north, dome = 'tregenza') {
  const mf = (EXPOSURE_DOMES.find((d) => d.id === dome) || EXPOSURE_DOMES[0]).mf;
  const out = [], rad = Math.PI / 180, band = 90 / (7 * mf + 0.5);
  for (let r = 0; r < 7 * mf; r++) {
    const n = TREGENZA[Math.floor(r / mf)] * mf, a0 = band * r, alt = a0 + band / 2;
    const omega = (2 * Math.PI * (Math.sin((a0 + band) * rad) - Math.sin(a0 * rad))) / n;
    for (let k = 0; k < n; k++) out.push({ alt, az: (360 * k) / n, omega, dir: sunVector((360 * k) / n, alt, north) });
  }
  out.push({ alt: 90, az: 0, omega: 2 * Math.PI * (1 - Math.sin((90 - band / 2) * rad)), dir: [0, 0, 1] });
  return out;
}

// Perez's all-weather sky (Perez, Seals and Michalsky, 1993), as Radiance's gendaymtx uses it:
// the coefficients a to e, each x1 + x2·Z + Δ·(x3 + x4·Z), for the 8 bins of sky clearness ε.
const PEREZ_BINS = [1.065, 1.23, 1.5, 1.95, 2.8, 4.5, 6.2];
const PEREZ = [
  [1.3525, -0.2576, -0.269, -1.4366, -0.767, 0.0007, 1.2734, -0.1233, 2.8, 0.6004, 1.2375, 1, 1.8734, 0.6297, 0.9738, 0.2809, 0.0356, -0.1246, -0.5718, 0.9938],
  [-1.2219, -0.773, 1.4148, 1.1016, -0.2054, 0.0367, -3.9128, 0.9156, 6.975, 0.1774, 6.4477, -0.1239, -1.5798, -0.5081, -1.7812, 0.108, 0.2624, 0.0672, -0.219, -0.4285],
  [-1.1, -0.2515, 0.8952, 0.0156, 0.2782, -0.1812, -4.5, 1.1766, 24.7219, -13.0812, -37.7, 34.8438, -5, 1.5218, 3.9229, -2.6204, -0.0156, 0.1597, 0.4199, -0.5562],
  [-0.5484, -0.6654, -0.2672, 0.7117, 0.7234, -0.6219, -5.6812, 2.6297, 33.3389, -18.3, -62.25, 52.0781, -3.5, 0.0016, 1.1477, 0.1062, 0.4659, -0.3296, -0.0876, -0.0329],
  [-0.6, -0.3566, -2.5, 2.325, 0.2937, 0.0496, -5.6812, 1.8415, 21, -4.7656, -21.5906, 7.2492, -3.5, -0.1554, 1.4062, 0.3988, 0.0032, 0.0766, -0.0656, -0.1294],
  [-1.0156, -0.367, 1.0078, 1.4051, 0.2875, -0.5328, -3.85, 3.375, 14, -0.9999, -7.1406, 7.5469, -3.4, -0.1078, -1.075, 1.5702, -0.0672, 0.4016, 0.3017, -0.4844],
  [-1, 0.0211, 0.5025, -0.5119, -0.3, 0.1922, 0.7023, -1.6317, 19, -5, 1.2438, -1.9094, -4, 0.025, 0.3844, 0.2656, 1.0468, -0.3788, -2.4517, 1.4656],
  [-1.05, 0.0289, 0.426, 0.359, -0.325, 0.1156, 0.7781, 0.0025, 31.0625, -14.5, -46.1148, 55.375, -7.2312, 0.405, 13.35, 0.6234, 1.5, -0.6426, 1.8564, 0.5636],
];

// The relative brightness of each patch of a Perez sky, for the sun at zenith angle z (radians)
// in direction s, direct normal and diffuse horizontal radiation dni and dhi (W/m²), on day of the
// year doy. Into out (one for each patch); null when there is no diffuse.
export function perezSky(patches, s, z, dni, dhi, doy, out = new Float64Array(patches.length)) {
  if (!(dhi > 0)) return null;
  const zd = (z * 180) / Math.PI, z3 = 1.041 * z ** 3;
  // Air mass (Kasten), the radiation outside the atmosphere, the sky's brightness Δ and clearness ε
  // (kept within the model's range, as gendaymtx does).
  const m = 1 / (Math.cos(z) + 0.15 * Math.pow(Math.max(93.885 - zd, 1e-3), -1.253));
  const i0 = 1367 * (1 + 0.033 * Math.cos((2 * Math.PI * doy) / 365));
  const delta = Math.min(0.6, Math.max(0.01, (dhi * m) / i0));
  const eps = Math.min(12.01, Math.max(1, ((dhi + dni) / dhi + z3) / (1 + z3)));
  let bin = 0;
  while (bin < PEREZ_BINS.length && eps >= PEREZ_BINS[bin]) bin++;
  const k = PEREZ[bin], f = (j) => k[j] + k[j + 1] * z + delta * (k[j + 2] + k[j + 3] * z);
  const a = f(0), b = f(4), e = f(16);
  const c = bin === 0 ? Math.exp(Math.pow(delta * (k[8] + k[9] * z), k[10])) - k[11] : f(8);
  const d = bin === 0 ? -Math.exp(delta * (k[12] + k[13] * z)) + k[14] + delta * k[15] : f(12);
  for (let i = 0; i < patches.length; i++) {
    const p = patches[i], v = p.dir, cg = Math.max(-1, Math.min(1, v[0] * s[0] + v[1] * s[1] + v[2] * s[2]));
    const g = Math.acos(cg), ct = Math.max(Math.sin((p.alt * Math.PI) / 180), 0.01);
    out[i] = Math.max(0, (1 + a * Math.exp(b / ct)) * (1 + c * Math.exp(d * g) + e * cg * cg));
  }
  return out;
}

// The cumulative sky over a period: for each patch, the radiation from it summed over the times
// (W/m², falling square-on on a surface facing it; divide by the count of times for the mean).
// direct: each time's sun (direct normal radiation) goes to the patch it is in. diffuse: the
// sky's (diffuse horizontal radiation) spread over the dome by sky (EXPOSURE_SKIES id: Perez's
// all-weather sky, or even), so that a level surface with the whole sky in view gets all of it.
// weatherAt(doy, hour): the weather file's { directNormal, diffuseHorizontal } then, or null.
// Also the summed diffuse horizontal (dhi), and global horizontal (ghi: with the direct on a level
// surface, by the sun's own height rather than its patch's).
export function exposureSkyMatrix(times, weatherAt, loc, patches, sky = 'even') {
  const n = patches.length, direct = new Float64Array(n), diffuse = new Float64Array(n), rad = Math.PI / 180;
  const level = patches.map((p) => p.omega * Math.sin(p.alt * rad)), levelSum = level.reduce((a, v) => a + v, 0);
  const lum = new Float64Array(n);
  let dhi = 0, ghi = 0, even = 0;
  for (const { doy, hour } of times) {
    const w = weatherAt(doy, hour);
    if (!w) continue;
    const h = Math.max(0, w.diffuseHorizontal || 0), dni = Math.max(0, w.directNormal || 0);
    dhi += h; ghi += h;
    const p = h || dni ? solarPosition({ ...loc, doy, hour }) : null;
    const s = p && p.altitude > 0 ? sunVector(p.azimuth, p.altitude, loc.north) : null;
    if (s && dni) {
      let best = 0, near = -2;
      for (let i = 0; i < n; i++) {
        const d = patches[i].dir, c = d[0] * s[0] + d[1] * s[1] + d[2] * s[2];
        if (c > near) { near = c; best = i; }
      }
      direct[best] += dni;
      ghi += dni * Math.sin(p.altitude * rad);
    }
    // Perez needs the sun up; with it down (twilight), the sky is taken as even.
    if (!h || sky !== 'perez' || !s) { even += h; continue; }
    perezSky(patches, s, (90 - p.altitude) * rad, dni, h, doy, lum);
    let norm = 0;
    for (let i = 0; i < n; i++) norm += lum[i] * level[i];
    if (!(norm > 0)) { even += h; continue; }
    for (let i = 0; i < n; i++) diffuse[i] += (h * lum[i] * patches[i].omega) / norm;
  }
  for (let i = 0; i < n; i++) diffuse[i] += (even * patches[i].omega) / levelSum;
  return { direct, diffuse, dhi, ghi };
}

// The light the ground reflects onto each point, from the points' unit normals (x, y, z in turn): the
// horizontal ground all round is taken to be in the open, lit by ghi (global horizontal radiation), and to send
// back the share reflectance of it evenly in all directions. A surface sees it over (1 - nz) / 2 of
// its view: none facing up, half for a wall, all facing down. As Ladybug's ground hemisphere, but
// nothing blocks it: the model's own ground would, and it is the ground meant.
export function groundReflected(nrm, ghi, reflectance) {
  const out = new Float32Array(nrm.length / 3), full = ghi * reflectance;
  for (let i = 0; i < out.length; i++) out[i] = (full * (1 - Math.max(-1, Math.min(1, nrm[i * 3 + 2])))) / 2;
  return out;
}

// Finding the point of a surface (from exposureSurface) nearest a place, for the readout under the
// cursor: its points hashed into cubes the size of cell (model units; the grid spacing suits).
// nearest(p, maxDist) gives the index of the nearest point within maxDist of p (which must be at most
// cell), or -1.
export function exposurePointIndex({ pos }, cell) {
  // A spatial hash in typed arrays (quick to build for millions of points): each cube's points are
  // in one bucket, which other cubes may share (their points are further off, so no harm).
  const n = pos.length / 3;
  let size = 1;
  while (size < 2 * n) size *= 2;
  const mask = size - 1, hash = (i, j, k) => (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791)) & mask;
  const at = (v) => hash(Math.floor(pos[v * 3] / cell), Math.floor(pos[v * 3 + 1] / cell), Math.floor(pos[v * 3 + 2] / cell));
  const start = new Uint32Array(size + 1), items = new Uint32Array(n), keys = new Uint32Array(n);
  for (let v = 0; v < n; v++) start[(keys[v] = at(v)) + 1]++;
  for (let b = 0; b < size; b++) start[b + 1] += start[b];
  const fill = start.slice(0, size);
  for (let v = 0; v < n; v++) items[fill[keys[v]]++] = v;
  return {
    nearest(p, maxDist) {
      const ci = Math.floor(p[0] / cell), cj = Math.floor(p[1] / cell), ck = Math.floor(p[2] / cell), seen = new Set();
      let best = -1, bd = maxDist * maxDist;
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (let k = ck - 1; k <= ck + 1; k++) {
        const b = hash(i, j, k);
        if (seen.has(b)) continue;
        seen.add(b);
        for (let s = start[b]; s < start[b + 1]; s++) {
          const v = items[s], d = (pos[v * 3] - p[0]) ** 2 + (pos[v * 3 + 1] - p[1]) ** 2 + (pos[v * 3 + 2] - p[2]) ** 2;
          if (d <= bd) { bd = d; best = v; }
        }
      }
      return best;
    },
  };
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
// or { error } ('outside': nothing within r; 'tooMany': more than maxPoints).
export function exposureSurface(objects, { spacing, points = 0, flip, upOnly, lift, weldTol, within = null, maxPoints = EXPOSURE_MAX_POINTS }) {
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
  const refine = (s) => {
    const r = Meshes.refine(joined, s, maxPoints);
    return r && within ? Meshes.keepWithin(r, within.x, within.y, within.r) : r;
  };
  let fine = null;
  if (!points) {
    if (exposurePointEstimate(area, spacing) > maxPoints * 1.5) return { error: 'tooMany', area };
    fine = refine(spacing);
    if (!fine) return { error: 'tooMany', area };
  } else {
    // Given points: the count a spacing gives depends on the triangles. Each edge is halved until it
    // is short enough, so long thin triangles, or how the edges fall, can give several times the
    // estimate. Try again at a spacing scaled from the count that came out, while it is well off;
    // over the cap (the count unknown), at twice the spacing (about a quarter of the points). Keep
    // the closest to the count wanted.
    spacing = exposureSpacingFor(within ? areaWithin(joined, within) : area, points);
    let best = Infinity, bestSpacing = 0;
    for (let k = 0; k < 6; k++) {
      const got = refine(spacing);
      if (!got) { spacing *= 2; continue; }
      const n = got.pos.length / 3, off = Math.abs(Math.log(n / points));
      if (!n || off < best) { fine = got; best = off; bestSpacing = spacing; }
      if (!n || (n <= points * 1.4 && n >= points / 1.4)) break;
      spacing *= Math.sqrt(n / points);
    }
    if (!fine) return { error: 'tooMany', area };
    spacing = bestSpacing;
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
