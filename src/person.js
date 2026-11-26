// The person placed in the model (main.js, "The person"), as a mesh the renderer draws as one of its
// actors: a simple figure, standing, or sitting on a stool. In its own metres, standing on the origin,
// facing +x with +y to its left and +z up; main.js turns and places it. Not part of the model: it is
// never picked or analysed, and does not shade the analysis.

export const PERSON_COLOUR = [245, 168, 0]; // sunny orange-yellow, near the walk and place marker's
const STOOL_COLOUR = [120, 118, 112];

// Builds a mesh from primitives: { pos, nrm (Float32Arrays), col (Uint8Array, RGBA), idx (Uint32Array) }.
function builder() {
  const pos = [], nrm = [], col = [], idx = [];
  let place = null; // (p, n) => [p, n]: where what is built next goes (B.moved)
  const vert = (p, n, c) => { if (place) [p, n] = place(p, n); pos.push(...p); nrm.push(...n); col.push(...c, 255); return pos.length / 3 - 1; };
  const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const B = {
    // A sphere of radius r at c (or an ellipsoid, r = [rx, ry, rz], along axes: three unit vectors,
    // x, y and z unless given).
    sphere(c, r, colour, seg = 12, rings = 8, axes = null) {
      const R = Array.isArray(r) ? r : [r, r, r], first = pos.length / 3;
      const along = (v) => (axes ? [0, 1, 2].map((k) => axes[0][k] * v[0] + axes[1][k] * v[1] + axes[2][k] * v[2]) : v);
      for (let j = 0; j <= rings; j++) {
        const t = (j / rings) * Math.PI, z = Math.cos(t), s = Math.sin(t);
        for (let i = 0; i <= seg; i++) {
          const a = (i / seg) * 2 * Math.PI, d = [Math.cos(a) * s, Math.sin(a) * s, z], o = along([d[0] * R[0], d[1] * R[1], d[2] * R[2]]);
          vert([c[0] + o[0], c[1] + o[1], c[2] + o[2]], norm(along([d[0] / R[0], d[1] / R[1], d[2] / R[2]])), colour);
        }
      }
      for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
        const a = first + j * (seg + 1) + i, b = a + seg + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
      return B;
    },
    // A cylinder from a to b, radius r (or [ra, rb], tapering), open ends: joints are covered by spheres.
    limb(a, b, r, colour, seg = 10) {
      const [ra, rb] = Array.isArray(r) ? r : [r, r], ax = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      const u = norm(cross(ax, Math.abs(ax[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(ax, u), first = pos.length / 3;
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * 2 * Math.PI, d = [0, 1, 2].map((k) => Math.cos(t) * u[k] + Math.sin(t) * v[k]);
        vert(a.map((x, k) => x + d[k] * ra), d, colour);
        vert(b.map((x, k) => x + d[k] * rb), d, colour);
      }
      for (let i = 0; i < seg; i++) { const p = first + i * 2; idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); }
      return B;
    },
    // A rounded limb: a cylinder with a sphere at each end.
    capsule(a, b, r, colour) {
      const [ra, rb] = Array.isArray(r) ? r : [r, r];
      return B.limb(a, b, [ra, rb], colour).sphere(a, ra, colour, 10, 6).sphere(b, rb, colour, 10, 6);
    },
    // An axis-aligned box from lo to hi.
    box(lo, hi, colour) {
      const faces = [[[1, 0, 0], 0], [[-1, 0, 0], 0], [[0, 1, 0], 1], [[0, -1, 0], 1], [[0, 0, 1], 2], [[0, 0, -1], 2]];
      for (const [n, k] of faces) {
        const [i, j] = [0, 1, 2].filter((x) => x !== k), side = n[k] > 0 ? hi[k] : lo[k], first = pos.length / 3;
        for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
          const p = [0, 0, 0];
          p[k] = side; p[i] = s ? hi[i] : lo[i]; p[j] = t ? hi[j] : lo[j];
          vert(p, n, colour);
        }
        // Wound so the face looks out along n.
        const flip = (n[k] > 0) !== (((k + 1) % 3) === i);
        if (flip) idx.push(first, first + 2, first + 1, first, first + 3, first + 2);
        else idx.push(first, first + 1, first + 2, first, first + 2, first + 3);
      }
      return B;
    },
    // A smooth surface through closed cross-sections, bottom to top, closed at both ends: each
    // { z, x (its middle, forward), rx (half its depth), ry (half its width), p (squareness: 2 an
    // ellipse, more a rounded rectangle) }. Normals are smoothed from the faces.
    loft(sections, colour, seg = 24) {
      const P = [], tri = [];
      for (const S of sections) {
        const e = 2 / (S.p || 2);
        for (let i = 0; i < seg; i++) {
          const t = (i / seg) * 2 * Math.PI, c = Math.cos(t), sn = Math.sin(t);
          P.push([S.x + S.rx * Math.sign(c) * Math.abs(c) ** e, S.ry * Math.sign(sn) * Math.abs(sn) ** e, S.z]);
        }
      }
      const n = sections.length, lo = P.length, hi = lo + 1, first = sections[0], last = sections[n - 1];
      P.push([first.x, 0, first.z], [last.x, 0, last.z]);
      // Each ring runs anticlockwise seen from above, so these face outwards.
      for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) {
        const a = j * seg + i, b = j * seg + ((i + 1) % seg), c = a + seg, d = b + seg;
        tri.push([a, b, d], [a, d, c]);
      }
      for (let i = 0; i < seg; i++) {
        tri.push([lo, (i + 1) % seg, i]);
        tri.push([hi, (n - 1) * seg + i, (n - 1) * seg + ((i + 1) % seg)]);
      }
      const N = P.map(() => [0, 0, 0]);
      for (const [a, b, c] of tri) {
        const f = cross(P[b].map((v, k) => v - P[a][k]), P[c].map((v, k) => v - P[a][k]));
        for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v][k] += f[k];
      }
      const base = pos.length / 3;
      P.forEach((p, i) => vert(p, norm(N[i]), colour));
      for (const t of tri) idx.push(...t.map((v) => base + v));
      return B;
    },
    // Builds what build() adds moved by f: (p, n) => [p, n].
    moved(f, build) {
      const was = place;
      place = was ? (p, n) => was(...f(p, n)) : f;
      build();
      place = was;
      return B;
    },
    done: () => ({ pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), col: Uint8Array.from(col), idx: Uint32Array.from(idx), gloss: 0.15 }),
  };
  return B;
}

