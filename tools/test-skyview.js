// Checks src/skyview.js: the texel weights, the texel looked up for a direction, the two sky
// factors for skies with known answers, and the surroundings on level ground:  node tools/test-skyview.js

const { skyTexels, skyTexelAt, skyViewFactors, skyViewPoint, surroundingLayers, surroundingPoints, surroundingsView, skyBlocks, skySeen, skyLightSeen } = require('../src/skyview.js');
const { openGroundView, radiantBalance, surfaceResponse } = require('../src/utci.js');
const { energyMaterial, ENERGY_MATERIALS } = require('../src/energymaterials.js');
const { perezSky } = require('../src/exposure.js');

let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log(`  FAIL ${msg}`); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

for (const N of [64, 128, 256]) {
  const { dirs, cosW } = skyTexels(N), n = cosW.length;
  // A sky blocked where block(direction) says, as the renderer would give it.
  const sky = (block) => {
    const data = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) if (block([dirs[k * 3], dirs[k * 3 + 1], dirs[k * 3 + 2]])) data[k * 4 + 3] = 1;
    return skyViewFactors(data, N);
  };
  const alt = (d) => Math.atan2(d[2], Math.hypot(d[0], d[1]));
  const tol = 4 / N;
  const open = sky(() => false), shut = sky(() => true);
  check(near(open.svf, 1, 1e-9) && near(open.sky, 1, 1e-9), `N ${N}: open sky ${open.svf}, ${open.sky}`);
  check(shut.svf === 0 && shut.sky === 0, `N ${N}: no sky`);
  const half = sky((d) => d[0] > 0);
  check(near(half.svf, 0.5, 1e-9) && near(half.sky, 0.5, 1e-9), `N ${N}: half the sky ${half.svf}, ${half.sky}`);
  // A wall all round rising to h above the horizon: svf cos²h, sky 1 - sin h.
  for (const h of [15, 30, 45, 60, 75]) {
    const r = (h * Math.PI) / 180, got = sky((d) => alt(d) < r);
    check(near(got.svf, Math.cos(r) ** 2, tol), `N ${N}: wall to ${h}° svf ${got.svf.toFixed(4)}, expected ${(Math.cos(r) ** 2).toFixed(4)}`);
    check(near(got.sky, 1 - Math.sin(r), tol), `N ${N}: wall to ${h}° sky ${got.sky.toFixed(4)}, expected ${(1 - Math.sin(r)).toFixed(4)}`);
  }
  // Each texel's own direction looks it up again.
  let wrong = 0;
  for (let k = 0; k < n; k++) if (skyTexelAt([dirs[k * 3], dirs[k * 3 + 1], dirs[k * 3 + 2]], N) !== k) wrong++;
  check(wrong === 0, `N ${N}: ${wrong} texels not found again from their direction`);
  const { sphereW } = skyTexels(N);
  let below = 0;
  for (let k = 0; k < n; k++) if (dirs[k * 3 + 2] < 0) below += sphereW[k];
  check(near(below, 0.5, 1e-9), `N ${N}: half the sphere below the horizon (${below})`);
}

