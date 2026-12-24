# To test on a laptop

Changes pushed to `develop` from a phone, starting 23 December 2026, that still need a thorough test
on a real graphics card and real models. Tick things off as they are checked, and delete this file
when the list is done.

## 23 December 2026

### Magic trees: lower detail for distant trees (#19)

Trees under about 40 px high on screen are drawn with about a fifth (deciduous) or a quarter (palm) of
the triangles, a grid cell at a time. Coarse shadow maps use the simpler trees too.

Checked so far: the Node tests, the build, and pictures of a 2,000-tree test model (both kinds of tree,
three distances, sun shadows on) drawn by a software GPU with and without the change. Not yet seen on a
real graphics card, or on a real model.

To test (make a model with `node tools/make-tree-test.js`, and set the magic tree on both its blocks):

- [ ] QD2&3 with magic trees: frame time against the 42 ms (30 ms without trees) noted in #19. The
      developer diagnostics now have a "drawn" row: triangles in view, and the share of tree cells simplified.
- [ ] Zoom slowly in and out: is the change visible as a pop? The limits are `LOW_DETAIL_PX` and
      `LOW_DETAIL_BACK` at the top of `src/renderer.js`.
- [ ] Stop with trees near the limit and nudge the view: no flickering.
- [ ] Walk mode through trees, with the sun low: shadows on and under trees, near and far. No dark
      patches on the crowns, and no jump in a shadow's shape that catches the eye.
- [ ] Plan and elevation views, zoomed right in and right out.
- [ ] Hide some trees, then their layer, then undo: they go and come back at both distances.
- [ ] Click distant trees: the right one is selected, and its highlight shows.
- [ ] Shaded, Clay and X-ray views, and ambient occlusion on and off.
- [ ] Sun exposure and Thermal comfort near trees: results the same as on `main`.
- [ ] A model with no magic trees: looks and runs as before.

Seen working on an Android phone (Arm Valhall graphics) with the test model, 23 December.

### Developer diagnostics: fits a narrow screen

Long rows wrap instead of running off the side, and the "drawn" row is shorter.

- [ ] Desktop width: the panel still sits on one line per row, clear of the top bar.
- [ ] With Layers or another panel open, it doesn't get in the way.

### Sun exposure: light reflected from the ground (#23, first part)

Irradiance now includes light reflected from the ground: **Ground reflects** on Analyse (0.2 to start
with), and **Reflected irradiance** under Show on Results. Irradiance and irradiation totals on walls
and undersides are therefore higher than before; level surfaces are the same. Set it to None for the
old totals. Still to do in #23: light from other surfaces, and sun mirrored in glass.

