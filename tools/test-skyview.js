// Checks src/skyview.js: the texel weights, the texel looked up for a direction, the two sky
// factors for skies with known answers, and the surroundings on level ground:  node tools/test-skyview.js

const { skyTexels, skyTexelAt, skyViewFactors, skyViewPoint, surroundingPoints, surroundingsView, skyBlocks, skySeen, skyLightSeen } = require('../src/skyview.js');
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

const near2 = (p, q) => near(p[0], q[0], 1e-12) && near(p[1], q[1], 1e-12);
check(near2(skyViewPoint(0, 90), [0.5, 0.5]) && near2(skyViewPoint(0, 0), [0.5, 0]) && near2(skyViewPoint(90, 0), [1, 0.5]) && near2(skyViewPoint(180, 45), [0.5, 0.75]), 'fisheye points: zenith centre, north up, east right');

console.log(failures ? `\n${failures} check(s) failed` : '\nAll sky view checks passed');
process.exit(failures ? 1 : 0);
