// The Measure widget (Tools menu): the distance between two points clicked on the model.
//
// The widget's one button follows the measurement: Measure starts picking (as does opening the
// widget); while picking it is Cancel; with a result it is Clear, which goes back to Measure.
// Picking: the cursor's marker snaps to the surface under it (as when placing a person or a lamp),
// the first click sets one end and the second the other. While the second is chosen, a line runs
// from the first to the marker. The result stays, drawn on the model as a line with its length
// beside it, until cleared, the widget is closed or the model changes. Lengths are in the model's units.

// Each unit's symbol and the decimal places shown (about a millimetre, or a hundredth of an inch).
const UNITS = {
  Microns: ['µm', 0], Millimeters: ['mm', 0], Centimeters: ['cm', 1], Decimeters: ['dm', 2], Meters: ['m', 3],
  Kilometers: ['km', 6], Mils: ['mil', 0], Inches: ['in', 2], Feet: ['ft', 3], Yards: ['yd', 3], Miles: ['mi', 6],
};

// A length in the model's units, with its symbol: "12,345 mm", "12.345 m".
export function formatLength(v, units) {
  const [sym, dp] = UNITS[units] || [units && units !== 'None' && units !== 'Unset' ? units.toLowerCase() : 'units', 3];
  return `${v.toLocaleString(undefined, { minimumFractionDigits: dp, maximumFractionDigits: dp })} ${sym}`;
}

// ctx: { $, model (getter), pickAt(e) → Promise<{ p } | null>, toScreen(p) → [x, y] | null,
//   hoverPoint() → the marker's point while picking, or null, canPick() → false while walking or
//   driving, onPicking(on) (the viewer's marker, hint and other pickers), redraw, Dialog,
//   setToolOpen(open) }
export function createMeasureTool(ctx) {
  const { $ } = ctx;
  const S = { panel: false, picking: false, a: null, b: null };
  let token = 0; // a click's pick, dropped if picking was stopped or restarted meanwhile

  function setPicking(on) {
    on = on && S.panel && !!ctx.model && ctx.canPick();
    if (on === S.picking) return;
    S.picking = on;
    ctx.onPicking(on);
    sync();
  }

  // The button: Cancel while picking, Clear with a result, otherwise Measure.
  function press() {
    if (S.picking) cancel();
    else if (S.a && S.b) { clear(); sync(); }
    else start();
  }

  // Starts picking, afresh.
  function start() {
    token++;
    S.a = S.b = null;
    S.picking = false;
    setPicking(true);
    ctx.redraw();
  }

  function cancel() {
    if (!S.picking) return;
    token++;
    if (!S.b) S.a = null; // half a measurement is no result
    setPicking(false);
    ctx.redraw();
  }

  // A click on the model while picking: the next end.
  function clickAt(e) {
    const t = ++token;
    ctx.pickAt(e).then((h) => {
      if (t !== token || !h || !S.picking) return;
      if (!S.a) S.a = h.p;
      else { S.b = h.p; setPicking(false); }
      sync();
      ctx.redraw();
    });
  }

  function toggle() {
    S.panel = !S.panel;
    $('measurePanel').hidden = !S.panel;
    ctx.setToolOpen(S.panel);
    if (S.panel) start();
    else { cancel(); clear(); }
    sync();
  }

  function clear() {
    token++;
    S.a = S.b = null;
    ctx.redraw();
  }

  // A new model: nothing measured.
  function reset() {
    setPicking(false);
    clear();
    sync();
  }

  const parts = (a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    return { d: Math.hypot(dx, dy, dz), h: Math.hypot(dx, dy), v: Math.abs(dz) };
  };

  function sync() {
    const btn = $('measureStart'), done = !!(S.a && S.b);
    btn.textContent = S.picking ? 'Cancel' : done ? 'Clear' : 'Measure';
    btn.title = S.picking ? 'Stop picking points (Esc)' : done ? 'Clear the measurement' : 'Click this, then two points on the model';
    if (!S.panel) return;
    const m = ctx.model, u = m?.units;
    let html;
    if (!m) html = '<span class="fine">Open a model to measure it.</span>';
    else if (S.a && S.b) {
      const { d, h, v } = parts(S.a, S.b);
      html = `<div class="measure-length"><b>${formatLength(d, u)}</b></div><div data-full>Horizontal ${formatLength(h, u)} · Vertical ${formatLength(v, u)}</div>`;
    } else if (S.picking) html = S.a ? 'Click the second point.' : 'Click the first point on the model.';
    else html = 'Press <b>Measure</b>, then click two points on the model.';
    $('measureRead').innerHTML = html;
  }

  // Each frame drawn: the line and its length on screen, and the line to the marker while the
  // second end is chosen.
  function position() {
    const svg = $('measureOverlay'), label = $('measureLabel');
    const b = S.b || (S.picking && S.a ? ctx.hoverPoint() : null);
    const pa = S.a && ctx.toScreen(S.a), pb = b && ctx.toScreen(b);
    svg.toggleAttribute('hidden', !pa); // an SVG element has no hidden property
    label.hidden = !(pa && pb && S.b);
    if (!pa) return;
    const set = (el, attrs) => { for (const k in attrs) el.setAttribute(k, attrs[k]); };
    const line = { x1: pa[0], y1: pa[1], x2: pb ? pb[0] : pa[0], y2: pb ? pb[1] : pa[1] };
    for (const el of svg.querySelectorAll('line')) set(el, line);
    const [ca, cb] = svg.querySelectorAll('circle.end');
    set(ca, { cx: pa[0], cy: pa[1] });
    set(cb, { cx: line.x2, cy: line.y2 });
    cb.style.display = pb && S.b ? '' : 'none';
    for (const el of svg.querySelectorAll('line')) el.style.display = pb ? '' : 'none';
    if (!label.hidden) {
      label.textContent = formatLength(parts(S.a, S.b).d, ctx.model?.units);
      label.style.transform = `translate(${(pa[0] + pb[0]) / 2}px, ${(pa[1] + pb[1]) / 2}px) translate(-50%, -140%)`;
    }
  }

  function help() {
    ctx.Dialog.open({ title: 'Measure', html: true, width: 400, body: `<p>The distance between two points on the model, in the model’s units.</p>
      <p>Press <b>Measure</b>, then click two points: each snaps to the surface under the cursor. The straight-line distance shows in the widget and on the model, with its horizontal and vertical parts.</p>
      <p>While picking, the button is <b>Cancel</b> (or press <kbd>Esc</kbd>); with a measurement, it is <b>Clear</b>, which clears it ready to measure again. Drag to move the view while picking.</p>` });
  }

  function bind() {
    $('measureStart').addEventListener('click', press);
    $('measureClose').addEventListener('click', () => S.panel && toggle());
    $('measureHelp').addEventListener('click', help);
    sync();
  }

  return { state: S, toggle, start, cancel, clickAt, reset, sync, position, bind };
}
