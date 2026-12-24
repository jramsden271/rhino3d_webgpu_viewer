// Writes samples/glass-test.3dm, for checking what is seen through glass and tree canopies in the
// radiant temperature: node tools/make-glass-test.js
// Four places, 60 m apart along x, on level ground. Place a person at each cross (x 0, 60, 120, 180; y 0):
//   0    a glazed façade: a pane 30 m wide and 20 m high, 3 m north, just in front of a brick block. No sky through it
//   60   a glass screen: the same pane with nothing behind it. The sky shows through
//   120  a glass roof: 12 m square, 4 m up, in the open. The sky shows through
//   180  a tree crown 3 m north, with a brick block just behind it. No sky through it where the block is
// Hiding the Glass or Trees layer then shows what each adds.
const fs = require('fs');
const path = require('path');
const rhino3dm = require(path.join(__dirname, '../vendor/package/rhino3dm.js'));

(async () => {
  const rhino = await rhino3dm();
  const doc = new rhino.File3dm();
  doc.settings().modelUnitSystem = rhino.UnitSystem.Meters;
  const layer = (name, rgb) => {
    const l = new rhino.Layer();
    l.name = name; l.color = { r: rgb[0], g: rgb[1], b: rgb[2], a: 255 };
    return doc.layers().add(l);
  };
  const L = { paving: layer('Paving', [190, 185, 175]), brick: layer('Brick', [150, 80, 60]), glass: layer('Glass', [120, 150, 170]), trees: layer('Trees', [90, 140, 70]), marks: layer('Marks', [220, 40, 40]) };
  const add = (pts, quads, l, tris = []) => {
    const m = new rhino.Mesh();
    for (const p of pts) m.vertices().add(...p);
    for (const q of quads) m.faces().addQuadFace(...q);
    for (const t of tris) m.faces().addTriFace(...t);
    m.normals().computeNormals();
    const a = new rhino.ObjectAttributes();
    a.layerIndex = l;
    doc.objects().add(m, a);
  };
  const box = ([x0, y0, z0], [x1, y1, z1], l) => add([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
    [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], l);
  const pane = (x) => add([[x - 15, 3, 0], [x + 15, 3, 0], [x + 15, 3, 20], [x - 15, 3, 20]], [[0, 1, 2, 3]], L.glass);

  add([[-60, -60, 0], [240, -60, 0], [240, 60, 0], [-60, 60, 0]], [[0, 1, 2, 3]], L.paving);
  pane(0); box([-15, 3.2, 0], [15, 15, 20], L.brick);
  pane(60);
  add([[114, -6, 4], [126, -6, 4], [126, 6, 4], [114, 6, 4]], [[0, 1, 2, 3]], L.glass);
  add([[180, 5, 2], [184, 5, 6], [180, 7, 6], [176, 5, 6], [180, 3, 6], [180, 5, 10]], [], L.trees, [[0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4], [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1]]);
  box([165, 7.5, 0], [195, 20, 20], L.brick);
  for (const x of [0, 60, 120, 180]) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const a = new rhino.ObjectAttributes();
    a.layerIndex = L.marks;
    doc.objects().addLine([x - 0.5 * dx, -0.5 * dy, 0.02], [x + 0.5 * dx, 0.5 * dy, 0.02], a);
  }
  const out = path.join(__dirname, '../samples/glass-test.3dm');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(doc.toByteArray()));
  console.log(`Wrote ${out}`);
})();