// The surroundings: level ground 1.5 below the eye, and the open (nothing drawn at all).
for (const N of [64, 128]) {
  const { dirs } = skyTexels(N), n = dirs.length / 3, eye = [3, -2, 1.5];
  const ground = new Float32Array(n * 4), open = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) {
    const d = [dirs[k * 3], dirs[k * 3 + 1], dirs[k * 3 + 2]];
    if (d[2] >= 0) continue;
    const t = -eye[2] / d[2];
    ground.set([eye[0] + d[0] * t, eye[1] + d[1] * t, 0, 1], k * 4);
  }
  const pts = surroundingPoints(ground, N, eye);
  let flat = 0, count = 0;
  for (let k = 0; k < n; k++) if (ground[k * 4 + 3] > 0.5) { count++; if (Math.abs(pts.normals[k * 3 + 2] - 1) > 1e-3) flat++; }
  check(flat <= count * 0.002, `N ${N}: ${flat} of ${count} ground normals not straight up`);
  check(pts.pos.length / 3 <= count / 4 + 2 * N, `N ${N}: one point per 2 x 2 block (${pts.pos.length / 3})`);
  for (const alt of [10, 35, 60]) {
    const a = (alt * Math.PI) / 180, sun = [Math.cos(a) * 0.6, Math.cos(a) * 0.8, Math.sin(a)];
    const lit = new Float32Array(pts.pos.length / 3).fill(1), want = { direct: Math.sin(a) / 2, diffuse: 0.5 };
    const g = surroundingsView(ground, N, pts, sun, lit), o = surroundingsView(open, N, surroundingPoints(open, N, eye), sun, null);
    for (const [name, v] of [['ground', g], ['open', o]]) {
      check(near(v.direct, want.direct, 2e-3) && near(v.diffuse, want.diffuse, 2e-3) && near(v.surfaces, 0.5, 1e-9) && near(v.sunlit, 1, 1e-9),
        `N ${N}, sun ${alt}°, ${name}: direct ${v.direct.toFixed(4)} (${want.direct.toFixed(4)}), diffuse ${v.diffuse.toFixed(4)}, surfaces ${v.surfaces}, sunlit ${v.sunlit}`);
    }
    const shade = surroundingsView(ground, N, pts, sun, lit.fill(0));
    check(shade.direct === 0 && shade.sunlit === 0 && near(shade.diffuse, 0.5, 2e-3), `N ${N}: ground all in shade`);
  }
}

