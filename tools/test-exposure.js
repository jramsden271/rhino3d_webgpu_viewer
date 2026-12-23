// Checks the analysis meshes and sun exposure periods (src/mesh.js, src/exposure.js):  node tools/test-exposure.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { Meshes, exposureTimes, exposureDays, exposureHours, exposureSunDirs, exposureSurface, exposureMeshes, exposurePointEstimate, exposureSummary, dayOfYear } = { ...require('../src/sun.js'), ...require('../src/mesh.js'), ...require('../src/exposure.js') };

const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
// Each edge of a mesh, with how many triangles use it.
const edges = ({ idx }) => {
  const e = new Map();
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = idx[t + k], b = idx[t + (k + 1) % 3], key = Math.min(a, b) + ',' + Math.max(a, b);
    e.set(key, (e.get(key) || 0) + 1);
  }
  return e;
};
const longest = ({ pos, idx }) => {
  let m = 0;
  for (let t = 0; t < idx.length; t++) {
    const a = idx[t] * 3, b = idx[t - (t % 3) + ((t % 3) + 1) % 3] * 3;
    m = Math.max(m, Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2]));
  }
  return m;
};
const boundary = (m) => [...edges(m).values()].filter((n) => n === 1).length;
// The length of the outline: the edges used by one triangle only.
const outline = (m) => [...edges(m)].filter(([, n]) => n === 1).reduce((s, [k]) => {
  const [a, b] = k.split(',').map((v) => v * 3), p = m.pos;
  return s + Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]);
}, 0);

// A 10 x 1 sliver as two triangles, the way Rhino meshes a long strip.
const strip = { pos: [0, 0, 0, 10, 0, 0, 10, 1, 0, 0, 1, 0], idx: [0, 1, 2, 0, 2, 3] };
const r = Meshes.refine(strip, 0.5);
assert.ok(longest(r) <= 0.5 + 1e-12, 'no edge longer than asked');
assert.ok(near(Meshes.area(r), 10), 'the same area');
assert.ok([...edges(r).values()].every((n) => n <= 2), 'every edge between at most two triangles');
assert.ok(near(outline(r), 22), `no cracks inside: the outline is the strip's (${outline(r)})`);
assert.ok(Meshes.areaNormal(r)[2] > 0, 'still facing up');
// The estimate is for well-shaped faces; a strip this thin gets about three times as many.
const sq = Meshes.refine({ pos: [0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0], idx: [0, 1, 2, 0, 2, 3] }, 0.5);
assert.ok(Math.abs(sq.pos.length / 3 / exposurePointEstimate(100, 0.5) - 1) < 0.2, 'the estimate is about right');
assert.ok(r.pos.length / 3 < exposurePointEstimate(10, 0.5) * 4);
assert.strictEqual(Meshes.refine(strip, 0.01, 1000), null, 'too many points');
assert.strictEqual(Meshes.refine(strip, 20).idx.length, 6, 'short edges stay');

// Sorting the vertices changes their order, not the mesh.
const sorted = Meshes.sortVertices({ ...Meshes.splitNormals(r) });
assert.ok(near(Meshes.area(sorted), 10) && near(outline(sorted), 22), 'the same mesh, sorted');
assert.strictEqual(sorted.nrm.length, sorted.pos.length);

// Welding joins faces that meet, so their normals are shared.
const two = Meshes.join([{ pos: [0, 0, 0, 1, 0, 0, 0, 1, 0], idx: [0, 1, 2] }, { pos: [1, 0, 0, 1, 1, 0, 0, 1, 0], idx: [0, 1, 2] }]);
const w = Meshes.weld(two, 1e-6);
assert.strictEqual(w.pos.length / 3, 4);
assert.strictEqual(boundary(w), 4);
const sn = Meshes.splitNormals(w);
assert.strictEqual(sn.pos.length / 3, 4, 'a flat mesh keeps its vertices');
for (let v = 0; v < sn.nrm.length; v += 3) assert.ok(near(sn.nrm[v + 2], 1, 1e-6), 'normals up');

