// App wiring: file loading, input handling, layer panel and toolbar.

import { M4, V3 } from './math.js';
import { MATERIAL_RULES, MAT_VEGETATION, MAT_WATER, SPECIAL, matchLayer } from './materials.js';
import { ENERGY_DEFAULT, ENERGY_GROUPS, ENERGY_MATERIALS, ENERGY_USER_TEXT, MAGIC_ENERGY, energyMaterial, isEnergyMaterial } from './energymaterials.js';
import { MAGIC_BLOCKS, MAGIC_BY_ID, MAGIC_PARENT_LAYER, magicMeshes } from './magicblocks.js';
import { METRES_PER_UNIT, STRAY_RADIUS_M, SUB_SOURCES, blockTable, buildBatches, enumName, extractModel, extractScene, findStrays, mergeScenes, mulRM, pictureSurfaces } from './extract.js';
import { Dialog } from './dialog.js';
import { CITIES } from './cities.js';
import { Recent, answerWithin } from './recent.js';
import { Zip } from './zip.js';
import { dateFromDayOfYear, dayOfYear, daysInYear, fmtHour, moonLight, moonPosition, siderealTime, solarPosition, sunLight, sunPathDiagram, sunVector } from './sun.js';
import { EPW, EPW_YEAR } from './epw.js';
import { CLOUD_SPEED_MAX, cloudShadeAt, weatherSky } from './clouds.js';
import { radiantBalance, SOLARCAL_POSTURES, UTCI_CATEGORIES, UTCI_WIND_MIN, openGroundView, skyLongwaveMrtDelta, skyTemperature, solarCal, surfaceResponse, surroundingsGains, utci, utciCategory, utciInRange } from './utci.js';
import { ColourScales } from './colourscales.js';
import { RESULT_PARSERS, cfdMapFind, cfdMapValueAt, cfdMapValues, cfdMapVertices, parseResultsFile, resultParsersFor, streamlineVertices } from './results.js';
import { Meshes } from './mesh.js';
import { EXPOSURE_AUTO_SPACINGS, EXPOSURE_DATE_SPANS, EXPOSURE_LIFT, EXPOSURE_RADII, EXPOSURE_SPACINGS, EXPOSURE_STEPS, EXPOSURE_TEXEL, EXPOSURE_TIME_SPANS, exposureDays, exposureHours, exposureMeshes, exposurePointEstimate, exposurePointIndex, exposureAreaStats, exposureSkyMatrix, perezSky, skyPatches, EXPOSURE_DOMES, EXPOSURE_GROUNDS, EXPOSURE_SKIES, groundReflected, exposureSummary, exposureSunDirs, exposureSurface, exposureTimes } from './exposure.js';
import { Camera, movementRules } from './camera.js';
import { ChoiceList, ToolbarMenu } from './toolmenu.js';
import { RowSelection } from './listselect.js';
import { FOLLOW, WALK, Walker } from './walk.js';
import { DRIVE_CAMS, Driver } from './drive.js';
import { EXPOSURE_FULL, MAX_LAMPS, MSAA, Renderer, lampShadowPlan, shadowCascades } from './renderer.js';
import { DEMO_3DM } from './demo.js';
import { Widgets } from './widgets.js';
import { PERSON_COLOUR, PERSON_HEIGHT, personGeometry } from './person.js';
import { createWindTool } from './wind.js';
import { createMeasureTool } from './measure.js';
import { createSelectionTool } from './selection.js';
import { createHover } from './hover.js';
import { drawSkyView, skyBlocks, skyFaces, skyLightSeen, skySeen, skyViewFactors, skyViewPoint, surroundingLayers, surroundingsView } from './skyview.js';

const $ = (id) => document.getElementById(id);
const canvas = $('gfx');

// What is kept where:
//   This machine (localStorage), for every project: the preferences below (theme, render options, walk and drive,
//   comfort, colour scales, cloud speed, panel width, date and time controls), the dates and times added to
//   the date and time sliders, and the widget layout (widgets.js).
//   The project (recent.js, and project.json in a project zip): its files and which are active, its location
//   and weather choices, its weather and results files, and the changes made to its model and how it is
//   viewed (readStored). Lamps added in the viewer are not kept.
const prefs = (() => { try { return JSON.parse(localStorage.getItem('3dm-viewer') || '{}'); } catch (e) { return {}; } })();
let clearingData = false; // Clear saved data has started: nothing more is saved before the page reloads
const savePrefs = () => { if (clearingData) return; try { localStorage.setItem('3dm-viewer', JSON.stringify({ mode: state.mode, showEdges: state.showEdges, showCurves: state.showCurves, ao: state.ao, specials: state.specials, animations: state.animations, pictures: state.pictures, hatches: state.hatches, walk: walker.settings, drive: driver.settings, comfortWind: state.comfort.wind, comfortClouds: state.comfort.clouds, comfortPosture: state.comfort.posture, mrtMethod: state.comfort.mrt, skyViewMode: state.skyView.mode, skyViewSunPath: state.skyView.sunPath, colourScales: ColourScales.choices, cloudSpeed: clouds.speed, sideWidth: state.sideWidth, dateMode: state.dateMode, timeMode: state.timeMode, personColour: state.person.colour, theme: state.theme })); } catch (e) { /* storage unavailable */ } };

const state = {
  devMode: false, // the secret developer mode: five quick clicks on the home screen's logo; never saved, so a refresh ends it
  theme: ['light', 'dark'].includes(prefs.theme) ? prefs.theme : 'system', // Settings: system, light or dark (applied by index.html's head)
  mode: prefs.mode ?? 1, xray: false, showEdges: true, showCurves: true, showPoints: true, layers: false, blocks: false,
  pointSize: 5, edgeColor: [0.08, 0.09, 0.1, 0.55],
  bgTop: [0.93, 0.94, 0.95, 1], bgBot: [0.78, 0.8, 0.84, 1],
  // Lights (lamps): { name, src ('file' or 'added'), on, p (model, origin-relative), rgb (linear),
  // power, range (m) }, and for a spot light dir, inner and outer (cone half angles, degrees).
  // on marks the lamp as selected: while lightsOn, the selected lamps shine, or all if none is.
  lamps: [],
  lightsOn: true,
  torch: false,  // the walker's torch (T in pedestrian mode)
  lightsPanel: false,
  mrtPanel: false, // the Radiant temperature widget
  // People placed in the model: each { id, at (model space, on the ground), facing ('side', or a compass
  // bearing in degrees as a string), posture }; the one selected and the one under the cursor (ids or
  // null). person: the Person widget, which places them.
  people: [], nextPersonId: 1, personSel: null, personHover: null,
  walkPerson: null, // the person you are walking as (Walk from here, or hopped to): left where you stop
  person: { panel: false, placing: false, colour: prefs.personColour === 'utci' ? 'utci' : 'none' }, // colour: how the figures are coloured
  datePanel: false, timePanel: false,
  // The Date and Time widgets show a slider, or a picker (a calendar, a clock face).
  dateMode: prefs.dateMode === 'picker' ? 'picker' : 'slider', timeMode: prefs.timeMode === 'picker' ? 'picker' : 'slider',
  weatherPanel: false,
  weatherOn: true,  // the Weather widget's switch: off, none of its View items show, whatever is ticked
  // The View items, as ticked under Weather in the render mode menu. Each also needs a location or a weather file
  // (VIEW_NEEDS), and the switch on: viewOn says whether it shows.
  view: { sun: true, sky: true, clouds: true, haze: true, path: false },
  // Thermal comfort panel; wind: the factor (0-1) applied to the weather file's wind speed.
  // details: the Details section is open.
  // clouds: count the simulated cloud over the camera, rather than the hour's average sun.
  comfort: { panel: false, details: false, wind: prefs.comfortWind >= 0 && prefs.comfortWind <= 1 ? prefs.comfortWind : 0.5, clouds: prefs.comfortClouds === true,
    posture: SOLARCAL_POSTURES.includes(prefs.comfortPosture) ? prefs.comfortPosture : 'standing',
    // The radiant temperature by the full balance of radiation, or by adding its parts (see comfortFor).
    mrt: prefs.mrtMethod === 'added' ? 'added' : 'balance' },
  // The Sky view widget: its picture ('mask' black and white, or 'fisheye' in the model's colours) and the sun's path on it.
  skyView: { panel: false, mode: prefs.skyViewMode === 'fisheye' ? 'fisheye' : 'mask', sunPath: prefs.skyViewSunPath !== false },
};
// Sun study settings. lat, lon and utcOffset follow the site location (applyLocation); north is
// the open model's. Dates are in EPW_YEAR: the year changes sun angles too little to matter.
state.sun = {
  lat: 51.5074, lon: -0.1278, utcOffset: 0, north: 90,
  doy: dayOfYear(EPW_YEAR, 6, 21), hour: 12,
};
// The site location of the open model: a typed custom location, a city, the attached weather files
// (epws: EPW objects, each with an id and its bytes), the one used as weather data source (epw), and
// which location source to use (use: 'custom', 'city', 'file', 'epw:<id>', or null for the first that is set).
const site = { custom: null, city: null, epws: [], epw: null, use: null };
// The open model's results files: { id, name, size, parser, data }, parser and data null if nothing
// recognises a bound file any more. They are only ever read.
let results = [];
ColourScales.choices = prefs.colourScales || {};
// The CFD streamlines panel. on: its master switch. off: the names of the files not shown (all but
// the one picked). lines: what was given to the renderer, a { key (file name), ranges } for each file.
// reversed: the names of the files whose flow runs the other way along their lines (see joinSeedHalves).
state.streamlines = { panel: false, on: true, off: new Set(), reversed: new Set(), lines: [] };
// The CFD map panel. on: its master switch. off: keys of the unticked maps. collapsed: of those
// folded up. picked: map key -> the name of the result shown. z: metres moved up. list: what was
// given to the renderer, a { key, map, label } for each map.
state.maps = { panel: false, on: true, off: new Set(), collapsed: new Set(), picked: {}, z: 0, list: [] };
state.ao = typeof prefs.ao === 'boolean' ? prefs.ao : true;
state.specials = typeof prefs.specials === 'boolean' ? prefs.specials : true; // the render mode menu's Magic item
state.animations = typeof prefs.animations === 'boolean' ? prefs.animations : true; // and its Animations item
state.pictures = typeof prefs.pictures === 'boolean' ? prefs.pictures : true; // and its Pictures item
state.hatches = typeof prefs.hatches === 'boolean' ? prefs.hatches : true; // and its Hatches item (hatch.js)
state.showStrays = false; // and its Stray geometry item: per model, off whenever one opens (see findStrays)
const STUDIO = { top: [0.93, 0.94, 0.95, 1], bottom: [0.78, 0.8, 0.84, 1] };
let lastInput = performance.now();
if (typeof prefs.showEdges === 'boolean') state.showEdges = prefs.showEdges;
if (typeof prefs.showCurves === 'boolean') state.showCurves = prefs.showCurves;
const camera = new Camera();
let shiftDown = false;
const walker = new Walker({
  camera, get renderer() { return renderer; }, bounds: () => visibleBounds(), shift: () => shiftDown,
  mpu: () => METRES_PER_UNIT[model.units] || 1,
  onExit: () => {
    // Where walking stopped, to offer to place a person there (with a widget open that uses them).
    const spot = walkFrom && walker.pos && Number.isFinite(walker.foot) ? [walker.pos[0], walker.pos[1], walker.foot] : null;
    const walked = spot && model ? leaveWalkPerson(spot) : null;
    state.walkPerson = null;
    if (stick) endStick(); $('walkHint').hidden = true; $('walkPanel').hidden = true; endPlacing(); if (driver.parked) driver.exit(); if (walkFrom) { camera.restore(walkFrom); walkFrom = null; } syncToolbar(); syncWalkPanel(); syncLightsPanel(); redraw();
    if (walked) { selectPerson(walked.id); peopleChanged(); }
    else if (spot && model && (comfortShown() || state.skyView.panel || state.person.panel)) notice('Stopped walking.', false, 8000, { label: 'Place a person here', run: () => addPerson(spot) });
    syncPersonPanel(); syncComfortPanel(); syncSkyViewPanel(); syncPersonCard();
  },
  notice: (text, ms = 0) => notice(text, false, ms),
  colour: () => walkerColour(),
  fade: () => { const f = $('walkFade'); f.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on'))); },
});
// Drive mode: a car and a chase camera (drive.js). It shares the walker's ways in and out: the
// spot picker, the fade, and going back to the camera it started from (walkFrom).
const driver = new Driver({
  camera, get renderer() { return renderer; }, bounds: () => visibleBounds(),
  mpu: () => METRES_PER_UNIT[model.units] || 1,
  onExit: () => { if (stick) endStick(); $('driveHint').hidden = true; $('drivePanel').hidden = true; endPlacing(); if (walkFrom) { camera.restore(walkFrom); walkFrom = null; } syncToolbar(); syncDrivePanel(); redraw(); },
  notice: (text, ms = 0) => notice(text, false, ms),
  fade: () => { const f = $('walkFade'); f.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on'))); },
  splash: () => { const s = $('driveSplash'); s.hidden = false; s.classList.remove('go'); void s.offsetWidth; s.classList.add('go'); },
  side: () => (drivesOnLeft() ? -1 : 1),
});
driver.settings.collide = true;
// Whether traffic keeps left in the site's country, so the car is right-hand drive. The country
// is the last part of the location's name ("Tokyo, Japan": a listed city, or a weather file's);
// with only a latitude and longitude, the car is left-hand drive.
const LEFT_DRIVING = new Set(['United Kingdom', 'Ireland', 'Japan', 'Australia', 'New Zealand', 'India', 'Indonesia', 'Malaysia', 'Singapore',
  'South Africa', 'Kenya', 'Thailand', 'Hong Kong', 'Pakistan', 'Bangladesh', 'Sri Lanka', 'Cyprus', 'Malta', 'Jamaica', 'Tanzania', 'Uganda',
  'Zambia', 'Zimbabwe', 'Botswana', 'Namibia', 'Mozambique', 'Mauritius', 'Nepal', 'Brunei', 'Macau', 'Fiji', 'Trinidad and Tobago', 'Bahamas', 'Barbados', 'Guyana']);
function drivesOnLeft() {
  const name = activeLocation()?.name;
  return !!name && name.includes(',') && LEFT_DRIVING.has(name.split(',').pop().trim());
}
if (prefs.drive) {
  const D = driver.settings, P = prefs.drive;
  D.shadows = P.shadows !== false;
  D.collide = P.collide !== false;
  if (P.cam >= 0 && P.cam < DRIVE_CAMS.length) D.cam = P.cam;
  D.headlights = P.headlights === true;
  D.sound = P.sound !== false;
  D.music = P.music !== false;
}
// Walking or driving: the frame round the window, the thumb stick, drag to look.
const moving = () => walker.active || driver.active;
const choosingStart = () => walker.placing || driver.placing;
// Whether a click in the model picks a spot (the marker follows the cursor).
const pickingSpot = () => choosingStart() || expo.picking || state.person.placing || !!measureTool?.state.picking;
if (prefs.walk) {
  walker.settings.collide = prefs.walk.collide !== false;
  walker.settings.fly = prefs.walk.fly === true;
  if (prefs.walk.speed > 0) walker.settings.speed = Math.min(WALK.MAX_SPEED, Math.max(WALK.MIN_SPEED, prefs.walk.speed));
  if (prefs.walk.view === 'follow') walker.settings.view = 'follow';
  if (prefs.walk.followDist > 0) walker.settings.followDist = Math.min(FOLLOW.MAX_DIST, Math.max(FOLLOW.MIN_DIST, prefs.walk.followDist));
}
const BIG_FILE = 150e6; // above this, go straight to the 64-bit reader
let renderer = null, model = null, layerOn = [];

// ---------------------------------------------------------------------------------------------
// Startup

// Does this browser support WebAssembly memory64? (validates a module declaring a 64-bit memory)
const HAS_MEMORY64 = (() => {
  try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 5, 3, 1, 4, 1])); } catch (e) { return false; }
})();
const rhinoModules = {};

// kind: 'w32' or 'w64'. In the built single-file viewer both WASM binaries are inlined as
// base64. Running from src/, the 32-bit reader comes from its script tag and the 64-bit one is
// fetched from vendor/ when first needed, in its own scope, as its loader also defines `rhino3dm`.
function getRhino(kind) {
  return (rhinoModules[kind] ||= (async () => {
    if (typeof RHINO3DM_WASM !== 'object') {
      if (kind === 'w32') return rhino3dm();
      const dir = '../vendor/package/wasm64/';
      const [js, wasm] = await Promise.all([fetch(dir + 'rhino3dm.min.js').then((r) => r.text()), fetch(dir + 'rhino3dm.wasm').then((r) => r.arrayBuffer())]);
      return new Function(`${js}\nreturn rhino3dm;`)()({ wasmBinary: new Uint8Array(wasm) });
    }
    const bin = atob(RHINO3DM_WASM[kind]), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return RHINO3DM_FACTORIES[kind]({ wasmBinary: bytes });
  })());
}
const can64 = () => HAS_MEMORY64;

async function boot() {
  bindUi();
  applyLocation();
  Recent.store('readwrite', (s) => s.delete('epw')).catch(() => {}); // a browser-wide copy kept by earlier versions
  try {
    renderer = await Renderer.create(canvas);
  } catch (e) {
    fatal('WebGPU is not available', e.message === 'NO_WEBGPU'
      ? 'This browser does not support WebGPU. Open this file in a current version of Chrome or Microsoft Edge.'
      : 'WebGPU is supported but no compatible graphics adapter was found. Check that hardware acceleration is enabled in the browser settings.');
    return;
  }
  renderer.onLost = (info) => { if (info.reason !== 'destroyed') fatal('The graphics device was lost', 'Reload the page to continue. ' + (info.message || '')); };
  getRhino('w32');
  new ResizeObserver(onResize).observe(canvas);
  onResize();
  requestAnimationFrame(loop);

  const src = new URLSearchParams(location.search).get('model');
  if (src) {
    try {
      showBusy(`Downloading ${src}`, 0);
      const res = await fetch(src);
      if (!res.ok) throw new Error(res.status + ' ' + res.statusText);
      await openBytes(decodeURIComponent(src.split('/').pop()), new Uint8Array(await res.arrayBuffer()));
    } catch (e) { hideBusy(); notice(`Could not load ${src}: ${e.message}`, true); }
  }
  // The page opens on a blank project, with the projects menu open to start from.
  if (!model) projectsMenu.open();
}

function onResize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
  renderer.resize(w, h);
  camera.aspect = w / h;
  redraw();
}

function redraw() { if (renderer) renderer.dirty = true; lastInput = performance.now(); thumb.due = true; }

function frameState() {
  const cam = { eye: camera.eye, forward: camera.forward, right: camera.right, up: camera.up, fov: camera.fov,
    aspect: camera.aspect, ortho: camera.ortho, halfHeight: camera.halfHeight, distance: camera.distance };
  const s = { ...state, viewProj: camera.viewProj(), eye: camera.eye, viewDir: camera.forward, light: camera.lightDir(),
    ortho: camera.ortho, dpr: Math.min(window.devicePixelRatio || 1, 2), showPoints: state.showCurves, sun: null, cam,
  };
  if (!model) return s;
  const SL = state.streamlines;
  s.resultMaps = state.maps.on ? state.maps.list.flatMap((m, i) => (state.maps.off.has(m.key) ? [] : [i])) : [];
  s.resultMapZ = state.maps.z / model.metresPerUnit;
  s.exposureMap = expo.on && expo.shown;
  s.windMap = !!windTool?.shown();
  s.windShell = !!windTool?.shellShown();
  checkExposure();
  s.resultRanges = SL.on ? SL.lines.filter((l) => !SL.off.has(l.key)).flatMap((l) => l.ranges) : [];
  s.flow = flowing();
  const [mn, mx] = visibleBounds(), c = V3.scale(V3.add(mn, mx), 0.5), R = Math.max(V3.len(V3.sub(mx, mn)) / 2, 1e-6);
  s.aoMaxRadius = R * 0.04;
  // Look: the sky behind the model, haze beyond the orbit target (perspective views only).
  const sunOn = viewOn('sun'), skyOn = viewOn('sky'), cloudsOn = viewOn('clouds'), hazeOn = viewOn('haze');
  s.bgTop = STUDIO.top; s.bgBot = STUDIO.bottom;   // with the sun or the sky, the sky colours follow the time of day
  s.edgeColor = sunOn ? [0.1, 0.11, 0.13, state.mode === 1 ? 0.2 : 0.35] : state.edgeColor;
  s.time = anim.time;
  s.metresPerUnit = METRES_PER_UNIT[model.units] || 1;
  s.hazeStart = camera.distance;
  s.hazeDensity = camera.ortho ? 0 : 0.35 / R;
  s.lamps = shownLamps();
  s.sunPath = viewOn('path');
  if (s.sunPath) {
    const pos = sunPosition();
    fillSunPath();
    s.sunPathMark = pos.altitude > 0 ? sunVector(pos.azimuth, pos.altitude, state.sun.north) : null;
  }
  // Without the sky, a plain white background: for screenshots, as the light on the model is the same.
  s.plainBg = !skyOn;
  if (!sunOn && !skyOn) return s;
  const S = state.sun, pos = sunPosition(), moon = moonPosition(sunOpts());
  // With the sun off the model keeps its usual light, so the sky is never darker than dusk.
  const light = sunLight(sunOn ? pos.altitude : Math.max(pos.altitude, DUSK_ALTITUDE));
  // With a weather file, the clouds grey the sky and shade the model; the haze dims the sun by
  // the rest of what its direct radiation says (weatherSky), and sets the sky light by its diffuse.
  const wx = currentSky(pos.altitude);
  if (wx && cloudsOn) overcastSky(light, wx.cover);
  const haze = wx && hazeOn ? wx.haze : 1;
  s.bgTop = [...light.top, 1]; s.bgBot = [...light.horizon, 1];
  const sunDir = sunVector(pos.azimuth, pos.altitude, S.north), moonDir = sunVector(moon.azimuth, moon.altitude, S.north);
  s.backdrop = { glow: light.glow, night: light.night, sunDir, moonDir, moonLit: moon.lit, lat: S.lat, north: S.north, lst: siderealTime(sunOpts()) };
  if (wx && (cloudsOn || hazeOn)) s.clouds = { cover: cloudsOn ? wx.cover : 0, drift: clouds.drift, haze };
  if (sunOn) {
    // Once the sun is down, a moon above the horizon takes over as the light that casts shadows.
    // The moon is shaded by the clouds alone.
    const moonRgb = moonLight(moon.altitude, moon.lit, light.night);
    const byMoon = light.up === 0 && moonRgb[2] > 0.004;
    s.sun = { dir: byMoon ? moonDir : sunDir, rgb: byMoon ? moonRgb : light.rgb.map((v) => v * haze),
      sky: (light.sky + 0.06 * moonRgb[2] / 0.32) * (wx && hazeOn ? wx.sky : 1) };
    if ((light.up > 0 || byMoon) && !state.xray) {
      s.shadows = shadowCascades(cam, s.sun.dir, { center: c, radius: R * 1.9, receiverRadius: R * 1.1 });
    }
  }
  return s;
}

// Clouds: the weather file's sky at the Date and Time widgets' date and time, and how far the clouds have
// drifted. They move with the 10 m wind times the Weather widget's multiplier (clouds sit higher,
// where the wind is stronger, and the multiplier also makes the drift easier to see).
let comfortAt = 0;   // when the thermal comfort panel last followed the drifting clouds
const clouds = { drift: [0, 0], last: 0, speed: prefs.cloudSpeed >= 0 && prefs.cloudSpeed <= CLOUD_SPEED_MAX ? prefs.cloudSpeed : 10 };
const DUSK_ALTITUDE = -6; // the sun's height (degrees) whose sky is the darkest shown with the sun off

// The weather file's sky at the date and time: null without a weather file or its records for the day.
function currentSky(altitude) {
  const S = state.sun;
  return site.epw ? weatherSky(site.epw, S.doy, S.hour, altitude) : null;
}

// The View items, under Weather in the render mode menu: what each needs, and what each is.
const VIEW_ITEMS = ['sun', 'sky', 'clouds', 'haze', 'path'];
const VIEW_LABELS = { sun: 'Sun', sky: 'Sky', clouds: 'Clouds', haze: 'Haze', path: 'Sun path diagram' };
const VIEW_NEEDS = { sun: 'location', sky: 'location', clouds: 'epw', haze: 'epw', path: 'location' };
const VIEW_TITLES = {
  sun: 'Sunlight and shadows at the Date and Time widgets\' date and time, and the moon\'s at night',
  sky: 'The sky behind the model. Off: a plain white background, for screenshots. The light on the model is the same either way',
  clouds: 'The weather file\'s clouds, drifting with its wind. They show in the sky, and cast shadows with the Sun on',
  haze: 'The weather file\'s haze: dims the sun beyond what the clouds account for, and sets how bright the sky\'s light is, from its radiation',
  path: 'The sun\'s path on the sky: the 21st of each month, each clock hour through the year, and in yellow the Date widget\'s date',
};

// Why a View item cannot show, or null if it can: it needs a location or a weather file, the
// widget's switch on, and (the sun path) a perspective view.
const viewHasData = (item) => (VIEW_NEEDS[item] === 'epw' ? !!site.epw : !!activeLocation());
function viewWhyNot(item) {
  if (!viewHasData(item)) return VIEW_NEEDS[item] === 'epw' ? 'Needs a weather file (EPW)' : 'Needs a location';
  if (!state.weatherOn) return 'The Weather widget is switched off';
  if (item === 'path' && camera.ortho) return 'Drawn in perspective views only';
  return null;
}
// Does a View item show: ticked, and able to.
const viewOn = (item) => state.view[item] && !viewWhyNot(item);

function setWeatherOn(on) {
  state.weatherOn = on;
  syncDateWeather();
  saveViewState();
  redraw();
}

function setWeatherView(item, on) {
  state.view[item] = on;
  syncDateWeather();
  saveViewState();
  redraw();
}

// Greys the sky colours towards an even overcast as the cover closes in, and mutes the sunset glow.
function overcastSky(light, cover) {
  const k = 0.85 * Math.pow(cover, 1.5), lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  const g = 0.6 * lum(light.horizon) + 0.4 * lum(light.top), grey = [g * 0.97, g, g * 1.03];
  light.top = light.top.map((v, i) => v + (grey[i] - v) * k);
  light.horizon = light.horizon.map((v, i) => v + (grey[i] * 1.04 - v) * k);
  light.glow = light.glow.map((v) => v * (1 - 0.6 * cover));
}

// Moves the clouds on by the time since the last frame. Returns true while they are moving.
function driftClouds(now) {
  const dt = Math.min(0.1, (now - (clouds.last || now)) / 1000);
  clouds.last = now;
  // They move while they are seen, in the sky or by their shadows, or counted by the thermal comfort widget.
  const seen = viewOn('clouds') && (viewOn('sun') || (viewOn('sky') && !camera.ortho));
  if (!site.epw || !clouds.speed || !(seen || (comfortShown() && state.comfort.clouds))) return false;
  const wx = currentSky(sunPosition().altitude);
  if (!wx || wx.cover < 0.01 || wx.wind < 0.05) return false;
  const to = sunVector(wx.windFrom + 180, 0, state.sun.north), d = wx.wind * clouds.speed * dt;
  // Wrapped well before the noise's coordinates lose precision; a jump every few hundred km.
  clouds.drift = clouds.drift.map((v, i) => (v + to[i] * d) % 4e5);
  return true;
}

function sunOpts() {
  const S = state.sun;
  return { lat: S.lat, lon: S.lon, utcOffset: S.utcOffset, year: EPW_YEAR, doy: S.doy, hour: S.hour };
}
function sunPosition() { return solarPosition(sunOpts()); }

// Gives the renderer the sun path diagram for the location, north and date, when any have changed.
let sunPathKey = null;
function fillSunPath() {
  const S = state.sun, scale = Math.min(window.devicePixelRatio || 1, 2);
  const key = [S.lat, S.lon, S.utcOffset, S.north, S.doy, scale].join();
  if (key === sunPathKey) return;
  sunPathKey = key;
  const { month, day } = dateFromDayOfYear(EPW_YEAR, S.doy);
  renderer.setSunPath(sunPathDiagram({ lat: S.lat, lon: S.lon, utcOffset: S.utcOffset, year: EPW_YEAR, north: S.north, doy: S.doy, dayName: `${day} ${MONTHS[month - 1]}` }), scale);
}

// Streamlines shown, with Animations on: pulses run along them with the wind.
const flowing = () => !!(model && state.animations && state.streamlines.on && state.streamlines.lines.some((l) => !state.streamlines.off.has(l.key)));

// The water's clock, stopped while Animations is off, and when the last frame was drawn.
const anim = { time: 0, last: performance.now(), drawn: 0 };
let lastFrame = null; // the last frame drawn in full (frameState), drawn again with the streamlines moved on
let hoverView = null; // the view the readout under the cursor was last read for (see loop)
const ANIM_FRAME = 30; // ms between frames drawn only for the animations: about 30 a second, as they need no more

function loop() {
  const now = performance.now();
  if (state.animations) anim.time = (anim.time + (now - anim.last) / 1000) % 3600;
  anim.last = now;
  // Water ripples and drifting clouds animate while someone is using the viewer; after 15 s idle
  // they freeze so an untouched page does not keep the GPU busy.
  const live = model && state.animations && now - lastInput < 15000;
  const drifting = live && driftClouds(now);
  if (live && (drifting || renderer.hasWater(state.mode)) && now - anim.drawn >= ANIM_FRAME) renderer.dirty = true;
  // A cloud may have moved over the camera.
  if (drifting && comfortShown() && state.comfort.clouds && now - comfortAt > 200) { comfortAt = now; syncComfortPanel(); }
  if (walker.active) {
    walker.update(performance.now());
    renderer.dirty = true; lastInput = performance.now();
    if (!walker.pending && driver.touches(walker.pos, walker.foot, 0.3)) enterVehicle();
  }
  if (driver.active) {
    driver.update(performance.now());
    renderer.dirty = true; lastInput = performance.now();
    syncDriveSpeed();
  }
  diag.ticks++;
  // The project's thumbnail is taken once the view has settled after a change (see redraw).
  if (thumb.due && now - lastInput > THUMB_SETTLE && canThumb()) { thumb.due = false; thumb.take = true; renderer.dirty = true; }
  syncPersonFigures();
  aimSunCamera();
  if (renderer.dirty) {
    anim.drawn = now;
    renderer.dirty = false;
    const t = performance.now();
    lastFrame = frameState();
    renderer.draw(lastFrame);
    if (thumb.take) { thumb.take = false; captureThumb(); } // the frame can only be read before this task ends
    if (state.devMode) diagFrame(t);
    positionInspector(); positionPersonCard(); measureTool?.position(); positionWithinRing(); syncCompass();
    const vp = lastFrame.viewProj;
    if (hover && vp && hoverView && vp.some((x, i) => x !== hoverView[i])) hover.refresh();
    hoverView = vp ? Array.from(vp) : null;
    if (comfortShown()) checkSunlight();
    if (comfortShown() || state.skyView.panel) checkSkyView();
    if (comfortShown()) checkSurroundings();
  } else if (lastFrame && flowing() && now - anim.drawn >= ANIM_FRAME) {
    // Streamlines keep flowing while they are shown, idle or not (they are shown to be watched).
    // Nothing else has changed, so only they are drawn again, over the scene the renderer kept.
    anim.drawn = now;
    lastFrame.time = anim.time;
    lastFrame.linesOnly = true;
    renderer.draw(lastFrame);
    lastFrame.linesOnly = false;
  }
  requestAnimationFrame(loop);
}

// Thumbnails: a small picture of a project's view for the projects list, taken from the orbit view as the user
// left it (nothing is turned on or off for it). Not taken while walking or driving, so the last orbit view stays.
const THUMB_SETTLE = 1500, THUMB_W = 240, THUMB_H = 150; // ms of quiet before one is taken; its size in pixels
const thumb = { due: false, take: false };
const canThumb = () => !!(renderer && model?.projectId && !moving() && !choosingStart());
function captureThumb() {
  const id = model?.projectId;
  if (!id || !canvas.width || !canvas.height) return;
  const c = document.createElement('canvas');
  c.width = THUMB_W; c.height = THUMB_H;
  // The middle of the view, cropped to the thumbnail's shape.
  const s = Math.max(THUMB_W / canvas.width, THUMB_H / canvas.height), w = canvas.width * s, h = canvas.height * s;
  c.getContext('2d').drawImage(canvas, (THUMB_W - w) / 2, (THUMB_H - h) / 2, w, h);
  return new Promise((resolve) => c.toBlob((b) => {
    if (b) Recent.saveThumb(id, b).then(renderRecent);
    resolve(b);
  }, 'image/webp', 0.8));
}
// Before a project is put away, or saved as a zip: a frame drawn and taken now. Resolves to the picture, or null.
function thumbNow() {
  if (!canThumb()) return Promise.resolve(null);
  renderer.draw(frameState());
  return captureThumb();
}

// ---------------------------------------------------------------------------------------------
// Loading

// handle: the file's FileSystemFileHandle, when there is one, for the recent files list.
async function openFile(file, handle = null) {
  if (/\.epw$/i.test(file.name)) { attachEpw(file); return; }
  if (resultParsersFor(file.name).length) { addResultsFile(file); return; }
  if (!/\.3dm$/i.test(file.name)) { notice(`${file.name} is not a .3dm, .epw or results file.`, true); return; }
  try {
    // A Rhino file opens as Open files opens one: a new project, unless it is already one (then it asks).
    await openEntries([{ file, handle }]);
  } catch (e) {
    // Errors here used to leave the welcome screen up with nothing said: say what went wrong.
    console.error(e);
    hideBusy();
    notice(`Could not open ${file.name}: ${e.message || e}`, true);
  }
}

// A 3dm file attached to the open model (from the Attach files dialog, or dropped on the viewer): it joins
// the model's project and is added to the view. With no project open, it opens as a new one.
async function attachRhinoFile(file, handle) {
  await attachRhinoFiles([{ file, handle }]);
}

// Several Rhino files attached at once: the view is shown again once, with all of them.
async function attachRhinoFiles(entries) {
  const projectId = openProjectId();
  if (!projectId) { await openEntries(entries); return; } // a blank project: they start it
  const withHandle = entries.filter((e) => e.handle);
  if (!projectId || !withHandle.length) { for (const { file, handle } of entries) await openFile(file, handle); return; }
  for (const { file, handle } of withHandle) await Recent.attach(projectId, handle, file);
  renderRecent();
  await showProject(projectId);
  refreshAttached();
}

// The custom location, city, weather files and choice of location linked to a model come back with it.
// Returns what came back, for a notice.
async function restoreLinks(projectId) {
  const { custom, city, epws, weather, use, results: bound } = await Recent.links(projectId), back = [];
  const inRange = (p) => Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 && Math.abs(p.utcOffset) <= 14;
  if (custom && inRange(custom)) { site.custom = { lat: +custom.lat, lon: +custom.lon, utcOffset: +custom.utcOffset, name: null }; back.push(`custom location ${fmtCoords(custom.lat, custom.lon)}`); }
  if (city && inRange(city)) { site.city = { lat: +city.lat, lon: +city.lon, utcOffset: +city.utcOffset, name: typeof city.name === 'string' ? city.name : null }; back.push(`city ${site.city.name || fmtCoords(city.lat, city.lon)}`); }
  for (const d of epws) {
    try { const e = EPW.fromBytes(d.bytes, d.name); Object.assign(e, { id: d.id, bytes: d.bytes, off: !!d.off }); site.epws.push(e); }
    catch (err) { notice(`Could not read ${d.name}, a weather file linked to this model: ${err.message}`, true); }
  }
  if (site.epws.length) back.push(site.epws.length === 1 ? `weather file ${site.epws[0].fileName}` : `${site.epws.length} weather files`);
  site.epw = site.epws.find((e) => e.id === weather && !e.off) ?? null;
  if (['custom', 'city', 'file'].includes(use) || use?.startsWith('file:') || (use?.startsWith('epw:') && epwById(use.slice(4)))) site.use = use;
  for (const r of bound) {
    try {
      const bytes = await Recent.resultBytes(r.id);
      if (bytes) results.push({ ...r, parser: null, data: null, ...parseResultsFile(bytes, r.name) });
    } catch (e) { results.push({ ...r, parser: null, data: null }); notice(`Could not read ${r.name}, a results file linked to this model: ${e.message}`, true); }
  }
  if (results.length) back.push(results.length === 1 ? `results file ${results[0].name}` : `${results.length} results files`);
  return back;
}

// One file read. full: a file on its own, with its batches built; otherwise a part of a scene (see openScene).
// units: the scene's unit system; the file's geometry is scaled into it (a file in millimetres shown with
// one in metres comes out right). Without units, the file's own.
async function readModel(kind, name, bytes, origin = null, full = true, units = null) {
  showBusy('Starting the Rhino file reader', 0.04);
  const rhino = await getRhino(kind);
  showBusy(`Parsing ${name} (${(bytes.length / 1e6).toFixed(0)} MB)`, 0.06);
  await new Promise((r) => setTimeout(r, 20));
  const doc = rhino.File3dm.fromByteArray(bytes);
  if (!doc) throw new Error('The file could not be read. It may be damaged or not a Rhino model.');
  const progress = (f, text) => showBusy(text, 0.08 + f * 0.82);
  const scale = units ? (METRES_PER_UNIT[enumName(doc.settings().modelUnitSystem)] || 1) / (METRES_PER_UNIT[units] || 1) : 1;
  try {
    return full ? await extractModel(rhino, doc, progress, origin, scale) : await extractScene(rhino, doc, progress, origin, scale);
  } finally {
    doc.delete();
  }
}

// Reads a file with the reader its size calls for. The 32-bit reader aborts when it runs out of address
// space; then the file is read again with the 64-bit one.
async function readWithReader(name, bytes, origin, full, units = null) {
  const first = can64() && bytes.length > BIG_FILE ? 'w64' : 'w32';
  try {
    return { m: await readModel(first, name, bytes, origin, full, units), reader: first };
  } catch (e) {
    if (first !== 'w32' || !can64() || !(e instanceof WebAssembly.RuntimeError)) throw e;
    delete rhinoModules.w32;
    return { m: await readModel('w64', name, bytes, origin, full, units), reader: 'w64' };
  }
}

// handle: the file's handle when it was opened from the user's files (see openFile).
async function openBytes(name, bytes, handle = null) {
  return openScene([{ name, bytes, handle }]);
}

// The Rhino files shown together as one model: sources = [{ name, bytes, handle }]. The first file's
// origin is used for all, so they line up as they do in Rhino. handle: the first file's, which
// holds the model's settings (see Recent).
// While one is opening, nothing else may be opened or dropped (see refuseWhileOpening): the model is
// set part way through, and a file opened then (onto a project still blank) would start a new project
// and take the model away from under it.
let openingScene = 0;
function refuseWhileOpening() {
  if (!openingScene) return false;
  notice('A model is still opening: wait for it to finish, then try again.', true, 5000);
  return true;
}

async function openScene(sources, opts = {}) {
  openingScene++;
  try { return await openSceneNow(sources, opts); } finally { openingScene--; }
}
async function openSceneNow(sources, opts) {
  const t0 = performance.now(), [first] = sources, handle = first.handle ?? null;
  const name = sources.map((s) => s.name).join(' + ');
  walker.exit();
  driver.exit();
  thumbNow(); // the project being put away
  saveViewState();
  clearNotices();
  try {
    let m, reader;
    // In a project, ids carry the project file's id (see mergeScenes), so its saved settings still find them
    // when files are added or turned off; so even one file goes through the merge.
    if (sources.length === 1 && !opts.projectId) {
      ({ m, reader } = await readWithReader(first.name, first.bytes, null, true));
    } else {
      const parts = [];
      for (const s of sources) {
        const r = await readWithReader(s.name, s.bytes, parts[0]?.origin ?? null, false, parts[0]?.units ?? null);
        parts.push(r.m);
        reader ??= r.reader;
      }
      m = mergeScenes(parts, sources.map((s) => s.name.replace(/\.3dm$/i, '')), opts.projectId ? sources.map((s) => s.key) : null);
      showBusy('Building batches', 0.9);
      await new Promise((r) => setTimeout(r, 20));
      m.batches = buildBatches(m);
    }
    m.reader = reader;
    // Stray geometry (findStrays), in all the files together, is left out until the render menu's
    // Stray geometry item is ticked: built again without it, so it is in no extents or culling cells.
    state.showStrays = m.showStrays = false;
    m.strays = findStrays(m, STRAY_RADIUS_M / (METRES_PER_UNIT[m.units] || 1));
    // Hatches, filled (hatch.js): built again without them when the render menu's Hatches is off.
    m.hasHatches = m.objects.some((o) => o.hatch) || [...m.defs.values()].some((d) => d.entries.some((e) => e.hatch));
    m.showHatches = state.hatches;
    if (m.strays.size || (m.hasHatches && !m.showHatches)) {
      showBusy(m.strays.size ? 'Leaving out stray geometry' : 'Leaving out hatches', 0.9);
      await new Promise((r) => setTimeout(r, 20));
      m.batches = buildBatches(m);
    }
    model = m;
    model.projectId = opts.projectId ?? null; // the project the model is open in, if any
    model.stored = opts.stored ?? {};        // its saved changes and view (see readStored)
    layerOn = m.layers.map((l) => l.visible); // before anything reads layer state for the new model
    state.blockOff = new Set();
    model.name = name;
    model.size = sources.reduce((n, s) => n + s.bytes.length, 0);
    model.bytes = sources.length === 1 ? first.bytes : null; // kept so a copy with the viewer's changes can be written
    model.handle = handle;
    model.locations ??= [{ name: first.name, location: m.location }]; // a scene of several files has one per file
    model.sources = sources.map(({ name, handle, key, zip, entry }) => ({ name, handle, key, zip, entry })); // for a combined copy (exportCombined)
    model.objectIndex = new Map(m.objects.map((o, i) => [o.id, i]));
    model.blocks = blockTable(m);
    model.metresPerUnit = METRES_PER_UNIT[m.units] || 1;
    // Rhino's point and spot lights light the scene as lamps (no shadows). Rhino's default
    // intensity (1) gives a lamp about as bright as a street light.
    state.lamps = (m.lights || []).map((l, i) => ({ name: l.name || `${l.dir ? 'Spot' : 'Point'} light ${i + 1}`, src: 'file', on: false,
      p: l.p, rgb: l.rgb, power: 25 * l.intensity, range: 30, dir: l.dir, inner: l.inner, outer: l.outer }));
    syncLightsPanel();
    if (loadEdits()) {
      showBusy('Applying your changes', 0.92);
      await new Promise((r) => setTimeout(r, 20));
      m.batches = buildBatches(m);
    }
    showBusy('Uploading to the GPU', 0.94);
    await new Promise((r) => setTimeout(r, 20));
    Object.assign(renderer, { specialsOn: state.specials, layerMaterials: null, layerColours: null, layerSpecials: null });
    renderer.setModel(m.batches);
    bumpModel('objects');
    syncPictures();
    m.batches = null;
    model.loadMs = performance.now() - t0;
    resetObjectState();
    const savedView = moveSavedView(loadViewState());
    restoreLayersAndHidden(savedView);
    clearHistory();
    $('undoRedo').hidden = false;
    $('fileDialog').hidden = true;
    $('matDialog').hidden = true;
    $('blockDialog').hidden = true;
    applyLayerVisibility();
    $('layerFilter').value = '';
    buildLayerTree();
    buildBlockList();
    if (nestedBlockOff()) await rebuildModel();
    applyLayerMaterials(false);
    await settleMagicGround();
    Object.assign(site, { custom: null, city: null, epws: [], epw: null, use: null }); // never carried over to another model
    results = [];
    const back = opts.projectId ? await restoreLinks(opts.projectId) : [];
    syncResults();
    applyFileLocation(m.location);
    if (model.savedNorth != null) setSun({ north: model.savedNorth });
    restoreSun(savedView);
    restorePeople(savedView);
    if (back.length) notice(`Restored with this model: ${back.join(' and ')}.`, false, 4000);
    viewNow = 'perspective'; viewCams = {};
    fillCameraMenu();
    setView('perspective', true);
    restoreCameras(savedView);
    model.viewReady = true;
    reportRestored();
    $('drop').hidden = true;
    // A model opened without a project (the demo, a file this browser cannot keep a handle for) is a project of
    // its own for now, not kept in the list; showProject names the project when there is one.
    if (!opts.projectId) current = { id: Recent.newId(), name, blank: false };
    showProjectName();
    renderFileInfo();
    reportSkipped(m.stats);
    reportStrays();
    return true;
  } catch (e) {
    console.error(e);
    notice(`Could not open ${name}: ${e.message || e}`, true);
  } finally {
    hideBusy();
  }
}

function reportStrays() {
  const n = model.strays.size;
  if (!n) return;
  notice(`This model contains ${n.toLocaleString()} element${n > 1 ? 's' : ''} more than ${STRAY_RADIUS_M / 1000} km from the model centre. ${n > 1 ? 'These have' : 'This has'} been hidden to maintain performance. You can turn ${n > 1 ? 'these' : 'it'} back on by enabling 'Stray geometry' in the render menu.`);
}

// The render menu's Hatches item: the batches are built again with the hatches, or without.
async function toggleHatches() {
  state.hatches = !state.hatches;
  savePrefs();
  syncToolbar();
  if (!model?.hasHatches) return;
  model.showHatches = state.hatches;
  await rebuildModel();
}

// The render menu's Stray geometry item: the batches are built again with the stray geometry, or without.
async function toggleStrays() {
  if (!model?.strays?.size) return;
  state.showStrays = model.showStrays = !state.showStrays;
  syncToolbar();
  await rebuildModel();
}

function reportSkipped(st) {
  const missing = Object.entries(st.noRenderMesh);
  if (missing.length) {
    const list = missing.map(([k, n]) => `${n.toLocaleString()} ${k}${n > 1 ? (k.endsWith('h') ? 'es' : 's') : ''}`).join(', ');
    notice(`${list} have no render mesh saved in the file and are not shown. In Rhino, open the file in a shaded view and save it normally (not "Save Small"), or run ExtractRenderMesh.`);
  }
  const unsup = Object.entries(st.unsupported).filter(([k]) => !['Annotation', 'Text', 'Leader', 'Hatch', 'TextDot', 'Detail', 'Light', 'ClipPlane'].includes(k));
  if (unsup.length) notice(`Not shown (unsupported type): ${unsup.map(([k, n]) => `${n.toLocaleString()} × ${k}`).join(', ')}.`);
}


// ---------------------------------------------------------------------------------------------
// View helpers

function visibleBatches() {
  return renderer.batches.some((b) => b.visible) ? renderer.batches.filter((b) => b.visible) : renderer.batches;
}

function visibleBounds() {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const b of visibleBatches()) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], b.min[k]); mx[k] = Math.max(mx[k], b.max[k]); }
  return isFinite(mn[0]) ? [mn, mx] : [[-1, -1, -1], [1, 1, 1]];
}

function zoomExtents() {
  if (!model) return;
  const [mn, mx] = visibleBounds();
  camera.setBounds(mn, mx);
  const points = visibleBatches().flatMap((b) => b.extremes);
  camera.zoomExtents(points.length ? points : [mn, mx]);
  redraw();
}

function setView(name, extents = true) {
  walker.exit();
  driver.exit();
  camera.setView(name);
  if (extents) zoomExtents();
  syncToolbar();
  redraw();
}

function syncToolbar() {
  syncViewChecks();
  syncCameraMenu();
  syncModeMenu();
  document.body.classList.toggle('walking', moving());
  document.body.classList.toggle('driving', driver.active);
  document.querySelectorAll('[data-toggle]').forEach((b) => b.setAttribute('aria-pressed', String(!!state[b.dataset.toggle])));
}

// ---------------------------------------------------------------------------------------------
// Layers

function layerEffective(i) {
  for (let l = i; l >= 0; l = model.layers[l].parent) if (!layerOn[l]) return false;
  return true;
}

// recheck: look again for the ground under magic blocks (recheckMagicGround); not after a build that
// only moved them onto the ground found, which would look again, and so on.
function applyLayerVisibility(recheck = true) {
  for (const b of renderer.batches) b.visible = b.layers.every((l) => l < 0 || l >= layerOn.length || layerEffective(l));
  for (const p of renderer.pictures || []) p.visible = p.layer < 0 || p.layer >= layerOn.length || layerEffective(p.layer);
  if (recheck) recheckMagicGround();
  schedulePeopleColours(); // what is shown shades people, and they see it
  saveViewState();
  redraw();
}

function buildLayerTree() {
  const tree = $('layerTree'), L = model.layers, kids = L.map(() => []), roots = [];
  for (const l of L) (l.parent >= 0 ? kids[l.parent] : roots).push(l.index);
  // Total object count including sub-layers; empty branches are hidden (objects can move between
  // layers, so every layer has a row and the counts are worked out again on refresh).
  const total = L.map(() => 0);
  const sum = (i) => (total[i] = L[i].count + kids[i].reduce((s, k) => s + sum(k), 0));
  const collapsed = new Set();
  tree.innerHTML = '';
  const caretSvg = '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';
  const rows = [];
  const add = (i, depth) => {
    const l = L[i], row = document.createElement('div');
    row.className = 'layer-row';
    row.setAttribute('role', 'treeitem');
    row.style.paddingLeft = 10 + depth * 16 + 'px';
    row.innerHTML = `<button class="caret" aria-label="Expand">${caretSvg}</button>` +
      `<input type="checkbox" class="eye" aria-label="Show this layer" title="Show or hide (Shift-click: isolate)"><span class="swatch"></span>` +
      `<span class="layer-name"></span><span class="layer-special" hidden></span><span class="layer-count"></span>`;
    row.querySelector('.layer-name').textContent = l.name;
    row.title = l.fullPath;
    const cb = row.querySelector('input');
    cb.checked = layerOn[i];
    cb.addEventListener('click', (e) => {
      if (e.shiftKey) { // isolate: this layer, its ancestors and descendants
        const keep = new Set();
        for (let a = i; a >= 0; a = L[a].parent) keep.add(a);
        const desc = (k) => { keep.add(k); kids[k].forEach(desc); };
        desc(i);
        layerOn = L.map((_, k) => keep.has(k));
      } else for (const l of layerRows.has(i) ? layerRows.list() : [i]) layerOn[l] = cb.checked;
      applyLayerVisibility();
      refreshRows();
    });
    row.querySelector('.caret').addEventListener('click', () => {
      collapsed.has(i) ? collapsed.delete(i) : collapsed.add(i);
      refreshRows();
      layerRows.keepShown();
    });
    row.addEventListener('dblclick', (e) => { if (!e.target.closest('input, button')) openMaterialDialog(layerRows.take(i), row); });
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const r = row.getBoundingClientRect();
      const at = e.clientX || e.clientY ? [e.clientX, e.clientY] : [r.left + 24, r.bottom]; // context-menu key
      const picked = layerRows.take(i), tree = [...new Set(picked.flatMap(subtree))];
      openLayerMenu(picked, tree.length > picked.length ? tree : null, at);
    });
    tree.appendChild(row);
    rows.push({ key: i, i, row, cb });
    kids[i].forEach((k) => add(k, depth + 1));
  };
  const subtree = (i) => { const out = [i]; for (let n = 0; n < out.length; n++) out.push(...kids[out[n]]); return out; };
  roots.forEach((r) => add(r, 0));
  const hiddenByCollapse = (i) => { for (let p = L[i].parent; p >= 0; p = L[p].parent) if (collapsed.has(p)) return true; return false; };
  function refreshRows() {
    roots.forEach(sum);
    // The top-level layers line up with the blocks: with no sub-layers (with objects) the carets
    // take no room, and with them the blocks leave the same room.
    const flat = !rows.some(({ i }) => total[i] && kids[i].some((k) => total[k]));
    tree.classList.toggle('flat', flat);
    $('blockList').classList.toggle('carets', !flat);
    const filter = $('layerFilter').value.trim().toLowerCase(), match = new Set();
    if (filter) for (const { i } of rows) if (total[i] && L[i].name.toLowerCase().includes(filter)) for (let a = i; a >= 0 && !match.has(a); a = L[a].parent) match.add(a);
    for (const { i, row, cb } of rows) {
      cb.checked = layerOn[i];
      row.classList.toggle('off', !layerOn[i]);
      row.classList.toggle('inherited-off', layerOn[i] && !layerEffective(i));
      row.hidden = !total[i] || (filter ? !match.has(i) : hiddenByCollapse(i));
      row.querySelector('.caret').classList.toggle('collapsed', collapsed.has(i));
      row.querySelector('.caret').classList.toggle('empty', !kids[i].some((k) => total[k]));
      row.querySelector('.layer-count').textContent = total[i].toLocaleString();
      const sw = row.querySelector('.swatch'), isMat = showsMaterial(), id = model.layers[i].id;
      sw.style.background = isMat ? lookBackground(layerLook(i)) : rgbHex(layerDisplayRgb(i));
      // Ring: set in the viewer ("Always off" alone does not count).
      sw.classList.toggle('edited', isMat ? !!state.layerMat[id] || !!state.layerSpecial[id] || !!state.layerEnergy[id] : !!state.layerColor[id]);
      sw.title = isMat ? 'Material for this layer (Rendered view): double-click or right-click the row to edit' : 'Display colour for this layer (Shaded view): double-click or right-click the row to edit';
      // Magic material hint, in Rendered view.
      const tag = row.querySelector('.layer-special'), info = isMat && state.specials ? layerSpecialInfo(i) : { id: 0 };
      tag.hidden = !info.id;
      if (info.id) {
        tag.textContent = info.auto ? 'auto' : SPECIAL[info.id].name.toLowerCase();
        tag.title = `Magic material: ${SPECIAL[info.id].name}. ${specialReason(info)}`;
      }
    }
  }
  refreshRows();
  layerRows.setRows(rows);
  buildLayerTree.refresh = refreshRows;
  buildLayerTree.row = (i) => rows.find((x) => x.i === i)?.row;
  // Reveal a layer's row (expanding its parents) and flash it.
  buildLayerTree.reveal = (i) => {
    $('layerFilter').value = ''; // the layer might not match it
    for (let p = L[i].parent; p >= 0; p = L[p].parent) collapsed.delete(p);
    refreshRows();
    const r = rows.find((x) => x.i === i);
    if (!r) return;
    layerRows.set([i]);
    flashRow(r.row);
  };
}

function flashRow(row) {
  row.scrollIntoView({ block: 'center' });
  row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
}

// Right-click menu for the selected layer rows. `tree` is those layers and all their sub-layers, or
// null when they have none (the sub-layer items are then left out). Selection takes visible objects
// only.
function openLayerMenu(picked, tree, [x, y]) {
  const L = model.layers;
  const visibleOn = (layers) => {
    const set = new Set(layers);
    return model.objects.flatMap((o, id) => (set.has(o.layer) && !objectOff(id) && layerEffective(o.layer) ? [id] : []));
  };
  const own = visibleOn(picked), all = tree && visibleOn(tree);
  // Move the selection here: one layer of the file's own (not one made for magic blocks).
  const target = picked.length === 1 && !L[picked[0]].magic ? picked[0] : -1;
  const moving = target < 0 ? 0 : state.sel.ids.filter((id) => model.objects[id].ai.layer !== target).length;
  showMenu(picked.length > 1 ? `${picked.length} layers` : L[picked[0]].fullPath, [
    { label: 'Select objects', n: own.length, run: () => selectObjects(own) },
    tree && { label: 'Select sublayer objects', n: all.length, run: () => selectObjects(all) },
    target >= 0 && { label: 'Move selection to this layer', n: moving, run: () => moveSelectionToLayer(target) },
    '-',
    { label: showsMaterial() ? 'Edit material' : 'Edit colour', run: () => openMaterialDialog(picked, buildLayerTree.row?.(picked[0]) || $('layersPanel')) },
  ].filter(Boolean), [x, y]);
}

// A right-click menu at (x, y): items are { label, n (a count shown on the right; 0 disables
// the item), run } or '-' for a divider.
// add: an optional button at the right of the title ({ label, title, disabled, run }), which
// leaves the menu open. An item with remove gets a small cross at the right of its row, likewise.
function showMenu(titleText, items, [x, y], { add } = {}) {
  const menu = $('layerMenu');
  menu.innerHTML = '';
  const title = document.createElement('div');
  title.className = 'menu-title';
  title.innerHTML = '<span></span>';
  title.firstChild.textContent = title.firstChild.title = titleText;
  if (add) {
    const b = document.createElement('button');
    b.className = 'menu-side';
    b.textContent = add.label;
    b.title = add.title;
    b.setAttribute('aria-label', add.title);
    b.disabled = !!add.disabled;
    b.addEventListener('click', add.run);
    title.appendChild(b);
  }
  menu.appendChild(title);
  for (const it of items) {
    if (it === '-') { menu.appendChild(document.createElement('hr')); continue; }
    const b = document.createElement('button');
    b.setAttribute('role', 'menuitem');
    b.innerHTML = `<span></span>${it.n != null ? `<span class="n">${it.n.toLocaleString()}</span>` : ''}`;
    b.firstChild.textContent = it.label;
    b.disabled = it.n === 0;
    if (b.disabled) b.title = 'No visible objects';
    b.addEventListener('click', () => { closeLayerMenu(); it.run(); });
    if (!it.remove) { menu.appendChild(b); continue; }
    const row = document.createElement('div'), cross = document.createElement('button');
    row.className = 'menu-row';
    cross.className = 'menu-side';
    cross.textContent = '×';
    cross.title = `Remove ${it.label} from this list`;
    cross.setAttribute('aria-label', cross.title);
    cross.addEventListener('click', it.remove);
    row.append(b, cross);
    menu.appendChild(row);
  }
  menu.hidden = false;
  const w = menu.offsetWidth, h = menu.offsetHeight;
  menu.style.transform = `translate(${Math.max(8, Math.min(x, innerWidth - w - 8))}px, ${Math.max(8, Math.min(y, innerHeight - h - 8))}px)`;
  menu.querySelector('button:not(:disabled)')?.focus();
}

function closeLayerMenu() { $('layerMenu').hidden = true; }

const ROW_SELECT_HELP = (rows) => `<p><b>Selecting:</b> click a row to select it · <kbd>Ctrl</kbd>-click to add or remove a row · <kbd>Shift</kbd>-click to select a run of rows. An eye or right-click on a selected row acts on all the selected ${rows}.</p>`;
// The keys a row list takes once clicked (see rowListKeys); other keys still reach the model.
const ROW_KEYS_HELP = (rows, enter) => `<p><b>Keys</b>, once you click in the widget (its title is underlined): <kbd>Ctrl</kbd>+<kbd>A</kbd> select all the ${rows} · <kbd>↑</kbd> <kbd>↓</kbd> move the selection (<kbd>Shift</kbd> to extend it) · <kbd>Space</kbd> show or hide the selected ${rows} · <kbd>Enter</kbd> ${enter} · <kbd>Esc</kbd> clear the selection. Other keys, such as <kbd>F</kbd> or <kbd>Ctrl</kbd>+<kbd>Z</kbd>, work as usual; click in the view to give <kbd>Ctrl</kbd>+<kbd>A</kbd> back to the model.</p>`;

function showLayersHelp() {
  Dialog.open({ title: 'Layers', html: true, width: 420, body: `<p>The eye shows or hides a layer and its sub-layers. <kbd>Shift</kbd>-click an eye to isolate that layer.</p>
    <p>The square shows the layer's colour or material. Double-click the row, or right-click it for <b>Edit colour</b> or <b>Edit material</b>, to set the layer's display colour in Shaded view, and its material and magic material in Rendered view. These reach objects whose source is “By layer”.</p>
    ${ROW_SELECT_HELP('layers')}
    <p><b>Right-click</b> to select the visible objects on a layer or its sub-layers, move the selected objects onto it, or edit its colour or material.</p>
    ${ROW_KEYS_HELP('layers', 'edit their colour or material')}` });
}

function showBlocksHelp() {
  Dialog.open({ title: 'Blocks', html: true, width: 420, body: `<p>Every block with an instance in the model, including those only used inside other blocks. The number is its copies in the model: a sub-block used 3 times in a block placed 10 times has 30.</p>
    <p>The eye hides every copy of a block. A copy shows only if it and every block around it are shown. A row is dimmed when none of its copies can show because of the blocks around it. <b>Unhide all</b> doesn't turn blocks back on.</p>
    <p>The tag is the block's sub-element setting: where the objects inside it get their colour and material. Click it, or double-click the row, to change it. It applies to every instance of the block, and doesn't reach its sub-blocks unless you apply it to them.</p>
    <p>The same window can choose a <b>magic block</b>: geometry from the viewer's library that replaces every instance of the block, sized to its height. A tree stands on the visible ground below the block's centre, or at the bottom of the block if there is none. A flat block (under 0.1 m tall, such as a tree drawn in plan) is sized to its width instead, and stands at the middle of its bottom. The tag then reads "magic". Saving a copy of the .3dm places the magic block in place of those instances, and leaves the block definitions as they were.</p>
    ${ROW_SELECT_HELP('blocks')}
    <p>Clicking a tag on a selected row sets all the selected blocks.</p>
    <p><b>Right-click</b> to select a block's instances in the view, add its sub-blocks to the selected rows, or change its setting.</p>
    ${ROW_KEYS_HELP('blocks', 'open their setting')}` });
}

// ---------------------------------------------------------------------------------------------
// Blocks
//
// The block definitions in use (model.blocks, see blockTable in extract.js). Each has a setting for
// where its sub-elements get their colour and material (state.blockSub: definition id -> 'byParent'
// or 'byLayer', none meaning as in the file). As in Rhino this belongs to the definition, so it is
// shared by all its instances; it does not reach its sub-blocks unless applied to them. It is a
// change to the model, like a layer's material. Turning a block off (state.blockOff) hides every copy
// of it, like turning a layer off: a copy shows if it and every block around it are on. An object is
// visible only if its layer is on, it isn't hidden, and (for a block instance) its block is on.

const SUB_SETTINGS = [
  ['default', 'As in the file', 'Each sub-element keeps the colour and material source it has in the file.'],
  ['byParent', 'By parent: inherit from the block instance', 'Each sub-element takes its colour and material from the block instance. To change those, select an instance and set its Colour or Material.'],
  ['byLayer', 'By layer: use each sub-element’s own layer', 'Each sub-element takes its colour and material from the layer it is on, not the layer of the block instance.'],
];
const layerRows = new RowSelection(), blockRows = new RowSelection();
// An open layer window follows the selected layers (clearing the selection leaves it as it is).
layerRows.onChange = () => { const picked = layerRows.list(); if (matOpen() && picked.length) openMaterialDialog(picked); };
const blockSetting = (id) => state.blockSub[id] || 'default';
const blockMagic = (id) => MAGIC_BY_ID[state.blockMagic[id]?.id] || null;
const blockLink = (id) => `<button class="link" data-block="${id}">${escapeHtml(model.blocks.get(id).name)}</button>`;
const nestedBlockOff = () => [...state.blockOff].some((id) => model.blocks.get(id).parents.length);
const objectOff = (i) => { const o = model.objects[i]; return state.hidden.has(i) || (o.k === 'inst' && state.blockOff.has(o.idef)); };

// Everything inside these blocks, at any depth, other than the blocks themselves.
function subBlocks(ids) {
  const seen = new Set(ids), out = [], todo = [...ids];
  while (todo.length) {
    for (const k of model.blocks.get(todo.pop()).kids) if (!seen.has(k)) { seen.add(k); out.push(k); todo.push(k); }
  }
  return out;
}

// The blocks at the top of those containing this one (none if it isn't inside another).
function topParents(id) {
  const seen = new Set([id]), out = [], todo = [id];
  while (todo.length) {
    for (const p of model.blocks.get(todo.pop()).parents) {
      if (seen.has(p)) continue;
      seen.add(p);
      todo.push(p);
      if (!model.blocks.get(p).parents.length) out.push(p);
    }
  }
  return out.sort((a, b) => model.blocks.get(a).name.localeCompare(model.blocks.get(b).name, undefined, { numeric: true }));
}

// Whether any copy of a block can show, given its own tick and the blocks around it.
function blockReachable(id, seen = new Set()) {
  if (state.blockOff.has(id) || seen.has(id)) return false;
  seen.add(id);
  const b = model.blocks.get(id);
  return b.tops.length > 0 || b.parents.some((p) => !blockMagic(p) && blockReachable(p, seen));
}

function buildBlockList() {
  const list = $('blockList');
  list.innerHTML = '';
  $('blockFilter').value = '';
  const sorted = [...model.blocks.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  blockRows.setRows(sorted.map((b) => {
    const row = document.createElement('div');
    row.className = 'layer-row block-row';
    row.title = b.name;
    row.innerHTML = `<input type="checkbox" class="eye" aria-label="Show this block" title="Show or hide every copy"><span class="layer-name"></span><button class="layer-special block-tag"></button><span class="layer-count">${b.copies.toLocaleString()}</span>`;
    row.querySelector('.layer-name').textContent = b.name;
    const cb = row.querySelector('input');
    cb.addEventListener('click', () => setBlocksOn(blockRows.has(b.id) ? blockRows.list() : [b.id], cb.checked));
    row.querySelector('.block-tag').addEventListener('click', () => openBlockDialog(blockRows.take(b.id), row));
    row.addEventListener('dblclick', (e) => { if (!e.target.closest('input, button')) openBlockDialog(blockRows.take(b.id), row); });
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const r = row.getBoundingClientRect();
      openBlockMenu(blockRows.take(b.id), row, e.clientX || e.clientY ? [e.clientX, e.clientY] : [r.left + 24, r.bottom]); // context-menu key
    });
    list.appendChild(row);
    return { key: b.id, row, cb, name: b.name.toLowerCase() };
  }));
  document.querySelector('[data-toggle="blocks"]').hidden = !model.blocks.size;
  if (state.blocks && !model.blocks.size) toggle('blocks');
  refreshBlockList();
}

function refreshBlockList() {
  const filter = $('blockFilter').value.trim().toLowerCase();
  for (const { key, row, cb, name } of blockRows.rows) {
    const on = !state.blockOff.has(key), set = blockSetting(key), tag = row.querySelector('.block-tag');
    cb.checked = on;
    row.hidden = !name.includes(filter);
    row.classList.toggle('off', !on);
    row.classList.toggle('inherited-off', on && !blockReachable(key));
    const magic = blockMagic(key);
    tag.textContent = magic ? 'magic' : set;
    tag.classList.toggle('set', !!magic || set !== 'default');
    tag.title = `${magic ? `Magic block: ${magic.name}` : SUB_SETTINGS.find(([id]) => id === set)[1]}. Click to change.`;
  }
  blockRows.keepShown();
}

async function setBlocksOn(ids, on) {
  for (const id of ids) { if (on) state.blockOff.delete(id); else state.blockOff.add(id); }
  // Instances of a hidden block leave the selection; copies inside other blocks need a rebuild.
  const nested = ids.some((id) => model.blocks.get(id).parents.length);
  state.sel.ids = state.sel.ids.filter((i) => !objectOff(i));
  if (nested) await rebuildModel(); else pushObjectFlags();
  showInspector();
  refreshBlockList();
  renderFileInfo();
  saveViewState();
}

// Select these blocks' rows, showing them all if the filter leaves any out.
function revealBlocks(ids) {
  const rows = blockRows.rows.filter((r) => ids.includes(r.key));
  if (rows.some((r) => r.row.hidden)) { $('blockFilter').value = ''; refreshBlockList(); }
  blockRows.set(ids);
  if (ids.length === 1 && rows[0]) flashRow(rows[0].row);
  return rows[0]?.row;
}

// Right-click menu for the selected block rows.
function openBlockMenu(ids, row, at) {
  const instances = ids.flatMap((id) => model.blocks.get(id).tops).filter((i) => !objectOff(i) && layerEffective(model.objects[i].layer));
  const subs = subBlocks(ids);
  showMenu(ids.length > 1 ? `${ids.length} blocks` : model.blocks.get(ids[0]).name, [
    { label: 'Select instances', n: instances.length, run: () => selectObjects(instances) },
    subs.length && { label: 'Select sub-blocks', n: subs.length, run: () => revealBlocks([...ids, ...subs]) },
    '-',
    { label: 'Block settings…', run: () => openBlockDialog(ids, row) },
  ].filter(Boolean), at);
}

// The window for these blocks' magic block and sub-element setting.
let blockDialogIds = [];
function openBlockDialog(ids, anchor) {
  blockDialogIds = ids;
  syncBlockDialog();
  placePopover($('blockDialog'), anchor, 'blocksPanel');
}

function syncBlockDialog() {
  const ids = blockDialogIds, one = ids.length === 1 ? model.blocks.get(ids[0]) : null;
  const values = new Set(ids.map(blockSetting)), value = values.size === 1 ? [...values][0] : null, subs = subBlocks(ids);
  $('blockTitle').textContent = $('blockTitle').title = one ? one.name : `${ids.length} blocks`;
  const magics = new Set(ids.map((id) => blockMagic(id)?.id || 'none')), magic = magics.size === 1 ? [...magics][0] : null, anyMagic = ids.some(blockMagic);
  $('blockMagic').innerHTML = (magic ? '' : '<option value="" selected disabled>Mixed</option>') +
    [['none', 'None'], ...MAGIC_BLOCKS.map((b) => [b.id, b.name])].map(([id, label]) => `<option value="${id}"${id === magic ? ' selected' : ''}>${label}</option>`).join('');
  $('blockMagicHint').textContent = !anyMagic ? '' : `Replaces every instance, sized to the height of the block.${ids.some((id) => blockMagic(id) && model.blocks.get(id).parents.length) ? ' In a saved copy, instances inside other blocks stay as they are, as block definitions aren’t changed.' : ''}`;
  $('blockSub').disabled = anyMagic;
  $('blockSub').innerHTML = (value ? '' : '<option value="" selected disabled>Mixed</option>') +
    SUB_SETTINGS.map(([id, label]) => `<option value="${id}"${id === value ? ' selected' : ''}>${label}</option>`).join('');
  $('blockHint').textContent = anyMagic ? 'A magic block’s colours and materials come from its own layers.' : value ? SUB_SETTINGS.find(([id]) => id === value)[2] : 'These blocks have different settings.';
  const apply = $('blockApplySubs');
  apply.textContent = subs.length ? `Apply setting to sub-blocks (${subs.length})` : 'Apply setting to sub-blocks';
  apply.disabled = !subs.length || !value || anyMagic;
  apply.title = !subs.length ? 'No sub-blocks inside' : anyMagic ? 'Doesn’t apply to a magic block' : !value ? 'Choose one setting first' : '';
  $('blockSubsHint').textContent = subs.length && !anyMagic ?'The setting doesn’t change sub-blocks until applied to them, and applying it changes them everywhere they are used.' : '';
  const links = (items, heading) => (items.length ? `${heading}: ${items.slice(0, 6).join(', ')}${items.length > 6 ? ` and ${items.length - 6} more` : ''}` : '');
  const layers = [...new Set(ids.flatMap((id) => { const m = blockMagic(id); return m ? m.parts.map((p) => model.magicLayers[p.layer]) : model.blocks.get(id).layers; }))];
  $('blockLayers').innerHTML = links(layers.map((l) => `<button class="link" data-layer="${l}">${escapeHtml(model.layers[l].fullPath)}</button>`), 'Sub-element layers');
  $('blockParents').innerHTML = one ? links(topParents(one.id).map(blockLink), `Top-level parent block${topParents(one.id).length > 1 ? 's' : ''}`) : '';
}

async function setBlockSetting(ids, value, label) {
  recordUndo(label);
  for (const id of ids) { if (value === 'default') delete state.blockSub[id]; else state.blockSub[id] = value; }
  await rebuildModel();
  saveEdits();
  afterBlockChange();
}

async function setBlockMagic(ids, value, label) {
  recordUndo(label);
  for (const id of ids) { if (value === 'none') delete state.blockMagic[id]; else state.blockMagic[id] = { id: value }; }
  await rebuildModel();
  saveEdits();
  buildLayerTree();
  afterBlockChange();
}

function afterBlockChange() {
  refreshBlockList();
  if (!$('blockDialog').hidden) syncBlockDialog();
  if (state.sel.ids.length) showInspector();
  renderFileInfo();
}

function bindBlocksPanel() {
  blockRows.bind($('blockList'));
  $('blockFilter').addEventListener('input', refreshBlockList);
  $('layerFilter').addEventListener('input', () => { buildLayerTree.refresh?.(); layerRows.keepShown(); });
  $('blockList').addEventListener('scroll', closeLayerMenu);
  $('blocksClose').addEventListener('click', () => state.blocks && toggle('blocks'));
  $('blocksHelp').addEventListener('click', showBlocksHelp);
  const close = () => { $('blockDialog').hidden = true; };
  $('blockClose').addEventListener('click', close);
  $('blockDone').addEventListener('click', close);
  $('blockMagic').addEventListener('change', (e) => {
    const n = blockDialogIds.length;
    setBlockMagic(blockDialogIds, e.target.value, `Change magic block (${n > 1 ? `${n} blocks` : model.blocks.get(blockDialogIds[0]).name})`);
  });
  $('blockSub').addEventListener('change', (e) => {
    const n = blockDialogIds.length;
    setBlockSetting(blockDialogIds, e.target.value, `Change sub-element setting (${n > 1 ? `${n} blocks` : model.blocks.get(blockDialogIds[0]).name})`);
  });
  $('blockApplySubs').addEventListener('click', () => {
    const subs = subBlocks(blockDialogIds);
    setBlockSetting(subs, blockSetting(blockDialogIds[0]), `Apply sub-element setting to ${subs.length} sub-block${subs.length > 1 ? 's' : ''}`);
  });
  $('blockDialog').addEventListener('click', (e) => {
    const block = e.target.closest('[data-block]'), layer = e.target.closest('[data-layer]');
    if (block) openBlockDialog([block.dataset.block], revealBlocks([block.dataset.block]));
    if (layer) {
      if (!state.layers) toggle('layers');
      buildLayerTree.reveal(+layer.dataset.layer);
    }
  });
}

function bindLayerMenu() {
  const menu = $('layerMenu');
  window.addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target)) closeLayerMenu(); }, true);
  window.addEventListener('blur', closeLayerMenu);
  window.addEventListener('resize', closeLayerMenu);
  $('layerTree').addEventListener('scroll', closeLayerMenu);
  menu.addEventListener('keydown', (e) => {
    const bs = [...menu.querySelectorAll('button:not(:disabled)')], at = bs.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.stopPropagation(); closeLayerMenu(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); bs[(at + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length]?.focus(); }
  });
}

// ---------------------------------------------------------------------------------------------
// Changes made in the viewer
//
// state.layerColor: layer id -> display colour (sRGB 0..1), used in Shaded view.
// state.layerMat: layer id -> { rgb }, the layer's colour as set in the viewer, used in Rendered
//   view; it comes before the colour of its energy, magic or file material (see layerLook).
// state.layerSpecial: layer id -> magic material (materials.js id, 0 = always off), as chosen
//   in the viewer; layers not listed are Auto (matched by name).
// state.layerEnergy: layer id -> energy material (energymaterials.js id), as chosen in the viewer;
//   layers not listed are Auto (from the file's layer user text, else their magic material, else
//   the default).
// They follow Rhino's rules: they change only objects whose colour or material comes from that
// layer. state.objEdits: object key -> changed attributes ({ cs, oc, ms, mi, layer }, see resolveLook
// in extract.js). state.blockSub: block definition id -> its sub-element setting (see Blocks).
// state.blockMagic: block definition id -> its magic block, { id } (see magicblocks.js).
// Everything is remembered in this browser per model, and can be written into a
// copy of the .3dm.

const rgbHex = (rgb) => '#' + rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const NO_EDITS = () => ({ layerMat: {}, layerColor: {}, layerSpecial: {}, layerEnergy: {}, objEdits: {}, blockSub: {}, blockMagic: {} });
Object.assign(state, NO_EDITS());

// Swatches and dialogs show materials in Rendered view and display colours otherwise.
const showsMaterial = () => state.mode === 1;

// The material set in the viewer on a layer, or null.
function layerMaterialFor(i) {
  const l = model && model.layers[i];
  return (l && state.layerMat[l.id]) || null;
}

// A layer's display colour (as set in the viewer, else from the file).
function layerDisplayRgb(i) {
  const l = model.layers[i];
  return state.layerColor[l.id] || l.rgb;
}

// A layer's magic material: { id (0 = none), auto (not chosen in the viewer), match (the
// automatic match, see matchLayer in materials.js) }.
function layerSpecialInfo(i) {
  const l = model.layers[i], match = l ? matchLayer(model.layers, i) : null;
  const set = l ? state.layerSpecial[l.id] : undefined;
  return set === undefined ? { id: match?.id || 0, auto: true, match } : { id: set, auto: false, match };
}
const layerSpecialId = (i) => layerSpecialInfo(i).id;

// A layer's energy material (what its surfaces are made of, for heat and light: energymaterials.js):
// { id, auto (not chosen in the viewer), from: 'set', 'file' (the layer's EnergyMaterial user text,
// as this viewer's .3dm copies write it), 'magic' (its magic material's own, whether or not magic
// materials are shown) or 'default', magic (the magic material id) }. layerEnergy gives the material
// itself, for the calculations; objectEnergy an object's (see there).
function layerEnergyInfo(i) {
  const l = model.layers[i], set = l ? state.layerEnergy[l.id] : undefined, magic = l ? layerSpecialId(i) : 0;
  if (set !== undefined) return { id: set, auto: false, from: 'set', magic };
  if (l && isEnergyMaterial(l.energyMaterial)) return { id: l.energyMaterial, auto: true, from: 'file', magic };
  return MAGIC_ENERGY[magic] ? { id: MAGIC_ENERGY[magic], auto: true, from: 'magic', magic } : { id: ENERGY_DEFAULT, auto: true, from: 'default', magic };
}
const layerEnergy = (i) => energyMaterial(layerEnergyInfo(i).id);
// An object's energy material: that of the layer its material comes from (its own layer's, or the
// enclosing block instance's for "by parent"), else, when it has a material of its own, its own layer's.
function objectEnergy(o) {
  const L = o.look && o.look.mLayer >= 0 ? o.look.mLayer : o.layer;
  return model.layers[L] ? layerEnergy(L) : null;
}

// A layer's look in Rendered view, for the renderer, its swatch and the layer window. The colour is
// the first of: the colour set in the viewer; the energy material's, when one is chosen (in the
// viewer, or in the file's user text); the magic material's own energy material's (when magic
// materials are shown); the file's render material's; the plain model off-white (Rhino's default
// material). A magic material's effect varies around it. Opacity: a chosen energy material's, else
// opaque under a magic material (its effect draws glass and water), else the file material's.
// Gloss: that of the energy material whose colour is used, else matte.
// special: the magic material shown (0 when the Magic button is off). override: the colour set in
// the viewer, or null. from: where the colour comes from (see lookSource).
function layerLook(i, specials = state.specials) {
  const l = model.layers[i], override = layerMaterialFor(i)?.rgb || null, special = specials ? layerSpecialId(i) : 0;
  const info = layerEnergyInfo(i), chosen = info.from === 'set' || info.from === 'file' ? energyMaterial(info.id) : null;
  const magic = !chosen && special && MAGIC_ENERGY[special] ? energyMaterial(MAGIC_ENERGY[special]) : null;
  const shown = chosen || magic, fileMat = l.material >= 0 && model.materials[l.material];
  return {
    rgb: override || shown?.render.rgb || l.materialRgb,
    alpha: chosen ? chosen.render.opacity : special ? 1 : l.materialAlpha,
    gloss: shown ? shown.render.gloss : 0,
    special,
    override,
    from: override ? { kind: 'set' } : chosen ? { kind: 'energy', energy: chosen, file: info.from === 'file' }
      : magic ? { kind: 'magic', energy: magic, special } : fileMat ? { kind: 'file', name: l.materialName } : { kind: 'default' },
  };
}

// Where a layer's colour comes from, in words: short for the colour button, long for its tooltip
// and the inspector. look: from layerLook, or null for the display colour (Shaded view) of layer i.
function lookSource(look, i) {
  if (!look) return state.layerColor[model.layers[i].id] ? { short: 'Set by user', long: 'Display colour set by the user' }
    : { short: 'From the file', long: 'The layer’s display colour in the file' };
  const f = look.from;
  if (f.kind === 'set') return { short: 'Set by user', long: 'Colour set by the user' };
  if (f.kind === 'energy') return { short: 'From energy material', long: `From the energy material, ${f.energy.name}${f.file ? ', set in the file' : ''}` };
  if (f.kind === 'magic') return { short: 'From magic material', long: `From the ${SPECIAL[f.special].name} magic material’s energy material, ${f.energy.name}` };
  if (f.kind === 'file') return { short: 'From the file', long: f.name ? `From the file’s material “${f.name}”` : 'From the file’s material' };
  return { short: 'Default', long: 'No material in the file: the plain model colour' };
}

// Swatch background for a layer's material: two tones when the magic material varies.
function lookBackground(look) {
  const tones = look.special && SPECIAL[look.special].tones;
  if (!tones) return rgbHex(look.rgb);
  const [a, b] = tones.map((k) => rgbHex(look.rgb.map((v, n) => v * k[n])));
  return `linear-gradient(135deg, ${b} 50%, ${a} 50%)`;
}

// How a layer's magic material was decided, in words.
function specialReason(info) {
  if (!info.auto) return info.id ? 'Chosen in this viewer.' : 'Turned off in this viewer.';
  const m = info.match;
  if (!m) return 'No match: the layer name and its material name don’t match any magic material.';
  const where = { name: 'the layer name', parent: 'the parent layer', material: 'the layer’s material' }[m.from];
  return `Matched on ${where} “${m.text}”.`;
}

// An object's colour and material as shown, including layer settings made in the viewer.
// look: from resolveLook (extract.js).
function shownRgb(look) {
  return (look.cLayer >= 0 && state.layerColor[model.layers[look.cLayer]?.id]) || (look.cMatLayer >= 0 && layerMaterialFor(look.cMatLayer)?.rgb) || look.rgb;
}
function shownMaterialRgb(look) {
  return look.mLayer >= 0 ? layerLook(look.mLayer).rgb : look.mat.rgb;
}

const editsKey = () => model && `3dm-viewer:edits:${model.name}:${model.size}`;
const oldMaterialsKey = () => model && `3dm-viewer:materials:${model.name}:${model.size}`;
// Layers whose material or magic material was set in the viewer.
const editedMaterialLayers = () => new Set([...Object.keys(state.layerMat), ...Object.keys(state.layerSpecial)]);
const editCount = () => ({ mat: editedMaterialLayers().size, col: Object.keys(state.layerColor).length, energy: Object.keys(state.layerEnergy).length,
  obj: Object.keys(state.objEdits).length, blocks: Object.keys(state.blockSub).length, magic: Object.keys(state.blockMagic).length });

// Where a model's changes and view are kept: in its project when it has one (so they go with the project into a
// zip), otherwise in this browser under the file's name and size. kind: 'edits' or 'view'.
function readStored(kind) {
  if (model?.projectId) return model.stored?.[kind] ?? null;
  try { return JSON.parse(localStorage.getItem(kind === 'edits' ? editsKey() : viewKey()) || 'null'); } catch (e) { return null; }
}
function writeStored(kind, value) {
  if (model?.projectId) {
    model.stored = { ...model.stored, [kind]: value };
    queueStore(model.projectId, model.stored); // autosaved as it changes
    return;
  }
  const key = kind === 'edits' ? editsKey() : viewKey();
  if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value));
}
let storePending = null, storeTimer = 0;
function queueStore(projectId, stored) {
  if (storePending && storePending.projectId !== projectId) flushStore(); // another project's save is written, not dropped
  storePending = { projectId, stored };
  clearTimeout(storeTimer);
  storeTimer = setTimeout(flushStore, 300);
}
// Writes the save that is waiting, if any. Resolves once it is written.
function flushStore() {
  clearTimeout(storeTimer);
  const p = storePending;
  storePending = null;
  return p && !clearingData ? Recent.saveState(p.projectId, p.stored) : Promise.resolve();
}
addEventListener('pagehide', flushStore);

function saveEdits() {
  if (!model) return;
  const n = editCount(), north = state.sun.north;
  try {
    if (!model.projectId) localStorage.removeItem(oldMaterialsKey());
    if (n.mat + n.col + n.energy + n.obj + n.blocks + n.magic || north !== fileNorth()) {
      const { layerMat, layerColor, layerSpecial, layerEnergy, objEdits, blockSub, blockMagic } = state;
      writeStored('edits', { layerMat, layerColor, layerSpecial, layerEnergy, objEdits, blockSub, blockMagic, north });
    } else writeStored('edits', null);
  } catch (e) { /* storage unavailable: changes last for this session only */ }
}

// Push layer colours and materials to the renderer (no rebuild needed).
function applyLayerMaterials(save = true) {
  if (!model) return;
  bumpModel('appearance');
  model.specialOf = layerSpecialId;
  // Each layer's look, worked out once here (every layer change comes through here).
  const looks = model.layers.map((_, i) => layerLook(i));
  renderer.setMaterialRules(state.specials, (i) => looks[i] || null,
    (i) => (model.layers[i] && state.layerColor[model.layers[i].id]) || null, layerSpecialId);
  buildSurfaceTable();
  buildLayerTree.refresh?.();
  renderFileInfo();
  if (save) saveEdits();
  redraw();
}

// What each object is made of, for the radiant temperature (utci.js's surfaceResponse of its energy
// material, objectEnergy): typed arrays by object index, rho, tau, tauLong, eps, a and b, and mat
// (the material's index in ENERGY_MATERIALS), with byMat each material's response; ver changes
// with it. The renderer gets each object's tau for its sun test, which lets light through glass and
// tree canopies.
let surfaceTable = null;
const responseOf = new Map(), materialIndex = new Map(ENERGY_MATERIALS.map((x, i) => [x.id, i]));
function surfaceResponseOf(m) {
  if (!responseOf.has(m.id)) responseOf.set(m.id, surfaceResponse(m));
  return responseOf.get(m.id);
}
function buildSurfaceTable() {
  const n = model.objects.length, T = { ver: (surfaceTable?.ver || 0) + 1, mat: new Int16Array(n).fill(-1) };
  for (const k of ['rho', 'tau', 'tauLong', 'eps', 'a', 'b']) T[k] = new Float32Array(n);
  model.objects.forEach((o, i) => {
    const m = objectEnergy(o);
    if (!m) return;
    const r = surfaceResponseOf(m);
    T.rho[i] = r.rho; T.tau[i] = r.tau; T.tauLong[i] = r.tauLong; T.eps[i] = r.eps; T.a[i] = r.a; T.b[i] = r.b;
    T.mat[i] = materialIndex.get(m.id);
  });
  T.byMat = ENERGY_MATERIALS.map(surfaceResponseOf);
  // seeVer changes with which objects let light through, on which what is seen behind them depends.
  const was = surfaceTable, same = was?.tau.length === n && was.tau.every((t, i) => t > 0 === T.tau[i] > 0);
  T.seeVer = (was?.seeVer || 0) + (same ? 0 : 1);
  surfaceTable = T;
  renderer.setObjectTransmittance(T.tau);
}

// Pictures embedded in the model, shown on their surfaces. Each image is decoded once (with its
// smaller copies, for distant views) and kept with its picture.
const pictureMips = new WeakMap();
function mipsOf(picture) {
  if (!pictureMips.has(picture)) pictureMips.set(picture, (async () => {
    const bytes = Uint8Array.from(atob(picture.data), (c) => c.charCodeAt(0));
    let img = await createImageBitmap(new Blob([bytes]));
    const max = renderer.device.limits.maxTextureDimension2D, k = Math.min(1, max / Math.max(img.width, img.height));
    if (k < 1) img = await createImageBitmap(img, { resizeWidth: Math.floor(img.width * k), resizeHeight: Math.floor(img.height * k), resizeQuality: 'high' });
    const mips = [img];
    for (let w = img.width, h = img.height; w > 1 || h > 1;) {
      w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
      mips.push(await createImageBitmap(img, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }));
    }
    return mips;
  })());
  return pictureMips.get(picture);
}

async function syncPictures() {
  const ver = (syncPictures.ver = (syncPictures.ver || 0) + 1), list = [];
  for (const s of model ? pictureSurfaces(model) : []) {
    try { list.push({ ...s, mips: await mipsOf(s.picture) }); } catch (e) { console.warn(`The picture ${s.picture.name} could not be shown`, e); }
  }
  if (ver !== syncPictures.ver) return; // a newer call has started
  renderer.setPictures(list);
  for (const p of renderer.pictures) p.visible = p.layer < 0 || p.layer >= layerOn.length || layerEffective(p.layer);
  redraw();
}

// Rebuild the GPU batches after objects' attributes change.
async function rebuildModel() {
  const slow = model.stats.triangles > 400000;
  if (slow) { showBusy('Updating the model', 0.5); await new Promise((r) => setTimeout(r, 20)); }
  try {
    renderer.setModel(buildBatches(model));
    bumpModel('objects');
    syncPictures();
  } finally {
    if (slow) hideBusy();
  }
  applyLayerVisibility();
  applyLayerMaterials(false);
  pushObjectFlags();
  await settleMagicGround();
}

function pushMagicBatches() {
  renderer.setModel(buildBatches(model));
  bumpModel('objects');
  syncPictures();
  applyLayerVisibility(false);
  applyLayerMaterials(false);
  pushObjectFlags();
}

// Rebuild if a build placed magic blocks whose ground isn't known yet. Their source blocks are gone
// from the batches by then, and magic blocks are left out of the look down, so neither is taken for
// ground. Resolves once they stand on it.
async function settleMagicGround() {
  if (!model.magicMissing) return;
  await lookForMagicGround([...model.magicPoints].filter(([key]) => !model.magicGround.has(key)));
  pushMagicBatches();
}

// Finds the ground under [key, point] entries and records it. Returns whether any of it moved. Where the
// GPU rejected the work, what was found before stays.
async function lookForMagicGround(entries) {
  if (!entries.length) return false;
  const u = 1 / model.metresPerUnit, bottom = Math.min(...renderer.batches.map((b) => b.min[2])) - u;
  const found = await renderer.groundBelowMany(entries.map(([, p]) => p), bottom, 0.05 * u, (b) => model.layers[b.layer]?.magic);
  let moved = false;
  entries.forEach(([key], i) => {
    const was = model.magicGround.get(key), z = found[i];
    if (z === undefined) return;
    if (was === undefined || (was == null) !== (z == null) || Math.abs(was - z) > 0.01 * u) moved = true;
    model.magicGround.set(key, z);
  });
  return moved;
}

// What is visible decides what is ground, so look again when that may have changed, and rebuild only
// if a magic block has to move.
let groundTimer = 0;
function recheckMagicGround() {
  if (!model?.magicPoints?.size) return;
  clearTimeout(groundTimer);
  groundTimer = setTimeout(async () => {
    const seen = model;
    if (seen?.magicPoints?.size && await lookForMagicGround([...seen.magicPoints]) && seen === model) pushMagicBatches();
  }, 200);
}

// Put the objects back as they are in the file, then apply attribute changes (object id ->
// changed attributes). Sets state.objEdits. The batches need rebuilding afterwards.
function applyObjectEdits(objEdits = {}) {
  for (const o of model.objects) o.ai = { ...o.ai0 };
  state.objEdits = {};
  for (const [id, d] of Object.entries(objEdits)) {
    const i = model.objectIndex.get(id);
    if (i == null) continue;
    Object.assign(model.objects[i].ai, d);
    state.objEdits[id] = { ...d };
  }
}

// ---------------------------------------------------------------------------------------------
// Model versions, for analyses. An analysis keeps the key of what its results were worked out
// from and compares it with modelKey(...) (see checkAnalysis), so a change made anywhere reaches
// every analysis without each one listing the ways the model can change.
//
//   objects:    which objects there are, where they are and their layers: any rebuild of the batches
//               (object edits, blocks, magic blocks, undo, Revert) and the hidden objects and blocks.
//   appearance: layer and object colours and materials.
//   visibility: which layers are on.
//   site:       the location and north angle.
// objects and appearance are counters that go up on any change, so undoing back to where results
// were made also marks them out of date: a needless run, never a missed change. visibility and
// site are their own values.

const modelVersion = { objects: 0, appearance: 0 };
const bumpModel = (part) => { modelVersion[part]++; };
const MODEL_PARTS = {
  objects: () => modelVersion.objects,
  appearance: () => modelVersion.appearance,
  visibility: () => layerOn.map(Number).join(''),
  site: () => { const S = state.sun; return [S.lat, S.lon, S.utcOffset, S.north].join(); },
};
const modelKey = (...parts) => parts.map((p) => MODEL_PARTS[p]()).join('|');

// Each frame, for an analysis with results: whether they still match their settings (key, from
// modelKey and the analysis's own settings, or null for nothing to work out), and if not, a new
// run after a pause (so dragging a slider runs once) or, without auto, a note that the results
// are out of date. a holds the state: auto, stale, timer, and the keys of the results shown
// (doneKey), the run going on (runKey), one waiting (pendingKey) and one stopped (stoppedKey).
// run() starts a run; sync() shows a change of stale.
function checkAnalysis(a, key, run, sync) {
  // Settings changed and changed back: the results shown are up to date again.
  if (key && key === a.doneKey && a.stale && !a.runKey) { a.stale = false; sync(); }
  if (!key || key === a.doneKey || key === a.runKey || key === a.pendingKey) return;
  if (!a.auto || key === a.stoppedKey) {
    if (!a.stale) { a.stale = true; sync(); }
    return;
  }
  a.pendingKey = key;
  clearTimeout(a.timer);
  a.timer = setTimeout(run, 150);
}

// ---------------------------------------------------------------------------------------------
// Undo and redo, as in Rhino: changes to the model (layer colours, materials and magic materials,
// object colour and material sources and layers, the north angle, Revert) can be undone. View
// changes, hiding objects, turning layers on or off and the site location (a viewer setting, not
// part of the model) are not recorded. Each entry keeps the edit state from before the change;
// undoing swaps it with the current one. Not kept between sessions.

const history = { undo: [], redo: [], coalesce: null };
const UNDO_LIMIT = 100;
const editSnapshot = () => structuredClone({ layerMat: state.layerMat, layerColor: state.layerColor, layerSpecial: state.layerSpecial, layerEnergy: state.layerEnergy, objEdits: state.objEdits, blockSub: state.blockSub, blockMagic: state.blockMagic,
  north: state.sun.north });

// Call before a change. Repeated changes with the same key (dragging a slider or colour picker)
// make one entry, until endUndoGroup() (the control's change event, or the dialog closing).
function recordUndo(label, key = null) {
  if (key && history.coalesce === key) return;
  history.undo.push({ label, edits: editSnapshot() });
  if (history.undo.length > UNDO_LIMIT) history.undo.shift();
  history.redo = [];
  history.coalesce = key;
  syncUndoButtons();
}
function endUndoGroup() { history.coalesce = null; }
function clearHistory() { Object.assign(history, { undo: [], redo: [], coalesce: null }); syncUndoButtons(); }

function syncUndoButtons() {
  const u = history.undo.at(-1), r = history.redo.at(-1);
  $('btnUndo').disabled = !u;
  $('btnRedo').disabled = !r;
  $('btnUndo').title = u ? `Undo: ${u.label} (Ctrl+Z)` : 'Nothing to undo';
  $('btnRedo').title = r ? `Redo: ${r.label} (Ctrl+Y)` : 'Nothing to redo';
}

let historyBusy = false;
async function stepHistory(redo) {
  const [from, to] = redo ? [history.redo, history.undo] : [history.undo, history.redo];
  if (!model || historyBusy || !from.length) return;
  historyBusy = true;
  try {
    const entry = from.pop();
    to.push({ label: entry.label, edits: editSnapshot() });
    history.coalesce = null;
    await restoreEdits(entry.edits);
  } finally {
    historyBusy = false;
    syncUndoButtons();
  }
}

// Make the given edit state current, rebuilding only if objects or foliage normals change.
async function restoreEdits(e) {
  const magicChange = JSON.stringify(state.blockMagic) !== JSON.stringify(e.blockMagic);
  const objectsChange = magicChange || JSON.stringify(state.objEdits) !== JSON.stringify(e.objEdits) || JSON.stringify(state.blockSub) !== JSON.stringify(e.blockSub);
  const vegBefore = model.layers.map((_, i) => layerSpecialId(i) === MAT_VEGETATION).join();
  Object.assign(state, { layerMat: structuredClone(e.layerMat), layerColor: structuredClone(e.layerColor), layerSpecial: structuredClone(e.layerSpecial), layerEnergy: structuredClone(e.layerEnergy || {}), blockSub: structuredClone(e.blockSub), blockMagic: structuredClone(e.blockMagic) });
  const vegChange = vegBefore !== model.layers.map((_, i) => layerSpecialId(i) === MAT_VEGETATION).join();
  if (objectsChange) applyObjectEdits(e.objEdits);
  if (objectsChange || vegChange) await rebuildModel();
  if (magicChange) buildLayerTree();
  if (e.north !== undefined) setSun({ north: e.north });
  applyLayerMaterials();
  refreshMaterialDialog();
  afterBlockChange();
  pushObjectFlags();
}

// Restore the changes remembered for this model. Returns true if objects changed (the batches
// then need rebuilding).
function loadEdits() {
  let e = readStored('edits');
  if (!e && !model.projectId) try { const old = JSON.parse(localStorage.getItem(oldMaterialsKey()) || 'null'); if (old) e = { layerMat: old }; } catch (err) { /* none */ }
  e = e || {};
  const ids = new Set(model.layers.map((l) => l.id));
  const known = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => ids.has(k)));
  Object.assign(state, NO_EDITS(), { layerMat: known(e.layerMat), layerColor: known(e.layerColor), layerSpecial: known(e.layerSpecial),
    layerEnergy: Object.fromEntries(Object.entries(known(e.layerEnergy)).filter(([, v]) => isEnergyMaterial(v))) });
  for (const [id, m] of Object.entries(state.layerMat)) {
    // Older saves kept the type with the material: 0 (plain colour) meant no magic material.
    if (m.type !== undefined) {
      const t = Math.round(Math.abs(m.type));
      if (!(id in state.layerSpecial)) state.layerSpecial[id] = t;
      if (t === MAT_WATER) delete m.rgb;
    }
    // Gloss and transparency were once set in the viewer too: only the colour is kept.
    if (Array.isArray(m.rgb)) state.layerMat[id] = { rgb: m.rgb }; else delete state.layerMat[id];
  }
  for (const [id, set] of Object.entries(e.blockSub || {})) if (model.blocks.has(id) && SUB_SOURCES[set]) state.blockSub[id] = set;
  for (const [id, set] of Object.entries(e.blockMagic || {})) if (model.blocks.has(id) && MAGIC_BY_ID[set?.id]) state.blockMagic[id] = set;
  Object.assign(model, { specialOf: layerSpecialId, subSetting: (id) => state.blockSub[id], blockShown: (id) => !state.blockOff.has(id), magicOf: blockMagic });
  // Older saves numbered the material source "by parent" 2; Rhino's number for it is 3.
  for (const d of Object.values(e.objEdits || {})) {
    if (d.ms === 2) d.ms = 3;
    // A move to a layer this file doesn't have (or one made for magic blocks) is dropped.
    if (d.layer !== undefined && !(Number.isInteger(d.layer) && model.layers[d.layer] && !model.layers[d.layer].magic)) delete d.layer;
  }
  applyObjectEdits(e.objEdits);
  model.savedNorth = Number.isFinite(e.north) && Math.abs(e.north) <= 360 ? e.north : null;
  const n = editCount(), parts = [];
  if (n.col) parts.push(`colours on ${n.col} layer${n.col > 1 ? 's' : ''}`);
  if (n.mat) parts.push(`materials on ${n.mat} layer${n.mat > 1 ? 's' : ''}`);
  if (n.energy) parts.push(`energy materials on ${n.energy} layer${n.energy > 1 ? 's' : ''}`);
  if (n.obj) parts.push(`${n.obj.toLocaleString()} object${n.obj > 1 ? 's' : ''} changed`);
  if (n.blocks) parts.push(`sub-element settings on ${n.blocks.toLocaleString()} block${n.blocks > 1 ? 's' : ''}`);
  if (n.magic) parts.push(`magic blocks on ${n.magic.toLocaleString()} block${n.magic > 1 ? 's' : ''}`);
  if (model.savedNorth != null && model.savedNorth !== fileNorth()) parts.push('the north angle');
  model.restored = parts;
  return n.obj > 0 || n.blocks > 0 || n.magic > 0 || Object.keys(state.layerSpecial).length > 0;
}

// Layer visibility, hidden objects and the cameras are the state of looking at a model rather than
// changes to it: remembered in this browser per model, but not undoable or written to a copy.
// The cameras are saved as the page goes away or another model opens.
const viewKey = () => `3dm-viewer:view:${model.name}:${model.size}`;

function loadViewState() {
  return readStored('view') || {};
}

// Positions in a saved view (the cameras, the people) are measured from the origin the model had when
// it was saved: saved.origin, or, saved before that was kept, the middle of the first file's bounding
// box (model.boxOrigin), which the origin then always was. Moved to the model's origin now.
function moveSavedView(saved) {
  const from = Array.isArray(saved.origin) && saved.origin.length === 3 && saved.origin.every(Number.isFinite) ? saved.origin : model.boxOrigin;
  if (!from) return saved;
  const d = V3.sub(from, model.origin);
  if (!d.some((v) => v)) return saved;
  const move = (p) => (Array.isArray(p) && p.length === 3 ? V3.add(p, d) : p);
  if (saved.camera) saved.camera.target = move(saved.camera.target);
  for (const c of Object.values(saved.cams || {})) if (c) c.target = move(c.target);
  for (const p of saved.people || []) if (p) p.at = move(p.at);
  if (saved.person) saved.person.at = move(saved.person.at);
  return saved;
}

function saveViewState() {
  if (!model?.viewReady || clearingData) return; // not until what was saved has been restored
  const layers = {};
  model.layers.forEach((l, i) => { if (layerOn[i] !== l.visible) layers[l.id] = layerOn[i]; });
  const now = walkFrom || camera.snapshot(); // walking saves the camera it will go back to
  try {
    writeStored('view', { origin: model.origin, layers, hidden: [...state.hidden].map((i) => model.objects[i].id), blocks: [...state.blockOff], streamlines: { on: state.streamlines.on, off: [...state.streamlines.off], reversed: [...state.streamlines.reversed] }, maps: { on: state.maps.on, off: [...state.maps.off], picked: state.maps.picked, z: state.maps.z }, view: viewNow, cams: viewCams, camera: now, sun: { doy: state.sun.doy, hour: state.sun.hour }, weather: { on: state.weatherOn, ...state.view }, people: state.people.map((p) => ({ at: p.at, facing: p.facing, posture: p.posture })) });
  } catch (e) { /* storage unavailable: lasts for this session only */ }
}

function restoreLayersAndHidden(saved) {
  layerOn = model.layers.map((l) => (typeof saved.layers?.[l.id] === 'boolean' ? saved.layers[l.id] : l.visible));
  for (const id of saved.hidden || []) {
    const i = model.objectIndex.get(id);
    if (i != null) state.hidden.add(i);
  }
  for (const id of saved.blocks || []) if (model.blocks.has(id)) state.blockOff.add(id);
  state.streamlines.on = saved.streamlines?.on !== false;
  state.streamlines.off = new Set(saved.streamlines?.off || []);
  state.streamlines.reversed = new Set(saved.streamlines?.reversed || []);
  Object.assign(state.maps, { on: saved.maps?.on !== false, off: new Set(saved.maps?.off || []), picked: saved.maps?.picked || {}, z: Number.isFinite(saved.maps?.z) ? Math.min(MAP_Z_MAX, Math.max(MAP_Z_MIN, saved.maps.z)) : 0 });
  pushObjectFlags();
  syncHiddenButton();
  if (state.hidden.size) model.restored.push(`${state.hidden.size.toLocaleString()} object${state.hidden.size > 1 ? 's' : ''} hidden`);
  if (layerOn.some((on, i) => on !== model.layers[i].visible)) model.restored.push('layer visibility');
  if (state.blockOff.size) model.restored.push('block visibility');
}

function restoreCameras(saved) {
  const finite = (...v) => v.every(Number.isFinite);
  const valid = (c) => c && Array.isArray(c.target) && c.target.length === 3 && finite(...c.target, c.yaw, c.pitch) && c.distance > 0 && c.fov > 0 && c.fov < Math.PI && typeof c.ortho === 'boolean';
  if (!valid(saved.camera)) return;
  // Saved before Elevation replaced Front and Right, and when a parallel view could be tilted into
  // a free view: those come back as Elevation, and as Perspective.
  const cams = { ...saved.cams }, wasFlat = saved.view === 'front' || saved.view === 'right';
  cams.elevation ||= (wasFlat && cams[saved.view]) || cams.front || cams.right;
  viewCams = Object.fromEntries(Object.entries(cams).filter(([id, c]) => isCameraId(id) && valid(c)));
  const view = wasFlat ? 'elevation' : saved.view;
  if (isCameraId(view)) { viewNow = view; camera.restore(saved.camera); }
  else if (viewCams.perspective) camera.restore(viewCams.perspective);
  syncToolbar();
  redraw();
}


// The sun as it was left with this model. Without a location now (a weather file or custom location
// that did not come back, say), it stays off.
// The date and time, and the Weather widget's switch and View ticks. Saved before the Weather
// widget had them, the sun's on, path and sky come back as its Sun, Sun path and Sky ticks.
function restoreSun(saved) {
  const { on, doy, hour, path, sky } = saved.sun || {};
  if (doy >= 1 && doy <= 366 && hour >= 0 && hour <= 24) Object.assign(state.sun, { doy, hour });
  const w = saved.weather || (typeof on === 'boolean' ? { sun: on, path, sky } : null);
  if (w) {
    const tick = (x, d) => (typeof x === 'boolean' ? x : d);
    state.weatherOn = tick(w.on, true);
    Object.assign(state.view, { sun: tick(w.sun, true), sky: tick(w.sky, true), clouds: tick(w.clouds, true), haze: tick(w.haze, true), path: tick(w.path, false) });
  }
  syncDateWeather();
  redraw();
}

function reportRestored() {
  const parts = model.restored;
  if (parts.length) notice(`Restored your changes to this model: ${parts.join(', ')}. To undo them, click the file name (top left) and choose Revert changes.`, 'info');
}

// Layer colour / material dialog -------------------------------------------------------------

// The layer window edits one layer or several (the selected rows). Where the layers differ, a
// setting shows as mixed until it is changed, and a change sets only that one setting on each.
let matLayers = [], matKind = 'material', matMixed = {};
const matOpen = () => !$('matDialog').hidden && matLayers.length > 0;
const matWhat = () => (matLayers.length === 1 ? model.layers[matLayers[0]].name : `${matLayers.length} layers`);
// The value shared by every layer in the window, or undefined when they differ.
const matSame = (f) => { const v = new Set(matLayers.map(f)); return v.size === 1 ? [...v][0] : undefined; };

// Without an anchor the window stays where it is (a refresh after an undo, a mode change or a new
// selection).
function openMaterialDialog(layers, anchor) {
  const dlg = $('matDialog'), L = model.layers, one = layers.length === 1 ? L[layers[0]] : null;
  matLayers = layers;
  matKind = showsMaterial() ? 'material' : 'colour';
  const isMat = matKind === 'material', first = layers[0];
  $('matTitle').textContent = one ? one.name : `${layers.length} layers`;
  const names = layers.map((i) => L[i].name);
  $('matPath').textContent = one ? (one.fullPath.includes('::') ? one.fullPath : '')
    : names.slice(0, 4).join(', ') + (names.length > 4 ? ` and ${names.length - 4} more` : '');
  $('matTitle').title = one ? one.fullPath : names.join(', ');
  for (const id of ['matSpecialRow', 'matSpecialHint']) $(id).hidden = !isMat;
  const sel = $('matSpecial');
  sel.querySelector('option[value=""]')?.remove();
  if (isMat) {
    const special = matSame((i) => { const info = layerSpecialInfo(i); return info.auto ? 'auto' : String(info.id); });
    matMixed = {
      matSpecial: special === undefined,
      matColor: matSame((i) => rgbHex(layerLook(i).rgb)) === undefined,
    };
    if (matMixed.matSpecial) sel.insertAdjacentHTML('afterbegin', '<option value="" disabled>Mixed</option>');
    sel.value = special ?? '';
    const look = layerLook(first);
    $('matColor').value = rgbHex(look.rgb);
    $('matReset').hidden = !layers.some((i) => editedMaterialLayers().has(L[i].id) || state.layerEnergy[L[i].id]);
  } else {
    matMixed = { matColor: matSame((i) => rgbHex(layerDisplayRgb(i))) === undefined };
    $('matColor').value = rgbHex(layerDisplayRgb(first));
    $('matReset').hidden = !layers.some((i) => state.layerColor[L[i].id]);
  }
  syncMaterialDialog();
  // The energy material, in either view: Auto names what it gives when the layers agree.
  const esel = $('matEnergy'), energy = matSame((i) => state.layerEnergy[L[i].id] ?? 'auto'), autoTo = matSame((i) => layerEnergyInfo(i).id);
  matMixed.matEnergy = energy === undefined;
  esel.querySelector('option[value=""]')?.remove();
  esel.querySelector('option[value="auto"]').textContent = energy === 'auto' && autoTo ? `Auto (${energyMaterial(autoTo).name})` : 'Auto';
  if (matMixed.matEnergy) esel.insertAdjacentHTML('afterbegin', '<option value="" disabled>Mixed</option>');
  esel.value = energy ?? '';
  syncEnergyHint();
  if (anchor) placePopover(dlg, anchor, 'layersPanel');
}

// Where the energy material comes from, and what it does with sunlight and heat.
function syncEnergyHint() {
  const info = layerEnergyInfo(matLayers[0]), m = energyMaterial(info.id), n = matLayers.length;
  const same = matSame((i) => layerEnergyInfo(i).id) !== undefined;
  const why = matMixed.matEnergy ? 'These layers have different energy material settings.'
    : !info.auto ? (n > 1 ? `Chosen in this viewer, on all ${n}.` : 'Chosen in this viewer.')
    : !same ? 'Auto: each layer from its own magic material, else the default (Concrete, unfinished).'
    : info.from === 'magic' ? `Auto: from the ${SPECIAL[info.magic].name} magic material.`
    : `Auto: ${info.magic ? `the ${SPECIAL[info.magic].name} magic material has none, so` : 'no magic material, so'} the default: ${energyMaterial(ENERGY_DEFAULT).name}.`;
  const pct = (v) => `${Math.round(v * 100)}%`;
  const props = matMixed.matEnergy || !same ? '' : [`Reflects ${pct(m.solarReflectance)} of sunlight`, m.solarTransmittance ? `lets ${pct(m.solarTransmittance)} through` : null,
    `emissivity ${m.thermalEmissivity.toFixed(2)}`, `${m.density.toLocaleString()} kg/m³`, m.evaporative && (m.kind === 'vegetation' || m.kind === 'water') ? 'stays near air temperature (evaporates)' : null].filter(Boolean).join(' · ');
  $('matEnergyHint').textContent = why;
  $('matEnergyProps').textContent = props;
  $('matEnergyProps').hidden = !props;
}

// A new energy material for the layers in the window (an undo step). Its colour shows unless the
// user has set one, which stays.
function onEnergyEdit() {
  const L = model.layers, v = $('matEnergy').value;
  recordUndo(`Change energy material (${matWhat()})`);
  for (const i of matLayers) {
    if (v === 'auto') delete state.layerEnergy[L[i].id]; else state.layerEnergy[L[i].id] = v;
  }
  applyLayerMaterials();
  openMaterialDialog(matLayers);
  if (state.sel.ids.length) showInspector();
}
const refreshMaterialDialog = () => { if (matOpen()) openMaterialDialog(matLayers); };

// Show a window beside a side panel, level with the row it belongs to.
function placePopover(dlg, anchor, panel) {
  dlg.hidden = false;
  const r = anchor.getBoundingClientRect(), d = dlg.getBoundingClientRect(), side = $(panel).getBoundingClientRect();
  dlg.style.top = Math.max(12, Math.min(window.innerHeight - d.height - 12, r.top - 40)) + 'px';
  dlg.style.left = Math.max(12, (side.width ? side.left : r.left) - d.width - 10) + 'px';
}

// The right-hand panels share a column, whose width is set by dragging the left edge of any of them
// (double-click for the default). Remembered between sessions. Phones use the full window width.
const SIDE_WIDTH = 300, SIDE_EDGE = 6; // px; SIDE_EDGE: how close to the edge a drag can start
state.sideWidth = SIDE_WIDTH;
function setSideWidth(w) {
  state.sideWidth = Math.round(Math.max(SIDE_WIDTH, Math.min(w, window.innerWidth * 0.6)));
  document.querySelector('.side').style.setProperty('--side-width', state.sideWidth + 'px');
  // Windows beside the column move with it.
  for (const [dlg, panel] of [[$('matDialog'), $('layersPanel')], [$('blockDialog'), $('blocksPanel')]]) {
    if (!dlg.hidden && !panel.hidden) dlg.style.left = Math.max(12, panel.getBoundingClientRect().left - dlg.offsetWidth - 10) + 'px';
  }
}

function bindSideResize() {
  const side = document.querySelector('.side');
  const edgePanel = (e) => {
    const p = e.target.closest?.('.panel');
    return p && !window.matchMedia('(max-width: 720px)').matches && e.clientX - p.getBoundingClientRect().left <= SIDE_EDGE ? p : null;
  };
  let from = null;
  side.addEventListener('pointermove', (e) => {
    if (from) setSideWidth(from.width + from.x - e.clientX);
    else side.classList.toggle('at-edge', !!edgePanel(e));
  });
  side.addEventListener('pointerleave', () => { if (!from) side.classList.remove('at-edge'); });
  side.addEventListener('pointerdown', (e) => {
    const p = e.button === 0 && edgePanel(e);
    if (!p) return;
    e.preventDefault();
    e.stopPropagation();
    p.setPointerCapture(e.pointerId);
    from = { x: e.clientX, width: side.offsetWidth };
  }, true);
  const end = () => { if (from) { from = null; savePrefs(); } };
  side.addEventListener('pointerup', end);
  side.addEventListener('pointercancel', end);
  side.addEventListener('dblclick', (e) => { if (edgePanel(e)) { setSideWidth(SIDE_WIDTH); savePrefs(); } });
  if (prefs.sideWidth > SIDE_WIDTH) setSideWidth(prefs.sideWidth);
}

// Top-level objects on a layer whose colour (or material) does not come from the layer, so a
// layer setting does not change them.
function objectsNotFollowingLayer(i, kind) {
  return model.objects.flatMap((o, id) => (o.ai.layer === i && (kind === 'material' ? o.ai.ms === 1 : o.ai.cs === 1 || o.ai.cs === 2) ? [id] : []));
}

function syncMaterialDialog() {
  const isMat = matKind === 'material', L = model.layers, n = matLayers.length, one = n === 1;
  // "Set in this viewer" for all, some or none of the layers.
  const setHere = (has) => {
    const k = matLayers.filter((i) => has(L[i].id)).length;
    return k === n ? 'Set in this viewer.' : k ? `Set in this viewer on ${k} of ${n}.` : null;
  };
  const differ = matMixed.matColor ? ' The colours differ; picking one sets it on all of them.' : '';
  if (isMat) {
    const first = matLayers[0], info = layerSpecialInfo(first), name = info.id ? SPECIAL[info.id].name : '';
    const off = !state.specials && matLayers.some((i) => layerSpecialId(i)) ? ' Magic materials are off (Magic in the render mode menu).' : '';
    if (one) {
      // The magic material and why.
      $('matSpecialHint').textContent = (info.auto ? (info.id ? `Auto: ${name}. ` : '') : '') + specialReason(info) + off;
      $('matSource').textContent = 'Material: its look in Rendered view, and what it is made of.';
    } else {
      // With Auto, each layer has its own match.
      const ids = matLayers.map(layerSpecialId), names = [...new Set(ids.filter(Boolean).map((id) => SPECIAL[id].name))];
      const matched = ids.filter(Boolean).length;
      $('matSpecialHint').textContent = (matMixed.matSpecial ? 'These layers have different magic material settings.'
        : !info.auto ? (info.id ? `${name} on all ${n}, chosen in this viewer.` : 'Turned off in this viewer.')
        : !matched ? 'Auto: none of these layers match a magic material.'
        : `Auto: ${names.join(', ')} on ${matched === n ? `all ${n}` : `${matched} of ${n}`}.`) + off;
      $('matSource').textContent = 'Material: its look in Rendered view, and what it is made of.' + differ;
    }
  } else {
    $('matSource').textContent = 'Display colour, used in Shaded view. ' + (setHere((id) => state.layerColor[id]) || 'From the file.') + differ;
  }
  // The colour button: the colour and where it comes from; ↺ when it is set in the viewer.
  const sources = matLayers.map((i) => lookSource(isMat ? layerLook(i) : null, i)), src = sources[0];
  const srcSame = new Set(sources.map((x) => x.short)).size === 1, colours = [...new Set(matLayers.map((i) => rgbHex(isMat ? layerLook(i).rgb : layerDisplayRgb(i))))];
  $('matColorChip').style.background = colours.length > 1 ? `linear-gradient(135deg, ${colours[0]} 50%, ${colours[1]} 50%)` : colours[0];
  $('matColorFrom').textContent = colours.length > 1 ? (srcSame ? `Mixed · ${src.short.toLowerCase()}` : 'Mixed') : srcSame ? src.short : 'Mixed sources';
  const tones = isMat && matLayers.some((i) => { const s = layerLook(i).special; return s && SPECIAL[s].tones; });
  $('matColorLabel').textContent = tones ? 'Base colour' : 'Colour';
  const tonesNote = tones ? ' A magic material varies around this colour; any colour keeps the variation.' : '';
  $('matColorPick').title = (one || srcSame ? src.long + '.' : 'The colours come from different places.') + ' Click to set a colour.' + tonesNote;
  $('matColorReset').hidden = !matLayers.some((i) => (isMat ? state.layerMat[L[i].id] : state.layerColor[L[i].id]));
  $('matColorReset').title = isMat ? 'Reset: use the colour of the energy, magic or file material' : 'Reset: use the layer’s colour in the file';
  const own = matLayers.flatMap((i) => objectsNotFollowingLayer(i, matKind));
  const what = isMat ? 'material' : 'colour', many = own.length > 1;
  $('matOwn').innerHTML = own.length
    ? `${own.length.toLocaleString()} object${many ? 's' : ''} on ${one ? 'this layer' : 'these layers'} ${many ? 'have their' : 'has its'} own ${what}, so ${many ? 'they are' : 'it is'} not changed here. <button class="link" id="matSelectOwn">Select ${many ? 'them' : 'it'}</button> to set the ${what} source to “By layer”.`
    : '';
}

// Any edit in the window becomes each layer's own setting. Only the setting changed is written,
// so each layer keeps its other settings.
function onMaterialEdit(e) {
  const L = model.layers, field = e?.target.id || '';
  const what = matKind === 'colour' ? 'layer colour' : field === 'matSpecial' ? 'magic material' : 'layer colour';
  recordUndo(`Change ${what} (${matWhat()})`, field === 'matSpecial' ? null : `${matKind}:${matLayers.map((i) => L[i].id).join(',')}:${field}`);
  if (matKind === 'colour') {
    const rgb = hexRgb($('matColor').value);
    for (const i of matLayers) state.layerColor[L[i].id] = [...rgb];
  } else if (field === 'matSpecial') {
    // A new magic material; a colour set by the user stays.
    const v = $('matSpecial').value;
    let veg = false;
    for (const i of matLayers) {
      const id = L[i].id, wasVeg = layerSpecialId(i) === MAT_VEGETATION;
      if (v === 'auto') delete state.layerSpecial[id]; else state.layerSpecial[id] = +v;
      if (wasVeg !== (layerSpecialId(i) === MAT_VEGETATION)) veg = true;
    }
    // Foliage uses smoothed normals, which are built with the batches.
    if (veg) rebuildModel();
  } else {
    // The colour set in the viewer; a layer without one follows its energy, magic or file material.
    const rgb = hexRgb($('matColor').value);
    for (const i of matLayers) state.layerMat[L[i].id] = { rgb: [...rgb] };
  }
  applyLayerMaterials();
  if (field === 'matSpecial') openMaterialDialog(matLayers); // the colours change with it
  else {
    matMixed[field] = false;
    const edited = matKind === 'colour' ? (id) => !!state.layerColor[id] : (id) => editedMaterialLayers().has(id);
    $('matReset').hidden = !matLayers.some((i) => edited(L[i].id));
    syncMaterialDialog();
  }
  if (state.sel.ids.length) showInspector();
}

function bindMaterialDialog() {
  $('matSpecial').innerHTML = '<option value="0">Always off</option><option value="auto">Auto</option>' +
    MATERIAL_RULES.map((r) => `<option value="${r.id}">${r.name}</option>`).join('');
  $('matColor').addEventListener('input', onMaterialEdit);
  $('matSpecial').addEventListener('change', onMaterialEdit);
  // The energy materials, by group; Auto first.
  $('matEnergy').innerHTML = '<option value="auto">Auto</option>' + ENERGY_GROUPS.map((g) => `<optgroup label="${escapeHtml(g)}">${
    ENERGY_MATERIALS.filter((m) => m.group === g).map((m) => `<option value="${m.id}">${escapeHtml(m.name)}</option>`).join('')}</optgroup>`).join('');
  $('matEnergy').addEventListener('change', onEnergyEdit);
  // A drag in the colour picker is one undo step; it ends with the change event.
  $('matColor').addEventListener('change', endUndoGroup);
  // ↺: back to the colour the layer inherits.
  $('matColorReset').addEventListener('click', () => {
    const L = model.layers;
    recordUndo(`Reset layer colour (${matWhat()})`);
    for (const i of matLayers) delete state[matKind === 'colour' ? 'layerColor' : 'layerMat'][L[i].id];
    applyLayerMaterials();
    openMaterialDialog(matLayers);
    if (state.sel.ids.length) showInspector();
  });
  const close = () => { $('matDialog').hidden = true; matLayers = []; endUndoGroup(); };
  $('matClose').addEventListener('click', close);
  $('matDone').addEventListener('click', close);
  $('matReset').addEventListener('click', () => {
    const L = model.layers;
    recordUndo(`Reset layer ${matKind === 'colour' ? 'colour' : 'material'} (${matWhat()})`);
    let veg = false;
    for (const i of matLayers) {
      const id = L[i].id;
      if (matKind === 'colour') { delete state.layerColor[id]; continue; }
      const wasVeg = layerSpecialId(i) === MAT_VEGETATION;
      delete state.layerMat[id];
      delete state.layerSpecial[id];
      delete state.layerEnergy[id];
      if (wasVeg !== (layerSpecialId(i) === MAT_VEGETATION)) veg = true;
    }
    if (veg) rebuildModel();
    applyLayerMaterials();
    openMaterialDialog(matLayers);
  });
  $('matOwn').addEventListener('click', (e) => {
    if (e.target.id !== 'matSelectOwn') return;
    selectObjects(matLayers.flatMap((i) => objectsNotFollowingLayer(i, matKind)).filter((id) => !objectOff(id)));
  });
}

// Write a copy of the .3dm with the viewer's changes (the original is never touched): layer
// colours, a Rhino material for each layer set in the viewer, object colour/material sources,
// block sub-element settings and magic blocks (writeMagicBlocks).
async function downloadCopy() {
  if (model?.sources?.length > 1) return exportCombined();
  if (!model || !model.bytes) return;
  try {
    showBusy('Writing a copy of the .3dm with your changes', 0.3);
    await new Promise((r) => setTimeout(r, 20));
    const rhino = await getRhino(model.reader);
    const doc = rhino.File3dm.fromByteArray(model.bytes);
    const rgba = (c) => ({ r: Math.round(c[0] * 255), g: Math.round(c[1] * 255), b: Math.round(c[2] * 255), a: 255 });
    // Layer colours and materials, object sources and block sub-element settings (the same as a combined copy).
    // Materials with a magic material are named after it, so the viewer recognises them again.
    applyViewerEdits(rhino, doc, 0);
    const keptNested = writeMagicBlocks(rhino, doc, rgba);
    showBusy('Saving', 0.8);
    await new Promise((r) => setTimeout(r, 20));
    const out = doc.toByteArray();
    doc.delete();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([out], { type: 'application/octet-stream' }));
    a.download = model.name.replace(/\.3dm$/i, '') + ' - viewer edits.3dm';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    if (keptNested.length) notice(`Saved with the original geometry inside other blocks, as block definitions aren’t changed: ${keptNested.join(', ')}.`, false, 8000);
  } catch (e) {
    console.error(e);
    notice(`Could not write the file: ${e.message || e}`, true);
  } finally {
    hideBusy();
  }
}

// A combined copy of the Rhino files in view: one .3dm, in the first file's units. Each file goes in under a
// layer named for it, with its layers, materials, block definitions and objects; the viewer's changes to a
// file (colours, materials, object and block settings) are written into its part. Each file is read again
// from its handle, as the viewer keeps no copy of the bytes. Magic blocks and lights are not written.
async function exportCombined() {
  const missing = model.sources.filter((s) => !s.handle && !s.zip).map((s) => s.name);
  if (missing.length) { notice(`A combined copy needs every file to be one the viewer can read again. ${missing.join(', ')} ${missing.length > 1 ? 'were' : 'was'} added without a file handle.`, true); return; }
  try {
    const rhino = await getRhino(model.reader), n = model.sources.length;
    const master = new rhino.File3dm();
    master.settings().modelUnitSystem = rhino.UnitSystem[model.units];
    for (let k = 0; k < n; k++) {
      const s = model.sources[k];
      showBusy(`Adding ${s.name} (${k + 1} of ${n})`, 0.1 + (0.8 * k) / n);
      await new Promise((r) => setTimeout(r, 20));
      const blob = await projectFileBlob(s);
      if (!blob) throw new Error(`permission to read ${s.name} was not given`);
      const src = rhino.File3dm.fromByteArray(new Uint8Array(await blob.arrayBuffer()));
      try {
        applyViewerEdits(rhino, src, k);
        addFileTo(rhino, master, src, s.name, (METRES_PER_UNIT[enumName(src.settings().modelUnitSystem)] || 1) / (METRES_PER_UNIT[model.units] || 1));
      } finally {
        src.delete();
      }
    }
    showBusy('Saving', 0.95);
    await new Promise((r) => setTimeout(r, 20));
    const out = master.toByteArray();
    master.delete();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([out], { type: 'application/octet-stream' }));
    a.download = `${model.sources.map((s) => s.name.replace(/\.3dm$/i, '')).join(' + ')} - combined.3dm`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    notice('Magic blocks and Rhino lights are not written to a combined copy.', false, 6000);
  } catch (e) {
    console.error(e);
    notice(`Could not write the combined file: ${e.message || e}`, true);
  } finally {
    hideBusy();
  }
}

// The viewer's changes that belong to one file of the model (k: its place in the model), written into that
// file's document. In a merged model, ids carry the file's key and layer and material numbers run on from the
// files before (see mergeScenes): here they are turned back into the file's own. A model read on its own
// keeps the file's ids and numbers.
function applyViewerEdits(rhino, src, k) {
  const rgba = (c) => ({ r: Math.round(c[0] * 255), g: Math.round(c[1] * 255), b: Math.round(c[2] * 255), a: 255 });
  const lt = src.layers(), mats = src.materials(), objs = src.objects();
  const pre = model.fileKeys?.[k] != null ? `${model.fileKeys[k]}:` : '';
  const guidOf = (x) => x.guid ?? x.id, fileOf = (x) => x.file ?? 0;
  const mine = (x) => !!x && !x.fileRoot && !x.magic && fileOf(x) === k && !!guidOf(x);
  const layerAt = new Map();
  for (let i = 0; i < lt.count; i++) layerAt.set(lt.get(i).id, i);
  const fileLayer = (i) => (mine(model.layers[i]) ? layerAt.get(guidOf(model.layers[i])) ?? null : null);
  const fileMaterial = (mi) => (mi >= 0 ? model.materials[mi]?.srcIndex ?? mi : mi);
  for (const [id, c] of Object.entries(state.layerColor)) {
    const l = model.layers.find((x) => x.id === id);
    if (mine(l)) { const layer = lt.findId(guidOf(l)); if (layer) layer.color = rgba(c); }
  }
  // A Rhino material for each layer whose look was changed in the viewer (with magic materials
  // shown, as Rhino has none), and the energy material chosen as the layer's user text.
  for (const id of new Set([...editedMaterialLayers(), ...Object.keys(state.layerEnergy)])) {
    const L = model.layers.find((x) => x.id === id);
    if (!mine(L)) continue;
    const i = model.layers.indexOf(L), layer = lt.findId(guidOf(L));
    if (!layer) continue;
    const sp = layerSpecialId(i), o = layerLook(i, true);
    if (state.layerEnergy[id]) layer.setUserString(ENERGY_USER_TEXT, state.layerEnergy[id]);
    const m = new rhino.Material();
    m.name = sp ? `${SPECIAL[sp].name} – ${L.name}` : `${L.name} (viewer)`;
    m.diffuseColor = rgba(o.rgb);
    m.transparency = 1 - o.alpha;
    m.shine = Math.round(o.gloss * 255);
    m.reflectivity = o.gloss * 0.5;
    mats.add(m);
    layer.renderMaterialIndex = mats.count - 1;
  }
  const CS = [rhino.ObjectColorSource.ColorFromLayer, rhino.ObjectColorSource.ColorFromObject, rhino.ObjectColorSource.ColorFromMaterial, rhino.ObjectColorSource.ColorFromParent];
  const MS = { 0: rhino.ObjectMaterialSource.MaterialFromLayer, 1: rhino.ObjectMaterialSource.MaterialFromObject, 3: rhino.ObjectMaterialSource.MaterialFromParent };
  for (const it of model.objects) {
    if (fileOf(it) !== k || !state.objEdits[it.id]) continue;
    const o = objs.findId(guidOf(it));
    if (!o) continue;
    const a = o.attributes(), ai = it.ai, layer = fileLayer(ai.layer);
    a.colorSource = CS[ai.cs] ?? CS[0];
    a.objectColor = rgba(ai.oc);
    a.materialSource = MS[ai.ms] ?? MS[0];
    a.materialIndex = fileMaterial(ai.mi);
    if (layer != null) a.layerIndex = layer; // a move to another file's layer is not written
  }
  // Only the block sub-element settings of this file's definitions (their ids carry the file's key).
  const idefs = src.instanceDefinitions();
  for (const [id, set] of Object.entries(state.blockSub)) {
    if (pre && !id.startsWith(pre)) continue;
    const src2 = SUB_SOURCES[set];
    for (const oid of idefs.findId(id.slice(pre.length))?.getObjectIds() || []) {
      const a = objs.findId(oid)?.attributes();
      if (a) { a.colorSource = CS[src2.cs]; a.materialSource = MS[src2.ms]; }
    }
  }
}

// Adds every object of one file to the combined file, with the file's layers (under a layer named for it),
// materials and block definitions renumbered. scale: the file's units in the combined file's units.
function addFileTo(rhino, master, src, name, scale) {
  const mats = master.materials(), lt = master.layers(), idefs = master.instanceDefinitions(), objs = master.objects();
  const rgba = (c) => ({ r: Math.round(c[0] * 255), g: Math.round(c[1] * 255), b: Math.round(c[2] * 255), a: 255 });
  // Materials: each one is added, and the file's material numbers point at the new ones.
  const matMap = [];
  const srcMats = src.materials();
  for (let i = 0; i < srcMats.count; i++) { mats.add(srcMats.get(i)); matMap[i] = mats.count - 1; }
  // The file's layers sit under one layer named for it.
  const root = new rhino.Layer();
  root.name = name;
  root.color = rgba([0.5, 0.5, 0.5]);
  const rootIndex = lt.add(root), rootId = lt.get(rootIndex).id;
  const srcLayers = src.layers(), byId = new Map(), layerMap = new Map(), layerIds = new Map();
  for (let i = 0; i < srcLayers.count; i++) byId.set(srcLayers.get(i).id, i);
  const addLayer = (i) => {
    if (layerMap.has(i)) return layerMap.get(i);
    const l = srcLayers.get(i), nl = new rhino.Layer();
    nl.name = l.name;
    nl.color = l.color;
    nl.visible = l.visible;
    nl.renderMaterialIndex = l.renderMaterialIndex >= 0 && matMap[l.renderMaterialIndex] !== undefined ? matMap[l.renderMaterialIndex] : -1;
    const p = byId.has(l.parentLayerId) ? addLayer(byId.get(l.parentLayerId)) : null;
    nl.parentLayerId = p == null ? rootId : layerIds.get(p);
    const at = lt.add(nl);
    layerIds.set(at, lt.get(at).id);
    layerMap.set(i, at);
    return at;
  };
  for (let i = 0; i < srcLayers.count; i++) addLayer(i);
  const layerOf = (i) => (layerMap.has(i) ? layerMap.get(i) : rootIndex);
  const remapAttrs = (a) => {
    a.layerIndex = layerOf(a.layerIndex);
    if (a.materialIndex >= 0) a.materialIndex = matMap[a.materialIndex] ?? -1;
    return a;
  };
  const scaled = (g) => { if (scale !== 1) g.transform(rhino.Transform.scale([0, 0, 0], scale)); return g; };
  // A placement with its translation in the combined file's units (the block's own geometry is scaled as well).
  const placement = (g) => { const x = g.xform; if (scale !== 1) { x.m03 *= scale; x.m13 *= scale; x.m23 *= scale; } return x; };
  // Block definitions: nested ones first, so every reference points at a definition already added.
  const names = new Set();
  for (let i = 0; i < idefs.count; i++) names.add(idefs.get(i).name);
  const srcDefs = src.instanceDefinitions(), defMap = new Map();
  const addDef = (sid) => {
    if (defMap.has(sid)) return defMap.get(sid);
    const def = srcDefs.findId(sid);
    if (!def) return -1;
    const geos = [], attrs = [];
    for (const oid of def.getObjectIds()) {
      const o = src.objects().findId(oid);
      if (!o) continue;
      let g = o.geometry();
      if ('parentIdefId' in g) {
        const nd = addDef(g.parentIdefId);
        if (nd < 0) continue;
        g = new rhino.InstanceReference(idefs.get(nd).id, placement(g));
      } else g = scaled(g);
      geos.push(g);
      attrs.push(remapAttrs(o.attributes()));
    }
    const base = def.name || 'Block';
    let uniq = base;
    for (let n = 2; names.has(uniq); n++) uniq = `${base} (${n})`;
    names.add(uniq);
    const at = idefs.add(uniq, '', '', '', [0, 0, 0], geos, attrs);
    defMap.set(sid, at);
    return at;
  };
  // Objects: the top-level ones of the file.
  for (let i = 0; i < src.objects().count; i++) {
    const o = src.objects().get(i), a = o.attributes();
    if (a.isInstanceDefinitionObject) continue;
    let g = o.geometry();
    if ('parentIdefId' in g) {
      const nd = addDef(g.parentIdefId);
      if (nd < 0) continue;
      g = new rhino.InstanceReference(idefs.get(nd).id, placement(g));
    } else g = scaled(g);
    objs.add(g, remapAttrs(a));
  }
}

// In a copy, top-level instances replaced by a magic block become instances of a new block definition
// holding it, on new layers, with the attributes the instances had. No existing definition changes,
// so the replaced ones stay, and instances inside other blocks stay as they are.
// Returns the names of the blocks left with such instances.
function writeMagicBlocks(rhino, doc, rgba) {
  const used = new Map(); // magic block -> top-level instances
  for (const it of model.objects) {
    const magic = it.k === 'inst' && it.magicXf && blockMagic(it.idef);
    if (magic) used.set(magic, [...(used.get(magic) || []), it]);
  }
  const lt = doc.layers(), mats = doc.materials(), idefs = doc.instanceDefinitions(), objs = doc.objects();
  const names = new Set(), layerIndex = {};
  for (let i = 0; i < idefs.count; i++) names.add(idefs.get(i).name);
  let parentId = null;
  const fileLayer = (key) => {
    if (layerIndex[key] != null) return layerIndex[key];
    if (!parentId) {
      const p = new rhino.Layer();
      Object.assign(p, { name: MAGIC_PARENT_LAYER, color: rgba([0.5, 0.5, 0.5]) });
      parentId = lt.get(lt.add(p)).id;
    }
    const i = model.magicLayers[key], m = new rhino.Material(), l = new rhino.Layer();
    m.name = model.layers[i].name;
    m.diffuseColor = rgba(layerLook(i).rgb);
    mats.add(m);
    Object.assign(l, { name: model.layers[i].name, parentLayerId: parentId, color: rgba(layerDisplayRgb(i)), renderMaterialIndex: mats.count - 1 });
    return (layerIndex[key] = lt.add(l));
  };
  for (const [magic, items] of used) {
    const meshes = [], attrs = [];
    for (const part of magicMeshes(magic, 1 / model.metresPerUnit)) {
      const mesh = new rhino.Mesh(), a = new rhino.ObjectAttributes();
      for (let i = 0; i < part.pos.length; i += 3) mesh.vertices().add(part.pos[i], part.pos[i + 1], part.pos[i + 2]);
      for (let i = 0; i < part.idx.length; i += 3) mesh.faces().addTriFace(part.idx[i], part.idx[i + 1], part.idx[i + 2]);
      mesh.normals().computeNormals();
      a.layerIndex = fileLayer(part.layer);
      meshes.push(mesh); attrs.push(a);
    }
    let name = `Magic block - ${magic.name}`;
    for (let k = 2; names.has(name); k++) name = `Magic block - ${magic.name} ${k}`;
    names.add(name);
    const defId = idefs.get(idefs.add(name, '', '', '', [0, 0, 0], meshes, attrs)).id;
    for (const it of items) {
      const o = objs.findId(it.guid ?? it.id);
      if (!o) continue;
      const a = o.attributes(), p = it.magicXf, xf = new rhino.Transform(1);
      objs.delete(it.guid ?? it.id);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) xf[`m${r}${c}`] = p[r * 4 + c] + (c === 3 ? model.origin[r] : 0);
      objs.addInstanceObject(new rhino.InstanceReference(defId, xf), a);
    }
  }
  return Object.keys(state.blockMagic).filter((id) => model.blocks.get(id).parents.some((p) => !blockMagic(p))).map((id) => model.blocks.get(id).name);
}

// ---------------------------------------------------------------------------------------------
// Selection, inspector and hiding
//
// Click an object to select it (Shift-click adds or removes objects). Selected objects are
// tinted and described in the inspector beside the last clicked point; Hide removes them from
// view. Each object's state is one entry in `objFlags`, read by the GPU: bit 0 hidden,
// bit 1 selected.

state.sel = { ids: [], p: null };
state.hidden = new Set();
state.blockOff = new Set();
let objFlags = new Uint32Array(0);

function resetObjectState() {
  state.sel = { ids: [], p: null };
  state.hidden = new Set();
  objFlags = new Uint32Array(model ? model.objects.length : 0);
  renderer.setObjectFlags(objFlags);
  $('inspect').hidden = true; inspectPin = null;
  closeLayerMenu();
  syncHiddenButton();
  resetExposure();
  windTool?.reset();
  measureTool?.reset();
  selectionTool?.reset();
}

let flagsHidden = '';
function pushObjectFlags() {
  const hidden = [...state.hidden].join('.') + '/' + [...state.blockOff].join('.');
  if (hidden !== flagsHidden) { flagsHidden = hidden; bumpModel('objects'); recheckMagicGround(); }
  objFlags.fill(0);
  for (const id of state.hidden) objFlags[id] |= 1;
  if (state.blockOff.size) model.objects.forEach((o, id) => { if (o.k === 'inst' && state.blockOff.has(o.idef)) objFlags[id] |= 1; });
  for (const id of state.sel.ids) objFlags[id] |= 2;
  renderer.setObjectFlags(objFlags);
  if (expo.panel) syncExposureChoice(); // Add the selection follows the selection
  selectionTool?.sync();
  schedulePeopleColours();
  redraw();
}

// id: object index or null (click on empty space); additive: Shift held.
function selectObject(id, p, additive = false) {
  if (!model) return;
  if (!additive || id != null) selectPerson(null);
  let ids = additive ? [...state.sel.ids] : [];
  if (id != null && model.objects[id]) {
    const at = ids.indexOf(id);
    if (additive && at >= 0) ids.splice(at, 1); else if (at < 0) ids.push(id);
  } else if (additive) {
    return; // Shift-click on empty space keeps the selection
  }
  state.sel = { ids, p: id != null ? p : state.sel.p };
  pushObjectFlags();
  showInspector();
}

// Replace the selection with a list of objects (from the layer menu). The inspector sits at the
// centre of their combined bounding box.
function selectObjects(ids, p = null) {
  if (!model || !ids.length) return;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const id of ids) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], model.objects[id].min[k]); max[k] = Math.max(max[k], model.objects[id].max[k]); }
  state.sel = { ids: [...ids], p: p || (isFinite(min[0]) ? V3.scale(V3.add(min, max), 0.5) : null) };
  pushObjectFlags();
  showInspector();
}

// Ctrl+A: every visible object (not hidden, on a layer that is on).
function selectAll() {
  selectObjects(model.objects.flatMap((o, id) => (!objectOff(id) && layerEffective(o.layer) ? [id] : [])));
}

const UNIT_ABBR = { Meters: 'm', Millimeters: 'mm', Centimeters: 'cm', Kilometers: 'km', Feet: 'ft', Inches: 'in' };
const fmtLen = (v) => (Math.abs(v) >= 100 ? v.toFixed(1) : v.toPrecision(3));
const COLOR_SOURCES = [[0, 'By layer'], [1, 'By object'], [3, 'By parent'], [2, 'By material']];
const MATERIAL_SOURCES = [[0, 'By layer'], [1, 'By object'], [3, 'By parent']];
const materialLabel = (mi) => (mi >= 0 && model.materials[mi] ? model.materials[mi].name || `Material ${mi + 1}` : 'Default material');

// The colour (Shaded view) or material (Rendered view) source control for the selection: a
// dropdown, plus a colour picker or material list when the source is "By object".
function sourceControl(objs) {
  const isMat = showsMaterial(), key = isMat ? 'ms' : 'cs';
  const same = (f) => objs.every((o) => f(o) === f(objs[0]));
  const src = same((o) => o.ai[key]) ? objs[0].ai[key] : null;
  const opts = (list, value) => (value == null ? '<option value="" selected disabled>Mixed</option>' : '') +
    list.map(([v, label]) => `<option value="${v}"${v === value ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('');
  let html = `<div class="src"><select data-src aria-label="${isMat ? 'Material' : 'Colour'} source">${opts(isMat ? MATERIAL_SOURCES : COLOR_SOURCES, src)}</select>`;
  if (src === 1 && !isMat) {
    const oc = same((o) => rgbHex(o.ai.oc)) ? rgbHex(objs[0].ai.oc) : '#808080';
    html += `<input type="color" data-oc value="${oc}" title="Object colour">`;
  }
  if (src === 1 && isMat) {
    const mi = same((o) => o.ai.mi) ? (model.materials[objs[0].ai.mi] ? objs[0].ai.mi : -1) : null;
    html += `<select data-mi aria-label="Object material">${opts([[-1, 'Default material'], ...model.materials.filter((m) => !m.magic).map((m) => [m.index, materialLabel(m.index)])], mi)}</select>`;
  }
  html += '</div>';
  // What it resolves to (single object), and what "by parent" means for blocks.
  if (objs.length === 1 && objs[0].look) {
    const o = objs[0], look = o.look;
    const chip = (rgb) => `<span class="chip" style="background:${rgbHex(rgb)}"></span>`;
    if (isMat) {
      const ll = look.mLayer >= 0 ? layerLook(look.mLayer) : null, sp = ll ? ll.special : 0;
      const what = ll ? escapeHtml(lookSource(ll).long) : escapeHtml(materialLabel(look.mi));
      html += `<div class="fine">${chip(shownMaterialRgb(look))}${what}${sp ? ` · magic material: ${SPECIAL[sp].name.toLowerCase()} (layer ${escapeHtml(model.layers[look.mLayer].name)})` : ''}</div>`;
    } else {
      html += `<div class="fine">${chip(shownRgb(look))}${rgbHex(shownRgb(look))}</div>`;
    }
  }
  if (objs.some((o) => o.k === 'inst')) html += '<div class="fine">On a block, this reaches only sub-elements set to “By parent”: see its sub-element setting in the Blocks widget.</div>';
  return html;
}

function showInspector() {
  const ids = state.sel.ids;
  if (!ids.length) { $('inspect').hidden = true; inspectPin = null; return; }
  const unit = UNIT_ABBR[model.units] || '';
  const objs = ids.map((i) => model.objects[i]);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const o of objs) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], o.min[k]); max[k] = Math.max(max[k], o.max[k]); }
  const size = V3.sub(max, min);
  const sizeText = isFinite(size[0]) ? `${fmtLen(size[0])} × ${fmtLen(size[1])} × ${fmtLen(size[2])} ${unit}` : '—';
  const layerLink = (i) => `<button class="link" data-layer="${i}">${escapeHtml(model.layers[i] ? model.layers[i].fullPath : '?')}</button>`;
  const srcRow = [showsMaterial() ? 'Material' : 'Colour', sourceControl(objs), true];
  let rows, title, swatch;
  if (objs.length === 1) {
    const o = objs[0];
    title = o.name || o.block || o.type;
    swatch = o.look ? rgbHex(showsMaterial() ? shownMaterialRgb(o.look) : shownRgb(o.look)) : 'var(--accent)';
    rows = [
      ['Type', o.k === 'inst' ? `Block · ${blockLink(o.idef)}` : escapeHtml(o.type), true],
      ['Layer', layerLink(o.layer), true],
      srcRow,
      ['Energy material', objectEnergy(o)?.name || '—'],
      ['Size', sizeText],
      ['Triangles', o.triangles.toLocaleString()],
      ...o.userText.map(([k, v]) => [k, v]),
      ['ID', `<code>${o.id}</code>`, true],
    ];
  } else {
    const count = (key) => {
      const m = new Map();
      for (const o of objs) m.set(key(o), (m.get(key(o)) || 0) + 1);
      return [...m.entries()].sort((a, b) => b[1] - a[1]);
    };
    const types = count((o) => (o.k === 'inst' ? o.idef : o.type));
    const layers = count((o) => o.layer);
    title = `${objs.length} objects selected`;
    swatch = 'var(--accent)';
    rows = [
      ['Types', types.slice(0, 4).map(([t, n]) => `${n} × ${model.blocks.has(t) ? `Block · ${blockLink(t)}` : escapeHtml(t)}`).join('<br>') + (types.length > 4 ? `<br>and ${types.length - 4} more` : ''), true],
      ['Layers', layers.slice(0, 4).map(([l]) => layerLink(l)).join('<br>') + (layers.length > 4 ? `<br>and ${layers.length - 4} more` : ''), true],
      srcRow,
      ['Energy material', (() => { const e = new Set(objs.map((o) => objectEnergy(o)?.name).filter(Boolean)); return e.size === 1 ? [...e][0] : e.size ? `${e.size} different` : '—'; })()],
      ['Extent', sizeText],
      ['Triangles', objs.reduce((s, o) => s + o.triangles, 0).toLocaleString()],
    ];
  }
  $('insTitle').textContent = title;
  $('insSwatch').style.background = swatch;
  $('insBody').innerHTML = rows.map(([k, v, html]) => `<dt>${escapeHtml(k)}</dt><dd>${html ? v : escapeHtml(String(v))}</dd>`).join('');
  $('insHide').textContent = objs.length === 1 ? 'Hide' : `Hide ${objs.length}`;
  $('inspect').hidden = false;
  positionInspector();
}

function escapeHtml(s) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

// Record how an object's attributes now differ from the file in state.objEdits.
function noteObjectEdit(o) {
  const d = {};
  for (const k of ['cs', 'ms', 'mi', 'layer']) if (o.ai[k] !== o.ai0[k]) d[k] = o.ai[k];
  if (rgbHex(o.ai.oc) !== rgbHex(o.ai0.oc)) d.oc = o.ai.oc;
  if (Object.keys(d).length) state.objEdits[o.id] = { ...d, cs: o.ai.cs, ms: o.ai.ms }; else delete state.objEdits[o.id];
}

// Change the selected objects' attributes (see resolveLook in extract.js) and rebuild.
async function setSelectedAttrs(change) {
  const n = state.sel.ids.length;
  recordUndo(`Change ${showsMaterial() ? 'material' : 'colour'} of ${n > 1 ? `${n} objects` : 'object'}`);
  for (const id of state.sel.ids) {
    Object.assign(model.objects[id].ai, change);
    noteObjectEdit(model.objects[id]);
  }
  await rebuildModel();
  saveEdits();
  showInspector();
  if (matOpen()) syncMaterialDialog();
}

// Put the selected objects on layer i. Their colour and material follow it where they come from
// the layer. Objects that end up on a layer that is off leave the selection, as in Rhino.
async function moveSelectionToLayer(i) {
  const ids = state.sel.ids.filter((id) => model.objects[id].ai.layer !== i);
  if (!ids.length) return;
  recordUndo(`Move ${ids.length > 1 ? `${ids.length.toLocaleString()} objects` : 'object'} to ${model.layers[i].name}`);
  for (const id of ids) {
    model.objects[id].ai.layer = i;
    noteObjectEdit(model.objects[id]);
  }
  await rebuildModel();
  saveEdits();
  layerRows.keepShown();
  const kept = state.sel.ids.filter((id) => layerEffective(model.objects[id].layer));
  if (kept.length === state.sel.ids.length) showInspector();
  else if (kept.length) selectObjects(kept);
  else { state.sel = { ids: [], p: null }; $('inspect').hidden = true; inspectPin = null; pushObjectFlags(); }
  if (matOpen()) syncMaterialDialog();
}

function hideSelected() {
  if (!state.sel.ids.length) return;
  for (const id of state.sel.ids) state.hidden.add(id);
  state.sel = { ids: [], p: null };
  $('inspect').hidden = true;
  inspectPin = null;
  pushObjectFlags();
  syncHiddenButton();
  saveViewState();
}

function unhideAll() {
  state.hidden.clear();
  pushObjectFlags();
  syncHiddenButton();
  saveViewState();
}

function syncHiddenButton() {
  const n = state.hidden.size;
  $('unhideAll').hidden = n === 0;
  $('unhideAll').textContent = `Unhide all (${n.toLocaleString()})`;
  renderFileInfo();
}

// Keep the inspector beside the last clicked point as the view moves, unless it has been dragged
// somewhere (inspectPin: its top-left corner; cleared when it closes).
let inspectPin = null;
function positionInspector() {
  const box = $('inspect');
  if (!state.sel.ids.length || box.hidden) return;
  if (inspectPin) {
    const left = Math.max(0, Math.min(window.innerWidth - 60, inspectPin.left)), top = Math.max(0, Math.min(window.innerHeight - 40, inspectPin.top));
    box.style.visibility = '';
    box.style.transform = `translate(${left}px, ${top}px)`;
  }
  if (!state.sel.p) return;
  const m = camera.viewProj(), [x, y, z] = state.sel.p;
  const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
  if (cw <= 0) { if (!inspectPin) box.style.visibility = 'hidden'; return; }
  box.style.visibility = '';
  const r = canvas.getBoundingClientRect(), bw = box.offsetWidth, bh = box.offsetHeight;
  const px = r.left + ((cx / cw) * 0.5 + 0.5) * r.width, py = r.top + (0.5 - (cy / cw) * 0.5) * r.height;
  $('inspectDot').style.transform = `translate(${px - 4}px, ${py - 4}px)`;
  if (inspectPin) return;
  let left = px + 16, top = py - 20;
  if (left + bw > window.innerWidth - 12) left = px - bw - 16;
  left = Math.max(12, left);
  top = Math.max(12, Math.min(window.innerHeight - bh - 70, top));
  box.style.transform = `translate(${left}px, ${top}px)`;
}

function bindInspector() {
  $('insClose').addEventListener('click', () => selectObject(null));
  // Drag the panel by its title bar; it then stays put until it closes.
  const head = document.querySelector('.inspect-head');
  head.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    const r = $('inspect').getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    head.setPointerCapture(e.pointerId);
    const move = (ev) => { inspectPin = { left: ev.clientX - dx, top: ev.clientY - dy }; positionInspector(); };
    const up = () => { head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); head.removeEventListener('pointercancel', up); };
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', up);
    head.addEventListener('pointercancel', up);
  });
  $('insHide').addEventListener('click', hideSelected);
  $('unhideAll').addEventListener('click', unhideAll);
  $('insBody').addEventListener('click', (e) => {
    const b = e.target.closest('[data-layer]');
    if (b) {
      if (!state.layers) toggle('layers');
      buildLayerTree.reveal(+b.dataset.layer);
    }
    const block = e.target.closest('[data-block]');
    if (block) {
      if (!state.blocks) toggle('blocks');
      revealBlocks([block.dataset.block]);
    }
    const code = e.target.closest('code');
    if (code) navigator.clipboard?.writeText(code.textContent).then(() => { code.classList.add('copied'); setTimeout(() => code.classList.remove('copied'), 900); });
  });
  $('insBody').addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-src]')) setSelectedAttrs(showsMaterial() ? { ms: +t.value } : { cs: +t.value });
    else if (t.matches('[data-oc]')) setSelectedAttrs({ cs: 1, oc: hexRgb(t.value) });
    else if (t.matches('[data-mi]')) setSelectedAttrs({ ms: 1, mi: +t.value });
  });
}

// ---------------------------------------------------------------------------------------------
// File properties dialog: model statistics, saving a copy, reverting viewer changes

function renderFileInfo() {
  if (!model) return;
  const s = model.stats, fmt = (n) => Math.round(n).toLocaleString();
  const units = { Meters: 'metres', Millimeters: 'millimetres', Centimeters: 'centimetres', Feet: 'feet', Inches: 'inches', Kilometers: 'kilometres' }[model.units] || model.units;
  const loc = model.location;
  const hiddenTypes = Object.entries(s.unsupported).map(([k, n]) => `${fmt(n)} × ${k}`).join(', ');
  const missing = Object.entries(s.noRenderMesh).map(([k, n]) => `${fmt(n)} × ${k}`).join(', ');
  const rows = [
    ['File size', `${(model.size / 1e6).toFixed(1)} MB`],
    ['Units', units],
    ['Objects', fmt(s.objects)],
    ['Triangles', fmt(s.triangles)],
    s.curves && ['Curves', fmt(s.curves)],
    s.points && ['Points', fmt(s.points)],
    s.instances && ['Block instances', fmt(s.instances)],
    ['Layers', fmt(model.layers.filter((l) => !l.magic).length)],
    ['Location', loc ? `${loc.lat.toFixed(4)}°, ${loc.lon.toFixed(4)}°` : 'Not set'],
    hiddenTypes && ['Not shown', hiddenTypes],
    missing && ['No render mesh', missing],
    ['Loaded in', `${(model.loadMs / 1000).toFixed(1)} s${model.reader === 'w64' ? ' (64-bit reader)' : ''}`],
  ].filter(Boolean);
  $('fileTitle').textContent = model.name;
  $('fileBody').innerHTML = rows.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(String(v))}</dd>`).join('');
  const n = editCount(), nHidden = state.hidden.size, plural = (k, w) => `${k.toLocaleString()} ${w}${k > 1 ? 's' : ''}`;
  const saved = [];
  if (n.col) saved.push(`Colours set on ${plural(n.col, 'layer')}`);
  if (n.mat) saved.push(`Materials set on ${plural(n.mat, 'layer')}`);
  if (n.obj) saved.push(`${plural(n.obj, 'object')} with changed colour or material`);
  if (n.blocks) saved.push(`Sub-element settings on ${plural(n.blocks, 'block')}`);
  if (n.magic) saved.push(`Magic blocks on ${plural(n.magic, 'block')}`);
  const changes = [...saved];
  if (nHidden) changes.push(`${plural(nHidden, 'object')} hidden`);
  if (layerOn.some((on, i) => on !== model.layers[i].visible)) changes.push('Layer visibility changed');
  if (state.blockOff.size) changes.push('Block visibility changed');
  if (state.sun.north !== fileNorth()) changes.push('North angle changed');
  if (document.activeElement !== $('fileNorth')) $('fileNorth').value = state.sun.north;
  $('fileNorthInfo').textContent = `Degrees anticlockwise from the model’s +X axis to north (90: +Y is north). ${loc ? `The file’s is ${+fileNorth().toFixed(1)}°, from its ${loc.source}.` : 'The file does not set one; 90 is the default.'}`;
  $('fileChanges').textContent = changes.length ? changes.join(' · ') : 'No changes made in the viewer.';
  $('btnDownload').disabled = saved.length === 0;
  $('btnDownload').title = saved.length ? 'Save a copy of the .3dm with the colours and materials changed in this viewer'
    : 'Change a layer colour or material, or an object’s colour or material, first';
  $('btnRevert').disabled = changes.length === 0;
}

function toggleFileDialog(show = $('fileDialog').hidden) {
  if (!model) return;
  renderFileInfo();
  $('fileDialog').hidden = !show;
}

async function revertChanges() {
  const ok = await Dialog.confirm('Revert changes',
    'Layer colours, materials and magic materials (back to Auto), object colours, materials and layers, block settings, the north angle, hidden objects, and layer and block visibility go back to how they are in the file.\n\nUndo (Ctrl+Z) brings back the colour, material, object layer, block and north angle changes, but not hidden objects or layer visibility.',
    'Revert', { danger: true });
  if (!ok) return;
  const n = editCount(), north = fileNorth();
  if (n.mat + n.col + n.obj + n.blocks + n.magic || state.sun.north !== north) recordUndo('Revert changes');
  setSun({ north });
  const rebuild = Object.keys(state.objEdits).length || Object.keys(state.layerSpecial).length || n.blocks || n.magic || nestedBlockOff();
  Object.assign(state, NO_EDITS());
  state.hidden.clear();
  state.blockOff.clear();
  state.sel = { ids: [], p: null };
  $('inspect').hidden = true; inspectPin = null;
  layerOn = model.layers.map((l) => l.visible);
  if (rebuild) {
    applyObjectEdits();
    await rebuildModel();
  }
  applyLayerVisibility();
  applyLayerMaterials();
  buildLayerTree.refresh?.();
  if (n.magic) buildLayerTree();
  afterBlockChange();
  pushObjectFlags();
  syncHiddenButton();
}

// The open model's north angle: the file's own (Rhino sun settings or Earth anchor), else 90.
const fileNorth = () => (model?.location ? +model.location.north.toFixed(2) : 90);

function bindFileDialog() {
  const north = $('fileNorth');
  north.addEventListener('input', () => {
    const v = parseFloat(north.value);
    if (!model || !Number.isFinite(v) || Math.abs(v) > 360 || v === state.sun.north) return;
    recordUndo('Change north angle', 'north');
    setSun({ north: v });
    saveEdits();
    renderFileInfo();
  });
  north.addEventListener('change', endUndoGroup);
  $('fileName').addEventListener('click', () => toggleFileDialog());
  $('fileClose').addEventListener('click', () => toggleFileDialog(false));
  $('btnDownload').addEventListener('click', downloadCopy);
  $('btnRevert').addEventListener('click', revertChanges);
}

// ---------------------------------------------------------------------------------------------
// Date and Weather widgets

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
let sunAnim = 0;

// A newly opened model: its north angle, and the date and time from Rhino's sun settings if any.
function applyFileLocation(loc) {
  const S = state.sun;
  S.north = fileNorth();
  if (loc?.date) { S.doy = dayOfYear(EPW_YEAR, loc.date.month, loc.date.day); S.hour = loc.date.hour; }
  applyLocation();
}

const dayName = (doy) => { const { month, day } = dateFromDayOfYear(EPW_YEAR, doy); return `${day} ${MONTHS[month - 1]}`; };
const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayFull = (doy) => { const { month, day } = dateFromDayOfYear(EPW_YEAR, doy); return `${day} ${MONTHS_FULL[month - 1]}`; };

// The Date and Weather widgets, and the widgets that follow the date and time.
function syncDateWeather() {
  syncDatePanel();
  syncWeatherPanel();
  syncComfortPanel();
  syncSkyViewPanel();
  syncExposurePanel();
}

function syncDatePanel() {
  const S = state.sun, doy = Math.round(S.doy), datePick = state.dateMode === 'picker', timePick = state.timeMode === 'picker';
  document.querySelector('[data-act="date"]').setAttribute('aria-pressed', String(state.datePanel));
  document.querySelector('[data-act="time"]').setAttribute('aria-pressed', String(state.timePanel));
  $('dateDay').max = daysInYear(EPW_YEAR);
  $('dateDay').value = S.doy;
  $('dateHour').value = S.hour;
  // The toolbar buttons read the date and the time ("9 June", "09:00"), and the clocks' hands show it.
  $('dateLabel').textContent = dayFull(doy);
  $('timeLabel').textContent = fmtClock(S.hour);
  $('timeZone').textContent = activeLocation() ? fmtUtc(S.utcOffset) : '';
  const mins = Math.round(S.hour * 60) % 1440;
  for (const h of document.querySelectorAll('.clock-h')) h.setAttribute('transform', `rotate(${((mins / 2) % 360).toFixed(1)} 12 12)`);
  for (const m of document.querySelectorAll('.clock-m')) m.setAttribute('transform', `rotate(${(mins % 60) * 6} 12 12)`);
  $('dateSliderField').hidden = datePick; $('datePicker').hidden = !datePick;
  $('timeSliderField').hidden = timePick; $('timePicker').hidden = !timePick;
  drawSunHeads();
  if (datePick) syncDayPicker();
  if (timePick) syncTimePicker();
}

// The Date and Time widgets' buttons: slider or picker, and for the time, run through the day.
const HEAD_ICONS = {
  slider: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1.2 6h2M6.8 6h4"/><circle cx="4.9" cy="6" r="1.8"/></svg>',
  calendar: '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1.75" y="2.5" width="8.5" height="7.75" rx="1"/><path d="M1.75 5.2h8.5M4.2 1.2v2.4M7.8 1.2v2.4"/></svg>',
  clock: '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.6"/><path d="M6 3.4V6l1.8 1.1"/></svg>',
  play: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.6 2.3v7.4L9.5 6z"/></svg>',
  pause: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.3 2.6v6.8M7.7 2.6v6.8"/></svg>',
};
function drawSunHeads() {
  const set = (b, icon, title) => {
    if (b.dataset.icon !== icon) { b.innerHTML = HEAD_ICONS[icon]; b.dataset.icon = icon; }
    b.title = title; b.setAttribute('aria-label', title);
  };
  const datePick = state.dateMode === 'picker', timePick = state.timeMode === 'picker';
  set($('dateMode'), datePick ? 'slider' : 'calendar', datePick ? 'Show the slider' : 'Show the calendar');
  set($('timeMode'), timePick ? 'slider' : 'clock', timePick ? 'Show the slider' : 'Show the clock');
  set($('timePlay'), sunAnim ? 'pause' : 'play', sunAnim ? 'Stop' : 'Run the time from sunrise to sunset');
  $('timePlay').classList.toggle('on', !!sunAnim);
}

// ---------------------------------------------------------------------------------------------
// The pickers, in the Date and Time widgets' picker mode. A click sets the date or time at once,
// as the sliders do.

let pickMonth = 1, pickDoy = 0; // the month the calendar shows, and the date it last showed

function syncDayPicker() {
  const doy = Math.round(state.sun.doy), grid = $('dayPickGrid');
  // A new date (from the slider, a menu, the file) shows its month; the arrows only browse.
  if (doy !== pickDoy) { pickDoy = doy; pickMonth = dateFromDayOfYear(EPW_YEAR, doy).month; }
  $('dayPickMonth').textContent = MONTHS_FULL[pickMonth - 1];
  if (grid.dataset.month !== String(pickMonth)) {
    const first = dayOfYear(EPW_YEAR, pickMonth, 1), next = pickMonth === 12 ? daysInYear(EPW_YEAR) + 1 : dayOfYear(EPW_YEAR, pickMonth + 1, 1);
    grid.innerHTML = '';
    for (let d = first; d < next; d++) {
      const b = document.createElement('button');
      b.dataset.doy = d;
      b.textContent = d - first + 1;
      b.setAttribute('aria-label', dayFull(d));
      grid.appendChild(b);
    }
    grid.dataset.month = pickMonth;
  }
  for (const b of grid.children) { const on = +b.dataset.doy === doy; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
}

// The time picker is a clock face, as on a phone: the hours in two rings (00 to 11 outside, 12 to
// 23 inside), then the minutes, to the minute. Click or drag round the face; letting go of an hour moves on to the
// minutes. The hour and minute at the top switch between them. The arrow keys step the face.
let clockMode = 'h';
const CLOCK = { c: 120, face: 116, outer: 96, inner: 64 }; // the dial's SVG geometry

// The time as an hour (0 to 23) and minutes; 24:00 is 23 h and 60 min.
function pickedTime() {
  const m = Math.round(state.sun.hour * 60), h = Math.min(23, Math.floor(m / 60));
  return { h, m: m - h * 60 };
}

function syncTimePicker() {
  const { h, m } = pickedTime(), end = m >= 60, hourMode = clockMode === 'h', { c, face, outer, inner } = CLOCK;
  $('timePickH').textContent = end ? '24' : String(h).padStart(2, '0');
  $('timePickM').textContent = end ? '00' : String(m).padStart(2, '0');
  $('timePickH').classList.toggle('on', hourMode); $('timePickH').setAttribute('aria-pressed', String(hourMode));
  $('timePickM').classList.toggle('on', !hourMode); $('timePickM').setAttribute('aria-pressed', String(!hourMode));
  const at = (turn, r) => [c + r * Math.sin(turn * 2 * Math.PI), c - r * Math.cos(turn * 2 * Math.PI)];
  const text = (x, y, s, cls) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="${cls}">${s}</text>`;
  let labels = '', knob;
  if (hourMode) {
    const sel = end ? 0 : h;
    for (let k = 0; k < 24; k++) {
      const [x, y] = at((k % 12) / 12, k < 12 ? outer : inner);
      const cls = k < 12 ? (k === sel ? 'outer on' : 'outer') : (k === sel ? 'inner on' : 'inner');
      labels += text(x, y, k === 0 ? '00' : k, cls);
    }
    knob = { p: at((sel % 12) / 12, sel < 12 ? outer : inner), dot: false };
  } else {
    const sel = end ? 0 : m;
    for (let k = 0; k < 60; k += 5) { const [x, y] = at(k / 60, outer); labels += text(x, y, String(k).padStart(2, '0'), `outer${k === sel ? ' on' : ''}`); }
    knob = { p: at(sel / 60, outer), dot: sel % 5 !== 0 };
  }
  const [kx, ky] = knob.p, dial = $('timePickDial');
  // The knob goes under the labels, so the chosen one reads white on it.
  dial.innerHTML = `<circle class="face" cx="${c}" cy="${c}" r="${face}"/><line class="hand" x1="${c}" y1="${c}" x2="${kx.toFixed(1)}" y2="${ky.toFixed(1)}"/>` +
    `<circle class="hub" cx="${c}" cy="${c}" r="3"/><circle class="knob" cx="${kx.toFixed(1)}" cy="${ky.toFixed(1)}" r="17"/>` +
    (knob.dot ? `<circle class="knob-dot" cx="${kx.toFixed(1)}" cy="${ky.toFixed(1)}" r="2.5"/>` : '') + labels;
  dial.setAttribute('aria-label', hourMode ? 'Hour' : 'Minute');
  dial.setAttribute('title', hourMode ? 'Choose the hour: outer ring 00 to 11, inner ring 12 to 23' : 'Choose the minute, or click the middle to go back to the hour');
  dial.setAttribute('aria-valuetext', hourMode ? $('timePickH').textContent : $('timePickM').textContent);
}

// Sets the hour or the minute, keeping the other.
function setClock(mode, v) {
  const { h, m } = pickedTime();
  if (sunAnim) toggleDatePlay();
  setSun({ hour: mode === 'h' ? v + (m >= 60 ? 0 : m) / 60 : h + v / 60 });
  saveViewState();
}

function bindClock() {
  const dial = $('timePickDial');
  // Where the pointer is on the dial, in its SVG units from the centre.
  const offset = (e) => {
    const r = dial.getBoundingClientRect(), s = (2 * CLOCK.c) / r.width;
    return [(e.clientX - r.left) * s - CLOCK.c, (e.clientY - r.top) * s - CLOCK.c];
  };
  // Nearer the centre than this is the hours' inner ring (12 to 23).
  const innerZone = (CLOCK.outer + CLOCK.inner) / 2;
  // The hour or minute under the pointer: by its angle, and for the hours by the ring it is nearer.
  const valueAt = (e) => {
    const [dx, dy] = offset(e), turn = ((Math.atan2(dx, -dy) / (2 * Math.PI)) + 1) % 1;
    if (clockMode === 'm') return Math.round(turn * 60) % 60;
    const k = Math.round(turn * 12) % 12;
    return Math.hypot(dx, dy) < innerZone ? k + 12 : k;
  };
  let dragging = false;
  dial.addEventListener('pointerdown', (e) => {
    // Choosing the minutes, a click in the middle (where the hours' inner ring is) goes back to the hour.
    if (clockMode === 'm' && Math.hypot(...offset(e)) < innerZone) { clockMode = 'h'; syncTimePicker(); return; }
    dragging = true; dial.setPointerCapture(e.pointerId); setClock(clockMode, valueAt(e));
  });
  dial.addEventListener('pointermove', (e) => { if (dragging) { const v = valueAt(e), { h, m } = pickedTime(); if (v !== (clockMode === 'h' ? h : m)) setClock(clockMode, v); } });
  const release = () => { if (!dragging) return; dragging = false; if (clockMode === 'h') { clockMode = 'm'; syncTimePicker(); } };
  dial.addEventListener('pointerup', release);
  dial.addEventListener('pointercancel', () => { dragging = false; });
  dial.addEventListener('keydown', (e) => {
    const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (step) {
      const { h, m } = pickedTime();
      if (clockMode === 'h') setClock('h', (h + step + 24) % 24); else setClock('m', ((m >= 60 ? 0 : m) + step + 60) % 60);
    } else if (e.key === 'Enter' && clockMode === 'h') { clockMode = 'm'; syncTimePicker(); }
    else return;
    e.preventDefault(); e.stopPropagation();
  });
  for (const [id, mode] of [['timePickH', 'h'], ['timePickM', 'm']]) $(id).addEventListener('click', () => { clockMode = mode; syncTimePicker(); dial.focus(); });
}

function bindPickers() {
  const pick = (changes) => { if (sunAnim) toggleDatePlay(); setSun(changes); saveViewState(); };
  $('dayPickGrid').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) pick({ doy: +b.dataset.doy }); });
  const month = (d) => { pickMonth = ((pickMonth - 1 + d + 12) % 12) + 1; syncDayPicker(); };
  $('dayPickPrev').addEventListener('click', () => month(-1));
  $('dayPickNext').addEventListener('click', () => month(1));
  bindClock();
  // The title bars' buttons: slider or picker, and run the time through the day.
  $('dateMode').addEventListener('click', () => { state.dateMode = state.dateMode === 'picker' ? 'slider' : 'picker'; pickDoy = 0; savePrefs(); syncDatePanel(); });
  $('timeMode').addEventListener('click', () => { state.timeMode = state.timeMode === 'picker' ? 'slider' : 'picker'; clockMode = 'h'; savePrefs(); syncDatePanel(); });
  $('timePlay').addEventListener('click', toggleDatePlay);
}

// The View ticks, under Weather in the render mode menu. Those without the data they need (a
// location, a weather file) are hidden, and the section with them if none is left; any other that
// cannot show is greyed out, with why in its tooltip.
function syncViewChecks() {
  if (!modeList) return;
  let any = false;
  for (const item of VIEW_ITEMS) {
    const id = `view-${item}`, has = viewHasData(item);
    modeList.setChecked(id, state.view[item]);
    modeList.item(id).hidden = !has;
    modeList.setDisabled(id, has && viewWhyNot(item), VIEW_TITLES[item]);
    any ||= has;
  }
  modeList.showGroup('weather', any);
  $('cloudSpeedField').hidden = !viewOn('clouds');
  $('cloudSpeed').value = clouds.speed;
  $('cloudSpeedOut').value = clouds.speed ? `${clouds.speed}× wind speed` : 'Still';
}

function syncWeatherPanel() {
  $('weatherOn').checked = state.weatherOn;
  $('weatherQuick').setAttribute('aria-pressed', String(state.weatherOn));
  document.querySelector('[data-act="weather"]').setAttribute('aria-pressed', String(state.weatherPanel));
  syncViewChecks();
  if (!state.weatherPanel) return;
  const loc = activeLocation(), e = site.epw;
  // Without a location, the location dialog: it takes a weather file too.
  $('weatherAdd').hidden = !!e;
  $('weatherAdd').textContent = loc ? 'Add EPW' : 'Set location';
  $('weatherAdd').title = loc ? 'Attach a weather file (EPW): its weather, clouds and haze' : 'Set the site location, for the sun and the sky. A weather file can set it too';
  const cells = [...(loc ? sunCells() : []), ...(loc && e ? ['<span class="rule"></span>'] : []), ...(e ? weatherCells() : [])];
  $('weatherRead').hidden = !cells.length;
  $('weatherRead').innerHTML = cells.join('');
  // Minimised, the widget keeps one row: the weather's first (temperature, humidity, wind), or the sun's.
  const kids = [...$('weatherRead').children], first = e ? kids.length - 6 : 0;
  kids.forEach((k, i) => k.classList.toggle('min-row', i >= first && i < first + 3));
}

const cell = (title, icon, text) => `<span title="${title}">${icon}${text}</span>`;
const reading = (x, d, unit) => (x === null ? '—' : `<span><b>${x.toFixed(d)}</b>${unit}</span>`);

// The sun at the location: sunrise and sunset, altitude and azimuth, each drawn in its icon.
function sunCells() {
  const p = sunPosition(), up = p.altitude > -0.83;
  const riseIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 19h20M6.5 19a5.5 5.5 0 0 1 11 0M12 3.5v7M9.2 6.3 12 3.5l2.8 2.8"/></svg>';
  const days = p.polar
    ? cell(p.polar === 'day' ? 'The sun is up all day' : 'The sun is down all day', riseIcon, `<span class="two"><b>${p.polar === 'day' ? 'Up' : 'Down'}</b><span>all day</span></span>`)
    : cell('Sunrise and sunset', riseIcon, `<span class="two"><span>↑ <b>${fmtHour(p.sunrise)}</b></span><span>↓ <b>${fmtHour(p.sunset)}</b></span></span>`);
  // Altitude: the sun on a ray up from the horizon, at its angle (down to 20° below).
  const a = (Math.max(-20, Math.min(90, p.altitude)) * Math.PI) / 180, at = (r) => [4 + r * Math.cos(a), 17 - r * Math.sin(a)].map((v) => v.toFixed(2)).join(' ');
  const altIcon = `<svg viewBox="0 0 24 24" aria-hidden="true" class="${up ? '' : 'down'}"><path d="M2 17h20"/><path d="M11 17A7 7 0 0 ${a < 0 ? 1 : 0} ${at(7)}"/><path d="M4 17L${at(14)}"/><circle class="sun-dot" cx="${at(14).split(' ')[0]}" cy="${at(14).split(' ')[1]}" r="2.6"/></svg>`;
  const alt = cell(up ? `Sun altitude: ${p.altitude.toFixed(1)}° above the horizon` : `Sun altitude: ${(-p.altitude).toFixed(1)}° below the horizon`, altIcon, `<b>${p.altitude.toFixed(0)}°</b>`);
  // Azimuth: the sun round a compass, north up.
  const z = (p.azimuth * Math.PI) / 180, zx = (12 + 7.5 * Math.sin(z)).toFixed(2), zy = (12 - 7.5 * Math.cos(z)).toFixed(2), dir = COMPASS[Math.round(p.azimuth / 22.5) % 16];
  const azIcon = `<svg viewBox="0 0 24 24" aria-hidden="true" class="${up ? '' : 'down'}"><circle cx="12" cy="12" r="10"/><path d="M12 12L${zx} ${zy}"/><circle class="sun-dot" cx="${zx}" cy="${zy}" r="2.6"/></svg>`;
  const az = cell(`Sun azimuth: ${p.azimuth.toFixed(1)}° from north (${dir}). The dot is the sun, with north up.`, azIcon, `<b>${p.azimuth.toFixed(0)}°</b> <span class="unit">${dir}</span>`);
  return [days, alt, az];
}

// The weather file at the date and time (interpolated): air, humidity and wind; cloud and radiation.
function weatherCells() {
  const e = site.epw, S = state.sun, { month, day } = dateFromDayOfYear(EPW_YEAR, S.doy);
  const w = e.at(month, day, S.hour), v = (x, d = 0) => (x === null ? '—' : x.toFixed(d));
  const sky = weatherSky(e, S.doy, S.hour, activeLocation() ? sunPosition().altitude : 30);
  const blowing = w.windSpeed >= 0.05 && w.windDirection !== null; // null >= 0.05 is false
  const windTitle = blowing ? `Wind from ${COMPASS[Math.round(w.windDirection / 22.5) % 16]} (${v(w.windDirection)}°). The arrow points the way it blows, with north up.` : 'Wind';
  // The file gives the direction the wind comes from; the arrow points the way it goes.
  const needle = blowing ? `<path class="needle" transform="rotate(${(w.windDirection + 180).toFixed(1)} 12 12)" d="M12 5.5 15.5 18 12 15.6 8.5 18Z"/>` : '';
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const cloudTitle = !sky || sky.source === 'none' ? 'Cloud cover: none in the weather file'
    : sky.source === 'radiation' ? 'Cloud cover, estimated: this file has no usable cloud observations, so it is worked out from the share of diffuse light, by day, and filled in overnight'
      : 'Cloud cover, observed: total sky cover from the weather file';
  const cover = !sky || sky.source === 'none' ? '—' : `<span><b>${Math.round(sky.cover * 10)}</b><span class="unit">/10</span></span>`;
  const wm2 = ' <span class="unit">W/m²</span>';
  return [
    cell('Air temperature', svg('<path d="M14 14.76V5a2 2 0 0 0-4 0v9.76a4 4 0 1 0 4 0Z"/>'), reading(w.dryBulb, 1, ' °C')),
    cell('Relative humidity', svg('<path d="m12 2.7 5.66 5.66a8 8 0 1 1-11.31 0Z"/>'), reading(w.relativeHumidity, 0, '%')),
    cell(windTitle, svg(`<circle cx="12" cy="12" r="10"/>${needle}`), w.windSpeed !== null && w.windSpeed < 0.05 ? '<b>Calm</b>' : reading(w.windSpeed, 1, ' m/s')),
    cell(cloudTitle, svg('<path d="M7 18a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 9.5a4.25 4.25 0 0 1 .25 8.5z"/>'), cover),
    cell(`Global horizontal radiation: ${v(w.globalHorizontal)} W/m², of which diffuse horizontal ${v(w.diffuseHorizontal)} W/m²`,
      svg('<circle cx="12" cy="6" r="3"/><path d="M3 21h18M7 12.5v5M12 12.5v5M17 12.5v5"/>'), reading(w.globalHorizontal, 0, wm2)),
    cell('Direct normal radiation: the sun\'s beam, on a surface facing it', svg('<circle cx="17" cy="7" r="3"/><path d="M14.5 9.5 4.5 19.5M4.5 19.5h4.5M4.5 19.5V15"/>'), reading(w.directNormal, 0, wm2)),
  ];
}

function setSun(changes) {
  Object.assign(state.sun, changes);
  syncDateWeather();
  windTool?.sync();
  redraw();
}

// The Date and Time widgets drop down from their buttons in the top bar, one at a time. They close
// with their button, their ×, Esc, or a click anywhere else (a right-click menu of theirs aside).
const DROP_BUTTON = { datePanel: '[data-act="date"]', timePanel: '[data-act="time"]' };
function placeDropWidget(id) {
  const p = $(id);
  if (p.hidden) return;
  const r = document.querySelector(DROP_BUTTON[id]).getBoundingClientRect(), w = p.offsetWidth;
  p.style.top = `${Math.round(r.bottom + 10)}px`;
  // Centred under its button, kept on screen.
  p.style.left = `${Math.round(Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2)))}px`;
}
function setDropWidget(id, open) {
  if (open) for (const other of Object.keys(DROP_BUTTON)) if (other !== id && state[other]) setDropWidget(other, false);
  state[id] = open;
  $(id).hidden = !open;
  placeDropWidget(id);
  syncDateWeather();
}
function toggleDatePanel() { setDropWidget('datePanel', !state.datePanel); }
function toggleTimePanel() { setDropWidget('timePanel', !state.timePanel); }
function bindDropWidgets() {
  window.addEventListener('pointerdown', (e) => {
    for (const id of Object.keys(DROP_BUTTON)) {
      if (!state[id] || $(id).contains(e.target) || e.target.closest(`${DROP_BUTTON[id]}, #layerMenu`)) continue;
      setDropWidget(id, false);
    }
  }, true);
  window.addEventListener('keydown', (e) => {
    const id = Object.keys(DROP_BUTTON).find((k) => state[k]);
    if (e.key !== 'Escape' || !id || !$('layerMenu').hidden) return;
    e.preventDefault(); e.stopPropagation();
    setDropWidget(id, false);
    document.querySelector(DROP_BUTTON[id]).focus();
  }, true);
  window.addEventListener('resize', () => Object.keys(DROP_BUTTON).forEach(placeDropWidget));
}

// Runs the time through the day: from just before sunrise to just after sunset at the location.
function toggleDatePlay() {
  if (sunAnim) { cancelAnimationFrame(sunAnim); sunAnim = 0; drawSunHeads(); return; }
  let last = performance.now();
  const step = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const p = activeLocation() ? sunPosition() : {};
    const start = p.sunrise != null ? p.sunrise - 0.25 : 0, end = p.sunset != null ? p.sunset + 0.25 : 24;
    let h = state.sun.hour + dt * 1.2; // 1.2 hours a second
    if (h > end || h < start) h = start;
    setSun({ hour: h });
    sunAnim = requestAnimationFrame(step);
  };
  sunAnim = requestAnimationFrame(step);
  drawSunHeads();
}

function bindDateWeather() {
  $('dateDay').addEventListener('input', (e) => setSun({ doy: +e.target.value }));
  $('dateHour').addEventListener('input', (e) => setSun({ hour: +e.target.value }));
  for (const id of ['dateDay', 'dateHour']) $(id).addEventListener('change', saveViewState);
  // Right-click the date or time (its toolbar button or slider) for its usual values, and the user's own. Those are kept
  // for this machine, for every model; + adds the value showing, × removes one. Values are whole
  // numbers: the day of the year, or the minute of the day.
  const presetMenu = ({ key, fixed, now, name, go, valid }) => {
    const load = () => { try { return JSON.parse(localStorage.getItem(key) || '[]').filter(valid); } catch (err) { return []; } };
    const save = (list) => { try { localStorage.setItem(key, JSON.stringify(list)); } catch (err) { /* storage unavailable */ } };
    const at = (label, v) => ({ label, run: () => { go(v); saveViewState(); } });
    const open = (pos) => {
      const mine = load(), has = mine.includes(now) || fixed.some((f) => f.v === now);
      const items = fixed.map((f) => at(f.label, f.v));
      if (mine.length) items.push('-', ...mine.map((v) => ({ ...at(name(v), v), remove: () => { save(load().filter((w) => w !== v)); open(pos); } })));
      showMenu('Go to', items, pos, { add: { label: '+', title: has ? `${name(now)} is already in this list` : `Add ${name(now)} to this list`, disabled: has,
        run: () => { save([...load(), now].sort((a, b) => a - b)); open(pos); } } });
    };
    return open;
  };
  // Each slider's whole field takes the menu, and so does its toolbar button.
  const onMenu = (els, show) => {
    for (const el of els) el.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); show(e); });
  };
  onMenu([$('dateSliderField'), document.querySelector('[data-act="date"]')], (e) => {
    const fixed = [[3, 21, 'equinox'], [6, 21, 'solstice'], [9, 23, 'equinox'], [12, 21, 'solstice']].map(([m, d, what]) => {
      const v = dayOfYear(EPW_YEAR, m, d);
      return { v, label: `${dayFull(v)} · ${what}` };
    });
    presetMenu({ key: '3dm-viewer-dates', fixed, now: Math.round(state.sun.doy), name: dayFull, valid: (d) => d >= 1 && d <= 365,
      go: (doy) => setSun({ doy }) })([e.clientX, e.clientY]);
  });
  onMenu([$('timeSliderField'), document.querySelector('[data-act="time"]')], (e) => {
    const noon = activeLocation() ? sunPosition().noon : null, clock = (m) => fmtClock(m / 60);
    const fixed = noon != null ? [{ v: Math.round(noon * 60), label: `Solar noon · ${fmtHour(noon)}` }] : [];
    presetMenu({ key: '3dm-viewer-times', fixed, now: Math.round(state.sun.hour * 60), name: clock, valid: (m) => m >= 0 && m <= 1440,
      go: (m) => setSun({ hour: m / 60 }) })([e.clientX, e.clientY]);
  });
  bindPickers();
  document.querySelector('[data-act="weather"]').addEventListener('click', toggleWeatherPanel);
  $('weatherClose').addEventListener('click', () => state.weatherPanel && toggleWeatherPanel());
  $('weatherAdd').addEventListener('click', () => (activeLocation() ? openAttachDialog() : openLocationDialog()));
  $('cloudSpeed').addEventListener('input', (e) => { clouds.speed = +e.target.value; savePrefs(); syncWeatherPanel(); redraw(); });
  $('weatherOn').addEventListener('change', (e) => setWeatherOn(e.target.checked));
  $('weatherQuick').addEventListener('click', () => setWeatherOn(!state.weatherOn));
  $('weatherCombo').addEventListener('click', (e) => { if (e.target === e.currentTarget) toggleWeatherPanel(); }); // the gaps round the icon
  syncDateWeather();
}

// The Weather widget: the sun and the weather file at the Date and Time widgets' date and time, and what to show.
function toggleWeatherPanel() {
  state.weatherPanel = !state.weatherPanel;
  $('weatherPanel').hidden = !state.weatherPanel;
  syncDateWeather();
}

// "UTC", "UTC+3", "UTC−3:30".
function fmtUtc(h) {
  const a = Math.abs(h), m = Math.round((a % 1) * 60);
  return h === 0 ? 'UTC' : `UTC${h > 0 ? '+' : '−'}${Math.floor(a)}${m ? ':' + String(m).padStart(2, '0') : ''}`;
}

// ---------------------------------------------------------------------------------------------
// Site location and weather file. Three sources: a custom location (typed in or a city), the
// weather file's and the open Rhino file's. The one chosen with "Use this location" is used;
// until a choice is made, the first that is set, in that order. With none, there is no location
// and the sun cannot be turned on.
//
// The custom location, the weather file and the choice belong to the open model: opening another
// model clears them, and only those linked to it (in its recent files entry) come back with it.

const LOCATION_KINDS = { custom: 'custom location', city: 'city', epw: 'from the weather file', file: 'from the Rhino file' };
const fmtCoords = (lat, lon) => `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(2)}° ${lon < 0 ? 'W' : 'E'}`;
const epwById = (id) => site.epws.find((e) => e.id === id) ?? null;
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

// The location source for a Rhino file in the model: 'file' for the first file, 'file:<n>' for the next.
const fileUse = (k) => (k ? `file:${k}` : 'file');
// The Rhino files that set a location: [{ name, location, use }].
function fileLocations() {
  return (model?.locations || []).map((x, k) => ({ name: x.name, location: x.location, use: fileUse(k) })).filter((x) => x.location);
}

// { lat, lon, utcOffset, name, kind, use } for one location source (use: 'custom', 'city', 'file',
// 'file:<n>' or 'epw:<id>'), or null when it has no location.
function locationOf(use) {
  if (use === 'custom') return site.custom && { ...site.custom, name: null, kind: 'custom', use };
  if (use === 'city') return site.city && { ...site.city, kind: 'city', use };
  if (use?.startsWith('epw:')) {
    const ep = epwById(use.slice(4)), e = ep && !ep.off ? ep.location : null;
    return e?.known ? { lat: e.lat, lon: e.lon, utcOffset: e.utcOffset ?? Math.round(e.lon / 15), name: e.name, kind: 'epw', use } : null;
  }
  const k = use === 'file' ? 0 : use?.startsWith('file:') ? +use.slice(5) : -1;

  const f = k >= 0 ? model?.locations?.[k]?.location : null;
  return f ? { lat: f.lat, lon: f.lon, utcOffset: f.utcOffset, name: null, kind: 'file', use: fileUse(k) } : null;
}
const activeLocation = () => (site.use && locationOf(site.use)) || locationOf('custom') || locationOf('city')
  || (site.epw && locationOf(`epw:${site.epw.id}`)) || (fileLocations()[0] && locationOf(fileLocations()[0].use));

function applyLocation() {
  const A = activeLocation();
  if (A) Object.assign(state.sun, { lat: +A.lat.toFixed(5), lon: +A.lon.toFixed(5), utcOffset: A.utcOffset });
  $('btnLocation').classList.toggle('set', !!A);
  $('locName').textContent = A ? A.name || fmtCoords(A.lat, A.lon) : 'Set location';
  $('btnLocation').title = A ? `${A.name ? fmtCoords(A.lat, A.lon) + ', ' : ''}${fmtUtc(A.utcOffset)}, ${LOCATION_KINDS[A.kind]}. Click to change the location.`
    : 'Set the site location';
  const e = site.epw;
  $('btnWeather').classList.toggle('set', !!e);
  $('btnWeather').title = e ? `Weather data source: ${e.fileName}` : 'Weather data source: none yet. Attach a weather file (EPW) first';
  locationDialog?.refresh();
  weatherDialog?.refresh();
  refreshAttached();
  syncDateWeather();
  redraw();
}

// Save a change to the open project's settings. Typing saves once the typing pauses.
let linkTimer = 0, linkPending = null; // { projectId, changes }
function linkToModel(changes, delay = 0) {
  const id = openProjectId();
  if (!id) return;
  if (linkPending && linkPending.projectId !== id) flushLinks();
  linkPending = { projectId: id, changes: { ...linkPending?.changes, ...changes } };
  clearTimeout(linkTimer);
  if (delay) linkTimer = setTimeout(flushLinks, delay); else flushLinks();
}
function flushLinks() {
  clearTimeout(linkTimer);
  const p = linkPending;
  linkPending = null;
  if (p) Recent.link(p.projectId, p.changes).then(renderRecent);
}

// The location source picked in the Set location list. A weather file's location also makes it the
// weather data source.
function useLocation(use) {
  site.use = use;
  if (use.startsWith('epw:')) site.epw = epwById(use.slice(4));
  linkToModel({ use, weather: site.epw?.id ?? null });
  applyLocation();
}

function setCustomLocation(c, typing = false) {
  site.custom = c;
  site.use = 'custom';
  linkToModel({ custom: c, use: 'custom' }, typing ? 400 : 0);
  applyLocation();
}

function setCity(c) {
  site.city = c;
  useLocation('city');
}

// The weather data source: one of the attached weather files, or null. Its weather shows in the Weather widget.
function setWeather(epw) {
  site.epw = epw;
  linkToModel({ weather: epw?.id ?? null });
  applyLocation();
}

// The weather files as the model keeps them: a copy of each, with its id.
const epwLinks = () => site.epws.map((e) => ({ id: e.id, name: e.fileName, bytes: e.bytes, off: !!e.off }));

// A weather file (EPW) attached from the Attach files dialog or dropped onto the window. A new one
// becomes the weather data source, and sets the location straight away when it has one.
async function attachEpw(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (site.epws.some((e) => e.fileName === file.name && e.bytes.length === bytes.length)) { notice(`${file.name} is already attached.`, false, 3000); return; }
  let epw;
  try { epw = EPW.fromBytes(bytes, file.name); }
  catch (e) { notice(`Could not read ${file.name}: ${e.message}`, true); return; }
  Object.assign(epw, { id: newId(), bytes });
  site.epws.push(epw);
  site.epw = epw;
  if (epw.location.known) site.use = `epw:${epw.id}`;
  linkToModel({ epws: epwLinks(), weather: epw.id, use: site.use });
  applyLocation();
  syncResults();
  if (!epw.location.known) notice(`${file.name} has no usable latitude and longitude, so it does not set the location. Its weather is still shown.`);
  else notice(`Location and weather from ${file.name}.`, false, 3000);
}

// Detaches a weather file. The weather data source and the location fall back to another, if there is one.
function removeEpw(id) {
  site.epws = site.epws.filter((e) => e.id !== id);
  if (site.epw?.id === id) site.epw = site.epws[0] ?? null;
  if (site.use === `epw:${id}`) site.use = null;
  linkToModel({ epws: epwLinks(), weather: site.epw?.id ?? null, use: site.use });
  applyLocation();
  syncResults();
}

// The weather file's place and coordinates (or that it has none), as a line of text.
const epwSub = (e) => (e.location.known ? `${fmtCoords(e.location.lat, e.location.lon)} · ${fmtUtc(e.location.utcOffset ?? 0)}` : 'No usable latitude and longitude');

// Weather data source dialog: which of the attached weather files gives the weather. Other kinds of
// weather data will be listed here too, when they can be imported.
let weatherDialog = null;
function openWeatherDialog() {
  if (weatherDialog) return;
  const wrap = document.createElement('div');
  wrap.className = 'loc-dlg';
  wrap.innerHTML = `
    <div class="choice-holder" data-el="list"></div>
    <div class="loc-actions" data-el="empty"><span class="fine">No weather files attached.</span><button class="btn small" data-el="attach">Attach files…</button></div>`;
  const el = (k) => wrap.querySelector(`[data-el="${k}"]`);
  const list = new ChoiceList({ label: 'Weather data source', onPick: (id) => setWeather(epwById(id)) });
  el('list').append(list.el);
  el('attach').addEventListener('click', openAttachDialog);
  const refresh = () => {
    list.setGroups([{ items: site.epws.filter((e) => !e.off).map((e) => ({ id: e.id, label: e.fileName, sub: epwSub(e), title: `Weather from ${e.fileName}` })) }]);
    list.setActive(site.epw?.id ?? '');
    el('list').hidden = !site.epws.length;
    el('empty').hidden = !!site.epws.length;
  };
  refresh();
  weatherDialog = { refresh };
  Dialog.open({ title: 'Weather data source', body: wrap, buttons: [{ label: 'Done', value: true, primary: true }], width: 420 })
    .then(() => { weatherDialog = null; });
}

// ---------------------------------------------------------------------------------------------
// Results files (results.js)

const resultLinks = () => results.map(({ id, name, size, off }) => ({ id, name, size, off: !!off }));

// A results file is active (used in the view) unless it is turned off in the Attach files dialog.
function setResultOn(id, on) {
  const r = results.find((x) => x.id === id);
  if (!r) return;
  r.off = !on;
  linkToModel({ results: resultLinks() });
  syncResults();
}

async function addResultsFile(file) {
  if (!model) { notice(`Open a model first, then add ${file.name} to it.`, true); return; }
  if (results.some((r) => r.name === file.name && r.size === file.size)) { notice(`${file.name} is already added.`, false, 3000); return; }
  const m = model, bytes = new Uint8Array(await file.arrayBuffer());
  let parsed;
  try { parsed = parseResultsFile(bytes, file.name); }
  catch (e) { notice(`Could not read ${file.name}: ${e.message}`, true); return; }
  if (!parsed) { notice(`${file.name} isn't a kind of results file the viewer can read.`, true); return; }
  if (m !== model) return;
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  results.push({ id, name: file.name, size: file.size, ...parsed });
  syncResults();
  notice(`${file.name}: ${parsed.parser.name}.`, false, 3000);
  if (m.projectId) {
    try { await Recent.putResult(id, bytes); }
    catch (e) { notice(`${file.name} could not be stored with this model, so it won't come back when you reopen it.`, true); return; }
    if (m === model) linkToModel({ results: resultLinks() });
  }
}

function removeResultsFile(id) {
  results = results.filter((r) => r.id !== id);
  linkToModel({ results: resultLinks() });
  Recent.dropResults([id]);
  syncResults();
}

// Everything that shows the attached files follows the lists.
function syncResults() {
  const names = [...site.epws.map((e) => e.fileName), ...results.map((r) => r.name)];
  $('btnResultsFiles').classList.toggle('set', names.length > 0);
  $('btnResultsFiles').title = names.length ? `Attached: ${names.join(', ')}` : 'Attach files: weather (EPW) and results files';
  $('btnResults').hidden = !results.some((r) => r.data && !r.off);
  fillStreamlines();
  fillMaps();
  fillResultsMenu();
  refreshAttached();
  redraw();
}

// Attach files help: the kinds of file that can be attached.
function showAttachHelp() {
  Dialog.open({ title: 'Attach files', html: true, width: 420, body: `<p>Files attached to the open model are only read, never changed. Three kinds can be attached:</p>
    <p><b>Weather files (.epw)</b>: EnergyPlus weather, with the location in its header. The weather data source is the one that gives the weather in the Weather widget and drives the UTCI. A file with a usable location can also set the site location.</p>
    <p><b>CFD streamlines (.csv)</b>: a CFX export with <i>[Name]</i>, <i>[Data]</i> and <i>[Lines]</i> sections. The streamlines are drawn on the model, coloured by velocity against the Lawson comfort criteria. Open them from Results.</p>
    <p><b>CFD map (.csv)</b>: a CFX export of results on a surface, with <i>[Name]</i>, <i>[Data]</i> and <i>[Faces]</i> sections. Each map is drawn on the model, and a result is chosen for it from Results. Hover over a map to read its values.</p>
    <p>Drop files onto the window to attach them too.</p>` });
}

// Attach files dialog: the Rhino files in the open model's project (one is open, the others are
// chosen to open), the weather files and results files attached to the model, and which parser
// read each results file.
let attachDialog = null;
function openAttachDialog() {
  if (attachDialog) return;
  const wrap = document.createElement('div');
  wrap.className = 'loc-dlg';
  wrap.innerHTML = `
    <div class="res-list" data-el="list"></div>
    <div class="loc-actions"><button class="btn small" data-el="pick">Attach files…</button></div>
    <input type="file" multiple data-el="input" hidden>`;
  const el = (k) => wrap.querySelector(`[data-el="${k}"]`);
  const types = [...new Set(['.epw', '.3dm', ...RESULT_PARSERS.flatMap((p) => p.extensions)])];
  el('input').accept = types.join(',');
  const route = (f, handle) => (/\.epw$/i.test(f.name) ? attachEpw(f) : /\.3dm$/i.test(f.name) ? attachRhinoFile(f, handle) : addResultsFile(f));
  el('pick').addEventListener('click', async () => {
    // With the file picker, each file comes with a handle, so an attached Rhino file can be reopened later.
    if (!Recent.supported) { el('input').click(); return; }
    let handles;
    try { handles = await window.showOpenFilePicker({ multiple: true, types: [{ description: 'Weather, Rhino and results files', accept: { 'application/octet-stream': types } }] }); }
    catch (e) { return; } // cancelled
    for (const h of handles) route(await h.getFile(), h);
  });
  el('input').addEventListener('change', () => { const files = [...el('input').files]; el('input').value = ''; files.forEach((f) => route(f, null)); });
  // A row: its name and detail, a Remove button (remove), and a checkbox (toggle: { label, title, on, change }).
  const row = (name, detail, remove, toggle) => {
    const r = document.createElement('div');
    r.className = 'res-row';
    r.innerHTML = `<div><div>${escapeHtml(name)}</div><div class="fine">${detail}</div></div>${remove ? `<button class="x" aria-label="Remove ${escapeHtml(name)}" title="Remove">×</button>` : ''}`;
    if (remove) r.querySelector('.x').addEventListener('click', remove);
    if (toggle) {
      const label = document.createElement('label'), box = document.createElement('input');
      label.className = 'fine'; label.title = toggle.title;
      box.type = 'checkbox'; box.checked = toggle.on;
      box.addEventListener('change', () => toggle.change(box.checked));
      label.append(box, ' ' + toggle.label);
      r.querySelector('.fine').append(' · ', label);
    }
    return r;
  };
  const refresh = async () => {
    const pid = openProjectId(), project = pid ? (await Recent.list()).find((p) => p.id === pid) : null;
    // Active: a Rhino file is in the view; a weather file is offered as a location or weather source.
    // A Rhino file that could not be found says so, so it can be removed (or attached again).
    const rhino = (project?.files || []).map((f) => row(f.name, missingFiles.has(f.id) ? 'Rhino file · <b>not found</b>' : 'Rhino file', () => detachRhinoFile(f.id),
      { label: 'In view', title: 'Show this file in the view, with the others that are in view', on: !f.off, change: (on) => setRhinoFileOn(f.id, on) }));
    el('list').replaceChildren(
      ...rhino,
      ...site.epws.map((e) => row(e.fileName, `Weather file · ${escapeHtml(epwSub(e))}`, () => removeEpw(e.id),
        { label: 'Active', title: 'Offer this file as a location and weather source', on: !e.off, change: (on) => setEpwOn(e.id, on) })),
      ...results.map((r) => row(r.name, r.parser ? `${escapeHtml(r.parser.name)} · ${escapeHtml(r.parser.describe(r.data))}` : 'Not recognised by any parser', () => removeResultsFile(r.id),
        { label: 'Active', title: 'Show these results in the view', on: !r.off, change: (on) => setResultOn(r.id, on) })),
    );
    if (!rhino.length && !site.epws.length && !results.length) el('list').innerHTML = '<div class="fine">Nothing attached yet.</div>';
  };
  refresh();
  attachDialog = { refresh };
  Dialog.open({ title: 'Attach files', body: wrap, buttons: [{ label: 'Done', value: true, primary: true }], width: 460, help: showAttachHelp })
    .then(() => { attachDialog = null; });
}

// The toolbar's Results menu: one item for each kind of result there is.
let resultsList = null, resultsMenu = null;
function bindResultsMenu() {
  // An item's eye shows or hides what it draws, like its panel's switch; the rest of it opens or closes the panel.
  resultsList = new ChoiceList({ label: 'Results', onPick: (id, e) => {
    if (e.target.closest('.box')) { if (id === 'streamlines') setStreamlinesOn(!state.streamlines.on); else setMapsOn(!state.maps.on); }
    else if (id === 'streamlines') toggleStreamlinesPanel();
    else toggleMapPanel();
  } });
  resultsMenu = new ToolbarMenu($('btnResults'), { label: 'Results' });
  resultsMenu.body.append(resultsList.el);
}
function fillResultsMenu() {
  const items = [];
  if (state.streamlines.lines.length) items.push({ id: 'streamlines', label: 'CFD streamlines', toggle: 'eye' });
  if (state.maps.list.length) items.push({ id: 'map', label: 'CFD map', toggle: 'eye' });
  resultsList.setGroups(items.length ? [{ items }] : []);
  syncResultsMenu();
}
function syncResultsMenu() {
  const sync = (id, { on, panel }) => {
    if (!resultsList.item(id)) return;
    resultsList.setChecked(id, on);
    resultsList.setOpen(id, panel);
  };
  sync('streamlines', state.streamlines);
  sync('map', state.maps);
}

// A colour scale's legend, as HTML, with a dropdown when its metric has other scales to pick from.
function colourLegendHtml(scale, title, unit) {
  const L = ColourScales.legend(scale), all = scale.metric ? ColourScales.forMetric(scale.metric) : [];
  const bar = L.cells ? L.cells.map((c) => `<span style="background:${c.color}" title="${escapeHtml(c.label)}"></span>`).join('') : `<span style="background:${L.gradient}"></span>`;
  const ticks = L.ticks.map((t) => `<span class="${t.at <= 0 ? 'first' : t.at >= 1 ? 'last' : ''}" style="left:${(t.at * 100).toFixed(1)}%">${t.text}</span>`).join('');
  return `<div class="res-legend"><div class="res-legend-head"><span>${escapeHtml(title)}</span><span>${escapeHtml(unit || '')}</span></div>
    ${all.length > 1 ? `<select data-metric="${scale.metric}" aria-label="Colour scale for ${escapeHtml(title)}" title="Colour scale, used for this kind of data across the viewer">${all.map((s) => `<option value="${s.id}"${s === scale ? ' selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}</select>` : ''}
    <div class="res-scale">${bar}</div><div class="res-ticks">${ticks}</div></div>`;
}

// The CFD streamlines panel, and the lines it shows: one file's at a time, all of them.
function toggleStreamlinesPanel() {
  state.streamlines.panel = !state.streamlines.panel;
  $('streamlinesPanel').hidden = !state.streamlines.panel;
  syncResultsMenu();
}

function setStreamlinesOn(on) {
  state.streamlines.on = on;
  syncStreamlines();
  saveViewState();
  redraw();
}

function fillStreamlines() {
  const SL = state.streamlines, files = model ? results.filter((r) => r.parser?.id === 'cfdStreamlines' && !r.off) : [];
  const all = files.flatMap((file) => file.data.streamlines.map((line) => ({ file, line })));
  const wind = ColourScales.preferred('windSpeed');
  const v = model && all.length ? streamlineVertices(all.map((a) => a.line), model.metresPerUnit, model.origin, (speed) => ColourScales.colour(wind, speed), (i) => SL.reversed.has(all[i].file.name)) : null;
  setHtml($('streamlineLegend'), all.length ? colourLegendHtml(wind, 'Velocity', ColourScales.metrics.windSpeed.unit) : '');
  renderer.setResultLines(v);
  // SL.lines: one for each file, with the ranges of all its polylines; its key is the file's name.
  SL.lines = files.map((file) => ({ key: file.name, ranges: all.flatMap((a, i) => (a.file === file ? v.ranges[i] : [])) }));
  if (SL.panel && !all.length) toggleStreamlinesPanel();
  // One file at a time: the first that is on (or the first of all) stays on, the rest go off.
  const shown = SL.lines.find((l) => !SL.off.has(l.key)) || SL.lines[0];
  SL.off = new Set(SL.lines.filter((l) => l !== shown).map((l) => l.key));
  const dropdown = $('streamlinePick');
  dropdown.replaceChildren(...files.map((file, i) => {
    const n = file.data.streamlines.reduce((s, l) => s + l.polylines.length, 0), o = new Option(file.name.replace(/\.[^.]+$/, ''), String(i));
    o.title = `${file.name}: ${n.toLocaleString()} ${n === 1 ? 'polyline' : 'polylines'}`;
    return o;
  }));
  syncStreamlines();
}

// Shows one file's streamlines, and no other file's.
function pickStreamlines(i) {
  const SL = state.streamlines, l = SL.lines[i];
  if (!l) return;
  SL.off = new Set(SL.lines.filter((x) => x !== l).map((x) => x.key));
  syncStreamlines();
  saveViewState();
  redraw();
}

function syncStreamlines() {
  const SL = state.streamlines;
  $('streamlinesOn').checked = SL.on;
  syncResultsMenu();
  const i = SL.lines.findIndex((l) => !SL.off.has(l.key));
  if (i >= 0) $('streamlinePick').value = String(i);
  $('streamlineReverse').checked = i >= 0 && SL.reversed.has(SL.lines[i].key);
}

// The CFD map panel, and the maps it shows.
const resultScale = (r) => (r.metric ? ColourScales.preferred(r.metric) : (r.dataScale ||= ColourScales.fromData(r.values)));
const resultUnit = (r) => (r.metric ? ColourScales.metrics[r.metric].unit : r.unit);
const pickedResult = (m) => m.map.results.find((r) => r.name === state.maps.picked[m.key]) || m.map.results[0];

// The map's height slider: 5 m down to 50 m up, on a log scale (of 1 + metres) mirrored about 0, so
// small moves are easy to make near the ground either way. The slider runs -456 to 1000 (1000 is
// 50 m; the same scale reaches 5 m at 456); heights are rounded to the centimetre.
const MAP_Z_MAX = 50, MAP_Z_MIN = -5;
const mapZFromSlider = (t) => Math.sign(t) * Math.round((Math.pow(MAP_Z_MAX + 1, Math.abs(t) / 1000) - 1) * 100) / 100;
const mapZSlider = (z) => Math.sign(z) * Math.round((Math.log(1 + Math.abs(z)) / Math.log(MAP_Z_MAX + 1)) * 1000);

function toggleMapPanel() {
  state.maps.panel = !state.maps.panel;
  $('mapPanel').hidden = !state.maps.panel;
  syncResultsMenu();
}

function setMapsOn(on) {
  state.maps.on = on;
  syncMaps();
  hover?.refresh();
  saveViewState();
  redraw();
}

function showMapResult(i) {
  const m = state.maps.list[i], r = pickedResult(m);
  renderer.setMapResult(i, cfdMapValues(r), ColourScales.ramp(resultScale(r)));
}

function fillMaps() {
  const M = state.maps, files = model ? results.filter((r) => r.parser?.id === 'cfdMap' && !r.off) : [];
  M.list = files.flatMap((file) => file.data.maps.map((map) => ({ key: `${file.name}|${map.name}`, map, file,
    label: files.length > 1 ? `${map.name} · ${file.name}` : map.name })));
  renderer.setResultMaps(M.list.map(({ map }) => ({ pos: cfdMapVertices(map, model.metresPerUnit, model.origin), indices: map.indices })));
  M.list.forEach((_, i) => showMapResult(i));
  if (M.panel && !M.list.length) toggleMapPanel();
  // One map at a time: the first that is on (or the first of all) stays on, the rest go off.
  const shown = M.list.find((m) => !M.off.has(m.key)) || M.list[0];
  for (const m of M.list) if (m !== shown) M.off.add(m.key); else M.off.delete(m.key);
  // The dropdown: every result of every map, as "file · map: result [unit]", leaving out the map's
  // name when the file's name already has it (June1030am_Ground1500.csv, map Ground1500).
  const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const mapName = (m) => {
    const file = m.file.name.replace(/\.[^.]+$/, '');
    return squash(file).includes(squash(m.map.name)) ? file : `${file} · ${m.map.name}`;
  };
  $('mapPick').replaceChildren(...M.list.flatMap((m, i) => m.map.results.map((r) => {
    const unit = resultUnit(r);
    return new Option(`${M.list.length > 1 ? `${mapName(m)}: ` : ''}${r.name}${unit ? ` [${unit}]` : ''}`, `${i}|${r.name}`);
  })));
  syncMaps();
}

// Shows one map's result, and no other map.
function pickMap(value) {
  const M = state.maps, bar = value.indexOf('|'), i = +value.slice(0, bar), m = M.list[i];
  if (!m) return;
  for (const x of M.list) if (x === m) M.off.delete(x.key); else M.off.add(x.key);
  M.picked[m.key] = value.slice(bar + 1);
  showMapResult(i);
  syncMaps(); hover?.refresh(); saveViewState(); redraw();
}

function syncMaps() {
  const M = state.maps;
  $('mapOn').checked = M.on;
  syncResultsMenu();
  $('mapZ').value = mapZSlider(M.z);
  $('mapZOut').value = `${M.z > 0 ? '+' : ''}${M.z.toFixed(Math.abs(M.z) < 10 ? 2 : 1)} m`;
  const i = M.list.findIndex((m) => !M.off.has(m.key));
  if (i >= 0) $('mapPick').value = `${i}|${pickedResult(M.list[i]).name}`;
  // The legend of the result shown (the dropdown names it).
  setHtml($('mapLegends'), M.list.filter((m) => !M.off.has(m.key)).map((m) => {
    const r = pickedResult(m);
    return colourLegendHtml(resultScale(r), r.name, resultUnit(r));
  }).join(''));
}

// A colour scale picked for a kind of data applies wherever that data is shown.
function setColourScale(metric, id) {
  ColourScales.choices[metric] = id;
  savePrefs();
  state.maps.list.forEach((m, i) => { if (pickedResult(m).metric === metric) showMapResult(i); });
  syncMaps();
  if (metric === 'windSpeed') fillStreamlines();
  windTool?.recolour();
  syncComfortPanel();
  redraw();
}

// The CFD maps' part of the readout under the cursor (see bindHover): every result of the map
// there, the one shown in bold with its colour, and its band (such as the Lawson criteria).
function readMapAt(h) {
  const m = h.map !== undefined ? state.maps.list[h.map] : null;
  const f = m && cfdMapFind(m.map, (h.p[0] + model.origin[0]) * model.metresPerUnit, (h.p[1] + model.origin[1]) * model.metresPerUnit, (h.p[2] + model.origin[2]) * model.metresPerUnit - state.maps.z);
  if (!f) return null;
  const picked = pickedResult(m), num = (v) => v.toFixed(Math.abs(v) < 10 ? 2 : 1);
  let band = null;
  const rows = m.map.results.map((r) => {
    const v = cfdMapValueAt(r, f), scale = resultScale(r), unit = resultUnit(r), ok = !Number.isNaN(v);
    if (r === picked && ok) band = ColourScales.label(scale, v);
    return { label: r.name, value: ok ? `${num(v)}${unit ? ` ${unit}` : ''}` : null, swatch: ok ? ColourScales.css(scale, v) : null, on: r === picked };
  });
  return { title: m.map.name, rows, foot: band ? `${picked.name}: ${band}` : null };
}

// Readouts under the cursor (hover.js): one card, with what each widget's results hold at the
// surface under the mouse, in every view, walking and driving too. Quiet while the view is dragged or
// something is picked.
var hover = null; // var: refreshes may come before bindHover runs
function bindHover() {
  hover = createHover({ canvas, el: $('hoverCard'), setHtml, escapeHtml,
    pick: (at, { maps }) => {
      if (!model) return Promise.resolve(null);
      const s = frameState();
      s.pickMaps = maps;
      return renderer.pick(...toDevice(at), camera.viewProj(), s);
    },
    quiet: () => !model || !!drag || pointers.size > 0 || choosingStart() || !!expo.picking || !!state.person.placing || !!measureTool.state.picking,
  });
  hover.add('exposure', { order: 10, live: () => !!(expo.on && expo.shown && expo.res), read: readExposureAt });
  hover.add('wind', { order: 20, live: () => windTool.shown(), read: (h) => (h.id !== undefined ? windTool.readAt(h.p) : null) });
  hover.add('maps', { order: 30, maps: true, live: () => !!model && state.maps.on && state.maps.list.some((m) => !state.maps.off.has(m.key)), read: readMapAt });
}

function bindMapPanel() {
  $('mapOn').addEventListener('change', (e) => setMapsOn(e.target.checked));
  $('mapClose').addEventListener('click', () => state.maps.panel && toggleMapPanel());
  $('mapZ').addEventListener('input', (e) => { state.maps.z = Math.max(MAP_Z_MIN, mapZFromSlider(+e.target.value)); syncMaps(); saveViewState(); redraw(); });
  $('mapPick').addEventListener('change', (e) => pickMap(e.target.value));
  for (const id of ['mapLegends', 'streamlineLegend']) {
    $(id).addEventListener('change', (e) => { if (e.target.dataset.metric) setColourScale(e.target.dataset.metric, e.target.value); });
  }
}

function bindStreamlinesPanel() {
  $('streamlinesOn').addEventListener('change', (e) => setStreamlinesOn(e.target.checked));
  $('streamlinesClose').addEventListener('click', () => state.streamlines.panel && toggleStreamlinesPanel());
  $('streamlinePick').addEventListener('change', (e) => pickStreamlines(+e.target.value));
  $('streamlineReverse').addEventListener('change', (e) => {
    const SL = state.streamlines, l = SL.lines.find((x) => !SL.off.has(x.key));
    if (!l) return;
    if (e.target.checked) SL.reversed.add(l.key); else SL.reversed.delete(l.key);
    fillStreamlines();
    saveViewState();
    redraw();
  });
}

// Set location dialog: one choice of location source, picked from a list. Changes apply as they are made.
let locationDialog = null;
function showLocationHelp() {
  Dialog.open({ title: 'Location', html: true, width: 400, body: `<p>The site location places the sun and sets the clock's UTC offset. Pick one source in the list:</p>
    <p><b>Weather file (EPW)</b>: the location in each attached weather file. Attach them with the file icon at the top left, or by dropping an .epw file onto the window.</p>
    <p><b>Rhino file</b>: the location saved in the .3dm file, if it has one.</p>
    <p><b>From city</b>: a city from the list. <b>Custom location</b>: a latitude, longitude and UTC offset that you type.</p>
    <p>Picking a weather file's location also makes that file the weather data source, the one the Weather widget and the UTCI use. It is chosen separately, with the sun-and-cloud button next to the pin.</p>
    <p>The sun needs a location. The choice, the city, the custom location and the weather files belong to the open model, and come back with it when you reopen it from Recent files.</p>` });
}

// The rows of the list: the weather files with a usable location, the Rhino file, a city and a custom location.
function locationGroups() {
  const epw = site.epws.filter((e) => e.location.known && !e.off).map((e) => ({ id: `epw:${e.id}`, label: e.fileName, sub: epwSub(e), title: `Location from ${e.fileName}` }));
  const cityOf = site.city, customOf = site.custom;
  const files = fileLocations();
  const rhino = files.length
    ? files.map(({ name, location, use }) => ({ id: use, label: model.locations.length > 1 ? name : 'Rhino file', sub: fmtCoords(location.lat, location.lon),
      title: `The location saved in ${name}` }))
    : [{ id: 'file', label: 'Rhino file', sub: !model ? 'No file open' : `${model.name} does not set a location`,
      title: 'The location saved in the Rhino file', disabled: 'The Rhino file does not set a location' }];
  return [{ items: [
    ...epw,
    ...rhino,
    { id: 'city', label: 'From city', sub: cityOf ? `${cityOf.name} · ${fmtCoords(cityOf.lat, cityOf.lon)}` : 'No city chosen', title: 'A city from the list',
      disabled: cityOf ? null : 'No city chosen', action: { label: cityOf ? 'Change…' : 'Set city…', title: 'Choose a city', run: openCityDialog } },
    { id: 'custom', label: 'Custom location', sub: customOf ? `${fmtCoords(customOf.lat, customOf.lon)} · ${fmtUtc(customOf.utcOffset)}` : 'Not set', title: 'A latitude, longitude and UTC offset that you type',
      disabled: customOf ? null : 'No custom location set', action: { label: 'Set…', title: 'Type a latitude, longitude and UTC offset', run: openCustomDialog } },
  ] }];
}

function openLocationDialog() {
  if (locationDialog) return;
  const wrap = document.createElement('div');
  wrap.className = 'loc-dlg';
  const intro = document.createElement('div');
  intro.innerHTML = '<b>Choose a location for this model:</b>';
  const hint = document.createElement('div');
  hint.className = 'fine';
  hint.innerHTML = 'Location can also be provided by EPW files. <button class="link">Attach files</button>';
  hint.querySelector('.link').addEventListener('click', openAttachDialog);
  const list = new ChoiceList({ label: 'Set location', onPick: (id) => useLocation(id) });
  wrap.append(intro, hint, list.el);
  let shown = null; // the rows as last built: rebuilt only when what they say changes
  const refresh = () => {
    const groups = locationGroups(), key = JSON.stringify(groups);
    if (key !== shown) { list.setGroups(groups); shown = key; }
    list.setActive(activeLocation()?.use ?? '');
    hint.hidden = site.epws.some((e) => e.location.known && !e.off);
  };
  refresh();
  locationDialog = { refresh };
  Dialog.open({ title: 'Set location', body: wrap, buttons: [{ label: 'Done', value: true, primary: true }], width: 460, help: showLocationHelp })
    .then(() => { locationDialog = null; });
}

// City dialog: search the cities and countries, and pick one. The list closes with the choice.
let cityDialog = null;
function openCityDialog() {
  if (cityDialog) return;
  const wrap = document.createElement('div');
  wrap.className = 'loc-dlg';
  wrap.innerHTML = `<input type="search" class="city-search" placeholder="Search cities and countries" aria-label="Search cities">
    <div class="city-list" role="listbox"></div>
    <div class="fine">The UTC offset is the city's standard time; daylight saving is not applied.</div>`;
  const search = wrap.querySelector('.city-search'), list = wrap.querySelector('.city-list');
  let dlg = null;
  const pick = (name, country, la, lo, off) => { setCity({ lat: la, lon: lo, utcOffset: off, name: `${name}, ${country}` }); dlg?.close(true); };
  const showCities = () => {
    const q = search.value.trim().toLowerCase();
    const hits = CITIES.filter(([n, c]) => !q || n.toLowerCase().includes(q) || c.toLowerCase().includes(q));
    list.innerHTML = hits.length ? '' : '<div class="empty">No matching city. Set a custom location instead.</div>';
    for (const [name, country, la, lo, off] of hits) {
      const b = document.createElement('button');
      b.setAttribute('role', 'option');
      b.innerHTML = '<span></span><span class="n"></span>';
      b.firstChild.textContent = `${name}, ${country}`;
      b.lastChild.textContent = `${la.toFixed(2)}, ${lo.toFixed(2)} · ${fmtUtc(off)}`;
      b.setAttribute('aria-selected', String(site.city?.name === `${name}, ${country}`));
      b.addEventListener('click', () => pick(name, country, la, lo, off));
      list.appendChild(b);
    }
  };
  search.addEventListener('input', showCities);
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.stopPropagation(); list.querySelector('button')?.click(); } });
  showCities();
  cityDialog = true;
  dlg = new Dialog({ title: 'From city', body: wrap, buttons: [], width: 420 });
  dlg.result.then(() => { cityDialog = null; });
}

// Custom location dialog: a latitude, longitude and UTC offset, typed. Each change applies as it is typed.
let customDialog = null;
function openCustomDialog() {
  if (customDialog) return;
  const wrap = document.createElement('div');
  wrap.className = 'loc-dlg';
  wrap.innerHTML = `
    <div class="grid3">
      <label>Latitude<input type="number" data-el="lat" step="0.0001" min="-90" max="90"></label>
      <label>Longitude<input type="number" data-el="lon" step="0.0001" min="-180" max="180"></label>
      <label>UTC offset (h)<input type="number" data-el="utc" step="0.5" min="-12" max="14"></label>
    </div>
    <div class="fine">The UTC offset follows the longitude until you type one. Use the Set location list to pick the location once it is set.</div>`;
  const el = (k) => wrap.querySelector(`[data-el="${k}"]`);
  const lat = el('lat'), lon = el('lon'), utc = el('utc');
  const c = site.custom;
  if (c) { lat.value = c.lat; lon.value = c.lon; utc.value = c.utcOffset; }

  // Typing a latitude and longitude sets the custom location; the UTC offset follows the
  // longitude until one is typed.
  let utcTyped = !!c;
  const typed = () => {
    const a = parseFloat(lat.value), o = parseFloat(lon.value), u = parseFloat(utc.value);
    if (!(Math.abs(a) <= 90 && Math.abs(o) <= 180)) return;
    const followed = Math.round(o / 15);
    if (!utcTyped) utc.value = followed; // shown as the offset in use, until one is typed
    setCustomLocation({ lat: a, lon: o, utcOffset: utcTyped && Math.abs(u) <= 14 ? u : followed, name: null }, true);
  };
  lat.addEventListener('input', typed);
  lon.addEventListener('input', typed);
  utc.addEventListener('input', () => { utcTyped = utc.value !== ''; typed(); });

  customDialog = true;
  const dlg = new Dialog({ title: 'Custom location', body: wrap, buttons: [{ label: 'Done', value: true, primary: true }], width: 420 });
  dlg.result.then(() => { customDialog = null; });
}

// ---------------------------------------------------------------------------------------------
// Pointer / keyboard input

const pointers = new Map();
// Walking on a touch screen: the finger on the thumb stick, kept apart from the ones that look.
let stick = null; // { id, x, y, moved }
const STICK_R = 55;
let drag = null, pivot = null, wheelZoom = null, clickTimer = 0;

const toDevice = (e) => {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) * (canvas.width / r.width), (e.clientY - r.top) * (canvas.height / r.height)];
};
const toNdc = (e) => {
  const r = canvas.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2];
};
// Resolves to { p: world point, id: object index } for the surface under the pointer, or null.
const pickAt = (e) => (model ? renderer.pick(...toDevice(e), camera.viewProj(), frameState()) : Promise.resolve(null));
const pickPoint = (e) => pickAt(e).then((h) => h && h.p);
// camera.distance has no fixed relation to what is on screen: zooming about a point scales it, and
// orbiting leaves it. So a drag finds how far away the surface it grabbed is, and leaves drag.depth
// unset over empty space, where the camera's distance is all there is to go on.
const pickDepth = (e, d) => pickPoint(e).then((p) => { if (p && drag === d) d.depth = V3.dot(V3.sub(p, camera.eye), camera.forward); });

// ---------------------------------------------------------------------------------------------
// Sun exposure (Tools): how often each part of some objects sees the sun over a period. The
// results are drawn on the model until the settings change; nothing is kept.

const expo = {
  // radius: only the parts of the surfaces within this many metres (in plan) of centre, a point
  // picked on the model (model units), so that part of a big area can be tested finely; 0 for all.
  radius: 0, centre: null,
  // The surfaces: the objects on the layers chosen, and the objects chosen one by one (sorted ids).
  // picking: '', or what the model's pickers pick: 'layers', 'objects' or 'centre'. tab: the page shown.
  layers: [], objects: [], tab: 'select', fresh: false,
  // view: what Results shows (EXPOSURE_VIEWS). res: the last run's values at the points; shownView:
  // what the map shows now ({ id, values, scale, title, unit }).
  view: 'time', res: null, shownView: null,
  // For irradiance: the sky's brightness over the dome (EXPOSURE_SKIES), and its patches (EXPOSURE_DOMES).
  sky: 'perez', dome: 'tregenza',
  // The share of the light on the ground that it reflects (EXPOSURE_GROUNDS). Not part of a run: a change shows at once.
  ground: 0.2,
  // To start with: results on, one time (the Time widget's), and Medium spacing.
  panel: false, on: true, flip: false, upOnly: false, summary: null, dateSpan: 'day', timeSpan: 'now', step: 10, spacing: 'medium', auto: true, picking: '',
  // Working state: the surface tested (for surfaceKey), the run going on (runKey, token), the
  // settings of the results shown (doneKey), and of a run stopped or waiting for Update.
  surface: null, surfaceKey: '', runKey: '', doneKey: '', pendingKey: '', stoppedKey: '', token: 0, timer: 0,
  progress: null, status: '', runInfo: '', shown: false, stale: false,
};
let toolsMenu = null, toolsList = null, exposureBound = false;

const fmtDay = (doy) => { const { month, day } = dateFromDayOfYear(EPW_YEAR, doy); return `${day} ${MONTHS[month - 1]}`; };
const fmtRange = ([a, b], f) => (a === b ? f(a) : `${f(a)} – ${f(b)}`);
const fmtMetres = (m) => `${m} m`;
const fmtSpacing = (m) => `${+m.toPrecision(2)} m`; // a worked-out spacing, to 2 significant figures
const fmtClock = (h) => (h >= 24 ? '24:00' : fmtHour(h)); // the end of the day, not the start

// The days and hours tested: the chosen spans round the Date and Time widgets' date and time.
const exposurePeriod = () => ({ days: exposureDays(expo.dateSpan, state.sun.doy, EPW_YEAR), hours: exposureHours(expo.timeSpan, state.sun.hour) });

// Whether any surfaces are chosen, and which objects they are.
const exposureChosen = () => expo.layers.length + expo.objects.length > 0;
function exposureWant() {
  const layers = new Set(expo.layers), objects = new Set(expo.objects);
  return (o, i) => layers.has(o.ai.layer) || objects.has(i);
}
const isSurfaceObject = (o) => o && (o.k === 'mesh' || o.k === 'inst');

// The settings a surface and a run depend on, or null when there is nothing to work out.
function exposureKeys() {
  if (!model || !exposureChosen() || !activeLocation() || (expo.radius && !expo.centre)) return null;
  const { days, hours } = exposurePeriod();
  // The surface is the chosen objects. The shadows on it come from every visible object that is
  // not too transparent, so they also depend on the materials.
  const surface = [`${expo.layers.join(',')}/${expo.objects.join(',')}`, expo.flip, expo.upOnly, expo.spacing, expo.radius ? `${expo.radius}@${expo.centre}` : 0, modelKey('objects')].join('|');
  const run = [surface, days[0], days.length, hours, expo.step, modelKey('visibility', 'appearance', 'site')].join('|');
  // Irradiance also depends on the weather file. Back to time in sun, a run that also worked out
  // irradiance is still up to date.
  const irr = exposureWantsIrradiance();
  return { surface, irr, run: irr ? `${run}|w:${site.epw.id}|${expo.sky}|${expo.dome}` : expo.doneKey.startsWith(`${run}|w:`) ? expo.doneKey : run };
}

// What Results can show. irr: needs a weather file; span: needs more than one time a day.
const EXPOSURE_VIEWS = [
  { id: 'time', label: 'Time in sun (%)' },
  { id: 'total', label: 'Irradiance (W/m²)', irr: true },
  { id: 'direct', label: 'Direct irradiance (W/m²)', irr: true },
  { id: 'diffuse', label: 'Diffuse irradiance (W/m²)', irr: true },
  { id: 'reflected', label: 'Reflected irradiance (W/m²)', irr: true },
  { id: 'irradiation', label: 'Irradiation (kWh/m²)', irr: true, span: true },
];
// The view shown: the one chosen, unless it needs what is missing (then the nearest that works).
function exposureView() {
  const v = EXPOSURE_VIEWS.find((x) => x.id === expo.view) || EXPOSURE_VIEWS[0];
  if (v.irr && !site.epw) return 'time';
  if (v.span && expo.timeSpan === 'now') return 'total';
  return v.id;
}
const exposureWantsIrradiance = () => exposureView() !== 'time';

// Each frame, and on a change in the panel (see checkAnalysis).
function checkExposure() {
  checkAnalysis(expo, expo.on ? exposureKeys()?.run : null, runExposure, syncExposurePanel);
}

async function runExposure() {
  const k = exposureKeys();
  expo.pendingKey = '';
  if (!k) return;
  const token = ++expo.token, t0 = performance.now(), u = 1 / model.metresPerUnit;
  Object.assign(expo, { runKey: k.run, stoppedKey: '', stale: false });
  if (k.surface !== expo.surfaceKey) {
    Object.assign(expo, { status: 'Preparing the surfaces…', progress: 0 });
    syncExposurePanel();
    await new Promise((r) => setTimeout(r, 30));
    if (token !== expo.token) return;
    const within = expo.radius ? { x: expo.centre[0], y: expo.centre[1], r: expo.radius * u } : null;
    const auto = EXPOSURE_AUTO_SPACINGS.find((a) => a.id === expo.spacing);
    const surface = exposureSurface(exposureMeshes(model, exposureWant(), objectOff), { spacing: auto ? 0 : expo.spacing * u, points: auto?.points, flip: expo.flip, upOnly: expo.upOnly, lift: EXPOSURE_LIFT * u, weldTol: 1e-4 * u, within });
    Object.assign(expo, { surface, surfaceKey: k.surface });
    renderer.setExposurePoints(surface.error ? null : surface);
  }
  const surface = expo.surface, S = state.sun;
  const times = exposureTimes({ ...exposurePeriod(), step: expo.step }), dirs = surface.error ? [] : exposureSunDirs(times, { lat: S.lat, lon: S.lon, utcOffset: S.utcOffset, year: EPW_YEAR, north: S.north });
  const done = (status) => {
    Object.assign(expo, { status, progress: null, runKey: '', doneKey: k.run });
    syncExposurePanel();
    redraw();
  };
  if (surface.error || !dirs.length) {
    renderer.setExposureMap(null);
    expo.shown = false;
    expo.summary = null;
    expo.res = expo.shownView = null;
    done(surface.error === 'tooMany' ? 'Too many points to test at this spacing: try a wider one.'
      : surface.error === 'noneUp' ? 'None of the surfaces chosen face within 45° of straight up.'
      : surface.error === 'outside' ? `None of the surfaces chosen and shown are within ${fmtMetres(expo.radius)} of the picked point.`
      : surface.error ? 'None of the surfaces chosen are shown.' : `The sun is down at all ${times.length.toLocaleString()} times.`);
    return;
  }
  Object.assign(expo, { status: 'Calculating…', progress: 0 });
  syncExposurePanel();
  // Irradiance: a second run, from each patch of the sky dome, weighted by the radiation from it
  // over the period (the cumulative sky).
  const loc = { lat: S.lat, lon: S.lon, utcOffset: S.utcOffset, year: EPW_YEAR, north: S.north };
  const patches = k.irr ? skyPatches(S.north, expo.dome) : [], share = dirs.length / (dirs.length + patches.length);
  const texel = Math.min(surface.spacing / 2, EXPOSURE_TEXEL * u), stop = () => token !== expo.token;
  const lit = await renderer.exposureRun({ dirs, texel, stop, progress: (f) => { expo.progress = f * share; syncExposureProgress(); } });
  if (!lit) return;
  const values = new Float32Array(lit.length), all = EXPOSURE_FULL * dirs.length;
  for (let i = 0; i < lit.length; i++) values[i] = (lit[i] * 100) / all;
  let direct = null, diffuse = null, ghi = 0;
  if (k.irr) {
    const epw = site.epw, sky = exposureSkyMatrix(times, (doy, hour) => epw.atDayOfYear(doy, hour), loc, patches, expo.sky);
    const keep = patches.map((_, i) => i).filter((i) => sky.direct[i] > 0 || sky.diffuse[i] > 0);
    const got = keep.length ? await renderer.exposureRun({ dirs: keep.map((i) => patches[i].dir), weights: keep.map((i) => [sky.direct[i], sky.diffuse[i]]), texel, stop,
      progress: (f) => { expo.progress = share + f * (1 - share); syncExposureProgress(); } }) : { acc: new Float32Array(lit.length * 2) };
    if (!got) return;
    // Means over the times tested, in W/m².
    ghi = sky.ghi / times.length;
    direct = new Float32Array(lit.length);
    diffuse = new Float32Array(lit.length);
    for (let i = 0; i < lit.length; i++) { direct[i] = got.acc[2 * i] / times.length; diffuse[i] = got.acc[2 * i + 1] / times.length; }
  }
  const { days, hours } = exposurePeriod();
  expo.res = { pct: values, direct, diffuse, ghi, reflected: direct && groundReflected(surface.nrm, ghi, expo.ground), periodHours: days.length * (Math.max(...hours) - Math.min(...hours)) };
  showExposureView();
  expo.shown = true;
  expo.fresh = expo.tab !== 'results';
  const n = surface.pos.length / 3, secs = (performance.now() - t0) / 1000;
  // The run's details (times, points, spacing, seconds): shown on the Analyse tab only.
  done(expo.runInfo = `${times.length.toLocaleString()} ${times.length === 1 ? 'time' : 'times'}, the sun up at ${dirs.length.toLocaleString()}${k.irr ? ` · ${expo.sky === 'perez' ? 'Perez' : 'even'} sky of ${patches.length} patches` : ''} · ${n.toLocaleString()} points${typeof expo.spacing === 'string' ? ` at ${fmtSpacing(surface.spacing * model.metresPerUnit)}` : ''} · ${secs < 10 ? secs.toFixed(1) : Math.round(secs)} s`);
}

// Draw the view chosen from the last run's values, and its summary. Irradiance views share one scale
// (up to a round number above the highest total), so that direct, diffuse and reflected compare with it.
function showExposureView() {
  const r = expo.res;
  if (!r) return;
  const id = exposureShownId(r), u2 = model.metresPerUnit ** 2;
  if (id === 'time') {
    const scale = ColourScales.preferred('sunExposure'), sum = exposureSummary(expo.surface, r.pct);
    expo.shownView = { id, values: r.pct, scale, title: 'Time in sun', unit: '%' };
    expo.summary = { area: sum.area * u2, exposed: sum.exposed * u2 };
  } else {
    const k = id === 'irradiation' ? r.periodHours / 1000 : 1, n = r.pct.length, values = new Float32Array(n);
    let top = 0;
    for (let i = 0; i < n; i++) {
      const total = (r.direct[i] + r.diffuse[i] + r.reflected[i]) * k;
      if (total > top) top = total;
      values[i] = id === 'direct' || id === 'diffuse' || id === 'reflected' ? r[id][i] : total;
    }
    const metric = id === 'irradiation' ? 'irradiation' : 'irradiance', scale = ColourScales.magmaTo(ColourScales.roundUp(top), metric);
    const st = exposureAreaStats(expo.surface, values);
    expo.shownView = { id, values, scale, title: EXPOSURE_VIEWS.find((v) => v.id === id).label.replace(/ \(.*\)$/, ''), unit: ColourScales.metrics[metric].unit };
    expo.summary = { area: st.area * u2, mean: st.mean, max: st.max };
  }
  renderer.setExposureMap(expo.surface, expo.shownView.values, ColourScales.ramp(expo.shownView.scale));
  redraw();
  hover?.refresh();
}

// The view the map can show from results r: time in sun until a run with irradiance comes in.
const exposureShownId = (r) => { const id = exposureView(); return id !== 'time' && !r.direct ? 'time' : id; };

function setExposureView(view) {
  expo.view = view;
  showExposureView();
  syncExposurePanel();
  checkExposure();
}

// The ground's reflectance: worked out again from the last run's values, which don't depend on it.
function setExposureGround(ground) {
  expo.ground = ground;
  if (expo.res?.direct) {
    expo.res.reflected = groundReflected(expo.surface.nrm, expo.res.ghi, ground);
    showExposureView();
  }
  syncExposurePanel();
}

// Sun exposure's part of the readout under the cursor (see bindHover): every value the last run
// worked out at the results point nearest the surface there, the one shown in bold with its colour.
// Only on the objects analysed. The points are indexed once for each surface tested.
function readExposureAt(h) {
  const r = expo.res, sf = expo.surface, o = h.id !== undefined ? model.objects[h.id] : null;
  if (!r || !sf || sf.error || !o || objectOff(h.id) || !exposureWant()(o, h.id)) return null;
  const reach = 1.5 * sf.spacing;
  if (expo.index?.surface !== sf) expo.index = { surface: sf, find: exposurePointIndex(sf, reach) };
  const v = expo.index.find.nearest(h.p, reach);
  if (v < 0) return null;
  const sv = expo.shownView, rows = [], fmt = (x) => (x >= 100 ? Math.round(x).toLocaleString() : x.toFixed(x >= 10 ? 1 : 2));
  const row = (id, value) => rows.push({ label: EXPOSURE_VIEWS.find((x) => x.id === id).label.replace(/ \(.*\)$/, ''), value, on: sv?.id === id,
    swatch: sv?.id === id ? ColourScales.css(sv.scale, sv.values[v]) : null });
  row('time', `${Math.round(Math.min(100, r.pct[v]))} %`);
  if (r.direct) {
    const total = r.direct[v] + r.diffuse[v] + r.reflected[v];
    row('total', `${fmt(total)} W/m²`);
    row('direct', `${fmt(r.direct[v])} W/m²`);
    row('diffuse', `${fmt(r.diffuse[v])} W/m²`);
    row('reflected', `${fmt(r.reflected[v])} W/m²`);
    if (expo.timeSpan !== 'now') row('irradiation', `${fmt((total * r.periodHours) / 1000)} kWh/m²`);
  }
  return { title: 'Sun exposure', rows, foot: r.direct ? 'Irradiance: the mean over the times tested' : null };
}

function stopExposure() {
  if (!expo.runKey && !expo.pendingKey) return;
  clearTimeout(expo.timer);
  expo.token++;
  Object.assign(expo, { stoppedKey: expo.runKey || expo.pendingKey, runKey: '', pendingKey: '', progress: null, status: 'Stopped.', stale: true });
  syncExposurePanel();
}

// A new model: nothing chosen, nothing shown.
function resetExposure() {
  clearTimeout(expo.timer);
  if (exposureBound) $('exposureLayerFilter').value = '';
  expo.token++;
  Object.assign(expo, { layers: [], objects: [], fresh: false, index: null, res: null, shownView: null, centre: null, summary: null, surface: null, surfaceKey: '', runKey: '', doneKey: '', pendingKey: '', stoppedKey: '', progress: null, status: '', shown: false, stale: false });
  setExposurePicking(false);
  renderer.setExposurePoints(null);
  renderer.setExposureMap(null);
  syncExposurePanel();
  hover?.refresh();
}

// The layers that hold surfaces (meshes, polysurfaces and the like, or block instances), with how
// many objects each.
function exposureLayerCounts() {
  const n = new Map();
  for (const o of model ? model.objects : []) if (isSurfaceObject(o)) n.set(o.ai.layer, (n.get(o.ai.layer) || 0) + 1);
  return n;
}

// Choose the surfaces: { layers, objects }, either or both, as lists. A new choice starts at the
// finest spacing that keeps the points to a quick run, unless Coarse, Medium or Fine is chosen.
function setExposureChoice({ layers = expo.layers, objects = expo.objects }) {
  const sorted = (a) => [...new Set(a)].sort((x, y) => x - y);
  expo.layers = sorted(layers);
  expo.objects = sorted(objects).filter((i) => isSurfaceObject(model?.objects[i]));
  if (exposureChosen()) {
    if (typeof expo.spacing === 'number') {
      // Within a radius, about the area of its circle at most (as for flat ground).
      const u = model.metresPerUnit, all = exposureMeshes(model, exposureWant(), objectOff).reduce((s, list) => s + Meshes.area(Meshes.join(list)), 0) * u * u;
      const area = expo.radius && expo.centre ? Math.min(all, Math.PI * expo.radius ** 2) : all;
      expo.spacing = EXPOSURE_SPACINGS.find((s) => exposurePointEstimate(area, s) <= 200000) || EXPOSURE_SPACINGS[EXPOSURE_SPACINGS.length - 1];
    }
  } else {
    renderer.setExposureMap(null);
    renderer.setExposurePoints(null);
    Object.assign(expo, { shown: false, summary: null, fresh: false, res: null, shownView: null });
  }
  expo.status = '';
  syncExposurePanel();
  checkExposure();
  redraw();
}

const toggled = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

// mode: 'layers' or 'objects' (each click adds or removes one, until Esc or the button again),
// 'centre' (one click), or '' / false to stop.
function setExposurePicking(mode) {
  if (mode) measureTool?.cancel();
  expo.picking = model && mode ? mode : '';
  // Picking objects or layers, the pencil; the centre for Within, a target.
  canvas.classList.toggle('picking', !!expo.picking && expo.picking !== 'centre');
  canvas.classList.toggle('targeting', expo.picking === 'centre');
  for (const b of document.querySelectorAll('#exposurePanel [data-pick]')) b.setAttribute('aria-pressed', String(b.dataset.pick === expo.picking));
  if (expo.picking && hoverAt) showWalkMarker(hoverAt);
  if (!pickingSpot() && state.walkMarker) { placing.next = null; state.walkMarker = null; redraw(); }
}

const WITHIN_DEFAULT = 25; // metres: Within's distance when a centre is placed with Anywhere chosen

// A picker's click on the model: the object under it, or its layer, in or out of the choice; or
// the centre for Within. The first object picked also places the centre, if there is none yet.
function pickExposure(e) {
  const mode = expo.picking;
  if (mode === 'centre') setExposurePicking(false);
  pickAt(e).then((h) => {
    if (!h?.p) return;
    // A centre placed means a distance round it: Anywhere becomes the usual one.
    if (mode === 'centre') { setExposure({ centre: h.p, radius: expo.radius || WITHIN_DEFAULT }); return; }
    const o = model.objects[h.id];
    if (!isSurfaceObject(o)) return;
    if (!expo.centre) expo.centre = h.p;
    const flash = mode === 'layers' ? `l${o.ai.layer}` : `o${h.id}`;
    if (mode === 'layers') setExposureChoice({ layers: toggled(expo.layers, o.ai.layer) });
    else setExposureChoice({ objects: toggled(expo.objects, h.id) });
    flashExposureRow(flash);
  });
}

// Show the row just added (or the list where it was) in its list.
function flashExposureRow(key) {
  const row = document.querySelector(`#exposurePanel [data-key="${key}"]`);
  if (!row) return;
  row.scrollIntoView({ block: 'nearest' });
  row.classList.remove('flash');
  void row.offsetWidth;
  row.classList.add('flash');
}

// While picking the centre for Within: a ring round the point under the cursor, level, at the
// Within distance (the area that would be analysed), and in grey, the centre set now and its ring.
// Each frame.
function positionWithinRing() {
  const svg = $('withinOverlay'), on = expo.picking === 'centre' && !!model;
  // The ring under the cursor at the distance a click gives (Anywhere becomes WITHIN_DEFAULT).
  const hover = on ? state.walkMarker?.p : null, set = on ? expo.centre : null;
  svg.toggleAttribute('hidden', !hover && !set); // an SVG element has no hidden property
  if (!hover && !set) return;
  const N = 96;
  const ring = (p, m) => {
    const r = m / model.metresPerUnit;
    if (!p || !(r > 0)) return '';
    let d = '', pen = false;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * 2 * Math.PI, s = toScreen([p[0] + r * Math.cos(a), p[1] + r * Math.sin(a), p[2]]);
      if (!s) { pen = false; continue; } // behind the camera
      d += `${pen ? 'L' : 'M'}${s[0].toFixed(1)} ${s[1].toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  const dHover = ring(hover, expo.radius || WITHIN_DEFAULT), dSet = ring(set, expo.radius), c = set && toScreen(set), dot = svg.querySelector('circle.set');
  for (const el of svg.querySelectorAll('path:not(.set)')) el.setAttribute('d', dHover);
  for (const el of svg.querySelectorAll('path.set')) el.setAttribute('d', dSet);
  dot.style.display = c ? '' : 'none';
  if (c) { dot.setAttribute('cx', c[0]); dot.setAttribute('cy', c[1]); }
}

// The objects selected in the model that hold surfaces.
const selectedSurfaces = () => (model ? state.sel.ids.filter((i) => isSurfaceObject(model.objects[i])) : []);

function setExposureTab(tab) {
  expo.tab = tab;
  if (tab === 'results') expo.fresh = false;
  if (tab !== 'select' && expo.picking && expo.picking !== 'centre') setExposurePicking(false);
  syncExposurePanel();
}

function setExposure(changes) {
  Object.assign(expo, changes);
  syncExposurePanel();
  checkExposure();
  redraw();
  hover?.refresh();
}

function toggleExposurePanel() {
  expo.panel = !expo.panel;
  $('exposurePanel').hidden = !expo.panel;
  if (!expo.panel) setExposurePicking(false);
  // Opened with nothing chosen, it starts at the choosing.
  if (expo.panel && !exposureChosen()) expo.tab = 'select';
  toolsList?.setOpen('exposure', expo.panel);
  syncExposurePanel();
}

function syncExposureProgress() {
  const going = expo.progress != null;
  $('exposureBarBox').hidden = !going;
  $('exposureStop').hidden = !going;
  if (going) $('exposureBar').style.width = `${(expo.progress * 100).toFixed(1)}%`;
}

// The Select tab's lists: every layer with surfaces, ticked if chosen, and the objects chosen.
function syncExposureChoice() {
  if (!exposureBound || !expo.panel) return;
  const counts = exposureLayerCounts(), chosen = new Set(expo.layers);
  // (A file written without a layer table still puts its objects on layer 0.)
  const path = (l) => model.layers[l]?.fullPath ?? `Layer ${l + 1}`;
  const layers = [...counts.keys()].sort((a, b) => path(a).localeCompare(path(b)));
  const lhtml = layers.map((l) => { const p = escapeHtml(path(l)); return `<label class="expo-row" data-key="l${l}" title="${p}"><input type="checkbox" value="${l}"${chosen.has(l) ? ' checked' : ''}><span class="name">${p}</span><span class="count">${counts.get(l).toLocaleString()}</span></label>`; }).join('');
  const list = $('exposureLayers');
  if (list.dataset.html !== lhtml) { list.innerHTML = lhtml; list.dataset.html = lhtml; }
  // The filter: only the layers whose full path has it in it. With it, a button ticks every layer
  // shown (or unticks them, once all are ticked).
  const q = $('exposureLayerFilter').value.trim().toLowerCase(), shown = [];
  for (const row of list.children) {
    row.hidden = !!q && !row.title.toLowerCase().includes(q);
    if (!row.hidden) shown.push(+row.dataset.key.slice(1));
  }
  const all = $('exposureLayersAll'), allTicked = shown.length && shown.every((l) => chosen.has(l));
  all.hidden = !q || !shown.length;
  all.textContent = `${allTicked ? 'Untick' : 'Tick'} ${shown.length === 1 ? 'it' : `all ${shown.length}`}`;
  all.title = allTicked ? 'Untick the layers shown' : 'Tick every layer shown';
  $('exposureLayersNone').hidden = !q || !!shown.length || !layers.length;
  $('exposureLayersNone').textContent = `No layers match “${$('exposureLayerFilter').value.trim()}”.`;
  const ohtml = expo.objects.map((i) => {
    const o = model.objects[i], name = escapeHtml(o.name || o.block || o.type || (o.k === 'inst' ? 'Block' : 'Object')), layer = escapeHtml(path(o.ai.layer));
    return `<div class="expo-row" data-key="o${i}" title="${name} on ${layer}${chosen.has(o.ai.layer) ? ' (its layer is ticked too)' : ''}"><span class="name">${name}</span><span class="count">${layer}</span><button class="x" data-remove="${i}" aria-label="Take ${name} out" title="Take it out">×</button></div>`;
  }).join('');
  const objs = $('exposureObjects');
  if (objs.dataset.html !== ohtml) { objs.innerHTML = ohtml; objs.dataset.html = ohtml; }
  const n = (k, one, many) => (k ? `${k.toLocaleString()} ${k === 1 ? one : many}` : '');
  $('exposureLayersOut').textContent = n(expo.layers.length, 'ticked', 'ticked');
  $('exposureObjectsOut').textContent = n(expo.objects.length, 'added', 'added');
  const sel = selectedSurfaces().filter((i) => !expo.objects.includes(i)).length;
  $('exposureAddSel').disabled = !sel;
  $('exposureAddSel').textContent = sel ? `Add the selection (${sel.toLocaleString()})` : 'Add the selection';
  $('exposureClear').disabled = !exposureChosen();
}

function syncExposurePanel() {
  if (!exposureBound) return;
  if (!expo.panel) return;
  const located = !!activeLocation();
  $('exposureRead').hidden = located;
  if (!located) $('exposureRead').innerHTML = 'No location is set, so the sun’s position is not known. <button class="link">Set location…</button>';
  $('exposureOn').checked = expo.on;
  for (const t of document.querySelectorAll('#exposurePanel [role="tab"]')) {
    const on = t.dataset.tab === expo.tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    t.classList.toggle('new', t.dataset.tab === 'results' && expo.fresh && expo.shown && !on);
  }
  for (const p of document.querySelectorAll('#exposurePanel .tab-page')) p.hidden = p.dataset.page !== expo.tab;
  syncExposureChoice();
  $('exposureFlip').checked = expo.flip;
  $('exposureUp').checked = expo.upOnly;
  const { days, hours } = exposurePeriod();
  $('exposureDateSpan').value = expo.dateSpan;
  $('exposureTimeSpan').value = expo.timeSpan;
  $('exposureDaysOut').textContent = fmtRange([days[0], days[days.length - 1]], fmtDay);
  $('exposureHoursOut').textContent = fmtRange(hours, fmtClock);
  $('exposureStep').value = String(expo.step);
  $('exposureSpacing').value = String(expo.spacing);
  $('exposureSky').value = expo.sky;
  $('exposureDome').value = expo.dome;
  $('exposureGround').value = String(expo.ground);
  $('exposureRadius').value = String(expo.radius);
  $('exposureAuto').checked = expo.auto;
  const going = expo.progress != null, ready = located && exposureChosen() && expo.on;
  syncExposureProgress();
  const status = !ready ? (!exposureChosen() ? (expo.tab === 'select' ? 'Choose the layers or objects to analyse.' : 'Choose the layers or objects to analyse, on Select.') : located && !expo.on ? 'Results are hidden.' : '')
    : expo.radius && !expo.centre ? `Pick the centre for Within on the model: the surfaces within ${fmtMetres(expo.radius)} of it are analysed.`
    : expo.stale && !going ? (expo.status === 'Stopped.' ? `Stopped. ${expo.auto ? 'Change a setting, or untick and tick Update automatically' : 'Tick Update automatically'} to calculate.`
      : `${expo.shown ? 'Settings changed since these results. ' : ''}Tick Update automatically to calculate.`) : expo.status;
  $('exposureStatus').textContent = status === expo.runInfo && expo.tab !== 'analyse' ? '' : status;
  // The weather file or the time span changed what can be shown.
  if (expo.res && expo.shownView && expo.shownView.id !== exposureShownId(expo.res)) showExposureView();
  const viewSel = $('exposureView'), vhtml = EXPOSURE_VIEWS.map((v) => {
    const off = (v.irr && !site.epw) || (v.span && expo.timeSpan === 'now');
    return `<option value="${v.id}"${off ? ' disabled' : ''}>${escapeHtml(v.label)}</option>`;
  }).join('');
  if (viewSel.dataset.html !== vhtml) { viewSel.innerHTML = vhtml; viewSel.dataset.html = vhtml; }
  viewSel.value = expo.view;
  const chosen = EXPOSURE_VIEWS.find((v) => v.id === expo.view), note = $('exposureViewNote');
  note.textContent = chosen?.irr && !site.epw ? 'Irradiance needs a weather file (Tools → Weather): showing the time in sun.'
    : chosen?.span && expo.timeSpan === 'now' ? 'Irradiation needs a time span (on Analyse) longer than one time: showing the irradiance.' : '';
  note.hidden = !note.textContent;
  const m2 = (a) => `${Math.round(a).toLocaleString()} m²`, pc = (a) => `${Math.round((a / sum.area) * 100)}%`, sum = expo.summary;
  const stats = expo.shown && expo.on && sum && sum.area > 0, sv = expo.shownView;
  $('exposureStats').hidden = !stats;
  $('exposureNone').hidden = expo.shown && expo.on;
  $('exposureNone').textContent = !expo.on ? 'Results are hidden: turn them on with the switch.' : exposureChosen() ? 'No results yet.' : 'No results yet: choose the surfaces on Select.';
  const amount = (v) => `${v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.round(v).toLocaleString()} ${sv.unit}`;
  if (stats && sv?.id === 'time') setHtml($('exposureStats'), `<dl class="wx exposure-stats"><dt>Area analysed</dt><dd><b>${m2(sum.area)}</b></dd>
    <dt>In sun, on average</dt><dd><b>${m2(sum.exposed)}</b> (${pc(sum.exposed)})</dd>
    <dt>Shaded, on average</dt><dd><b>${m2(sum.area - sum.exposed)}</b> (${pc(sum.area - sum.exposed)})</dd></dl>`);
  else if (stats && sv) setHtml($('exposureStats'), `<dl class="wx exposure-stats"><dt>Area analysed</dt><dd><b>${m2(sum.area)}</b></dd>
    <dt>Mean over the area</dt><dd><b>${amount(sum.mean)}</b></dd>
    <dt>Highest</dt><dd><b>${amount(sum.max)}</b></dd></dl>`);
  const ends = sv?.id === 'time' ? '<div class="exposure-ends"><span>Always shaded</span><span>Always in sun</span></div>' : '';
  setHtml($('exposureLegend'), expo.shown && expo.on && sv ? `${colourLegendHtml(sv.scale, sv.title, sv.unit)}${ends}` : '');
}

// The meshes the wind meets: those of every object shown, blocks included, leaving out vegetation
// (porous, which the solver does not model yet). [{ pos, idx, xf }] as for exposureMeshes.
function windMeshes() {
  const out = [], veg = (l) => layerSpecialId(l) === MAT_VEGETATION, shown = (l) => layerEffective(l) && !veg(l);
  const walk = (defId, xf, depth, active) => {
    const def = model.defs.get(defId);
    if (!def || depth > 24 || active.has(defId)) return;
    active.add(defId);
    for (const e of def.entries) {
      if (!shown(e.ai.layer) || (e.hatch && !state.hatches)) continue;
      if (e.k === 'inst') walk(e.idef, mulRM(xf, e.xf), depth + 1, active);
      else if (e.k === 'mesh') for (const p of e.parts) out.push({ pos: p.pos, idx: p.idx, xf });
    }
    active.delete(defId);
  };
  model.objects.forEach((o, i) => {
    if (objectOff(i) || !shown(o.ai.layer) || (o.hatch && !state.hatches)) return;
    if (o.k === 'mesh') for (const p of o.parts) out.push({ pos: p.pos, idx: p.idx, xf: o.xf });
    else if (o.k === 'inst') walk(o.idef, o.xf, 0, new Set());
  });
  return out;
}

// The Wind (CFD-lite) widget (wind.js), and what it needs from the viewer.
var windTool = createWindTool({ // var: the hooks below may run before this line
  $, get renderer() { return renderer; }, get model() { return model; }, visibleBounds, Dialog,
  mpu: () => METRES_PER_UNIT[model.units] || 1, north: () => state.sun.north,
  modelKey: () => modelKey('objects', 'visibility'),
  windMeshes,
  hasEpw: () => !!site.epw,
  weatherNow: () => { if (!site.epw) return null; const { month, day } = dateFromDayOfYear(EPW_YEAR, state.sun.doy); return site.epw.at(month, day, state.sun.hour); },
  whenText: () => `${dayName(state.sun.doy)} ${fmtHour(state.sun.hour)}`,
  redraw, setHtml, colourLegendHtml, setColourScale, openAttachDialog,
  setToolOpen: (open) => toolsList?.setOpen('wind', open),
  hoverRefresh: () => hover?.refresh(),
});

// The Measure widget (measure.js). Picking uses the marker that shows where a person would be placed.
var measureTool = createMeasureTool({ // var: as windTool
  $, get model() { return model; }, pickAt, toScreen, viewRay, Dialog, redraw,
  hoverPoint: () => state.walkMarker?.p ?? null,
  cursor: () => hoverAt,
  shift: () => shiftDown,
  canPick: () => !moving(),
  onPicking: (on) => {
    canvas.classList.toggle('measuring', on);
    if (on) {
      setPersonPlacing(false);
      setExposurePicking(false);
      $('walkPlaceHint').innerHTML = 'Click two points to measure between · hold <kbd>Shift</kbd> to keep to an axis · drag to move the view · <kbd>Esc</kbd> to cancel';
      $('walkPlaceHint').hidden = false;
      if (hoverAt) showWalkMarker(hoverAt);
      canvas.focus();
    } else {
      $('walkPlaceHint').hidden = !choosingStart() && !state.person.placing;
      if (!pickingSpot() && state.walkMarker) { placing.next = null; state.walkMarker = null; redraw(); }
    }
  },
  setToolOpen: (open) => toolsList?.setOpen('measure', open),
});

// The Selection widget (selection.js): a left drag draws a shape, and what is inside it is selected.
var selectionTool = createSelectionTool({ // var: as windTool
  $, get model() { return model; }, Dialog,
  viewProj: () => camera.viewProj(),
  viewRect: () => canvas.getBoundingClientRect(),
  shownIds: () => model.objects.flatMap((o, id) => (!objectOff(id) && layerEffective(o.layer) ? [id] : [])),
  selectedIds: () => state.sel.ids,
  setSelection: (ids) => { if (ids.length) selectObjects(ids); else selectObject(null, null); },
  canDraw: () => !moving() && !pickingSpot() && !expo.picking,
  onMode: (on) => canvas.classList.toggle('selecting', on),
  setToolOpen: (open) => toolsList?.setOpen('select', open),
});


function showExposureHelp() {
  Dialog.open({ title: 'Sun exposure', html: true, width: 440, body: `<p>How often each part of some surfaces can see the sun over a period, ignoring cloud: the share of the times tested, while the sun is up, that the sun reaches it.</p>
    <p>The widget has three tabs. <b>Select</b>: the surfaces to analyse. <b>Analyse</b>: the period, and how finely to test it. <b>Results</b>: the areas in sun and shade, and the colours. A dot on Results shows new results there.</p>
    <p><b>Select:</b> tick one or more layers, and add objects one by one: press a picker (the pencil by Layers or Objects) and click objects on the model to add them or their layers, or take them out again; Esc or the button again stops. <b>Add the selection</b> adds the objects selected in the model. All the objects on the layers ticked are analysed, with the objects added. Each object is tested on the side facing most nearly up; <b>Flip sides</b> tests the other side instead. <b>Ground/roof only</b> keeps just the parts facing within 45° of straight up, leaving out walls and the like.</p>
    <p><b>Results</b> shows the time in sun: under it, the area analysed, and how much of it is in sun and shaded on average over the period.</p>
    <p>With a weather file, <b>Show</b> also offers irradiance: the sun’s and sky’s radiation reaching the surfaces, in W/m² on average over the times tested (night included), in all, direct (the sun), diffuse (the sky) or reflected (from the ground); and <b>Irradiation</b>, the total over the period in kWh/m² (for a time span longer than one time). These come from a sky dome: the radiation from each of 145 patches of the sky, summed over the period from the weather file (each time’s sun in the patch it is in, the diffuse spread over the sky as <b>Sky</b> on Analyse says), then each point’s view of every patch, blocked or not, weighted by the angle it meets the surface at. The ground is taken to reflect a share of the light on open ground, <b>Ground reflects</b> on Analyse, evenly in all directions: walls get half of it and surfaces facing down all of it. Shade on the ground and buildings in the way are not taken into account, so this part reads high under canopies, in narrow streets and indoors. Light reflected from other surfaces is not counted. The irradiance views share a scale, from 0 to a round number above the highest total.</p>
    <p><b>Date span</b> and <b>Time span</b> are periods round the date and time in the Date and Time widgets, shown beside each, both ends included: 1 week is three days either side, 1 hour half an hour either side. Every day in the dates is tested at the times, every <b>Interval</b>. Change the Date widget and the results follow it.</p>
    <p><b>Within</b> limits the surfaces to those within a distance (in plan) of a point on the model, so part of a big area, such as the ground of a whole masterplan, can be tested at a fine spacing. Its target button picks the point (with Anywhere chosen, that sets it to 25 m); until then, it is where the first object was picked.</p>
    <p><b>Grid spacing</b> is the most distance between the points tested on the surfaces: closer gives a finer result and takes longer. The colours blend between the points. <b>Coarse</b>, <b>Medium</b> and <b>Fine</b> work out a spacing from the area tested, for about 10,000, 100,000 or 1,000,000 points; the spacing used is shown when the results are ready. Surfaces already more detailed than the spacing keep their own points, so the count can come out higher.</p>
    <p>What shades the surfaces is what is shown: hide a layer or an object, and the results update without it. Times are the location’s clock time, as in the Time widget.</p>
    <p>With <b>Update automatically</b> off, the results stay as they are while you change the settings, which keeps long periods quick to set up. Tick it again to calculate.</p>
    <p>The results are not kept: they go when the model is closed.</p>` });
}

function bindExposurePanel() {
  toolsList = new ChoiceList({ label: 'Tools', onPick: (id) => { if (id === 'exposure') toggleExposurePanel(); else if (id === 'skyView') toggleSkyViewPanel(); else if (id === 'mrt') toggleMrtPanel(); else if (id === 'person') togglePersonPanel(); else if (id === 'wind') windTool.toggle(); else if (id === 'measure') measureTool.toggle(); else if (id === 'select') selectionTool.toggle(); } });
  toolsList.setGroups([{ items: [{ id: 'person', label: 'People', title: 'Place people in the model: click one to see thermal comfort, the radiant temperature and sky view where they stand' },
    { id: 'exposure', label: 'Sun exposure', title: 'How often surfaces see the sun over a period' },
    { id: 'wind', label: 'Wind (CFD-lite)', title: 'Where the wind is sheltered and exposed round the model, from a quick wind simulation' },
    { id: 'skyView', label: 'Sky view', title: 'How much of the sky the person can see, as a number and a fisheye picture' },
    { id: 'mrt', label: 'Radiant temperature', title: 'The mean radiant temperature where the person stands, and how sun, sky and ground make it up' },
    { id: 'measure', label: 'Measure', title: 'The distance between two points on the model' },
    { id: 'select', label: 'Selection', title: 'Select by drawing a shape or a rectangle round objects, and invert the selection' }] }]);
  toolsMenu = new ToolbarMenu($('btnTools'), { label: 'Tools' });
  // Weather, thermal comfort and lights: the toolbar's controls for them, their on/off icons
  // included, live in this menu, above the analysis tools.
  const widgets = document.createElement('div'), rule = document.createElement('hr');
  widgets.className = 'tool-widgets';
  widgets.append($('weatherCombo'), document.querySelector('[data-act="comfort"]'), $('lightsCombo'));
  rule.className = 'tool-rule';
  toolsMenu.body.append(widgets, rule, toolsList.el);
  $('exposureClose').addEventListener('click', () => expo.panel && toggleExposurePanel());
  $('exposureHelp').addEventListener('click', showExposureHelp);
  $('exposureRead').addEventListener('click', (e) => { if (e.target.closest('.link')) openLocationDialog(); });
  $('exposureOn').addEventListener('change', (e) => {
    if (!e.target.checked) stopExposure();
    setExposure({ on: e.target.checked });
  });
  for (const b of document.querySelectorAll('#exposurePanel [data-pick]')) b.addEventListener('click', () => setExposurePicking(expo.picking === b.dataset.pick ? '' : b.dataset.pick));
  $('exposureLayers').addEventListener('change', (e) => {
    const l = +e.target.value;
    setExposureChoice({ layers: e.target.checked ? [...expo.layers, l] : expo.layers.filter((x) => x !== l) });
  });
  $('exposureLayerFilter').addEventListener('input', syncExposureChoice);
  $('exposureLayerFilter').addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !e.target.value) return;
    e.stopPropagation();
    e.target.value = '';
    syncExposureChoice();
  });
  $('exposureLayersAll').addEventListener('click', () => {
    const shown = [...$('exposureLayers').children].filter((r) => !r.hidden).map((r) => +r.dataset.key.slice(1));
    const all = shown.every((l) => expo.layers.includes(l));
    setExposureChoice({ layers: all ? expo.layers.filter((l) => !shown.includes(l)) : [...expo.layers, ...shown] });
  });
  $('exposureObjects').addEventListener('click', (e) => {
    const x = e.target.closest('[data-remove]');
    if (x) setExposureChoice({ objects: expo.objects.filter((i) => i !== +x.dataset.remove) });
  });
  $('exposureAddSel').addEventListener('click', () => setExposureChoice({ objects: [...expo.objects, ...selectedSurfaces()] }));
  $('exposureClear').addEventListener('click', () => setExposureChoice({ layers: [], objects: [] }));
  // The tabs: a click, or the arrow keys, Home and End once one has focus.
  const tabs = [...document.querySelectorAll('#exposurePanel [role="tab"]')];
  for (const t of tabs) {
    t.addEventListener('click', () => setExposureTab(t.dataset.tab));
    t.addEventListener('keydown', (e) => {
      const i = tabs.indexOf(t), n = tabs.length;
      const j = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
      if (j < 0) return;
      e.preventDefault();
      setExposureTab(tabs[j].dataset.tab);
      tabs[j].focus();
    });
  }
  $('exposureFlip').addEventListener('change', (e) => setExposure({ flip: e.target.checked }));
  $('exposureUp').addEventListener('change', (e) => setExposure({ upOnly: e.target.checked }));
  const options = (spans) => spans.map((sp) => `<option value="${sp.id}">${escapeHtml(sp.label)}</option>`).join('');
  $('exposureDateSpan').innerHTML = options(EXPOSURE_DATE_SPANS);
  $('exposureTimeSpan').innerHTML = options(EXPOSURE_TIME_SPANS);
  $('exposureDateSpan').addEventListener('change', (e) => setExposure({ dateSpan: e.target.value }));
  $('exposureTimeSpan').addEventListener('change', (e) => setExposure({ timeSpan: e.target.value }));
  $('exposureStep').innerHTML = EXPOSURE_STEPS.map((m) => `<option value="${m}">every ${m} min</option>`).join('');
  $('exposureSpacing').innerHTML = EXPOSURE_AUTO_SPACINGS.map((a) => `<option value="${a.id}">${a.label}</option>`).join('')
    + EXPOSURE_SPACINGS.map((m) => `<option value="${m}">${fmtMetres(m)}</option>`).join('');
  $('exposureSky').innerHTML = EXPOSURE_SKIES.map((s) => `<option value="${s.id}">${s.label}</option>`).join('');
  $('exposureDome').innerHTML = EXPOSURE_DOMES.map((d) => `<option value="${d.id}">${d.label}</option>`).join('');
  $('exposureGround').innerHTML = EXPOSURE_GROUNDS.map((g) => `<option value="${g.id}">${g.label}</option>`).join('');
  $('exposureGround').addEventListener('change', (e) => setExposureGround(+e.target.value));
  $('exposureSky').addEventListener('change', (e) => setExposure({ sky: e.target.value }));
  $('exposureDome').addEventListener('change', (e) => setExposure({ dome: e.target.value }));
  $('exposureStep').addEventListener('change', (e) => setExposure({ step: +e.target.value }));
  $('exposureSpacing').addEventListener('change', (e) => setExposure({ spacing: EXPOSURE_AUTO_SPACINGS.some((a) => a.id === e.target.value) ? e.target.value : +e.target.value }));
  $('exposureRadius').innerHTML = EXPOSURE_RADII.map((m) => `<option value="${m}">${m ? fmtMetres(m) : 'Anywhere'}</option>`).join('');
  $('exposureRadius').addEventListener('change', (e) => {
    setExposure({ radius: +e.target.value });
    if (expo.picking === 'centre' && hoverAt) showWalkMarker(hoverAt);
  });
  // Ticking it again also restarts a stopped run.
  $('exposureAuto').addEventListener('change', (e) => setExposure({ auto: e.target.checked, ...(e.target.checked ? { stoppedKey: '' } : {}) }));
  $('exposureStop').addEventListener('click', stopExposure);
  $('exposureView').addEventListener('change', (e) => setExposureView(e.target.value));
  // Esc puts the picker down.
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && expo.picking) { e.preventDefault(); e.stopPropagation(); setExposurePicking(false); }
  }, true);
  exposureBound = true;
  syncExposurePanel();
}

function bindPointer() {
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('pointerdown', (e) => document.body.classList.toggle('touch', e.pointerType === 'touch'), true);
  canvas.addEventListener('pointerdown', (e) => {
    canvas.focus();
    canvas.setPointerCapture(e.pointerId);
    if (walker.active && e.pointerType === 'touch' && !stick) {
      const r = canvas.getBoundingClientRect();
      if (e.clientX < r.left + r.width / 2) { startStick(e); return; }
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1 && moving()) {
      // Pedestrian and drive modes: any button (or one finger) drags to look.
      drag = { mode: 'look', x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, button: e.button };
      if (walker.active) walker.skipFall();
      else driver.dragging = true;
      canvas.classList.add('dragging');
    } else if (pointers.size === 1 && e.button === 0 && !e.altKey && !pickingSpot() && personAt(e) != null) {
      startPersonDrag(e, personAt(e));
    } else if (pointers.size === 1 && selectionTool.wants(e)) {
      // The Selection widget's Free draw and Rectangle modes: a left drag draws a shape.
      drag = { mode: 'select', x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, button: e.button };
      selectionTool.begin(e);
    } else if (pointers.size === 1) {
      // Rhino-style mouse: right-drag orbits (Shift + right pans), left/middle-drag pans.
      // Alt + left orbits for trackpads; on touch screens one finger orbits. Top-down and level
      // parallel views keep their tilt: right-drag turns them about Z instead, and one finger pans.
      const rules = viewRules(), rightDrag = e.pointerType !== 'touch' && e.button === 2 && !e.shiftKey;
      const orbit = rules === 'orbit' && (e.pointerType === 'touch' || rightDrag || (e.button === 0 && e.altKey));
      const mode = orbit ? 'orbit' : rightDrag ? rules : 'pan';
      drag = { mode, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, button: e.button };
      // Top views turn about a dial whose middle is a fixed distance left of where the drag starts,
      // so the turn feels the same wherever it starts.
      if (mode === 'top') Object.assign(drag, { cx: e.clientX - innerWidth * DIAL_OFFSET, cy: e.clientY, at: 0 });
      pivot = null;
      if (orbit) pickPoint(e).then((p) => { if (drag && drag.mode === 'orbit') pivot = p; });
      else if (mode === 'pan') pickDepth(e, drag);
      canvas.classList.add('dragging');
    } else if (pointers.size === 2 && !moving()) {
      selectionTool.cancel();
      drag = { mode: 'pinch', ...pinchInfo() };
      pickDepth({ clientX: drag.cx, clientY: drag.cy }, drag);
    }
    syncCompassOverlay();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (stick && e.pointerId === stick.id) { moveStick(e); return; }
    hoverAt = { clientX: e.clientX, clientY: e.clientY };
    if (pickingSpot() && !drag) showWalkMarker(hoverAt);
    if (!drag) {
      const id = pickingSpot() ? null : personAt(e);
      setPersonHover(id);
      canvas.classList.toggle('over-person', id != null);
    }
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!drag) return;
    if (drag.mode === 'person') { dragPerson(e); return; }
    if (drag.mode === 'select') {
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) drag.moved = true;
      selectionTool.move(e);
      return;
    }
    if (drag.mode === 'pinch' && pointers.size === 2) {
      const p = pinchInfo(), r = canvas.getBoundingClientRect();
      camera.pan(p.cx - drag.cx, p.cy - drag.cy, r.height, drag.depth);
      const ndc = [((p.cx - r.left) / r.width) * 2 - 1, 1 - ((p.cy - r.top) / r.height) * 2];
      const before = camera.distance;
      camera.zoomAt(drag.dist / p.dist, drag.depth ? camera.pointAtDepth(...ndc, drag.depth) : camera.planePoint(...ndc));
      if (drag.depth) drag.depth *= camera.distance / before;
      Object.assign(drag, p);
      redraw();
      return;
    }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) drag.moved = true;
    drag.x = e.clientX; drag.y = e.clientY;
    if (drag.mode === 'look') (driver.active ? driver : walker).turn(dx, dy);
    else if (drag.mode === 'orbit') camera.orbit(dx, dy, pivot);
    else if (drag.mode === 'top') turnByDial(e);
    else if (drag.mode === 'elevation') camera.yaw -= dx * 0.006;
    else if (drag.mode === 'pan') camera.pan(dx, dy, canvas.getBoundingClientRect().height, drag.depth);
    redraw();
  });

  const end = (e) => {
    if (stick && e.pointerId === stick.id) {
      // A tap there, without moving, selects as a tap anywhere else does.
      if (!stick.moved && e.type === 'pointerup') pickAt(e).then((h) => selectObject(h ? h.id : null, h ? h.p : null, false));
      endStick();
      return;
    }
    pointers.delete(e.pointerId);
    // A left click or tap without dragging selects the object under the pointer.
    // While choosing where to start walking, it starts there instead.
    // A shape drawn for the Selection widget selects what is inside it; a click selects as usual.
    if (pointers.size === 0 && drag?.mode === 'select') {
      if (drag.moved && e.type === 'pointerup') selectionTool.finish(e);
      else selectionTool.cancel();
    }
    if (pointers.size === 0 && drag?.mode === 'person') endPersonDrag(drag);
    else if (pointers.size === 0 && drag && !drag.moved && drag.mode !== 'pinch' && (drag.button === 0 || e.pointerType === 'touch') && e.type === 'pointerup') {
      if (choosingStart()) startWalkAt(e);
      else if (expo.picking) pickExposure(e);
      else if (state.person.placing) placePersonAt(e);
      else if (measureTool.state.picking) measureTool.clickAt(e);
      else if (walker.active && !walker.pending && personAt(e) != null) selectPerson(personAt(e));
      else pickAt(e).then((h) => selectObject(h ? h.id : null, h ? h.p : null, e.shiftKey));
    }
    if (pointers.size === 0) { drag = null; driver.dragging = false; canvas.classList.remove('dragging'); }
    else if (pointers.size === 1) {
      const [p] = pointers.values();
      drag = { mode: moving() ? 'look' : viewRules() === 'orbit' ? 'orbit' : 'pan', x: p.x, y: p.y, moved: true };
    }
    syncCompassOverlay();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => { setPersonHover(null); canvas.classList.remove('over-person'); if (pickingSpot() && state.walkMarker) { placing.next = null; state.walkMarker = null; redraw(); } });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!model) return;
    if (moving()) { (driver.active ? driver : walker).zoom(e.deltaY); redraw(); return; }
    const unit = e.deltaMode === 1 ? 0.05 : e.deltaMode === 2 ? 1 : 0.0015;
    const factor = Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * unit)));
    const now = performance.now();
    // A burst of wheel events zooms about the surface under the pointer. The first waits for the
    // pick, as the camera's distance can put the plane through its target far behind that surface.
    if (!wheelZoom || now - wheelZoom.t >= 600 || Math.hypot(e.clientX - wheelZoom.x, e.clientY - wheelZoom.y) >= 4) {
      const z = (wheelZoom = { t: now, x: e.clientX, y: e.clientY, ready: false, p: null, factor: 1, ndc: toNdc(e) });
      pickPoint(e).catch(() => null).then((p) => {
        Object.assign(z, { p, ready: true });
        camera.zoomAt(z.factor, p || camera.planePoint(...z.ndc));
        redraw();
      });
    }
    wheelZoom.t = now;
    if (!wheelZoom.ready) { wheelZoom.factor *= factor; return; }
    camera.zoomAt(factor, wheelZoom.p || camera.planePoint(...toNdc(e)));
    redraw();
  }, { passive: false });

  canvas.addEventListener('dblclick', async (e) => {
    if (!model || walker.active) return;
    const p = await pickPoint(e);
    if (p) animateFocus(p); else zoomExtents();
  });
}

// The compass: turned so that its arrow points to north on the screen, with the N kept upright.
// The way the view faces along the ground is the yaw + 180°, at any pitch.
function syncCompass() {
  const r = (camera.yaw * 180) / Math.PI + 180 - state.sun.north;
  $('compassDial').setAttribute('transform', `rotate(${r})`);
  $('compassN').setAttribute('transform', `rotate(${-r} 0 -21)`);
  $('compassOverlayDial').setAttribute('transform', `rotate(${r})`);
  $('compassOverlayN').setAttribute('transform', `rotate(${-r} 0 -27)`);
}

// While the window is a dial, a large see-through compass shows where the dial's middle is.
function syncCompassOverlay() {
  const el = $('compassOverlay'), on = drag?.mode === 'top';
  el.hidden = !on;
  if (on) { el.style.left = `${drag.cx}px`; el.style.top = `${drag.cy}px`; }
}

// Turns the view the short way round to face a compass bearing (degrees clockwise from north),
// keeping its tilt: around the middle of the view, or on the spot when walking.
function faceBearing(bearing) {
  if (!model) return;
  const from = camera.yaw, to = ((state.sun.north - bearing) * Math.PI) / 180 - Math.PI;
  const turn = wrapAngle(to - from);
  if (Math.abs(turn) < 1e-4) return;
  const t0 = performance.now(), dur = 260;
  const step = (now) => {
    const t = Math.min(1, (now - t0) / dur), k = 1 - Math.pow(1 - t, 3);
    setHeading(from + turn * k);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function setHeading(yaw) {
  if (viewNow === 'sun' && !moving()) return; // the sun sets the Sun view's direction
  const eye = camera.eye;
  camera.yaw = yaw;
  if (walker.active && !walker.follow) camera.target = V3.sub(eye, V3.scale(camera.dir, camera.distance));
  redraw();
}

const wrapAngle = (a) => ((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;

// The pointer's angle around the middle of an element, as on a dial. Too near the middle, the angle
// means little.
function dialAngle(el, e) {
  const r = el.getBoundingClientRect(), x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
  return Math.hypot(x, y) < 8 ? null : Math.atan2(y, x);
}

// Right-drag in a view looking straight down: the whole window is a dial, like the compass, its
// middle at (drag.cx, drag.cy). The view turns about the point under that middle, which stays put.
const DIAL_OFFSET = 0.1; // of the window's width, left of where the drag starts
function turnByDial(e) {
  const x = e.clientX - drag.cx, y = e.clientY - drag.cy;
  if (Math.hypot(x, y) < 8) return;
  const a = Math.atan2(y, x), mid = toNdc({ clientX: drag.cx, clientY: drag.cy });
  const before = camera.planePoint(...mid);
  camera.yaw += wrapAngle(a - drag.at);
  camera.target = V3.add(camera.target, V3.sub(before, camera.planePoint(...mid)));
  drag.at = a;
}

// Dragging the compass turns it like a dial, and the view with it. The drag only starts once the
// pointer has moved, so a click (a press and release without moving) on the N or a tick faces that
// way, and it carries on outside the compass, where the angle is easier to control.
function bindCompass() {
  const el = $('compass');
  let drag = null;
  el.addEventListener('pointerdown', (e) => {
    if (model && e.button === 0) drag = { id: e.pointerId, x: e.clientX, y: e.clientY, at: dialAngle(el, e), moved: false, point: e.target.closest('.compass-point') };
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
      drag.moved = true;
      el.setPointerCapture(e.pointerId);
      el.classList.add('dragging');
    }
    const a = dialAngle(el, e);
    if (a === null) return;
    if (drag.at !== null) setHeading(camera.yaw + wrapAngle(a - drag.at));
    drag.at = a;
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (e.type === 'pointerup' && !drag.moved && drag.point) faceBearing(+drag.point.dataset.bearing);
    drag = null;
    el.classList.remove('dragging');
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}

function startStick(e) {
  stick = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  const el = $('walkStick'), r = el.offsetParent?.getBoundingClientRect() || { left: 0, top: 0 };
  el.style.left = e.clientX - r.left + 'px';
  el.style.top = e.clientY - r.top + 'px';
  el.classList.add('active');
  if (walker.active) walker.skipFall();
}

function moveStick(e) {
  const dx = e.clientX - stick.x, dy = e.clientY - stick.y, d = Math.hypot(dx, dy);
  if (d > 6) stick.moved = true;
  if (!stick.moved) return;
  walker.stick = [-dy / STICK_R, dx / STICK_R];
  const k = d > STICK_R ? STICK_R / d : 1, el = $('walkStick');
  el.firstElementChild.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  el.classList.toggle('run', walker.active && d / STICK_R > WALK.STICK_RUN);
}

// The driving pad: each button holds its control while pressed, so two can be held at once
// (gas with a steer, for instance).
for (const b of document.querySelectorAll('#drivePad [data-in]')) {
  const k = b.dataset.in;
  const release = () => { b.classList.remove('on'); driver.input[k] = false; };
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('on'); driver.input[k] = true; });
  b.addEventListener('pointerup', release);
  b.addEventListener('pointercancel', release);
  b.addEventListener('lostpointercapture', release);
}

function endStick() {
  stick = null;
  walker.stick = null;
  const el = $('walkStick');
  el.classList.remove('active', 'run');
  el.style.left = el.style.top = el.firstElementChild.style.transform = '';
}

window.devMode = false;
function setDevMode(on) {
  state.devMode = on;
  window.devMode = on;
  $('devLabel').hidden = !on;
  document.body.classList.toggle('dev', on);
  if (cameraList) fillCameraMenu(); // Drive is listed in developer mode only
  if (!on) driver.exit();
  clearInterval(diag.timer);
  if (on) { diagReset(); diag.timer = setInterval(showDiag, 500); }
  showDiag();
}

// Developer diagnostics: an overlay over the model with the frame rate and what the GPU holds.
// The viewer draws only when something changes, so an untouched view shows 0 frames a second;
// "display" is how often the browser offers a frame (the screen's refresh rate).
const diag = { timer: 0, t0: 0, ticks: 0, frames: 0, cpu: 0, cpuMax: 0, gpu: 0, gpuN: 0, gpuWaiting: false };
function diagReset() { Object.assign(diag, { t0: performance.now(), ticks: 0, frames: 0, cpu: 0, cpuMax: 0, gpu: 0, gpuN: 0 }); }
function diagFrame(t) {
  const ms = performance.now() - t;
  diag.frames++; diag.cpu += ms; diag.cpuMax = Math.max(diag.cpuMax, ms);
  // Until the GPU has finished the frame: one frame at a time, so the measuring costs nothing.
  if (diag.gpuWaiting) return;
  diag.gpuWaiting = true;
  const t1 = performance.now();
  renderer.device.queue.onSubmittedWorkDone().then(() => { diag.gpu += performance.now() - t1 + ms; diag.gpuN++; diag.gpuWaiting = false; });
}
function showDiag() {
  const el = $('diag'), on = state.devMode && !!model && !!renderer;
  el.hidden = !on;
  if (!on) return;
  const s = (performance.now() - diag.t0) / 1000 || 1, n = (v) => Math.round(v).toLocaleString();
  const ms = (v) => v.toFixed(v < 10 ? 1 : 0), st = renderer.stats, info = renderer.adapterInfo;
  const dpr = Math.min(window.devicePixelRatio || 1, 2), heap = performance.memory?.usedJSHeapSize;
  const rows = [
    ['fps', `${n(diag.frames / s)} drawn · ${n(diag.ticks / s)} display`],
    ['frame', diag.frames ? `${ms(diag.cpu / diag.frames)} ms CPU (max ${ms(diag.cpuMax)}) · ${diag.gpuN ? ms(diag.gpu / diag.gpuN) + ' ms GPU' : '–'}` : 'idle'],
    ['view', `${canvas.width} × ${canvas.height} px @${dpr}× · MSAA ${MSAA}×`],
    ['model', `${n(st.triangles)} triangles · ${n(st.vertices)} vertices · ${renderer.batches.length} batches`],
    ['memory', `${st.bytes < 1048576 ? (st.bytes / 1024).toFixed(0) + ' KB' : (st.bytes / 1048576).toFixed(1) + ' MB'} geometry${heap ? ` · ${(heap / 1048576).toFixed(0)} MB JS heap` : ''}`],
  ];
  // The last frame's main view (shadows and ambient occlusion draw more), and the magic trees in low detail.
  const cells = renderer.hasLow ? [...renderer.cellTall.keys()].filter((i) => renderer.cellTall[i] > 0) : [];
  rows.splice(4, 0, ['drawn', `${n(st.drawn || 0)} triangles${cells.length ? ` · ${Math.floor((100 * cells.filter((i) => renderer.cellLow[i]).length) / cells.length)}% of tree cells simple` : ''}`]);
  if (info) rows.push(['adapter', [info.vendor, info.architecture, info.description].filter(Boolean).join(' · ') || 'unknown']);
  el.innerHTML = rows.map(([k, v]) => `<div><b>${k}</b>${v}</div>`).join('');
  diagReset();
}

function pinchInfo() {
  const [a, b] = [...pointers.values()];
  return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
}

function animateFocus(q) {
  const from = camera.snapshot();
  camera.focus(q);
  const to = camera.snapshot();
  camera.restore(from);
  const t0 = performance.now(), dur = 260;
  const step = (now) => {
    const t = Math.min(1, (now - t0) / dur), k = 1 - Math.pow(1 - t, 3);
    camera.target = from.target.map((v, i) => v + (to.target[i] - v) * k);
    camera.distance = from.distance + (to.distance - from.distance) * k;
    redraw();
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---------------------------------------------------------------------------------------------
// Lights: the file's point and spot lights, lamps added here (B puts one just off the surface
// under the cursor, towards the eye; Shift+B removes the added ones) and the walker's torch.

let hoverAt = null;
function placeLamp() {
  if (!hoverAt) return;
  pickAt(hoverAt).then((h) => {
    if (!h) return;
    const mpu = METRES_PER_UNIT[model.units] || 1, back = V3.norm(V3.sub(camera.eye, h.p));
    const p = V3.add(h.p, V3.scale(back, 0.4 / mpu));
    const n = state.lamps.filter((l) => l.src === 'added').length + 1;
    // A new lamp joins the selection, if there is one; otherwise all lamps shine anyway.
    state.lamps = [...state.lamps, { name: `Lamp ${n}`, src: 'added', on: state.lamps.some((l) => l.on), p, rgb: [1, 0.62, 0.32], power: 25, range: 30 }];
    syncLightsPanel();
    redraw();
  });
}
function clearLamps() { state.lamps = state.lamps.filter((l) => l.src !== 'added'); syncLightsPanel(); redraw(); }

function setTorch(on) { state.torch = on; syncLightsPanel(); redraw(); }

function setLightsOn(on) {
  state.lightsOn = on;
  $('lightsOn').checked = on;
  $('lightsQuick').setAttribute('aria-pressed', String(on));
  syncLightsPanel();
  redraw();
}

// The file's and added lamps that shine: none while the lights are off, else the selected ones,
// or all of them when none is selected. The torch has its own switch.
function litLamps() {
  if (!state.lightsOn) return [];
  return state.lamps.some((l) => l.on) ? state.lamps.filter((l) => l.on) : state.lamps;
}

// The lamps that light the scene this frame: the torch first (held at chest height, a little to
// the right, pointing where the walker looks), then the lights that shine. The renderer uses the
// first MAX_LAMPS; lampShadowPlan decides which of those cast shadows.
function shownLamps() {
  let on = litLamps();
  if ((driver.active || driver.parked) && model) on = [...driver.headlamps(), ...on];
  if (driver.active && model) return on;
  if (!state.torch || !walker.active || !model) return on;
  const u = 1 / (METRES_PER_UNIT[model.units] || 1);
  // In your hand: below and to the right of your eyes, or the figure's, in the follow view.
  let hand = V3.add(camera.eye, V3.add(V3.scale(camera.right, 0.2 * u), V3.scale(camera.up, -0.3 * u))), dir = camera.forward;
  if (walker.follow) {
    const [fx, fy] = walker.facing, at = walker.eye;
    hand = [at[0] + (fx * 0.3 + fy * 0.2) * u, at[1] + (fy * 0.3 - fx * 0.2) * u, at[2] - 0.4 * u];
    dir = V3.norm([fx, fy, -0.15]);
  }
  return [{ name: 'Torch', p: hand, dir, inner: 9, outer: 20, rgb: [1, 0.94, 0.84], power: 20, range: 40 }, ...on];
}

function toggleLightsPanel() {
  state.lightsPanel = !state.lightsPanel;
  $('lightsPanel').hidden = !state.lightsPanel;
  document.querySelector('[data-act="lights"]').setAttribute('aria-pressed', String(state.lightsPanel));
  syncLightsPanel();
}

function syncLightsPanel() {
  if (!state.lightsPanel) return;
  // Which lights the renderer uses and which cast shadows, as it will see them.
  const shown = shownLamps().slice(0, MAX_LAMPS), plan = lampShadowPlan(shown), lit = litLamps();
  const status = (l) => {
    const i = shown.indexOf(l);
    if (!lit.includes(l)) return 'off';
    if (i < 0) return `not shown (${MAX_LAMPS} at most)`;
    return plan[i] ? 'shadows' : 'no shadows';
  };
  const hex = (rgb) => `#${rgb.map((v) => Math.round(255 * Math.min(1, v) ** (1 / 2.2)).toString(16).padStart(2, '0')).join('')}`;
  const row = (l, i) => `<div class="light-row${lit.includes(l) ? '' : ' off'}" data-i="${i}">
      <input type="checkbox" ${l.on ? 'checked' : ''} aria-label="Select ${escapeHtml(l.name)}" title="Select: only the selected lights shine (all of them when none is)">
      <span class="swatch" style="background:${hex(l.rgb)}"></span>
      <span class="light-name" title="${escapeHtml(l.name)}">${escapeHtml(l.name)}</span>
      <span class="light-meta">${l.dir ? 'Spot' : 'Point'} · ${status(l)}</span>
      ${l.src === 'added' ? '<button class="x" title="Remove this lamp" aria-label="Remove">×</button>' : ''}</div>`;
  const group = (title, src) => {
    const rows = state.lamps.map((l, i) => (l.src === src ? row(l, i) : '')).join('');
    return rows ? `<div class="lights-group">${title}</div>${rows}` : '';
  };
  const torchMeta = !walker.active ? 'in walk mode' : state.torch ? (plan[0] ? 'shadows' : 'on') : 'off';
  $('lightsList').innerHTML = `<div class="light-row${state.torch ? '' : ' off'}" data-torch>
      <input type="checkbox" ${state.torch ? 'checked' : ''} aria-label="Torch on">
      <span class="swatch" style="background:#fff4e0"></span>
      <span class="light-name">Torch (T)</span><span class="light-meta">Spot · ${torchMeta}</span></div>`
    + (group('From the Rhino file', 'file') || '<div class="lights-empty">The Rhino file has no point or spot lights.</div>')
    + group('Added here', 'added');
}

function showLightsHelp() {
  Dialog.open({ title: 'Lights', html: true, width: 360, body: `<p>The Rhino file's point and spot lights, lamps you add and the walker's torch light the model; they show best at night.</p>
    <p><kbd>B</kbd> adds a lamp just off the surface under the cursor · <kbd>Shift</kbd>+<kbd>B</kbd> removes the lamps you added · <kbd>T</kbd> switches the torch on and off while walking.</p>
    <p>The switch at the top (or the bulb on the Lights button in the Tools menu) turns the file's and added lights on and off. While on, the ticked lights shine; with none ticked, all of them do. The torch has its own checkbox.</p>
    <p>Up to ${MAX_LAMPS} lights shine at once: the torch first, then the list in order. The torch and about four lamps also cast shadows.</p>` });
}

function bindLightsPanel() {
  document.querySelector('[data-act="lights"]').addEventListener('click', toggleLightsPanel);
  $('lightsClose').addEventListener('click', () => state.lightsPanel && toggleLightsPanel());
  $('lightsHelp').addEventListener('click', showLightsHelp);
  $('lightsOn').addEventListener('change', (e) => setLightsOn(e.target.checked));
  $('lightsQuick').addEventListener('click', () => setLightsOn(!state.lightsOn));
  $('lightsCombo').addEventListener('click', (e) => { if (e.target === e.currentTarget) toggleLightsPanel(); }); // the gaps round the icon
  setLightsOn(state.lightsOn);
  $('lightsList').addEventListener('change', (e) => {
    const r = e.target.closest('.light-row');
    if (!r) return;
    if (r.hasAttribute('data-torch')) { setTorch(e.target.checked); return; }
    state.lamps[+r.dataset.i].on = e.target.checked;
    syncLightsPanel();
    redraw();
  });
  $('lightsList').addEventListener('click', (e) => {
    const r = e.target.closest('.light-row');
    if (!r || !e.target.closest('.x')) return;
    state.lamps.splice(+r.dataset.i, 1);
    syncLightsPanel();
    redraw();
  });
}

// Widget shortcuts. A click (or keyboard focus) in a widget that has shortcuts makes it the active
// widget, marked on its title bar; a click in the view, or in a widget without them, ends that.
// Keys go to the active widget first, and on to the model when it doesn't use them.
const widgetKeys = new Map(); // panel id -> (keydown event) => true when the widget used the key
let activeWidget = null;
function setActiveWidget(p) {
  if (p === activeWidget) return;
  activeWidget?.classList.remove('active-widget');
  activeWidget = p;
  p?.classList.add('active-widget');
}
function bindWidgetKeys() {
  widgetKeys.set('layersPanel', rowListKeys(layerRows, (layers, row) => openMaterialDialog(layers, row)));
  widgetKeys.set('blocksPanel', rowListKeys(blockRows, (ids, row) => openBlockDialog(ids, row)));
  const pick = (e) => {
    const p = e.target.closest?.('.side .panel');
    if (p) setActiveWidget(widgetKeys.has(p.id) ? p : null);
    else if (e.target === canvas) setActiveWidget(null);
  };
  window.addEventListener('pointerdown', pick, true);
  window.addEventListener('focusin', pick, true);
}
function widgetKey(e) {
  if (!activeWidget) return false;
  if (activeWidget.hidden || !activeWidget.offsetParent) { setActiveWidget(null); return false; }
  return !!widgetKeys.get(activeWidget.id)?.(e);
}

// Shortcuts for a list of rows (Layers, Blocks): Ctrl+A all the rows, the arrows move the selection
// (Shift: extend it), Space shows or hides the selected rows (as clicking the first one's eye),
// Enter opens their window, Esc clears the selection.
function rowListKeys(rows, open) {
  return (e) => {
    const k = e.key, ctrl = e.ctrlKey || e.metaKey, sel = rows.list();
    const first = sel.length ? rows.rows.find((r) => r.key === sel[0]) : null;
    if (ctrl && !e.altKey && k.toLowerCase() === 'a') { rows.all(); return true; }
    if (ctrl || e.altKey) return false;
    if (k === 'ArrowDown' || k === 'ArrowUp') { rows.step(k === 'ArrowDown' ? 1 : -1, e.shiftKey); return true; }
    if (k === ' ' && first) { first.row.querySelector('.eye').click(); return true; }
    if (k === 'Enter' && first) { open(sel, first.row); return true; }
    if (k === 'Escape' && sel.length) { rows.set([]); return true; }
    return false;
  };
}

function onKey(e) {
  // A checkbox or radio button with the focus (as after clicking an eye) doesn't take the keys.
  const typing = !!e.target.matches?.('input:not([type="checkbox"], [type="radio"]), select, textarea');
  if (!typing && model && !walker.active && !driver.active && widgetKey(e)) { e.preventDefault(); return; }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !typing && model) {
    const k = e.key.toLowerCase();
    if (k === 'z' || k === 'y') { e.preventDefault(); stepHistory(k === 'y' || e.shiftKey); return; }
    if (k === 'a') { e.preventDefault(); selectAll(); return; }
  }
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  // Pedestrian mode: movement keys walk, Esc stops; other shortcuts still work.
  if (walker.active) {
    if (walker.key(e, true)) { e.preventDefault(); if (k === 'c') { syncWalkPanel(); savePrefs(); } return; }
    // F within 5 m of the parked car gets back in, as walking into it does.
    if (k === 'f' && driver.parked && !e.repeat) { if (driver.near(walker.pos, 5)) { e.preventDefault(); enterVehicle(); return; } }
    if (k === 'escape') { e.preventDefault(); leaveWalk(); return; }
  }
  if (driver.active) {
    if (driver.key(e, true)) { e.preventDefault(); if (k === 'c' || k === 't' || k === 'm') { syncDrivePanel(); savePrefs(); syncLightsPanel(); } return; }
    if (k === 'f' && !e.repeat) { e.preventDefault(); exitVehicle(); return; }
    if (k === 'escape') { e.preventDefault(); leaveWalk(); return; }
  }
  if (walker.placing && k === 'escape') { e.preventDefault(); walker.exit(); return; }
  if (state.person.placing && k === 'escape') { e.preventDefault(); setPersonPlacing(false); return; }
  if (measureTool.state.picking && k === 'escape') { e.preventDefault(); measureTool.cancel(); return; }
  if (selectionTool.state.shape && k === 'escape') { e.preventDefault(); selectionTool.cancel(); return; }
  if (driver.placing && k === 'escape') { e.preventDefault(); driver.exit(); return; }
  const actions = {
    f: zoomExtents,
    1: () => pickView('top'), 2: () => pickView('elevation'), 3: () => pickView('perspective'), 4: () => pickView('walk'), 5: () => { if (state.devMode) pickView('drive'); }, 6: () => pickView('sun'),
    m: () => setMode(MODES[(MODES.findIndex(([id]) => id === state.mode) + 1) % MODES.length][0]),
    e: () => toggle('showEdges'), c: () => toggle('showCurves'), x: () => toggle('xray'), o: () => toggle('ao'), l: () => toggle('layers'), k: () => { if (model.blocks.size) toggle('blocks'); }, s: toggleDatePanel,
    '?': toggleHelp, escape: () => {
      closeLayerMenu(); $('matDialog').hidden = true; $('blockDialog').hidden = true; $('fileDialog').hidden = true; selectObject(null); selectPerson(null); },
    delete: () => { if (state.personSel != null) removePerson(state.personSel); },
    backspace: () => { if (state.personSel != null) removePerson(state.personSel); },
    h: hideSelected,
    b: () => (e.shiftKey ? clearLamps() : placeLamp()),
    t: () => { if (walker.active) setTorch(!state.torch); },
    g: toggleLightsPanel,
    u: toggleComfortPanel,
  };
  if (actions[k] && (model || ['?', 'escape', 'l'].includes(k))) { e.preventDefault(); actions[k](); }
}

// ---------------------------------------------------------------------------------------------
// Toolbar and chrome

// Top, Elevation, Perspective and the file's named views each keep their own camera: leaving one
// remembers it, and coming back restores it. The first visit, or picking the view you are in, gives
// the view's default: zoom extents, or the camera saved in the file. Named views are read-only.
// viewNow is the view the camera belongs to: the last one picked. Walk is listed with them but has
// no camera of its own: see startWalk.
let viewNow = 'perspective', viewCams = {};
// How the view moves (see movementRules). A named view keeps the rules of its saved camera, so that
// orbiting one up to straight down or through level doesn't catch it there.
const viewRules = () => { if (viewNow === 'sun') return 'pan'; const named = namedViewOf(viewNow); return movementRules(named ? camera.fromRhino(named) : camera); };
function pickView(id) {
  // From walking to driving or back: out of one, then into the other.
  if ((id === 'walk' && driver.active) || (id === 'drive' && walker.active)) { leaveWalk(() => pickView(id)); return; }
  if (id === 'walk') { driver.exit(); startWalk(); return; }
  if (id === 'drive') { if (state.devMode) { walker.exit(); startDrive(); } return; }
  if (moving()) { leaveWalk(() => { if (id !== viewNow) pickView(id); }); return; }
  walker.exit();
  driver.exit();
  if (id === 'sun' && !sunViewDir()) { notice(activeLocation() ? 'The sun is down at this date and time, so there is no Sun view. Pick a time in daylight.' : 'The Sun view needs a location, to know where the sun is. Set one in the Date widget.', true, 6000); syncToolbar(); return; }
  if (viewNow !== id) viewCams[viewNow] = camera.snapshot();
  if (id === 'sun') sunCam.down = false;
  const saved = viewNow !== id && viewCams[id], named = namedViewOf(id);
  viewNow = id;
  if (!saved && !named && id === 'sun') { aimSunCamera(true); zoomExtents(); syncToolbar(); return; }
  if (!saved && !named) { setView(id, true); return; }
  camera.restore(saved || camera.fromRhino(named));
  syncToolbar();
  redraw();
}

// The Sun view: a parallel camera looking the way the sunlight goes, so what it sees is what the sun
// lights. It pans and zooms but does not orbit: the date, time and location turn it. It turns about
// the point on the view's centre line at the ground's height (sunViewGround), so the ground in the
// middle of the view stays there as the sun moves. (Not the first surface at the middle: that can be
// a canopy or a dome high above, which would swing the ground away.)
// With the sun down it stays as it was.
const sunCam = { down: false };
// The ground's height, roughly: the middle of the heights of the bottoms of the parts shown, so one
// big object reaching far down (an enclosing dome, a deep basement) does not move it.
function sunViewGround() {
  const z = visibleBatches().map((b) => b.min[2]).sort((a, b) => a - b);
  return z.length ? z[z.length >> 1] : 0;
}
function sunViewDir() {
  const pos = activeLocation() ? sunPosition() : null;
  return pos && pos.altitude > 0 ? sunVector(pos.azimuth, pos.altitude, state.sun.north) : null;
}
// Each frame in the Sun view: turns it to the sun if the sun has moved. force: even if it has not.
function aimSunCamera(force = false) {
  if (viewNow !== 'sun' || moving() || !model) return;
  const d = sunViewDir();
  if (!d) {
    if (!sunCam.down) { sunCam.down = true; notice('The sun is down: the Sun view stays where it was until it rises.', false, 5000); }
    return;
  }
  sunCam.down = false;
  const pitch = Math.min(Math.asin(Math.max(-1, Math.min(1, d[2]))), (89.99 * Math.PI) / 180), yaw = Math.atan2(d[1], d[0]);
  if (!force && camera.ortho && Math.abs(pitch - camera.pitch) < 1e-6 && Math.abs(wrapAngle(yaw - camera.yaw)) < 1e-6) return;
  // Along the centre line (which leaves the picture as it is) to the ground's height, then turned.
  const z0 = sunViewGround(), f = camera.dir;
  if (camera.ortho && Math.abs(f[2]) > 1e-6) camera.target = V3.add(camera.target, V3.scale(f, (z0 - camera.target[2]) / f[2]));
  Object.assign(camera, { yaw, pitch, ortho: true });
  redraw();
}

// The toolbar's Camera menu. Picking leaves it open, to compare views.
const CAMERAS = [['top', 'Top', '1'], ['elevation', 'Elevation', '2'], ['perspective', 'Perspective', '3'], ['sun', 'Sun view', '6']];
const namedViewOf = (id) => (typeof id === 'string' && id.startsWith('named:') ? model?.views[+id.slice(6)] : null);
const isCameraId = (id) => CAMERAS.some(([c]) => c === id) || !!namedViewOf(id);
let cameraList = null, cameraMenu = null;

function bindCameraMenu() {
  cameraList = new ChoiceList({ label: 'Cameras', onPick: (id) => model && pickView(id) });
  cameraMenu = new ToolbarMenu($('btnCamera'), { label: 'Camera' });
  cameraMenu.body.append(cameraList.el);
  fillCameraMenu();
}

function showNamedViewsHelp() {
  cameraMenu.close();
  Dialog.open({ title: 'Named views', html: true, width: 380, body: `<p>These are the views saved by name in the Rhino file. In Rhino, they are made and managed with the <b>NamedView</b> command.</p>
    <p>Here they can be picked but not changed. Moving the camera from one does not alter the file, and picking it again goes back to the saved view. To add or change a named view, do it in Rhino and open the file again.</p>
    <p>The camera matches Rhino's as closely as it can, so the framing may differ a little.</p>` });
}

function fillCameraMenu() {
  const named = (model?.views || []).map((v, i) => ({ id: `named:${i}`, label: v.name }));
  cameraList.setGroups([...(named.length ? [{ heading: 'From this file', help: { title: 'About named views', run: showNamedViewsHelp }, items: named }] : []),
    { items: [...CAMERAS.map(([id, label, hint]) => ({ id, label, hint })), { id: 'walk', label: 'Walk', hint: '4' }, ...(state.devMode ? [{ id: 'drive', label: 'Drive', hint: '5' }] : [])] }]);
}

function syncCameraMenu() {
  const walking = walker.active || walker.placing, driving = driver.active || driver.placing;
  cameraList?.setActive(walking ? 'walk' : driving ? 'drive' : viewNow);
  const name = walking ? 'Walk' : driving ? 'Drive' : namedViewOf(viewNow)?.name || CAMERAS.find(([id]) => id === viewNow)?.[1];
  $('cameraName').textContent = name;
  $('btnCamera').title = `Camera: ${name}`;
}
// Walking starts from Walk in the camera list, which usually first asks where to start: the figure
// follows the cursor, a marker shows the spot under it, and a click there starts walking (as Street
// View's figure is dropped). Esc or another camera cancels. The start is found as a lamp's place is
// (B): the surface under the cursor, a little towards the eye; the walker then stands on the ground
// below it. With a perspective camera already near the ground, walking starts where it is.
// Picking Walk while walking shows its panel again, if closed. Walking ends through the fade, by
// Esc or another camera; walkFrom is the camera it started from, which it then goes back to.
const WALK_MARKER = 1;   // marker radius (m)
const WALK_NEAR = 3;     // camera at most this high above the surface below it (m): no choosing
const placing = { busy: false, next: null, checking: false };
let walkFrom = null, leaving = null;
function startWalk() {
  cameraMenu.close();
  if (walker.active) { $('walkPanel').hidden = false; canvas.focus(); return; }
  if (!model || walker.placing || placing.checking) return;
  if (camera.ortho) { startPlacing(); return; }
  placing.checking = true;
  heightAboveGround().then((h) => {
    placing.checking = false;
    if (walker.active || walker.placing || !model) return;
    if (h != null && h <= WALK_NEAR) fadeIntoWalk(); else startPlacing();
  });
}
// Fades to black, stops walking, runs then (the latest, if asked again meanwhile) and fades back in.
function leaveWalk(then = null) {
  const first = !leaving, f = $('walkFade');
  leaving = then || (() => {});
  if (!first) return;
  f.classList.add('dark');
  setTimeout(() => {
    const next = leaving;
    leaving = null;
    walker.exit();
    driver.exit();
    next();
    f.classList.remove('dark');
  }, 250);
}
// Fades to black, starts walking (at start, or where the camera is) and fades back in. yaw: the
// camera's yaw to start with (see Camera.dir), after the camera to go back to has been kept.
function fadeIntoWalk(start = null, yaw = null) {
  const f = $('walkFade');
  placing.checking = true;
  f.classList.add('dark');
  canvas.focus();
  setTimeout(() => {
    placing.checking = false;
    $('walkHint').hidden = false;
    walkFrom = camera.snapshot();
    if (yaw != null) camera.yaw = yaw;
    walker.enter(start).then((ok) => { if (ok) $('walkPanel').hidden = false; f.classList.remove('dark'); syncToolbar(); syncWalkPanel(); syncLightsPanel(); syncPersonPanel(); redraw(); });
    syncToolbar();
  }, 250);
}
// Height (m) of the camera above the surface straight below it, or null with nothing there:
// a one-pixel orthographic view looking down (as checkSunlight looks towards the sun).
function heightAboveGround() {
  const mpu = METRES_PER_UNIT[model.units] || 1, u = 1 / mpu, eye = camera.eye, [mn] = visibleBounds();
  const far = eye[2] - mn[2] + u;
  if (far <= 0) return Promise.resolve(null);
  const W = renderer.width, H = renderer.height, hh = 0.005 * u * H;
  const view = M4.lookAt(eye, V3.add(eye, [0, 0, -1]), [0, 1, 0]);
  return renderer.pick(W / 2 - 0.5, H / 2 - 0.5, M4.mul(M4.ortho(hh, W / H, 0.01 * u, far), view), frameState())
    .then((h) => (h ? (eye[2] - h.p[2]) * mpu : null));
}
function startPlacing(who = walker) {
  who.place();
  canvas.classList.add('placing');
  canvas.classList.toggle('placing-car', who === driver);
  $('walkPlaceHint').innerHTML = `Click where to start ${who === driver ? 'driving' : 'walking'} · drag to move the view · <kbd>Esc</kbd> to cancel`;
  $('walkPlaceHint').hidden = false;
  if (hoverAt) showWalkMarker(hoverAt);
  syncToolbar();
  syncWalkPanel();
  canvas.focus();
}
function endPlacing() {
  canvas.classList.remove('placing', 'placing-car');
  $('walkPlaceHint').hidden = true;
  placing.next = null;
  if (state.walkMarker) { state.walkMarker = null; redraw(); }
}
// Moves the marker to the surface under the cursor (one pick at a time, the latest position next),
// while choosing where to walk or picking a layer for sun exposure.
function showWalkMarker(at) {
  if (placing.busy) { placing.next = at; return; }
  placing.busy = true;
  pickAt(at).then((h) => {
    if (pickingSpot()) {
      // At least about 12 pixels across, so it shows from far off too. The car's is its length across.
      const px = h && (2 * V3.len(V3.sub(h.p, camera.eye)) * Math.tan(camera.fov / 2)) / canvas.clientHeight;
      // Measuring, or picking the centre for Within (whose ring is drawn over the view): just the
      // 12 pixels, to show the point picked.
      const r = measureTool.state.picking || expo.picking === 'centre' ? 0 : (driver.placing ? DRIVE_MARKER : WALK_MARKER) / (METRES_PER_UNIT[model.units] || 1);
      state.walkMarker = h ? { p: h.p, r: Math.max(r, 6 * px) } : null;
      redraw();
    }
  }).finally(() => {
    placing.busy = false;
    const next = placing.next;
    placing.next = null;
    if (next && pickingSpot()) showWalkMarker(next);
  });
}
// A click while choosing: start walking (or driving) there.
function startWalkAt(e) {
  if (driver.placing) { startDriveAt(e); return; }
  pickAt(e).then((h) => {
    if (!h || !walker.placing) return;
    const mpu = METRES_PER_UNIT[model.units] || 1, back = camera.ortho ? camera.dir : V3.norm(V3.sub(camera.eye, h.p));
    walker.placing = false;
    endPlacing();
    fadeIntoWalk(V3.add(h.p, V3.scale(back, 0.4 / mpu)));
  });
}
// An easter egg of developer mode: driving starts from Drive in the camera list (or 5), listed only
// in developer mode, always by choosing where to start, with the
// car's footprint following the cursor. It faces the way the camera looks. Esc or another camera
// stops it; the Drive panel's Exit too.
const DRIVE_MARKER = 2.2; // marker radius (m): about the car's half length
function startDrive() {
  cameraMenu.close();
  if (driver.active) { $('drivePanel').hidden = false; canvas.focus(); return; }
  if (!model || driver.placing || placing.checking) return;
  startPlacing(driver);
}
function startDriveAt(e) {
  pickAt(e).then((h) => {
    if (!h || !driver.placing) return;
    const mpu = METRES_PER_UNIT[model.units] || 1;
    // Facing away from the camera; straight down, the top of the view is ahead.
    const f = camera.forward, flat = Math.hypot(f[0], f[1]) > 0.05 ? f : camera.up;
    const heading = Math.atan2(flat[1], flat[0]);
    // A little towards the eye, so a spot on a wall's foot is in front of it.
    const back = V3.norm([camera.eye[0] - h.p[0], camera.eye[1] - h.p[1], 0]);
    driver.placing = false;
    endPlacing();
    fadeIntoDrive(V3.add(h.p, V3.scale(back, 0.05 / mpu)), heading);
  });
}
function fadeIntoDrive(start, heading) {
  const f = $('walkFade');
  placing.checking = true;
  f.classList.add('dark');
  canvas.focus();
  setTimeout(() => {
    placing.checking = false;
    walkFrom = camera.snapshot();
    driver.enter(start, heading).then((ok) => {
      syncPersonPanel();
      if (ok) { $('drivePanel').hidden = false; $('driveHint').hidden = false; }
      f.classList.remove('dark'); syncToolbar(); syncDrivePanel(); redraw();
    });
    syncToolbar();
  }, 250);
}

// Exit vehicle (the Drive panel, or F): the car stays parked where it stopped, and walking starts
// just outside its driver's door, facing the way it faces. Walking into the car gets back in (the
// loop, Driver.touches); stopping walking takes the car away too, back to the camera from before.
let swapping = false;
function exitVehicle() {
  if (!driver.active || driver.pending || swapping) return;
  swapping = true;
  const f = $('walkFade');
  f.classList.add('dark');
  setTimeout(() => {
    const out = driver.park();
    $('drivePanel').hidden = true; $('driveHint').hidden = true;
    if (stick) endStick();
    // Walker.enter keeps the camera's heading: face the way the car does.
    camera.yaw = out.heading + Math.PI;
    walker.enter(out.p).then((ok) => {
      swapping = false;
      if (ok) { $('walkPanel').hidden = false; notice('Walk into the car, or press F near it, to drive it again.', false, 4000); }
      else driver.exit();
      f.classList.remove('dark'); syncToolbar(); syncWalkPanel(); syncLightsPanel(); redraw();
    });
    syncToolbar();
  }, 250);
}
function enterVehicle() {
  if (!driver.parked || swapping) return;
  swapping = true;
  walker.keys.clear(); walker.stick = null;
  const f = $('walkFade');
  f.classList.add('dark');
  setTimeout(() => {
    swapping = false;
    // Walking stops without going back to the camera from before, which driving keeps.
    const from = walkFrom;
    walkFrom = null;
    driver.resume();
    walker.exit();
    walkFrom = from;
    $('drivePanel').hidden = false;
    f.classList.remove('dark'); syncToolbar(); syncDrivePanel(); syncLightsPanel(); redraw();
  }, 250);
}

// The Drive panel -----------------------------------------------------------------------------

function showDriveHelp() {
  Dialog.open({ title: 'Driving', html: true, width: 420, body: `<p><b>Drive</b> in the camera list, or <kbd>5</kbd>, starts driving: click where the car should start. It faces the way the camera looks. Until you click you can still move the view; <kbd>Esc</kbd> cancels. Closing this panel does not stop you: pick Drive again to bring it back.</p>
    <p><kbd>W</kbd> or <kbd>↑</kbd> accelerates · <kbd>S</kbd> or <kbd>↓</kbd> brakes, then reverses · <kbd>A</kbd><kbd>D</kbd> or <kbd>←</kbd><kbd>→</kbd> steer · braking while steering pulls the handbrake, to slide round · <kbd>Space</kbd> horn · <kbd>T</kbd> headlights · <kbd>M</kbd> sounds · <kbd>F</kbd> gets out · <kbd>C</kbd> changes the camera · <kbd>R</kbd> puts the car back where it last stood firmly (as does driving off the model, or into water, which holds nothing up) · drag to look round · wheel to zoom · <kbd>Esc</kbd> or another camera to stop</p>
    <p>On a touch screen, the buttons along the bottom drive: <b>GO</b> accelerates, <b>BRK</b> brakes and reverses, and <b>&lsaquo;</b> <b>&rsaquo;</b> steer. Drag the view to look round. <b>Exit</b> in this panel stops driving.</p>
    <p>The car mounts kerbs up to 30 cm; anything higher, and lower than its roof, it bounces off. Slopes slow it down going up, and off a ramp or an edge it flies. Hidden layers and vegetation are driven through.</p>
    <p>The car's top speed is 160 km/h · <b>Collision detection</b> off drives through walls (the car still follows the ground) · <b>Shadows</b>: the car casts the sun's shadows; that redraws them every frame, which can be slow on big models · <b>Headlights</b> (<kbd>T</kbd>): two beams that light the model, best at night, as the walker's torch does. The brake and reversing lights come on by themselves · <b>Sounds</b> (<kbd>M</kbd>): the engine, crashes and the horn · <b>Music</b>: the car radio while you drive, a track at random each time you start: 80s synthwave, two old-school West Coast hip hop tracks or 90s shooter metal. <b>Change track</b> picks another at random.</p>
    <p><b>Exit vehicle</b> (<kbd>F</kbd>) gets out: the car stays where it is and you walk from beside its driver's door, on the left, or on the right where the location is in a country that drives on the left. Walk into the car, or press <kbd>F</kbd> within 5 m of it, to drive it again. Stopping walking takes the car away too.</p>` });
}

let driveShown = '';
function syncDriveSpeed() {
  const t = `${Math.round(driver.speed * 3.6)} km/h`;
  if (t !== driveShown) { driveShown = t; $('driveSpeedNow').textContent = t; }
}

function syncDrivePanel() {
  const S = driver.settings;
  $('driveCam').value = String(S.cam);
  $('driveCollide').checked = S.collide;
  $('driveShadows').checked = S.shadows;
  $('driveHeadlights').checked = S.headlights;
  $('driveSound').checked = S.sound;
  $('driveMusic').checked = S.music;
  $('driveTrack').textContent = driver.music.track.title;
  $('driveRadio').hidden = !S.music;
  syncDriveSpeed();
}

function bindDrivePanel() {
  const S = driver.settings, changed = () => { syncDrivePanel(); savePrefs(); };
  $('driveCam').innerHTML = DRIVE_CAMS.map((c, i) => `<option value="${i}">${c.label}</option>`).join('');
  $('driveCam').addEventListener('change', () => { S.cam = +$('driveCam').value; driver.camPos = null; changed(); canvas.focus(); });
  $('driveCollide').addEventListener('change', () => { S.collide = $('driveCollide').checked; changed(); canvas.focus(); });
  $('driveShadows').addEventListener('change', () => { S.shadows = $('driveShadows').checked; changed(); redraw(); canvas.focus(); });
  $('driveHeadlights').addEventListener('change', () => { S.headlights = $('driveHeadlights').checked; changed(); syncLightsPanel(); redraw(); canvas.focus(); });
  $('driveSound').addEventListener('change', () => { S.sound = $('driveSound').checked; changed(); canvas.focus(); });
  $('driveMusic').addEventListener('change', () => { S.music = $('driveMusic').checked; changed(); canvas.focus(); });
  $('driveNextTrack').addEventListener('click', () => { driver.music.pick(); syncDrivePanel(); canvas.focus(); });
  $('driveGetOut').addEventListener('click', exitVehicle);
  $('driveHelp').addEventListener('click', showDriveHelp);
  $('driveExit').addEventListener('click', () => { if (driver.active) leaveWalk(); });
  $('driveClose').addEventListener('click', () => { $('drivePanel').hidden = true; canvas.focus(); });
  syncDrivePanel();
}

// The Walk panel ------------------------------------------------------------------------------

function showWalkHelp() {
  Dialog.open({ title: 'Walking', html: true, width: 420, body: `<p><b>Walk</b> in the camera list, or <kbd>4</kbd>, starts walking. The figure then follows the cursor, with a yellow circle on the spot below it: click to stand there, with your eyes 1.5 m above the ground (on a wall, you stand at its foot, on your side). Until you click you can still move the view; <kbd>Esc</kbd> cancels. With a perspective camera already within 3 m of the ground, you start walking where you are. Closing this panel does not stop you: pick Walk again to bring it back.</p>
    <p>On a touch screen, drag on the left half of the view to walk: a thumb stick comes up under your finger, slow near its middle and full speed at its rim, and pushing well past the rim runs. Drag on the right half to look, with both thumbs at once if you like. <b>Exit</b> in this panel stops walking.</p>
    <p><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrow keys to walk · drag to look · <kbd>Shift</kbd> to run · <kbd>Space</kbd> to jump · hold <kbd>E</kbd> to rise and <kbd>Q</kbd> to sink · wheel to zoom · <kbd>C</kbd> to change the view · <kbd>T</kbd> torch · <kbd>Esc</kbd> or another camera to stop</p>
    <p><b>View</b>: <b>Eye level</b> sees from your eyes. <b>Follow</b> sees a figure of you from a camera behind it, as in many games: drag to swing the camera round it, and the wheel to move the camera nearer or further. The keys walk the way the camera looks, and the figure turns to face the way it goes. The camera comes in front of a wall or floor between it and the figure, but not trees.</p>
    <p>You climb steps and anything up to 1 m high; higher obstacles block the way and you slide along them. Over a drop you pause for a moment, then fall; a fall with nothing below takes you back to where you last stood. Hidden layers and vegetation are walked through.</p>
    <p><b>Speed</b>: Shift runs at three times it · <b>Collision detection</b> off walks through walls (you still follow the ground) · <b>Fly</b> turns gravity off, lifting you a few metres if you are standing: you hover where <kbd>E</kbd> and <kbd>Q</kbd> leave you, stay level off edges, and <kbd>Space</kbd> does not jump. Whether you are standing in sunlight shows in the Thermal comfort panel (<b>UTCI</b> on the toolbar).</p>` });
}

function syncWalkPanel() {
  const S = walker.settings;
  $('walkSpeed').value = S.speed;
  // While Shift is held the label shows the running speed.
  $('walkSpeedOut').value = shiftDown ? `Running ${(S.speed * WALK.RUN).toFixed(1)} m/s` : S.speed.toFixed(1) + ' m/s';
  $('walkSpeedOut').classList.toggle('running', shiftDown);
  $('walkCollide').checked = S.collide;
  $('walkFly').checked = S.fly;
  $('walkView').value = S.view;
}

function bindWalkPanel() {
  const S = walker.settings, changed = () => { syncWalkPanel(); savePrefs(); };
  $('walkSpeed').addEventListener('input', () => { S.speed = +$('walkSpeed').value; changed(); });
  $('walkCollide').addEventListener('change', () => { S.collide = $('walkCollide').checked; changed(); canvas.focus(); });
  $('walkFly').addEventListener('change', () => { S.fly = $('walkFly').checked; if (S.fly) walker.lift(); changed(); canvas.focus(); });
  $('walkView').addEventListener('change', () => { walker.setView($('walkView').value); changed(); canvas.focus(); });
  $('walkHelp').addEventListener('click', showWalkHelp);
  $('walkExit').addEventListener('click', () => { if (walker.active) leaveWalk(); });
  $('walkClose').addEventListener('click', () => { $('walkPanel').hidden = true; canvas.focus(); });
  syncWalkPanel();
}

// Is the camera in sunlight? A ray from the eye towards the sun, drawn with the pick pass (so
// trees and every visible object cast shade), a few times a second while the Walk or Thermal
// comfort panel shows. It works with the sun's lighting off too, as long as there is a location.
// sunlight: null (no model or location), { night: true }, or { lit, by (layer name), dist (m) }, with
// its key (sunlightKey). Like the sky view and surroundings, it is for the current subject only
// (see syncSubject).
let sunlight = null, sunlightAt = 0, sunlightBusy = false, sunlightLater = 0;
const sunlightKey = (eye) => [eye.map((v) => v.toFixed(4)), sunKey().join(), modelKey('objects', 'visibility', 'appearance')].join('|');
function checkSunlight() {
  syncSubject();
  const now = performance.now();
  if (sunlightBusy || now - sunlightAt < 250) {
    // Check again shortly, so the last camera move or time change is not missed.
    if (!sunlightLater) sunlightLater = setTimeout(() => { sunlightLater = 0; checkSunlight(); }, 260);
    return;
  }
  sunlightAt = now;
  const pos = model && activeLocation() ? sunPosition() : null, a = analysisPoint();
  if (!pos || pos.altitude <= 0) { setSunlight(pos && { night: true }); return; }
  if (!a) { setSunlight(null); return; }
  sunlightBusy = true;
  const who = subject.id;
  sunRay(a.eye, pos).then((r) => {
    if (!r) return;
    // Someone else's now (the selection changed meanwhile): kept for when they are selected again.
    if (who !== subject.id) { resultsOf(who).sunlight = r; return; }
    setSunlight(r);
  }).finally(() => { sunlightBusy = false; });
}
// The ray from eye towards the sun (pos, above the horizon): { key, lit, by, dist } (in shade), or
// { key, lit, tau, through } (in sun, through: the names of the energy materials it comes through,
// tau the share of the sun that does, 1 in the open), or null. Glass and tree canopies let some sun
// through (surfaceTable): past one, the ray goes on; each object counts once, however many of its
// faces the ray crosses.
const SUN_RAY_HITS = 8;
async function sunRay(eye, pos) {
  const d = sunVector(pos.azimuth, pos.altitude, state.sun.north), u = 1 / (METRES_PER_UNIT[model.units] || 1);
  const [mn, mx] = visibleBounds(), far = V3.len(V3.sub(eye, V3.scale(V3.add(mn, mx), 0.5))) + V3.len(V3.sub(mx, mn)) / 2 + u;
  // A one-pixel orthographic view along the ray: pixel (W/2 - 0.5, H/2 - 0.5) is its centre.
  const W = renderer.width, H = renderer.height, hh = 0.005 * u * H;
  const key = sunlightKey(eye), m = model, crossed = new Set(), through = [];
  let from = eye, tau = 1;
  for (let i = 0; i < SUN_RAY_HITS; i++) {
    const view = M4.lookAt(from, V3.add(from, d), Math.abs(d[2]) > 0.99 ? [0, 1, 0] : [0, 0, 1]);
    const h = await renderer.pick(W / 2 - 0.5, H / 2 - 0.5, M4.mul(M4.ortho(hh, W / H, (i ? 0.001 : 0.05) * u, far), view), frameState());
    if (model !== m) return null;
    if (!h) return { key, lit: true, tau, through };
    const t = surfaceTable?.tau[h.id] || 0;
    if (!(t > 0)) {
      const layer = model.layers[model.objects[h.id]?.layer];
      return { key, lit: false, by: layer?.name, dist: V3.len(V3.sub(h.p, eye)) / u };
    }
    if (!crossed.has(h.id)) {
      crossed.add(h.id);
      tau *= t;
      const name = ENERGY_MATERIALS[surfaceTable.mat[h.id]]?.name;
      if (name && !through.includes(name)) through.push(name);
    }
    from = V3.add(h.p, V3.scale(d, 0.01 * u)); // just past it, clear of its own face
  }
  // Through more than that: taken to be in shade.
  return { key, lit: false, by: through.join(', '), dist: 0 };
}

function setSunlight(s) {
  sunlight = s;
  syncComfortPanel();
}
const shadeText = (s) => `cast by ${s.by ? escapeHtml(s.by) : 'an object'}, ${s.dist < 1 ? 'less than 1' : Math.round(s.dist)} m away`;

// Direct sun on the person (W/m²) below which the Thermal comfort panel calls it weak sunlight:
// a thin or hazy sun, or one just over the horizon, adds little warmth.
const WEAK_SUN = 100;

// The Thermal comfort panel's sunlight line, for comfortNow()'s result: [class, html]. Shade from
// the model comes first, then a simulated cloud over the sun, then how strong the sun is.
function sunState(r) {
  syncSubject();
  const s = sunlight, pos = activeLocation() ? sunPosition() : null;
  if (!pos) return ['', 'No location, so no sun · <button class="link" data-location>Set location…</button>'];
  if (model && !analysisPoint()) return ['', state.people.length ? 'No person selected' : 'No person placed · <button class="link" data-place>Place a person</button>'];
  if (pos.altitude <= 0 || s?.night) return ['shade', '<b>Night</b> · the sun is below the horizon'];
  if (!s) return ['', 'Checking for sunlight…'];
  if (!s.lit) return ['shade', `<b>In shade</b> · ${shadeText(s)}`];
  if (!r || r.missing) return ['lit', '<b>In sunlight</b>'];
  const w = `${Math.round(r.beam)} W/m² direct`;
  if (r.sim?.shade != null && r.sim.shade < 0.55) return ['cloud', `<b>Under a simulated cloud</b> · ${w}`];
  if (s.through?.length) return [r.beam < WEAK_SUN ? 'weak' : 'lit', `<b>In sun through ${escapeHtml(s.through.join(' and '))}</b> · ${w}, ${Math.round(r.tau * 100)}% of it`];
  if (r.beam < WEAK_SUN) return ['weak', `<b>In weak sunlight</b> · ${w}`];
  return ['lit', `<b>In sunlight</b> · ${w}${r.sim?.shade != null ? ' between simulated clouds' : ''}`];
}

// People ----------------------------------------------------------------------------------------
// People placed in the model (Tools → Person places them), each standing or sitting and facing a
// chosen way. Click one to select them: their card, beside them in the view, shows thermal comfort,
// the radiant temperature and sky view where they stand. The Thermal comfort, Radiant temperature and
// Sky view widgets show the same for the selected person, or, while walking or driving, for you.
// People are kept with the model's view (saveViewState); the posture for new people and the wind
// factor are preferences.

const PERSON_CENTRE = { standing: 1.1, sitting: 0.6 }; // m above the ground: the middle of the body, where it is measured
const PERSON_STEP = 0.3; // m: a spot clicked on a wall puts the person this far out from it, on the ground below
// Black or white text, whichever reads better on a colour ([r, g, b], 0-255): the one with more contrast.
function textOn([r, g, b]) {
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return (L + 0.05) / 0.05 >= 1.05 / (L + 0.05) ? '#111' : '#fff';
}
// How the figure glows (linear rgb, see renderer.setActorGlow): under the cursor, and selected.
const PERSON_GLOW = { hover: [0.07, 0.045, 0.005], selected: [0.16, 0.1, 0.01], both: [0.21, 0.135, 0.015] };

const personById = (id) => state.people.find((p) => p.id === id) || null;
const selectedPerson = () => (!model || state.personSel == null ? null : personById(state.personSel));
const personName = (p) => `Person ${p.id}`;

// Whom the analysis is for: 'you' (walking or driving), a person's id, or null.
// The selected person whose card can show: not while driving, nor the one you are walking as.
const cardPerson = () => { const p = selectedPerson(); return p && !driver.active && !(walker.active && p.id === state.walkPerson) ? p : null; };
const subjectId = () => (!model ? null : cardPerson()?.id ?? (walker.active || driver.active ? 'you' : null));

// The sunlight, sky view and surroundings worked out are for one subject at a time (subject.id).
// When the subject changes, those are put away with the one they were for, and the new subject's
// own are taken out, if they still hold (their keys match: they have not moved, the sun has not,
// nothing shown has changed); else they are worked out again, and the widgets say so meanwhile.
// So switching between people never shows one person's figures for another.
const subject = { id: null, kept: new Map() };
const resultsOf = (id) => { if (!subject.kept.has(id)) subject.kept.set(id, {}); return subject.kept.get(id); };
function syncSubject() {
  const id = subjectId();
  if (id === subject.id) return;
  if (subject.id != null) Object.assign(resultsOf(subject.id), { sunlight, skyView, surroundings });
  subject.id = id;
  const k = id != null ? subject.kept.get(id) : null, a = id != null ? analysisPoint() : null;
  sunlight = skyView = surroundings = null;
  if (!k || !a) return;
  if (k.sunlight && (k.sunlight.night || k.sunlight.key === sunlightKey(a.eye))) sunlight = k.sunlight;
  if (k.skyView?.key === skyViewKey(a.eye)) skyView = k.skyView;
  if (skyView && k.surroundings?.key === surroundingsKey(skyView)) surroundings = k.surroundings;
}
// The sun's direction ([0, 0, -1] when it is down or there is no location).
function sunKey() {
  const pos = activeLocation() ? sunPosition() : null;
  return pos && pos.altitude > 0 ? sunVector(pos.azimuth, pos.altitude, state.sun.north).map((v) => +v.toFixed(4)) : [0, 0, -1];
}

// The point the analysis is done at: { eye (model space), who: 'you' | 'person', person, posture,
// facing }, or null: the selected person whose card shows (cardPerson), else you while walking or
// driving.
function analysisPoint() {
  if (!model) return null;
  syncSubject();
  const p = cardPerson();
  if (!p && (walker.active || driver.active)) return { eye: walker.active ? walker.eye : [...camera.eye], who: 'you', posture: driver.active ? 'sitting' : 'standing', facing: 'side' };
  if (!p) return null;
  return personPoint(p);
}
// The analysis point for a person: the middle of their body.
function personPoint(p) {
  const u = 1 / (METRES_PER_UNIT[model.units] || 1);
  return { eye: [p.at[0], p.at[1], p.at[2] + PERSON_CENTRE[p.posture] * u], who: 'person', person: p, posture: p.posture, facing: p.facing };
}
// The posture the comfort figures are for.
const analysisPosture = () => analysisPoint()?.posture || state.comfort.posture;

// The sun's angle from the person's front (SHARP, degrees, 0-180) for SolarCal: side-on and turned
// away from the glare (135, SolarCal's own) unless the person faces a compass direction.
function personSharp(pos, f = analysisPoint()?.facing || 'side') {
  if (f === 'side' || !pos) return 135;
  return Math.abs((((pos.azimuth - Number(f)) % 360) + 540) % 360 - 180);
}

// After a person changes: save, and work out again what depends on where they are.
function peopleChanged() {
  saveViewState();
  syncPersonPanel();
  syncComfortPanel();
  syncSkyViewPanel();
  checkSunlight();
  checkSkyView();
  redraw();
}

function addPerson(at) {
  const p = { id: state.nextPersonId++, at, facing: 'side', posture: state.comfort.posture };
  state.people.push(p);
  selectPerson(p.id);
  peopleChanged();
  return p;
}
function removePerson(id) {
  state.people = state.people.filter((p) => p.id !== id);
  subject.kept.delete(id);
  if (state.personSel === id) selectPerson(null);
  if (state.personHover === id) state.personHover = null;
  peopleChanged();
}
function removeAllPeople() {
  state.people = [];
  subject.kept.clear();
  selectPerson(null);
  state.personHover = null;
  peopleChanged();
}

// Selects a person (an id, or null for none): their card opens beside them, and selected objects
// are let go (a person and objects are never selected together).
function selectPerson(id) {
  if (id != null && !personById(id)) id = null;
  if (id != null && state.sel.ids.length) { state.sel = { ids: [], p: null }; pushObjectFlags(); showInspector(); }
  if (state.personSel === id) return;
  state.personSel = id;
  personCard.pin = null;
  syncPersonCard();
  syncComfortPanel();
  syncSkyViewPanel();
  if (id != null) { checkSunlight(); checkSkyView(); }
  redraw();
}
function setPersonHover(id) {
  if (state.personHover === id) return;
  state.personHover = id;
  redraw();
}

// Placing: the cursor shows the spot under it (as when choosing where to walk); a click puts a new
// person there. On a wall, the person stands at its foot, on the side it was clicked from.
function setPersonPlacing(on) {
  if (on) measureTool?.cancel();
  const P = state.person;
  P.placing = on && !!model && !moving();
  canvas.classList.toggle('placing', P.placing || choosingStart());
  $('walkPlaceHint').innerHTML = 'Click where the person stands · drag to move the view · <kbd>Esc</kbd> to cancel';
  $('walkPlaceHint').hidden = !P.placing && !choosingStart();
  $('personPlace').setAttribute('aria-pressed', String(P.placing));
  syncPersonPanel();
  if (P.placing) {
    if (hoverAt) showWalkMarker(hoverAt);
    canvas.focus();
  } else if (!pickingSpot() && state.walkMarker) { placing.next = null; state.walkMarker = null; redraw(); }
}

function placePersonAt(e) {
  pickAt(e).then(async (h) => {
    if (!h || !state.person.placing) return;
    setPersonPlacing(false);
    const mpu = METRES_PER_UNIT[model.units] || 1, u = 1 / mpu;
    const back = camera.ortho ? [0, 0, 0] : V3.norm([camera.eye[0] - h.p[0], camera.eye[1] - h.p[1], 0]);
    const p = V3.add(h.p, V3.scale(back, PERSON_STEP * u)), [mn] = visibleBounds();
    const [g] = await renderer.groundBelow([{ x: p[0], y: p[1], top: h.p[2] + 0.5 * u }], mn[2] - u, 0.1 * u, () => false);
    addPerson([p[0], p[1], g ?? h.p[2]]);
  });
}

// The people drawn in the model: a figure each (person.js), standing, or sitting on a stool, turned
// the way they face, glowing under the cursor and when selected. While walking, the person you
// walk as is hidden: you are them. Checked each frame; each is redrawn only when something about it changes.
const figures = new Map(); // slot -> { key, posture }
// The figure you walk as in the follow view (walk.js): coloured as the person you walk as is.
function walkerColour() {
  const p = state.walkPerson != null ? personById(state.walkPerson) : null;
  return p && state.person.colour === 'utci' && peopleUtci.has(p.id) ? ColourScales.colour(ColourScales.preferred('utci'), peopleUtci.get(p.id)) : PERSON_COLOUR;
}
let figuresShown = false;
function syncPersonFigures() {
  if (!renderer) return;
  const mpu = model ? METRES_PER_UNIT[model.units] || 1 : 1, show = !!model, still = !moving(), u = 1 / mpu;
  // The card goes while walking or driving, and comes back after.
  if (still !== figuresShown) {
    figuresShown = still;
    // Walking or driving other than as the selected person lets them go.
    if (!still && state.personSel !== state.walkPerson) selectPerson(null);
    syncPersonCard();
  }
  const live = new Set();
  for (const p of show ? state.people.filter((q) => still || q.id !== state.walkPerson) : []) {
    const slot = `person${p.id}`, bearing = personBearing(p);
    live.add(slot);
    let F = figures.get(slot);
    // Coloured by their UTCI (in the UTCI colour scale chosen for the results), or orange.
    const col = state.person.colour === 'utci' && peopleUtci.has(p.id) ? ColourScales.colour(ColourScales.preferred('utci'), peopleUtci.get(p.id)) : PERSON_COLOUR;
    if (!F || F.posture !== p.posture || F.colour !== col.join() || !renderer[slot]) {
      renderer.setActor(personGeometry(p.posture, col), slot);
      F = { key: '', posture: p.posture, colour: col.join() };
      figures.set(slot, F);
    }
    const key = [...p.at, bearing, mpu, state.sun.north].join();
    if (F.key !== key) {
      F.key = key;
      const fx = sunVector(bearing, 0, state.sun.north), left = [-fx[1], fx[0], 0];
      renderer.setActorPose([fx[0] * u, fx[1] * u, 0, 0, left[0] * u, left[1] * u, 0, 0, 0, 0, u, 0, p.at[0], p.at[1], p.at[2], 1], true, slot);
    }
    const sel = state.personSel === p.id, hover = state.personHover === p.id;
    renderer.setActorGlow(sel && hover ? PERSON_GLOW.both : sel ? PERSON_GLOW.selected : hover ? PERSON_GLOW.hover : [0, 0, 0], slot);
  }
  for (const slot of figures.keys()) if (!live.has(slot)) { renderer.setActor(null, slot); figures.delete(slot); }
}

// The compass bearing a person faces, degrees: their own, or side-on and turned away from the sun
// (135° from it, as SolarCal assumes; north with the sun down or no location).
function personBearing(p) {
  if (p.facing !== 'side') return Number(p.facing);
  const pos = activeLocation() ? sunPosition() : null;
  return pos && pos.altitude > 0 ? (pos.azimuth + 135) % 360 : 0;
}

// A point in the model on screen (client pixels), or null behind the camera.
function toScreen(p) {
  const m = camera.viewProj();
  const cx = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], cy = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], cw = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  if (cw <= 0) return null;
  const r = canvas.getBoundingClientRect();
  return [r.left + ((cx / cw) * 0.5 + 0.5) * r.width, r.top + (0.5 - (cy / cw) * 0.5) * r.height];
}

// Where the line of sight through a screen point meets the level plane at height z, or null.
function levelPoint(e, z) {
  const { o, d } = viewRay(e);
  if (Math.abs(d[2]) < 1e-9) return null;
  const k = (z - o[2]) / d[2];
  return k > 0 ? V3.add(o, V3.scale(d, k)) : null;
}

// The line of sight through a screen point: { o (where it starts), d (its direction, not unit) }.
function viewRay(e) {
  const r = canvas.getBoundingClientRect(), nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = 1 - ((e.clientY - r.top) / r.height) * 2;
  const c = camera, aspect = r.width / r.height;
  let o = c.eye, d;
  if (c.ortho) {
    o = V3.add(o, V3.add(V3.scale(c.right, nx * c.halfHeight * aspect), V3.scale(c.up, ny * c.halfHeight)));
    d = c.forward;
  } else {
    const t = Math.tan(c.fov / 2);
    d = V3.add(c.forward, V3.add(V3.scale(c.right, nx * t * aspect), V3.scale(c.up, ny * t)));
  }
  return { o, d };
}

// The person under a screen point, or null: the nearest of those whose line from their feet to
// the top of their head passes close enough (in front, as the camera sees them).
function personAt(e) {
  if (!model || driver.active || !state.people.length) return null;
  const u = 1 / (METRES_PER_UNIT[model.units] || 1);
  let best = null, bestD = Infinity;
  for (const p of state.people) {
    if (walker.active && p.id === state.walkPerson) continue;
    const h = PERSON_HEIGHT[p.posture], a = toScreen(p.at), b = toScreen([p.at[0], p.at[1], p.at[2] + h * u]);
    if (!a || !b) continue;
    const vx = b[0] - a[0], vy = b[1] - a[1], len2 = vx * vx + vy * vy;
    const t = len2 ? Math.max(0, Math.min(1, ((e.clientX - a[0]) * vx + (e.clientY - a[1]) * vy) / len2)) : 0;
    const d = Math.hypot(e.clientX - a[0] - t * vx, e.clientY - a[1] - t * vy);
    if (d <= Math.max(8, (0.3 / h) * Math.sqrt(len2))) {
      const dist = V3.len(V3.sub(p.at, camera.eye));
      if (dist < bestD) { bestD = dist; best = p.id; }
    }
  }
  return best;
}

// Dragging a person (left button on the figure), which selects them. A short drag only turns them,
// to face the way the drag goes; past PERSON_MOVE_PX it moves them, their feet on the surface under
// the cursor, facing the way they travel.
const PERSON_MOVE_PX = 40;   // drag distance (px) at which turning becomes moving
const PERSON_TRAVEL = 0.15;  // m moved before they turn to face their travel
function startPersonDrag(e, id) {
  const p = personById(id);
  selectPerson(id);
  drag = { mode: 'person', person: p, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, button: e.button, moving: false,
    last: [...p.at], ground: levelPoint(e, p.at[2]), busy: false, next: null };
  canvas.classList.add('dragging', 'person-drag');
}
function dragPerson(e) {
  const d = drag, P = d.person, mpu = METRES_PER_UNIT[model.units] || 1, dist = Math.hypot(e.clientX - d.sx, e.clientY - d.sy);
  if (dist > 4) d.moved = true;
  if (!d.moved) return;
  if (!d.moving && dist >= PERSON_MOVE_PX) d.moving = true;
  if (!d.moving) {
    // Turning: face the way the drag goes, on the level of their feet.
    const g = levelPoint(e, P.at[2]);
    if (g && d.ground && Math.hypot(g[0] - d.ground[0], g[1] - d.ground[1]) * mpu > 0.02) setFacingToward(P, g[0] - d.ground[0], g[1] - d.ground[1]);
    return;
  }
  // Moving: the surface under the cursor, one pick at a time (the latest position next).
  if (d.busy) { d.next = { clientX: e.clientX, clientY: e.clientY }; return; }
  d.busy = true;
  pickAt(e).then((h) => {
    if (drag !== d || !h) return;
    const step = [h.p[0] - d.last[0], h.p[1] - d.last[1]];
    if (Math.hypot(...step) * mpu >= PERSON_TRAVEL) { setFacingToward(P, ...step); d.last = [...h.p]; }
    P.at = [...h.p];
    checkSunlight();
    checkSkyView();
  }).finally(() => {
    d.busy = false;
    const next = d.next;
    d.next = null;
    if (next && drag === d) dragPerson(next);
  });
}
async function endPersonDrag(d) {
  canvas.classList.remove('person-drag');
  if (!d.moved) return;
  if (!d.moving) { peopleChanged(); return; }
  // On a wall or a roof edge, down to the ground, as when placing.
  const P = d.person, u = 1 / (METRES_PER_UNIT[model.units] || 1), [mn] = visibleBounds();
  const [g] = await renderer.groundBelow([{ x: P.at[0], y: P.at[1], top: P.at[2] + 0.5 * u }], mn[2] - u, 0.1 * u, () => false);
  if (g != null) P.at = [P.at[0], P.at[1], g];
  peopleChanged();
}

// Walking: the person you walk as is left where you are (spot: your feet), facing the way you look.
// Returns them, or null when you walk as no one.
function leaveWalkPerson(spot) {
  const p = state.walkPerson != null ? personById(state.walkPerson) : null;
  if (!p) return null;
  p.at = [...spot];
  const fw = walker.facing;
  setFacingToward(p, fw[0], fw[1]);
  return p;
}

// Walking: Walk from here in another person's card (click them to open it) hops to them. The person
// you were walking as stays where you were; you go on walking as the new one, from where they
// stand, looking the way they face.
function hopTo(id) {
  const p = personById(id);
  if (!p || !walker.active) return;
  if (walker.pos && Number.isFinite(walker.foot)) leaveWalkPerson([walker.pos[0], walker.pos[1], walker.foot]);
  state.walkPerson = id;
  selectPerson(id);
  const fade = $('walkFade'), fov = walker.fov0, fw = sunVector(personBearing(p), 0, state.sun.north);
  fade.classList.add('dark');
  setTimeout(async () => {
    camera.yaw = Math.atan2(-fw[1], -fw[0]);
    await walker.enter(p.at);
    walker.fov0 = fov; // the field of view to go back to when walking stops
    fade.classList.remove('dark');
    peopleChanged();
  }, 250);
}

// Turns a person to face a direction on the ground (model x, y), to the nearest degree.
function setFacingToward(p, dx, dy) {
  const n = (state.sun.north * Math.PI) / 180, north = [Math.cos(n), Math.sin(n)], east = [Math.sin(n), -Math.cos(n)];
  const b = (Math.atan2(dx * east[0] + dy * east[1], dx * north[0] + dy * north[1]) * 180) / Math.PI;
  p.facing = String(Math.round((b + 360) % 360) % 360);
  syncPersonCard();
}

// Where the analysis is done, for the widgets that use it: a line of text.
function analysisWhere() {
  const a = analysisPoint();
  if (!model) return 'No model: in the open';
  if (!a) return 'No person selected';
  if (a.who === 'you') return walker.active ? 'At you, walking' : 'At you, driving';
  return `At ${personName(a.person)}, ${a.posture} (${PERSON_CENTRE[a.posture]} m up)`;
}

// What a widget shows in place of its figures when there is a model but no one to work them out for.
const PLACE_PERSON_HTML = () => `<span class="fine">${state.people.length ? 'Click a person in the model to see this where they stand' : 'Place a person in the model to see this where they stand'}, or walk to see it where you are.${state.people.length ? '' : ' <button class="link" data-place>Place a person</button>'}</span>`;

// The Person widget: places people, and holds what applies to them all ------------------------------

function togglePersonPanel() {
  const P = state.person;
  P.panel = !P.panel;
  $('personPanel').hidden = !P.panel;
  toolsList?.setOpen('person', P.panel);
  if (!P.panel) setPersonPlacing(false);
  syncPersonPanel();
}

function syncPersonPanel() {
  const P = state.person, C = state.comfort;
  $('comfortWind').value = C.wind;
  $('comfortWindOut').value = C.wind.toFixed(2);
  $('comfortPosture').value = C.posture;
  $('personColour').value = P.colour;
  const why = P.colour !== 'utci' ? '' : !site.epw ? 'Colouring by UTCI needs a weather file (EPW).'
    : state.people.length && peopleUtci.size < state.people.length ? 'Working out everyone\'s UTCI…' : '';
  $('personColourNote').textContent = why;
  $('personColourNote').hidden = !why;
  if (!P.panel) return;
  const you = walker.active || driver.active, n = state.people.length;
  $('personPlace').textContent = P.placing ? 'Click in the model…' : 'Place a person';
  $('personPlace').disabled = !model || you;
  $('personRemove').hidden = !n;
  let read;
  if (!model) read = 'Open a model to place people in it.';
  else if (you) read = `<b>${walker.active ? 'Walking' : 'Driving'}</b>: the comfort widgets follow you.`;
  else if (!n) read = 'No one placed yet. <b>Place a person</b>, then click where they stand.';
  else read = `<b>${n === 1 ? '1 person' : `${n} people`}</b> placed. Click one to see how comfortable they are; drag to move or turn them.`;
  setHtml($('personRead'), read);
}

function showPersonHelp() {
  Dialog.open({ title: 'People', html: true, width: 420, body: `<p>People stand in for those using the place. <b>Place a person</b>, then click in the model: they stand on the surface there, or, on a wall, at its foot on your side. Place as many as you like. They are drawn in orange, standing or sitting on a stool, and kept with the model's view.</p>
    <p><b>Click</b> a person to select them: their card opens beside them, with <b>thermal comfort</b> (the UTCI), the <b>radiant temperature</b> and the <b>sky view</b> where they stand. Click a figure in the card for its details. The Thermal comfort, Radiant temperature and Sky view widgets show the same for the selected person, or, while you walk or drive, for you.</p>
    <p><b>Drag</b> a person to move them: they face the way they go. A short drag only turns them to face the way you drag. <kbd>Delete</kbd> removes the selected person.</p>
    <p><b>Posture</b> (in each card; this widget's sets it for new people): standing or sitting. It sets how much of the body the sun falls on, and the height everything is measured at, the middle of the body: ${PERSON_CENTRE.standing} m up standing, ${PERSON_CENTRE.sitting} m sitting. Sitting low sees more of the ground and less of the sky.</p>
    <p><b>Facing</b>: a person starts side-on to the sun and turned away from it (SolarCal's usual assumption). Turn them by dragging to face a direction of your own, which changes how much of the body the direct sun falls on through the day.</p>
    <p><b>Wind factor</b> (for everyone): the share of the weather file's wind (measured in the open, 10 m up) that reaches people: a stand-in for shelter, which the viewer cannot work out yet. 1 is open ground; 0.5, the default, is a typical allowance for streets and buildings.</p>
    <p><b>Walk from here</b> (in the card) starts walking as the person, where they stand and looking the way they face; when you stop, they are left where you stopped, facing the way you looked. While walking, click another person for their card, and its <b>Walk from here</b> hops to them: the one you were walking as stays where you were. While their card is open, the comfort widgets show them rather than you. When you stop walking otherwise, you can place a person where you stopped.</p>` });
}

function bindPersonPanel() {
  $('personClose').addEventListener('click', () => state.person.panel && togglePersonPanel());
  $('personHelp').addEventListener('click', showPersonHelp);
  $('personPlace').addEventListener('click', () => setPersonPlacing(!state.person.placing));
  $('personRemove').addEventListener('click', () => {
    const n = state.people.length;
    if (n > 1 && !confirm(`Remove all ${n} people?`)) return;
    removeAllPeople();
  });
  $('comfortPosture').addEventListener('change', (e) => { state.comfort.posture = e.target.value; savePrefs(); });
  $('personColour').addEventListener('change', (e) => {
    state.person.colour = e.target.value;
    savePrefs();
    schedulePeopleColours();
    syncPersonPanel();
    redraw();
  });
  // "Place a person" links in the widgets.
  for (const id of ['comfortPanel', 'mrtPanel', 'skyViewPanel']) $(id).addEventListener('click', (e) => { if (e.target.closest('[data-place]')) setPersonPlacing(true); });
  bindPersonCard();
  syncPersonPanel();
}

// The person's card: beside the selected person in the view (as the inspector is beside selected
// objects), with their posture and facing, and thermal comfort, the radiant temperature and sky view
// where they stand, each opening to its details. Dragged by its title bar, it stays put.
const personCard = { pin: null, open: { utci: false, mrt: false, sky: false } };

function syncPersonCard() {
  const p = cardPerson(), box = $('personCard'), show = !!p;
  box.hidden = !show;
  if (!show) return;
  $('pcTitle').textContent = personName(p);
  $('pcPosture').value = p.posture;
  for (const k of ['utci', 'mrt', 'sky']) {
    const row = box.querySelector(`[data-pc="${k}"]`);
    row.setAttribute('aria-expanded', String(personCard.open[k]));
    row.querySelector('.caret').classList.toggle('collapsed', !personCard.open[k]);
    $(`pc-${k}-detail`).hidden = !personCard.open[k];
  }
  const r = comfortNow(), f = (x, d = 1) => x.toFixed(d);
  // Thermal comfort: the UTCI and its category; the sunlight line under it.
  const [sunCls, sunHtml] = sunState(r);
  $('pcSun').className = 'sun-state ' + sunCls;
  setHtml($('pcSun'), `<span class="dot"></span><span>${sunHtml}</span>`);
  if (r.missing) {
    const why = r.missing === 'epw' ? '<span class="link" role="link" data-epw>Add a weather file</span>' : r.missing === 'pending' ? '<span class="fine">Working it out…</span>' : '<span class="fine">No weather at this time</span>';
    setHtml($('pc-utci'), why);
    setHtml($('pc-mrt'), why);
    setHtml($('pc-utci-detail'), '');
    setHtml($('pc-mrt-detail'), '');
    $('pc-utci').style.removeProperty('--cat');
  } else {
    const cat = utciCategory(r.value);
    const scale = ColourScales.preferred('utci');
    $('pc-utci').style.setProperty('--cat', ColourScales.css(scale, r.value));
    $('pc-utci').style.setProperty('--cat-text', textOn(ColourScales.colour(scale, r.value)));
    setHtml($('pc-utci'), `<b>${f(r.value)}</b> °C <span class="pc-cat">${cat.name}</span>`);
    setHtml($('pc-mrt'), `<b>${f(r.tr)}</b> °C <span class="fine">air ${r.tr < r.ta ? '−' : '+'} ${f(Math.abs(r.tr - r.ta))}</span>`);
    if (personCard.open.utci) setHtml($('pc-utci-detail'), `${comfortInputsHtml(r, false)}${r.inRange ? '' : '<div class="fine">Outside the range the UTCI was fitted over, so only a rough guide.</div>'}${comfortCloudNote(r)}`);
    if (personCard.open.mrt) setHtml($('pc-mrt-detail'), mrtChartHtml(r));
  }
  // Sky view.
  const v = skyView;
  setHtml($('pc-sky'), v ? `<b>${v.svf.toFixed(2)}</b> <span class="fine">${Math.round(v.sky * 100)}% of the sky seen</span>` : '<span class="fine">Working it out…</span>');
  if (personCard.open.sky && v) drawSkyViewPicture(v, $('pcSkyCanvas'));
  positionPersonCard();
}

// Keeps the card beside the person's head as the view moves, unless it has been dragged somewhere.
function positionPersonCard() {
  const box = $('personCard'), p = selectedPerson();
  if (!p || box.hidden) return;
  if (personCard.pin) {
    const left = Math.max(0, Math.min(window.innerWidth - 60, personCard.pin.left)), top = Math.max(0, Math.min(window.innerHeight - 40, personCard.pin.top));
    box.style.visibility = '';
    box.style.transform = `translate(${left}px, ${top}px)`;
    return;
  }
  const u = 1 / (METRES_PER_UNIT[model.units] || 1), s = toScreen([p.at[0], p.at[1], p.at[2] + PERSON_HEIGHT[p.posture] * 0.85 * u]), foot = toScreen(p.at);
  if (!s) { box.style.visibility = 'hidden'; return; }
  box.style.visibility = '';
  // Clear of the figure: half its height on screen to the side (about a body's width and a gap).
  const bw = box.offsetWidth, bh = box.offsetHeight, gap = 16 + (foot ? Math.hypot(foot[0] - s[0], foot[1] - s[1]) * 0.35 : 0);
  let left = s[0] + gap, top = s[1] - 20;
  if (left + bw > window.innerWidth - 12) left = s[0] - bw - gap;
  left = Math.max(12, left);
  top = Math.max(12, Math.min(window.innerHeight - bh - 70, top));
  box.style.transform = `translate(${left}px, ${top}px)`;
}

function bindPersonCard() {
  $('pcClose').addEventListener('click', () => selectPerson(null));
  $('pcHelp').addEventListener('click', showPersonHelp);
  $('pcRemove').addEventListener('click', () => { if (state.personSel != null) removePerson(state.personSel); });
  $('pcWalk').addEventListener('click', () => {
    const p = selectedPerson();
    if (!p || driver.active) return;
    if (walker.active) { hopTo(p.id); return; }
    // Looking the way the person faces (the camera's yaw points from where it looks back to the eye).
    const f = sunVector(personBearing(p), 0, state.sun.north);
    state.walkPerson = p.id;
    fadeIntoWalk(p.at, Math.atan2(-f[1], -f[0]));
  });
  $('pcPosture').addEventListener('change', (e) => { const p = selectedPerson(); if (p) { p.posture = e.target.value; peopleChanged(); } });
  const box = $('personCard');
  box.addEventListener('click', (e) => {
    if (e.target.closest('[data-epw]')) { openAttachDialog(); return; }
    const row = e.target.closest('[data-pc]');
    if (row) { const k = row.dataset.pc; personCard.open[k] = !personCard.open[k]; syncPersonCard(); }
    if (e.target.closest('[data-location]')) openLocationDialog();
  });
  // Drag the card by its title bar; it then stays put until it closes.
  const head = box.querySelector('.inspect-head');
  head.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    const r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    head.setPointerCapture(e.pointerId);
    const move = (ev) => { personCard.pin = { left: ev.clientX - dx, top: ev.clientY - dy }; positionPersonCard(); };
    const up = () => { head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); head.removeEventListener('pointercancel', up); };
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', up);
    head.addEventListener('pointercancel', up);
  });
  new ResizeObserver(() => { if (personCard.open.sky) syncPersonCard(); }).observe($('pcSkyCanvas'));
}

// The people as they were left with this model (or the one person of earlier versions), or none.
function restorePeople(saved) {
  const okAt = (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
  const okFacing = (f) => f === 'side' || (Number(f) >= 0 && Number(f) < 360);
  const list = Array.isArray(saved.people) ? saved.people : saved.person ? [saved.person] : [];
  state.people = list.filter((p) => p && okAt(p.at)).map((p, i) => ({ id: i + 1, at: p.at, facing: okFacing(p.facing) ? String(p.facing) : 'side', posture: SOLARCAL_POSTURES.includes(p.posture) ? p.posture : state.comfort.posture }));
  state.nextPersonId = state.people.length + 1;
  subject.kept.clear(); subject.id = null;
  state.personSel = null; state.personHover = null; personCard.pin = null;
  state.person.placing = false;
  if (state.people.length) model.restored.push(state.people.length === 1 ? 'the person' : `${state.people.length} people`);
  syncPersonPanel();
  syncPersonCard();
}

// The Thermal comfort panel ---------------------------------------------------------------------
// UTCI where the person stands (or you, walking: analysisPoint) from the weather file at the Date and Time widgets' date and time: air temperature and
// humidity as they are, wind speed times the panel's wind factor (a stand-in for shelter), and a
// mean radiant temperature equal to the air temperature, raised by the sun and sky on the person
// (SolarCal: skylight always, the direct sun when the camera is in sunlight), by the light the
// surfaces seen reflect and the warmth of those in sun (checkSurroundings), and lowered by the cold sky.

// Whether a widget showing the comfort figures is open: Thermal comfort or Radiant temperature.
const comfortShown = () => state.comfort.panel || state.mrtPanel || !$('personCard').hidden;

function toggleComfortPanel() {
  const C = state.comfort;
  C.panel = !C.panel;
  $('comfortPanel').hidden = !C.panel;
  document.querySelector('[data-act="comfort"]').setAttribute('aria-pressed', String(C.panel));
  if (C.panel) { syncComfortPanel(); checkSunlight(); }
}

// The inputs and result, or { missing: reason }.
function comfortNow() {
  const e = site.epw;
  if (!e) return { missing: 'epw' };
  const { month, day } = dateFromDayOfYear(EPW_YEAR, state.sun.doy);
  const w = e.at(month, day, state.sun.hour);
  if (w.dryBulb === null || w.relativeHumidity === null || w.windSpeed === null) return { missing: 'data', w };
  if (model && !analysisPoint()) return { missing: 'person', w };
  if (model && ((activeLocation() && !sunlight) || !skyView || !surroundings)) return { missing: 'pending', w };
  return comfortFor(w, analysisPoint(), sunlight, skyView, surroundings);
}

// The UTCI and what goes into it, for the weather w at the analysis point a (or, without a model,
// open ground), with the sunlight sl, sky view sv and surroundings su worked out there.
function comfortFor(w, a, sl, sv, su) {
  const posture = a?.posture || state.comfort.posture;
  const pos = activeLocation() ? sunPosition() : null;
  const sun = sl?.lit && pos && pos.altitude > 0 && w.directNormal > 0;
  const ta = w.dryBulb, rh = w.relativeHumidity, va = w.windSpeed * state.comfort.wind;
  // With simulated clouds the sun on the person is the beam between the clouds, cut by the cloud
  // over the camera if there is one (the same cloud field as the sky and its shadows). The
  // surroundings keep the hour's average: ground and walls do not cool as a cloud passes.
  const sim = comfortClouds(pos, a?.eye || camera.eye);
  // Through glass or a tree canopy (sunRay), only the share they let through.
  const tau = sun && sl.tau != null ? sl.tau : 1;
  const beam = (sim?.shade != null ? sim.gap * sim.shade : w.directNormal) * tau;
  // Without a location the sun's height is unknown: the skylight is still counted, the sun on the
  // person and on the surroundings are not. Only the sky seen counts for the skylight and the cold
  // sky (through glass and canopies, the share they let through; long-wave not through glass); the
  // skylight weights each part of the sky by how bright it is (a Perez sky, brightest round the sun).
  // The rest of the view is surfaces, which reflect light onto the person and are warmer than the air
  // by the sun and skylight on them, by what they are made of (surroundingsGains). Without a model,
  // open ground of the default material in the sun.
  const dif = w.diffuseHorizontal ?? 0, sky = model && sv ? skyOf(sv) : null;
  const seen = sky ? sky.short : 1, seenLong = sky ? sky.long : 1;
  const skyLight = sky ? skyLightSeen(sky, SKY_N, perezBlocks(pos, w)) : 1;
  const view = model && su ? su.view : openGroundView(pos ? pos.altitude : 0, surfaceResponseOf(energyMaterial(ENERGY_DEFAULT)));
  const tSky = w.horizontalInfrared > 0 ? skyTemperature(w.horizontalInfrared) : null;
  const g = surroundingsGains(view, w.directNormal, dif, ta, tSky);
  const sc = solarCal(pos ? pos.altitude : 0, beam, dif, { lit: !!sun, posture, sharp: personSharp(pos, a?.facing || 'side'), skyView: skyLight, reflectedFlux: g.reflectedFlux });
  // The parts, °C from the air temperature: { direct, diffuse, reflected, warmth, sky (seen, and mirrored
  // in bare metal, day and night) }, and the radiant temperature. By the full balance of radiation, or,
  // to compare with SolarCal and ladybug-comfort, by adding up a rise for each part as they do.
  const method = state.comfort.mrt;
  const mrt = method === 'added'
    ? { direct: sc.direct, diffuse: sc.diffuse, reflected: sc.reflected, warmth: g.warmth, sky: skyLongwaveMrtDelta(w.horizontalInfrared, ta, seenLong) + g.mirror }
    : radiantBalance({ ta, flux: sc.flux, bins: view.bins, dnr: w.directNormal, dhi: dif, horizIr: w.horizontalInfrared, skyLong: seenLong });
  const tr = mrt.mrt ?? ta + mrt.direct + mrt.diffuse + mrt.reflected + mrt.warmth + mrt.sky;
  // Wind below the UTCI's 0.5 m/s is raised to it (utci does), so it is not counted as out of range.
  return { w, pos, sun, sim, beam, tau, ta, rh, va, tr, mrt, method, seen, skyLight, view, value: utci(ta, tr, va, rh), inRange: utciInRange(ta, tr, Math.max(va, UTCI_WIND_MIN), rh) };
}

// The sky seen in the sky view sv (skyview.js's skySeen, through what lets light through), kept
// with it until what objects are made of changes.
function skyOf(sv) {
  const ver = surfaceTable?.ver || 0;
  if (sv.seenSky?.ver !== ver) sv.seenSky = { ver, ...skySeen(sv.data, SKY_N, surfaceTable, sv.behind) };
  return sv.seenSky;
}
// How bright each block of the sky is (skyview.js's skyBlocks) in a Perez sky, for the sun at pos and
// the weather w; null (an even sky) with no sun or no skylight. The last one is kept.
let perezLast = null;
function perezBlocks(pos, w) {
  const dni = w.directNormal ?? 0, dhi = w.diffuseHorizontal ?? 0;
  if (!pos || pos.altitude <= 0 || !(dhi > 0)) return null;
  const key = [pos.azimuth, pos.altitude, state.sun.north, dni, dhi, state.sun.doy].join('|');
  if (perezLast?.key !== key) {
    const s = sunVector(pos.azimuth, pos.altitude, state.sun.north), z = ((90 - pos.altitude) * Math.PI) / 180;
    perezLast = { key, bright: perezSky(skyBlocks(SKY_N).patches, s, z, Math.max(0, dni), dhi, state.sun.doy) };
  }
  return perezLast.bright;
}

// The simulated cloud over the person: null with the option off; { off: reason } when there are no
// clouds to count; else { shade (1 open .. 0.1 under a cloud), gap (the beam between clouds, W/m²) }.
function comfortClouds(pos, eye = analysisPoint()?.eye || camera.eye) {
  if (!state.comfort.clouds) return null;
  if (!pos || pos.altitude <= 0) return { off: 'No sun to cover' };
  const sky = currentSky(pos.altitude);
  if (!sky || sky.cover < 0.01) return { off: 'No cloud in the weather file at this hour' };
  const mpu = (model && METRES_PER_UNIT[model.units]) || 1;
  return { shade: cloudShadeAt(eye, sunVector(pos.azimuth, pos.altitude, state.sun.north), sky.cover, clouds.drift, mpu), gap: sky.gapBeam };
}

function syncComfortPanel() {
  schedulePeopleColours();
  syncMrtPanel();
  syncPersonCard();
  if (!state.comfort.panel) return;
  const C = state.comfort, f = (x, d = 1) => x.toFixed(d);
  $('comfortWhen').value = `${dayName(state.sun.doy)} · ${fmtHour(state.sun.hour)}`;
  $('comfortToggle').setAttribute('aria-expanded', String(C.details));
  $('comfortToggle').querySelector('.caret').classList.toggle('collapsed', !C.details);
  $('comfortDetails').hidden = !C.details;
  const r = comfortNow();
  // With no UTCI to show, the minimised widget shows the sunlight line in the reading's place
  // (style.css). With no weather file at all there is no reading, only Add EPW in the title bar.
  $('comfortPanel').classList.toggle('no-utci', !!r.missing);
  $('comfortAdd').hidden = r.missing !== 'epw';
  $('comfortRead').hidden = r.missing === 'epw';
  const [sunCls, sunHtml] = sunState(r);
  $('comfortSun').className = 'sun-state ' + sunCls;
  $('comfortSun').hidden = r.missing === 'person'; // the reading asks for a person already
  setHtml($('comfortSun'), `<span class="dot"></span><span>${sunHtml}</span>`);
  if (r.missing) {
    $('comfortRead').style.removeProperty('--cat');
    setHtml($('comfortRead'), r.missing === 'epw' ? '' : r.missing === 'person' ? PLACE_PERSON_HTML() : r.missing === 'pending' ? '<span class="fine">Working it out…</span>' : '<span class="fine">The weather file has no temperature, humidity or wind at this time.</span>');
    setHtml($('comfortInputs'), '');
    return;
  }
  const cat = utciCategory(r.value), scale = ColourScales.preferred('utci');
  // Each band's cell shows the colour in its middle (the same as all of it, on a grouped scale).
  const cellColour = (c, i) => {
    const before = UTCI_CATEGORIES[i - 1]?.below, mid = Number.isFinite(before) && Number.isFinite(c.below) ? (before + c.below) / 2 : Number.isFinite(before) ? before + 1 : c.below - 1;
    return ColourScales.css(scale, mid);
  };
  $('comfortRead').style.setProperty('--cat', ColourScales.css(scale, r.value));
  // Minimised, the sunlight state (without the radiation) takes the category's place.
  const sunWord = sunHtml.match(/<b>(.*?)<\/b>/)?.[1];
  const sunChip = sunWord ? `<span class="sun-state utci-sun ${sunCls}" data-min-only><span class="dot"></span><span>${sunWord}</span></span>` : '';
  setHtml($('comfortRead'), `<div class="utci-top"><span class="utci-val">${f(r.value)}<small> °C</small></span><span class="utci-cat" data-full>${cat.name}</span>${sunChip}</div>
    <div class="utci-scale">${UTCI_CATEGORIES.map((c, i) => `<span style="background:${cellColour(c, i)}"${c === cat ? ' class="on"' : ''} title="${c.name}"></span>`).join('')}</div>
    ${r.inRange ? '' : '<div class="fine">Outside the range the UTCI was fitted over, so only a rough guide.</div>'}
    ${comfortCloudNote(r)}`);
  setHtml($('comfortInputs'), comfortInputsHtml(r));
}

// The Thermal comfort details: the weather, the sun, the sky and surfaces seen, and the radiant
// temperature, for the widget and the person's card.
function comfortInputsHtml(r, where = true) {
  const C = state.comfort, f = (x, d = 1) => x.toFixed(d), s = sunlight, pos = r.pos;
  const under = r.sim?.shade != null && r.sim.shade < 0.55;
  const direct = r.sim?.shade != null
    ? `${f(r.beam, 0)} W/m² direct ${under ? 'under a simulated cloud' : 'between simulated clouds'} (hourly average ${f(r.w.directNormal, 0)})`
    : `${f(r.w.directNormal, 0)} W/m² direct`;
  const sunRow = !pos ? 'No location: shade assumed' : pos.altitude <= 0 || s?.night ? 'Night' : !s ? 'Checking…'
    : s.lit ? (r.w.directNormal > 0 ? `<b>In sunlight</b>${s.through?.length ? ` through ${escapeHtml(s.through.join(' and '))} (${f(r.tau * 100, 0)}% of it)` : ''} · ${direct}, ${f(pos.altitude, 0)}° up` : '<b>In sunlight</b> · no direct sun in the weather file')
      : `<b>In shade</b> · ${shadeText(s)}`;
  return `<dl class="wx">
    <dt>Air temperature</dt><dd><b>${f(r.ta)}</b> °C</dd>
    <dt>Relative humidity</dt><dd><b>${f(r.rh, 0)}</b>%</dd>
    <dt>Wind</dt><dd>${f(r.w.windSpeed)} × ${f(C.wind, 2)} = <b>${f(r.va)}</b> m/s</dd>
    <dt>Sun</dt><dd>${sunRow}</dd>
    <dt>Sky seen</dt><dd>${!model ? 'All of it (no model)' : skyView ? `<b>${f(r.seen * 100, 0)}</b>%${Math.abs(r.skyLight - r.seen) >= 0.005 ? ` · ${f(r.skyLight * 100, 0)}% of the skylight` : ''} · from the model` : 'Working it out…'}</dd>
    <dt>Surfaces seen</dt><dd>${surfacesSeenText(r.view)}</dd>
    <dt>Surfaces in sun</dt><dd>${!r.pos || r.pos.altitude <= 0 ? 'None (no sun)' : `<b>${f(r.view.sunlit * 100, 0)}</b>% of those seen${!model ? ' (open ground, no model)' : surroundings ? '' : ' · working it out…'}`}</dd>
    <dt>Radiant temp.</dt><dd><b>${f(r.tr)}</b> °C ${radiantParts(r, f)}</dd></dl>
    ${where ? `<div class="fine">${analysisWhere()}</div>` : ''}`;
}

// The materials of the surfaces seen (view.mats, by share of the view; those under 5% left out), for
// the Thermal comfort details.
function surfacesSeenText(view) {
  if (!model) return `${escapeHtml(energyMaterial(ENERGY_DEFAULT).name)} (open ground, no model)`;
  if (!view?.mats) return 'Working it out…';
  const total = view.mats.reduce((a, v) => a + v, 0);
  if (!(total > 0)) return 'None';
  const top = [...view.mats].map((v, i) => [v / total, i]).filter(([v]) => v >= 0.05).sort((p, q) => q[0] - p[0]).slice(0, 4);
  return top.map(([v, i]) => `${escapeHtml(ENERGY_MATERIALS[i].name)} <b>${Math.round(v * 100)}</b>%`).join(' · ') || 'Many, each under 5%';
}

// What the radiant temperature adds to the air temperature, part by part (those that add anything).
function radiantParts(r, f) {
  const parts = [[r.mrt.direct, 'sun on you'], [r.mrt.diffuse, 'skylight'], [r.mrt.reflected, 'reflected light'], [r.mrt.warmth, 'sun-warmed surfaces'], [r.mrt.sky, 'cold sky']]
    .filter(([v]) => Math.abs(v) >= 0.05).map(([v, what]) => `${v < 0 ? '−' : '+'} ${f(Math.abs(v))} ${what}`);
  return `<span class="fine">(${parts.length ? `air ${parts.join(' ')}` : '= air'})</span>`;
}

// Under the UTCI: why simulated clouds, when asked for, could not be counted (the sunlight line
// says whether a cloud is over the sun when they are).
function comfortCloudNote(r) {
  return r.sim?.off ? `<div class="fine">${r.sim.off}: using the hour's average sun.</div>` : '';
}

// Replaces an element's content only when it changes (the panel refreshes several times a second).
function setHtml(el, html) { if (el.dataset.html !== html) { el.dataset.html = html; el.innerHTML = html; } }

function showComfortHelp() {
  Dialog.open({ title: 'Thermal comfort', html: true, width: 400, body: `<p>The Universal Thermal Climate Index (UTCI) is the air temperature that would feel the same in calm, shaded, reference conditions. 9 to 26 °C is <b>no thermal stress</b>.</p>
    <p>It is estimated where the selected <b>person</b> stands (Tools → Person places people; click one to select them), or where you are while walking, at the Date and Time widgets' date and time, from the weather file: the air temperature and humidity as they are, and the wind speed times the <b>wind factor</b> (set in the Person widget, for everyone). The factor stands in for shelter, which the viewer cannot work out yet: 1 is the open-ground wind of the weather file, lower values are more sheltered. It starts at 0.5, a typical allowance for the shelter of streets and buildings compared with the open site where weather files are recorded (at 10 m, which is the height the UTCI expects). The UTCI was fitted for wind speeds from 0.5 m/s, so slower winds, including calm, are counted as 0.5 m/s.</p>
    <p>The <b>mean radiant temperature</b> starts from the air temperature, and sunlight and skylight on the person are added by the SolarCal method (ASHRAE 55, Appendix C), from the weather file's radiation for the hour: <b>skylight</b> (its diffuse radiation), in sun or shade, and the <b>direct sun</b> on the person when the camera is in sunlight. Whether the person stands or sits (<b>Posture</b>, in their card) and which way they face (turn them by dragging) change how much of the body the direct sun falls on.</p>
    <p>The ground and walls the person sees add two more parts. Every surface seen, all round and above and below the horizon, is tested for sun, as the sun exposure tool does, and counts by its share of the view (<b>Surfaces in sun</b> in the details), by what it is made of: its layer's <b>Energy material</b> (Layers: double-click a layer), named under <b>Surfaces seen</b>. <b>Reflected light</b>: the surfaces reflect their share of the sun and skylight on them onto the person (a quarter for typical paving, three-quarters for white render, very little for water). <b>Sun-warmed surfaces</b>: a surface is warmer than the air by the sun and skylight it takes up, less what it loses to a sky colder than the air, so sunlit paving at midday in summer is about 15 to 35 °C above the air. Grass, trees and water stay much cooler, as they spend sunlight evaporating water; heavy materials such as concrete warm less than light ones such as thin metal, which stands in for their storing heat over the day. Shiny metal gives off little heat and mirrors the cold sky instead. Where nothing is drawn below the horizon, open ground in the sun is assumed, of the material the person stands on, and without a model, open ground of unfinished concrete.</p>
    <p>The <b>cold sky</b> takes some off, day and night: the sky is colder than the air, much colder when it is clear, and the half of the body facing it loses heat to it. Its temperature comes from the weather file's horizontal infrared radiation, as ladybug-comfort works it out.</p>
    <p>Only the sky the person can see counts for the skylight and the cold sky: the share of the sky the person sees, as the <b>Sky view</b> widget (Tools) works it out from what is shown, under <b>Sky seen</b> in the details. The skylight counts each part of the sky by how bright it is (Perez's sky, brightest round the sun), so in shade, with the sky round the sun hidden, the share of the skylight seen is less than the share of the sky. <b>Glass and tree canopies</b> let some sun through, by their energy material: the sun on the person and on the surfaces is cut to that share, and the sky beyond them partly counts (for the cold sky, not through glass, which long-wave radiation does not pass). What is behind a window, such as a wall or a room, is seen through it instead of the sky; but a building modelled as an empty glass box, or as one solid block of glass, lets the sky through. Not counted yet: how surfaces heat up and cool down over the hours before (at night they are taken to be at the air temperature), mirror-like reflections from glass, and light reflected more than once.</p>
    <p><b>Clouds.</b> By default the sun on the person is the weather file's direct radiation for the hour: an average, which already allows for the cloud that hour by dimming the sun evenly. This is how comfort is normally assessed (hour by hour, as Ladybug does), and it does not change as the drawn clouds pass.</p>
    <p><b>Include simulated clouds</b> counts the cloud over the person instead, so the UTCI follows the clouds you see: in a gap the sun is as strong as between the clouds that hour, under a cloud it drops to a tenth, which typically moves the UTCI by a few degrees in summer. The clouds themselves are invented: the weather file gives only how much of the sky is cloudy, so where each cloud is, and when one crosses the sun, is a random pattern, not a record. Averaged over time the two ways agree, so use the hourly figure for assessments and the simulated one to show what a passing cloud does. The warmth of sunlit surroundings keeps the hour's average either way, since ground and walls do not cool as a cloud passes. The option needs the sun and the weather switched on, and an hour with some cloud.</p>` });
}

function bindComfortPanel() {
  document.querySelector('[data-act="comfort"]').addEventListener('click', toggleComfortPanel);
  $('comfortClose').addEventListener('click', () => state.comfort.panel && toggleComfortPanel());
  $('comfortHelp').addEventListener('click', showComfortHelp);
  $('comfortToggle').addEventListener('click', () => { state.comfort.details = !state.comfort.details; syncComfortPanel(); });
  $('comfortWind').addEventListener('input', () => { state.comfort.wind = +$('comfortWind').value; syncPersonPanel(); syncComfortPanel(); savePrefs(); });
  $('comfortClouds').checked = state.comfort.clouds;
  $('comfortClouds').addEventListener('change', (e) => { state.comfort.clouds = e.target.checked; syncComfortPanel(); savePrefs(); });
  $('comfortAdd').addEventListener('click', openAttachDialog);
  $('comfortSun').addEventListener('click', (e) => { if (e.target.closest('[data-location]')) openLocationDialog(); });
}

// The Radiant temperature widget ----------------------------------------------------------------
// The mean radiant temperature of the Thermal comfort widget (comfortNow), part by part: how much
// each warms or cools it from the air temperature, as bars either side of zero.

const MRT_PARTS = [
  { id: 'direct', label: 'Sun on you', title: 'The direct sun on the person, in sunlight only (SolarCal)', of: (r) => r.mrt.direct },
  { id: 'diffuse', label: 'Skylight', title: 'Diffuse light from the sky seen, in sun or shade (SolarCal)', of: (r) => r.mrt.diffuse },
  { id: 'reflected', label: 'Reflected light', title: 'Sun and skylight reflected onto the person by the ground and walls seen, in sun or shade', of: (r) => r.mrt.reflected },
  { id: 'surr', label: 'Warm surfaces', title: 'Warmth from the ground and walls seen, warmed by the sun and skylight on them', of: (r) => r.mrt.warmth },
  { id: 'sky', label: 'Cold sky', title: 'Heat lost to the sky seen, colder than the air, day and night', of: (r) => r.mrt.sky },
];

function toggleMrtPanel() {
  state.mrtPanel = !state.mrtPanel;
  $('mrtPanel').hidden = !state.mrtPanel;
  toolsList?.setOpen('mrt', state.mrtPanel);
  if (state.mrtPanel) { syncMrtPanel(); checkSunlight(); checkSkyView(); }
}

// Steps between the axis's ticks, in °C.
const MRT_STEPS = [1, 2, 5, 10, 20];

function syncMrtPanel() {
  if (!state.mrtPanel) return;
  const r = comfortNow(), f = (x) => x.toFixed(1);
  $('mrtAdd').hidden = r.missing !== 'epw';
  if (r.missing) {
    setHtml($('mrtRead'), r.missing === 'person' ? PLACE_PERSON_HTML() : r.missing === 'pending' ? '<span class="fine">Working it out…</span>' : `<span class="fine">${r.missing === 'epw' ? 'Add a weather file (EPW): the radiant temperature needs its weather.' : 'The weather file has no temperature, humidity or wind at this time.'}</span>`);
    setHtml($('mrtChart'), '');
    return;
  }
  const rise = r.tr - r.ta;
  setHtml($('mrtRead'), `<div class="sky-top"><span class="sky-val">${f(r.tr)}<small> °C</small></span><span class="sky-what">mean radiant temperature</span></div>
    <div class="fine" data-full>Air ${f(r.ta)} °C, ${rise < 0 ? 'less' : 'plus'} ${f(Math.abs(rise))} °C from sun and sky · ${dayName(state.sun.doy)} ${fmtHour(state.sun.hour)}<br>${analysisWhere()}</div>`);
  setHtml($('mrtChart'), mrtChartHtml(r));
}

// The radiant temperature, part by part, as bars either side of zero (comfortNow's result).
function mrtChartHtml(r) {
  const f = (x) => x.toFixed(1), rise = r.tr - r.ta;
  const rows = MRT_PARTS.map((p) => ({ ...p, v: p.of(r) }));
  const total = { id: 'total', label: 'Altogether', title: 'The mean radiant temperature less the air temperature', v: rise };
  // The axis: from the most negative to the most positive value (and 0), with room beyond each end
  // for the labels beside the bars; ticks every step, at most four or five across.
  const vals = [...rows, total].map((p) => p.v);
  let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  const pad = Math.max(hi - lo, 4) * 0.25;
  if (lo < -0.05) lo -= pad;
  if (hi > 0.05) hi += pad;
  if (hi - lo < 4) hi = lo + 4;
  const step = MRT_STEPS.find((s) => (hi - lo) / s <= 4) || 50;
  const x = (v) => ((v - lo) / (hi - lo)) * 100, zero = x(0);
  const ticks = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) ticks.push(t);
  const fmtTick = (t) => `${t < 0 ? '−' : t > 0 ? '+' : ''}${Math.abs(t)}`;
  const bar = (p) => {
    const v = p.v, none = Math.abs(v) < 0.05, a = x(Math.min(0, v)), w = Math.abs(x(v) - zero);
    const label = none ? '0' : `${v < 0 ? '−' : '+'}${f(Math.abs(v))}`;
    const at = none ? `left:${zero}%` : v < 0 ? `right:${100 - a}%` : `left:${a + w}%`;
    return `<div class="mrt-row${p.id === 'total' ? ' total' : ''}" title="${escapeHtml(p.title)}">
      <span class="mrt-label">${p.label}</span>
      <span class="mrt-track">${none ? '' : `<span class="mrt-bar ${v < 0 ? 'cool' : 'warm'}" style="left:${a}%;width:${w}%"></span>`}<span class="mrt-val${v < 0 ? ' neg' : ''}${none ? ' none' : ''}" style="${at}">${label}</span></span></div>`;
  };
  return `<div class="mrt-chart" style="--zero:${zero}%">
    <div class="mrt-row mrt-axis"><span></span><span class="mrt-track">${ticks.map((t) => `<span class="mrt-tick" style="left:${x(t)}%">${fmtTick(t)}</span>`).join('')}</span></div>
    <div class="mrt-grid"><span></span><span class="mrt-track">${ticks.map((t) => `<span class="mrt-line${t === 0 ? ' zero' : ''}" style="left:${x(t)}%"></span>`).join('')}</span></div>
    ${rows.map(bar).join('')}
    ${bar(total)}
    <div class="mrt-row mrt-foot"><span></span><span class="mrt-track"><span class="mrt-dir cool" style="right:${100 - zero}%">Cooler ←</span><span class="mrt-dir warm" style="left:${zero}%">→ Warmer</span></span></div>
    <div class="mrt-unit fine">°C, from the air temperature${r.method === 'added' ? ' · parts added' : ''}</div>
  </div>`;
}

function showMrtHelp() {
  Dialog.open({ title: 'Radiant temperature', html: true, width: 420, body: `<p>The <b>mean radiant temperature</b> is the temperature of the surroundings as the body feels them through radiation: sun, sky, ground and walls. With the air temperature, humidity and wind it makes up the UTCI in the Thermal comfort widget, at the same place, date and time.</p>
    <p>It starts from the air temperature, and each bar shows how much one part adds (warmer, to the right) or takes away (cooler, to the left), in °C:</p>
    <p><b>Sun on you</b>: the direct sun on the person, in sunlight only. <b>Skylight</b>: the diffuse light from the sky that can be seen. These two are SolarCal (ASHRAE 55, Appendix C), for the person's posture. <b>Reflected light</b>: sun and skylight reflected onto the person by the ground and walls seen, by what they are made of. <b>Warm surfaces</b>: the warmth of the ground and walls seen, warmer than the air by the sun and skylight on them. <b>Cold sky</b>: heat lost to the sky, which is colder than the air, most of all when it is clear (and as bare metal mirrors it).</p>
    <p><b>Method</b> sets how the parts are put together, here and in the UTCI. <b>Full balance</b> adds up the radiation the body takes in, then finds the temperature that gives as much; each bar is its share of the result. <b>Parts added</b> works out a rise for each part and adds them, as SolarCal and Ladybug do: use it to compare with them. It reads several degrees higher in strong sun, because radiation does not follow a straight line.</p>
    <p><b>Altogether</b> is their sum: the mean radiant temperature less the air temperature. The skylight and the cold sky count only the sky that can be seen, as worked out in the Sky view widget, and the last two only the surfaces seen, and which of them are in sun. See the Thermal comfort widget's ? for more on each part.</p>` });
}

function bindMrtPanel() {
  $('mrtClose').addEventListener('click', () => state.mrtPanel && toggleMrtPanel());
  $('mrtHelp').addEventListener('click', showMrtHelp);
  $('mrtAdd').addEventListener('click', openAttachDialog);
  $('mrtMethod').value = state.comfort.mrt;
  $('mrtMethod').addEventListener('change', (e) => { state.comfort.mrt = e.target.value; syncComfortPanel(); savePrefs(); });
}

// The Sky view widget ---------------------------------------------------------------------------
// How much of the sky the person can see (skyview.js; or you, walking). It is worked out again when the
// camera moves or what is shown changes, while this widget or the Thermal comfort widget is open:
// the radiant temperature counts only the sky that is seen.

const SKY_N = 256; // texels across each face of the cube drawn round the camera
const SKY_FACES = skyFaces(SKY_N);
// skyView: null (no model, or not worked out yet) or { key, eye, data (what each texel sees), behind
// (the same past glass and tree canopies, or null), svf, sky }.
let skyView = null, skyViewBusy = false, skyViewAt = 0, skyViewLater = 0;
const skyViewKey = (eye) => eye.map((v) => v.toFixed(4)).concat(modelKey('objects', 'visibility'), surfaceTable?.seeVer || 0).join('|');

function checkSkyView() {
  const a = analysisPoint();
  const who = subject.id;
  if (!model || !renderer || !a) { if (skyView) { skyView = null; surroundings = null; syncSkyViewPanel(); syncComfortPanel(); } return; }
  const key = skyViewKey(a.eye);
  if (key === skyView?.key) return;
  const now = performance.now();
  if (skyViewBusy || now - skyViewAt < 200) {
    // Look again shortly, so the last camera move is not missed.
    if (!skyViewLater) skyViewLater = setTimeout(() => { skyViewLater = 0; if (comfortShown() || state.skyView.panel) checkSkyView(); }, 210);
    return;
  }
  skyViewAt = now;
  skyViewBusy = true;
  const eye = a.eye, m = model;
  renderer.skyView(eye, 0.05 / (METRES_PER_UNIT[m.units] || 1), SKY_N, SKY_FACES).then((got) => {
    if (model !== m || !got) return;
    const v = { key, eye, ...got, ...skyViewFactors(got.data, SKY_N) };
    if (who !== subject.id) { resultsOf(who).skyView = v; return; }
    skyView = v;
    syncSkyViewPanel();
    syncComfortPanel();
    if (comfortShown()) checkSurroundings(); // not left to the next frame: there may be none until something moves
  }).finally(() => { skyViewBusy = false; });
}

// What the surroundings worked out from a sky view depend on: it, the sun, and the model's materials.
const surroundingsKey = (V) => [V.key, sunKey().map((v) => v.toFixed(4)), modelKey('appearance')].join('|');

// The surfaces the person sees and which are in sun (skyview.js's surroundingsView), for the radiant
// temperature: worked out from the latest sky view while a comfort widget is open, again when the sun
// moves or the model's materials change. surroundings: null, or { key, view }.
let surroundings = null, surrBusy = false, surrFailed = '';
function checkSurroundings() {
  syncSubject();
  if (!model || !renderer || !skyView) { surroundings = null; return; }
  const sun = sunKey(), up = sun[2] > -1;
  const key = surroundingsKey(skyView), who = subject.id;
  if (surrBusy || key === surroundings?.key || key === surrFailed) return;
  surrBusy = true;
  const V = skyView, m = model;
  V.pts ??= surroundingLayers(V.data, V.behind, SKY_N, V.eye, surfaceTable?.tau);
  const lit = up ? renderer.surroundingsLit(V.pts, sun, 0.1 / (METRES_PER_UNIT[m.units] || 1)) : Promise.resolve(null);
  lit.then((l) => {
    if (up && !l) surrFailed = key;
    // Kept even if the camera has moved on meanwhile (as it does all the time while walking): it is
    // a moment old, and the next one starts at once.
    if (model !== m || (up && !l)) return;
    const r = { key, view: surroundingsView(V.data, SKY_N, V.pts, sun, l, surfaceTable, ENERGY_MATERIALS.length, V.behind) };
    if (who !== subject.id) { resultsOf(who).surroundings = r; return; }
    surroundings = r;
    syncComfortPanel();
  }).catch(() => {}).finally(() => {
    surrBusy = false;
    // Something may have changed meanwhile.
    if (comfortShown()) setTimeout(checkSurroundings, 0);
  });
}

// Colouring the people by their UTCI. Everyone's sunlight, sky view and surroundings are worked out
// as the selected person's are, one person after another, and kept with them (subject.kept), so
// selecting one later shows theirs at once; then their UTCI, as on their card. A run starts whenever
// something that can change a UTCI does (syncComfortPanel); one already under way runs again after.
const peopleUtci = new Map(); // person id -> UTCI (°C), for those worked out
let peopleColourRun = null, peopleColourAgain = false;
function schedulePeopleColours() {
  if (state.person.colour !== 'utci' || !model) {
    if (peopleUtci.size) { peopleUtci.clear(); redraw(); }
    return;
  }
  if (peopleColourRun) { peopleColourAgain = true; return; }
  peopleColourRun = (async () => {
    do { peopleColourAgain = false; await colourPeopleOnce(); } while (peopleColourAgain && state.person.colour === 'utci');
  })().catch((e) => console.warn('Colouring people by UTCI failed', e)).finally(() => { peopleColourRun = null; });
}
// A sky view, worked out at eye, as checkSkyView keeps it; null if it could not be.
function skyViewOf(eye) {
  const m = model, key = skyViewKey(eye);
  return renderer.skyView(eye, 0.05 / (METRES_PER_UNIT[m.units] || 1), SKY_N, SKY_FACES)
    .then((got) => (model === m && got ? { key, eye, ...got, ...skyViewFactors(got.data, SKY_N) } : null));
}
// The surroundings seen in the sky view V, as checkSurroundings keeps them; null if they could not be.
function surroundingsOf(V) {
  const m = model, sun = sunKey(), up = sun[2] > -1, key = surroundingsKey(V);
  V.pts ??= surroundingLayers(V.data, V.behind, SKY_N, V.eye, surfaceTable?.tau);
  const lit = up ? renderer.surroundingsLit(V.pts, sun, 0.1 / (METRES_PER_UNIT[m.units] || 1)) : Promise.resolve(null);
  return lit.then((l) => (model !== m || (up && !l) ? null : { key, view: surroundingsView(V.data, SKY_N, V.pts, sun, l, surfaceTable, ENERGY_MATERIALS.length, V.behind) }));
}
async function colourPeopleOnce() {
  const e = site.epw, seen = new Set();
  const { month, day } = dateFromDayOfYear(EPW_YEAR, state.sun.doy), w = e?.at(month, day, state.sun.hour);
  if (w && w.dryBulb !== null && w.relativeHumidity !== null && w.windSpeed !== null) {
    const pos = activeLocation() ? sunPosition() : null, up = pos && pos.altitude > 0;
    for (const p of [...state.people]) {
      if (state.person.colour !== 'utci' || !model) return;
      if (!personById(p.id)) continue;
      // The selected person's are the live ones; anyone else's are kept with them.
      const a = personPoint(p), mine = subject.id === p.id, k = mine ? { sunlight, skyView, surroundings } : resultsOf(p.id);
      let sl = pos ? k.sunlight : null, sv = k.skyView, su = k.surroundings;
      if (pos && !up) sl = { night: true };
      else if (pos && (!sl || sl.night || sl.key !== sunlightKey(a.eye))) sl = await sunRay(a.eye, pos);
      if (!sv || sv.key !== skyViewKey(a.eye)) { sv = await skyViewOf(a.eye); su = null; }
      if (sv && (!su || su.key !== surroundingsKey(sv))) su = await surroundingsOf(sv);
      if (!model || !personById(p.id)) continue;
      if (!mine) Object.assign(resultsOf(p.id), { sunlight: sl, skyView: sv, surroundings: su });
      if ((pos && !sl) || !sv || !su) continue;
      peopleUtci.set(p.id, comfortFor(w, a, sl, sv, su).value);
      seen.add(p.id);
      redraw(); // each figure takes its colour as soon as it has it
    }
  }
  for (const id of [...peopleUtci.keys()]) if (!seen.has(id)) peopleUtci.delete(id);
  syncPersonPanel();
  redraw();
}

// The view of the surroundings for the radiant temperature: measured, or open ground in the sun.
const surroundingsNow = (pos) => (model && surroundings ? surroundings.view : openGroundView(pos ? pos.altitude : 0, surfaceResponseOf(energyMaterial(ENERGY_DEFAULT))));

function toggleSkyViewPanel() {
  const V = state.skyView;
  V.panel = !V.panel;
  $('skyViewPanel').hidden = !V.panel;
  toolsList?.setOpen('skyView', V.panel);
  if (V.panel) { syncSkyViewPanel(); checkSkyView(); }
}

function syncSkyViewPanel() {
  const V = state.skyView;
  syncPersonCard();
  if (!V.panel) return;
  const r = model && analysisPoint() && skyView;
  $('skyViewMode').value = V.mode;
  $('skyViewSunPath').checked = V.sunPath;
  $('skyViewPic').hidden = !r;
  setHtml($('skyViewRead'), !model ? '<span class="fine">Open a model to see its sky.</span>' : !analysisPoint() ? PLACE_PERSON_HTML() : !r ? '<span class="fine">Working it out…</span>'
    : `<div class="sky-top"><span class="sky-val">${r.svf.toFixed(2)}</span><span class="sky-what">sky view factor</span></div>
      <div class="fine" data-full>${Math.round(r.sky * 100)}% of the sky seen · ${analysisWhere().replace(/^At/, 'at')}</div>`);
  if (r) drawSkyViewPicture(r, $('skyViewCanvas'));
}

// The fisheye picture of the sky above the camera, with rings at 30° and 60° up, the compass points,
// and the sun and its path through the day. Drawn again only when something in it changes.
function drawSkyViewPicture(r, cv) {
  const V = state.skyView, dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = Math.round(cv.clientWidth * dpr);
  if (!size) return;
  const pos = activeLocation() ? sunPosition() : null, S = state.sun;
  const ink = getComputedStyle(cv).color;
  const key = [r.key, V.mode, V.sunPath, size, S.north, S.doy, S.hour, S.lat, S.lon, S.utcOffset, modelKey('appearance'), ink].join('|');
  if (cv.dataset.key === key) return;
  cv.dataset.key = key;
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d'), m = Math.round(16 * dpr), D = size - 2 * m, R = D / 2, c = size / 2;
  const img = ctx.createImageData(D, D);
  const light = pos && pos.altitude > 0 ? sunVector(pos.azimuth, pos.altitude, S.north) : undefined;
  const colourOf = (id) => { const o = model.objects[id]; return o && (o.ai.cs === 1 ? o.ai.oc : model.layers[o.ai.layer]?.rgb); };
  drawSkyView(img.data, D, r.data, SKY_N, { mode: V.mode === 'fisheye' ? 'model' : 'mask', north: S.north, colourOf, light });
  ctx.clearRect(0, 0, size, size);
  ctx.putImageData(img, m, m);
  const at = (az, alt) => { const [x, y] = skyViewPoint(az, alt); return [m + x * D, m + y * D]; };
  // Rings at 30° and 60° up, the lines to the compass points, and the horizon.
  ctx.lineWidth = dpr;
  ctx.strokeStyle = V.mode === 'mask' ? 'rgba(128, 128, 128, 0.7)' : 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  for (const alt of [30, 60]) { const rr = (R * (90 - alt)) / 90; ctx.moveTo(c + rr, c); ctx.arc(c, c, rr, 0, 2 * Math.PI); }
  ctx.moveTo(c - R, c); ctx.lineTo(c + R, c); ctx.moveTo(c, c - R); ctx.lineTo(c, c + R);
  ctx.stroke();
  ctx.strokeStyle = ink;
  ctx.beginPath(); ctx.arc(c, c, R, 0, 2 * Math.PI); ctx.stroke();
  ctx.fillStyle = ink;
  ctx.font = `${Math.round(11 * dpr)}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const [t, az] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) {
    const a = (az * Math.PI) / 180;
    ctx.fillText(t, c + Math.sin(a) * (R + m / 2), c - Math.cos(a) * (R + m / 2));
  }
  if (!pos) return;
  // The sun's path through the day, with a dot each hour, and the sun now.
  if (V.sunPath) {
    ctx.strokeStyle = ctx.fillStyle = '#f59e0b';
    ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath();
    let up = false;
    for (let mins = 0; mins <= 24 * 60; mins += 5) {
      const p = solarPosition({ ...sunOpts(), hour: mins / 60 });
      if (p.altitude < 0) { up = false; continue; }
      const [x, y] = at(p.azimuth, p.altitude);
      if (up) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      up = true;
    }
    ctx.stroke();
    for (let h = 0; h <= 24; h++) {
      const p = solarPosition({ ...sunOpts(), hour: h });
      if (p.altitude < 0) continue;
      const [x, y] = at(p.azimuth, p.altitude);
      ctx.beginPath(); ctx.arc(x, y, 1.8 * dpr, 0, 2 * Math.PI); ctx.fill();
    }
  }
  if (pos.altitude > 0) {
    const [x, y] = at(pos.azimuth, pos.altitude);
    ctx.beginPath(); ctx.arc(x, y, 5 * dpr, 0, 2 * Math.PI);
    ctx.fillStyle = '#ffd23f'; ctx.fill();
    ctx.strokeStyle = '#b45309'; ctx.lineWidth = 1.5 * dpr; ctx.stroke();
  }
}

function showSkyViewHelp() {
  Dialog.open({ title: 'Sky view', html: true, width: 420, body: `<p>How much of the sky the selected person can see (Tools → Person places people; click one to select them), or you while walking, from the middle of the body. Buildings, trees and anything else shown cut it down; hide a layer and it no longer counts.</p>
    <p>The <b>sky view factor</b> is the usual measure in urban climate studies: the share of the sky seen by a level surface facing up, where the sky overhead counts for most and the sky near the horizon for little. 1 is an open sky; in the middle of a long street as wide as its buildings are high it is about 0.45.</p>
    <p>The <b>share of the sky seen</b> counts all of the sky the same, near the horizon as much as overhead, which is closer to what an upright person sees. The Thermal comfort widget uses it for the skylight and the cold sky in the radiant temperature.</p>
    <p>The <b>picture</b> is the sky as a fisheye lens looking straight up would see it, laid out like a plan: north at the top and east on the right, the horizon round the edge and straight up in the middle, with rings at 30° and 60° up. <b>Sky mask</b> shows the sky white and everything else black; <b>Fisheye</b> shows the model in its colours. <b>Sun path</b> adds the sun's path on the Date widget's date, with a dot each hour, and the sun at the Time widget's time: where the path crosses something, the sun is hidden.</p>` });
}

function bindSkyViewPanel() {
  $('skyViewClose').addEventListener('click', () => state.skyView.panel && toggleSkyViewPanel());
  $('skyViewHelp').addEventListener('click', showSkyViewHelp);
  $('skyViewMode').addEventListener('change', (e) => { state.skyView.mode = e.target.value; syncSkyViewPanel(); savePrefs(); });
  $('skyViewSunPath').addEventListener('change', (e) => { state.skyView.sunPath = e.target.checked; syncSkyViewPanel(); savePrefs(); });
  // The picture is drawn at the size it is shown.
  new ResizeObserver(() => syncSkyViewPanel()).observe($('skyViewCanvas'));
}

// The toolbar's render mode menu: what is drawn, on and off, then the modes. Picking leaves it open,
// to compare. A mode's id is its value of state.mode, and an on/off item's its key in state.
const MODES = [[0, 'Shaded', 'Shaded: object / layer colours'], [2, 'Clay', 'Clay: uniform white'], [1, 'Rendered', 'Rendered: material colours']];
const RENDER_TOGGLES = [
  { id: 'showEdges', label: 'Edges', hint: 'E' },
  { id: 'showCurves', label: 'Curves', hint: 'C', title: 'Curves and points' },
  { id: 'specials', label: 'Magic ✨', title: 'Magic materials: water, glass, vegetation, grass, road, paving and ground looks, set per layer, and a faint natural variation on other surfaces (Rendered view; Clay view shows only the water). Off: plain material colours only.' },
  { id: 'animations', label: 'Animations', title: 'Water ripples, drifting clouds and the flow along CFD streamlines. Off: they stand still, and the view is only redrawn when something changes, which saves the graphics card work on large models.' },
  { id: 'pictures', label: 'Pictures', title: 'Pictures embedded in the model, such as those placed with the Picture command in Rhino, shown on their surfaces. Off: only the plain surfaces.' },
  { id: 'hatches', label: 'Hatches', title: 'Hatches (filled areas), filled solid in their colour whatever their pattern: some models draw roads and paving with them. They count as surfaces for walking and the analyses. Only listed when the model has some.' },
  { id: 'ao', label: 'Ambient occlusion', hint: 'O', title: 'Ambient occlusion: soft shading in corners and recesses' },
  { id: 'xray', label: 'X-ray', hint: 'X' },
  { id: 'showStrays', label: 'Stray geometry', title: 'Objects far from the rest of the model, left out when it opened as they are almost certainly modelling errors. Only listed when the model has some.' },
];
let modeList = null;

function bindModeMenu() {
  modeList = new ChoiceList({ label: 'Render settings', onPick: (id) => {
    if (id.startsWith('view-')) { const item = id.slice(5); setWeatherView(item, !state.view[item]); }
    else if (id === 'specials') toggleSpecials();
    else if (id === 'showStrays') toggleStrays();
    else if (id === 'hatches') toggleHatches();
    else if (RENDER_TOGGLES.some((t) => t.id === id)) toggle(id);
    else setMode(+id);
  } });
  // What the Weather widget can draw, each item hidden while there is no data for it.
  const weather = { id: 'weather', heading: 'Weather', items: VIEW_ITEMS.map((item) => ({ id: `view-${item}`, label: VIEW_LABELS[item], title: VIEW_TITLES[item], toggle: true })) };
  modeList.setGroups([{ items: RENDER_TOGGLES.map((t) => ({ ...t, toggle: true })) }, weather,
    { items: MODES.map(([id, label, title]) => ({ id: String(id), label, title })) }]);
  modeList.item('view-clouds').after($('cloudSpeedField')); // the cloud speed, under Clouds while they show
  new ToolbarMenu($('btnMode'), { label: 'Render mode', onOpen: syncViewChecks }).body.append(modeList.el);
}

function syncModeMenu() {
  const [, name, title] = MODES.find(([id]) => id === state.mode);
  modeList?.setActive(String(state.mode));
  for (const { id } of RENDER_TOGGLES) modeList?.setChecked(id, !!state[id]);
  if (modeList) modeList.item('showStrays').hidden = !model?.strays?.size;
  if (modeList) modeList.item('hatches').hidden = !model?.hasHatches;
  $('modeName').textContent = name;
  $('btnMode').title = `${title} (M changes it)`;
}

function toggleSpecials() {
  state.specials = !state.specials;
  savePrefs();
  applyLayerMaterials(false);
  if (matKind === 'material') refreshMaterialDialog();
  if (state.sel.ids.length) showInspector();
  syncToolbar();
}

function setMode(m) {
  const wasMat = showsMaterial();
  state.mode = m;
  savePrefs(); syncToolbar(); redraw();
  if (!model || wasMat === showsMaterial()) return;
  // Swatches, the layer dialog and the inspector switch between display colour and material.
  buildLayerTree.refresh?.();
  refreshMaterialDialog();
  if (state.sel.ids.length) showInspector();
}
function toggle(key) {
  state[key] = !state[key];
  savePrefs();
  if (key === 'layers') $('layersPanel').hidden = !state.layers;
  if (key === 'blocks') {
    $('blocksPanel').hidden = !state.blocks;
    if (!state.blocks) $('blockDialog').hidden = true;
  }
  syncToolbar();
  redraw();
}
let helpDialog = null;
function toggleHelp() {
  if (helpDialog) { helpDialog.close(null); return; }
  helpDialog = new Dialog({ title: 'Controls', body: $('helpBody').content.cloneNode(true), width: 600, buttons: [{ label: 'Close', value: true, primary: true }] });
  helpDialog.result.then(() => { helpDialog = null; });
}

// Projects -----------------------------------------------------------------------------------
// The viewer always has a project open. On load it is a blank one, with no files: it joins the
// list of projects (recent.js) once a file is opened into it. The 3DM Viewer button opens the
// projects menu: New, Open, the projects so far (newest first, with a filter) and Settings.

// The top bar fitted to the room it has: the window's width, less the widgets in the right-hand
// column where they sit beside it. When it doesn't fit, it gives up, in turn: the end of a long file
// name (down to a few letters), the location's name (its pin stays), the Date and Time buttons'
// icons, and the "3DM Viewer" label. The file name gets back what it can at each step.
const TRIM_STEPS = ['', 'trim-loc', 'trim-icons', 'trim-brand'];
const FILE_NAME_MIN = 6; // letters kept of a shortened file name
let fittingTop = false, topBarWatch = null;
function fitTopBar() {
  const bar = document.querySelector('header.top-left'), name = $('fileName'), full = name.dataset.full ?? name.textContent;
  if (!bar || fittingTop) return;
  fittingTop = true;
  try {
    const top = bar.getBoundingClientRect().top, gap = 12;
    // Room: up to the nearest widget in the column at the top bar's height, or the window's edge.
    let right = innerWidth - gap;
    for (const p of document.querySelectorAll('.side > .panel:not([hidden], .ghost)')) {
      const r = p.getBoundingClientRect();
      if (r.top < top + bar.offsetHeight + gap && r.bottom > top && r.width) right = Math.min(right, r.left - gap);
    }
    const room = right - bar.getBoundingClientRect().left;
    bar.style.maxWidth = 'none';
    const fits = () => bar.scrollWidth <= room;
    const show = (n) => { name.textContent = n >= full.length ? full : `${full.slice(0, n)}…`; };
    let done = false;
    for (let step = 0; step < TRIM_STEPS.length && !done; step++) {
      bar.classList.remove(...TRIM_STEPS.filter(Boolean));
      bar.classList.add(...TRIM_STEPS.slice(1, step + 1));
      show(full.length);
      if (fits()) { done = true; break; }
      // The longest start of the file name that fits, if any does.
      let lo = Math.min(FILE_NAME_MIN, full.length), hi = full.length - 1;
      show(lo);
      if (!fits()) continue;
      while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); show(mid); if (fits()) lo = mid; else hi = mid - 1; }
      show(lo);
      done = true;
    }
    name.title = model ? `${full}: file properties` : full;
    bar.style.maxWidth = '';
  } finally {
    topBarWatch?.takeRecords(); // its own changes to the bar
    fittingTop = false;
  }
}
function bindTopBarFit() {
  let queued = false;
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; fitTopBar(); }); } };
  window.addEventListener('resize', later);
  // What is in the bar (names, the date and time), and widgets opening or closing beside it.
  (topBarWatch = new MutationObserver(later)).observe(document.querySelector('header.top-left'), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class'] });
  const side = document.querySelector('.side');
  new MutationObserver(later).observe(side, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
  new ResizeObserver(later).observe(side);
  later();
}

const UNTITLED = 'Untitled project';
let current = { id: Recent.newId(), name: UNTITLED, blank: true }; // the open project

function showProjectName() {
  $('fileName').dataset.full = current.name;
  $('fileName').textContent = current.name;
  $('fileName').title = model ? 'File properties' : current.name;
  document.title = `${current.name} · 3DM Viewer`;
}

// A new blank project: whatever was open is put away (its changes are saved as they happen).
function newProject() {
  thumbNow();
  flushStore();
  flushLinks();
  walker.exit();
  driver.exit();
  saveViewState();
  clearNotices();
  model = null;
  layerOn = [];
  renderer?.clearModel();
  renderer?.setPictures([]);
  resetObjectState();
  Object.assign(site, { custom: null, city: null, epws: [], epw: null, use: null });
  results = [];
  syncResults();
  applyLocation();
  for (const id of ['fileDialog', 'matDialog', 'blockDialog']) $(id).hidden = true;
  $('layerTree').innerHTML = '';
  $('blockList').innerHTML = '';
  $('undoRedo').hidden = true;
  clearHistory();
  refreshAttached();
  current = { id: Recent.newId(), name: UNTITLED, blank: true };
  showProjectName();
  redraw();
}

// Rhino, weather and results files can be opened or attached; so can a zip (a project), later.
const OPEN_TYPES = () => [...new Set(['.3dm', '.epw', ...RESULT_PARSERS.flatMap((p) => p.extensions)])];
const canAttach = (name) => /\.(3dm|epw)$/i.test(name) || resultParsersFor(name).length > 0;

// Files opened with Open (or dropped on a blank project) start a project: the blank one that is open, or
// a new one. Its name: the first Rhino file's, or Untitled. Rhino files go in by handle, and weather and
// results files are attached once the model is open.
async function openEntries(entries) {
  if (refuseWhileOpening()) return;
  // A project zip is opened on its own, with Open zip; one among other files is left out (said once the
  // files are open, as opening a model clears the notices before it).
  const zips = entries.filter(({ file }) => /\.zip$/i.test(file.name));
  const leftOut = () => { if (zips.length) notice(`Left out ${zips.map((z) => z.file.name).join(', ')}: a project zip is opened on its own, with Open zip.`, true); };
  const valid = entries.filter(({ file }) => canAttach(file.name));
  if (!valid.length) { if (zips.length) leftOut(); else notice('Nothing to open: choose Rhino (.3dm), weather (.epw) or results files.', true); return; }
  const rhino = valid.filter(({ file }) => /\.3dm$/i.test(file.name)), other = valid.filter((e) => !rhino.includes(e));
  // Exactly the Rhino files of a project already in the list: open that project (with the weather and results
  // files attached to it), or make a fresh one from them.
  if (rhino.length && rhino.every((e) => e.handle) && Recent.supported) {
    const existing = await projectWithFiles(rhino);
    if (existing) {
      const files = existing.files.map((f) => f.name).join(', ');
      const choice = await askOpenOrCopy('This project is already open', `A project with ${existing.files.length > 1 ? 'files' : 'file'} ${files} already exists, under project name ${existing.name}.`);
      if (choice !== 'open' && choice !== 'copy') return;
      if (choice === 'open') {
        await showProject(existing.id);
        for (const { file } of other) await openFile(file);
        leftOut();
        renderRecent();
        return;
      }
    }
  }
  // Files go into the open project while it has no model to show (a blank one, or one with no Rhino files yet).
  if (model) newProject();
  const name = current.blank ? rhino[0]?.file.name || UNTITLED : current.name;
  current.name = name;
  showProjectName();
  if (rhino.length && rhino.every((e) => e.handle) && Recent.supported) {
    await Recent.put(current.id, name, rhino);
    await showProject(current.id);
  } else if (rhino.length) {
    // Without file handles (this browser cannot keep them), the first Rhino file opens on its own.
    await openBytes(rhino[0].file.name, new Uint8Array(await rhino[0].file.arrayBuffer()));
  }
  for (const { file } of other) await openFile(file);
  leftOut();
  renderRecent();
}

async function pickFiles() {
  if (!Recent.supported) { $('fileInput').click(); return; }
  let handles;
  try { handles = await window.showOpenFilePicker({ multiple: true, types: [{ description: 'Rhino, weather and results files', accept: { 'application/octet-stream': OPEN_TYPES() } }] }); }
  catch (e) { return; } // cancelled
  openEntries(await Promise.all(handles.map(async (handle) => ({ handle, file: await handle.getFile() }))));
}

// Open zip: one project zip, opened as a new project.
async function pickZip() {
  if (!window.showOpenFilePicker) {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.zip' });
    input.addEventListener('change', () => { if (input.files[0]) openZip(null, input.files[0]); });
    input.click();
    return;
  }
  let handle;
  try { [handle] = await window.showOpenFilePicker({ multiple: false, types: [{ description: 'Project zip', accept: { 'application/zip': ['.zip'] } }] }); }
  catch (e) { return; } // cancelled
  openZip(handle);
}

// Project zips --------------------------------------------------------------------------------
// A project saved as a zip holds a copy of each of its files and a project.json with its settings, so it opens
// the same wherever the viewer runs. A zip is only read: opening one makes a new project (with a new id) that
// reads its Rhino files from the zip in place; what changes after that is kept in the project, and Save as zip
// writes a new zip. A zip that is not a saved project opens as a project of the files in it.
//
// project.json: { format: '3dm-viewer-project', version: 1, name, saved,
//   files: [{ id, name, path, off }]   Rhino files. Their ids are kept: the saved changes and view refer to them.
//   epws: [{ id, name, path, off }], weather (an epws id), use (the location source), custom, city,
//   results: [{ name, path, off }], state: { edits, view } (see readStored),
//   thumbnail: the path of a small picture of the view, for the projects list }

const PROJECT_FORMAT = '3dm-viewer-project';
const safeFileName = (name) => name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'Project';

// Where to save a file: asked first, while the click that asked for it still counts (the browser allows the
// question only then), so a long write can follow. Null if cancelled; 'download' where the browser cannot ask.
async function chooseSaveTarget(name, description, type, ext) {
  if (!window.showSaveFilePicker) return 'download';
  try { return await window.showSaveFilePicker({ suggestedName: name, types: [{ description, accept: { [type]: [ext] } }] }); }
  catch (e) { if (e.name === 'AbortError') return null; throw e; }
}
async function saveBlobTo(target, blob, name) {
  if (target === 'download') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return;
  }
  const w = await target.createWritable();
  await w.write(blob);
  await w.close();
}

async function saveProjectZip() {
  if (!model?.projectId) { notice('There is nothing to save: open some files into the project first.', true); return; }
  const project = (await Recent.list()).find((p) => p.id === model.projectId);
  if (!project) return;
  const zipName = `${safeFileName(project.name.replace(/\.3dm$/i, ''))}.zip`;
  const picture = thumbNow(); // the view as it is now, before the save dialog covers it
  const target = await chooseSaveTarget(zipName, 'Project zip', 'application/zip', '.zip');
  if (!target) return;
  saveViewState();
  flushStore();
  flushLinks();
  await Recent.serial(async () => {}); // settings changed just before are saved first
  const fresh = (await Recent.list()).find((p) => p.id === project.id) || project;
  const used = new Set();
  const pathFor = (dir, name) => {
    let p = `${dir}/${name}`;
    for (let n = 2; used.has(p.toLowerCase()); n++) p = `${dir}/${name.replace(/(\.[^.]*)?$/, (ext) => ` (${n})${ext}`)}`;
    used.add(p.toLowerCase());
    return p;
  };
  const json = { format: PROJECT_FORMAT, version: 1, name: fresh.name, saved: new Date().toISOString(), files: [], epws: [], results: [],
    weather: fresh.weather ?? null, use: fresh.use ?? null, custom: fresh.custom ?? null, city: fresh.city ?? null, state: model.stored || {} };
  const entries = [];
  try {
    for (const f of fresh.files) {
      showBusy(`Reading ${f.name}`, 0.02);
      const blob = await projectFileBlob(f);
      if (!blob) { notice(`Permission to read ${f.name} was not given, so the zip was not saved.`, true); return; }
      const path = pathFor('models', f.name);
      json.files.push({ id: f.id, name: f.name, path, off: !!f.off });
      entries.push({ name: path, data: blob });
    }
    for (const e of fresh.epws || []) {
      const path = pathFor('weather', e.name);
      json.epws.push({ id: e.id, name: e.name, path, off: !!e.off });
      entries.push({ name: path, data: e.bytes });
    }
    for (const r of fresh.results || []) {
      const bytes = await Recent.resultBytes(r.id);
      if (!bytes) continue;
      const path = pathFor('results', r.name);
      json.results.push({ name: r.name, path, off: !!r.off });
      entries.push({ name: path, data: bytes });
    }
    const t = (await picture) || (await Recent.loadThumb(fresh.id));
    if (t instanceof Blob) {
      json.thumbnail = t.type === 'image/png' ? 'thumbnail.png' : 'thumbnail.webp';
      entries.push({ name: json.thumbnail, data: t });
    }
    entries.unshift({ name: 'project.json', data: JSON.stringify(json, null, 1) });
    const zip = await Zip.write(entries, (f, name) => showBusy(name ? `Adding ${name} to the zip` : 'Finishing the zip', 0.05 + 0.85 * f));
    showBusy(`Saving ${zipName}`, 0.95);
    await saveBlobTo(target, zip, zipName);
    notice(`Saved ${target === 'download' ? zipName : target.name}.`, false, 4000);
  } catch (e) {
    console.error(e);
    notice(`Could not save the project as a zip: ${e.message || e}`, true);
  } finally {
    hideBusy();
  }
}

// The project (the most recently opened, if there are several) that was made from this zip, or null. With a
// handle it is the same file; without one, a zip of the same name, size and date.
async function projectFromZip(handle, file) {
  const same = async (h) => !!(handle && h && await h.isSameEntry(handle).catch(() => false));
  for (const p of await Recent.list()) {
    const s = p.source;
    if (s?.kind === 'zip' && (await same(s.handle) || (!handle && s.name === file.name && s.size === file.size && s.modified === file.lastModified))) return p;
    for (const f of p.files) if (f.zip && await same(f.zip)) return p; // made before projects kept their source
  }
  return null;
}

// The project (the most recently opened, if there are several) whose Rhino files are exactly these: the same
// files, by handle, no more and no fewer (files turned off count). Null if there is none. entries: [{ handle }].
async function projectWithFiles(entries) {
  for (const p of await Recent.list()) {
    if (p.files.length !== entries.length || p.files.some((f) => !f.handle)) continue;
    let all = true;
    for (const { handle } of entries) {
      let hit = false;
      for (const f of p.files) if (await f.handle.isSameEntry(handle).catch(() => false)) { hit = true; break; }
      if (!hit) { all = false; break; }
    }
    if (all) return p;
  }
  return null;
}

// Asks what to do when what is being opened is already a project: 'open' it, make a fresh 'copy', or null.
function askOpenOrCopy(title, why) {
  const body = document.createElement('div');
  body.innerHTML = '<p></p><p class="fine">A fresh copy is a new project; the one there now stays as it is.</p>';
  body.querySelector('p').textContent = why;
  return Dialog.open({ title, body, width: 420, buttons: [
    { label: 'Cancel', value: null },
    { label: `Create a fresh copy`, value: 'copy' },
    { label: `Open the existing version`, value: 'open', primary: true },
  ] });
}

// Opens a zip as a new project. handle: the zip's file handle, which the project keeps to read its Rhino files
// from; without one (a browser that cannot keep it), the zip's Rhino files open for this session only.
async function openZip(handle, file = null) {
  try {
    file ??= await handle.getFile();
    // A zip opened before: open that project, or make a fresh copy of it.
    const existing = await projectFromZip(handle, file);
    if (existing) {
      const choice = await askOpenOrCopy(`${existing.name} is already open`, `${file.name} was opened before, as ${existing.name}.`);
      if (choice === 'open') { await showProject(existing.id); return; }
      if (choice !== 'copy') return;
    }
    showBusy(`Reading ${file.name}`, 0.02);
    const entries = await Zip.entries(file), byPath = new Map(entries.map((e) => [e.name, e]));
    const bytesOf = async (e) => new Uint8Array(await (await Zip.read(file, e)).arrayBuffer());
    let json = null;
    if (byPath.has('project.json')) {
      try { json = JSON.parse(new TextDecoder().decode(await bytesOf(byPath.get('project.json')))); } catch (e) { json = null; }
      if (json?.format !== PROJECT_FORMAT) json = null;
    }
    if (json?.version > 1) notice(`${file.name} was saved by a newer version of the viewer: some of its settings may not come back.`, true);
    const leaf = (p) => p.split('/').pop();
    const listed = (test) => entries.filter((e) => test(e.name)).map((e) => ({ id: Recent.newId(), name: leaf(e.name), path: e.name, off: false }));
    const fileList = (json ? json.files || [] : listed((n) => /\.3dm$/i.test(n))).filter((f) => byPath.has(f.path));
    const epwList = (json ? json.epws || [] : listed((n) => /\.epw$/i.test(n))).filter((e) => byPath.has(e.path));
    const resList = (json ? json.results || [] : listed((n) => resultParsersFor(n).length > 0)).filter((r) => byPath.has(r.path));
    if (!fileList.length && !epwList.length && !resList.length) { notice(`${file.name} has no Rhino, weather or results files in it.`, true); return; }
    const name = file.name.replace(/\.zip$/i, '');
    if (!handle || !Recent.supported) {
      if (!fileList.length) { notice(`${file.name} has no Rhino files in it.`, true); return; }
      notice(`This browser cannot keep ${file.name}, so it is open for this session only.`, false, 6000);
      const sources = [];
      for (const f of fileList) if (!f.off) sources.push({ name: f.name, bytes: await bytesOf(byPath.get(f.path)), handle: null });
      await openScene(sources);
      return;
    }
    // The weather and results files are copied into the project (they are small); the Rhino files stay in the zip.
    const id = Recent.newId();
    const epws = [];
    for (const e of epwList) epws.push({ id: e.id, name: e.name, bytes: await bytesOf(byPath.get(e.path)), off: !!e.off });
    const results = [];
    for (const r of resList) {
      const rid = newId(), z = byPath.get(r.path);
      await Recent.putResult(rid, await bytesOf(z));
      results.push({ id: rid, name: r.name, size: z.size, off: !!r.off });
    }
    const files = fileList.map((f) => ({ id: f.id, name: f.name, size: byPath.get(f.path).size, zip: handle, entry: f.path, off: !!f.off }));
    const epwIds = new Set(epws.map((e) => e.id));
    const use = typeof json?.use === 'string' && (!json.use.startsWith('epw:') || epwIds.has(json.use.slice(4))) ? json.use : null;
    const weather = epwIds.has(json?.weather) ? json.weather : epws.find((e) => !e.off)?.id ?? null;
    // source: the zip it came from, so opening the same zip again can find it (projectFromZip).
    const source = { kind: 'zip', handle, name: file.name, size: file.size, modified: file.lastModified };
    await Recent.create({ id, name, files, epws, weather, use, custom: json?.custom ?? null, city: json?.city ?? null, results, source });
    if (json?.state && typeof json.state === 'object') await Recent.saveState(id, json.state);
    // Its thumbnail shows in the projects list straight away.
    const pic = typeof json?.thumbnail === 'string' && byPath.get(json.thumbnail);
    if (pic) await Recent.saveThumb(id, new Blob([await bytesOf(pic)], { type: json.thumbnail.endsWith('.png') ? 'image/png' : 'image/webp' }));
    if (model) newProject();
    current = { id, name, blank: false };
    showProjectName();
    if (files.length) await showProject(id);
    else notice(`${name} has no Rhino files yet: attach one to see the model.`, false, 6000);
    renderRecent();
  } catch (e) {
    console.error(e);
    notice(`Could not open ${file?.name || 'the zip'}: ${e.message || e}`, true);
  } finally {
    hideBusy();
  }
}

// The projects menu: built once, filled each time it opens (and when the list changes while it is open).
let projectsMenu = null;
function bindProjectsMenu() {
  projectsMenu = new ToolbarMenu($('btnHome'), { label: 'Projects', below: true, onOpen: () => { filter.value = ''; queueMicrotask(renderRecent); } }); // filled once it is open
  projectsMenu.el.classList.add('projects-menu');
  projectsMenu.body.innerHTML = `
    <div class="proj-actions">
      <button class="btn small" data-act="new" title="A new, blank project">New</button>
      <button class="btn small" data-act="open" title="Open Rhino, weather or results files as a new project">Open files…</button>
      <button class="btn small" data-act="openZip" title="Open a project zip as a new project">Open zip…</button>
      <button class="btn small" data-act="saveZip" title="Save this project, with a copy of each of its files and its settings, as a zip that opens anywhere">Save as zip…</button>
    </div>
    <input type="search" class="proj-filter" placeholder="Filter projects and files" aria-label="Filter projects by name or file name">
    <div class="proj-list" role="list"></div>
    <div class="proj-foot">
      <button class="link" data-act="demo">Open the demo model</button>
      <span class="proj-foot-btns"><button class="btn icon" data-act="about" title="About and privacy" aria-label="About and privacy"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6h.01"/></svg></button>
      <button class="btn icon" data-act="settings" title="Settings" aria-label="Settings"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg></button></span>
    </div>`;
  const filter = projectsMenu.body.querySelector('.proj-filter');
  filter.addEventListener('input', renderRecent);
  const act = { new: newProject, open: pickFiles, openZip: pickZip, saveZip: saveProjectZip, demo: openDemo, settings: openSettings, about: showAbout };
  projectsMenu.body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    projectsMenu.close();
    act[b.dataset.act]();
  });
}

const PROJECT_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3 7v10l9 5 9-5V7l-9-5Zm0 2.3 6.6 3.7L12 11.7 5.4 8 12 4.3ZM5 9.7l6 3.4v6.6l-6-3.4V9.7Zm8 10v-6.6l6-3.4v6.6l-6 3.4Z"/></svg>';
const thumbUrls = []; // object URLs of the thumbnails shown, let go when the list is filled again

// The list of projects in the menu, newest first, filtered by the project's name and its files' names.
async function renderRecent() {
  if (!projectsMenu?.isOpen) return;
  const list = await Recent.list(), box = projectsMenu.body.querySelector('.proj-list');
  const q = projectsMenu.body.querySelector('.proj-filter').value.trim().toLowerCase();
  const fileNames = (r) => [...r.files.map((f) => f.name), ...(r.epws || []).map((e) => e.name), ...(r.results || []).map((x) => x.name)];
  const shown = list.filter((r) => !q || [r.name, ...fileNames(r)].some((n) => n?.toLowerCase().includes(q))).sort((a, b) => (b.opened || 0) - (a.opened || 0));
  // "today, 14:05", "yesterday, 09:30", or "2 Dec 2026, 14:05".
  const date = (t) => {
    const d = new Date(t), day = new Date(d).setHours(0, 0, 0, 0), today = new Date().setHours(0, 0, 0, 0);
    const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    const when = day === today ? 'today' : Math.round((today - day) / 864e5) === 1 ? 'yesterday' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    return `${when}, ${time}`;
  };
  box.replaceChildren();
  thumbUrls.splice(0).forEach((u) => URL.revokeObjectURL(u));
  if (!Recent.supported) { box.innerHTML = '<div class="fine">Projects are kept in Chrome and Edge only.</div>'; return; }
  if (!shown.length) { box.innerHTML = `<div class="fine">${list.length ? 'No project matches.' : 'No projects yet. Open some files to start one.'}</div>`; return; }
  for (const r of shown) {
    const row = document.createElement('div');
    row.className = 'proj-row' + (r.id === current.id ? ' current' : '');
    row.setAttribute('role', 'listitem');
    row.innerHTML = `<button class="proj-open"><span class="proj-thumb">${PROJECT_ICON}</span><span class="proj-text"><span class="proj-name"></span><span class="proj-info"></span></span></button><button class="x" aria-label="Remove from the list" title="Remove from the list">×</button>`;
    // The thumbnail of the project's view, when it has one; the cube until then.
    Recent.loadThumb(r.id).then((b) => {
      if (!(b instanceof Blob) || !row.isConnected) return;
      const img = new Image(), url = URL.createObjectURL(b);
      thumbUrls.push(url);
      img.src = url;
      img.alt = '';
      row.querySelector('.proj-thumb').replaceChildren(img);
    });
    const n = fileNames(r).length;
    row.querySelector('.proj-name').textContent = r.name;
    row.querySelector('.proj-info').textContent = [`${n} file${n === 1 ? '' : 's'}`, r.opened ? `opened ${date(r.opened)}` : ''].filter(Boolean).join(' · ');
    row.querySelector('.proj-open').title = [r.name, ...fileNames(r)].join('\n');
    // The menu stays open, so one project after another can be looked at.
    row.querySelector('.proj-open').addEventListener('click', () => openRecent(r));
    row.querySelector('.x').addEventListener('click', async () => { await Recent.remove(list.indexOf(r)); renderRecent(); });
    box.append(row);
  }
}

// Settings: a placeholder for the settings that are the viewer's own rather than a project's.
// System follows the computer's light or dark setting (the CSS media query); Light and Dark override it.
function setTheme(t) {
  state.theme = t;
  if (t === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  savePrefs();
}

function openSettings() {
  const body = document.createElement('div');
  body.innerHTML = `<p class="fine">Settings that apply to every project, kept on this computer.</p>
    <label class="field-row">Theme <select data-el="theme"><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
    <label class="fine"><input type="checkbox" data-el="dev"> Developer mode</label>
    <div class="field-row">Saved data <button class="btn small" data-el="clear">Clear saved data…</button></div>
    <p class="fine">Recent projects, and what is kept with them, are saved in this browser. If projects stop opening ("The browser did not answer…"), clearing it usually puts it right.</p>`;
  const theme = body.querySelector('[data-el="theme"]');
  theme.value = state.theme;
  theme.addEventListener('change', () => setTheme(theme.value));
  const dev = body.querySelector('[data-el="dev"]');
  dev.checked = !!state.devMode;
  dev.addEventListener('change', () => setDevMode(dev.checked));
  const d = new Dialog({ title: 'Settings', body, buttons: [{ label: 'Close', value: true, primary: true }], width: 380 });
  body.querySelector('[data-el="clear"]').addEventListener('click', () => { d.close(null); clearSavedData(); });
}

// Settings, Clear saved data: deletes what this browser keeps for the viewer, as clearing the site's
// data in the browser does (bar the browser's own permissions), and reloads the page. For when that
// storage is in a bad state and projects stop opening. Preferences go too only if asked.
async function clearSavedData() {
  const body = document.createElement('div');
  body.innerHTML = `<p>This empties this browser's list of recent projects and everything kept with them here: the links to their files, thumbnails, attached weather and results files, and their saved views and changes. Your files are not touched, and projects saved as zips can be opened again from them. The page then reloads.</p>
    <label class="fine"><input type="checkbox" data-el="prefs"> Also reset preferences (theme, render options, widget layout, dates and times) and what is kept for models opened without a project</label>`;
  const ok = await Dialog.open({ title: 'Clear saved data', body, width: 420, buttons: [{ label: 'Cancel', value: false }, { label: 'Clear and reload', value: true, primary: true, danger: true }] });
  if (!ok) return;
  const prefsToo = body.querySelector('[data-el="prefs"]').checked;
  clearingData = true;
  storePending = null;
  showBusy('Clearing saved data', 0.5);
  try {
    await Recent.clearAll();
  } catch (e) {
    clearingData = false;
    hideBusy();
    notice(`The saved data could not be cleared: ${e.message || e} Clearing the site's data in the browser does the same: the icon left of the address bar, then Cookies and site data.`, true);
    return;
  }
  if (prefsToo) try { localStorage.clear(); } catch (e) { /* storage unavailable */ }
  location.reload();
}

// About and privacy: what the viewer is, whose work it builds on, and what happens to the user's data.
// Keep the privacy part true to the code: the only requests the page makes are fetch(?model=…) at
// startup (boot) and, running from src/ only, rhino3dm's 64-bit build from vendor/ (getRhino).
function showAbout() {
  Dialog.open({ title: 'About 3DM Viewer', html: true, width: 440, body: `<p>A single-page viewer for Rhino <b>.3dm</b> models, drawn with WebGPU, with the sun and shadows, weather files, thermal comfort (UTCI) and sun exposure and results analysis tools. It runs entirely in this browser tab: the whole app, including the Rhino file reader, is in the page itself.</p>
    <p><b>Built with</b></p>
    <ul>
      <li><b>rhino3dm</b> by Robert McNeel &amp; Associates (MIT licence): reads .3dm files, compiled to WebAssembly and embedded in the page.</li>
      <li><b>esbuild</b> (MIT licence): bundles the app into one file when it is built.</li>
      <li><b>UTCI</b>: the UTCI_approx polynomial (Bröde et al. 2009), with its coefficients from the BHoM LadybugTools Toolkit; checked against ladybug-comfort.</li>
      <li><b>SolarCal</b> (Arens et al. 2015, ASHRAE 55 Appendix C) for sun and sky on a person, with the cold sky after ladybug-comfort; checked against jsthermalcomfort.</li>
    </ul>
    <p><b>Privacy</b></p>
    <ul>
      <li><b>Your files stay on your computer.</b> Rhino, weather (EPW) and results files are opened and processed here, in the browser. They are not uploaded anywhere.</li>
      <li><b>Nothing is sent to a server.</b> The app has no analytics, tracking, cookies or accounts, and makes no requests of its own once the page has loaded. The page itself is downloaded from where it is hosted like any web page; saved to your computer, it works offline.</li>
      <li>The one exception is a link with <code>?model=</code> and a web address in it: the viewer then downloads that model from that address, as asked.</li>
      <li><b>Kept in this browser.</b> Preferences (theme, render options, comfort settings and the like), widget layout and saved dates and times are kept in this browser's local storage. Projects (their names, links to their files, thumbnails, weather and results files and saved views) are kept in its IndexedDB. Neither leaves this computer; <b>Clear saved data</b> in Settings removes them, as does clearing the site's data in the browser.</li>
    </ul>` });
}

// The demo model built into the page (src/demo.js, from tools/make-demo.js): a small site in
// London with a few blocks and shades, for trying the viewer without a Rhino file.
async function openDemo() {
  showBusy('Opening the demo model', 0.02);
  await openBytes('Demo.3dm', Uint8Array.from(atob(DEMO_3DM), (c) => c.charCodeAt(0)));
}

// A project file's contents as a Blob: its own file, or its entry in the zip the project was opened from (read
// in place: nothing is unpacked). Null when the browser was not given permission to read it.
// Each step is given a time to answer (answerWithin): checking permission should be at once; asking for
// it waits for the person to answer the browser's prompt; reading may wait for a cloud drive (OneDrive) to
// fetch the file.
async function projectFileBlob(f) {
  const h = f.zip || f.handle;
  if (!h) return null;
  const ask = (p, s) => answerWithin(p, s * 1000, `The browser did not answer when asked for ${f.zip ? f.zip.name || f.name : f.name}.`);
  if ((await ask(h.queryPermission({ mode: 'read' }), 15)) !== 'granted' && (await ask(h.requestPermission({ mode: 'read' }), 120)) !== 'granted') return null;
  const file = await ask(h.getFile(), 300);
  if (!f.zip) return file;
  const e = (await Zip.entries(file)).find((x) => x.name === f.entry);
  if (!e) throw Object.assign(new Error(`${f.entry} is not in ${file.name}`), { name: 'NotFoundError' });
  return Zip.read(file, e);
}

// Opens a project: all its Rhino files, together as one model. given: a file already read, { file, fileId },
// so it is not read again. The browser asks once per session before it can read a file again.
async function showProject(projectId, given = null) {
  const project = (await Recent.list()).find((p) => p.id === projectId);
  if (!project) return;
  const files = project.files.filter((f) => !f.off && (f.handle || f.zip || (given && f.id === given.fileId)));
  try {
    // A file that cannot be found, or read, is left out: the project opens with the rest (or with none), so it
    // can be put right in Attach files.
    const sources = [], missing = [], refused = [];
    for (const f of files) {
      let blob = given && f.id === given.fileId ? given.file : null;
      if (!blob) {
        showBusy(`Reading ${f.name}`, 0.02);
        try { blob = await projectFileBlob(f); }
        catch (e) { if (e.name !== 'NotFoundError') throw e; missing.push(f); continue; }
        if (!blob) { refused.push(f); continue; }
      }
      sources.push({ key: f.id, name: f.name, bytes: new Uint8Array(await blob.arrayBuffer()), handle: f.handle ?? null, zip: f.zip ?? null, entry: f.entry ?? null });
    }
    missingFiles = new Set(missing.map((f) => f.id));
    await Recent.touch(projectId);
    // The view open now is saved, and written, before the project's saved state is read: reopening the
    // project that is open must find the view as it is, not the one saved before it.
    saveViewState();
    await flushStore();
    if (sources.length) {
      const stored = (await Recent.loadState(projectId)) || {};
      await openScene(sources, { projectId, stored });
      if (model?.projectId === projectId) { current = { id: projectId, name: project.name, blank: false }; showProjectName(); }
    } else {
      hideBusy();
      await openEmptyProject(project);
    }
    const names = (list) => list.map((f) => f.name).join(', '), many = (list) => list.length > 1;
    if (missing.length) {
      notice(`${names(missing)} could not be found. ${many(missing) ? 'They' : 'It'} may have been moved, renamed or deleted: in Attach files, remove ${many(missing) ? 'them' : 'it'}, or attach ${many(missing) ? 'them' : 'it'} again from where ${many(missing) ? 'they are' : 'it is'} now.`, true);
    }
    if (refused.length) notice(`Permission to read ${names(refused)} was not given, so ${many(refused) ? 'they are' : 'it is'} not in the view.`, true);
    if (!files.length && project.files.length) notice(`Nothing in ${project.name} is in the view. Tick a file in Attach files to show it.`, true);
  } catch (e) {
    hideBusy();
    notice(`Could not open ${project.name}: ${e.message}${e.name === 'TimeoutError' ? ` ${STUCK_BROWSER}` : ''}`, true, 0, e.name === 'TimeoutError' ? CLEAR_ACTION : null);
  }
  renderRecent();
  refreshAttached();
}

// What shows the attached files: the Attach files dialog, if open, and the count on its toolbar button: every
// file it lists (the project's Rhino files, and its weather and results files), shown when there are any.
function refreshAttached() {
  attachDialog?.refresh();
  syncAttachCount();
}
async function syncAttachCount() {
  const pid = openProjectId(), project = pid && Recent.supported ? (await Recent.list()).find((p) => p.id === pid) : null;
  const n = (project?.files.length || 0) + site.epws.length + results.length, c = $('attachCount');
  c.hidden = !n;
  c.textContent = n > 99 ? '99+' : String(n);
  $('btnResultsFiles').setAttribute('aria-label', n ? `Attach files (${n} attached)` : 'Attach files');
}

// The Rhino files of the open project that could not be found when it was opened (shown in Attach files).
let missingFiles = new Set();

// The open project's id: the model's, or that of a project open without one (see openEmptyProject); null for
// a blank project.
const openProjectId = () => model?.projectId ?? (current.blank ? null : current.id);

// A project with nothing that can be shown (its files are missing, or none is in the view) still opens,
// without a model, so its files can be put right in Attach files; its location and weather apply.
async function openEmptyProject(project) {
  newProject();
  current = { id: project.id, name: project.name, blank: false };
  showProjectName();
  await restoreLinks(project.id);
  syncResults();
  applyLocation();
}
const openRecent = (r) => showProject(r.id);

// Takes a Rhino file off the open model's project, and out of the view.
async function detachRhinoFile(fileId) {
  const projectId = openProjectId();
  await Recent.detach(projectId, fileId);
  renderRecent();
  await showProject(projectId);
}

// Makes a Rhino file of the open model active (in the view) or not, and shows the view again.
async function setRhinoFileOn(fileId, on) {
  const projectId = openProjectId();
  await Recent.setFileOn(projectId, fileId, on);
  renderRecent();
  await showProject(projectId);
}

// Makes a weather file active or not. An inactive one is not offered as a location or weather source; if it
// was the weather data source, another active one takes its place, or none.
function setEpwOn(id, on) {
  const e = site.epws.find((x) => x.id === id);
  if (!e) return;
  e.off = !on;
  if (!on) {
    if (site.epw?.id === id) site.epw = site.epws.find((x) => !x.off) ?? null;
    if (site.use === `epw:${id}`) site.use = null;
  }
  linkToModel({ epws: epwLinks(), weather: site.epw?.id ?? null, use: site.use });
  applyLocation();
  syncResults();
}

function bindUi() {
  const input = $('fileInput');
  // The plain file input is the fallback where the file picker (and so file handles) is not available.
  input.multiple = true;
  input.accept = OPEN_TYPES().join(',');
  bindProjectsMenu();
  showProjectName();
  $('btnLocation').addEventListener('click', openLocationDialog);
  $('btnWeather').addEventListener('click', openWeatherDialog);
  $('btnResultsFiles').addEventListener('click', openAttachDialog);
  $('btnMessages').addEventListener('click', openMessages);
  input.addEventListener('change', () => { const files = [...input.files]; input.value = ''; if (files.length) openEntries(files.map((file) => ({ file, handle: null }))); });

  // Only a drag that carries files shows the drop screen. Any other (text, a link, an image) can
  // still be dropped into a text box, and elsewhere is refused, so a link can't open over the model.
  const drop = $('drop'), hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  const editable = (e) => e.target instanceof Element && !!e.target.closest('input, textarea, [contenteditable]');
  let depth = 0;
  window.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); if (++depth === 1) { drop.hidden = false; drop.classList.add('over'); } });
  window.addEventListener('dragleave', (e) => { if (!hasFiles(e) || !depth) return; if (--depth === 0) { drop.classList.remove('over'); drop.hidden = true; } });
  window.addEventListener('dragover', (e) => {
    if (hasFiles(e)) e.preventDefault();
    else if (!editable(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'none'; }
  });
  // Dropped files are added to the open project; on a blank project they start it. Folders are not opened.
  window.addEventListener('drop', async (e) => {
    if (!hasFiles(e)) { if (!editable(e)) e.preventDefault(); return; }
    e.preventDefault(); depth = 0; drop.classList.remove('over');
    drop.hidden = true;
    if (refuseWhileOpening()) return;
    // The handles have to be requested before anything else is awaited.
    const files = [...e.dataTransfer.files], items = [...e.dataTransfer.items].filter((i) => i.kind === 'file');
    const asked = Recent.supported ? items.map((i) => i.getAsFileSystemHandle?.()) : [];
    const handles = await Promise.all(asked.map((p) => Promise.resolve(p).catch(() => null)));
    // A folder is left out: its files are what to drop (or open with Open files).
    const dirs = handles.filter((h) => h?.kind === 'directory');
    if (dirs.length) notice(`Folders can't be opened (${dirs.map((d) => d.name).join(', ')}): drop the files in ${dirs.length > 1 ? 'them' : 'it'} instead, or use Open files.`, true);
    let entries = files.map((file, i) => ({ file, handle: handles[i]?.kind === 'file' ? handles[i] : null })).filter((_, i) => handles[i]?.kind !== 'directory');
    if (!entries.length) return;
    // A project zip dropped on its own opens as a new project; dropped with other files (or other zips), it is left out.
    const zips = entries.filter(({ file }) => /\.zip$/i.test(file.name));
    if (zips.length === 1 && entries.length === 1) { await openZip(zips[0].handle, zips[0].file); return; }
    // Said once the other files are open, as opening a model clears the notices before it.
    const leftOut = () => { if (zips.length) notice(`Left out ${zips.map((z) => z.file.name).join(', ')}: a project zip is opened on its own (drop it by itself, or use Open zip).`, true); };
    entries = entries.filter(({ file }) => !/\.zip$/i.test(file.name));
    if (!entries.length) { leftOut(); return; }
    if (!openProjectId()) { await openEntries(entries); leftOut(); return; }
    const rhino = entries.filter(({ file }) => /\.3dm$/i.test(file.name));
    if (rhino.length) await attachRhinoFiles(rhino);
    for (const { file, handle } of entries) if (!rhino.some((r) => r.file === file)) await openFile(file, handle);
    leftOut();
  });

  bindCameraMenu();
  bindModeMenu();
  bindResultsMenu();
  bindStreamlinesPanel();
  bindMapPanel();
  document.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', () => toggle(b.dataset.toggle)));
  document.querySelectorAll('[data-act="extents"]').forEach((b) => b.addEventListener('click', zoomExtents));
  document.querySelectorAll('[data-act="help"]').forEach((b) => b.addEventListener('click', toggleHelp));
  document.querySelector('[data-act="date"]').addEventListener('click', toggleDatePanel);
  bindDropWidgets();
  bindTopBarFit();
  document.querySelector('[data-act="time"]').addEventListener('click', toggleTimePanel);
  bindCompass();
  $('layersClose').addEventListener('click', () => state.layers && toggle('layers'));
  $('layersHelp').addEventListener('click', showLayersHelp);
  bindLayerMenu();
  layerRows.bind($('layerTree'));
  bindBlocksPanel();
  bindSideResize();
  Widgets.init({ showMenu });
  renderRecent();
  $('btnUndo').addEventListener('click', () => stepHistory(false));
  $('btnRedo').addEventListener('click', () => stepHistory(true));
  bindMaterialDialog();
  bindInspector();
  bindFileDialog();
  bindDateWeather();
  // Each widget's title carries its toolbar button's icon.
  for (const [btn, panel] of [['#weatherQuick', 'weatherPanel'], ['[data-act="comfort"]', 'comfortPanel'],
    ['#lightsQuick', 'lightsPanel'], ['[data-toggle="layers"]', 'layersPanel'], ['[data-toggle="blocks"]', 'blocksPanel'], ['#btnResults', 'streamlinesPanel'], ['#btnResults', 'mapPanel']]) {
    const title = $(panel).querySelector('.panel-head > span');
    title.classList.add('panel-title');
    title.prepend(document.querySelector(`${btn} svg`).cloneNode(true));
  }
  bindLightsPanel();
  bindComfortPanel();
  bindExposurePanel();
  measureTool.bind();
  selectionTool.bind();
  windTool.bind();
  bindSkyViewPanel();
  bindMrtPanel();
  bindPersonPanel();
  bindHover();
  window.addEventListener('keydown', onKey);
  const setShift = (on) => { if (shiftDown !== on) { shiftDown = on; syncWalkPanel(); if (measureTool.state.picking) redraw(); } };
  window.addEventListener('keydown', (e) => { if (e.key === 'Shift') setShift(true); });
  window.addEventListener('keyup', (e) => { if (e.key === 'Shift') setShift(false); walker.key(e, false); driver.key(e, false); });
  window.addEventListener('blur', () => { setShift(false); walker.blur(); driver.blur(); });
  bindWalkPanel();
  bindDrivePanel();
  bindPointer();
  bindWidgetKeys();
  window.addEventListener('pagehide', saveViewState);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveViewState(); });
  syncToolbar();
}

function showBusy(text, frac) {
  $('busy').hidden = false;
  $('busyText').textContent = text;
  $('busyBar').style.width = Math.round(frac * 100) + '%';
}
function hideBusy() { $('busy').hidden = true; }

// timeout: remove after this many ms (brief, informational notices); others, warnings and errors
// included, go after NOTICE_MS. The countdown restarts while the pointer is over the notice.
// action: { label, run } adds a link that runs it and dismisses the notice.
const NOTICE_MS = 10000;
// error: true for an error, 'info' for news that needs no action.
// What to do when the browser stops answering for this site (see answerWithin in recent.js).
const STUCK_BROWSER = "If this keeps happening, what this browser keeps for the viewer may be in a bad state: Clear saved data (in Settings, or the button here) usually puts it right. That empties this browser's list of recent projects; your files are not touched. Projects saved as zips can be opened again from them.";
const CLEAR_ACTION = { label: 'Clear saved data…', run: () => clearSavedData() };

// The browser's storage failing (recent.js): said once, as every list and save after it fails too.
let storageTroubleSaid = false;
Recent.onTrouble = (e) => {
  console.error(e);
  if (storageTroubleSaid) return;
  storageTroubleSaid = true;
  notice(`Recent projects and their settings can't be read or saved: ${e.message || e} ${STUCK_BROWSER}`, true, 0, CLEAR_ACTION);
};

function notice(text, error = false, timeout = 0, action = null) {
  const n = document.createElement('div');
  const kind = (error === 'info' ? ' info' : error ? ' error' : '') + (timeout ? ' brief' : '');
  n.className = 'notice' + kind;
  const message = saveMessage({ text, kind, action, time: new Date(), toast: n });
  if (timeout) $('notices').querySelectorAll('.notice.brief').forEach((b) => b.remove()); // one at a time
  let timer = 0;
  const arm = () => { clearTimeout(timer); timer = setTimeout(() => n.remove(), timeout || NOTICE_MS); };
  n.onmouseenter = () => clearTimeout(timer);
  n.onmouseleave = arm;
  arm();
  n.textContent = text;
  if (action) {
    const a = document.createElement('button');
    a.className = 'link'; a.textContent = action.label;
    a.onclick = () => { dismissMessage(message); action.run(); };
    n.append(' ', a);
  }
  const x = document.createElement('button');
  x.className = 'x'; x.textContent = '×'; x.setAttribute('aria-label', 'Dismiss');
  x.onclick = () => n.remove();
  n.appendChild(x);
  $('notices').appendChild(n);
  return n;
}
function clearNotices() {
  $('notices').innerHTML = '';
  messages.length = 0;
  syncMessages();
}

// The bell's window keeps every notice about the open model, after it has left the screen, until
// it is dismissed there or another model loads. A notice repeated moves to the top instead of
// appearing twice. The bell shows only while there are messages (its window, if open, stays).
const messages = []; // oldest first
let messagesDialog = null;

function saveMessage(message) {
  const same = messages.find((m) => m.text === message.text);
  if (same) dismissMessage(same);
  messages.push(message);
  syncMessages();
  return message;
}

function dismissMessage(message) {
  const i = messages.indexOf(message);
  if (i >= 0) messages.splice(i, 1);
  message.toast.remove();
  syncMessages();
}

function syncMessages() {
  const n = messages.length;
  $('btnMessages').hidden = !n && !messagesDialog;
  $('msgCount').hidden = !n;
  $('msgCount').textContent = n > 99 ? '99+' : n;
  $('btnMessages').title = !n ? 'No messages' : n === 1 ? '1 message' : `${n} messages`;
  if (messagesDialog) renderMessages();
}

function renderMessages() {
  const d = messagesDialog, close = d.box.querySelector('.dlg-actions .primary');
  d.box.querySelector('.dlg-actions .btn').hidden = !messages.length; // Dismiss all
  if (!messages.length) {
    const none = document.createElement('p');
    none.textContent = 'No messages.';
    d.body.replaceChildren(none);
  } else {
    const list = document.createElement('div');
    list.className = 'msg-list';
    messages.slice().reverse().forEach((m, i) => {
      const row = document.createElement('div');
      row.className = 'notice' + m.kind;
      const time = document.createElement('span');
      time.className = 'msg-time';
      time.textContent = m.time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      row.append(time, m.text);
      if (m.action) {
        const a = document.createElement('button');
        a.className = 'link'; a.textContent = m.action.label;
        a.onclick = () => { d.close(null); dismissMessage(m); m.action.run(); };
        row.append(' ', a);
      }
      const x = document.createElement('button');
      x.className = 'x'; x.textContent = '×'; x.setAttribute('aria-label', 'Dismiss');
      x.onclick = () => { dismissMessage(m); d.body.querySelectorAll('.x')[i]?.focus(); };
      row.append(x);
      list.append(row);
    });
    d.body.replaceChildren(list);
  }
  if (!d.box.contains(document.activeElement)) close.focus();
}

function openMessages() {
  if (messagesDialog) return;
  messagesDialog = new Dialog({ title: 'Messages', width: 440, buttons: [{ label: 'Dismiss all', value: 'all' }, { label: 'Close', value: true, primary: true }] });
  renderMessages();
  messagesDialog.result.then((v) => {
    messagesDialog = null;
    if (v === 'all') messages.slice().forEach(dismissMessage);
    syncMessages();
  });
}

function fatal(title, text) {
  $('drop').hidden = true;
  $('fatal').hidden = false;
  $('fatalTitle').textContent = title;
  $('fatalText').textContent = text;
}

boot();

