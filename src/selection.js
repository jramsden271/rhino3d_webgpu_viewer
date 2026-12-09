// The Selection widget (Tools menu): how a left drag on the model selects, and Invert.
//
// Three modes. Mouse: as without the widget, a click selects the object under it (Shift-click adds
// or removes) and a drag moves the view. Free draw: a left drag draws a shape, closed on release by
// a straight line from the end back to the start. Rectangle: a left drag draws a rectangle from
// corner to corner. In both, on release every object inside the shape is selected, in place of the
// selection; with Shift held it is added to the selection, and with Ctrl held taken out of it. A
// click still selects as in Mouse mode, and the right and middle buttons still move the view.
//
// An object partly inside the shape is chosen by "Partly inside": left out (a window), included (a
// crossing), or by direction, as in Rhino: a drag to the right is a window, to the left a crossing.
// For a rectangle that is where its second corner is; for a free shape, the way the drag first
// heads. A crossing shape is drawn dashed.
//
// Objects are judged by their outline (item.outline, from extract.js): their outermost vertices in
// 26 directions, so a box by its corners. An object is inside if all of its outline is inside the
// shape on screen; it crosses the shape if any of its outline is inside, or the shape meets the
// outline's convex hull on screen. Only objects shown are selected: not hidden, and on layers that
// are on.

const SPACING = 3; // px between the points of a free shape

