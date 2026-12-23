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
