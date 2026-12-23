// Checks the low detail of magic blocks, and how batches hold it:  node tools/test-lowdetail.js
const assert = require('assert');
const { MAGIC_BLOCKS, addMagicLayers, magicMeshes } = require('../src/magicblocks.js');
const { buildBatches } = require('../src/extract.js');

const at = (p, i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
const cross = (a, b, c) => { const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]); return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; };
const area = (p, idx) => { let s = 0; for (let t = 0; t < idx.length; t += 3) s += Math.hypot(...cross(at(p, idx[t]), at(p, idx[t + 1]), at(p, idx[t + 2]))) / 2; return s; };
const volume = (p, idx) => { let s = 0; for (let t = 0; t < idx.length; t += 3) { const a = at(p, idx[t]), n = cross(a, at(p, idx[t + 1]), at(p, idx[t + 2])); s += (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) / 6; } return s; };

// Each library entry: a low version of every part, much shorter, of much the same size.
for (const b of MAGIC_BLOCKS) {
  const meshes = magicMeshes(b, 1), count = (k) => meshes.reduce((s, m) => s + m[k].length / 3, 0);
  for (const m of meshes) {
    assert(m.low?.length && m.low.length % 3 === 0, `${b.id} ${m.layer}: has low detail`);
    assert(m.low.every((i) => i < m.pos.length / 3), `${b.id} ${m.layer}: vertices exist`);
    if (m.layer === 'foliage') { const r = area(m.pos, m.low) / area(m.pos, m.idx); assert(r > 0.85 && r < 1.05, `${b.id}: foliage area ${r.toFixed(2)} of the full one`); }
  }
  assert(count('low') * 3 < count('idx'), `${b.id}: under a third of the triangles`);
  console.log(`  ${b.name}: ${count('idx')} triangles, ${count('low')} in low detail`);
}
{ // The deciduous crown's is a closed surface facing out, a little smaller than the full one.
  const m = magicMeshes(MAGIC_BLOCKS[0], 1)[0], r = volume(m.pos, m.low) / volume(m.pos, m.idx);
  assert(r > 0.8 && r < 1, `crown volume ${r.toFixed(2)} of the full one`);
}

// A scene of 100 blocks (a unit box each) 20 m apart, all trees, and one more mesh.
const box = { pos: new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 9, 1, 0, 9, 1, 1, 9]), nrm: null, idx: new Uint32Array([0, 1, 2, 3, 4, 5]) };
const ai = { layer: 0, cs: 0, oc: [0, 0, 0], ms: 0, mi: -1 };
const layers = [{ index: 0, name: 'Things', rgb: [1, 0, 0], material: -1, parent: -1 }], materials = [];
const magicLayers = addMagicLayers(layers, materials);
const items = [];
for (let i = 0; i < 100; i++) items.push({ k: 'inst', idef: 'b', ai, xf: [1, 0, 0, (i % 10) * 20, 0, 1, 0, Math.floor(i / 10) * 20, 0, 0, 1, 0, 0, 0, 0, 1] });
items.push({ k: 'mesh', ai, parts: [{ ...box }], seed: 0 });
const scene = { layers, materials, magicLayers, items, stats: {}, metresPerUnit: 1, defs: new Map([['b', { name: 'b', entries: [{ k: 'mesh', ai, parts: [box] }] }]]), magicOf: () => MAGIC_BLOCKS[0] };
const batches = buildBatches(scene);
const trees = batches.filter((b) => b.low);
assert.strictEqual(trees.length, 2, 'foliage and trunks have low detail');
assert(batches.some((b) => !b.low), 'the plain mesh has none');
for (const b of trees) {
  const m = magicMeshes(MAGIC_BLOCKS[0], 1).find((x) => magicLayers[x.layer] === b.layer);
  assert.strictEqual(b.count, m.idx.length * 100, 'count is the full detail');
  assert.strictEqual(b.index.length, (m.idx.length + m.low.length) * 100, 'both lists in the index');
  assert.strictEqual(b.low.ranges[0], b.count, 'low detail follows the full');
  assert.deepStrictEqual(b.low.ranges.filter((_, i) => i % 3 === 2), b.ranges.filter((_, i) => i % 3 === 2), 'the same cells in the same order');
  for (const [r, n] of [[b, m.idx.length], [b.low, m.low.length]]) {
    let next = r.ranges[0];
    for (let i = 0; i < r.ranges.length; i += 3) { assert.strictEqual(r.ranges[i], next, 'ranges follow on'); next += r.ranges[i + 1]; }
    assert.strictEqual(r.spans.length / 3, 100, 'a run for each tree');
    // Each run draws the vertices of its own tree only.
    for (let i = 0; i < r.spans.length; i += 3) {
      assert.strictEqual(r.spans[i + 1], n);
      for (let j = 0; j < n; j++) assert.strictEqual(b.objectId[b.index[r.spans[i] + j]], r.spans[i + 2], 'its own tree');
    }
  }
}
const tall = [...batches.cellTall].filter((v) => v > 0);
assert(tall.length && tall.every((v) => Math.abs(v - 9) < 0.01), 'the trees are 9 m tall');

