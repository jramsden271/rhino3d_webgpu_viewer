// Checks src/utci.js against ladybug-comfort's universal_thermal_climate_index:  node tools/test-utci.js
// The reference values below were computed with ladybug-comfort (Python), which clamps wind
// speed to 0.5-17 m/s the same way; two cases sit outside that range on purpose.

const fs = require('fs');
const path = require('path');

const { utci, utciMany, utciInRange, utciCategory, solarCal, SOLARCAL_POSTURES, skyLongwaveMrtDelta, skyTemperature, surroundingsGains, openGroundView, radiantBalance, surfaceResponse, surfaceStorage, SURFACE_H_OUT } = require('../src/utci.js');

// [air temperature °C, mean radiant temperature °C, wind speed m/s, relative humidity %, UTCI °C]
const REFERENCE = [
  [20, 20, 0.5, 50, 19.8476494539],
  [25, 25, 1, 50, 24.6121262603],
  [30, 50, 1, 40, 34.7316547654],
  [35, 60, 0.5, 30, 40.8267907315],
  [-10, -10, 5, 80, -27.4730134944],
  [-40, -45, 10, 90, -67.2165299551],
  [45, 70, 0.2, 20, 51.2568486247],
  [10, 10, 20, 70, -20.2484541741],
  [28, 28, 3, 95, 30.6258918634],
  [0, 30, 4, 60, -0.6827034006],
  [-17.6, -32.5, 11.2, 7, -51.1920663829],
  [3.6, 10.2, 1.5, 51, 4.0335146822],
  [-46.3, -32.9, 1.7, 9, -48.4603185654],
  [-7.5, 45.2, 2.5, 22, 4.1282673622],
  [12.7, 77.5, 10.0, 40, 16.7965774984],
  [47.6, 22.3, 14.7, 29, 51.2357520615],
  [-35.6, -53.8, 5.6, 82, -55.0039433347],
  [-31.9, -3.7, 11.0, 37, -58.2624333055],
  [4.8, -18.9, 1.5, 21, -6.2326087088],
  [18.0, 30.8, 5.7, 59, 13.5873153744],
  [-4.7, -4.7, 13.6, 70, -39.7343673857],
  [-25.6, 1.8, 9.2, 88, -49.6636723533],
  [22.9, 21.7, 16.7, 12, 4.9416527395],
  [-8.2, 37.5, 3.0, 49, -1.5976081368],
];

let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log(`  FAIL ${msg}`); } };

for (const [ta, tr, va, rh, want] of REFERENCE) {
  const got = utci(ta, tr, va, rh);
  check(Math.abs(got - want) < 1e-6, `utci(${ta}, ${tr}, ${va}, ${rh}) = ${got}, expected ${want}`);
}

const many = utciMany(REFERENCE.map((r) => r[0]), REFERENCE.map((r) => r[1]), 3, 50, new Float32Array(REFERENCE.length));
check(many.length === REFERENCE.length && REFERENCE.every((r, i) => Math.abs(many[i] - utci(r[0], r[1], 3, 50)) < 1e-4), 'utciMany with shared wind and humidity');

check(utciInRange(20, 20, 2, 50) && !utciInRange(55, 55, 2, 50) && !utciInRange(20, 100, 2, 50) && !utciInRange(20, 20, 0.2, 50), 'utciInRange');

for (const [v, name] of [[-41, 'Extreme cold stress'], [-40, 'Very strong cold stress'], [8.9, 'Slight cold stress'], [9, 'No thermal stress'],
  [25.9, 'No thermal stress'], [26, 'Moderate heat stress'], [46, 'Extreme heat stress']]) {
  check(utciCategory(v).name === name, `category of ${v} is ${utciCategory(v).name}, expected ${name}`);
}

// SolarCal against jsthermalcomfort's solar_gain (ASHRAE 55 Appendix C), which rounds to 0.1 °C. It
// takes the diffuse light to be a fifth of the direct beam, so solarCal is given that here.
const { solar_gain } = require('jsthermalcomfort');
for (const posture of SOLARCAL_POSTURES) {
  for (const [alt, sharp, dir, skyView, refl] of [[60, 135, 800, 1, 0.25], [30, 135, 800, 1, 0.6], [45, 90, 500, 0.5, 0.25],
    [15, 10, 300, 1, 0.25], [7.5, 170, 650, 0.8, 0.4], [90, 135, 900, 1, 0.25], [52, 33, 420, 0.3, 0.6]]) {
    const want = solar_gain(alt, sharp, dir, 1, skyView, 1, 0.7, posture, refl).delta_mrt;
    const got = solarCal(alt, dir, 0.2 * dir, { posture, sharp, skyView, groundReflectance: refl }).total;
    check(Math.abs(got - want) <= 0.051, `solarCal ${posture} (${alt}°, SHARP ${sharp}, ${dir} W/m², sky ${skyView}, ground ${refl}) = ${got.toFixed(3)}, jsthermalcomfort ${want}`);
  }
}
const shade = solarCal(40, 700, 120, { lit: false }), night = solarCal(-5, 0, 0);
check(shade.direct === 0 && shade.diffuse > 0 && shade.reflected > 0, 'in shade: sky and ground, no direct sun');
check(night.total === 0, 'at night: nothing');
check(solarCal(40, 700, 120).direct > solarCal(40, 700, 120, { posture: 'sitting' }).direct * 0.5, 'sitting gives a direct part too');