Checked so far: the Node tests, and the demo model in a browser with made-up clear-sky weather (level
surfaces got none, walls half, undersides all of the ground's light).

- [ ] With a real weather file: the same wall and roof in Ladybug, ground reflectance 0.2 and no ground
      in the model, all year. Compare the irradiation.
- [ ] A façade in the open against one in a narrow street. This part takes no account of shade on the
      ground, so is it too high in the street, or under a canopy (**Flip sides**), to be useful?
- [ ] Change **Ground reflects** with results showing: they change at once, with no new run.
- [ ] The readout under the cursor lists the reflected light, and the rows add up.
- [ ] Time in sun is unchanged.

## 24 December 2026

### Radiant temperature: the full radiation balance (#30)

The mean radiant temperature, and so the UTCI, now comes from the whole balance of radiation on the body. **Method** in the
Radiant temperature widget switches back to adding the parts, as SolarCal and Ladybug do. Expect it to be lower in strong
sun: in the demo model, about 6 to 7 °C on the radiant temperature and 1.5 to 2 °C on the UTCI.

Also fixed: the reading could stay on "Working it out…" until something moved, if the sky view finished after the last frame drawn.

Checked so far: the Node tests, and three people in the demo model in a browser, day and night, with made-up weather.

- [ ] Switch **Method** with a person selected: the bars, the person's card, the UTCI and people coloured by UTCI all change.
- [ ] The choice is still there after reloading.
- [ ] The bars add up to Altogether, in sun, in shade and at night.
- [ ] With a real weather file, compare **Parts added** with Ladybug's Outdoor Solar MRT, in the open.
- [ ] Walk about with the widget open: as smooth as before.
- [ ] Place a person and don't move the mouse: the reading appears by itself.

### Radiant temperature: what is behind glass and trees (#31)

A window with something behind it no longer counts as sky. Where the person sees glass or a tree canopy, the view is drawn a
second time without them. The light that glass reflects, and its warmth, now count for the whole pane.

Checked so far: the Node tests, and `glass-test.3dm` (from `node tools/make-glass-test.js`) in a browser, before and after. By
the glazed façade the sky seen fell from 90% to 58%; by the glass screen and under the glass roof it changed by under 1%.

- [ ] `glass-test.3dm`: a person at each red cross. Sky seen, in Thermal comfort's details, is about 58, 88, 84 and 69%.
- [ ] At the façade, change the Glass layer's energy material to one that isn't glass: Sky seen stays about the same.
- [ ] A real building with glazing and some interior, and one without. (Too much skylight by an empty
      one is a known limitation, accepted.)
- [ ] Walk past trees and glass with the widget open: still smooth, on a big model too? The view is drawn twice there.
- [ ] Sky view widget: unchanged (it treats glass and trees as solid).

### Trees: less sun through leaves, and a bare tree (#32)

Deciduous trees in leaf now let 3% of the sun through, not 10%. A new energy material, **Tree canopy, bare**, lets 49% through,
for winter. It is chosen by hand on the tree layers: nothing goes by the date. Conifers stay at 5%.

Checked so far: the Node tests, and in a browser, in the shade of the tree in `glass-test.3dm` on a sunny July day: radiant
temperature 41.0 to 39.5 °C, UTCI 26.1 to 25.7 °C. With the bare tree there, 49.3 and 28.4 °C.

- [ ] Double-click a tree layer and choose **Tree canopy, bare**. A person in its shade gets more sun, and the
      trees turn greyish brown. They still have leaves: is that confusing?
- [ ] Undo puts it back, and the choice is still there after reloading.
- [ ] Trees made by the Vegetation magic material: changing the layer they were drawn on changes them.
- [ ] A winter date with a real weather file, leaves and bare: is the difference believable?

### Widgets: left dock, floating and docking

Every widget can be docked at the right or left, or float. Drag it by its title bar, or right-click the title bar. The object's
and person's cards still open hooked to what they are about, and can now be docked too. See "Where widgets go" in the README.

Checked so far: the Node tests, and the demo model in a browser with a mouse and with simulated touch: undock, dock, reorder,
resize, minimise, reset, reload, a narrow window, and a layout saved by the version before. The view itself hardly draws there, so
how it feels over a moving model has not been seen.

- [ ] Your own layout from before is still there: the order, what is minimised or locked, and the right dock's width.
- [ ] Drag a widget out, and into the left dock. Is it clear where it will land, and does it dock when you didn't mean it to?
      The distances are `LEAVE`, `STRIP` and `PUSH` at the top of `src/widgets.js`.
- [ ] Hold `Alt` over a dock: it stays floating. (Does the browser's own menu get in the way when you let go?)
- [ ] Widgets in both docks on a laptop screen: is enough of the view left?
- [ ] Fill the left dock: the older widgets minimise, and it stays clear of the top bar and the compass.
- [ ] Orbit with an object selected, then a person: the card follows as before.
- [ ] Float the object's card, then select something else without closing it: it stays where you put it. After `Esc`, the next opens hooked.
- [ ] Dock the object's card and click round the model. Do the other widgets move about too much?
- [ ] Double-click a layer with Layers docked left, right and floating: the material window opens beside it.
- [ ] Walk and Drive with widgets in the left dock and floating.
- [ ] Resize a floating Layers and a floating Sun exposure, by the sides, bottom and corners.
- [ ] Results widgets (CFD map, streamlines) with a long legend, floating and in the left dock.
- [ ] A tablet, by touch: undock and dock. On a phone: one stack, as before.
- [ ] Dark theme: the outlines and the line while dragging can be seen.

### Wind at a point: a quick estimate (new widget)

**Tools → Wind at a point**: the wind where the selected person stands, where you are while walking, or under the cursor, at once.
It is on its own: thermal comfort still goes by its wind factor. See "Wind at a point" in the README.

Checked so far: the Node tests, the demo model in a browser, and its accuracy against the CFD widget's own solver (a copy that runs
on the processor) on sites it was not trained on: about 0.2 off in the speed ratio on average.

- [ ] Run **Wind (CFD-lite)** on a real model, then move people about with this widget open and the same wind set in both. It shows both
      figures. Where is it far off: gaps between buildings, corners, courtyards, near a tower?
- [ ] Move the mouse over the ground: the readout keeps up, and says nothing on walls and roofs.
- [ ] A large model: how long "Reading the model…" takes, and whether the page stutters while it does. Hiding a layer reads it again.
- [ ] Walk about with it open: as smooth as before.
- [ ] The rose: does it match what you would expect of the spot? Check the directions on a model whose north is turned.
- [ ] A sloping site: slopes are not taken for walls, and retaining walls over about 2 m are.
- [ ] With a weather file: the wind follows the Date and Time widgets.
- [ ] A model in millimetres.
- [ ] The CFD widget, Thermal comfort and the other widgets give the same as before.
