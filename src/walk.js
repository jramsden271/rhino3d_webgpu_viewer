// Pedestrian mode: walk around the model at eye height, with WASD / arrow keys and drag to look.
//
// The walker is a vertical cylinder standing on the highest surface under its footprint. Each frame
// the renderer draws a small view of the surroundings (Renderer.probe): a ground map looking down
// from head height, and four views looking out sideways between step height and head height, so
// walls modelled as single vertical surfaces are seen too. Results arrive a frame or two late,
// which the footprint and body radius cover at walking speed.
//
// Rules: steps and walls up to STEP high are climbed; anything between STEP and the top of the
// head blocks, and movement slides along it. Where the ground drops away the walker waits LEDGE
// seconds (gaps between floors in imperfect models) and then falls under gravity. A fall with
// nothing below, or below the model, returns the walker to its last stable position.
//
// Space jumps (an upward kick, then gravity). E and Q rise and sink at a steady speed, ignoring
// gravity while held; sinking stops on the ground. With Fly on there is no gravity: the walker
// hovers wherever E and Q leave it, stays level off edges, and lands when ground comes up to it.
// Turning Fly on while standing lifts the walker a few metres first, after a crouch: the view dips,
// pauses, and comes back to the horizontal on the way up.
//
// Two views (settings.view): 'eye', at the walker's eyes, and 'follow', a camera behind and above
// a figure of the walker (person.js), as in many games. In the follow view, dragging swings the
// camera round the figure, and it stays there; the keys walk the way the camera looks, as at eye
// level, and the figure turns to face the way it goes. The wheel moves the camera nearer or
// further, and the camera comes in front of anything between it and the figure (but trees). The
// figure strides in time with the ground it covers, runs, leans into turns, jumps, falls, lands,
// hovers when flying, and breathes when standing still.
//
// All lengths here are in metres; the model is in its own units (mpu = metres per unit).

import { V3 } from './math.js';
import { PERSON_COLOUR, posePerson, posedPersonGeometry } from './person.js';
import { PROBE } from './renderer.js';

export const WALK = {
  EYE: 1.5,         // eye height above the ground
  HEAD: 1.65,       // top of the head: obstacles below this block
  STEP: 1.0,        // highest step or wall that can be climbed
  BODY: 0.25,       // body radius: keeps the eye this far from walls
  FOOT: 0.25,       // footprint radius: the ground is the highest surface within it
  DROP: 0.3,        // drops up to this follow the ground (stairs down); more is a fall
  LEDGE: 0.15,      // seconds over a drop before falling starts
  MIN_SPEED: 0.5,   // walking speed range (m/s) of the Walk panel's slider
  MAX_SPEED: 15,
  MIN_FOV: 10,      // field of view range (degrees) for zooming with the mouse wheel
  MAX_FOV: 75,
  RUN: 3,           // Shift runs at this times the walking speed
  STICK_RUN: 1.6,   // the thumb stick runs when pushed this far past its rim (1)
  ACCEL: 0.08,      // time constant for speeding up and slowing down
  LOOKAHEAD: 0.1,   // seconds of travel the probes look ahead (beyond REACH and GROUND_HALF)
  SUBSTEP: 0.1,     // longest single move, so thin walls cannot be stepped over
  GRAVITY: 9.81,
  JUMP: 3.5,        // take-off speed (m/s) of a jump: about 0.6 m high
  LIFT: 10,         // take-off speed (m/s) on turning Fly on: about 5 m high
  CROUCH: 0.12,     // seconds the view pauses, dipped by DIP, before that take-off
  CLIMB: 2,         // rising and sinking speed (m/s) with E and Q; Shift multiplies it by RUN
  GROUND_HALF: 1.5, // the ground map covers ±this around the walker
  REACH: 0.6,       // the wall views look this far out
  LOST: 3,          // seconds falling with nothing below before returning
  LOCK: 1,          // seconds the controls are locked after returning
  EASE: 0.07,       // time constant for the eye following steps up and down
  DIP: 10,          // degrees a level view jerks down on landing from a fall; an upward view jerks to this below the horizontal
  DIP_HEIGHT: 10,   // a fall of this many metres gets all of DIP (linear from nothing)
  DIP_FADE: 20,     // a view this many degrees below the horizontal has no jerk (linear from DIP at level)
  JERK: 0.03,       // time constant for that jerk
  BOB: 0.03,        // how far (m) the eye bobs above and below its height, at any speed
  BOB_RATE: 1.5,    // bobs a second
  BOB_RUN: 0.06,    // the same with Shift held
  BOB_RUN_RATE: 2.6,
  BOB_EASE: 0.12,   // time constant for the bob starting and dying away
};

