// Checks the card of readouts under the cursor (src/hover.js):  node tools/test-hover.js
const assert = require('assert');
const { hoverCardHtml } = require('../src/hover.js');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const html = hoverCardHtml([
  { title: 'Sun exposure', rows: [{ label: 'Time in sun', value: '62 %', swatch: '#f80', on: true }, { label: 'Irradiance', value: '310 W/m²', swatch: null, on: false }] },
  { title: 'Wind <CFD-lite>', rows: [{ label: 'Speed', value: null }], foot: 'Lawson: A & B' },
], esc);

// One section each, in the order given, with its heading.
assert.strictEqual((html.match(/class="sec"/g) || []).length, 2);
assert.ok(html.indexOf('Sun exposure') < html.indexOf('Wind'), 'sections keep their order');
// The row of what the colours show is bold and has its swatch; the others have an empty swatch.
assert.ok(html.includes('<div class="row on"><i style="background:#f80"></i><span>Time in sun</span><b>62 %</b></div>'));
assert.ok(html.includes('<div class="row"><i></i><span>Irradiance</span><b>310 W/m²</b></div>'));
// No value: "no data". Text is escaped. The foot goes under its section.
assert.ok(html.includes('<b>no data</b>'));
assert.ok(html.includes('Wind &lt;CFD-lite&gt;') && !html.includes('<CFD-lite>'));
assert.ok(html.includes('<div class="band">Lawson: A &amp; B</div></div>'));
assert.strictEqual(hoverCardHtml([], esc), '');

console.log('hover: all checks passed');
