// Checks src/windpoint.js: what is seen round a point, and that the estimate behaves sensibly
// (how accurate it is comes from tools/windpoint/train.py):
//   node tools/test-windpoint.js

const { REACH, cfdRunAt, lookRound, pointPlan, ratioAt, ratioSpread, upwindAngle } = require('../src/windpoint.js');
const { WIND_POINT_MODEL } = require('../src/windpointmodel.js');
const { boxMesh } = require('./windpoint/sites.js');

let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log(`  FAIL ${msg}`); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const box = (x, y, w, l, z1, a = 0, z0 = 0) => ({ x, y, w, l, z0, z1, a });
const ground = (w) => box(0, 0, w, w, 0, 0, -0.2);
const plan = (boxes, w = 200, at = [0, 0], mpu = 1) => {
  const scaled = [ground(w), ...boxes].map(boxMesh).map((m) => ({ ...m, pos: m.pos.map((v) => v / mpu) }));
  const top = Math.max(1, ...boxes.map((b) => b.z1));
  return pointPlan({ meshes: scaled, mn: [-w / 2 / mpu, -w / 2 / mpu, -0.2 / mpu], mx: [w / 2 / mpu, w / 2 / mpu, top / mpu], at, mpu });
};
const from = (look, deg, north = 90) => ratioAt(look, upwindAngle(deg, north));

(async () => {
  // Open ground.
  {
    const look = lookRound(await plan([]), [0, 0, 0]);
    check(look && !look.roof && look.t.every((t) => t === REACH), 'open ground: nothing round it');
    check(from(look, 0) === 1, 'open ground: as in the open');
  }
  // North of a long slab: sheltered from the south, open to the north.
  const slab = [box(0, 0, 70, 12, 15)];
  {
    const P = await plan(slab), look = lookRound(P, [0, 16, 0]);
    const south = 54; // the ray towards -y, of 72
    check(near(look.t[south], 10, 1.6) && near(look.h[south], 15, 0.3), `the slab 10 m off and 15 m tall (${look.t[south]}, ${look.h[south]})`);
    check(look.t[18] === REACH, 'nothing the other way');
    const s = from(look, 180), n = from(look, 0);
    check(s < 0.55 && s < n - 0.1, `behind the slab: sheltered from the south (${s.toFixed(2)}; from the north ${n.toFixed(2)})`);
    // Far off to the side it is as good as open.
    const far = lookRound(P, [95, 90, 0]);
    check(near(from(far, 0), 1, 0.2), `far from it: about as in the open (${from(far, 0).toFixed(2)})`);
    check(lookRound(P, [0, 5.9, 7]) === null, 'half way up its wall: nothing');
    check(lookRound(P, [0, 0, 15]).roof, 'on its roof: a roof');
    // Close to its wall, still on the ground.
    check(lookRound(P, [0, 6.3, 0]) && !lookRound(P, [0, 6.3, 0]).roof, 'against its wall: on the ground');
  }
  // The same site turned with the wind, in millimetres, or with north another way: the same answer.
  {
    const base = from(lookRound(await plan(slab), [10, 20, 0]), 200);
    const a = Math.PI / 6, c = Math.cos(a), s = Math.sin(a);
    const turned = from(lookRound(await plan([box(0, 0, 70, 12, 15, 30)]), [10 * c - 20 * s, 10 * s + 20 * c, 0]), 170);
    check(near(base, turned, 0.12), `turned by 30°: ${base.toFixed(2)}, ${turned.toFixed(2)}`);
    const mm = from(lookRound(await plan(slab, 200, [0, 0], 0.001), [10000, 20000, 0]), 200);
    check(near(base, mm, 0.02), `in millimetres: ${base.toFixed(2)}, ${mm.toFixed(2)}`);
    check(near(from(lookRound(await plan(slab), [10, 20, 0]), 290, 180), base, 1e-6), 'north along -x');
  }
  // A canopy overhead is left out, and a slope is not a wall.
  {
    const look = lookRound(await plan([box(0, 0, 8, 8, 3.2, 0, 3)]), [0, 0, 0]);
    check(look && !look.roof && look.t.every((t) => t === REACH), 'under a canopy: nothing at ground level');
    const w = 100, slope = { pos: Float32Array.of(-w, -w, 0, w, -w, 60, w, w, 60, -w, w, 0), idx: Uint32Array.of(0, 1, 2, 0, 2, 3), xf: null };
    const P = await pointPlan({ meshes: [slope], mn: [-w, -w, 0], mx: [w, w, 60], at: [0, 0], mpu: 1 });
    check(lookRound(P, [0, 0, 30])?.t.every((t) => t === REACH), 'on a slope of 30%: no walls');
  }
  // A site larger than the plan: read round the point, and as quick.
  {
    const P = await plan([box(900, 900, 30, 30, 20)], 2400, [900, 870]);
    check(!P.whole && P.G.nx * P.G.ny < 130e3, `a window of a large site (${P.G.nx} × ${P.G.ny})`);
    check(near(lookRound(P, [900, 870, 0]).t[18], 15, 1.6), 'the building in it');
  }
  // A run of the CFD widget at a point, for comparison.
  {
    const grid = { nx: 4, ny: 3, cell: 2, dir: [1, 0], left: [0, 1], s0: 0, t0: 0 }, ratio = Float32Array.from({ length: 12 }, (_, i) => i / 10);
    const run = { grid, ratio, mapTops: new Float32Array(12), from: 270, done: true };
    check(near(cfdRunAt(run, [5, 3, 0]).ratio, 0.6, 1e-6), 'the CFD figure at a point');
    check(cfdRunAt(run, [50, 3, 0]) === null && cfdRunAt(run, [5, 3, 9]) === null && cfdRunAt(null, [0, 0, 0]) === null, 'none off its map');
  }
  // The model: its figures, and its speed.
  {
    check(WIND_POINT_MODEL.sites >= 10 && WIND_POINT_MODEL.error > 0 && WIND_POINT_MODEL.error < 0.25, `trained on ${WIND_POINT_MODEL.sites} sites, ${WIND_POINT_MODEL.error} off`);
    check(ratioSpread(0.05) > 0 && ratioSpread(1.9) > 0 && ratioSpread(0.5) < 0.5, 'how far off');
    const P = await plan([...Array(16)].map((_, i) => box(-60 + (i % 4) * 40, -60 + (i >> 2) * 40, 24, 20, 12)));
    const t = performance.now();
    for (let i = 0; i < 200; i++) from(lookRound(P, [-40 + (i % 80), 0, 0]) || lookRound(P, [0, 0, 0]), i);
    const ms = (performance.now() - t) / 200;
    check(ms < 20, `quick (${ms.toFixed(2)} ms a point)`);
    console.log(`  ${ms.toFixed(2)} ms a point`);
  }
  console.log(failures ? `${failures} FAILED` : 'All wind at a point checks passed');
  process.exit(failures ? 1 : 0);
})();