// Periods: both ends included, grips in either order.
const t = exposureTimes({ days: [80], hours: [16, 14], step: 60 });
assert.deepStrictEqual(t.map((x) => x.hour), [14, 15, 16]);
assert.strictEqual(exposureTimes({ days: [80, 81], hours: [10, 12], step: 10 }).length, 2 * 13);
assert.strictEqual(exposureTimes({ days: [80], hours: [12, 12], step: 5 }).length, 1, 'a single time');

// The spans round the Date widget's date and time, both ends included.
const aug15 = dayOfYear(2017, 8, 15);
assert.deepStrictEqual(exposureDays('day', aug15, 2017), [aug15]);
assert.deepStrictEqual(exposureDays('week', aug15, 2017), [12, 13, 14, 15, 16, 17, 18].map((d) => dayOfYear(2017, 8, d)), '15 Aug ±3 days is 12-18 Aug');
assert.strictEqual(exposureDays('month', aug15, 2017).length, 31);
assert.strictEqual(exposureDays('quarter', aug15, 2017).length, 91);
assert.deepStrictEqual(exposureDays('week', 2, 2017), [364, 365, 1, 2, 3, 4, 5], 'round the end of the year');
const feb = exposureDays('calendar', dayOfYear(2017, 2, 10), 2017);
assert.deepStrictEqual([feb[0], feb[feb.length - 1], feb.length], [32, 59, 28], 'February');
const dec = exposureDays('calendar', 360, 2017);
assert.deepStrictEqual([dec[0], dec[dec.length - 1]], [335, 365], 'December');
assert.strictEqual(exposureDays('year', aug15, 2017).length, 365);
assert.deepStrictEqual(exposureHours('now', 17), [17, 17]);
assert.deepStrictEqual(exposureHours('hour', 17), [16.5, 17.5], '17:00 ±30 min is 16:30-17:30');
assert.deepStrictEqual(exposureHours('hours3', 17), [15.5, 18.5]);
assert.deepStrictEqual(exposureHours('hours6', 22.5), [19.5, 24], 'stops at the end of the day');
assert.deepStrictEqual(exposureHours('hours6', 1), [0, 4], 'and at the start');
assert.deepStrictEqual(exposureHours('day', 9), [0, 24]);
const london = { lat: 51.5, lon: -0.13, utcOffset: 0, year: 2017, north: 90 };
const dirs = exposureSunDirs(exposureTimes({ days: [dayOfYear(2017, 3, 21)], hours: [0, 24], step: 60 }), london);
assert.ok(dirs.length >= 11 && dirs.length <= 13, `the sun is up about 12 hours at the equinox (${dirs.length})`);
assert.ok(dirs.every((d) => d[2] > 0));