// The follow view (lengths in metres, times in seconds).
export const FOLLOW = {
  AT: 1.45,         // the camera looks at the figure this high (about its shoulders)
  DIST: 5,          // and from this far, to start with
  MIN_DIST: 1.2,    // the wheel's range
  MAX_DIST: 20,
  PITCH: 0.3,       // radians the camera looks down on changing to it
  MIN_PITCH: -0.5,  // dragging's range: up from below the shoulders to nearly overhead
  MAX_PITCH: 1.45,
  CLEAR: 0.25,      // the camera stays this far in front of a surface between it and the figure
  NEAREST: 0.3,     // and no nearer to the figure than this
  HIDE: 0.55,       // nearer than this, the figure is hidden (the camera would be inside it)
  RAY: 0.15,        // half the width of the view looking for those surfaces
  IN: 0.04,         // time constants for the camera coming in, in front of a surface, and going
  OUT: 0.35,        //   back out once it is clear
  TURN: 0.1,        // for the figure turning to the way it goes
  ROLL: 0.2,        // for its lean into turns: a share of what a turn this tight at this speed
  LEAN: [0.25, 0.6], //   would tip it over by (walking, running), up to MAX_ROLL radians
  MAX_ROLL: 0.25,
  SLOT: 'walkFigure', // the renderer's actor slot for it
};

// How long a stride is (both feet, m) at speed v (m/s): longer the faster, up to a limit, then the
// legs go faster instead (up to MAX_CADENCE strides a second).
const strideLength = (v) => Math.min(3.6, 0.85 + 0.5 * v);
const MAX_CADENCE = 3.2;
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const MOVE_KEYS = { w: [1, 0], arrowup: [1, 0], s: [-1, 0], arrowdown: [-1, 0], a: [0, -1], arrowleft: [0, -1], d: [0, 1], arrowright: [0, 1] };
const CLIMB_KEYS = { e: 1, q: -1 };

export class Walker {
  // ctx: { camera, renderer, mpu(): metres per model unit, bounds(): [min, max] of what is shown,
  //        shift(): Shift held, onExit(), notice(text, ms), fade(), colour(): the figure's sRGB (optional) }
  constructor(ctx) {
    this.ctx = ctx;
    this.active = false;
    this.keys = new Set();
    this.stick = null; // a thumb stick on touch screens: [forward, right], 1 at its rim
    // Set from the Walk panel: walking speed in m/s, walls block, no gravity, the view ('eye' or
    // 'follow') and how far the follow camera is (m).
    this.settings = { speed: 1.4, collide: true, fly: false, view: 'eye', followDist: FOLLOW.DIST };
  }

  // Current target speed in m/s.
  speed() { return this.settings.speed * (this.ctx.shift() ? WALK.RUN : 1); }

  get u() { return 1 / this.ctx.mpu(); } // model units per metre

  get follow() { return this.settings.view === 'follow'; }

  // Where the walker's eyes are (model units): the camera, at eye level.
  get eye() { return [this.pos[0], this.pos[1], this.foot + WALK.EYE * this.u + this.lag + this.bob]; }

  // The way the walker faces, level: [x, y], unit length.
  get facing() {
    if (this.follow && this.fig) return [Math.cos(this.fig.heading), Math.sin(this.fig.heading)];
    const f = this.ctx.camera.forward, l = Math.hypot(f[0], f[1]);
    return l > 1e-6 ? [f[0] / l, f[1] / l] : [Math.cos(this.ctx.camera.yaw + Math.PI), Math.sin(this.ctx.camera.yaw + Math.PI)];
  }

  // Changes the view, walking or not.
  setView(view) {
    if (view !== 'eye' && view !== 'follow') return;
    const was = this.settings.view;
    this.settings.view = view;
    if (!this.active || was === view) return;
    const { camera } = this.ctx;
    this.jerk = this.level = false;
    if (view === 'follow') {
      this.startFigure();
      camera.pitch = FOLLOW.PITCH;
    } else {
      this.hideFigure();
      camera.pitch = 0;
      camera.distance = 5 * this.u;
    }
    this.updateCamera(0);
  }

  // Choosing where to start: the person picks a point in the model (main.js), then enter(point).
  // exit() cancels it.
  place() { this.placing = true; }

