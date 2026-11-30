// Checks how hatches are filled (src/hatch.js): rings into triangles, holes, islands.
//   node tools/test-hatch.js                 the fill checks
//   node tools/test-hatch.js <file.3dm>      also reads the file's hatches, as the viewer does, and
//                                            reports how many filled and how long it took (needs vendor/;
//                                            set W64=1 for files too big for 32-bit rhino3dm)

const path = require('path');
const { fillRings, ringOf } = require('../src/hatch.js');

let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log(`  FAIL ${msg}`); } };
const sq = (x, y, s, cw = false) => { const r = [[x, y], [x + s, y], [x + s, y + s], [x, y + s]]; return cw ? r.reverse() : r; };
const filled = ({ pts, idx }) => {
  let a = 0, down = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const [A, B, C] = [pts[idx[t]], pts[idx[t + 1]], pts[idx[t + 2]]], s = ((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])) / 2;
    a += s; if (s < 0) down++;
  }
  return { area: a, down };
};
const near = (a, b) => Math.abs(a - b) < 1e-6 * (1 + Math.abs(b));

{
  const f = filled(fillRings([sq(0, 0, 10)]));
  check(near(f.area, 100) && !f.down, `a square fills its area, every triangle anticlockwise (${f.area})`);
}
{
  const f = filled(fillRings([sq(0, 0, 10, true)]));
  check(near(f.area, 100) && !f.down, 'a clockwise square fills the same');
}
{
  const f = filled(fillRings([sq(2, 2, 6), sq(0, 0, 10)]));
  check(near(f.area, 64), `a square inside another is a hole, in either order (${f.area})`);
}
{
  const f = filled(fillRings([sq(0, 0, 10), sq(2, 2, 6, true), sq(4, 4, 2)]));
  check(near(f.area, 64 + 4), `an island in a hole is filled (${f.area})`);
}
{
  const f = filled(fillRings([sq(0, 0, 10), sq(20, 0, 5)]));
  check(near(f.area, 125), 'two separate boundaries are both filled');
}
{
  const f = filled(fillRings([sq(0, 0, 10), sq(1, 1, 2), sq(6, 6, 3)]));
  check(near(f.area, 100 - 4 - 9), 'a boundary with two holes');
}
{
  // Site coordinates, far from the origin, as in a real masterplan.
  const f = filled(fillRings([sq(625170, 2722416, 3), sq(625171, 2722417, 1)]));
  check(near(f.area, 8), `far from the origin (${f.area})`);
}
{
  check(fillRings([[[0, 0], [1, 1], [2, 2]]]).idx.length === 0, 'a ring with no area fills nothing');
  check(fillRings([[[0, 0], [1, 0]]]).idx.length === 0, 'two points fill nothing');
}
{
  // A line list as sampleCurve makes it, closing on its start: the ring drops the repeats.
  const segs = [0, 0, 0, 10, 0, 0, 10, 0, 0, 10, 10, 0, 10, 10, 0, 0, 10, 0, 0, 10, 0, 0, 0, 0];
  const r = ringOf(segs);
  check(r.length === 4 && r[0][0] === 0 && r[3][1] === 10, `ringOf: a square's four corners (${JSON.stringify(r)})`);
}

(async () => {
  const file = process.argv[2];
  if (file) {
    const fs = require('fs');
    const rhino3dm = require(path.join(__dirname, '..', 'vendor/package', process.env.W64 ? 'wasm64/rhino3dm.js' : 'rhino3dm.js'));
    const { extractScene } = require('../src/extract.js');
    const rhino = await rhino3dm();
    const doc = rhino.File3dm.fromByteArray(new Uint8Array(fs.readFileSync(file)));
    let t = Date.now();
    const scene = await extractScene(rhino, doc, null);
    const ms = Date.now() - t;
    const top = scene.items.filter((o) => o.hatch), inDefs = [...scene.defs.values()].flatMap((d) => d.entries.filter((e) => e.hatch));
    const tris = [...top, ...inDefs].reduce((s, o) => s + o.parts[0].idx.length / 3, 0);
    const bad = [...top, ...inDefs].some((o) => o.parts[0].pos.some((v) => !Number.isFinite(v)));
    console.log(`${path.basename(file)}: ${top.length} hatches filled, ${inDefs.length} more in blocks, ${tris.toLocaleString()} triangles; not filled ${scene.stats.unsupported.Hatch || 0}; read in ${(ms / 1000).toFixed(1)} s`);
    check(!bad, 'every filled hatch has finite positions');
  }
  console.log(failures ? `${failures} failed` : 'All hatch checks passed');
  process.exit(failures ? 1 : 0);
})();