// A layer's objects: a mesh upside down is turned up, flip turns everything down, and a block
// instance's geometry comes with its transform.
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const down = { pos: Float32Array.from([0, 0, 0, 0, 4, 0, 4, 0, 0]), idx: Uint32Array.from([0, 1, 2]) };
const model = {
  defs: new Map([['blk', { entries: [{ k: 'mesh', parts: [down] }] }]]),
  objects: [
    { k: 'mesh', ai: { layer: 1 }, parts: [down], xf: null },
    { k: 'inst', ai: { layer: 1 }, idef: 'blk', xf: Float64Array.from([1, 0, 0, 10, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) },
    { k: 'mesh', ai: { layer: 2 }, parts: [down], xf: null },
  ],
};
const onLayer1 = (o) => o.ai.layer === 1;
const objs = exposureMeshes(model, onLayer1, () => false);
assert.strictEqual(objs.length, 2);
const s = exposureSurface(objs, { spacing: 1, flip: false, lift: 0.1, weldTol: 1e-6 });
assert.ok(near(s.area, 16), 'both triangles');
assert.ok(Math.max(...s.pos.filter((_, i) => i % 3 === 0)) === 14, 'the block instance moved');
for (let v = 0; v < s.nrm.length; v += 3) assert.ok(near(s.nrm[v + 2], 1, 1e-6), 'turned to face up');
assert.ok(near(s.shown[2], 0.1, 1e-6), 'drawn in front');
const f = exposureSurface(objs, { spacing: 1, flip: true, lift: 0.1, weldTol: 1e-6 });
assert.ok(near(f.nrm[2], -1, 1e-6), 'flipped');
assert.strictEqual(exposureMeshes(model, onLayer1, (i) => i === 0).length, 1, 'hidden objects left out');
assert.strictEqual(exposureMeshes(model, (o, i) => o.ai.layer === 1 || i === 2, () => false).length, 3, 'a layer and an object');
assert.strictEqual(exposureSurface([], { spacing: 1, flip: false, lift: 0, weldTol: 1e-6 }).error, 'empty');
assert.strictEqual(exposureSurface(objs, { spacing: 0.001, flip: false, lift: 0, weldTol: 1e-6 }).error, 'tooMany');

// A closed box keeps its sides (outwards), however its top and bottom add up.
const cube = { pos: Float32Array.from([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]),
  idx: Uint32Array.from([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]) };
const c = exposureSurface([[cube]], { spacing: 2, flip: false, lift: 0, weldTol: 1e-6 });
// Each face keeps its own normal at the box's sharp edges: all six directions, each outwards.
const dirs6 = new Set();
for (let v = 0; v < c.nrm.length; v += 3) {
  const n3 = [c.nrm[v], c.nrm[v + 1], c.nrm[v + 2]], k = n3.findIndex((x) => Math.abs(x) > 0.999);
  assert.ok(k >= 0, 'face normals, not averaged at the edges');
  assert.ok((n3[k] > 0) === (c.pos[v + k] > 0.5), 'outwards');
  dirs6.add(k * 2 + (n3[k] > 0));
}
assert.strictEqual(dirs6.size, 6);

// Ground/roof only: the box's top, not its walls or bottom; with flip, the top seen from below.
const roof = exposureSurface([[cube]], { spacing: 2, flip: false, upOnly: true, lift: 0, weldTol: 1e-6 });
assert.ok(near(roof.area, 1) && [...roof.nrm].every((v, i) => i % 3 !== 2 || near(v, 1, 1e-6)), 'only the top, facing up');
const under = exposureSurface([[cube]], { spacing: 2, flip: true, upOnly: true, lift: 0, weldTol: 1e-6 });
assert.ok(near(under.area, 1) && near(under.nrm[2], -1, 1e-6), 'the top from below');
const wall = { pos: Float32Array.from([0, 0, 0, 1, 0, 0, 1, 0, 1]), idx: Uint32Array.from([0, 1, 2]) };
assert.strictEqual(exposureSurface([[wall]], { spacing: 2, flip: false, upOnly: true, lift: 0, weldTol: 1e-6 }).error, 'noneUp');

// Summary: weighted by area, from the points' percentages.
const fine = exposureSurface([[cube]], { spacing: 0.1, flip: false, upOnly: true, lift: 0, weldTol: 1e-6 });
const eastHalf = Float32Array.from({ length: fine.pos.length / 3 }, (_, i) => (fine.pos[i * 3] > 0.5 ? 100 : 0));
const half = exposureSummary(fine, eastHalf);
assert.ok(near(half.area, 1, 1e-6) && Math.abs(half.exposed - 0.5) < 0.05, `half in sun (${half.exposed})`);
assert.ok(near(exposureSummary(fine, new Float32Array(fine.pos.length / 3).fill(100)).exposed, 1, 1e-6), 'all in sun');

// Coarse, Medium and Fine: a spacing worked out for about this many points, on the area tested.
const plot = { pos: Float32Array.from([0, 0, 0, 100, 0, 0, 100, 100, 0, 0, 100, 0]), idx: Uint32Array.from([0, 1, 2, 0, 2, 3]) };
for (const points of [1e4, 1e5]) {
  const a = exposureSurface([[plot]], { points, flip: false, lift: 0, weldTol: 1e-6 }), n = a.pos.length / 3;
  assert.ok(n > points / 2 && n < points * 2, `about ${points} points (${n} at ${a.spacing.toFixed(3)})`);
}
const circ = exposureSurface([[plot]], { points: 1e4, flip: false, lift: 0, weldTol: 1e-6, within: { x: 50, y: 50, r: 20 } }), nc = circ.pos.length / 3;
assert.ok(nc > 5e3 && nc < 2e4, `about 10,000 points within the circle (${nc})`);
// Long thin triangles (a square as a fan from one corner) give several times the estimate at the
// first spacing, over the cap: the spacing widens until the count is near the one wanted.
{
  const p = [0, 0, 0], t = [], k = 100;
  for (let i = 0; i <= k; i++) p.push(100, (100 * i) / k, 0);
  for (let i = 0; i < k; i++) p.push(100 - (100 * (i + 1)) / k, 100, 0);
  for (let i = 1; i < 2 * k + 1; i++) t.push(0, i, i + 1);
  const fan = { pos: Float32Array.from(p), idx: Uint32Array.from(t) };
  const a = exposureSurface([[fan]], { points: 1e3, flip: false, lift: 0, weldTol: 1e-6, maxPoints: 2e3 }), n = a.pos?.length / 3;
  assert.ok(!a.error && n <= 1.4e3 && n >= 1e3 / 1.4, `thin triangles: about 1,000 points, not too many (${a.error || n})`);
}

// The nearest point, for the readout under the cursor: as found by checking every point.
{
  const { exposurePointIndex } = require('../src/exposure.js');
  const a = exposureSurface([[plot]], { points: 1e4, flip: false, lift: 0, weldTol: 1e-6 }), ix = exposurePointIndex(a, a.spacing);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let t = 0; t < 200; t++) {
    const p = [rnd() * 100, rnd() * 100, (rnd() - 0.5) * a.spacing];
    let best = -1, bd = Infinity;
    for (let v = 0; v < a.pos.length / 3; v++) {
      const d = Math.hypot(a.pos[v * 3] - p[0], a.pos[v * 3 + 1] - p[1], a.pos[v * 3 + 2] - p[2]);
      if (d < bd) { bd = d; best = v; }
    }
    const got = ix.nearest(p, a.spacing);
    assert.ok(bd > a.spacing ? got === -1 : Math.hypot(a.pos[got * 3] - p[0], a.pos[got * 3 + 1] - p[1], a.pos[got * 3 + 2] - p[2]) === bd, `nearest point to ${p}`);
  }
  assert.strictEqual(ix.nearest([50, 50, 3 * a.spacing], a.spacing), -1, 'nothing within reach');
}