// The body from the crotch to the neck, standing (dz moves it up or down): wide at the hips, in at
// the waist, widest across the chest under the arms, then the shoulders slope up into the neck.
const TORSO = [
  { z: 0.8, x: 0, rx: 0.085, ry: 0.13 },
  { z: 0.88, x: -0.005, rx: 0.11, ry: 0.17, p: 2.2 },
  { z: 0.97, x: 0, rx: 0.105, ry: 0.165, p: 2.2 },
  { z: 1.06, x: 0.005, rx: 0.095, ry: 0.145, p: 2.2 },
  { z: 1.16, x: 0.015, rx: 0.105, ry: 0.155, p: 2.4 },
  { z: 1.27, x: 0.02, rx: 0.115, ry: 0.165, p: 2.6 },
  { z: 1.35, x: 0.015, rx: 0.11, ry: 0.176, p: 2.8 },
  { z: 1.41, x: 0, rx: 0.09, ry: 0.176, p: 3 },
  { z: 1.455, x: -0.01, rx: 0.07, ry: 0.13, p: 2.5 },
  { z: 1.49, x: -0.005, rx: 0.052, ry: 0.06 },
  { z: 1.58, x: 0, rx: 0.045, ry: 0.045 },
];

// The figure: 'standing' (1.75 m tall) or 'sitting' (on a 0.45 m stool), its torso lowered by SIT.
const SIT = 0.35;
// colour: the figure's, sRGB 0-255 (the stool keeps its own).
export function personGeometry(posture = 'standing', colour = PERSON_COLOUR) {
  const c = colour, B = builder(), sitting = posture === 'sitting', dz = sitting ? -SIT : 0;
  const side = (f) => { f(1); f(-1); };
  B.loft(TORSO.map((S) => ({ ...S, z: S.z + dz })), c);
  // Head and nose (so the way it faces shows).
  B.sphere([0.005, 0, 1.65 + dz], [0.1, 0.078, 0.11], c, 16, 12);
  B.sphere([0.093, 0, 1.635 + dz], [0.02, 0.013, 0.02], c, 8, 6);
  side((s) => {
    // The shoulder joint, below the top of the shoulder, and the arm hanging from it.
    const sh = [-0.005, s * 0.178, 1.37 + dz];
    B.sphere(sh, 0.056, c, 12, 8);
    if (sitting) {
      // Hands resting on the thighs.
      const el = [0.05, s * 0.212, 0.76], wr = [0.27, s * 0.17, 0.64];
      B.capsule(sh, el, [0.048, 0.038], c).capsule(el, wr, [0.038, 0.028], c);
      B.sphere([0.31, s * 0.165, 0.62], [0.055, 0.03, 0.022], c, 10, 6);
    } else {
      const el = [-0.01, s * 0.205, 1.09], wr = [0.03, s * 0.212, 0.85];
      B.capsule(sh, el, [0.052, 0.038], c).capsule(el, wr, [0.038, 0.028], c);
      B.sphere([0.035, s * 0.212, 0.78], [0.028, 0.018, 0.075], c, 10, 6);
    }
    // Legs and feet: thighs from inside the hips.
    const hip = [0, s * 0.09, 0.88 + dz], knee = sitting ? [0.43, s * 0.1, 0.52] : [0.015, s * 0.1, 0.5];
    const ankle = sitting ? [0.45, s * 0.105, 0.085] : [0, s * 0.105, 0.085];
    B.capsule(hip, knee, [0.085, 0.052], c).capsule(knee, ankle, [0.05, 0.035], c);
    B.sphere([ankle[0] + 0.06, s * 0.105, 0.04], [0.12, 0.045, 0.04], c, 12, 8);
  });
  if (sitting) {
    // The stool: a round seat on four legs.
    B.limb([0, 0, 0.41], [0, 0, 0.45], 0.19, STOOL_COLOUR, 16).sphere([0, 0, 0.45], [0.19, 0.19, 0.005], STOOL_COLOUR, 16, 4).sphere([0, 0, 0.41], [0.19, 0.19, 0.005], STOOL_COLOUR, 16, 4);
    for (const [x, y] of [[0.12, 0.12], [0.12, -0.12], [-0.12, 0.12], [-0.12, -0.12]]) B.limb([x * 1.25, y * 1.25, 0], [x, y, 0.41], 0.016, STOOL_COLOUR, 6);
  }
  return B.done();
}

