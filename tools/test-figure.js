// Checks the figure in motion (src/person.js): posePerson and posedPersonGeometry.
//   node tools/test-figure.js

const { personGeometry, posedPersonGeometry, posePerson, STILL_POSE } = require('../src/person.js');

let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log(`  FAIL ${msg}`); } };
const box = (g) => {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < g.pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], g.pos[i + k]); mx[k] = Math.max(mx[k], g.pos[i + k]); }
  return { mn, mx };
};
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

// Still, it is the standing figure: the same size and make-up.
const standing = personGeometry('standing'), still = posedPersonGeometry(undefined, STILL_POSE);
{
  const a = box(standing), b = box(still);
  check(standing.pos.length === still.pos.length && standing.idx.length === still.idx.length, 'still: as many vertices and triangles as the standing figure');
  check([0, 1, 2].every((k) => near(a.mn[k], b.mn[k], 1e-4) && near(a.mx[k], b.mx[k], 1e-4)), `still: the standing figure's box (${a.mn} ${a.mx} vs ${b.mn} ${b.mx})`);
}

// Every motion: the same vertices and triangles (so the renderer can move them), nothing broken.
const motions = {
  walking: (p) => ({ phase: p, gait: 1 }),
  running: (p) => ({ phase: p, gait: 1, run: 1 }),
  'going up': (p) => ({ phase: p, air: 1, rise: 1 }),
  falling: (p) => ({ phase: p, air: 1, t: p }),
  hovering: (p) => ({ fly: 1, t: p }),
  'flying fast': (p) => ({ fly: 1, speed: 8, t: p }),
  landing: (p) => ({ crouch: 1, phase: p }),
  'standing still': (p) => ({ idle: 1, t: p * 3 }),
};
for (const [name, m] of Object.entries(motions)) {
  for (let i = 0; i < 16; i++) {
    const p = (i / 16) * 2 * Math.PI, pose = posePerson(m(p)), g = posedPersonGeometry(undefined, pose);
    const bad = [...g.pos, ...g.nrm].some((v) => !Number.isFinite(v));
    check(g.pos.length === still.pos.length && g.idx.length === still.idx.length && g.idx.every((v, j) => v === still.idx[j]), `${name} at ${p.toFixed(2)}: same make-up`);
    check(!bad, `${name} at ${p.toFixed(2)}: no NaN or infinite values`);
    const b = box(g);
    // On the ground the lowest foot stands on it; in the air the figure hangs from its hips.
    if (pose.plant) check(near(b.mn[2], 0, 0.006), `${name} at ${p.toFixed(2)}: stands on the ground (lowest ${b.mn[2].toFixed(4)})`);
    check(b.mx[2] < 1.8 && b.mx[2] > 1.3, `${name} at ${p.toFixed(2)}: head height ${b.mx[2].toFixed(3)} m`);
    check(Math.max(-b.mn[0], b.mx[0], -b.mn[1], b.mx[1]) < 1.2, `${name} at ${p.toFixed(2)}: within reach of its middle`);
  }
}

// Striding: the legs are half a stride apart, left forward at π/2 and right at 3π/2.
{
  const at = (p) => posePerson({ phase: p, gait: 1 });
  const a = at(Math.PI / 2), b = at((3 * Math.PI) / 2);
  check(a.legs[0].swing > 0.3 && a.legs[1].swing < -0.3, 'walking: the left leg forward at π/2, the right back');
  check(b.legs[1].swing > 0.3 && b.legs[0].swing < -0.3, 'walking: the right leg forward at 3π/2');
  check(a.arms[0].swing < 0 && a.arms[1].swing > 0, 'walking: each arm swings against its leg');
  // Walking, the body dips as the legs spread and rises over a straight leg (the body's bob).
  const top = (pose) => box(posedPersonGeometry(undefined, pose)).mx[2];
  check(top(at(Math.PI / 2)) < top(at(0)) - 0.01, 'walking: lower with the legs spread than mid-stride');
}

// Running leans further forward than walking, and bends the elbows.
{
  const w = posePerson({ phase: 1, gait: 1 }), r = posePerson({ phase: 1, gait: 1, run: 1 });
  check(r.lean > w.lean + 0.05, 'running leans further forward than walking');
  check(r.arms[0].elbow > 1 && w.arms[0].elbow < 0.5, 'running bends the elbows, walking hardly');
}

// Standing still: it breathes and shifts its weight, a little.
{
  const a = posePerson({ idle: 1, t: 1 }), b = posePerson({ idle: 1, t: 3 });
  check(a.breath !== b.breath && Math.abs(a.breath) <= 0.005, 'standing still: breathes, by a few millimetres');
  check(Math.abs(a.shift[1]) <= 0.013 && a.shift[1] !== b.shift[1], 'standing still: shifts its weight by about a centimetre');
}

// Mirrored: the right side of a still figure mirrors the left.
{
  const b = box(still);
  check(near(b.mn[1], -b.mx[1], 1e-4), 'still: symmetrical left to right');
}

console.log(failures ? `${failures} failed` : 'All figure checks passed');
process.exit(failures ? 1 : 0);