// Long-wave loss to the sky, by ladybug-comfort's longwave_mrt_delta_from_horiz_ir and ladybug's
// calc_sky_temperature (emissivity 0.95), worked out by hand: [horizontal infrared W/m², surroundings °C, sky view, MRT change °C]
for (const [ir, t, sky, want] of [[330, 11, 1, -2.187932], [280, 20, 1, -12.317489], [390, 15, 0.5, 0.888978], [250, -5, 1, -3.567916], [420, 30, 0.8, -2.395712]]) {
  const got = skyLongwaveMrtDelta(ir, t, sky);
  check(Math.abs(got - want) < 1e-5, `skyLongwaveMrtDelta(${ir}, ${t}, ${sky}) = ${got}, expected ${want}`);
}
check(skyLongwaveMrtDelta(null, 20) === 0 && skyLongwaveMrtDelta(0, 20) === 0, 'no infrared reading: no change');
// The surroundings: open sunlit ground of the plain material reflects what SolarCal's formula gives
// in the open, and the sun on it warms the radiant temperature by dnr × sin(altitude) / 64 (the
// skylight on it adds diffuse / 64 more).
for (const posture of SOLARCAL_POSTURES) for (const [alt, dnr, dif] of [[60, 800, 120], [20, 400, 200], [45, 0, 300]]) {
  const g = surroundingsGains(openGroundView(alt), dnr, dif);
  const want = solarCal(alt, dnr, dif, { posture }).reflected, got = solarCal(alt, dnr, dif, { posture, reflectedFlux: g.reflectedFlux }).reflected;
  check(Math.abs(got - want) < 1e-9, `open ground reflection ${posture} ${alt}°: ${got} vs ${want}`);
  check(Math.abs(g.warmth - (dnr * Math.sin((alt * Math.PI) / 180) + dif) / 64) < 1e-9, `open ground warmth ${alt}°: ${g.warmth}`);
}
check(surroundingsGains(openGroundView(-3), 500, 0).warmth === 0, 'no sun or sky on the surfaces: no warmth');