// ---------------------------------------------------------------------------------------------
// The figure in motion: the standing figure with its joints turned (walk.js's follow view).
//
// A pose turns each limb from where it is standing (personGeometry), in radians:
//   legs[i], arms[i] (0 the left, 1 the right): swing (forwards), spread (out to the side), and
//     knee or elbow (more bent: the shin back, the forearm forwards);
//   legs[i].foot: the foot's pitch, toes down (not from the shin: a planted foot stays flat);
//   lean: the body above the hips, forwards; shift: [x, y] m, the hips and body moved over the feet;
//   breath: m, the chest and shoulders rising;
//   plant: the lowest foot stands on the ground (the body drops as the legs spread, as when
//     walking); otherwise the hips stay at their height (in the air).
// Every pose has the same vertices and triangles, so a figure can be moved by new positions only.

const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
};
// Turned about y (the figure's left) by b: +x goes down, +z forwards. A positive b leans the body
// forwards, or points the toes down.
const pitch = (b, v) => { const c = Math.cos(b), s = Math.sin(b); return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]; };
// A limb's direction from its swing t (forwards) and spread a (outwards on side s): down at 0, 0.
const limbDir = (t, a, s) => [Math.sin(t), s * Math.sin(a) * Math.cos(t), -Math.cos(a) * Math.cos(t)];
const limbAngles = (d, s) => [Math.asin(d[0]), Math.atan2(s * d[1], -d[2])];
// The rotation taking unit vector a to unit vector b.
const turnBetween = (a, b) => {
  const c = V.cross(a, b), d = V.dot(a, b), k = 1 / (1 + d);
  return (v) => { const cv = V.cross(c, v), cd = V.dot(c, v) * k; return [v[0] * d + cv[0] + c[0] * cd, v[1] * d + cv[1] + c[1] * cd, v[2] * d + cv[2] + c[2] * cd]; };
};