console.log('exposure: all checks passed');

// The sky dome: Tregenza's 145 patches cover the hemisphere; the cumulative sky puts each time's
// sun in the patch it is in, and spreads the diffuse so a level surface open to the sky gets it all.
{
  const { skyPatches, exposureSkyMatrix, exposureAreaStats } = require('../src/exposure.js');
  const patches = skyPatches(90);
  assert.strictEqual(patches.length, 145);
  assert.ok(near(patches.reduce((a, p) => a + p.omega, 0), 2 * Math.PI, 1e-9), 'the patches cover the hemisphere');
  const times = exposureTimes({ days: [dayOfYear(2017, 6, 21)], hours: [0, 24], step: 60 });
  const sky = exposureSkyMatrix(times, () => ({ directNormal: 500, diffuseHorizontal: 100 }), london, patches);
  const up = exposureSunDirs(times, london).length;
  assert.ok(near(sky.direct.reduce((a, v) => a + v, 0), 500 * up, 1e-6), 'every sun-up time in some patch');
  assert.ok(near(sky.dhi, 100 * times.length, 1e-9));
  const level = patches.reduce((a, p, i) => a + sky.diffuse[i] * Math.sin((p.alt * Math.PI) / 180), 0);
  assert.ok(near(level, sky.dhi, 1e-6), 'a level surface open to the sky gets all the diffuse');
  // Reflected from the ground: none facing up, half on a wall, all facing down, of a share of the
  // global horizontal, which is the diffuse and the direct by the sun's height.
  const { groundReflected } = require('../src/exposure.js');
  const beam = exposureSunDirs(times, london).reduce((a, d) => a + 500 * d[2], 0);
  assert.ok(near(sky.ghi, sky.dhi + beam, 1e-6), 'global horizontal');
  const h = Math.SQRT1_2, back = groundReflected(Float32Array.from([0, 0, 1, 1, 0, 0, 0, 0, -1, h, 0, -h]), 1000, 0.2);
  [0, 100, 200, 100 * (1 + h)].forEach((v, i) => assert.ok(near(back[i], v, 1e-3), `reflected onto surface ${i}: ${back[i]}`));
  assert.ok(groundReflected(Float32Array.from([0, 0, -1]), 1000, 0)[0] === 0, 'none');
  // Reinhart's finer dome: 577 patches, still the whole hemisphere.
  const fine = skyPatches(90, 'reinhart');
  assert.strictEqual(fine.length, 577);
  assert.ok(near(fine.reduce((a, p) => a + p.omega, 0), 2 * Math.PI, 1e-9), 'the finer patches cover the hemisphere');
  // Perez: a level surface open to the sky still gets all the diffuse; a clear sky is brightest round
  // the sun, an overcast one brighter overhead than at the horizon.
  const lvl = (s, ps) => ps.reduce((a, p, i) => a + s.diffuse[i] * Math.sin((p.alt * Math.PI) / 180), 0);
  for (const ps of [patches, fine]) {
    const clear = exposureSkyMatrix(times, () => ({ directNormal: 800, diffuseHorizontal: 80 }), london, ps, 'perez');
    assert.ok(near(lvl(clear, ps), clear.dhi, 1e-6), 'Perez: a level surface open to the sky gets all the diffuse');
  }
  const { perezSky } = require('../src/exposure.js');
  const sun = [0, Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)], z = Math.PI / 3;
  const towards = (d) => patches.reduce((b, p, i) => (p.dir[0] * d[0] + p.dir[1] * d[1] + p.dir[2] * d[2] > patches[b].dir[0] * d[0] + patches[b].dir[1] * d[1] + patches[b].dir[2] * d[2] ? i : b), 0);
  const clear = perezSky(patches, sun, z, 800, 80, 172), iSun = towards(sun), iAway = towards([0, -Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)]);
  assert.ok(clear[iSun] > 5 * clear[iAway], 'Perez: a clear sky is brightest round the sun');
  const dull = perezSky(patches, sun, z, 0, 150, 172);
  assert.ok(dull[patches.length - 1] > dull[0], 'Perez: an overcast sky is brighter overhead');
  assert.strictEqual(perezSky(patches, sun, z, 800, 0, 172), null);
  const st = exposureAreaStats({ pos: Float32Array.from([0, 0, 0, 2, 0, 0, 0, 2, 0]), idx: Uint32Array.from([0, 1, 2]) }, Float32Array.from([3, 3, 6]));
  assert.ok(near(st.area, 2) && near(st.mean, 4) && st.max === 6, 'area statistics');
}
{
  const { ColourScales } = require('../src/colourscales.js');
  assert.deepStrictEqual([0.7, 1, 1.3, 2.1, 4, 7.5, 180, 1001].map((v) => ColourScales.roundUp(v)), [1, 1, 2, 2.5, 5, 10, 200, 2000]);
}
console.log('exposure: sky dome checks passed');