// Materials (energymaterials.js): aged asphalt takes the 24 W/m²K the plain material uses; grass
// and water stay far cooler in the sun; bare aluminium mirrors the cold sky; nothing is below the air
// at night; only glass and canopies let light through, and no long-wave through glass.
const { energyMaterial } = require('../src/energymaterials.js');
const R = (id) => surfaceResponse(energyMaterial(id));
check(Math.abs(SURFACE_H_OUT + surfaceStorage(energyMaterial('asphalt-aged')) - 24) < 0.05, 'aged asphalt: 24 W/m²K in all');
const rise = (id) => R(id).a * 600;
check(Math.abs(rise('asphalt-aged') - 22) < 0.5, `aged asphalt 22 °C above the air under 600 W/m² (${rise('asphalt-aged').toFixed(1)})`);
check(rise('grass') < rise('asphalt-aged') / 2 && rise('water') < 2, `grass (${rise('grass').toFixed(1)}) and water (${rise('water').toFixed(1)}) stay cooler`);
check(rise('concrete-unfinished') < rise('asphalt-aged') && rise('metal-dark') > rise('asphalt-aged'), 'heavy concrete warms less than asphalt, thin dark metal more');
check(R('glass-clear').tau > 0.5 && R('glass-clear').tauLong === 0 && R('tree-canopy').tauLong === R('tree-canopy').tau, 'glass lets sun through but not long-wave; a canopy both');
{
  const al = surroundingsGains(openGroundView(40, R('aluminium-bare')), 600, 100, 25, 5);
  const as = surroundingsGains(openGroundView(40, R('asphalt-aged')), 600, 100, 25, 5);
  check(al.mirror < -5 && as.mirror > -1 && al.warmth < as.warmth, `bare aluminium mirrors the cold sky (${al.mirror.toFixed(1)}) and warms less`);
  check(surroundingsGains(openGroundView(-5, R('asphalt-aged')), 0, 0, 15, -10).warmth === 0, 'night: surfaces at the air temperature, not below');
}
{
  // The worked example in docs/theory/mean-radiant-temperature.md: change it there too.
  const ta = 28, ir = 350, g = surroundingsGains(openGroundView(60, R('concrete-unfinished')), 800, 120, ta, skyTemperature(ir));
  const s = solarCal(60, 800, 120, { reflectedFlux: g.reflectedFlux }), cold = skyLongwaveMrtDelta(ir, ta) + g.mirror;
  const got = [s.direct, s.diffuse, s.reflected, g.warmth, cold, ta + s.total + g.warmth + cold], want = [17.1, 7.4, 15.0, 6.6, -9.5, 64.5];
  check(got.every((v, i) => Math.abs(v - want[i]) < 0.06), `the documented example: ${got.map((v) => v.toFixed(2))}, expected ${want}`);
}
// The full balance of radiation (radiantBalance).
{
  const dark = { direct: 0, diffuse: 0, reflected: 0 }, night = openGroundView(-10, R('concrete-unfinished')).bins;
  for (const ta of [-20, 5, 30]) {
    const air = 5.6697e-8 * (ta + 273.15) ** 4;
    for (const horizIr of [air, 0]) check(Math.abs(radiantBalance({ ta, flux: dark, bins: night, horizIr }).mrt - ta) < 1e-9, `everything at ${ta} °C: the MRT is the air temperature`);
  }
  // Half a black ground at the air temperature, half a sky: the fourth-power mean of the two.
  const black = [{ S: { rho: 0, eps: 1, a: 0, b: 0 }, w: 0.5, c: 0, f: 0.5 }], half = ((293.15 ** 4 + 263.15 ** 4) / 2) ** 0.25 - 273.15;
  check(Math.abs(radiantBalance({ ta: 20, flux: dark, bins: black, horizIr: 5.6697e-8 * 263.15 ** 4 }).mrt - half) < 1e-9, 'half ground, half sky');
  // The parts add up; small ones match the parts added up in a straight line; large ones come out lower.
  const both = (id, alt, dnr, dhi, horizIr, ta, lit = true) => {
    const view = openGroundView(alt, R(id)), g = surroundingsGains(view, dnr, dhi, ta, skyTemperature(horizIr));
    const s = solarCal(alt, dnr, dhi, { lit, reflectedFlux: g.reflectedFlux }), b = radiantBalance({ ta, flux: s.flux, bins: view.bins, dnr, dhi, horizIr });
    check(Math.abs(b.direct + b.diffuse + b.reflected + b.warmth + b.sky - (b.mrt - ta)) < 1e-9, `${id}: the parts add up`);
    return { b, added: ta + s.total + g.warmth + g.mirror + skyLongwaveMrtDelta(horizIr, ta) };
  };
  // A little light: the slope of the fourth power at the air temperature.
  const slope = 0.7 / (0.95 * 4 * 5.6697e-8 * 293.15 ** 3), faint = radiantBalance({ ta: 20, flux: { direct: 1, diffuse: 0, reflected: 0 }, bins: night }).mrt - 20;
  check(Math.abs(faint / slope - 1) < 0.01, `1 W/m² of light: ${faint} °C, expected ${slope}`);
  // The cases in docs/theory/mean-radiant-temperature.md: change them there too.
  for (const [name, args, added, want] of [
    ['hot sun', ['concrete-unfinished', 60, 800, 120, 350, 28], 64.5, 57.9], ['hot shade', ['concrete-unfinished', 60, 800, 120, 350, 28, false], 47.4, 44.6], ['cool sun', ['concrete-unfinished', 30, 500, 80, 250, 5], 25.3, 27.9]]) {
    const r = both(...args);
    check(Math.abs(r.added - added) < 0.06 && Math.abs(r.b.mrt - want) < 0.06, `${name}: parts added ${r.added.toFixed(2)} (${added}), full balance ${r.b.mrt.toFixed(2)} (${want})`);
  }
}

const t0 = performance.now();
let sink = 0;
for (let i = 0; i < 1e5; i++) sink += utci(20 + (i % 20), 35, 2, 50);
console.log(`100,000 evaluations in ${(performance.now() - t0).toFixed(0)} ms`);
console.log(failures ? `\n${failures} check(s) failed` : `\nAll ${REFERENCE.length} reference cases and checks passed`);
process.exit(failures ? 1 : 0);