// The standing figure's joints (left side; the right mirrors it), and its limbs' lengths and angles.
const JOINTS = { hip: [0, 0.09, 0.88], knee: [0.015, 0.1, 0.5], ankle: [0, 0.105, 0.085], shoulder: [-0.005, 0.178, 1.37], elbow: [-0.01, 0.205, 1.09], wrist: [0.03, 0.212, 0.85] };
const bone = (a, b) => { const d = V.sub(JOINTS[b], JOINTS[a]), l = V.len(d); return { len: l, dir: V.scale(d, 1 / l), angles: limbAngles(V.scale(d, 1 / l), 1) }; };
const BONES = { thigh: bone('hip', 'knee'), shin: bone('knee', 'ankle'), upper: bone('shoulder', 'elbow'), fore: bone('elbow', 'wrist') };
const FOOT = { at: [0.06, 0, -0.045], r: [0.12, 0.045, 0.04] }; // from the ankle
const HAND = { at: [0.005, 0, -0.07], r: [0.028, 0.018, 0.075] }; // from the wrist
const HIPS = [0, 0, 0.9]; // the body leans about this
const NECK = [0, 0, 1.52]; // the head nods about this

export const STILL_POSE = Object.freeze({ lean: 0, shift: [0, 0], breath: 0, plant: true,
  legs: [0, 1].map(() => ({ swing: 0, spread: 0, knee: 0, foot: 0 })), arms: [0, 1].map(() => ({ swing: 0, spread: 0, elbow: 0 })) });

