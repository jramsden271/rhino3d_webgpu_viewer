// Checks the energy materials library (src/energymaterials.js):  node tools/test-energy-materials.js
const assert = require('assert');
const { ENERGY_MATERIALS, ENERGY_GROUPS, ENERGY_DEFAULT, ENERGY_SOURCES, ENERGY_USER_TEXT, MAGIC_ENERGY, energyMaterial, isEnergyMaterial } = require('../src/energymaterials.js');
const { MATERIAL_RULES } = require('../src/materials.js');

const ids = ENERGY_MATERIALS.map((m) => m.id);
assert.strictEqual(new Set(ids).size, ids.length, 'ids are unique');
assert.strictEqual(new Set(ENERGY_MATERIALS.map((m) => m.name)).size, ids.length, 'names are unique');
for (const g of ENERGY_GROUPS) assert.ok(ENERGY_MATERIALS.some((m) => m.group === g), `group ${g} is used`);

for (const m of ENERGY_MATERIALS) {
  const at = `${m.id}: `;
  assert.ok(ENERGY_GROUPS.includes(m.group), at + 'a known group');
  for (const k of ['conductivity', 'density', 'specificHeat', 'thickness']) assert.ok(m[k] > 0, at + `${k} is positive`);
  for (const k of ['solarReflectance', 'solarTransmittance', 'thermalEmissivity']) assert.ok(m[k] >= 0 && m[k] <= 1, at + `${k} is 0-1`);
  assert.ok(m.solarReflectance + m.solarTransmittance <= 1, at + 'reflects and lets through no more than all of the sunlight');
  assert.ok(['solid', 'vegetation', 'water', 'glazing'].includes(m.kind), at + 'a known kind');
  // Only glass and tree canopies let sunlight through.
  assert.strictEqual(m.solarTransmittance > 0, m.kind === 'glazing' || m.id.startsWith('tree-canopy'), at + 'lets light through only if glass or canopy');
  assert.ok(m.source.length && m.source.every((s) => ENERGY_SOURCES[s]), at + 'known sources');
  // Only plants in leaf, water and wet ground spend sunlight evaporating water.
  assert.ok(m.evaporative >= 0 && m.evaporative < 1, at + 'evaporative is 0-1');
  assert.strictEqual(m.evaporative > 0, (m.kind === 'vegetation' && m.id !== 'tree-canopy-bare') || m.kind === 'water' || m.id === 'soil-moist', at + 'evaporates only if plants, water or wet ground');
  // How it looks in Rendered view: an sRGB colour, gloss and opacity, 0-1; only glass is see-through.
  const r = m.render;
  assert.ok(Array.isArray(r.rgb) && r.rgb.length === 3 && r.rgb.every((v) => v >= 0 && v <= 1), at + 'a colour');
  assert.ok(r.gloss >= 0 && r.gloss <= 1 && r.opacity >= 0.1 && r.opacity <= 1, at + 'gloss and opacity are 0-1');
  assert.strictEqual(r.opacity < 1, m.kind === 'glazing', at + 'only glass is see-through');
}

// The magic materials' own energy materials keep the colours the magic materials always had.
const MAGIC_RGB = { 1: [0.218, 0.326, 0.343], 2: [0.32, 0.38, 0.43], 3: [0.3, 0.38, 0.23], 4: [0.485, 0.54, 0.34], 5: [0.36, 0.36, 0.37],
  6: [0.74, 0.72, 0.68], 7: [0.75, 0.735, 0.67], 8: [0.64, 0.63, 0.6], 9: [0.56, 0.29, 0.21], 10: [0.9, 0.89, 0.86] };
for (const [id, rgb] of Object.entries(MAGIC_RGB)) assert.deepStrictEqual(energyMaterial(MAGIC_ENERGY[id]).render.rgb, rgb, `magic material ${id} keeps its colour`);
assert.strictEqual(ENERGY_USER_TEXT, 'EnergyMaterial');

// Every magic material has an energy material, and so does the fallback.
assert.ok(isEnergyMaterial(ENERGY_DEFAULT));
for (const r of MATERIAL_RULES) assert.ok(isEnergyMaterial(MAGIC_ENERGY[r.id]), `magic material ${r.name} has an energy material`);
assert.strictEqual(energyMaterial('nonsense').id, ENERGY_DEFAULT, 'an unknown id gives the default');
assert.strictEqual(energyMaterial('water').kind, 'water');
// The sun through tree crowns, as measured (see ENERGY_SOURCES.trees).
assert.deepStrictEqual(['tree-canopy', 'tree-canopy-bare', 'tree-canopy-conifer'].map((id) => energyMaterial(id).solarTransmittance), [0.03, 0.49, 0.05]);

console.log('energy materials: all checks passed');
