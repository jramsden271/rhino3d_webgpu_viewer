// Energy materials: what surfaces are made of, for how they take up and give off heat and light out
// of doors (the radiant temperature, reflected light and, later, how surfaces warm and cool). A Rhino
// model does not say, so each layer has an Energy material: Auto (the default) takes one from the
// layer's magic material (MAGIC_ENERGY), else the default, unfinished concrete; or one is chosen
// from this library.
//
// Each material:
//   id, name, group
//   conductivity (W/mK), density (kg/m³), specificHeat (J/kgK): how it conducts and stores heat
//   thickness (m): a typical depth or layer, for heat storage later
//   solarReflectance: the share of sunlight it reflects (its albedo), 0-1
//   solarTransmittance: the share it lets through (glass, tree canopies), 0-1; else 0
//   thermalEmissivity: how well it gives off (and takes up) long-wave radiation, 0-1
//   kind: 'solid'; 'vegetation'; 'water' (stirred, so all its depth stores heat); 'glazing' lets
//         sunlight through
//   evaporative: the share of the sunlight it takes up that goes into evaporating water (plants
//     transpiring, wet ground, open water), not into warming it, 0-1; 0 for dry surfaces
//   source: keys of ENERGY_SOURCES
//   render: how it looks in the Rendered view, { rgb (sRGB 0-1), gloss (0-1), opacity (0-1) }. The
//     defaults of the magic materials keep the colours those have always had; a magic material's
//     effect (tree-to-tree variation, water, glass) varies around this colour.
//
// The values are typical ones, each from a published range, not those of any one product: surfaces
// vary with colour, age, wetness and dirt (new asphalt reflects 5% of sunlight, aged 10-20%).

export const ENERGY_SOURCES = {
  iso: 'ISO 10456:2007, design thermal values (conductivity, density, specific heat)',
  cibse: 'CIBSE Guide A, Environmental design: thermal properties of building materials',
  oke: 'Oke, Boundary Layer Climates (2nd edn, 1987): albedo and emissivity of natural and urban surfaces',
  lbnl: 'Lawrence Berkeley National Laboratory Heat Island Group: solar reflectance of pavements and roofs',
  akbari: 'Akbari and Konopacki (1998): emissivity of roofing, metal and coatings',
  trees: 'Konarska et al. (2014), Gothenburg: direct sun through single tree crowns; deciduous 1.3-5.3% in leaf (3% on average) and 40-52% bare (49%), black pine 5.1%',
  bare: 'Assumed: bark and twigs reflect about a fifth of the sun on them, over the half of the crown that is not gaps',
  glass: 'Typical single glazing (6 mm): clear, body-tinted and reflective-coated',
  bowen: 'Measured daytime Bowen ratios (sensible to latent heat): irrigated grass about 0.2-0.5, tree crowns 0.3-1, open water 0.1-0.3 (e.g. Grimmond and Oke; Oke, Boundary Layer Climates)',
};

export const ENERGY_GROUPS = ['Ground and paving', 'Vegetation and water', 'Masonry and concrete', 'Render and stone', 'Metal and glass', 'Roofing', 'Timber'];

// One material; most are solid, let no light through, and look matte and opaque.
const m = (id, name, group, [conductivity, density, specificHeat, thickness], [solarReflectance, thermalEmissivity, solarTransmittance = 0], kind, source, [rgb, gloss = 0, opacity = 1]) =>
  ({ id, name, group, conductivity, density, specificHeat, thickness, solarReflectance, solarTransmittance, thermalEmissivity, kind, source, render: { rgb, gloss, opacity } });
const G = ENERGY_GROUPS;
// The evaporative share of those that evaporate (from typical daytime Bowen ratios β, as 1 / (1 + β),
// taken down a little for the sunlight that goes into the ground or water); the rest are dry.
const EVAPORATIVE = { grass: 0.6, 'tree-canopy': 0.6, 'tree-canopy-conifer': 0.55, 'green-roof': 0.4, water: 0.5, 'soil-moist': 0.3 };