// The standing figure in a pose (see above).
export function posedPersonGeometry(colour = PERSON_COLOUR, pose = STILL_POSE) {
  const c = colour, B = builder(), shift = [pose.shift?.[0] || 0, pose.shift?.[1] || 0, 0], breath = pose.breath || 0;
  const sides = [1, -1];
  // Legs first: where the feet are says how far the body drops.
  const legs = sides.map((s, i) => {
    const L = pose.legs?.[i] || STILL_POSE.legs[i], T = BONES.thigh.angles, S = BONES.shin.angles;
    const ts = T[0] + L.swing, ta = T[1] + L.spread, ss = ts - (T[0] - S[0]) - L.knee, sa = ta + (S[1] - T[1]);
    const hip = V.add([JOINTS.hip[0], s * JOINTS.hip[1], JOINTS.hip[2]], shift);
    const knee = V.add(hip, V.scale(limbDir(ts, ta, s), BONES.thigh.len)), ankle = V.add(knee, V.scale(limbDir(ss, sa, s), BONES.shin.len));
    const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((a) => pitch(L.foot, a)), foot = V.add(ankle, pitch(L.foot, FOOT.at));
    // The sole's lowest point: the bottom of the foot, tilted (an ellipse in the x-z plane).
    const low = foot[2] - Math.hypot(axes[0][2] * FOOT.r[0], axes[2][2] * FOOT.r[2]);
    return { hip, knee, ankle, foot, axes, low };
  });
  const drop = pose.plant === false ? 0 : Math.min(...legs.map((l) => l.low));
  const down = (p) => [p[0], p[1], p[2] - drop];
  B.moved((p, n) => [down(p), n], () => {
    for (const l of legs) {
      B.capsule(l.hip, l.knee, [0.085, 0.052], c).capsule(l.knee, l.ankle, [0.05, 0.035], c);
      B.sphere(l.foot, FOOT.r, c, 12, 8, l.axes);
    }
  });
  // The body above the hips: leant forwards about them, over the shifted hips.
  const lean = pose.lean || 0, pivot = V.add(HIPS, shift);
  const upper = (p, n) => [down(V.add(pivot, pitch(lean, V.sub(V.add(p, shift), pivot)))), pitch(lean, n)];
  B.moved(upper, () => {
    // The chest rises with a breath, the lower back stays.
    const rise = (z) => breath * Math.min(1, Math.max(0, (z - 1.0) / 0.45));
    B.loft(TORSO.map((S) => ({ ...S, z: S.z + rise(S.z), rx: S.rx * (1 + rise(S.z) * 3), ry: S.ry * (1 + rise(S.z) * 1.5) })), c);
    // The head nods back a little against the lean, so it looks ahead.
    B.moved((p, n) => [V.add([0, 0, breath], V.add(NECK, pitch(-lean * 0.6, V.sub(p, NECK)))), pitch(-lean * 0.6, n)], () => {
      B.sphere([0.005, 0, 1.65], [0.1, 0.078, 0.11], c, 16, 12);
      B.sphere([0.093, 0, 1.635], [0.02, 0.013, 0.02], c, 8, 6);
    });
    sides.forEach((s, i) => {
      const A = pose.arms?.[i] || STILL_POSE.arms[i], U = BONES.upper.angles, F = BONES.fore.angles;
      const us = U[0] + A.swing, ua = U[1] + A.spread, fs = us + (F[0] - U[0]) + A.elbow, fa = ua + (F[1] - U[1]);
      const sh = [JOINTS.shoulder[0], s * JOINTS.shoulder[1], JOINTS.shoulder[2] + breath];
      const ud = limbDir(us, ua, s), fd = limbDir(fs, fa, s), el = V.add(sh, V.scale(ud, BONES.upper.len)), wr = V.add(el, V.scale(fd, BONES.fore.len));
      // The hand turns with the forearm from where it hangs standing.
      const f0 = BONES.fore.dir, turn = turnBetween([f0[0], s * f0[1], f0[2]], fd);
      B.sphere(sh, 0.056, c, 12, 8);
      B.capsule(sh, el, [0.052, 0.038], c).capsule(el, wr, [0.038, 0.028], c);
      B.sphere(V.add(wr, turn(HAND.at)), HAND.r, c, 10, 6, [turn([1, 0, 0]), turn([0, 1, 0]), turn([0, 0, 1])]);
    });
  });
  return B.done();
}