// ctx: { $, model (getter), Dialog, setToolOpen(open), viewProj() → the camera's view-projection
//   matrix, viewRect() → the canvas's client rectangle, shownIds() → the objects shown,
//   selectedIds() → the selection, setSelection(ids) → replaces it (empty clears it),
//   canDraw() → false while walking, driving or picking for another widget, onMode(drawing) }
export function createSelectionTool(ctx) {
  const { $ } = ctx;
  const S = { panel: false, mode: 'mouse', partly: 'direction', shape: null };

  // The modes that draw a shape take over a left drag while the widget is open.
  const drawing = () => S.panel && S.mode !== 'mouse' && !!ctx.model;

  // A pointer pressed on the model: true if it starts a shape (the drag is then the widget's).
  function wants(e) {
    return drawing() && ctx.canDraw() && !e.altKey && (e.button === 0 || e.pointerType === 'touch');
  }

  function begin(e) {
    S.shape = { kind: S.mode, pts: [[e.clientX, e.clientY]], at: [e.clientX, e.clientY], heads: 0 };
    draw();
  }

  function move(e) {
    const s = S.shape;
    if (!s) return;
    s.at = [e.clientX, e.clientY];
    const [x0, y0] = s.pts[0];
    // A free shape's direction: the way it first heads, once it has gone a little way left or right.
    if (!s.heads && Math.abs(e.clientX - x0) >= 6) s.heads = Math.sign(e.clientX - x0);
    if (s.kind === 'free') {
      const [lx, ly] = s.pts[s.pts.length - 1];
      if (Math.hypot(e.clientX - lx, e.clientY - ly) >= SPACING) s.pts.push([e.clientX, e.clientY]);
    }
    draw();
  }

  // The shape's corners on screen: a free shape's points, or the rectangle's four corners.
  function polygon(s) {
    if (s.kind === 'free') return [...s.pts, s.at];
    const [x0, y0] = s.pts[0], [x1, y1] = s.at;
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  }

  // Whether objects partly inside count: by the setting, or by the drag's direction.
  function crossing(s) {
    if (S.partly !== 'direction') return S.partly === 'crossing';
    return (s.kind === 'free' ? s.heads : Math.sign(s.at[0] - s.pts[0][0])) < 0;
  }

  // The release: selects what is inside, with Shift adding to the selection and Ctrl taking out of it.
  function finish(e) {
    const s = S.shape;
    if (!s) return;
    move(e);
    S.shape = null;
    draw();
    const poly = polygon(s);
    if (poly.length < 3) return;
    const found = objectsIn(poly, crossing(s));
    const now = ctx.selectedIds();
    if (e.ctrlKey || e.metaKey) {
      const out = new Set(found);
      ctx.setSelection(now.filter((id) => !out.has(id)));
    } else if (e.shiftKey) {
      const have = new Set(now);
      ctx.setSelection([...now, ...found.filter((id) => !have.has(id))]);
    } else ctx.setSelection(found);
  }

  function cancel() {
    if (!S.shape) return;
    S.shape = null;
    draw();
  }

  // The objects shown whose outline is inside the polygon (screen points), or crosses it.
  function objectsIn(poly, cross) {
    const m = ctx.viewProj(), r = ctx.viewRect(), model = ctx.model;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of poly) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
    const found = [];
    let xs = new Float64Array(64), ys = new Float64Array(64);
    for (const id of ctx.shownIds()) {
      const o = model.objects[id]?.outline;
      if (!o) continue;
      const n = o.length / 3;
      if (n > xs.length) { xs = new Float64Array(n); ys = new Float64Array(n); }
      // Each point on screen; one behind the camera is never inside.
      let k = 0, behind = false, lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
      for (let i = 0; i < o.length; i += 3) {
        const x = o[i], y = o[i + 1], z = o[i + 2];
        const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
        if (cw <= 0) { behind = true; continue; }
        const sx = r.left + (((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw) * 0.5 + 0.5) * r.width;
        const sy = r.top + (0.5 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / cw) * 0.5) * r.height;
        xs[k] = sx; ys[k] = sy; k++;
        if (sx < lo[0]) lo[0] = sx; if (sx > hi[0]) hi[0] = sx;
        if (sy < lo[1]) lo[1] = sy; if (sy > hi[1]) hi[1] = sy;
      }
      if (!k || (behind && !cross)) continue;
      if (hi[0] < minX || lo[0] > maxX || hi[1] < minY || lo[1] > maxY) continue; // nowhere near the shape
      if (cross ? crosses(poly, xs, ys, k) : allInside(poly, xs, ys, k)) found.push(id);
    }
    return found;
  }

  function allInside(poly, xs, ys, k) {
    for (let i = 0; i < k; i++) if (!inside(poly, xs[i], ys[i])) return false;
    return true;
  }

  function crosses(poly, xs, ys, k) {
    for (let i = 0; i < k; i++) if (inside(poly, xs[i], ys[i])) return true;
    const hull = convexHull(xs, ys, k);
    if (hull.length >= 3 && poly.some(([x, y]) => inside(hull, x, y))) return true;
    // The edges of the shape and of the hull (a line, for an outline all in a line).
    const edges = hull.length >= 3 ? hull.length : hull.length - 1;
    for (let i = 0; i < edges; i++) {
      const a = hull[i], b = hull[(i + 1) % hull.length];
      for (let j = 0; j < poly.length; j++) if (meet(a, b, poly[j], poly[(j + 1) % poly.length])) return true;
    }
    return false;
  }

  // Inside a polygon, by the even-odd rule (a free shape may cross itself).
  function inside(poly, x, y) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  }

  // Whether two segments meet.
  function meet(a, b, c, d) {
    const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
    return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
  }

  // The convex hull of screen points (Andrew's monotone chain), anticlockwise on screen.
  function convexHull(xs, ys, k) {
    const p = [];
    for (let i = 0; i < k; i++) p.push([xs[i], ys[i]]);
    p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return p;
    const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [], upper = [];
    for (const q of p) {
      while (lower.length >= 2 && turn(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
      lower.push(q);
    }
    for (let i = p.length - 1; i >= 0; i--) {
      const q = p[i];
      while (upper.length >= 2 && turn(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
      upper.push(q);
    }
    return lower.slice(0, -1).concat(upper.slice(0, -1));
  }

  // The shape being drawn, on screen: solid for a window, dashed for a crossing.
  function draw() {
    const svg = $('selectOverlay'), s = S.shape;
    svg.toggleAttribute('hidden', !s); // an SVG element has no hidden property
    if (!s) return;
    const d = 'M' + polygon(s).map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L') + 'Z';
    for (const el of svg.querySelectorAll('path')) el.setAttribute('d', d);
    svg.classList.toggle('crossing', crossing(s));
  }

  function invert() {
    if (!ctx.model) return;
    const have = new Set(ctx.selectedIds());
    ctx.setSelection(ctx.shownIds().filter((id) => !have.has(id)));
  }

  function setMode(mode) {
    cancel();
    S.mode = mode;
    sync();
  }

  function toggle() {
    S.panel = !S.panel;
    $('selectPanel').hidden = !S.panel;
    ctx.setToolOpen(S.panel);
    if (!S.panel) cancel();
    sync();
  }

  // A new model: no shape.
  function reset() {
    cancel();
    sync();
  }

  function sync() {
    ctx.onMode(drawing());
    for (const b of $('selectModes').querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === S.mode));
    $('selectPartly').value = S.partly;
    $('selectPartlyRow').hidden = S.mode === 'mouse';
    $('selectInvert').disabled = !ctx.model;
    if (!S.panel) return;
    const n = ctx.model ? ctx.selectedIds().length : 0;
    const how = { mouse: 'Click objects to select them; Shift-click adds or removes.', free: 'Drag round objects to select them.', rect: 'Drag a rectangle round objects to select them.' }[S.mode];
    $('selectRead').innerHTML = !ctx.model ? '<span class="fine">Open a model to select in it.</span>'
      : `<div><b>${n ? n.toLocaleString() : 'No'} object${n === 1 ? '' : 's'}</b> selected</div><div class="fine" data-full>${how}${S.mode === 'mouse' ? '' : ' Shift adds, Ctrl takes out.'}</div>`;
  }

  function help() {
    ctx.Dialog.open({ title: 'Selection', html: true, width: 420, body: `<p>How a drag on the model selects objects.</p>
      <p><b>Mouse</b>: as usual: click an object to select it, Shift-click to add it to the selection or take it out, and drag to move the view.</p>
      <p><b>Free draw</b>: drag a shape round the objects. On release it closes with a straight line back to where it started, and the objects inside it are selected. <b>Rectangle</b>: the same, with the rectangle dragged out from corner to corner.</p>
      <p>Hold <kbd>Shift</kbd> as you let go to add to the selection, or <kbd>Ctrl</kbd> to take out of it. A click still selects one object, and the right and middle buttons still move the view. <kbd>Esc</kbd> drops a shape part drawn.</p>
      <p><b>Partly inside</b>: whether objects only partly inside the shape are selected. <b>By direction</b>, as in Rhino: drag to the right for only the objects wholly inside, to the left for anything the shape touches (drawn dashed). For a free shape it is the way the drag first heads. Or choose <b>Leave out</b> or <b>Include</b> to fix it either way.</p>
      <p>Only objects shown are selected: not hidden, and on layers that are on. Each object is judged by the outermost points of its geometry, so a shape that passes into the hollow of an L or round a curve’s bend can catch it.</p>
      <p><b>Invert</b> selects every object shown that is not selected, and clears the rest.</p>` });
  }

  function bind() {
    $('selectModes').addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) setMode(b.dataset.mode); });
    $('selectPartly').addEventListener('change', (e) => { S.partly = e.target.value; sync(); });
    $('selectInvert').addEventListener('click', invert);
    $('selectClose').addEventListener('click', () => S.panel && toggle());
    $('selectHelp').addEventListener('click', help);
    sync();
  }

  return { state: S, wants, begin, move, finish, cancel, invert, toggle, reset, sync, bind };
}