// The renderer's choice between them, and hidden trees left out of both.
const { Renderer } = require('../src/renderer.js');
const R = Object.assign(Object.create(Renderer.prototype), { batches: trees.map((b) => ({ ...b })), cells: batches.cells, cellTall: batches.cellTall, hasLow: true, height: 1000, detailVersion: 0,
  cellVis: new Uint8Array(batches.cellTall.length).fill(1), cellLow: new Uint8Array(batches.cellTall.length), shadowLow: new Uint8Array(batches.cellTall.length) });
const count = (b, low) => { let n = 0; R.drawCells({ drawIndexed: (k) => { n += k; } }, b, low); return n / 3; };
const leaves = R.batches.find((b) => b.layer === magicLayers.foliage), withTrees = tall.length;
const cam = (d, more) => ({ dpr: 1, cam: { eye: [90, 90, d], fov: Math.PI / 2, ortho: false, ...more } });
const lows = () => R.cellLow.reduce((s, v) => s + v, 0);
R.shownRanges();
R.pickDetail(cam(1000)); assert.strictEqual(lows(), withTrees, 'all far away: about 5 px tall');
assert.strictEqual(count(leaves, R.cellLow), 80 * 100);
assert.strictEqual(count(leaves), 320 * 100, 'in full unless asked');
R.pickDetail(cam(20)); assert(lows() > 0 && lows() < withTrees, 'near the middle: the far corners in low detail, the rest in full');
R.pickDetail(cam(20, { fov: Math.PI / 4 })); assert.strictEqual(lows(), 0, 'zoomed in: all in full');
assert.strictEqual(count(leaves, R.cellLow), 320 * 100);
// Orthographic: by the view's height alone. 9 m at 1000 px over 2 x halfHeight: 40 px at 112.5.
const plan = (h) => cam(1e5, { ortho: true, halfHeight: h });
R.pickDetail(plan(110)); assert.strictEqual(lows(), 0, 'plan, just over 40 px');
R.pickDetail(plan(115)); assert.strictEqual(lows(), withTrees, 'plan, just under 40 px');
R.pickDetail(plan(110)); assert.strictEqual(lows(), withTrees, 'and not back until it is clearly larger');
R.pickDetail(plan(90)); assert.strictEqual(lows(), 0, 'then back');
// Shadow maps: by their texels, and low wherever the view is.
R.shadowDetail(0.05); assert(!R.shadowLow.some((v) => v), 'fine shadow map');
const fine = R.shadowDetail(0.05), coarse = R.shadowDetail(0.5); assert(fine !== coarse && R.shadowLow.reduce((s, v) => s + v, 0) === withTrees, 'coarse shadow map');
R.pickDetail(cam(1000)); R.shadowDetail(0.05); assert.strictEqual(R.shadowLow.reduce((s, v) => s + v, 0), withTrees, 'low in the view, low in its shadow');
R.objectFlags = new Uint32Array(101); for (let i = 0; i < 30; i++) R.objectFlags[i] = 1;
R.shownRanges();
assert.strictEqual(count(leaves, R.cellLow), 80 * 70, 'hidden trees left out in low detail');
assert.strictEqual(count(leaves), 320 * 70, 'and in full');
console.log('All low detail checks passed');
