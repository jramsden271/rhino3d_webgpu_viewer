// Magic materials: looks that a plain colour cannot give (animated water, glass reflecting the
// sky, foliage that varies from tree to tree). Each layer has one: Always off, Auto (the default)
// or a chosen type. Auto matches the layer's own name, then its parent layers' names, then the
// name of its render material, against the keyword lists below; the first rule that matches wins,
// so order matters. Edit the keyword lists to suit your own layer conventions.
//
// A keyword matches at the start of a word: "water" matches "Terrain Water" and "WaterBody";
// "tree" matches "Trees" but not "Street". A trailing $ means whole word only ("sea$" does not
// match "seating").
//
// A magic material is an effect only: its colour comes from the layer's energy material (its own
// default one, MAGIC_ENERGY in energymaterials.js, unless another is chosen), else the layer's
// colour set in the viewer. The look varies around that colour (from object to object for
// vegetation, across the surface for grass, road, paving and ground), so any colour keeps the
// variation. tones: the darkest and lightest variation as factors of the base colour, for the
// two-tone layer swatch (the shader in renderer.js uses the same).

export const MATERIAL_RULES = [
  { id: 1, name: 'Water', keywords: ['water', 'river', 'canal', 'lake$', 'lakes$', 'pond', 'sea$', 'stream$', 'streams$', 'reservoir', 'harbour', 'harbor', 'lagoon'] },
  { id: 2, name: 'Glass', keywords: ['glass', 'glazing', 'glazed', 'curtain wall', 'curtainwall', 'window'] },
  { id: 3, name: 'Vegetation', tones: [[0.8, 0.868, 0.87], [1.2, 1.132, 1.13]], keywords: ['tree', 'vegetation', 'veg$', 'planting', 'foliage', 'hedge', 'shrub', 'bush', 'woodland', 'forest'] },
  { id: 4, name: 'Grass', tones: [[0.928, 0.963, 0.941], [1.072, 1.037, 1.059]], keywords: ['grass', 'lawn', 'turf', 'meadow', 'green space', 'greenspace', 'soft landscap', 'softscape', 'pitch$'] },
  { id: 5, name: 'Road', tones: [[0.94, 0.94, 0.94], [1.06, 1.06, 1.06]], keywords: ['road', 'carriageway', 'asphalt', 'tarmac', 'highway', 'motorway', 'parking', 'car park', 'rail$', 'railway'] },
  { id: 6, name: 'Paving', tones: [[0.95, 0.95, 0.95], [1.03, 1.03, 1.03]], keywords: ['pavement', 'paving', 'footway', 'footpath', 'sidewalk', 'walk$', 'walkway', 'public realm', 'hard landscap', 'hardscape', 'plaza', 'pedestrian'] },
  { id: 7, name: 'Ground', tones: [[0.96, 0.966, 0.955], [1.04, 1.034, 1.045]], keywords: ['terrain', 'land$', 'soil', 'ground', 'topo'] },
  // Before Concrete, so "white concrete" is whitewashed.
  { id: 10, name: 'Whitewashed concrete', tones: [[0.93, 0.93, 0.92], [1.03, 1.03, 1.03]], keywords: ['whitewash', 'limewash', 'white concrete', 'white render', 'white wash'] },
  { id: 8, name: 'Concrete', tones: [[0.88, 0.88, 0.88], [1.1, 1.1, 1.1]], keywords: ['concrete', 'precast', 'pre-cast', 'in situ', 'insitu', 'cast in place', 'cement'] },
  { id: 9, name: 'Red masonry', tones: [[0.8, 0.78, 0.78], [1.15, 1.18, 1.2]], keywords: ['brick', 'masonry', 'red masonry'] },
];

export const MAT_WATER = 1, MAT_GLASS = 2, MAT_VEGETATION = 3;
export const SPECIAL = Object.fromEntries(MATERIAL_RULES.map((r) => [r.id, r]));

const ruleRegexes = MATERIAL_RULES.map((r) => ({
  id: r.id,
  re: new RegExp(r.keywords.map((k) => '(?<![a-z])' + k.replace(/\$$/, '(?![a-z])').replace(/ /g, '[\\s_-]?')).join('|')),
}));
const classifyCache = new Map();

// Returns the rule id for a name, or 0 when nothing matches.
function classifyMaterial(text) {
  const t = text.toLowerCase();
  let id = classifyCache.get(t);
  if (id === undefined) {
    id = 0;
    for (const r of ruleRegexes) if (r.re.test(t)) { id = r.id; break; }
    classifyCache.set(t, id);
  }
  return id;
}

// Auto match for layer i: { id, from: 'name' | 'parent' | 'material', text } or null.
export function matchLayer(layers, i) {
  const l = layers[i];
  if (!l) return null;
  for (let p = i; p >= 0 && layers[p]; p = layers[p].parent) {
    const id = classifyMaterial(layers[p].name);
    if (id) return { id, from: p === i ? 'name' : 'parent', text: layers[p].name };
  }
  const id = l.materialName ? classifyMaterial(l.materialName) : 0;
  return id ? { id, from: 'material', text: l.materialName } : null;
}