  // Starts walking from the current camera, or with start ([x, y, z], model units) standing on the
  // ground below that point, looking level. Resolves false, with a notice, when there is nothing
  // below to stand on.
  async enter(start = null) {
    const { camera } = this.ctx, u = this.u;
    const before = camera.snapshot();
    camera.ortho = false;
    if (start) {
      camera.pitch = 0;
      camera.distance = 5 * u;
      camera.target = V3.sub([start[0], start[1], start[2] + WALK.EYE * u], V3.scale(camera.dir, camera.distance));
    }
    const eye = camera.eye;
    this.placing = false;
    this.active = true;
    this.pending = true;
    this.keys.clear();
    this.stick = null;
    Object.assign(this, { pos: [eye[0], eye[1]], foot: eye[2] - WALK.EYE * u, vz: 0, air: 0, grounded: false, entryFall: false,
      lag: 0, lockUntil: 0, stable: [], lastStable: 0, map: null, vel: [0, 0], level: false, jerk: false, crouch: 0, bob: 0, bobHeight: 0, bobPhase: 0, fallFrom: 0, last: performance.now(), gen: (this.gen || 0) + 1 });
    this.fov0 = camera.fov;
    camera.distance = 5 * u; // keeps the near plane and haze sensible at eye level
    camera.target = V3.sub(eye, V3.scale(camera.dir, camera.distance));
    // The first look round: the ground straight below the camera, however far down.
    let map = null;
    while (this.active && !(map = await this.look(eye[2] + 0.01 * u))) await new Promise(requestAnimationFrame);
    if (!this.active) return false;
    this.pending = false;
    const g = map && this.groundAt(this.pos, WALK.FOOT * u, eye[2], map);
    if (g == null) {
      camera.restore(before);
      this.ctx.notice('There is nothing below the camera to stand on. Move the camera over the model, then start walking.');
      this.exit();
      return false;
    }
    this.map = map;
    // Closer than eye height, or a chosen start point: stand on it.
    if (start || g > eye[2] - WALK.EYE * u) { this.foot = g; this.grounded = true; }
    else { this.entryFall = true; this.fallFrom = this.foot; }
    if (this.follow) { this.startFigure(); camera.pitch = FOLLOW.PITCH; }
    this.updateCamera(0);
    return true;
  }

  exit() {
    if (this.placing) { this.placing = false; this.ctx.onExit(); return; }
    if (!this.active) return;
    this.active = false;
    this.keys.clear();
    this.stick = null;
    if (this.fov0) this.ctx.camera.fov = this.fov0;
    this.ctx.onExit(); // which may ask which way the figure faced
    this.hideFigure();
  }

  // Keyboard: returns true when the key was used for walking.
  key(e, down) {
    const k = e.key.toLowerCase();
    if (k === ' ') { if (down && !e.repeat) this.jump(); return true; }
    if (k === 'c') { if (down && !e.repeat) this.setView(this.follow ? 'eye' : 'follow'); return true; }
    if (!MOVE_KEYS[k] && !CLIMB_KEYS[k]) return false;
    if (!down) this.keys.delete(k);
    else { this.keys.add(k); if (MOVE_KEYS[k]) this.skipFall(); }
    return true;
  }
  blur() { this.keys.clear(); this.stick = null; }

  // Jumps from the ground (not while flying, where E rises instead).
  // In the follow view the figure squats first, for a moment (as Fly's lift does), then springs.
  jump() {
    if (this.settings.fly) return;
    if (!this.follow) { this.kick(WALK.JUMP); return; }
    if (this.ready && !this.crouch) { this.crouch = WALK.CROUCH; this.spring = WALK.JUMP; }
  }

  // Fly was just turned on: crouches, then update() takes off, slowing to a hover as gravity would
  // stop a jump. A view pointing up dips to below the horizontal.
  lift() {
    if (!this.active || !this.ready || this.crouch) return;
    this.crouch = WALK.CROUCH;
    if (this.follow) return; // the figure crouches instead (figureMotion)
    const lim = (89 * Math.PI) / 180;
    this.jerk = Math.min(lim, Math.max(0, this.ctx.camera.pitch) + (WALK.DIP * Math.PI) / 180);
    this.level = false;
  }

  get ready() { return this.grounded && performance.now() >= this.lockUntil; }

  kick(speed) {
    if (this.ready) Object.assign(this, { grounded: false, vz: speed * this.u, air: 0, fallFrom: this.foot });
  }

  // A long fall on entry ends as soon as the person moves or clicks (unless flying: then the
  // walker stays where the camera was).
  skipFall() {
    if (!this.entryFall || !this.map || this.settings.fly) return;
    const g = this.groundAt(this.pos, WALK.FOOT * this.u, this.foot + WALK.HEAD * this.u);
    if (g != null) this.land(g);
  }

