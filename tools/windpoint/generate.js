// Runs the wind solver over made-up sites, to train the Wind at a point estimate on. About a minute
// a site on two processor cores; sites already done in the folder are skipped.
//   gcc -O3 -march=native -ffast-math -fopenmp -o lbm tools/windpoint/lbm.c -lm
//   node tools/windpoint/generate.js <folder> <first> <last>      (./lbm: the solver, built as above)
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { windGrid, windInlet, windVoxels } = require('../../src/wind.js');
const { site, boxMesh } = require('./sites.js');

(async () => {
  const [dir, first, last] = [process.argv[2], +process.argv[3], +process.argv[4]];
  fs.mkdirSync(dir, { recursive: true });
  for (let i = first; i <= last; i++) {
    const k = path.join(dir, String(i));
    if (fs.existsSync(k + '.out')) continue;
    const s = site(i), [w, l] = s.size, mn = [-w / 2, -l / 2, -0.2], mx = [w / 2, l / 2, Math.max(...s.boxes.map((o) => o.z1))];
    const G = windGrid({ mn, mx, from: s.from, north: 90, mpu: 1, cells: s.kind === 'tower' ? 9e5 : 6.5e5 });
    const vox = await windVoxels(G, [boxMesh({ x: 0, y: 0, w, l, z0: -0.2, z1: 0, a: 0 }), ...s.boxes.map(boxMesh)], 1);
    const { inlet, u10 } = windInlet(G.nz, G.dx, 'suburban'), n = G.nx * G.ny * G.nz, cross = Math.max(Math.ceil(G.nx / u10), 1500);
    const solid = Buffer.alloc(n);
    for (let c = 0; c < n; c++) solid[c] = (vox.solid[c >>> 5] >>> (c & 31)) & 1;
    // The solver's input: the grid, the steps to settle and in all, the solid cells, the inlet's
    // speeds, the level to read each column at, and that level over open ground.
    fs.writeFileSync(k + '.bin', Buffer.concat([Int32Array.of(G.nx, G.ny, G.nz, cross, 2 * cross), solid, inlet, vox.level, Float32Array.of(1.5 / G.dx)].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))));
    process.stdout.write(execFileSync('./lbm', [k + '.bin', k + '.tmp']).toString());
    fs.unlinkSync(k + '.bin');
    fs.writeFileSync(k + '.lv', Buffer.from(vox.level.buffer));
    fs.writeFileSync(k + '.json', JSON.stringify(G));
    fs.writeFileSync(k + '.site.json', JSON.stringify(s));
    fs.renameSync(k + '.tmp', k + '.out');
  }
})();
