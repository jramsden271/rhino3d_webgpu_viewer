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
//   kind: 'solid'; 'vegetation' and 'water' keep near the air temperature, as they evaporate;
//         'glazing' lets sunlight through
//   source: keys of ENERGY_SOURCES
//
// The values are typical ones, each from a published range, not those of any one product: surfaces
// vary with colour, age, wetness and dirt (new asphalt reflects 5% of sunlight, aged 10-20%).

export const ENERGY_SOURCES = {
  iso: 'ISO 10456:2007, design thermal values (conductivity, density, specific heat)',
  cibse: 'CIBSE Guide A, Environmental design: thermal properties of building materials',
  oke: 'Oke, Boundary Layer Climates (2nd edn, 1987): albedo and emissivity of natural and urban surfaces',
  lbnl: 'Lawrence Berkeley National Laboratory Heat Island Group: solar reflectance of pavements and roofs',
  akbari: 'Akbari and Konopacki (1998): emissivity of roofing, metal and coatings',
  trees: 'Measured transmissivity of urban tree crowns (summer, deciduous 5-15%; e.g. Konarska et al. 2014, Gothenburg)',
  glass: 'Typical single glazing (6 mm): clear, body-tinted and reflective-coated',
};

export const ENERGY_GROUPS = ['Ground and paving', 'Vegetation and water', 'Masonry and concrete', 'Render and stone', 'Metal and glass', 'Roofing', 'Timber'];

// One material; most are solid and let no light through.
const m = (id, name, group, [conductivity, density, specificHeat, thickness], [solarReflectance, thermalEmissivity, solarTransmittance = 0], kind, source) =>
  ({ id, name, group, conductivity, density, specificHeat, thickness, solarReflectance, solarTransmittance, thermalEmissivity, kind, source });
const G = ENERGY_GROUPS;