  // Drag to look: dx, dy in CSS pixels. The view follows the pointer. In the follow view, the camera
  // swings round the figure.
  turn(dx, dy) {
    if (this.follow) {
      const { camera } = this.ctx;
      camera.yaw -= dx * 0.004;
      camera.pitch = Math.max(FOLLOW.MIN_PITCH, Math.min(FOLLOW.MAX_PITCH, camera.pitch + dy * 0.004));
      this.updateCamera(0);
      return;
    }
    if (this.crouch) return; // over in a moment, and the dip has to finish where it started
    const { camera } = this.ctx, eye = camera.eye;
    const lim = (89 * Math.PI) / 180;
    this.level = this.jerk = false;
    camera.yaw -= dx * 0.004;
    camera.pitch = Math.max(-lim, Math.min(lim, camera.pitch + dy * 0.004));
    camera.target = V3.sub(eye, V3.scale(camera.dir, camera.distance));
  }

  // Mouse wheel: zooms by narrowing or widening the field of view (the eye stays where the walker
  // stands). Walking ends with the field of view it started with. In the follow view, it moves the
  // camera nearer the figure or further away.
  zoom(deltaY) {
    if (this.follow) {
      this.settings.followDist = Math.max(FOLLOW.MIN_DIST, Math.min(FOLLOW.MAX_DIST, this.settings.followDist * Math.exp(deltaY * 0.0015)));
      this.updateCamera(0);
      return;
    }
    const { camera } = this.ctx, deg = Math.PI / 180;
    camera.fov = Math.max(WALK.MIN_FOV * deg, Math.min(WALK.MAX_FOV * deg, camera.fov * Math.exp(deltaY * 0.0015)));
  }

  // Ask the renderer for the surroundings at the current position. top: the ground map looks down
  // from here. Resolves to the decoded map, or null if a previous look is still in flight or the
  // probe failed (the caller asks again).
  async look(top) {
    const { renderer } = this.ctx, u = this.u, [mn] = this.ctx.bounds();
    // Faster movement looks further ahead, so walls are seen before the walker reaches them.
    const ahead = Math.max(this.speed(), Math.hypot(...(this.vel || [0, 0]))) * WALK.LOOKAHEAD;
    const q = { x: this.pos[0], y: this.pos[1], half: (WALK.GROUND_HALF + ahead) * u, top, bottom: Math.min(mn[2], this.foot) - 5 * u,
      reach: (WALK.REACH + ahead) * u, z0: this.foot + WALK.STEP * u, z1: this.foot + WALK.HEAD * u };
    // The follow camera: is anything between the figure and where the camera wants to be?
    if (this.follow && this.fig) {
      const from = this.followAt(), to = V3.add(from, V3.scale(this.ctx.camera.dir, this.settings.followDist * u));
      q.ray = { from, to, half: FOLLOW.RAY * u };
    }
    const r = await renderer.probe(q);
    if (!r) return null;
    // Ground cells by row and column, and the walls as a list of hit points.
    const G = PROBE.ground, cell = (2 * q.half) / G;
    const walls = [];
    for (let i = 0; i < r.walls.length; i += 4) if (r.walls[i + 3] > 0) walls.push(r.walls[i], r.walls[i + 1], r.walls[i + 2]);
    return { x0: q.x - q.half, y1: q.y + q.half, cell, G, g: r.ground, walls, ray: q.ray ? r.ray ?? Infinity : null };
  }

  // Highest ground within radius r of p that is no higher than `below`, or null (nothing there,
  // or p is off the map).
  groundAt(p, r, below, map = this.map) {
    if (!map) return null;
    const { x0, y1, cell, G, g } = map;
    const c0 = Math.floor((p[0] - r - x0) / cell), c1 = Math.floor((p[0] + r - x0) / cell);
    const r0 = Math.floor((y1 - p[1] - r) / cell), r1 = Math.floor((y1 - p[1] + r) / cell);
    if (c0 < 0 || r0 < 0 || c1 >= G || r1 >= G) return null;
    let best = null;
    for (let row = r0; row <= r1; row++)
      for (let col = c0; col <= c1; col++) {
        const i = (row * G + col) * 4;
        if (g[i + 3] <= 0) continue;
        const dx = g[i] - p[0], dy = g[i + 1] - p[1], z = g[i + 2];
        if (dx * dx + dy * dy <= r * r && z <= below && (best == null || z > best)) best = z;
      }
    return best;
  }