export const ENERGY_MATERIALS = [
  m('asphalt-new', 'Asphalt, new', G[0], [0.7, 2100, 1000, 0.1], [0.05, 0.95], 'solid', ['iso', 'lbnl'], [[0.16, 0.16, 0.17]]),
  m('asphalt-aged', 'Asphalt, aged', G[0], [0.7, 2100, 1000, 0.1], [0.12, 0.95], 'solid', ['iso', 'lbnl'], [[0.36, 0.36, 0.37]]),
  m('concrete-paving', 'Concrete paving', G[0], [2.0, 2300, 1000, 0.1], [0.3, 0.9], 'solid', ['iso', 'lbnl'], [[0.74, 0.72, 0.68]]),
  m('stone-paving-light', 'Stone paving, light', G[0], [1.7, 2200, 1000, 0.08], [0.4, 0.92], 'solid', ['iso', 'oke'], [[0.78, 0.76, 0.72]]),
  m('granite-paving', 'Granite paving', G[0], [2.8, 2600, 1000, 0.08], [0.25, 0.9], 'solid', ['iso', 'oke'], [[0.52, 0.52, 0.53]]),
  m('brick-paving', 'Clay brick paving', G[0], [1.0, 2000, 1000, 0.065], [0.3, 0.9], 'solid', ['iso', 'oke'], [[0.62, 0.36, 0.28]]),
  m('gravel', 'Gravel', G[0], [2.0, 1800, 1000, 0.15], [0.25, 0.92], 'solid', ['iso', 'oke'], [[0.62, 0.6, 0.56]]),
  m('sand-dry', 'Sand, dry', G[0], [0.3, 1600, 800, 0.2], [0.4, 0.9], 'solid', ['cibse', 'oke'], [[0.84, 0.78, 0.64]]),
  m('soil-dry', 'Soil, dry', G[0], [0.5, 1500, 900, 0.2], [0.25, 0.92], 'solid', ['cibse', 'oke'], [[0.75, 0.735, 0.67]]),
  m('soil-moist', 'Soil, moist', G[0], [1.5, 1800, 1500, 0.2], [0.12, 0.95], 'solid', ['iso', 'oke'], [[0.36, 0.29, 0.22]]),
  m('rubber-surface', 'Rubber play surface', G[0], [0.17, 1200, 1400, 0.04], [0.08, 0.92], 'solid', ['iso', 'oke'], [[0.25, 0.3, 0.27]]),
  m('timber-decking', 'Timber decking', G[0], [0.18, 700, 1600, 0.03], [0.3, 0.9], 'solid', ['iso', 'oke'], [[0.58, 0.45, 0.32]]),

  m('grass', 'Grass', G[1], [1.0, 1500, 1500, 0.1], [0.22, 0.96], 'vegetation', ['cibse', 'oke'], [[0.485, 0.54, 0.34]]),
  m('grass-dry', 'Grass, dry', G[1], [0.5, 1400, 1100, 0.1], [0.28, 0.94], 'solid', ['cibse', 'oke'], [[0.66, 0.62, 0.42]]),
  m('tree-canopy', 'Tree canopy, deciduous', G[1], [0.5, 900, 3500, 0.001], [0.18, 0.97, 0.03], 'vegetation', ['oke', 'trees'], [[0.3, 0.38, 0.23]]),
  // In winter, chosen by hand: nothing here goes by the date.
  m('tree-canopy-bare', 'Tree canopy, bare', G[1], [0.2, 700, 1600, 0.005], [0.1, 0.95, 0.49], 'vegetation', ['oke', 'trees', 'bare'], [[0.42, 0.37, 0.31]]),
  m('tree-canopy-conifer', 'Tree canopy, coniferous', G[1], [0.5, 900, 3500, 0.001], [0.1, 0.98, 0.05], 'vegetation', ['oke', 'trees'], [[0.2, 0.3, 0.2]]),
  m('green-roof', 'Green roof, sedum', G[1], [0.5, 1200, 1500, 0.1], [0.2, 0.95], 'vegetation', ['cibse', 'oke'], [[0.45, 0.5, 0.3]]),
  m('water', 'Water', G[1], [0.6, 1000, 4190, 1.0], [0.06, 0.96], 'water', ['iso', 'oke'], [[0.218, 0.326, 0.343], 0.6]),

  m('concrete-unfinished', 'Concrete, unfinished', G[2], [2.0, 2400, 1000, 0.2], [0.3, 0.9], 'solid', ['iso', 'lbnl'], [[0.64, 0.63, 0.6]]),
  m('concrete-white', 'Concrete, white precast', G[2], [2.0, 2400, 1000, 0.1], [0.55, 0.9], 'solid', ['iso', 'lbnl'], [[0.86, 0.85, 0.82]]),
  m('concrete-block', 'Concrete block', G[2], [1.15, 1800, 1000, 0.1], [0.3, 0.9], 'solid', ['iso', 'oke'], [[0.66, 0.65, 0.62]]),
  m('brick-red', 'Brick, red', G[2], [0.77, 1700, 1000, 0.1], [0.3, 0.9], 'solid', ['iso', 'oke'], [[0.56, 0.29, 0.21]]),
  m('brick-buff', 'Brick, buff', G[2], [0.77, 1700, 1000, 0.1], [0.45, 0.9], 'solid', ['iso', 'oke'], [[0.78, 0.68, 0.52]]),

  m('render-white', 'Render, white', G[3], [0.8, 1600, 1000, 0.02], [0.75, 0.9], 'solid', ['iso', 'oke'], [[0.9, 0.89, 0.86]]),
  m('render-coloured', 'Render, coloured', G[3], [0.8, 1600, 1000, 0.02], [0.4, 0.9], 'solid', ['iso', 'oke'], [[0.8, 0.66, 0.52]]),
  m('limestone', 'Limestone', G[3], [1.7, 2200, 1000, 0.05], [0.45, 0.92], 'solid', ['iso', 'oke'], [[0.86, 0.82, 0.72]]),
  m('sandstone', 'Sandstone', G[3], [2.3, 2600, 1000, 0.05], [0.35, 0.92], 'solid', ['iso', 'oke'], [[0.78, 0.66, 0.5]]),
  m('granite-cladding', 'Granite, dark', G[3], [2.8, 2600, 1000, 0.03], [0.2, 0.9], 'solid', ['iso', 'oke'], [[0.3, 0.3, 0.32], 0.2]),

  m('metal-light', 'Metal cladding, light paint', G[4], [50, 7800, 450, 0.001], [0.6, 0.88], 'solid', ['iso', 'akbari'], [[0.82, 0.83, 0.84], 0.4]),
  m('metal-dark', 'Metal cladding, dark paint', G[4], [50, 7800, 450, 0.001], [0.15, 0.9], 'solid', ['iso', 'akbari'], [[0.22, 0.23, 0.25], 0.4]),
  m('aluminium-bare', 'Aluminium, bare', G[4], [160, 2700, 880, 0.002], [0.75, 0.1], 'solid', ['iso', 'akbari'], [[0.78, 0.79, 0.8], 0.7]),
  m('steel-galvanised', 'Steel, galvanised', G[4], [50, 7800, 450, 0.001], [0.6, 0.25], 'solid', ['iso', 'akbari'], [[0.66, 0.68, 0.7], 0.5]),
  m('glass-clear', 'Glass, clear', G[4], [1.0, 2500, 750, 0.006], [0.08, 0.84, 0.77], 'glazing', ['iso', 'glass'], [[0.32, 0.38, 0.43], 0.9, 0.3]),
  m('glass-tinted', 'Glass, tinted', G[4], [1.0, 2500, 750, 0.006], [0.06, 0.84, 0.45], 'glazing', ['iso', 'glass'], [[0.25, 0.32, 0.33], 0.9, 0.45]),
  m('glass-reflective', 'Glass, reflective', G[4], [1.0, 2500, 750, 0.006], [0.3, 0.84, 0.2], 'glazing', ['iso', 'glass'], [[0.4, 0.46, 0.52], 0.9, 0.8]),

  m('roof-membrane-dark', 'Roof membrane, dark', G[5], [0.23, 1100, 1000, 0.01], [0.08, 0.9], 'solid', ['iso', 'lbnl'], [[0.16, 0.16, 0.17], 0.1]),
  m('roof-membrane-white', 'Roof membrane, white (cool roof)', G[5], [0.23, 1100, 1000, 0.01], [0.7, 0.9], 'solid', ['iso', 'lbnl'], [[0.92, 0.92, 0.91], 0.1]),
  m('clay-tiles', 'Clay roof tiles', G[5], [1.0, 2000, 800, 0.015], [0.25, 0.9], 'solid', ['iso', 'oke'], [[0.66, 0.36, 0.26], 0.1]),
  m('slate', 'Slate', G[5], [2.2, 2700, 1000, 0.01], [0.1, 0.9], 'solid', ['iso', 'oke'], [[0.27, 0.29, 0.32], 0.2]),

  m('timber-cladding', 'Timber cladding', G[6], [0.13, 500, 1600, 0.02], [0.35, 0.9], 'solid', ['iso', 'oke'], [[0.62, 0.48, 0.34]]),
].map((x) => ({ ...x, evaporative: EVAPORATIVE[x.id] || 0, source: EVAPORATIVE[x.id] ? [...x.source, 'bowen'] : x.source }));

// The fallback, for a layer whose magic material (if any) has no energy material of its own.
export const ENERGY_DEFAULT = 'concrete-unfinished';

// Each magic material's own energy material (materials.js ids): Water, Glass, Vegetation, Grass,
// Road, Paving, Ground, Concrete, Red masonry, Whitewashed concrete.
export const MAGIC_ENERGY = { 1: 'water', 2: 'glass-clear', 3: 'tree-canopy', 4: 'grass', 5: 'asphalt-aged', 6: 'concrete-paving', 7: 'soil-dry', 8: 'concrete-unfinished', 9: 'brick-red', 10: 'render-white' };

// The layer user text that carries a layer's energy material in a .3dm (written by this viewer's
// copies of a model, read back as the layer's own).
export const ENERGY_USER_TEXT = 'EnergyMaterial';

const BY_ID = new Map(ENERGY_MATERIALS.map((x) => [x.id, x]));
// A material by its id; the default for one not in the library.
export const energyMaterial = (id) => BY_ID.get(id) || BY_ID.get(ENERGY_DEFAULT);
export const isEnergyMaterial = (id) => BY_ID.has(id);