// A pose for a figure on the move, from how it moves (all optional, 0 unless given):
//   phase: radians through its stride (the left leg forward at π/2, the right at 3π/2);
//   gait: 0 standing to 1 walking in full stride; run: 0 walking to 1 running;
//   air: 0 on the ground to 1 in the air (jumping or falling); rise: in the air, 1 going up, 0 down;
//   fly: 0 to 1 hovering (Fly on); speed: m/s (leans a flying figure forwards);
//   crouch: 0 to 1 (landing, or about to take off); idle: 0 to 1 standing still (breathes, shifts
//   its weight); lean: radians more forwards; t: seconds, a clock for the idle and flying motions.
export function posePerson(m = {}) {
  const { phase = 0, gait = 0, run = 0, air = 0, rise = 0, fly = 0, crouch = 0, idle = 0, speed = 0, lean = 0, t = 0 } = m;
  const mix = (a, b, k) => a + (b - a) * k, clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const TAU = 2 * Math.PI, move = clamp(speed / 6, 0, 1);
  const shiftY = idle * 0.012 * Math.sin(TAU * 0.07 * t);
  const legs = [], arms = [];
  for (let i = 0; i < 2; i++) {
    const s = i ? -1 : 1, p = phase + (i ? Math.PI : 0), sp = Math.sin(p);
    // Striding: the knee bends most early in the swing forwards, and is nearly straight on the ground.
    const bend = Math.max(0, Math.cos(p + 0.5)) ** 1.5;
    let leg = { swing: gait * (mix(0.36, 0.62, run) * sp + run * 0.12), spread: -s * shiftY / 0.8, knee: gait * (mix(0.05, 0.3, run) + bend * mix(0.95, 1.9, run)), foot: gait * mix(0.1 - 0.35 * sp, 0.25 - 0.55 * sp, run) };
    let arm = { swing: -gait * (mix(0.32, 0.55, run) * sp - run * 0.1) + idle * 0.03 * Math.sin(TAU * 0.07 * t + i), spread: 0, elbow: gait * mix(0.15 + 0.25 * Math.max(0, -sp), 1.25 + 0.25 * Math.max(0, -sp), run) };
    // In the air: tucked going up, then arms out coming down.
    if (air > 0) {
      const up = { leg: { swing: i ? 0.3 : 0.6, spread: 0.05, knee: i ? 0.9 : 1.2, foot: 0.3 }, arm: { swing: 0.5, spread: 0.3, elbow: 0.5 } };
      const down = { leg: { swing: i ? 0.05 : 0.35, spread: 0.12, knee: i ? 0.3 : 0.6, foot: 0.2 }, arm: { swing: 0.25, spread: 1.0 + 0.08 * Math.sin(7 * t + 2 * i), elbow: 0.35 } };
      const to = (a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, mix(a[k], b[k], rise)]));
      const L = to(down.leg, up.leg), A = to(down.arm, up.arm);
      leg = Object.fromEntries(Object.keys(leg).map((k) => [k, mix(leg[k], L[k], air)]));
      arm = Object.fromEntries(Object.keys(arm).map((k) => [k, mix(arm[k], A[k], air)]));
    }
    // Hovering: legs hanging and trailing as it moves, arms a little out, drifting.
    if (fly > 0) {
      const L = { swing: -0.12 - 0.4 * move + 0.04 * Math.sin(TAU * 0.3 * t + 2 * i), spread: 0.06, knee: (i ? 0.5 : 0.3) + 0.1 * move, foot: 0.5 };
      const A = { swing: 0.1 - 0.35 * move, spread: 0.45 - 0.2 * move + 0.05 * Math.sin(TAU * 0.25 * t + i), elbow: 0.3 };
      leg = Object.fromEntries(Object.keys(leg).map((k) => [k, mix(leg[k], L[k], fly)]));
      arm = Object.fromEntries(Object.keys(arm).map((k) => [k, mix(arm[k], A[k], fly)]));
    }
    // Crouching: hips and knees bend, the feet stay flat.
    leg.swing += 0.55 * crouch; leg.knee += 1.15 * crouch;
    arm.swing += 0.3 * crouch; arm.elbow += 0.3 * crouch;
    legs.push(leg); arms.push(arm);
  }
  return {
    lean: gait * mix(0.04, 0.16, run) + 0.35 * crouch + fly * 0.45 * move + lean,
    shift: [0, shiftY], breath: idle * 0.004 * Math.sin(TAU * 0.23 * t), plant: air < 0.5 && fly < 0.5, legs, arms,
  };
}

// How tall the figure is, m: for picking it on screen.
export const PERSON_HEIGHT = { standing: 1.76, sitting: 1.41 };