export const ENERGY_MATERIALS = [
  m('asphalt-new', 'Asphalt, new', G[0], [0.7, 2100, 1000, 0.1], [0.05, 0.95], 'solid', ['iso', 'lbnl']),
  m('asphalt-aged', 'Asphalt, aged', G[0], [0.7, 2100, 1000, 0.1], [0.12, 0.95], 'solid', ['iso', 'lbnl']),
  m('concrete-paving', 'Concrete paving', G[0], [2.0, 2300, 1000, 0.1], [0.3, 0.9], 'solid', ['iso', 'lbnl']),
  m('stone-paving-light', 'Stone paving, light', G[0], [1.7, 2200, 1000, 0.08], [0.4, 0.92], 'solid', ['iso', 'oke']),
  m('granite-paving', 'Granite paving', G[0], [2.8, 2600, 1000, 0.08], [0.25, 0.9], 'solid', ['iso', 'oke']),
  m('brick-paving', 'Clay brick paving', G[0], [1.0, 2000, 1000, 0.065], [0.3, 0.9], 'solid', ['iso', 'oke']),
  m('gravel', 'Gravel', G[0], [2.0, 1800, 1000, 0.15], [0.25, 0.92], 'solid', ['iso', 'oke']),
  m('sand-dry', 'Sand, dry', G[0], [0.3, 1600, 800, 0.2], [0.4, 0.9], 'solid', ['cibse', 'oke']),
  m('soil-dry', 'Soil, dry', G[0], [0.5, 1500, 900, 0.2], [0.25, 0.92], 'solid', ['cibse', 'oke']),
  m('soil-moist', 'Soil, moist', G[0], [1.5, 1800, 1500, 0.2], [0.12, 0.95], 'solid', ['iso', 'oke']),
  m('rubber-surface', 'Rubber play surface', G[0], [0.17, 1200, 1400, 0.04], [0.08, 0.92], 'solid', ['iso', 'oke']),
  m('timber-decking', 'Timber decking', G[0], [0.18, 700, 1600, 0.03], [0.3, 0.9], 'solid', ['iso', 'oke']),

  m('grass', 'Grass', G[1], [1.0, 1500, 1500, 0.1], [0.22, 0.96], 'vegetation', ['cibse', 'oke']),
  m('grass-dry', 'Grass, dry', G[1], [0.5, 1400, 1100, 0.1], [0.28, 0.94], 'solid', ['cibse', 'oke']),
  m('tree-canopy', 'Tree canopy, deciduous', G[1], [0.5, 900, 3500, 0.001], [0.18, 0.97, 0.1], 'vegetation', ['oke', 'trees']),
  m('tree-canopy-conifer', 'Tree canopy, coniferous', G[1], [0.5, 900, 3500, 0.001], [0.1, 0.98, 0.05], 'vegetation', ['oke', 'trees']),
  m('green-roof', 'Green roof, sedum', G[1], [0.5, 1200, 1500, 0.1], [0.2, 0.95], 'vegetation', ['cibse', 'oke']),
  m('water', 'Water', G[1], [0.6, 1000, 4190, 1.0], [0.06, 0.96], 'water', ['iso', 'oke']),

  m('concrete-unfinished', 'Concrete, unfinished', G[2], [2.0, 2400, 1000, 0.2], [0.3, 0.9], 'solid', ['iso', 'lbnl']),
  m('concrete-white', 'Concrete, white precast', G[2], [2.0, 2400, 1000, 0.1], [0.55, 0.9], 'solid', ['iso', 'lbnl']),
  m('concrete-block', 'Concrete block', G[2], [1.15, 1800, 1000, 0.1], [0.3, 0.9], 'solid', ['iso', 'oke']),
  m('brick-red', 'Brick, red', G[2], [0.77, 1700, 1000, 0.1], [0.3, 0.9], 'solid', ['iso', 'oke']),
  m('brick-buff', 'Brick, buff', G[2], [0.77, 1700, 1000, 0.1], [0.45, 0.9], 'solid', ['iso', 'oke']),

  m('render-white', 'Render, white', G[3], [0.8, 1600, 1000, 0.02], [0.75, 0.9], 'solid', ['iso', 'oke']),
  m('render-coloured', 'Render, coloured', G[3], [0.8, 1600, 1000, 0.02], [0.4, 0.9], 'solid', ['iso', 'oke']),
  m('limestone', 'Limestone', G[3], [1.7, 2200, 1000, 0.05], [0.45, 0.92], 'solid', ['iso', 'oke']),
  m('sandstone', 'Sandstone', G[3], [2.3, 2600, 1000, 0.05], [0.35, 0.92], 'solid', ['iso', 'oke']),
  m('granite-cladding', 'Granite, dark', G[3], [2.8, 2600, 1000, 0.03], [0.2, 0.9], 'solid', ['iso', 'oke']),

  m('metal-light', 'Metal cladding, light paint', G[4], [50, 7800, 450, 0.001], [0.6, 0.88], 'solid', ['iso', 'akbari']),
  m('metal-dark', 'Metal cladding, dark paint', G[4], [50, 7800, 450, 0.001], [0.15, 0.9], 'solid', ['iso', 'akbari']),
  m('aluminium-bare', 'Aluminium, bare', G[4], [160, 2700, 880, 0.002], [0.75, 0.1], 'solid', ['iso', 'akbari']),
  m('steel-galvanised', 'Steel, galvanised', G[4], [50, 7800, 450, 0.001], [0.6, 0.25], 'solid', ['iso', 'akbari']),
  m('glass-clear', 'Glass, clear', G[4], [1.0, 2500, 750, 0.006], [0.08, 0.84, 0.77], 'glazing', ['iso', 'glass']),
  m('glass-tinted', 'Glass, tinted', G[4], [1.0, 2500, 750, 0.006], [0.06, 0.84, 0.45], 'glazing', ['iso', 'glass']),
  m('glass-reflective', 'Glass, reflective', G[4], [1.0, 2500, 750, 0.006], [0.3, 0.84, 0.2], 'glazing', ['iso', 'glass']),

  m('roof-membrane-dark', 'Roof membrane, dark', G[5], [0.23, 1100, 1000, 0.01], [0.08, 0.9], 'solid', ['iso', 'lbnl']),
  m('roof-membrane-white', 'Roof membrane, white (cool roof)', G[5], [0.23, 1100, 1000, 0.01], [0.7, 0.9], 'solid', ['iso', 'lbnl']),
  m('clay-tiles', 'Clay roof tiles', G[5], [1.0, 2000, 800, 0.015], [0.25, 0.9], 'solid', ['iso', 'oke']),
  m('slate', 'Slate', G[5], [2.2, 2700, 1000, 0.01], [0.1, 0.9], 'solid', ['iso', 'oke']),

  m('timber-cladding', 'Timber cladding', G[6], [0.13, 500, 1600, 0.02], [0.35, 0.9], 'solid', ['iso', 'oke']),
];

// The fallback, for a layer whose magic material (if any) has no energy material of its own.
export const ENERGY_DEFAULT = 'concrete-unfinished';

// Each magic material's own energy material (materials.js ids): Water, Glass, Vegetation, Grass,
// Road, Paving, Ground, Concrete, Red masonry, Whitewashed concrete.
export const MAGIC_ENERGY = { 1: 'water', 2: 'glass-clear', 3: 'tree-canopy', 4: 'grass', 5: 'asphalt-aged', 6: 'concrete-paving', 7: 'soil-dry', 8: 'concrete-unfinished', 9: 'brick-red', 10: 'render-white' };

const BY_ID = new Map(ENERGY_MATERIALS.map((x) => [x.id, x]));
// A material by its id; the default for one not in the library.
export const energyMaterial = (id) => BY_ID.get(id) || BY_ID.get(ENERGY_DEFAULT);
export const isEnergyMaterial = (id) => BY_ID.has(id);
