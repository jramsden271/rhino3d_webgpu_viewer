// Hatches (Rhino's filled areas) as flat triangle meshes, filled solid whatever their pattern.
//
// rhino3dm gives a hatch's plane but not its boundary loops. Its encoding (encode(): the hatch
// written as an OpenNURBS archive) holds them, though: each loop's curve is written as a nested
// object, in a class chunk (CLASS, then an 8-byte length), whose first chunk names its class and
// whose last ends it. Each such slice that names a curve class is decoded on its own
// (CommonObject.decode), giving the loop as a 2D curve in the hatch plane's coordinates. Only
// slices with that shape are decoded: decoding anything else could abort rhino3dm.
//
// Loops nest: one inside an even number of others is an outer boundary, inside an odd number a
// hole in the smallest boundary round it. Each boundary and its holes are triangulated (earcut).

// By path, not package name, so src/index.html also runs unbundled (the browser can't resolve bare names).
import earcut from '../node_modules/earcut/src/earcut.js';

const CLASS = 0x00027ffa, CLASS_UUID = 0x0002fffb, CLASS_END = 0x80027fff;
// The curve classes loops are written as, by their class ids' bytes as written: ON_LineCurve,
// ON_NurbsCurve, ON_PolyCurve, ON_PolylineCurve and ON_ArcCurve.
const CURVE_CLASSES = new Set(['dbd4d74e47e9d311bfe50010830122f0', 'ddd4d74e47e9d311bfe50010830122f0', 'e0d4d74e47e9d311bfe50010830122f0',
  'e6d4d74e47e9d311bfe50010830122f0', '2abe33cfb409d411bffb0010830122f0']);

const fromBase64 = (s) => { const b = atob(s), out = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i); return out; };
const toBase64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
const hex = (bytes) => Array.from(bytes, (v) => v.toString(16).padStart(2, '0')).join('');

// The hatch's loops as rhino3dm curves, in the hatch plane's coordinates (the caller deletes them).
export function hatchCurves(rhino, g) {
  let enc;
  try { enc = g.encode(); } catch (e) { return []; }
  if (!enc?.data) return [];
  const b = fromBase64(enc.data), dv = new DataView(b.buffer, b.byteOffset, b.byteLength), out = [];
  // The hatch's own class chunk starts at 0: look inside it.
  for (let p = 12; p + 52 <= b.length; p++) {
    if (dv.getUint32(p, true) !== CLASS) continue;
    const len = Number(dv.getBigInt64(p + 4, true)), end = p + 12 + len;
    if (len < 40 || end > b.length) continue;
    if (dv.getUint32(p + 12, true) !== CLASS_UUID || Number(dv.getBigInt64(p + 16, true)) !== 20) continue;
    if (!CURVE_CLASSES.has(hex(b.subarray(p + 24, p + 40)))) continue;
    if (dv.getUint32(end - 12, true) !== CLASS_END) continue;
    let c = null;
    try { c = rhino.CommonObject.decode({ ...enc, data: toBase64(b.subarray(p, end)) }); } catch (e) { c = null; }
    if (c) { out.push(c); p = end - 1; }
  }
  return out;
}

// Signed area of a ring of [x, y] points (positive anticlockwise).
const area = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return a / 2; };
const inside = (pt, r) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if ((r[i][1] > pt[1]) !== (r[j][1] > pt[1]) && pt[0] < ((r[j][0] - r[i][0]) * (pt[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
};

// Triangulates rings ([x, y] points, closed implicitly, any direction) into { pts, idx }: the
// points used, and triangles anticlockwise. Rings inside an odd number of others are holes.
export function fillRings(rings) {
  rings = rings.filter((r) => r.length >= 3).map((r) => ({ r, a: Math.abs(area(r)) })).filter((x) => x.a > 0);
  // A point just inside each ring, off its first edge, to test which rings it lies in.
  const probe = (x) => {
    const [p, q] = x.r, s = area(x.r) > 0 ? 1 : -1, dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, e = Math.sqrt(x.a) * 1e-6;
    return [(p[0] + q[0]) / 2 - (dy / l) * e * s, (p[1] + q[1]) / 2 + (dx / l) * e * s];
  };
  rings.sort((a, b) => b.a - a.a);
  const within = rings.map((x, i) => { const pt = probe(x); return rings.slice(0, i).map((y, j) => (inside(pt, y.r) ? j : -1)).filter((j) => j >= 0); });
  const pts = [], idx = [];
  rings.forEach((x, i) => {
    if (within[i].length % 2) return; // a hole: filled with its boundary
    const holes = rings.map((y, j) => j).filter((j) => within[j].length === within[i].length + 1 && within[j].includes(i));
    const flat = [], holeAt = [], used = [x.r];
    for (const p of x.r) flat.push(p[0], p[1]);
    for (const j of holes) { holeAt.push(flat.length / 2); used.push(rings[j].r); for (const p of rings[j].r) flat.push(p[0], p[1]); }
    const base = pts.length, tri = earcut(flat, holeAt, 2);
    for (const r of used) pts.push(...r);
    for (let t = 0; t < tri.length; t += 3) {
      let [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]];
      const A = pts[base + a], B = pts[base + b], C = pts[base + c];
      if ((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) < 0) [b, c] = [c, b];
      idx.push(base + a, base + b, base + c);
    }
  });
  return { pts, idx };
}

// A ring's points from a line list (pairs of points, in order, as sampleCurve makes), without
// repeats or the closing point.
export function ringOf(segs) {
  const r = [];
  const add = (x, y) => { const l = r[r.length - 1]; if (!l || Math.abs(l[0] - x) + Math.abs(l[1] - y) > 1e-9 * (1 + Math.abs(x) + Math.abs(y))) r.push([x, y]); };
  if (segs.length >= 6) add(segs[0], segs[1]);
  for (let i = 0; i + 5 < segs.length; i += 6) add(segs[i + 3], segs[i + 4]);
  const f = r[0], l = r[r.length - 1];
  if (r.length > 1 && Math.abs(f[0] - l[0]) + Math.abs(f[1] - l[1]) <= 1e-9 * (1 + Math.abs(f[0]) + Math.abs(f[1]))) r.pop();
  return r;
}

// A hatch as a flat mesh in the file's coordinates: { pos (Float64Array), up (its normal, facing
// up unless vertical), idx (Uint32Array, anticlockwise seen from up) }, or null for nothing to fill.
// sample(curve, out): a curve as a line list (extract.js's sampleCurve).
export function hatchMesh(rhino, g, sample) {
  const curves = hatchCurves(rhino, g);
  if (!curves.length) return null;
  const rings = curves.map((c) => { const s = []; try { sample(c, s); } catch (e) { /* skip it */ } c.delete?.(); return ringOf(s); });
  const { pts, idx } = fillRings(rings);
  if (!idx.length) return null;
  const pl = g.plane, O = pl.origin, X = pl.xAxis, Y = pl.yAxis;
  let Z = pl.zAxis, flip = false;
  if (Z[2] < 0) { Z = Z.map((v) => -v); flip = true; } // seen from above: the fill faces up
  const pos = new Float64Array(pts.length * 3);
  pts.forEach(([x, y], i) => { for (let k = 0; k < 3; k++) pos[i * 3 + k] = O[k] + X[k] * x + Y[k] * y; });
  const out = Uint32Array.from(idx);
  if (flip) for (let t = 0; t < out.length; t += 3) [out[t + 1], out[t + 2]] = [out[t + 2], out[t + 1]];
  return { pos, up: Z, idx: out };
}
