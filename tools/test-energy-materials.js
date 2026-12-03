// Checks the energy materials library (src/energymaterials.js):  node tools/test-energy-materials.js
const assert = require('assert');
const { ENERGY_MATERIALS, ENERGY_GROUPS, ENERGY_DEFAULT, ENERGY_SOURCES, MAGIC_ENERGY, energyMaterial, isEnergyMaterial } = require('../src/energymaterials.js');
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
}

// Every magic material has an energy material, and so does the fallback.
assert.ok(isEnergyMaterial(ENERGY_DEFAULT));
for (const r of MATERIAL_RULES) assert.ok(isEnergyMaterial(MAGIC_ENERGY[r.id]), `magic material ${r.name} has an energy material`);
assert.strictEqual(energyMaterial('nonsense').id, ENERGY_DEFAULT, 'an unknown id gives the default');
assert.strictEqual(energyMaterial('water').kind, 'water');

console.log('energy materials: all checks passed');
