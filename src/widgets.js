// Widgets: the panels over the view, and where each one is.
//
// A widget is in one of these places:
//  - right or left: docked in the column at that side of the window. Widgets start on the right;
//    the left dock is empty until something is put there.
//  - float: free in the window, where it was dropped.
//  - hook: the object's and the person's cards only (opts.cards), and where those start: main.js
//    keeps them beside what they are about as the view moves.
// Dragging a title bar moves a widget between them: up and down within its dock to reorder it,
// sideways out of the dock to float it, and over a dock (or up against the side of the window) to
// dock it. Holding Alt keeps it floating. The title bar's right-click menu does the same.
// On a narrow window (a phone) there is one stack, the right dock's, and the cards don't dock; each
// widget's own place comes back when there is room.
//
// Docked and floating widgets are resized by their edges: a dock by the edge towards the middle
// of the window, a floating widget by its sides and bottom.
//
// A widget with a minimised state (data-min on its panel) gets a minimise/restore button beside
// its close button. Each widget's minimised design is its own, set in index.html and style.css:
// [data-full] parts show only in the normal state, [data-min-only] parts only when minimised, and
// a [data-min-move] part moves into the title bar when minimised, before the element with that id.
// Double-clicking the title bar switches between the two; right-clicking it locks the state.
//
// When a dock's widgets need more height than it has, the least recently used ones are
// minimised; when room comes back, those are restored, most recently used first. Locked widgets
// and the one just used are left alone. If that still isn't enough, the dock scrolls. Floating
// widgets are never minimised to make room.
//
// A widget opened for the first time goes to the bottom of the right dock; one opened again goes
// back to where it was. Widgets slide as others open, close, change state or move.
//
// The layout is a global preference: each dock's order and width, and each widget's place, state
// and lock. A floating card is the exception: when it closes, the next one opens hooked again.
export const Widgets = (() => {
  const NORMAL = 0, MINIMISED = 1; // a widget's state; more may be added
  const KEY = '3dm-viewer-widgets';
  const ANIM_MS = 180, DRAG_PX = 5, EASE = 'ease-out';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const CONTROLS = 'button, input, select, label, a, output, [role="button"]';
  const HEAD = '.panel-head, .inspect-head';
  const SIDES = ['right', 'left'];
  const WIDTH = 300, FLOAT_MIN_W = 240, FLOAT_MIN_H = 120; // px: a dock's least (and usual) width; a floating widget's least size
  const EDGE = 6, CORNER = 14;  // px: how close to an edge, or a floating widget's bottom corner, a resize can start
  const LEAVE = 24;             // px: how far past its dock's inner edge a widget is dragged to come out
  const STRIP = 56, PUSH = 12;  // px: an empty dock takes what is dragged this near the window's side, or this far past it
  const FRONT = 10;             // the lowest z-index of a floating widget, in the layer they share
  const narrow = window.matchMedia('(max-width: 720px)');
  const docks = {};             // right, left → the element
  const used = new Map(); // widget id → when it was last used, this session
  const lastHeight = new Map(); // widget → its height when last drawn, for sliding the rest up as it closes
  let floats, all = [], cards = {}, opts = {}, saved, menu, zones, line, drag = null, front = FRONT;
  const load = () => {
    try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { saved = {}; }
    if (!Array.isArray(saved.order)) saved.order = [];
    if (!Array.isArray(saved.left)) saved.left = [];
    if (!saved.w || typeof saved.w !== 'object') saved.w = {};
    if (!saved.width || typeof saved.width !== 'object') saved.width = {};
  };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* storage unavailable */ } };

  const isWidget = (p) => p.classList.contains('panel') && !p.classList.contains('ghost');
  const panels = (d) => [...d.children].filter(isWidget);
  const shown = (d) => panels(d).filter((p) => !p.hidden);
  const hasMin = (p) => p.hasAttribute('data-min');
  const isCard = (p) => p.id in cards;
  const sideOf = (d) => (d === docks.left ? 'left' : 'right');
  const dockOf = (p) => SIDES.map((s) => docks[s]).find((d) => d === p.parentNode) || null;
  const floating = (p) => p.parentNode === floats && !p.classList.contains('hooked');
  const orderOf = (d) => (sideOf(d) === 'left' ? saved.left : saved.order);
  const blank = () => ({ state: NORMAL, lock: false, auto: false });
  const info = (p) => saved.w[p.id] || (hasMin(p) ? (saved.w[p.id] = blank()) : blank());
  const stateOf = (p) => (hasMin(p) && !p.classList.contains('hooked') ? info(p).state : NORMAL);
  const lastUsed = (p) => used.get(p.id) ?? -1;
  // Used: the most recent, and, floating, in front of the rest.
  function touch(p) {
    used.set(p.id, performance.now());
    if (p.parentNode === floats && +p.style.zIndex !== front) p.style.zIndex = ++front;
  }
  const gap = () => parseFloat(getComputedStyle(docks.right).rowGap) || 0;
  const motion = () => !reduceMotion.matches;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  // --- Places ---

  // Where a floating widget is and how big it was made: { x, y, w, h }, each missing until set. A
  // card's lasts until it closes (p._pos).
  const posOf = (p) => (isCard(p) ? p._pos || {} : info(p));

  // Where a widget is to be: right, left, float or hook.
  function placeOf(p) {
    const { at } = info(p);
    if (isCard(p)) return p._pos ? 'float' : !narrow.matches && docks[at] ? at : 'hook';
    return narrow.matches ? 'right' : at === 'left' || at === 'float' ? at : 'right';
  }

  // Moves a widget in the page, keeping how far its lists are scrolled.
  function put(p, to, before = null) {
    const at = [p, ...p.querySelectorAll('*')].filter((el) => el.scrollTop).map((el) => [el, el.scrollTop]);
    to.insertBefore(p, before);
    for (const [el, top] of at) el.scrollTop = top;
  }

  // Puts a widget into the element for its place, and draws it for that. before: the widget it
  // goes above in a dock (by default it goes last).
  function settle(p, before = null) {
    const place = placeOf(p), to = docks[place] || floats;
    if (p.parentNode !== to || before) put(p, to, before);
    p.classList.toggle('hooked', place === 'hook');
    for (const k of ['left', 'top', 'width', 'height', 'maxWidth', 'maxHeight', 'transform', 'visibility']) p.style[k] = '';
    if (docks[place]) p.style.zIndex = '';
    draw(p);
    placeFloat(p);
  }

  // Draws a floating widget at its place and size, all of it in the window.
  function placeFloat(p) {
    if (!floating(p) || p.hidden) return;
    const f = posOf(p), min = stateOf(p) === MINIMISED, list = stretches(p);
    p.style.width = f.w ? f.w + 'px' : isCard(p) ? '' : WIDTH + 'px';
    p.style.maxWidth = f.w ? 'calc(100vw - 16px)' : '';
    // A list has the height it is given; anything else is as tall as its content, up to a height set.
    p.style.height = list && !min ? (f.h || 360) + 'px' : '';
    p.style.maxHeight = min ? (list ? '240px' : '') : f.h && !list ? `min(${f.h}px, 100vh - 16px)` : '';
    if (drag?.on && drag.p === p) return; // it follows the pointer
    p.style.left = clamp(f.x ?? 40, 0, Math.max(0, innerWidth - p.offsetWidth)) + 'px';
    p.style.top = clamp(f.y ?? 80, 0, Math.max(0, innerHeight - p.offsetHeight)) + 'px';
  }
  const placeFloats = () => { for (const p of panels(floats)) placeFloat(p); };

  // Moves a widget to a place. before: as in settle; pos: where a floating one goes.
  function moveTo(p, place, { before = null, pos = null } = {}) {
    const from = dockOf(p), next = p.nextElementSibling, h = p.getBoundingClientRect().height;
    if (isCard(p)) {
      p._pos = place === 'float' ? { ...pos } : null;
      if (docks[place]) info(p).at = place; else delete info(p).at;
    } else {
      info(p).at = place;
      if (pos) Object.assign(info(p), pos);
    }
    info(p).auto = false;
    settle(p, before);
    const to = dockOf(p);
    if (to) keepOrder(to, p);
    cards[p.id]?.sync();
    touch(p);
    if (from && from !== to) {
      if (!p.hidden) closeGap(from, next, h);
      fit(from);
    }
    if (to) fit(to, p, from === to ? null : p);
    save();
    opts.onMove?.();
  }

  // A dock's order as it stands: the widgets that have been opened, and p.
  function keepOrder(d, p) {
    const known = new Set([...saved.order, ...saved.left, p.id]);
    const ids = panels(d).map((q) => q.id).filter((id) => known.has(id));
    if (sideOf(d) === 'left') saved.left = ids; else saved.order = ids;
  }

  // Everything to its place: at the start, when the window becomes narrow or wide, and on a reset.
  function settleAll() {
    for (const p of all) settle(p);
    for (const s of SIDES) arrange(docks[s]);
    for (const id in cards) cards[id].sync();
    for (const s of SIDES) fit(docks[s]);
    opts.onMove?.();
  }

  function reset() {
    localStorage.removeItem(KEY);
    load();
    // In the order they were made, those open now counting as opened in that order.
    saved.order = all.filter((p) => !p.hidden && !isCard(p)).map((p) => p.id);
    for (const p of all) { p._pos = null; if (!isCard(p)) { settle(p); docks.right.append(p); } }
    settleAll();
    save();
  }

  // --- The docks' widths ---

  // The width set for each dock, less what two docks open together must give up to leave a view.
  const VIEW_MIN = 64;
  function applyWidths() {
    const most = innerWidth * 0.6, w = {};
    for (const s of SIDES) w[s] = Math.round(clamp(saved.width[s] || WIDTH, WIDTH, Math.max(WIDTH, most)));
    if (shown(docks.left).length && shown(docks.right).length) {
      w.left = Math.min(w.left, Math.max(WIDTH, innerWidth - VIEW_MIN - w.right));
      w.right = Math.min(w.right, Math.max(WIDTH, innerWidth - VIEW_MIN - w.left));
    }
    // What else sits at the left (notices) moves clear of the left dock.
    document.body.style.setProperty('--left-taken', shown(docks.left).length ? w.left + 12 + 'px' : '0px');
    let changed = false;
    for (const s of SIDES) {
      if (docks[s]._width === w[s]) continue;
      docks[s]._width = w[s];
      docks[s].style.setProperty('--side-width', w[s] + 'px');
      changed = true;
    }
    if (changed) opts.onMove?.();
  }

  // --- Drawing a state ---

  // The title bar's symbols, drawn the same on every system and centred in one 12 px box, with
  // one line weight: minimise (as Windows draws it), restore, help and close.
  const LINE = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h8"/></svg>';
  const SQUARE = '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.25" y="2.25" width="7.5" height="7.5" rx="1"/></svg>';
  const HELP = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.9 4.1a2.1 2.1 0 1 1 3 1.9c-.6.3-.9.8-.9 1.4v.3"/><circle class="dot" cx="6" cy="10" r="0.9"/></svg>';
  const CLOSE = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/></svg>';
  function draw(p) {
    const s = stateOf(p), { lock } = info(p), min = s === MINIMISED;
    p.classList.toggle('min', min);
    for (const el of p._moves || []) {
      const to = min ? document.getElementById(el.dataset.minMove) : el._home;
      if (min && to && to.previousSibling !== el) to.before(el);
      else if (!min && to && to.nextSibling !== el) to.after(el);
      el.classList.toggle('in-head', min);
    }
    const b = p.querySelector(`:is(${HEAD}) .win`);
    if (!b) return;
    // Unlocked, the button shows what it does; locked, the state it holds.
    b.innerHTML = lock ? (min ? LINE : SQUARE) : (min ? SQUARE : LINE);
    b.classList.toggle('locked', lock);
    b.setAttribute('aria-pressed', String(lock));
    b.setAttribute('aria-label', `${min ? 'Restore' : 'Minimise'} the ${p.dataset.name} widget`);
    b.title = lock ? `Locked ${min ? 'minimised' : 'open'}: right-click the title bar to unlock`
      : `${min ? 'Restore' : 'Minimise'} (or double-click the title bar)`;
  }

  // --- Fitting a dock ---

  const stretches = (p) => parseFloat(getComputedStyle(p).flexGrow) > 0;
  // The height a widget needs: its content, or for a widget that stretches to share the
  // leftover height (Layers and the like), its least height.
  function need(p) {
    const cs = getComputedStyle(p);
    return stretches(p) ? parseFloat(cs.minHeight) || 0 : p.scrollHeight + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
  }
  function total(d) {
    const list = shown(d);
    return list.reduce((sum, p) => sum + need(p), 0) + gap() * Math.max(0, list.length - 1);
  }
  const set = (p, s) => { info(p).state = s; draw(p); };
  const heights = (d) => new Map(shown(d).map((p) => [p, p.getBoundingClientRect().height]));
  const stop = (d) => { for (const p of shown(d)) for (const a of p.getAnimations()) if (a.id === 'height') a.cancel(); };

  // Fits a dock's widgets to its height. keep: the widget just used (by default the most recent),
  // never minimised here. grow: a widget just opened, which grows from nothing.
  function fit(d, keep = null, grow = null) {
    applyWidths();
    const list = shown(d);
    if (!list.length) { d.classList.remove('over'); save(); return; }
    keep ??= list.reduce((a, p) => (!a || lastUsed(p) > lastUsed(a) ? p : a), null);
    const from = heights(d);
    if (grow) from.set(grow, 0);
    stop(d);
    const cs = getComputedStyle(d), room = d.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    // Room to spare: restore widgets minimised to make room, most recently used first.
    for (const p of list.filter((q) => hasMin(q) && info(q).auto && !info(q).lock && stateOf(q) === MINIMISED).sort((a, b) => lastUsed(b) - lastUsed(a))) {
      set(p, NORMAL);
      if (total(d) <= room) info(p).auto = false;
      else set(p, MINIMISED);
    }
    // Not enough room: minimise the least recently used, where that saves height (a list that
    // stretches can be shorter than its minimised design).
    const tried = new Set();
    for (let need = total(d); need > room;) {
      const p = list.filter((q) => q !== keep && !tried.has(q) && hasMin(q) && !info(q).lock && stateOf(q) === NORMAL).sort((a, b) => lastUsed(a) - lastUsed(b))[0];
      if (!p) break;
      tried.add(p);
      set(p, MINIMISED);
      const now = total(d);
      if (now >= need - 0.5) { set(p, NORMAL); continue; }
      info(p).auto = true;
      need = now;
    }
    d.classList.toggle('over', total(d) > room + 0.5);
    save();
    slideFrom(from, grow);
  }

  // Animates each widget from the height it had to the one it has now. Pinning both its least and
  // most height does it for widgets that stretch as well as those that don't; the widgets
  // below slide with it. A widget growing from nothing also closes the gap above it as it goes.
  let animating = 0, pending = false;
  function slideFrom(from, grow = null) {
    if (!motion()) return;
    for (const [p, a] of from) {
      const b = p.getBoundingClientRect().height;
      if (p.hidden || Math.abs(a - b) < 1) continue;
      const start = { minHeight: a + 'px', maxHeight: a + 'px' }, end = { minHeight: b + 'px', maxHeight: b + 'px' };
      if (p === grow) { Object.assign(start, { marginTop: -gap() + 'px', opacity: 0 }); Object.assign(end, { marginTop: '0px', opacity: 1 }); }
      p.classList.add('anim');
      animating++;
      const anim = p.animate([start, end], { duration: ANIM_MS, easing: EASE, id: 'height' });
      anim.id = 'height';
      const done = () => {
        p.classList.remove('anim');
        if (--animating === 0 && pending) { pending = false; refit(); }
      };
      anim.onfinish = done;
      anim.oncancel = done;
    }
  }

  // A widget closing in a dock: main.js has hidden it already, so a copy takes its place, shrinking
  // and fading out, and the rest slide up. The copy comes after the widget, so its ids still find
  // the widget itself.
  function closeUp(p) {
    const h = lastHeight.get(p);
    if (!motion() || !h) return;
    const g = p.cloneNode(true);
    g.hidden = false;
    g.inert = true;
    g.setAttribute('aria-hidden', 'true');
    const from = p.querySelectorAll('input, select'), to = g.querySelectorAll('input, select');
    from.forEach((el, i) => { to[i].value = el.value; if ('checked' in el) to[i].checked = el.checked; });
    shrink(g, dockOf(p), p.nextSibling, h);
  }
  // A widget leaving a dock: the space it had closes up.
  function closeGap(d, before, h) {
    if (motion() && h) shrink(Object.assign(document.createElement('div'), { className: 'panel' }), d, before?.parentNode === d ? before : null, h);
  }
  function shrink(g, d, before, h) {
    g.classList.add('ghost');
    d.insertBefore(g, before);
    const below = shown(d).some((q) => g.compareDocumentPosition(q) & Node.DOCUMENT_POSITION_FOLLOWING);
    const margin = below ? 'marginBottom' : 'marginTop';
    g.animate([{ minHeight: h + 'px', maxHeight: h + 'px', opacity: 1, [margin]: '0px' },
      { minHeight: '0px', maxHeight: '0px', opacity: 0, [margin]: -gap() + 'px' }], { duration: ANIM_MS, easing: EASE })
      .onfinish = () => g.remove();
    setTimeout(() => g.remove(), ANIM_MS * 4); // in case no frame is drawn to finish it (a hidden window)
  }

  // Sizes change (content, the window, the column width): fit again, once the animations end.
  let queued = null;
  function refit() {
    if (animating) { pending = true; return; }
    if (queued) return;
    queued = requestAnimationFrame(() => { queued = null; placeFloats(); for (const s of SIDES) fit(docks[s]); });
  }

  // --- Changing state ---

  function toggle(p) {
    if (!hasMin(p) || info(p).lock || p.classList.contains('hooked')) return;
    const d = dockOf(p), from = d && heights(d);
    if (d) stop(d);
    set(p, stateOf(p) === MINIMISED ? NORMAL : MINIMISED);
    info(p).auto = false;
    touch(p);
    save();
    if (d) { slideFrom(from); refit(); } else { placeFloat(p); opts.onMove?.(); }
  }
  function setLock(p, lock) {
    info(p).lock = lock;
    info(p).auto = false;
    draw(p);
    save();
  }

  // --- Order ---

  // Puts a dock's widgets in the saved order, moving only the ones out of place.
  function arrange(d) {
    let prev = null;
    for (const id of orderOf(d)) {
      const p = document.getElementById(id);
      if (!p || p.parentNode !== d) continue;
      const want = prev ? prev.nextElementSibling : d.firstElementChild;
      if (want !== p) put(p, d, want);
      prev = p;
    }
  }

  // --- Dragging ---

  // In a dock, dragging a title bar moves the widget in the stack; the others slide out of its way.
  // Positions are the layout's (offsetTop), not where the sliding widgets are drawn, so the
  // stack doesn't shuffle back and forth while they move. A widget below moves above once the
  // dragged one's bottom edge passes its middle; one above moves below once the top edge does.
  function reorder(e, d) {
    const { p } = drag, at = e.clientY - d.getBoundingClientRect().top - d.clientTop + d.scrollTop;
    const top = at - drag.gy, bottom = top + p.offsetHeight, mid = (q) => q.offsetTop + q.offsetHeight / 2;
    const list = shown(d), others = list.filter((q) => q !== p), i = list.indexOf(p);
    const above = others.filter((q) => (list.indexOf(q) < i ? top > mid(q) : bottom > mid(q))).length;
    if (above !== i) {
      const tops = new Map(others.map((q) => [q, q.getBoundingClientRect().top]));
      put(p, d, above < others.length ? others[above] : others[others.length - 1].nextElementSibling);
      if (motion()) {
        for (const [q, t] of tops) {
          const by = t - q.getBoundingClientRect().top;
          if (Math.abs(by) > 0.5) q.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: ANIM_MS, easing: EASE });
        }
      }
    }
    p.style.transform = `translateY(${top - p.offsetTop}px)`;
  }

  // A dock's column on screen, whether or not anything is in it.
  function column(d) {
    const r = d.getBoundingClientRect(), cs = getComputedStyle(d), f = (k) => parseFloat(cs[k]) || 0;
    return { left: r.left + f('paddingLeft'), right: r.right - f('paddingRight'), top: r.top, bottom: r.bottom - f('paddingBottom') };
  }

  // The dock a floating widget dropped here goes into, or null: the one under the pointer. An empty
  // one takes it near the window's side, as does either when the widget is pushed up against that side.
  function dockAt(e) {
    if (narrow.matches || e.altKey) return null;
    const x = e.clientX - drag.gx, { p } = drag;
    for (const s of SIDES) {
      const d = docks[s], c = column(d), taken = shown(d).length > 0;
      if (s === 'left' ? e.clientX <= (taken ? c.right : STRIP) || x < -PUSH
        : e.clientX >= (taken ? c.left : innerWidth - STRIP) || x + p.offsetWidth > innerWidth + PUSH) return d;
    }
    return null;
  }
  // The widget it would go above in that dock, or null for the bottom.
  const dropBefore = (d, e) => shown(d).find((q) => { const r = q.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; }) || null;

  // While a floating widget is dragged: an outline where each empty dock is, filled in when a drop
  // would go there, and a line where it would go among a dock's widgets.
  function showDrop(e, over) {
    line.hidden = true;
    for (const s of SIDES) {
      const d = docks[s], z = zones[s], c = column(d), taken = shown(d).length > 0;
      z.hidden = narrow.matches || taken;
      z.classList.toggle('on', d === over);
      const w = d === over ? c.right - c.left : STRIP - 12;
      Object.assign(z.style, { left: (s === 'left' ? c.left : c.right - w) + 'px', width: w + 'px', top: c.top + 'px', height: c.bottom - c.top + 'px' });
      if (d !== over || !taken) continue;
      const q = dropBefore(d, e), list = shown(d), last = list[list.length - 1].getBoundingClientRect();
      const y = q ? q.getBoundingClientRect().top - gap() / 2 : last.bottom + gap() / 2;
      line.hidden = false;
      Object.assign(line.style, { left: c.left + 'px', width: c.right - c.left + 'px', top: clamp(y, 3, innerHeight - 3) - 1.5 + 'px' });
    }
    drag.p.classList.toggle('docking', !!over);
  }
  function hideDrop() { line.hidden = zones.left.hidden = zones.right.hidden = true; }

  function dragMove(e) {
    if (e.pointerId !== drag.id) return;
    const { p } = drag;
    if (!drag.on) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_PX) return;
      const r = p.getBoundingClientRect();
      Object.assign(drag, { on: true, gx: drag.x - r.left, gy: drag.y - r.top }); // where it was pressed
      // Something that stays put holds the pointer: the widget itself may move in the page.
      try { floats.setPointerCapture(e.pointerId); } catch (err) { /* already up */ }
      document.body.classList.add('moving-widget');
      p.classList.add('dragging');
      if (p.classList.contains('hooked')) moveTo(p, 'float', { pos: { x: r.left, y: r.top } });
    }
    const d = dockOf(p);
    if (d) {
      const c = column(d);
      const out = !narrow.matches && (e.altKey || (d === docks.left ? e.clientX > c.right + LEAVE : e.clientX < c.left - LEAVE));
      if (!out) { reorder(e, d); return; }
      // Out of the dock: the size it had there, unless it has had one of its own.
      const r = p.getBoundingClientRect(), f = posOf(p), w = f.w || Math.round(r.width);
      const h = f.h || (stretches(p) && stateOf(p) !== MINIMISED ? Math.round(clamp(r.height, 200, innerHeight * 0.6)) : undefined);
      drag.gx = Math.min(drag.gx, w - 60);
      moveTo(p, 'float', { pos: { x: r.left, y: r.top, w, h } });
    }
    p.style.left = e.clientX - drag.gx + 'px';
    p.style.top = e.clientY - drag.gy + 'px';
    showDrop(e, dockAt(e));
    opts.onMove?.();
  }

  function dragEnd(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const { p, on } = drag, d = dockOf(p), over = on && !d && e.type === 'pointerup' ? dockAt(e) : null;
    const before = over && dropBefore(over, e);
    drag = null;
    document.removeEventListener('pointermove', dragMove);
    document.removeEventListener('pointerup', dragEnd);
    document.removeEventListener('pointercancel', dragEnd);
    if (!on) return;
    document.body.classList.remove('moving-widget');
    p.classList.remove('dragging', 'docking');
    hideDrop();
    if (d) {
      const off = p.style.transform;
      p.style.transform = '';
      if (motion() && off) p.animate([{ transform: off }, { transform: 'none' }], { duration: ANIM_MS, easing: EASE });
      keepOrder(d, p);
      touch(p);
    } else if (over) moveTo(p, sideOf(over), { before });
    else {
      const f = posOf(p);
      f.x = parseFloat(p.style.left); f.y = parseFloat(p.style.top);
      placeFloat(p);
      f.x = parseFloat(p.style.left); f.y = parseFloat(p.style.top); // as it was fitted to the window
      opts.onMove?.();
    }
    save();
  }

  function dragStart(e) {
    const head = e.target.closest(HEAD), p = head?.parentElement;
    if (drag || !p || !isWidget(p) || e.button !== 0 || e.target.closest(CONTROLS)) return;
    drag = { p, id: e.pointerId, x: e.clientX, y: e.clientY, on: false };
    document.addEventListener('pointermove', dragMove);
    document.addEventListener('pointerup', dragEnd);
    document.addEventListener('pointercancel', dragEnd);
  }

  // --- Resizing ---

  // The edges at the pointer that resize something: { p, d (the dock), l, r, b }, or null. A dock's
  // edge is that of any of its widgets, towards the middle of the window. A floating widget has its
  // sides and bottom, and a larger grip at the bottom corners.
  function edgesAt(e) {
    const p = e.target.closest?.('.panel');
    if (!p || !isWidget(p) || narrow.matches) return null;
    const r = p.getBoundingClientRect(), d = dockOf(p), l = e.clientX - r.left, rt = r.right - e.clientX, b = r.bottom - e.clientY;
    if (d) return (d === docks.left ? rt : l) <= EDGE ? { p, d, l: d !== docks.left, r: d === docks.left } : null;
    if (!floating(p)) return null;
    const tall = stateOf(p) !== MINIMISED, low = tall && b <= CORNER;
    const at = { p, l: l <= (low ? CORNER : EDGE), r: rt <= (low ? CORNER : EDGE), b: false };
    at.b = tall && b <= (at.l || at.r ? CORNER : EDGE);
    return at.l || at.r || at.b ? at : null;
  }
  function bindResize(el) {
    let from = null, marked = null;
    const mark = (at) => {
      if (marked) { marked.classList.remove('at-edge'); if (marked !== docks.left && marked !== docks.right) delete marked.dataset.edge; }
      marked = at && (at.d || at.p);
      if (!marked) return;
      marked.classList.add('at-edge');
      if (!at.d) marked.dataset.edge = `${at.b ? 'b' : ''}${at.l ? 'l' : at.r ? 'r' : ''}`;
    };
    el.addEventListener('pointermove', (e) => {
      if (drag?.on) return;
      if (!from) { mark(edgesAt(e)); return; }
      const { p, d, l, r, b } = from, dx = e.clientX - from.x, dy = e.clientY - from.y;
      if (d) {
        saved.width[sideOf(d)] = Math.round(clamp(from.w + (l ? -dx : dx), WIDTH, Math.max(WIDTH, innerWidth * 0.6)));
        applyWidths();
        return;
      }
      const f = posOf(p);
      if (l || r) {
        const w = Math.round(clamp(from.w + (l ? -dx : dx), FLOAT_MIN_W, l ? from.left + from.w : innerWidth - from.left));
        if (l) f.x = from.left + from.w - w;
        f.w = w;
      }
      if (b) {
        f.h = Math.round(clamp(from.h + dy, FLOAT_MIN_H, innerHeight - from.top));
        if (!stretches(p) && f.h >= need(p)) delete f.h; // as tall as its content: it goes on following it
      }
      placeFloat(p);
      opts.onMove?.();
    });
    el.addEventListener('pointerleave', () => { if (!from) mark(null); });
    el.addEventListener('pointerdown', (e) => {
      const at = e.button === 0 && edgesAt(e);
      if (!at) return;
      e.preventDefault();
      e.stopPropagation();
      touch(at.p);
      mark(at);
      at.p.setPointerCapture(e.pointerId);
      const box = at.p.getBoundingClientRect();
      from = { ...at, x: e.clientX, y: e.clientY, w: at.d ? at.d._width : box.width, h: box.height, left: box.left, top: box.top };
      if (!at.d) Object.assign(posOf(at.p), { x: box.left, y: box.top });
    }, true);
    const end = () => { if (from) { from = null; save(); } };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    // Back to the usual size.
    el.addEventListener('dblclick', (e) => {
      const at = edgesAt(e);
      if (!at) return;
      if (at.d) { delete saved.width[sideOf(at.d)]; applyWidths(); } else { const f = posOf(at.p); delete f.w; delete f.h; placeFloat(at.p); }
      save();
      opts.onMove?.();
    });
  }

  // --- The title bar's menu ---

  function showPlaces(p, at) {
    const items = [], place = placeOf(p), { lock } = info(p), r = p.getBoundingClientRect();
    if (!narrow.matches) {
      if (place !== 'left') items.push({ label: 'Dock left', run: () => moveTo(p, 'left') });
      if (place !== 'right') items.push({ label: 'Dock right', run: () => moveTo(p, 'right') });
      if (place !== 'float') items.push({ label: 'Float', run: () => {
        // Beside its dock, level with where it was.
        const d = dockOf(p), f = posOf(p), w = f.w || Math.round(r.width);
        const h = f.h || (stretches(p) ? Math.round(clamp(r.height, 200, innerHeight * 0.6)) : undefined);
        moveTo(p, 'float', { pos: d ? { x: d === docks.left ? r.right + 16 : r.left - w - 16, y: r.top, w, h } : { x: r.left, y: r.top } });
      } });
      if (isCard(p) && place !== 'hook') items.push({ label: cards[p.id].hookLabel, run: () => moveTo(p, 'hook') });
    }
    if (hasMin(p) && place !== 'hook') items.push(...(items.length ? ['-'] : []), { label: lock ? 'Unlock widget' : 'Lock widget', run: () => setLock(p, !lock) });
    if (!narrow.matches) items.push('-', { label: 'Reset widget layout', run: reset });
    if (items.length) menu(p.dataset.name, items, at);
  }

  // --- The cards ---

  // main.js says whether a card has something to show. With nothing, a docked one stays, with a line
  // saying so, and one that was floated goes back to being hooked for the next time.
  function card(id, has) {
    const p = document.getElementById(id), was = !p.hidden && !p.classList.contains('empty');
    if (!floats) { p.hidden = !has; return; }
    p.classList.toggle('empty', !has);
    if (!has && p._pos && !drag?.on) { p._pos = null; settle(p); }
    p.hidden = !has && !(dockOf(p) && opts.hasModel());
    if (has && !was) { touch(p); placeFloat(p); }
  }
  // A card closed by its button leaves its dock: the next one opens hooked.
  function closeCard(id) {
    const p = document.getElementById(id);
    if (dockOf(p)) moveTo(p, 'hook');
  }

  // --- Setting up ---

  // o: showMenu(title, items, [x, y]); hasModel(); onMove() → a widget or a dock's edge has moved;
  // width: the right dock's width from before the docks kept their own; cards: { id: { sync() → draws
  // the card, having moved; empty: its line with nothing to show; hookLabel: its menu item } }.
  function init(o) {
    opts = o;
    menu = o.showMenu;
    cards = o.cards;
    docks.right = document.querySelector('.side:not(.left)');
    docks.left = document.querySelector('.side.left');
    floats = document.querySelector('.floats');
    load();
    if (!saved.width.right && o.width > WIDTH) saved.width.right = o.width;
    const make = (cls) => { const el = document.createElement('div'); el.className = cls; el.hidden = true; floats.append(el); return el; };
    zones = { left: make('dock-zone'), right: make('dock-zone') };
    line = make('dock-line');
    // The ? and × in every title bar, widgets' and windows' alike, as drawn shapes. Buttons that come
    // with their own icon (the person button) keep it.
    for (const b of document.querySelectorAll(':is(.panel-head, .inspect-head) .panel-actions > .x')) if (!b.querySelector('svg')) b.innerHTML = b.classList.contains('q') ? HELP : CLOSE;
    all = [...panels(docks.right), ...Object.keys(cards).map((id) => document.getElementById(id))];
    for (const p of all) {
      const head = p.querySelector(HEAD);
      p.dataset.name = p.getAttribute('aria-label') || head.firstElementChild.textContent.trim();
      p._moves = [...p.querySelectorAll('[data-min-move]')];
      for (const el of p._moves) { el._home = document.createComment(` ${el.id} `); el.before(el._home); }
      if (hasMin(p)) {
        const b = document.createElement('button');
        b.className = 'x win';
        const close = head.querySelector('[id$="Close"]');
        close.parentNode.insertBefore(b, close);
        b.addEventListener('click', () => toggle(p));
      }
      if (isCard(p)) head.after(Object.assign(document.createElement('div'), { className: 'card-empty fine', textContent: cards[p.id].empty }));
    }
    settleAll();
    narrow.addEventListener('change', () => { if (!drag) settleAll(); });

    // A widget opens or closes wherever main.js shows or hides it. This runs before the page
    // is drawn again, so a widget can start its slide from where it was.
    const opened = new MutationObserver((records) => {
      for (const r of records) {
        const p = r.target, d = dockOf(p);
        if (!isWidget(p)) continue;
        if (floating(p) && !p.hidden && r.oldValue !== null) { touch(p); placeFloat(p); applyWidths(); }
        if (!d) continue;
        if (!p.hidden && r.oldValue !== null) {
          if (!orderOf(d).includes(p.id)) orderOf(d).push(p.id); // first time: the bottom
          arrange(d);
          touch(p);
          fit(d, p, p);
        } else if (p.hidden && r.oldValue === null) {
          closeUp(p);
          fit(d);
        }
      }
    });

    // A widget's content changing height, or a dock's own size.
    const ro = new ResizeObserver(() => refit());
    for (const p of all) for (const c of p.children) ro.observe(c);
    const sizes = new ResizeObserver((entries) => {
      for (const en of entries) { const h = en.borderBoxSize?.[0]?.blockSize; if (h) lastHeight.set(en.target, h); }
    });
    for (const p of all) sizes.observe(p);
    window.addEventListener('resize', () => { applyWidths(); placeFloats(); });

    for (const el of [docks.right, docks.left, floats]) {
      opened.observe(el, { subtree: true, attributes: true, attributeFilter: ['hidden'], attributeOldValue: true });
      if (el !== floats) ro.observe(el);
      bindResize(el); // before dragging, which it takes the pointer from
      el.addEventListener('pointerdown', dragStart);
      // Using a widget makes it the most recent.
      el.addEventListener('pointerdown', (e) => { const p = e.target.closest('.panel'); if (p) touch(p); }, true);
      el.addEventListener('focusin', (e) => { const p = e.target.closest('.panel'); if (p) touch(p); });
      el.addEventListener('dblclick', (e) => {
        const head = e.target.closest(HEAD);
        if (!head || e.target.closest(CONTROLS) || edgesAt(e)) return;
        window.getSelection()?.removeAllRanges();
        toggle(head.parentElement);
      });
      el.addEventListener('contextmenu', (e) => {
        const p = e.target.closest(HEAD)?.parentElement;
        if (!p || !isWidget(p)) return;
        e.preventDefault();
        showPlaces(p, [e.clientX, e.clientY]);
      });
    }
  }

  // Whether a card is hooked, so that main.js keeps it beside what it is about.
  const hooked = (id) => document.getElementById(id).classList.contains('hooked');

  return { init, card, closeCard, hooked, NORMAL, MINIMISED, icons: { help: HELP, close: CLOSE } };
})();