  // Obstacle points (x, y) near p: wall hits and ground cells between step and head height.
  obstacles(p, r) {
    const u = this.u, lo = this.foot + WALK.STEP * u, hi = this.foot + WALK.HEAD * u, out = [], m = this.map;
    const near = (x, y) => (x - p[0]) ** 2 + (y - p[1]) ** 2 < r * r;
    const w = m.walls;
    for (let i = 0; i < w.length; i += 3) if (w[i + 2] > lo && w[i + 2] < hi && near(w[i], w[i + 1])) out.push([w[i], w[i + 1]]);
    const { x0, y1, cell, G, g } = m;
    const c0 = Math.max(0, Math.floor((p[0] - r - x0) / cell)), c1 = Math.min(G - 1, Math.floor((p[0] + r - x0) / cell));
    const r0 = Math.max(0, Math.floor((y1 - p[1] - r) / cell)), r1 = Math.min(G - 1, Math.floor((y1 - p[1] + r) / cell));
    for (let row = r0; row <= r1; row++)
      for (let col = c0; col <= c1; col++) {
        const i = (row * G + col) * 4;
        if (g[i + 3] > 0 && g[i + 2] > lo && g[i + 2] < hi && near(g[i], g[i + 1])) out.push([g[i], g[i + 1]]);
      }
    return out;
  }

  land(g) {
    this.lag += this.foot - g;
    if (this.entryFall) this.lag = 0;
    // After a real fall, the view comes back to the horizontal. Unless it already points well down,
    // it first jerks down to the angle in this.jerk, to feel the impact.
    const fell = (this.fallFrom - g) / this.u;
    // The figure lands with a crouch, deeper the further it fell (from the top of a jump).
    if (this.fig) {
      const drop = (Math.max(this.fig.peak ?? this.foot, this.foot) - g) / this.u;
      if (!this.entryFall && drop > 0.2) this.fig.impact = Math.max(this.fig.impact, Math.min(1, 0.55 + drop / 3));
      this.fig.peak = null;
    }
    if ((this.entryFall || fell > WALK.STEP) && !this.follow) {
      const p = this.ctx.camera.pitch, fade = (WALK.DIP_FADE * Math.PI) / 180;
      const dip = ((WALK.DIP * Math.PI) / 180) * Math.min(1, fell / WALK.DIP_HEIGHT);
      this.jerk = p < 0 ? dip : p < fade ? p + dip * (1 - p / fade) : false;
      this.level = !this.jerk;
    }
    Object.assign(this, { foot: g, vz: 0, grounded: true, air: 0, entryFall: false });
  }

  // Called every frame while active.
  update(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.pending) return;
    const u = this.u, { camera } = this.ctx;
    // Keep a look in flight; each one replaces the map when it arrives, unless the walker has
    // been moved back since (gen).
    const gen = this.gen;
    this.look(this.foot + WALK.HEAD * u).then((m) => { if (m && this.active && gen === this.gen) { this.map = m; if (m.ray != null) this.clear = m.ray; } });
    if (!this.map) return;

    // Horizontal movement: the velocity (m/s) eases towards what the keys ask for.
    const f = camera.forward, fl = Math.hypot(f[0], f[1]) || 1, fwd = [f[0] / fl, f[1] / fl], right = [fwd[1], -fwd[0]];
    let mf = 0, mr = 0;
    if (now >= this.lockUntil) for (const k of this.keys) if (MOVE_KEYS[k]) { mf += MOVE_KEYS[k][0]; mr += MOVE_KEYS[k][1]; }
    let ml = Math.hypot(mf, mr), sp = ml > 0 ? this.speed() / ml : 0;
    // The thumb stick, when no key is held: slower near its middle, full speed at its rim, and a
    // run when pushed well past it.
    if (!ml && this.stick && now >= this.lockUntil) {
      [mf, mr] = this.stick;
      ml = Math.hypot(mf, mr);
      sp = ml > 0 ? (this.settings.speed * (ml > WALK.STICK_RUN ? WALK.RUN : Math.min(1, ml))) / ml : 0;
    }
    const k = 1 - Math.exp(-dt / WALK.ACCEL);
    const want = [(fwd[0] * mf + right[0] * mr) * sp, (fwd[1] * mf + right[1] * mr) * sp];
    this.vel = now < this.lockUntil ? [0, 0] : [this.vel[0] + (want[0] - this.vel[0]) * k, this.vel[1] + (want[1] - this.vel[1]) * k];
    if (!ml && Math.hypot(...this.vel) < 0.02) this.vel = [0, 0];
    const p0 = this.pos;
    if (this.vel[0] || this.vel[1]) this.move([this.vel[0] * dt * u, this.vel[1] * dt * u]);
    const p = this.pos;

