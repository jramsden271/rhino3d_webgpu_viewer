// Readouts under the cursor: one card that follows the mouse over the model, with what each widget's
// results hold at the surface there (sun exposure, the wind, CFD maps, and others later).
//
// Widgets register a provider; the manager owns the rest: the pointer, one pick at a time (then the
// latest place the mouse has moved to), the card and where it goes, and staying out of the way while
// the view is being moved, something is being picked, or on touch.
//
//   const hover = createHover({ canvas, el, pick, quiet, setHtml, escapeHtml });
//   hover.add('exposure', { order: 10, live: () => bool, maps: false, read: (hit) => section | null });
//   hover.refresh();   // results, or what is shown, changed: read again where the mouse is
//
// pick(at, { maps }) resolves to the hit under at ({ clientX, clientY }): { p, id } on an object,
// { p, map } on a result map (only with maps), or null. A provider's read(hit) gives a section of the
// card, or null for nothing there:
//   { title, rows: [{ label, value (text, or null for none), swatch (CSS colour or null), on }], foot }
// on: the row of what the colours show now (bold). Sections stack in order (smallest first).

export function hoverCardHtml(sections, esc) {
  return sections.map((s) => `<div class="sec"><div class="head">${esc(s.title)}</div>${s.rows.map((r) =>
    `<div class="row${r.on ? ' on' : ''}"><i${r.swatch ? ` style="background:${esc(r.swatch)}"` : ''}></i><span>${esc(r.label)}</span><b>${r.value == null ? 'no data' : esc(r.value)}</b></div>`).join('')}${s.foot ? `<div class="band">${esc(s.foot)}</div>` : ''}</div>`).join('');
}

export function createHover({ canvas, el, pick, quiet, setHtml, escapeHtml }) {
  const providers = [];
  // at: where the mouse is over the canvas (null: not over it, or not wanted); read: where the last
  // pick was for, so that a newer place is read next; busy: a pick is under way.
  let at = null, read = null, busy = false;

  const live = () => providers.filter((p) => p.live());

  function hide() {
    at = null;
    el.hidden = true;
  }

  function place() {
    if (!at) return;
    const gap = 16, { clientX: x, clientY: y } = at;
    el.style.left = `${x + gap + el.offsetWidth > innerWidth ? x - gap - el.offsetWidth : x + gap}px`;
    el.style.top = `${y + gap + el.offsetHeight > innerHeight ? y - gap - el.offsetHeight : y + gap}px`;
  }

  async function readLoop() {
    busy = true;
    try {
      while (at && at !== read) {
        read = at;
        const now = live();
        if (!now.length) { el.hidden = true; break; }
        const hit = await pick(read, { maps: now.some((p) => p.maps) });
        if (!at) break;
        // Providers may have changed while the pick ran.
        const sections = hit ? live().map((p) => p.read(hit)).filter(Boolean) : [];
        if (!sections.length) { el.hidden = true; continue; }
        setHtml(el, hoverCardHtml(sections, escapeHtml));
        el.hidden = false;
        place();
      }
    } finally { busy = false; }
  }

  function moveTo(e) {
    if (e.pointerType === 'touch' || quiet() || !live().length) { hide(); return; }
    at = { clientX: e.clientX, clientY: e.clientY };
    place();
    if (!busy) readLoop();
  }

  canvas.addEventListener('pointermove', moveTo);
  canvas.addEventListener('pointerleave', hide);
  canvas.addEventListener('pointerdown', hide);

  return {
    add(id, p) {
      providers.push({ id, order: 0, maps: false, ...p });
      providers.sort((a, b) => a.order - b.order);
    },
    // Read again where the mouse is (the results, what is shown, or the view changed).
    refresh() {
      if (!at) return;
      if (quiet() || !live().length) { hide(); return; }
      at = { ...at };
      if (!busy) readLoop();
    },
    hide,
    get shown() { return !el.hidden; },
  };
}