// Materials: the same ground as object 0, of grass; a canopy (object 1) over the whole sky.
{
  const N = 64, { dirs } = skyTexels(N), n = dirs.length / 3, eye = [0, 0, 1.5];
  const data = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) {
    const d = [dirs[k * 3], dirs[k * 3 + 1], dirs[k * 3 + 2]];
    if (d[2] < 0) { const t = -eye[2] / d[2]; data.set([d[0] * t, d[1] * t, 0, 1], k * 4); }
    else if (d[2] > 0.2) { const t = (10 - eye[2]) / d[2]; data.set([d[0] * t, d[1] * t, 10, 2], k * 4); }
  }
  const table = (ids) => {
    const T = { mat: new Int16Array(ids.length) };
    for (const k of ['rho', 'tau', 'tauLong', 'eps', 'a', 'b']) T[k] = new Float32Array(ids.length);
    ids.forEach((id, i) => { const r = surfaceResponse(energyMaterial(id)); for (const k of ['rho', 'tau', 'tauLong', 'eps', 'a', 'b']) T[k][i] = r[k]; T.mat[i] = ENERGY_MATERIALS.findIndex((m) => m.id === id); });
    T.byMat = ENERGY_MATERIALS.map(surfaceResponse);
    return T;
  };
  const T = table(['grass', 'tree-canopy']), pts = surroundingPoints(data, N, eye), sun = [0, 0.6, 0.8];
  const v = surroundingsView(data, N, pts, sun, new Float32Array(pts.pos.length / 3).fill(1), T, ENERGY_MATERIALS.length);
  const grass = surfaceResponse(energyMaterial('grass')), gi = T.mat[0], ci = T.mat[1];
  check(v.mats[gi] > 0.49 && v.mats[ci] > 0.2, `grass and canopy seen (${v.mats[gi].toFixed(3)}, ${v.mats[ci].toFixed(3)})`);
  const plain = surroundingsView(data, N, pts, sun, new Float32Array(pts.pos.length / 3).fill(1));
  check(v.reflDir < plain.reflDir, 'grass and leaves reflect less than the plain quarter');
  // The bins hold all of it, and give the radiant temperature of open grass as openGroundView does.
  for (const [i, k] of [['c', 'reflDir'], ['f', 'reflDif']]) check(near(v.bins.reduce((t, b) => t + b.S.rho * b[i], 0), v[k], 1e-12), `bins add up to ${k}`);
  check(near(v.bins.reduce((t, b) => t + b.w, 0), v.mats.reduce((t, x) => t + x, 0), 1e-12), 'bins add up to the share of the view');
  const sinA = sun[2], flux = { direct: 0, diffuse: 0, reflected: 0 }, sky = { ta: 25, flux, dnr: 800, dhi: 100, horizIr: 340 };
  const below = data.map((x, k) => (dirs[Math.floor(k / 4) * 3 + 2] < 0 ? x : 0)), pb = surroundingPoints(below, N, eye);
  const vb = surroundingsView(below, N, pb, sun, new Float32Array(pb.pos.length / 3).fill(1), T, ENERGY_MATERIALS.length);
  const seenT = radiantBalance({ ...sky, bins: vb.bins }).mrt, openT = radiantBalance({ ...sky, bins: openGroundView((Math.asin(sinA) * 180) / Math.PI, grass).bins }).mrt;
  check(near(seenT, openT, 0.05), `open grass seen (${seenT.toFixed(2)}) as open ground (${openT.toFixed(2)})`);
  const seen = skySeen(data, N, T), none = skySeen(data, N);
  const tau = surfaceResponse(energyMaterial('tree-canopy')).tau;
  check(none.short < 0.5 && near(seen.short, none.short + (1 - none.short) * tau, 1e-3), `sky through the canopy: ${seen.short.toFixed(3)} (open part ${none.short.toFixed(3)}, tau ${tau})`);
  check(skyLightSeen(none, N) === none.short, 'even sky: the share of the sky seen');
  // A Perez sky with the sun high in the open low ring: the open part holds more than its share of the light.
  const B = skyBlocks(N), a = 15, sv = [0, Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
  const bright = perezSky(B.patches, sv, ((90 - a) * Math.PI) / 180, 800, 100, 180);
  check(skyLightSeen(none, N, bright) > none.short, `sun in the open ring: more of the skylight (${skyLightSeen(none, N, bright).toFixed(3)}) than the sky (${none.short.toFixed(3)})`);
  const hi = 75, sh = [0, Math.cos((hi * Math.PI) / 180), Math.sin((hi * Math.PI) / 180)];
  const bright2 = perezSky(B.patches, sh, ((90 - hi) * Math.PI) / 180, 800, 100, 180);
  check(skyLightSeen(none, N, bright2) < skyLightSeen(none, N, bright), `sun behind the canopy: less of the skylight than with it in the open ring (${skyLightSeen(none, N, bright2).toFixed(3)})`);
}