    // Vertical: follow the ground, climb steps, fall where it drops away. E and Q rise and sink
    // at a steady speed (Q only off the ground).
    const fly = this.settings.fly;
    let climb = 0;
    if (now >= this.lockUntil) for (const k of this.keys) climb += CLIMB_KEYS[k] || 0;
    if (climb < 0 && this.grounded) climb = 0;
    if (climb) Object.assign(this, { grounded: false, entryFall: false, air: 0, vz: climb * WALK.CLIMB * (this.ctx.shift() ? WALK.RUN : 1) * u });
    else if (this.climbing) this.vz = 0; // let go: stop, then fall from rest
    this.climbing = climb !== 0;
    const g = this.groundAt(p, WALK.FOOT * u, this.foot + WALK.STEP * u);
    if (this.grounded) {
      if (g != null && g >= this.foot - WALK.DROP * u) {
        this.lag += this.foot - g;
        this.foot = g;
        this.air = 0;
        if (now - this.lastStable > 500) {
          this.lastStable = now;
          this.stable.push([...p, g]);
          if (this.stable.length > 3) this.stable.shift();
        }
      } else if (fly || (this.air += dt) > WALK.LEDGE) {
        // Off an edge: fall, or with Fly on, hover at this height.
        Object.assign(this, { grounded: false, fallFrom: this.foot, air: 0, vz: 0 });
      }
    } else {
      this.air += dt;
      // Only a fall under gravity counts towards levelling the view on landing.
      if (climb || fly) this.fallFrom = this.foot;
      if (!climb) this.vz -= WALK.GRAVITY * u * dt;
      if (fly && !climb) this.vz = Math.max(0, this.vz); // rising slows as usual, then hovers
      const z = this.foot + this.vz * dt;
      // Rising passes through ledges; coming down (or hovering) lands on them.
      if (g != null && z <= g && this.vz <= 0) this.land(g);
      else this.foot = z;
      const [mn] = this.ctx.bounds();
      const below = this.groundAt(p, WALK.FOOT * u, this.foot + WALK.STEP * u);
      if (!this.grounded && (this.foot < mn[2] - 2 * u || (below == null && this.air > WALK.LOST && !fly))) this.lost(now);
    }
    this.lag *= Math.exp(-dt / WALK.EASE);
    // The bob follows the distance really covered, so pushing against a wall does not bob. It stops
    // in the air and while flying.
    const moved = dt && this.grounded && !fly ? Math.hypot(p[0] - p0[0], p[1] - p0[1]) / u / dt : 0;
    const run = this.ctx.shift();
    this.bobHeight += ((moved > 0.1 ? (run ? WALK.BOB_RUN : WALK.BOB) : 0) - this.bobHeight) * (1 - Math.exp(-dt / WALK.BOB_EASE));
    this.bobPhase = (this.bobPhase + 2 * Math.PI * (run ? WALK.BOB_RUN_RATE : WALK.BOB_RATE) * dt) % (2 * Math.PI);
    this.bob = this.bobHeight * Math.sin(this.bobPhase) * u;
    if (this.follow) {
      // The camera stays as it is; the figure crouches (figureMotion), then takes off.
      if (this.crouch && (this.crouch -= dt) <= 0) {
        this.crouch = 0;
        if (this.spring) this.kick(this.spring); else if (fly) this.kick(WALK.LIFT);
        this.spring = 0;
      }
      this.figureMotion(dt, p0, p);
    } else if (this.jerk) {
      camera.pitch = this.jerk + (camera.pitch - this.jerk) * Math.exp(-dt / WALK.JERK);
      if (this.jerk - camera.pitch < 0.003) { camera.pitch = this.jerk; this.jerk = false; this.level = !this.crouch; }
    } else if (this.crouch) {
      if ((this.crouch -= dt) <= 0) {
        this.crouch = 0;
        this.level = true;
        if (this.spring) this.kick(this.spring); // a jump from the follow view, changed mid-squat
        else if (fly) this.kick(WALK.LIFT); // unless Fly was turned off again
        this.spring = 0;
      }
    } else if (this.level) {
      camera.pitch *= Math.exp(-dt / 0.15);
      if (camera.pitch < 0.003) { camera.pitch = 0; this.level = false; }
    }
    this.updateCamera(dt);
  }

  // Moves the walker by d (model units) in short steps, sliding along walls: each step is pushed
  // out from the nearest obstacle point. A step is refused if it still runs into something (unless
  // it gets the walker out of a tight spot), climbs onto ground that is too high, or leaves the map.
  move(d) {
    const u = this.u, R = WALK.BODY * u, len = Math.hypot(d[0], d[1]), collide = this.settings.collide;
    const n = Math.max(1, Math.ceil(len / (WALK.SUBSTEP * u)));
    const obs = collide ? this.obstacles([this.pos[0] + d[0] / 2, this.pos[1] + d[1] / 2], len / 2 + R * 2) : [];
    const nearest = (at) => {
      let best = null, bd = Infinity;
      for (const q of obs) { const dd = Math.hypot(at[0] - q[0], at[1] - q[1]); if (dd < bd) { bd = dd; best = q; } }
      return [best, bd];
    };
    const m = this.map, margin = (WALK.FOOT + 0.1) * u;
    for (let i = 0; i < n; i++) {
      let p = [this.pos[0] + d[0] / n, this.pos[1] + d[1] / n];
      const [, before] = nearest(this.pos);
      for (let it = 0; it < 4; it++) {
        const [q, dd] = nearest(p);
        if (!q || dd >= R || dd < 1e-9) break;
        p = [p[0] + ((p[0] - q[0]) / dd) * (R - dd), p[1] + ((p[1] - q[1]) / dd) * (R - dd)];
      }
      const [, after] = nearest(p);
      const ahead = collide ? this.groundAt(p, WALK.FOOT * u, this.foot + WALK.HEAD * u) : null;
      const onMap = p[0] - margin > m.x0 && p[0] + margin < m.x0 + m.cell * m.G && p[1] + margin < m.y1 && p[1] - margin > m.y1 - m.cell * m.G;
      if (!onMap || (after < R * 0.9 && after <= before) || (ahead != null && ahead > this.foot + WALK.STEP * u)) break;
      this.pos = p;
    }
  }

  // Fell into the abyss: back to where the walker last stood firmly.
  lost(now) {
    const s = this.stable[0];
    if (!s) { this.ctx.notice('Fell off the model.'); this.exit(); return; }
    this.pos = [s[0], s[1]];
    Object.assign(this, { foot: s[2], vz: 0, vel: [0, 0], grounded: true, air: 0, lag: 0, lockUntil: now + WALK.LOCK * 1000, map: null, stable: [s], gen: this.gen + 1 });
    this.ctx.fade();
  }

  // The camera: at the walker's eyes, or following the figure. dt: seconds since the last frame,
  // 0 to put the follow camera where it should be at once.
  updateCamera(dt = 0) {
    const { camera } = this.ctx, u = this.u;
    if (!this.follow || !this.fig) {
      camera.target = V3.sub(this.eye, V3.scale(camera.dir, camera.distance));
      return;
    }
    // As far as asked, unless something is in the way (what the last look saw along the ray).
    const want = this.settings.followDist * u, clear = Number.isFinite(this.clear) ? this.clear - FOLLOW.CLEAR * u : Infinity;
    const d = Math.max(FOLLOW.NEAREST * u, Math.min(want, clear));
    if (!dt || !this.camDist) this.camDist = d;
    else this.camDist += (d - this.camDist) * (1 - Math.exp(-dt / (d < this.camDist ? FOLLOW.IN : FOLLOW.OUT)));
    camera.target = this.followAt();
    camera.distance = this.camDist;
    this.showFigure();
  }

  // Where the follow camera looks (model units): above the figure, easing after steps as the eye does.
  followAt() { return [this.pos[0], this.pos[1], this.foot + this.lag + FOLLOW.AT * this.u]; }

  // ---------------------------------------------------------------------------------------------
  // The figure (follow view)

  // A figure for the follow view, facing the way the camera looks.
  startFigure() {
    const f = this.ctx.camera.forward, l = Math.hypot(f[0], f[1]);
    const heading = l > 1e-6 ? Math.atan2(f[1], f[0]) : this.ctx.camera.yaw + Math.PI;
    this.fig = { heading, turn: 0, roll: 0, phase: 0, speed: 0, air: 0, rise: 0, fly: this.settings.fly && !this.grounded ? 1 : 0, crouch: 0, impact: 0, t: 0, shown: null, colour: '' };
    this.clear = Infinity;
    this.camDist = 0;
  }

  hideFigure() {
    const R = this.ctx.renderer;
    if (this.fig?.shown && R) R.setActor(null, FOLLOW.SLOT);
    this.fig = null;
  }

  // How the figure moves this frame, from how the walker moved: from p0 to p (model units) in dt.
  figureMotion(dt, p0, p) {
    const F = this.fig;
    if (!F || !dt) return;
    const u = this.u, ease = (tau) => 1 - Math.exp(-dt / tau);
    const v = Math.hypot(p[0] - p0[0], p[1] - p0[1]) / u / dt; // m/s, really covered
    F.t += dt;
    // The top of a jump or fall (flying, or rising with E, the figure comes down gently).
    if (this.grounded || this.settings.fly || this.climbing) F.peak = this.grounded ? F.peak : null;
    else F.peak = Math.max(F.peak ?? this.foot, this.foot);
    // Turning to the way it goes, and leaning into the turn as a runner does.
    const before = F.heading;
    if (v > 0.2) F.heading = wrap(F.heading + wrap(Math.atan2(p[1] - p0[1], p[0] - p0[0]) - F.heading) * ease(FOLLOW.TURN));
    const rate = wrap(F.heading - before) / dt;
    const share = FOLLOW.LEAN[0] + (FOLLOW.LEAN[1] - FOLLOW.LEAN[0]) * smooth(2.2, 3.6, v);
    F.roll += (Math.max(-FOLLOW.MAX_ROLL, Math.min(FOLLOW.MAX_ROLL, share * Math.atan((v * rate) / WALK.GRAVITY))) - F.roll) * ease(FOLLOW.ROLL);
    // Striding: in time with the ground covered.
    const onFoot = this.grounded && !this.climbing;
    F.speed += ((onFoot ? v : 0) - F.speed) * ease(0.12);
    F.phase = (F.phase + 2 * Math.PI * Math.min(MAX_CADENCE, F.speed / strideLength(F.speed)) * dt) % (2 * Math.PI);
    // In the air (after the ledge's moment), going up or down; or hovering, with Fly on.
    const flying = this.settings.fly && !this.grounded, airborne = !this.grounded && !flying && (this.vz > 0 || this.air > WALK.LEDGE);
    F.air += ((airborne ? 1 : 0) - F.air) * ease(0.08);
    F.rise += ((this.vz > 0 ? 1 : 0) - F.rise) * ease(0.15);
    F.fly += ((flying ? 1 : 0) - F.fly) * ease(0.25);
    // Crouching: landing, or about to take off.
    F.impact *= Math.exp(-dt / 0.25);
    F.crouch += (Math.max(this.crouch ? 1 : 0, this.grounded ? F.impact : 0) - F.crouch) * ease(0.05);
    F.flySpeed = flying ? v : 0;
  }

  // Draws the figure where the walker is, in its pose (or hides it, with the camera too near).
  showFigure() {
    const F = this.fig, R = this.ctx.renderer, u = this.u;
    if (!F || !R) return;
    if (this.camDist < FOLLOW.HIDE * u) {
      if (F.shown) { R.setActor(null, FOLLOW.SLOT); F.shown = null; }
      return;
    }
    const pose = posePerson({ phase: F.phase, gait: Math.min(1, F.speed / 1.2), run: smooth(2.2, 3.6, F.speed), air: F.air, rise: F.rise, fly: F.fly,
      crouch: F.crouch, idle: (1 - Math.min(1, F.speed / 0.4)) * (1 - F.air) * (1 - F.fly), speed: F.flySpeed || 0, t: F.t });
    const colour = this.ctx.colour?.() || PERSON_COLOUR, geo = posedPersonGeometry(colour, pose);
    // Hovering drifts up and down a little.
    const z = this.foot + 0.03 * F.fly * Math.sin(2 * Math.PI * 0.4 * F.t) * u;
    const c = Math.cos(F.heading), s = Math.sin(F.heading), cr = Math.cos(F.roll), sr = Math.sin(F.roll);
    const fx = [c, s, 0], left = [-s * cr, c * cr, -sr], up = [-s * sr, c * sr, cr];
    const m = [fx[0] * u, fx[1] * u, 0, 0, left[0] * u, left[1] * u, left[2] * u, 0, up[0] * u, up[1] * u, up[2] * u, 0, this.pos[0], this.pos[1], z, 1];
    // Redrawn only when it has moved: standing still, the shadows and shading stay as they are
    // between the slow breaths.
    const last = F.shown, key = colour.join();
    if (last && last.colour === key && m.every((x, i) => Math.abs(x - last.m[i]) < 1e-9 * (1 + Math.abs(x))) && maxMove(geo.pos, last.pos) < 0.0015) return;
    if (!last || last.colour !== key) R.setActor(geo, FOLLOW.SLOT);
    else R.setActorShape(geo, FOLLOW.SLOT);
    R.setActorPose(m, true, FOLLOW.SLOT);
    F.shown = { m, pos: geo.pos, colour: key };
  }
}

// How far the furthest of the vertices a and b moved (m, the figure's own).
function maxMove(a, b) {
  let d = 0;
  for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
  return d;
}
