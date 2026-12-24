// The training data for src/windpointmodel.js, from the solver's runs (generate.js): for points on the
// ground, what is round them (src/windpoint.js's own features) and the speed ratio the solver gave.
//   node tools/windpoint/features.mjs <folder of runs> <out.bin> <points per site>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { FEATURES, lookRound, pointFeatures, pointPlan, upwindAngle } from '../../src/windpoint.js';
const { boxMesh } = createRequire(import.meta.url)('./sites.js');

const [dir, out, many] = [process.argv[2], process.argv[3], +process.argv[4]];
const rows = [], floats = (f) => { const b = fs.readFileSync(f); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.out')).sort((a, b) => parseFloat(a) - parseFloat(b))) {
  const k = `${dir}/${file.slice(0, -4)}`, id = parseInt(file, 10), site = JSON.parse(fs.readFileSync(`${k}.site.json`)), G = JSON.parse(fs.readFileSync(`${k}.json`));
  const ratio = floats(`${k}.out`), level = floats(`${k}.lv`), [w, l] = site.size;
  const top = Math.max(...site.boxes.map((o) => o.z1)), from = site.from;
  const plan = await pointPlan({ meshes: [boxMesh({ x: 0, y: 0, w, l, z0: -0.2, z1: 0, a: 0 }), ...site.boxes.map(boxMesh)], mn: [-w / 2, -l / 2, -0.2], mx: [w / 2, l / 2, top], at: [0, 0], mpu: 1 });
  let s = id * 7 + 1;
  const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s / 4294967296; };
  const near = (x, y, pad) => site.boxes.some((o) => { if (o.z0 >= 1.5) return false; const a = (o.a * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a), X = x - o.x, Y = y - o.y; return Math.abs(c * X + n * Y) < o.w / 2 + pad && Math.abs(-n * X + c * Y) < o.l / 2 + pad; });
  // The solver's answer at a point: between the ground columns round it (not a roof's).
  const solved = (x, y) => {
    const u = (x * G.dir[0] + y * G.dir[1] - G.s0) / G.cell - 0.5, v = (x * G.left[0] + y * G.left[1] - G.t0) / G.cell - 0.5;
    let sum = 0, all = 0;
    for (let j = Math.floor(v); j < Math.floor(v) + 2; j++) for (let i = Math.floor(u); i < Math.floor(u) + 2; i++) {
      const c = i + G.nx * j;
      if (level[c] * G.dx - 1.5 > 1) continue;
      const k2 = (1 - Math.abs(u - i)) * (1 - Math.abs(v - j));
      sum += k2 * ratio[c]; all += k2;
    }
    return all > 0.25 ? sum / all : NaN;
  };
  let got = 0;
  for (let tries = 0; got < many && tries < many * 8; tries++) {
    const x = (rnd() - 0.5) * (w - 4), y = (rnd() - 0.5) * (l - 4);
    if (near(x, y, 0.8)) continue;
    const v = solved(x, y), look = Number.isFinite(v) ? lookRound(plan, [x, y, 0]) : null;
    if (!look || look.roof) continue;
    const up = upwindAngle(from, 90);
    rows.push(Float32Array.of(id, v, ...pointFeatures(look, up), ...pointFeatures(look, up, undefined, true)));
    got++;
  }
}
fs.writeFileSync(out, Buffer.concat(rows.map((r) => Buffer.from(r.buffer))));
console.log(`${rows.length} points, ${FEATURES} features each`);