// What is behind glass and tree canopies: objects 0 grass ground, 1 glass or a canopy, 2 a brick wall.
{
  const N = 64, { dirs, solidW } = skyTexels(N), n = dirs.length / 3, eye = [0, 0, 1.5], sun = [0, -0.6, 0.8]; // the sun is south
  // front(d), back(d): the object seen that way and how far off, or null for the sky; the ground below.
  const draw = (see) => {
    const D = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) {
      const d = [dirs[k * 3], dirs[k * 3 + 1], dirs[k * 3 + 2]], g = d[2] < 0 ? [-eye[2] / d[2], 0] : null, s = see(d), h = s && g ? (s[0] < g[0] ? s : g) : s || g;
      if (h) D.set([eye[0] + d[0] * h[0], eye[1] + d[1] * h[0], eye[2] + d[2] * h[0], h[1] + 1], k * 4);
    }
    return D;
  };
  // An upright plane y = at, 30 m wide and 20 m high; and a flat one 4 m up, 20 m square.
  const wall = (at, o) => (d) => { if (d[1] <= 0) return null; const t = at / d[1]; return Math.abs(t * d[0]) < 15 && eye[2] + t * d[2] < 20 && eye[2] + t * d[2] > 0 ? [t, o] : null; };
  const roof = (o) => (d) => { if (d[2] <= 0) return null; const t = 2.5 / d[2]; return Math.abs(t * d[0]) < 10 && Math.abs(t * d[1]) < 10 ? [t, o] : null; };
  const T = (id) => {
    const ids = ['grass', id, 'brick-red'], t = { mat: new Int16Array(3) };
    for (const k of ['rho', 'tau', 'tauLong', 'eps', 'a', 'b']) t[k] = Float32Array.from(ids, (i) => surfaceResponse(energyMaterial(i))[k]);
    ids.forEach((i, j) => { t.mat[j] = ENERGY_MATERIALS.findIndex((m) => m.id === i); });
    t.byMat = ENERGY_MATERIALS.map(surfaceResponse);
    return t;
  };
  const view = (data, behind, t) => {
    const pts = surroundingLayers(data, behind, N, eye, t.tau);
    return { sky: skySeen(data, N, t, behind), v: surroundingsView(data, N, pts, sun, new Float32Array(pts.pos.length / 3).fill(1), t, ENERGY_MATERIALS.length, behind) };
  };
  const whole = (r) => r.v.bins.reduce((a, b) => a + b.w, 0) + 0.5 * r.sky.long;
  for (const id of ['glass-clear', 'tree-canopy', 'tree-canopy-bare']) {
    const t = T(id), tau = t.tau[1], bi = t.mat[2], gi = t.mat[0];
    const brick = view(draw(wall(5.1, 2)), null, t), pane = draw(wall(5, 1)), before = view(pane, draw(wall(5.1, 2)), t), open = view(pane, draw(() => null), t);
    check(near(before.sky.short, brick.sky.short, 3e-3) && near(before.sky.long, brick.sky.long, 3e-3), `${id} before a wall: the sky seen (${before.sky.short.toFixed(3)}) is as with the wall alone (${brick.sky.short.toFixed(3)})`);
    check(near(open.sky.short, brick.sky.short + tau * (1 - brick.sky.short), 5e-3), `${id} in the open: the sky through it (${open.sky.short.toFixed(3)})`);
    // The ground: of the strip between the two (0.1 m), only tau is seen.
    const nearer = view(draw(wall(5, 2)), null, t);
    check(near(before.v.mats[bi], tau * brick.v.mats[bi], 3e-3) && near(before.v.mats[gi], tau * brick.v.mats[gi] + (1 - tau) * nearer.v.mats[gi], 1e-3), `${id} before a wall: the wall seen through it, not open ground`);
    check(before.v.reflDir < open.v.reflDir + tau * brick.v.reflDir, `${id}: light off the wall comes through`);
    for (const r of [brick, before, open]) check(near(whole(r), 1, 1e-6), `${id}: sky and surfaces fill the view for long-wave (${whole(r)})`);
  }
  // A glass roof in the open: the sky through it as before, whether or not nothing is found behind it.
  const t = T('glass-clear'), over = draw(roof(1)), a = view(over, draw(() => null), t), b = view(over, null, t);
  check(near(a.sky.short, b.sky.short, 1e-12) && near(a.v.reflDir, b.v.reflDir, 1e-12) && a.sky.short > 0.8, `a glass roof in the open: ${a.sky.short.toFixed(3)} of the sky`);
}

const near2 = (p, q) => near(p[0], q[0], 1e-12) && near(p[1], q[1], 1e-12);
check(near2(skyViewPoint(0, 90), [0.5, 0.5]) && near2(skyViewPoint(0, 0), [0.5, 0]) && near2(skyViewPoint(90, 0), [1, 0.5]) && near2(skyViewPoint(180, 45), [0.5, 0.75]), 'fisheye points: zenith centre, north up, east right');

console.log(failures ? `\n${failures} check(s) failed` : '\nAll sky view checks passed');
process.exit(failures ? 1 : 0);
