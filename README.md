# 3DM Viewer

A single HTML file that opens Rhino `.3dm` models in the browser and renders them with WebGPU.
No install, no server, no internet connection: the Rhino file reader (McNeel's rhino3dm,
compiled to WebAssembly) is embedded in the page, and the model never leaves your computer.

## Installation

To use the viewer, there is nothing to install: open the live site, or save its page to use
offline, and follow [Using it](#using-it) below. To build `dist/index.html` yourself, or to work
on the code, see [Development](#development).

## Using it

1. Open the viewer in a current **Chrome** or **Microsoft Edge**: the live site, or a saved or
   built `index.html` (double-click it).
2. Drag a `.3dm` file onto the page, or click **browse for one**.

With no recent files to reopen, which is always the case where the browser can't keep the list
(on phones and tablets, for example), the welcome screen offers **Open the demo model**: a small
site in London with three buildings and two shade canopies, as blocks, built into the page.

The welcome screen lists the last five files opened (in this browser); click one to open it
again, or × to remove it from the list. The browser asks once per session for permission to
read the file again. A file that has been moved or renamed has to be opened afresh.

Click **3DM Viewer** (top left) to return to the welcome screen and open another file. The
model you were looking at stays loaded until another opens: **Back to …** (or Esc) returns to it.
A file can also be dropped onto the page at any time.

The file can be copied anywhere (a project folder, a network drive, an email) and shared as is.

| Action | Mouse / touch | Keys |
| --- | --- | --- |
| Orbit (around the point under the cursor) | Perspective and most named views: right-drag, Alt + left-drag · one finger | |
| Rotate about Z | Top: right-drag around the middle of the window · Elevation: right-drag left or right | |
| Pan (the surface you grab stays under the cursor) | Left- or middle-drag, Shift + right-drag · two fingers · in Top and Elevation also one finger | |
| Zoom (towards the surface under the cursor, slowing to a stop at it) | Wheel · pinch | |
| Focus on a point | Double-click a surface | |
| Zoom extents | Double-click empty space | `F` |
| Rotate the view | Drag the compass (bottom left) | |
| Face north, east, south or west | Compass: click the N or a tick | |
| Pedestrian mode | Camera button: Walk · drag to look · wheel zooms (field of view; in the follow view, the camera's distance) · Walk panel: View · touch: drag on the left half to walk, on the right to look | `4` · `W` `A` `S` `D` or arrows to walk · `Shift` to run · `Space` jump · hold `E` / `Q` to rise / sink · `C` eye level or follow view · `T` torch · `Esc` to stop |
| Lights panel · add a lamp at the cursor · remove added lamps | Toolbar: Tools → Lights | `G` · `B` · `Shift+B` |
| Thermal comfort panel (UTCI where the selected person stands) | Toolbar: Tools → UTCI | `U` |
| Messages about this model · dismiss one or all | Bell, top left (shown while there are any) | |
| Cameras | Toolbar: camera button | `1` Top · `2` Elevation · `3` Perspective · `4` Walk |
| Render mode: Shaded (layer/object colours), Clay, Rendered (materials) | Toolbar: render mode button | `M` cycles |
| Edges · Curves · Magic · Animations · Pictures · Hatches (only when the model has some) · Ambient occlusion · X-ray · Stray geometry (only when found) | Toolbar: render mode button | `E` · `C` · none · none · none · none · `O` · `X` · none |
| Layers · Blocks · Date widget · Time widget | Toolbar | `L` · `K` · `S` · none |
| Weather widget · everything under Weather in the render mode menu on or off | Toolbar: Tools → Weather · its sun and cloud icon | |
| Results files · CFD streamlines | File icon, top left · Toolbar: Results | |
| Settings (theme, developer mode, clear saved data) · About and privacy | Projects menu (**3DM Viewer**, top left): gear · ⓘ, at the bottom | |
| Undo · Redo | Arrows next to the file name | `Ctrl+Z` · `Ctrl+Y` (or `Ctrl+Shift+Z`) |
| Select all visible objects | | `Ctrl+A` (with Layers or Blocks clicked: all its rows) |
| Select by drawing a shape or a rectangle round objects · invert the selection | Toolbar: Tools → Selection | `Shift` adds · `Ctrl` takes out · `Esc` drops the shape |

The foot of the projects menu (click **3DM Viewer**, top left) has **Settings** (the gear) and
**About** (ⓘ): what the viewer is, the libraries and methods it builds on, and what happens to
your data. In short, files are opened and processed in the browser and never uploaded;
preferences are kept in the browser's local storage and projects in its IndexedDB; and the app
makes no requests of its own (no analytics or tracking), except to download a model named in a
`?model=` link.

If the browser's saved data for the site gets into a bad state, opening, reading or attaching files can
stop with no prompt and no error (Edge did this once). The viewer gives the browser a time to answer
each such step (`answerWithin` in `src/recent.js`) and then says what happened, with a **Clear saved
data** button. That button, also in **Settings**, deletes what the browser keeps for the viewer (its
IndexedDB: the recent projects, their file links, thumbnails, attached files and saved views) and
reloads the page; ticking **Also reset preferences** clears its local storage too (preferences, widget
layout, and what is kept for models opened without a project). The files themselves are not touched,
and projects saved as zips can be opened again from them. If even that gets no answer, clearing the
site's data in the browser (the icon left of the address bar, then Cookies and site data) does the same,
and also resets the browser's permissions to read the files.

The **compass** at the bottom left points to north on the screen, from the model's north angle
(click the file name to see or change it), and turns as the view does. Drag it like a dial to rotate the view, keeping its tilt; the drag
carries on outside the compass, where it is easier to control. Click its **N**, or the
tick for east, south or west, to turn the view to face that way, keeping its tilt.

The **camera button** on the toolbar shows the current view and opens a list of Top, Elevation, Perspective and Walk, with any views
saved by name in the Rhino file above them. Top and Elevation are parallel (no perspective) views
that never tilt: Top always looks straight down and Elevation always looks level. Both pan and
zoom, and turn about the Z axis through the middle of the view, by dragging the compass or by
right-dragging: in Top the whole window is a dial, with a large see-through compass marking its middle while you
drag, and in Elevation only the drag left or right
counts. Each camera remembers where you left it, including its rotation: leave one and come back,
or reload the model, and it is where it was (including after walking). The first visit to a camera,
or picking the one you are already in, gives its default, including its rotation: the extents for
the built-in cameras, the saved view for a named one. Top and Elevation start out facing the model's
+Y direction. The rules come from the camera, not its name: a named view that is parallel and looks
straight down moves like Top, one that is parallel and exactly level moves like Elevation, and any
other orbits freely.

Named views are read-only and are matched as closely as this camera allows: the position,
direction, lens and parallel zoom come from the file, and all of the saved frame stays in view
whatever the window's shape. There is no roll, and a shifted frame (a two-point perspective, for
example) is framed by turning towards its centre, so its verticals may converge. A named view
sets only the camera, not the layers.

The cameras, layer visibility, hidden objects and the sun (on or off, date and time, sky, sun path diagram) are
**remembered in this browser** for each model (by file name and size) and come back when you
open it again. If the model has no location by then, the sun stays off. They are not changes to the
model, so they are not undoable and are not written to a saved copy.

**Pedestrian mode** walks round the model at eye height (1.5 m). Pick **Walk** in the camera
list, or press `4`, from any view. Then, as in
Street View, the figure follows the cursor and a soft yellow circle marks the surface under
it. Click to start there: the view fades through black and you stand on the ground at that
spot, looking level in the same direction. Click a wall and you stand at its foot, on your side,
as a lamp is placed with `B`. Until you click you can still orbit, pan and zoom; `Esc` or another
camera cancels. If a perspective camera is already within 3 m of the surface below it, there is
no choosing: after the same fade, you start walking where you are. Once walking, the
camera follows the
ground, climbing slopes and anything up to 1 m high (steps, kerbs, low walls); anything between
1 m and head height blocks the way, and you slide along it. Over a drop you pause for a moment
(so small gaps between floors in a model don't trip you up) and then fall; landing after a real fall brings the view back to the horizontal, first jerking it down unless it already points 20° or more below. The view bobs gently as you walk or run on the ground. A fall with nothing
below returns you to where you last stood, with the controls locked for a second. Only what is
shown counts: hidden objects and layers are walked through, and so is vegetation (layers with
the Vegetation magic material). The mouse wheel zooms by narrowing or widening the field of
view, from 10° to 75°; it goes back to normal when you stop walking.

`Space` jumps (about 0.6 m, then gravity brings you down). Holding `E` rises and `Q` sinks
at a steady 2 m/s (6 m/s with `Shift`), ignoring gravity while held; letting go of `E` drops
you again, and `Q` stops on the ground.

The **follow view** (**View** in the Walk panel, or `C` to switch) shows a figure of you from a
camera behind and above it, as in many games, instead of seeing from your eyes. Dragging swings
the camera round the figure, and it stays where you leave it; the keys walk the way the camera
looks, as at eye level, and the figure turns to face the way it goes. The wheel moves the camera
nearer or further (1.2 to 20 m; 5 m to start with). Anything solid between the camera and the
figure (a wall, a ceiling, the ground) brings the camera in front of it, and it goes back out
once clear; trees don't. The figure moves with you: it strides in time with the ground it
covers, breaking into a run at running speeds, leans into turns, tucks its legs on a jump,
throws its arms out as it falls, crouches on landing (deeper the further it fell), hovers with
its legs trailing when flying, and breathes and shifts its weight when standing still. It takes
the colour of the person you walk as, and casts shadows. The view is remembered with the other
walk settings. The comfort widgets, the torch and stopping as a person still go by where you
stand and the way you face, not the camera.

On a touch screen, a faint thumb stick sits at the left. Drag anywhere on the left half of the view to walk: the stick comes up under your finger, slow near its middle and full speed at its rim, and pushing well past the rim runs. Drag on the right half to look; both thumbs can work at once. A tap on either half still selects.

Starting a walk opens the **Walk panel**. Closing it does not stop walking; pick Walk in the
camera list again to bring it back. Its **Speed** slider sets the walking speed, 0.5 to 15 m/s
(1.4 m/s to start with; Shift runs at three times it), and turns collision
detection off for walking through walls in demonstrations (you still follow the ground and
climb steps). **Fly** turns gravity off, lifting you about 5 m after a quick crouch if you are standing: you hover wherever `E` and `Q` leave you, stay level
when you walk off an edge, and land when the ground rises to meet you (`Space` does nothing
while flying). Whether you are standing in sunlight shows in the
[Thermal comfort](#thermal-comfort) panel. The settings are remembered in this browser, and the panel's **?** button lists the controls. Walking is not recorded in the undo history. Picking another camera stops it, through the same
fade, and goes to that camera; `Esc` goes back to the camera you started from. Press `T` while
walking for a torch: a spot light held at chest height that points where you look and casts
shadows (see [Lights](#lights)).

**Undo and redo** cover changes to the model, as in Rhino: layer colours, materials and magic
materials, object colour and material sources, moves to another layer, the north angle and Revert.
View changes, date and time, hiding objects, turning layers on or off and the site location
(a viewer setting, not part of the model) are not recorded. Dragging a slider or colour
picker is one step. The history starts afresh each time a file is opened.

The filter box at the top of the Layers and Blocks widgets narrows the list to names
containing what you type. In Layers, a matching layer shows with the layers above it, even inside
a collapsed one.

In the Layers and Blocks widgets, click a row to select it, Ctrl-click to add or remove a row, and
Shift-click to select a run of rows. An eye (open when shown, closed when hidden) or right-click
on a selected row acts on all the selected rows. Show/hide ticks are drawn as an eye throughout,
in the CFD results lists and the Results menu too.

Clicking in the Layers or Blocks widget gives it the keyboard first (its title is underlined), until
you click in the view: `Ctrl+A` selects all its rows, the up and down arrows move the selection
(`Shift` extends it), `Space` shows or hides the selected rows, `Enter` opens their window and
`Esc` clears the selection. Other keys, such as `F` or `Ctrl+Z`, still reach the model.

In the Layers panel, Shift-click an eye to isolate that layer. Layers start with the
visibility saved in the file. Right-click a layer for:

- **Select objects**: the visible objects on that layer (the count is shown).
- **Select sublayer objects**: the visible objects on that layer and all its sub-layers
  (only for layers with sub-layers).
- **Move selection to this layer**: puts the selected objects on that layer (the count is those
  not already on it). Their colour and material follow the new layer where they come from the
  layer. A block instance moves on its own; the objects inside the block keep their layers, as in
  Rhino. Objects moved to a layer that is off leave the selection. Only layers that hold objects
  are listed, so a move goes to one of those.
- **Edit material** (**Edit colour** in Shaded view): the window below, for the selected layers.

Double-click a layer's row to open its colour or material window; the square only shows it. Opened
from a selected row, the window sets all the selected layers at once: a change sets only the
setting changed, so each layer keeps its other settings, and a setting that differs between them
shows as Mixed until it is changed. The window follows the selection while it is open.

The Blocks widget appears for models with blocks. It lists each block definition that has an
instance, including those only used inside other blocks, with its number of copies in the model
(a sub-block used 3 times in a block placed 10 times has 30). Right-click a block for:

- **Select instances**: its visible top-level instances.
- **Select sub-blocks**: adds every block inside it, at any depth, to the selected rows.
- **Sub-element setting**: as clicking its tag or double-clicking its row.

Closing a block's eye hides every copy of it, like turning a layer off: a copy shows only if it
and every block around it are shown. A row is dimmed when none of its copies can show because of the
blocks around it. Block visibility is separate from **Unhide all**, is remembered with the view,
and is not undoable or saved in a copy.

The tag on each row is the block's sub-element setting, for where the objects directly inside the
definition get their colour and material. It belongs to the definition, as in Rhino, so it is shared
by all its instances:

- **default**: as in the file.
- **byParent**: from the block instance. If the instance is set to By object, its object colour is
  used; to follow its layer instead, select the instance and set its Colour to By layer.
- **byLayer**: from each sub-element's own layer, not the layer of the block instance.

The setting doesn't reach sub-blocks unless you click **Apply setting to sub-blocks**, which copies
it down to every block inside, once; the latest setting wins for a block with several parents. It
can be undone, and it is written into a saved copy. Layer visibility is not affected: a sub-element on
a layer that is off stays hidden.

The same window can choose a **magic block**: geometry from the viewer's built-in library that
replaces every instance of the block, for example a nicer tree for a simple tree crown. The library
has a placeholder deciduous tree and a palm tree. Each instance is sized uniformly to the height of its
block's box. A tree also needs ground to grow from, so its box reaches down to the highest visible
surface below the box's centre (vegetation doesn't count), and stops at its own bottom if there is
none: a canopy drawn floating, without a trunk, gets one down to the ground. Hiding or showing what
is below moves it to match. The ground is found a tile of the model at a time (about 100 m square),
each drawn once from above, so thousands of trees take a few passes (`groundBelowMany` in
`src/renderer.js`). A **flat** block, under 0.1 m tall, is a tree drawn in plan round its trunk: it
is sized uniformly so the foliage is as wide as the block (the average of its two sides, as scaled
by the instance), and stands at the middle of its bottom, with no ground looked for. Trees also get
their own fixed turn. The
leaves and trunks are on the **Magic blocks** layers, which appear in the Layers panel while in use.
The tag then reads "magic", and the sub-element setting doesn't apply.

Magic trees are drawn in **low detail** where they are small: about a fifth of the triangles for the
deciduous tree and a quarter for the palm, over the same vertices. The model is split into a grid of
cells (up to 32 across), and all the trees in a cell change together once the tallest would be under
40 pixels high on screen, and back at 48, so a view near the limit doesn't flicker. Shadow maps
choose for themselves, by how many of their texels a tree covers (`pickDetail` and `shadowDetail` in
`src/renderer.js`). Only the picture changes: picking, sun exposure, thermal comfort and the ground
lookup always use the full trees. The developer diagnostics show how many triangles the view draws and
what share of the cells with trees have simplified ones.

Widgets close with their × button or from the toolbar. Layers and Blocks can be open together,
sharing the height the other widgets leave.

**Where widgets go.** A widget is docked at the right or left of the window, or floats over the view.
They start in the right dock; the left one is empty until you put something there.

- **Undock.** Drag a widget sideways out of its dock by its title bar, and drop it anywhere.
- **Dock.** Drag it over a dock, or up against that side of the window. A line shows where it will go
  among the widgets there; an empty dock shows as an outline while you drag. Hold `Alt` to keep it
  floating.
- **Menu.** Right-click the title bar for **Dock left**, **Dock right**, **Float** and
  **Reset widget layout**, which puts everything back as it was to start with.
- **Resize.** Drag the inner edge of a dock to change its width, or the sides, bottom or bottom corners of a
  floating widget. Double-click the edge for the usual size.
- **Object and person cards.** The card for a selected object or person starts **hooked**: it opens
  beside it and follows as the view moves. It can be floated or docked like any widget. Floated, it stays put
  until it closes, and the next one opens hooked. Docked, it stays docked, and says so when nothing is
  selected; its × button, or **Hook to object** or **Hook to person** in the menu, undoes that.

A floating widget is kept inside the window, and the one used last is in front. On a phone, or in a
window under about 720 px wide, there is one stack of widgets, and each goes back to its place when
there is room.

Widgets can also be arranged within a dock:

- **Minimise.** The **_** button minimises a widget and the **□** button restores it. Double-clicking
  the title bar does the same. Each widget has its own minimised design:
  - **Weather** keeps one row of readings: temperature, humidity and wind, or the sun's without a
    weather file.
  - **Thermal comfort** keeps its UTCI reading, with whether the camera is in sunlight or shade in
    place of the stress category.
  - **Sun exposure** keeps its switch, progress and legend.
  - **CFD streamlines** and **CFD map** keep their switch and legends.
  - **Layers** and **Blocks** keep a list up to 300 px tall, without the filter.
  - **Lights**, **Walk** and the object and person cards keep their title bar. Walk's **Exit** stops walking, in either state.
- **Making room.** When the open widgets need more height than their dock has, the ones used least
  recently are minimised. They are restored when room comes back. If that still isn't enough, the
  dock scrolls. Floating widgets are left alone.
- **Lock.** Right-click the title bar to **Lock widget**, which keeps the widget minimised or open as it
  is. Its button then looks pressed in, showing the state it holds: **_** for minimised, **□** for
  open. Right-click again to unlock it.
- **Reorder.** Drag a title bar up or down to move the widget in the stack. A widget opened for the
  first time goes to the bottom of the right dock, and one opened again goes back to its place. A widget grows as it
  opens and shrinks and fades as it closes, and the widgets below slide with it.

The layout is remembered for every model: each widget's place, order, size, state and lock, and the docks' widths.

**Magic materials** give common site elements a look a plain colour cannot: animated water,
glass reflecting the sky, foliage that varies from tree to tree. Each layer has one, set in
its material dialog (double-click the layer's row in Rendered view):

- **Auto** (the default): the layer is matched by name. The layer's own name is tried first,
  then its parent layers' names, then the name of its render material. The match is shown as
  a small tag after the layer name (e.g. *auto: vegetation*) and explained in the dialog.
- **Always off**: no magic material, whatever the name.
- **Water, Glass, Vegetation, Grass, Road, Paving, Ground, Whitewashed concrete, Concrete,
  Red masonry**: always this one.

Like any layer material, a magic material reaches only objects whose material comes from
that layer ("By layer", or "By parent" inside a block instance that takes it from the layer).
Blocks are not matched by their names: the parts of a tree block use the magic material of
the layer their material comes from.

Surfaces without a magic material also get a faint **natural variation** in Rendered view, so
walls and roofs look less like a CAD model:

- slight blotchy discolouration (a few metres across, stretched downwards on walls, as
  weathering streaks run);
- a fine grain that shows close up;
- highlights that break up across a surface instead of shining evenly (visible on layers
  with a glossy energy material, such as metal).

The variation is worked out in 3D at each point, in metres, so it needs no texture coordinates
and looks the same scale in any model units. Fine detail fades out as it gets smaller than a
few pixels, so distant surfaces don't shimmer as the view moves. Grass, road, paving and ground
use the same noise for their larger-scale variation, so it also wraps evenly over slopes and
embankments.

The **Magic ✨** item in the render mode menu turns magic materials on and off, natural variation
included. When off, the effects go, and so do the colours a layer takes from its magic material
(its energy material's, below): everything renders with its plain material colour. Energy
materials are not changed. Clay view shows only the magic water, and leaves everything else in
clay.

A magic material is an effect, not a colour: it varies around the layer's colour, the **base
colour** in the dialog. Vegetation varies around it from object to object, and grass, road,
paving and ground across the surface. Pick any colour (pink for cherry blossom, say) and the
variation is kept. For water it is the colour of the water body, and for glass the tint (the sky
reflection stays). Until you change it, the base colour is that of the magic material's own
energy material (below), which keeps the colours magic materials have always had.

| Matches (start of a word) | Look |
| --- | --- |
| water, river, canal, lake, pond, sea, stream, reservoir, harbour | Animated water: ripples, sky reflection, sun glint |
| glass, glazing, curtain wall, window | Blue-grey glass reflecting the sky |
| tree, vegetation, planting, foliage, hedge, shrub, bush, woodland | Smooth-shaded foliage, varied greens |
| grass, lawn, turf, meadow, green space, soft landscape, pitch | Natural grass with subtle variation |
| road, carriageway, asphalt, tarmac, highway, parking, rail | Dark asphalt |
| pavement, paving, footway, footpath, walk, public realm, plaza | Light warm stone |
| terrain, land, soil, ground, topo | Warm earth |
| whitewash, limewash, white concrete, white render | Clean white wash, gently uneven, as when nearly new |
| concrete, precast, in situ, cast in place, cement | Grey concrete: cloudy patches, aggregate speckle and pour lines close up |
| brick, masonry | Red brick in stretcher bond close up, each brick a slightly different shade |

Where surfaces of these types nearly coincide or cross (a road draped over terrain, say), the
viewer gives hard surfaces display priority: water, road and paving show in front of grass,
and grass in front of ground/terrain. This follows each layer's magic material, even with
Magic off.

**Energy materials** say what a layer's surfaces are made of, for how they reflect sunlight and
take up and give off heat: the [radiant temperature](#thermal-comfort) uses them for the surfaces
the person sees, and for the sun through glass and tree canopies (Sun exposure does not yet).
Each layer has one, set in the same dialog (double-click the layer's row, in any view):

- **Auto** (the default): the layer's magic material's own energy material (below), whether or
  not magic materials are shown; with no magic material, or one without its own, **Concrete,
  unfinished**. The dialog says which, and why.
- Or any of the library's 41 materials, in seven groups: ground and paving, vegetation and
  water, masonry and concrete, render and stone, metal and glass, roofing, timber.

The dialog shows the material's share of sunlight reflected (and let through, for glass and tree
canopies), its emissivity and density; the object inspector shows each object's. An object takes
the energy material of the layer its material comes from ("By layer", or "By parent" inside a
block), or, when it has a material of its own, that of its own layer. A choice is remembered with
the model's other changes, can be undone, and is written into a downloaded copy of the .3dm as
the layer's `EnergyMaterial` user text, which Auto then follows when the copy is reopened.

An energy material also has a look: a colour, gloss and opacity (only glass is see-through).
Choosing one gives the layer that look in Rendered view, so a layer of buff brick looks buff.

| Magic material | Energy material |
| --- | --- |
| Water | Water |
| Glass | Glass, clear |
| Vegetation | Tree canopy, deciduous |
| Grass | Grass |
| Road | Asphalt, aged |
| Paving | Concrete paving |
| Ground | Soil, dry |
| Whitewashed concrete | Render, white |
| Concrete | Concrete, unfinished |
| Red masonry | Brick, red |

Vegetation is always taken as in leaf (3% of the direct sun gets through), whatever the date. For
winter, choose **Tree canopy, bare** (49%) on the tree layers. It changes the calculations and the
colour, not the shape of the trees.

Each material has a conductivity, density and specific heat (how it conducts and stores heat), a
typical thickness, its solar reflectance (albedo), solar transmittance and thermal emissivity, its
evaporative share (how much of the sunlight it takes up goes into evaporating water: about 0.6 for
grass and trees, 0.5 for water, 0.4 for sedum, 0.3 for moist soil, from typical daytime Bowen
ratios; 0 for dry surfaces), and a kind: vegetation, water (stirred, so all its depth stores heat),
glazing (lets sunlight through, not long-wave) or solid. The values are typical ones from published ranges, not those of a product: conductivity,
density and specific heat from ISO 10456 and CIBSE Guide A; solar reflectance and emissivity from
Oke's *Boundary Layer Climates* and the Lawrence Berkeley National Laboratory Heat Island Group's
pavement and roof measurements; metal emissivity from Akbari and Konopacki; tree canopy
transmittance from measurements of direct sun through urban trees; Bowen ratios from Grimmond and Oke's
and others' measurements. `src/energymaterials.js` lists them, with
each material's sources.

The keyword lists are at the top of `src/materials.js`; edit them to match your own layer
conventions and rebuild. Independently of the rules, Rendered mode ignores Rhino's gloss
settings (gloss comes from energy materials, such as metal and glass), uses filmic tone mapping, varies the shade of each building slightly,
and fades distant geometry into a light haze. Water ripples animate while you interact and
pause after 15 seconds idle.

**Layer colours and materials.** Each layer's square in the Layers panel shows what that view
uses: in Shaded (and Clay) view, the layer's **display colour**; in Rendered view, its
**material**. Double-click the row, or right-click it and choose **Edit colour** or
**Edit material**, to change that one:

- In Shaded view: the display colour.
- In Rendered view: the magic material and energy material (see above), and the colour.

The colour shows where it comes from. In Rendered view that is the first of:

1. **Set by user**: a colour you picked.
2. **From energy material**: the energy material chosen for the layer.
3. **From magic material**: with Auto, the magic material's own energy material (Magic on only).
4. **From the file**: the layer's Rhino render material (its colour, or PBR base colour).
5. **Default**: no material in the file, the plain off-white model colour. Its energy material is
   still Concrete, unfinished.

In Shaded view it is the layer's display colour, from the file or set in the viewer. Click the
colour to pick another; **↺** beside it, shown once you have picked one, puts back the colour
the layer would otherwise have. A colour you picked stays when you choose another magic or
energy material. Transparency comes from a chosen energy material (glass), else the
magic material (opaque, as its effect draws glass and water), else the Rhino material.

As in Rhino, a layer setting changes only objects whose colour or material source is
"By layer" (or "By parent" on a block whose instance takes it from the layer). When objects on
the layer have their own colour or material, the dialog says how many and offers to select
them, so you can switch them to "By layer" in the object panel. Edited squares get a blue ring;
*Reset to file* removes the layer's settings (the magic and energy materials go back to Auto).

**Object colours and materials.** The object panel shows a **Colour** source in Shaded view
(By layer, By object, By parent, By material) or a **Material** source in Rendered view (By
layer, By object, By parent). "By object" adds a colour picker or a list of the file's
materials. With several objects selected, a source that differs between them shows as *Mixed*,
and a change applies to all of them. On a block instance the source applies to the parts inside
it that are set to "By parent".

All of these changes, and the north angle, are **remembered automatically** in this browser for
each model (by file name and size) and restored when you open it again. **Download .3dm** in the file properties
(click the file name) writes a *copy* of the .3dm with them: layer colours, a Rhino material
for each layer material set in the viewer (assigned as the layer's render material),
changed object colour and material sources, block sub-element settings and magic blocks. Top-level instances of a block with a magic block are removed, and an instance of a new definition holding it takes the place of each, on the same layer. No existing block definition changes, so instances inside other blocks stay as they are, and the viewer says which. Your original file is not touched. Materials with a magic material are named after it (e.g.
"Water – 010_WaterBody"), so Auto matches them again when the copy is reopened. "Always off"
is not saved in the copy.

**Inspect and hide objects.** Click a surface or mesh to select the whole object (a block
instance is one object) and show its type, block name (click to find it in the Blocks widget), layer (click to find it in the Layers
panel), material, size, triangle count, Rhino user text and ID (click to copy). Shift-click
adds or removes objects; with several selected the panel summarises types, layers, overall
extent and triangles. **Hide** (or `H`) removes the selection from view, including its edges,
curves and shadows; a floating **Unhide all (n)** button brings everything back. `Esc` clears
the selection. Curves and points are not clickable, but a shape drawn with the Selection widget
(see [Selection](#selection)) selects them.

**File properties.** Click the file name (top left) for the file's statistics (size, units,
objects, triangles, curves, block instances, layers, location, anything not shown) and the
changes made in the viewer. It also has the model's **north angle**, as in Rhino: degrees
anticlockwise from the model's +X axis to north, so 90 means +Y is north. It comes from the
file's Sun settings or Earth anchor point, or is 90 when the file sets neither. From there,
**Download .3dm** saves a copy with your colour, material and layer changes, and **Revert changes**
puts everything (layer colours and materials, object colours, materials and layers, the north angle,
hidden objects and layer visibility) back to how it is in the file. The cameras stay where they are.

**Pictures** (on by default): images embedded in the file, such as those placed with the Picture
command in Rhino, are shown on their surfaces, as they are and unlit. Turn **Pictures** off in the
render mode menu to show only the plain surfaces. They are not shown in X-ray mode.

**Hatches** (on by default): Rhino's hatches (filled areas) are filled solid in their display
colour, whatever their pattern; some models draw roads, paving and plots with them rather than with
surfaces. They count as surfaces: you can walk on them and the analyses see them. A hatch is drawn
a few millimetres above its plane, so it shows over a surface in the same plane, and a hatch brought
to the front in Rhino over one sent to the back (`HATCH` in `src/extract.js`). **Hatches** in the
render mode menu, listed only when the model has some, turns them off. rhino3dm gives a hatch's plane
but not its boundary, so the boundary curves are read from the hatch's encoded data and filled with
[earcut](https://github.com/mapbox/earcut) (`src/hatch.js`).

**Stray geometry**: a model more than 100 km across is almost always a site with a few objects left
far from it by mistake (a line 100 km up, a point at 0,0 in a model in site coordinates). When one
opens, the objects reaching more than 50 km from the middle of the model (the median of all the
objects' centres, in all its files together) are hidden, and a message says how many. They are left
out of zoom to fit, shadows and the rest too. **Stray geometry** in the render mode menu, listed only
when there are some, shows them again. Such a model's coordinates are also measured from that middle,
not from the middle of its bounding box, so that geometry on the site stays precise (`src/extract.js`,
`findStrays`).

**Ambient occlusion** (`AO`, on by default) adds soft shading where surfaces meet: wall
bases, courtyards, under canopies. It is screen-space (SSAO), so its radius scales with the
view; it is worked out at half the window's resolution, and switches off in X-ray mode. It is
computed from the true (faceted) surfaces, so the
smooth shading of foliage does not darken the outlines of tree canopies. It also softens
edges: the light rolls round each corner as though it were rounded by a few centimetres (never
less than 2 pixels on screen), outside corners catch a little more light, and faceted curved
surfaces look smoother. Glass and vegetation keep their sharp edges. In the Rendered view with
the sun on, edge lines are fainter and thin out further with distance.

## Location and weather

The pin at the top left shows the site location: grey **Set location** when nothing sets
one, or a red pin and the place name (or coordinates) when something does. Click it to open
**Set location** (its **?** button explains the choices), which has three sources:

- **Weather file (EPW)**: the location from the weather file, named from the file (e.g.
  "Riyadh Khalid, Saudi Arabia"). **Choose EPW file…** or **Replace…** opens the Weather
  file dialog (below).
- **Custom location**: type a latitude and longitude (the UTC offset follows the longitude
  until you type one), or choose from about 60 cities (standard-time UTC offset, without
  daylight saving; the list is in `src/cities.js`).
- **Rhino file**: the open model's Sun settings (Rendering panel → Sun) or, failing that,
  its Earth anchor point.

The source in use is outlined and marked **In use**; any other source with a location has a
**Use this location** button to switch to it. A new weather file or custom location is used
straight away. Until you choose, the first that is set is used: custom location, weather
file, Rhino file. With none, there is no location: the sun cannot be turned on, and trying
shows a warning with a link to Set location. Location changes are not part of undo.

The **weather button** next to the pin (a sun behind a cloud) opens the **Weather file**
dialog. The icon is in colour when a weather file is loaded, with the file's name in its
tooltip, and greyed out when there is none. Choose an EnergyPlus weather file (`.epw`), or
drop one onto the window; **Replace…** loads another and **Remove** takes it away. It gives
the weather in the Weather widget and, when it has a latitude and longitude, the location.

The **results files button** next to it opens the **Results files** dialog, which lists the
files added to the model and the parser that read each. **Add results file…** adds another, and
so does dropping one onto the window; × removes one. Results files are only read. Like the weather
file, a copy of each is kept with the model and comes back when you reopen it from Recent files,
so to update one, remove it and add the new version.

Once a file has been read, **Results** appears on the toolbar. In its menu, each item opens or closes
its panel, and is coloured while the panel is open; the item's eye is the same as the switch on
that panel's title bar, showing or hiding what it draws. **CFD streamlines** opens a panel listing the streamlines in the file, with the polylines of each nested under it, as sub-layers
are under a layer. Each has an eye, and closing a streamline's eye hides all its polylines; the
switch on the panel's title bar shows those with an open eye, or nothing. They're drawn as polylines in the file's coordinates,
scaled to the model's units, with each segment coloured by the velocity at its start, on the Lawson
comfort criteria.

Its **CFD map** item opens a panel for results on a surface, drawn from the file's nodes and faces,
which needs no change to the model. Each map has its results nested under it, one chosen at a time,
and an eye to hide it; the switch on the title bar shows those with an open eye, or nothing. Below the
list are the colour scale's legend and **Move up or down**, from 10 m down to 100 m up. Hold the mouse over
a map and a panel follows it with every result at that spot, worked out between the nodes. Faces
touching a node that lacks the chosen result are left out, rather than shown in a colour that means
something else.

Colour scales come from `src/colourscales.js`, so a kind of data looks the same wherever it appears.
They have fixed values and don't stretch to fit a file. Where there are several, the dropdown under
the legend picks one, which the viewer remembers and uses everywhere, the Thermal comfort panel
included:

| Data | Scales (default first) |
|---|---|
| UTCI | Blue, green, red bands · off-white in place of the green · also a darker off-white in place of the orange (26 to 32 °C) · continuous |
| Wind speed | Lawson comfort criteria, in bands · continuous |
| Relative humidity | Continuous, off-white at 0 to blue at 100 |
| Temperature | Continuous, blue at −20 °C, light grey at 10 °C, red at 40 °C |
| Time in sun (sun exposure) | Magma (matplotlib's), continuous from 0 to 100% |

A column that is none of these gets a blue to red scale across its own range, leaving out the
extremes.

A CFD map file is a `.csv` with `[Name]`, `[Data]` (node number, X, Y, Z and any results) and
`[Faces]` (three or four node numbers) sections.

A CFD streamlines file is a `.csv` with `[Name]`, `[Data]` (node number, X, Y, Z and velocity) and
`[Lines]` (pairs of node numbers) sections. Parsers live in `src/results.js`: each file goes to
each parser in turn until one recognises it.

### The Date, Time and Weather widgets

The toolbar's **Date** and **Time** buttons show the date and the time (for example **9 June** and
**09:00**). Click them (or press `S` for the date) for the **Date** and **Time widgets**: the date
and local time that the sun, the sky, the weather and the Thermal comfort widget all follow. Each
widget's title shows its value, and the Time widget's its offset from UTC and a clock whose hands
show the time. A button in each (right of the slider, or at the top right over the picker) switches between a slider and a picker: for the date, a
calendar a month at a time; for the time, a clock face, as on a phone. Pick the hour (00 to 11
round the outside, 12 to 23 inside) and it moves on to the minutes, to the minute (labelled every
5). Click or drag round the face, or use the arrow keys. A click sets the date or time at once.
Right-click the date (its toolbar button or slider) to jump to a solstice or equinox, or the time
(likewise) for solar noon. The **+** in either menu adds the date or time showing to it, kept in this browser for every
model and project, and the **×** beside an added one removes it. ▶ in the Time widget
runs the time from sunrise to sunset. The date has no year: sun positions change too
little from year to year to matter here (2017 is used). When the file has Rhino Sun settings, they
set the starting date and time. The time is the location's clock time, shown with its offset from
UTC (e.g. UTC+3 for Qatar).

Click **Tools → Weather** on the toolbar for the **Weather widget**, at the Date and Time widgets' date and time.
Its title has the weather file's sun and cloud icon and, without a weather file, an **Add EPW**
link (or **Set location** without a location either: the location dialog takes a weather file
too). Readings, three to a row, each with an icon (hover for more):

- **The sun**, with a location: sunrise and sunset; the sun's altitude, drawn as the sun on a ray
  up from the horizon; and its azimuth, drawn as the sun round a compass with north up.
- **The weather**, with a weather file: air temperature, relative humidity and the wind speed,
  with a compass arrow pointing the way the wind blows (north up; hover for the direction it
  comes from); then the cloud cover, the global horizontal radiation (hover for the diffuse) and
  the direct normal radiation. Values are interpolated between the file's hourly records, each
  taken as the middle of its hour.

What the weather draws is under **Weather** in the render mode menu (the toolbar button that
names the render mode, such as **Rendered**). Each item is independent of the others. Items
needing a location or a weather file that the model doesn't have are hidden, and so is the whole
section without a location. One that cannot show for another reason is greyed out, and its
tooltip says why:

- **Sun** (needs a location): the sun's light and shadows, and the moon's at night.
- **Sky** (needs a location): the sky behind the model, from day to starry night. Off, or
  without a location, the background is plain white, for screenshots for reports. The light on
  the model is the same either way. With the Sun off the model keeps its usual light, so the sky
  is never darker than dusk.
- **Clouds** (needs a weather file): the file's clouds, in the sky and, with the Sun on, as
  shadows on the model. A cloud speed slider shows under it while they are on.
- **Haze** (needs a weather file): the file's radiation, beyond what the clouds account for. It
  dims the sun and sets how bright the sky's light is (see below).
- **Sun path diagram** (needs a location, in perspective views).

The switch on the widget's title bar, and the sun and cloud icon on the Weather button in the Tools menu,
turn all of these off and on again without changing the ticks. The ticks, the switch and the date
and time are remembered for each model in this browser.

### Clouds and daylight

With a weather file loaded, the clouds and the haze show the weather in the sky and the light.
Without them, the sky and the light are a clear day's, as without a file.

- **Cloud cover** comes from the file's total sky cover (tenths), which nearly every EPW has,
  day and night, and which in most files comes from observations. Where it is missing or does
  not look like observations (not whole tenths, or never changing), it is estimated by day
  from the share of diffuse light (diffuse over global horizontal) and filled in overnight; the
  panel says "from radiation". That estimate is rough (about 2 tenths out on average for
  Leeds), and low for broken cloud, which barely dims the sun.
- **The sun's strength** (Haze) follows the direct normal irradiance against a clear sky's (Meinel,
  with the Kasten & Young air mass), so an overcast hour has faint, soft shadows and a hazy
  desert sun is a little weaker, whatever the cloud cover says. Of the direct light lost, the
  cloud shadows (below) take about 0.9 × cover on average, and an even dimming the rest, which
  stands for haze. **The sky light** (Haze too) follows the diffuse horizontal irradiance against about an
  eighth of a clear sky's global (Haurwitz): overcast skies light the model more evenly. Near
  sunrise and sunset, where these ratios mean little, the cloud cover decides.
- **Cloud shadows** fall on the model in every view: each lit point looks up towards the sun
  (or the moon) to the cloud layer, which is fixed above the model, so the shadows come from
  the clouds overhead and drift with them. Under a cloud the direct light drops to a tenth.
  They use four octaves of the sky's noise, so they are softer than the clouds' edges.
- **The sky** greys over as the cover closes in, and in perspective views a cloud layer 1.5 km
  up is drawn from fractal noise, with as much of the sky covered as the file says. The clouds
  are white with bright edges towards the sun, grey where thick, warm underneath at sunset and
  moonlit at night, and hide the stars. The sun is hidden when a cloud is in front of it, which
  is exactly when the camera stands in that cloud's shadow.
- **The clouds drift with the wind**, from the file's wind direction at its speed times the
  cloud speed slider beside **Clouds** (0-100, 10 to start with; 0 stops them). The wind is measured 10 m
  up, while clouds sit higher where it blows harder, and a larger multiplier also makes the
  drift easier to see. Like the water ripples, they stop after 15 s without input, or at once
  with **Animations** off in the render mode menu, which saves the graphics card work on large
  models when the view is still. While only the clouds move, or the ripples, frames are drawn
  about 30 times a second, and the sun's shadow maps and the ambient occlusion are kept from
  the last frame rather than drawn again, so a drifting frame costs little more than the main pass.

Reflections in water and glass show the sky's colours without the clouds. Rain, fog and dust are not shown: EPW
precipitation and present-weather fields are too unreliable (Leeds TMYx, for one, reports
moderate rain in over a third of its hours, with rainfall recorded in very few of them).

**The custom location, the weather file and your choice belong to one model.** Setting any
of them links it to the open model's entry in **Recent files** (shown there as "custom
location …" and "weather …"; a copy of the weather file is kept, so it reloads without
asking for permission again), and they come back when you reopen that model from the list
or drop it again. Opening any other model clears them, even one with no location of its own.
Models opened another way (the plain file input, a `?model=` link) have no entry to link
to, so these last only while they are open.

## Sun and shadows

**Sun** under Weather in the render mode menu (on by default) lights the model by the sun with cast shadows, at
the Date and Time widgets' date and time. In perspective views the sky shows the sun itself, and both
follow the time of day: a low sun turns orange-red with a warm glow along the horizon, the
sky darkens through twilight, and at night the stars come out (placed for the location, date
and time, so they turn through the night) and the model is lit by a dim blue night light.
The moon is shown in its real position and phase (lit on the side facing the sun), and once
the sky is dark it lights the model and casts soft shadows, brighter towards full moon.

- **Sun path diagram** draws the sun's path on the sky, in perspective views and with the sun on or
  off: the 21st of each month (pairs of months with nearly the same path share an arc), a line for
  each clock hour through the year, and the horizon with its compass points. The Date widget's
  date is picked out in yellow, with a ring where the sun is at its time. The model hides it, as
  it would the sky. Orthographic views have no sky, so it does not show there.

Sun positions use the NOAA solar position equations (with refraction), which match
published sunrise/sunset times to within about a minute. This is a visual study tool, not a
validated daylight or solar analysis. Shadows fall only on the model's own geometry: where
there is no ground modelled, there is nothing to receive them. They are cast by surfaces and
meshes only (not curves); materials more than 40% transparent do not cast shadows, whether that comes from the file or the viewer (the Water and Glass magic materials go by the file's value alone). Shadows use four
cascaded 2048² shadow maps, so they stay sharp from site scale down to street level.

## Sun exposure

**Tools → Sun exposure** shows how often each part of some surfaces can see the sun over a period,
ignoring cloud: the share of the times tested, while the sun is up, that the sun reaches each
point. It needs a location. The results are drawn on the model, coloured from always shaded to
always in sun (magma), and are not kept: they last until the settings change or the model closes.

The widget has three tabs: **Select** (the surfaces), **Analyse** (the period and the grid) and
**Results** (the areas in sun and shade, and the legend). A dot on Results marks new results there.
The progress and messages show under every tab, and the last run's details (the times, points,
spacing and seconds) under Analyse.

- **Select** chooses the surfaces: any number of layers, ticked in the list of layers that hold
  surfaces, and any number of objects, listed with their layers. The pencil by each list picks
  from the model: press it, then click objects to add them (or their layers) or take them out
  again, until Esc or the pencil again. **Add the selection** adds the objects selected in the
  model, and × takes one out. Everything on the layers ticked is analysed, with the objects added.
  The box above the layers filters them by name (a parent layer's name shows its sub-layers too;
  Esc clears it), and **Tick all** then ticks every layer shown, or unticks them once all are.
  Each object is tested on the side facing most nearly up (an object facing as much down as
  up, such as a closed solid or a wall, keeps its own sides); **Flip sides** tests the other side.
  **Ground/roof only** keeps just the faces within 45° of straight up (turned up, before any flip),
  leaving out walls and the like. While picking, a marker follows the surface under the cursor.
- **Within** limits the surfaces to those within a distance (in plan) of a point, so part of a big
  area can be tested at a fine spacing. Its target button picks the point on the model, with a
  target cursor and a dashed ring at the Within distance following it, and the centre set now
  and its ring in grey. Until a point is picked, the centre is where the first object was picked.
  Picking one with Anywhere chosen sets Within to 25 m.
- **Date span** and **Time span** (a single day and time to start with) are periods round the Date and Time widgets' date and time, shown beside each,
  both ends included. Every day in the dates is tested at the times, every **Interval** (5 to 60
  minutes), and the results follow the Date and Time widgets.
  - Date span: Single day; 1 week (±3 days: 15 August gives 12-18 August); 1 month (±15 days);
    3 months (±45 days); Calendar month (the whole month of the date); All year. The rolling
    periods run on round the end of the year, so 1 week round 2 January starts on 30 December.
  - Time span: Current time; 1 hour (±30 minutes: 17:00 gives 16:30-17:30); 3 hours; 6 hours; All
    day. They stop at midnight rather than running into the next day.
- **Grid spacing** (0.1 to 10 m) is the most distance between the points tested. The objects'
  render meshes are joined and their long edges split until none is longer, so no meshing is
  needed in Rhino. Edges sharper than 40° keep a normal for each side. It starts at Medium; with a
  spacing in metres chosen, a new choice of surfaces resets it to the finest that gives about
  200,000 points.
- What casts shadows is what is shown: hide a layer or an object and the results update without
  it. Materials more than 40% transparent do not cast shadows, as for the sun. Any change to the
  model (hidden objects, layers, moves between layers, materials, blocks, location or north)
  marks the results out of date, or recalculates them with Update automatically.
- Under the results: the area analysed, and how much of it is in sun and shaded on average over
  the period (in m² and %, weighted by area).
- **Show** (on Results) picks what the colours show. Time in sun always; with a weather file,
  also irradiance (W/m², the mean over the times tested, night included: all, direct, diffuse or
  reflected)
  and irradiation (kWh/m², the total over the period; needs a time span longer than one time).
  Without a weather file the irradiance views are greyed out. Switching views needs no new run.
  Under the irradiance views: the area, the mean over it (weighted by area) and the highest value.
  Their scale (magma) runs from 0 to a round number above the highest total, shared by all,
  direct, diffuse and reflected so they compare.
- **Under the cursor**: holding the mouse over the surfaces analysed shows a card with every value
  the last run worked out at the nearest point (time in sun, and with irradiance all, direct,
  diffuse, reflected and irradiation), the one Show picks in bold with its colour. The card is shared with the
  other results under the cursor (Wind (CFD-lite), CFD maps), one section each. It shows walking and
  driving too, and stays out of the way while the view is dragged or something is being picked.
- **Sky** and **Sky dome** (on Analyse) set how irradiance is worked out. Sky: Perez
  (all-weather, the default) or Even (isotropic); see below. Sky dome: 145 patches (Tregenza, the
  default) or 577 (Reinhart). The sun is counted at the centre of the patch it is in, within about
  6° of where it is on the coarser dome and 3° on the finer, so the finer one gives sharper shadow
  edges in the irradiance views, for about three times the sky run's time (about half a second
  more on Medium).
- **Update automatically** recalculates soon after any change. Off, the results stay as they are
  while the settings change (quicker for long periods), and ticking it again calculates. A run
  can be stopped.

Each sun position draws the shown model's depth as seen from the sun into a 4096² map (or up to
4 × 4 of them for a large area, so that a texel is at most 0.25 m, or half the grid spacing if
less, until 4 × 4 maps cannot cover the area at that), and a compute
pass tests every point against it, blending the four texels round it.

Irradiance uses a cumulative sky, as Radiance's gendaymtx and Ladybug do: a sky dome of 145 or 577
patches, with the radiation from each patch summed over the period from the weather file. Each
time's direct normal radiation goes to the patch the sun is in. The diffuse horizontal radiation is
spread over the dome by Perez's all-weather sky (Perez, Seals and Michalsky, 1993, with
gendaymtx's coefficients): the sky's clearness and brightness, from the direct and diffuse
radiation and the sun's height, set how much brighter it is round the sun and towards the horizon.
With the sun down (twilight), or with Even chosen, the diffuse is spread evenly. Either way it is
scaled so that a level surface with the whole sky in view gets all of it. A second run then draws the depth map from each patch (as for the sun) and
adds to each point the patch's direct and diffuse radiation times how much of the patch it sees
and the cosine of the angle to it. So a long period costs no more than a short one for this part.

Light reflected from the ground is added to that: **Ground reflects** (on Analyse, 0.2 to start with, or
None) is the share of the global horizontal radiation (the direct, by the sun's height, and the
diffuse) that the ground sends back, evenly in all directions. A surface gets that times (1 - nz) / 2,
nz being how far its normal points up: nothing on level ground or a flat roof, half on a wall and all
of it facing straight down. This is the ground hemisphere Ladybug uses, except that nothing blocks it,
since the model's own ground would. So it takes no account of shade on the ground or of buildings in
the way, and reads high under canopies, in narrow streets and indoors. It needs no new run.
Not yet modelled: light reflected from other surfaces, and sun mirrored in glass.

## Wind (CFD-lite)

**Tools → Wind (CFD-lite)** shows where the wind is sheltered and where it is exposed round what is
shown, and roughly how strong it is, 1.5 m above the ground and roofs. It is a quick wind simulation
(computational fluid dynamics) on the graphics card: a guide to the pattern of the wind for early
design, taking seconds rather than hours, not a substitute for a specialist's wind study. The results
do not feed the thermal comfort figures yet.

- **Wind**: from the weather file at the Date and Time widgets' date and time (its direction, and its
  speed measured 10 m up in the open), or set by hand (always, without a weather file). Either way the
  speed is taken as measured 10 m up in open country, as at an airport.
- **Site terrain**: Open country, Suburban (the default) or City centre, which slows the wind near the
  ground. The wind blows in rising with height as over that terrain (ASHRAE's power law: exponent 0.14,
  0.22 or 0.33), and the weather station's wind is brought to the site up through the height where the
  ground no longer slows it (270, 370 or 460 m) and back down: out in the open on the site, 1.5 m up,
  it is 77%, 47% or 24% of the weather file's.
- **Resolution**: Coarse (about half a million cells, the default), Medium (1.5 million) or Fine
  (4 million). The cell size is chosen to fit the model and the room round it in about that many
  cells; the status line says what it came to. On a recent graphics card, Coarse takes about 10 s for a
  small site and Medium under a minute.
- **Show**: the **speed ratio**, the wind's speed as a share of what it would be at the same place
  1.5 m up with nothing there (below 1 sheltered, above 1 where buildings speed it up: round corners and
  through gaps), or the **wind speed** in m/s: the speed ratio times the wind out in the open on the
  site, 1.5 m up (see Site terrain). The speed ratio does not depend on the wind's speed, so a change of speed needs no new run.
- **Under the cursor**: holding the mouse over the map shows the speed ratio there and, with a wind
  speed, the speed in m/s (the one Show picks in bold with its colour), in the same card as the
  other results under the cursor. Walls, where the map is not drawn, show nothing.
- **Run** works it out; the map fills in as it goes, settling, then averaging. A change to the wind's
  direction, the resolution, the terrain or the model (hidden objects and layers too) marks the results out of
  date: run again. They are not kept: they go when the model closes.
- **Show what the wind sees** draws the model as the solver has it: translucent cells, the tops
  paler than the sides. Thin walls come out a cell thick and gaps narrower than about two cells close
  up, so check that the gaps that matter are open, or use a finer resolution.

How it works (`src/lbm.js`, `src/wind.js`):

- The air is a box of cubic cells lined up with the wind, round what is shown, with room 3 times the
  tallest object's height upwind, 6 downwind, 2 to each side and 2 above (at least 20, 40, 20 and 30 m).
- The model goes in as cells, from the meshes of everything shown: every cell a surface passes
  through (sampled at most half a cell apart) is solid, and so is the inside of each closed object,
  found up each column from where it enters an object (a face turned down) to where it leaves (a face
  turned up). So a canopy or an arcade roof is a slab a cell thick, open underneath, and an open
  surface such as a ground plane is a layer a cell thick. Vegetation is left out, since it is porous
  and the solver does not model that yet. The results are read 1.5 m above the top of the lowest
  stack of solid cells in each column: the ground, under a canopy too, or a roof, at the surface's own
  height (along an edge, where a column's middle misses it, the height of the columns beside it).
- A lattice Boltzmann solver (D3Q19, BGK collision with a Smagorinsky subgrid model for the eddies
  smaller than a cell) runs in compute shaders, keeping each cell's 19 values as half floats (less
  their value at rest, which keeps their precision): about 80 bytes of graphics memory a cell.
- The wind blows in with the site terrain's power-law profile, and the top holds
  it. Walls stop the air (no slip). The ground, roofs and the sides of the box let it slide (free
  slip): at a metre or more a cell, holding the lowest cells still slows them far more than real
  ground does, and holding the wind at the sides boxed the air in, so the whole site sped up round
  the buildings. The outlet lets the air out at the open air's pressure, never drawing any back in,
  after a damping zone (the last eighth of the box, where the air thickens) so that eddies die away
  before they reach it: without these, eddies leaving the box bounced back and the flow ran away.
- Over the empty box the wind near the ground still drifts a little, faster as it crosses the box
  and as the run goes on, as the faster wind above mixes down. So a slice of the same box, empty
  and with its sides joined round, is run alongside (a few per cent more work), and each point's
  speed is divided by the empty box's at the same place along the box and the same moment.
- The wind crosses the box once to settle, then once more while the speed in each cell is averaged.

## Wind at a point

**Tools → Wind at a point** gives a quick estimate of the wind where the selected person stands, where you are while
walking, or under the cursor, 1.5 m above the ground. It needs no simulation: it is there at once, and follows as you
move. It is being tried out on its own for now, so nothing else uses its figures.

- **Wind** and **Site terrain** are as in [Wind (CFD-lite)](#wind-cfd-lite), but set separately.
- The reading is the **wind speed**, with the **speed ratio** (its share of the wind on open ground at the same
  height) and the range the solver's answer probably falls in: about two times in three.
- **The rose** shows the speed ratio there for the wind from each of 16 directions, so what the spot is open to. The
  dashed ring is open ground.
- **Against the CFD.** Where the CFD widget has been run for the wind from within 12° of the same direction, its speed ratio
  at the same spot is shown too.

How it works (`src/windpoint.js`): the model is read into a plan of the levels one would stand at, in 1.5 m cells, once for each
change of the model (only the 500 m round the point on a larger site). From the point, 72 rays look out along the ground,
up to 250 m, for the nearest building, its height and the skyline. A few small neural networks turn those, taken from upwind
round, into the speed ratio. They were trained on runs of the CFD widget's solver over made-up sites of boxes on level
ground: how many, and how far off they were on average on sites kept out of the training, is in the widget's **?**. It takes less
than a millisecond a point.

It can only be as good as that solver, which has not been checked against measurements. It leaves out trees, canopies
and anything else overhead, roofs, and how hills turn the wind or speed it up.

To train it again: run the solver over more sites with `tools/windpoint/generate.js`, then `features.mjs` and `train.py`
there (each says how at its top). The solver in `lbm.c` there is a copy of `src/lbm.js` for the processor, and has to
be kept the same. A change to the features in `src/windpoint.js` needs new training.

## People

**Tools → People** places people in the model, as many as you like: click **Place a person**, then a
spot in the model. Each stands on the surface there, or, on a wall, at its foot on the side clicked
from (0.3 m out). They are drawn in the model in orange (`src/person.js`): a simple figure, standing,
or sitting on a stool. They are not part of the model, so they do not shade the analysis. People
are kept with the model's view, like the camera.

Hovering over a person brightens them and shows the pointer cursor. **Click** one to select them:
they glow, and their card opens beside them in the view (as the inspector does for objects). Selecting objects lets the person go, and the other way
round. The card holds:

- **Posture**: standing or sitting. It sets how much of the body the direct sun falls on
  (SolarCal's tables) and the height the analysis is done at, the middle of the body: 1.1 m up
  standing, 0.6 m sitting.
- **Facing**: side-on to the sun and turned away from it (SolarCal's default, 135° between the
  sun and the person's front), or a compass direction, in which case that angle follows the sun
  through the day. Turning the figure by dragging sets it to the degree.
- Whether they are in sunlight, and their **thermal comfort** (UTCI), **radiant temperature** and
  **sky view**, each opening to its details: the comfort inputs, the radiant temperature chart and
  the fisheye picture.
- **Walk from here** (title bar) starts walking as the person, from where they stand and looking
  the way they face. When you stop, they are left where you stopped, facing the way you looked.
  While walking, the other people are shown: click one for their card, whose **Walk from here** hops
  to them (the one you were walking as stays where you were), and you walk on as them. **Remove** (or `Delete`) takes a person away.

Drag a figure to move it: a drag shorter than 40 px only turns the person to face the way you drag;
a longer one moves them, feet on the surface under the cursor, facing the way they travel.

Each person's sunlight, sky view and surroundings are kept once worked out, and used again while
they still hold (they have not moved, nor the sun, nor anything shown), so switching between people
never shows one person's figures for another: until a person's own are in, the figures say they are
being worked out.

The Thermal comfort, Radiant temperature and Sky view widgets show the same for the selected person,
or, while you walk (or drive), for you; otherwise they ask you to select (or place) one. The People
widget also sets the posture for new people, and the **wind factor** for everyone: the share of the
weather file's wind that reaches people, a stand-in for shelter (see
[Thermal comfort](#thermal-comfort)). When you stop walking with one of those widgets open, a notice
offers to place a person where you stopped.

## Thermal comfort

Click **Tools → UTCI** on the toolbar (or press `U`) for the Thermal comfort panel. It estimates the
Universal Thermal Climate Index (UTCI) where the [person](#people) stands (or where you are,
walking), at the Date and Time widgets' date and time, and shows it with its thermal stress
category (9-26 °C is no thermal stress). It needs a weather file, and a person selected in the model (or you, walking).

Under the UTCI a line says whether the person is in sunlight, checked a few times a second
along a line from the eye to the sun (whether or not the sun lighting is on). Trees cast shade
here even though you can walk through them; glass counts as opaque. It reads:

- **In sunlight**, with the direct sun on the person (W/m²);
- **In weak sunlight** when that is below 100 W/m²: a thin or hazy sun, or one just over the
  horizon, which adds little warmth;
- **Under a simulated cloud** (grey) when **Include simulated clouds** is ticked and a drawn
  cloud is over the sun;
- **In shade**, naming the layer of whatever casts it and how far away it is; or **Night**.

- **Air temperature** and **relative humidity** come from the weather file.
- **Wind speed** is the weather file's (10 m, open ground) times the People widget's **wind factor**,
  0-1, which stands in for shelter until the viewer can estimate it. It starts at 0.5, a
  typical allowance for streets and buildings; the UTCI itself expects 10 m wind speeds. Wind
  below 0.5 m/s (including calm) is counted as 0.5 m/s, the lowest speed the UTCI was fitted for.
- **Mean radiant temperature** is worked out by the **Method** chosen in the
  [Radiant temperature](#radiant-temperature) widget. The parts are the same for both, and the sizes given
  below are with **Parts added**. It starts from the air temperature. SolarCal (Arens et al. 2015,
  ASHRAE 55 Appendix C) adds the short-wave light on the person, from the weather file's
  radiation for the hour, for the person's **Posture** and **Facing** (their card):
  - skylight, from the diffuse horizontal radiation, in sun or shade;
  - the direct sun on the person, in sunlight only (the sunlight line above, including weak
    sunlight): typically 10-25 °C.

  The surfaces the person sees (ground, walls, anything drawn, above and below the horizon) add
  two more parts, from the view round the camera that [Sky view](#sky-view) draws: each surface
  seen is tested for sun with a depth map from the sun (as Sun exposure does), and its facing is
  taken from its neighbours in the view. Each counts by its share of the sphere of directions round
  the person (so a shaded patch close by counts for more than a sunlit one far away), and by what it
  is made of: its layer's [energy material](#energy-materials), listed under **Surfaces seen** in
  the details.
  - **reflected light**: the material's solar reflectance (0.25 for typical paving, as
    ladybug-comfort uses outdoors; 0.75 for white render; 0.06 for water) of the direct sun on it
    (by how square it faces the sun, where it is in sun) and of the skylight on it (by how much sky
    it faces);
  - **sun-warmed surfaces**: a surface is taken to be warmer than the air by the sun and skylight
    it absorbs, less the long-wave it loses to a sky colder than the air, over a heat transfer
    coefficient of about 14 W/m²K (convection and radiation) plus a stand-in for its thermal mass:
    the conductance of the material heated once a day (its effusivity × √ω for a deep material,
    ρ·c·thickness × ω for a thin sheet, ω = 2π / 24 h). Aged asphalt comes out at 24 W/m²K in all,
    which puts sunlit paving about 15-35 °C above the air in strong summer sun (measurements in
    California: 15-30 °C); under 600 W/m² of
    direct sun, unfinished concrete is about 13 °C above the air, thin dark metal about 37 °C,
    grass about 7 °C and water about 1 °C. Plants, wet ground and water spend part of the sunlight
    evaporating water (the material's evaporative share, from typical Bowen ratios), and leaves lose
    heat from both sides. A surface counts by its emissivity; bare metal, which gives off little,
    mirrors the cold sky instead (counted with the cold sky). At night surfaces are taken to be at
    the air temperature: how they cool needs the hours before, which is not counted yet.

  Below the horizon, where nothing is drawn, open ground in the sun is assumed, of the material
  straight below the person; with no model, open ground of unfinished concrete all round. Open
  ground of plain material (reflectance 0.25, 24 W/m²K) reflects what SolarCal's own formula gives in
  the open and adds (direct normal × sin(altitude) + diffuse) / 64: about 9 °C for 600 W/m² of
  direct sun on the ground. The details show the share of the surfaces seen that are in sun.

  Sun and shade typically come out 15-30 °C apart in radiant temperature, in line with field
  measurements (averages of 18-27 °C under trees and high sun sails in Pécs, Hungary, in summer), which typically adds 4-7 °C to the UTCI. The cold sky takes some
  off, day and night: half the sky's temperature less the air's (ladybug-comfort's
  `longwave_mrt_delta_from_horiz_ir`), with the sky temperature from the weather file's horizontal
  infrared radiation.

  The skylight and the cold sky count only the sky the person sees: the share of the sky seen from
  the camera, worked out as in [Sky view](#sky-view) (shown as **Sky seen** in the details; all of
  it with no model). The skylight weights each part of the sky by how bright it is in Perez's
  all-weather sky (as Sun exposure's Perez sky, brightest round the sun and, when clear, towards the
  horizon), so in shade, with the sky round the sun hidden, the person gets less of the skylight
  than their share of the sky; the details show both when they differ.

  **Glass and tree canopies** let some sun through, by their energy material's solar
  transmittance: the sun on the person is cut to that share (the details say what it comes
  through), as is the sun on the surfaces they shade, and the sky beyond them counts by that share
  too, for the cold sky only through canopies (glass does not pass long-wave radiation). Where there is
  something behind them, such as the wall or room behind a window, that is what is seen through them,
  not the sky: the view is drawn a second time without what lets light through. **Known limitation:** only
  the nearest see-through object in each direction counts for what is seen through it, so a building
  modelled as an empty glass box, or as one solid block with a glass material, lets 77% of the sky's light
  through. Give it floors or inner walls, or a material that isn't see-through, if that matters. On the way
  to the sun each object counts once, however many of its faces the ray crosses; for the surfaces
  seen, only the nearest such surface between them and the sun counts. The Sky view widget's own
  figures, and Sun exposure, still treat them as solid.

  Not counted yet: how surfaces heat up and cool down over the hours before, mirror-like
  reflections from glass, and light reflected more than once.
- **Clouds** are counted in one of two ways:
  - By default, the direct sun is the weather file's hourly direct normal radiation: an
    average that already allows for that hour's cloud by dimming the sun evenly. This is how
    comfort is normally assessed (hour by hour), and it does not change as the drawn clouds pass.
  - With **Include simulated clouds** ticked, it is the sun on the person under the drawn
    clouds: the beam between the clouds (the hour's direct radiation with the clouds' share
    of the dimming taken out, see [Clouds and daylight](#clouds-and-daylight)), cut to a tenth
    when a cloud's shadow is over the person. The UTCI then follows the clouds as they pass,
    typically by a few degrees in summer, and the panel says whether the camera is in a gap or
    under a cloud. The clouds are invented: the weather file gives how much of the sky is
    cloudy, not where the clouds are, so this shows what a passing cloud does rather than what
    happened. Over time the two agree on average. The surfaces round about keep the hourly
    value either way (ground and walls do not cool as a cloud passes). It needs a location and
    an hour with some cloud, and counts the clouds whether or not the Weather widget shows them;
    otherwise the panel says so and uses the hourly figure. `clouds.js` repeats the shader's cloud field on the CPU (with an integer hash that
    gives the same values on both) so the panel and the picture agree.

The value and its category show first; **Details** opens to show the simulated clouds option, and
the air temperature, humidity, wind, sun, sky seen, surfaces seen, surfaces in sun and radiant
temperature that went into it.

This is an estimate for comparing places and times, not a substitute for a full outdoor
comfort study.

## Radiant temperature

Click **Tools → Radiant temperature** for the mean radiant temperature of the Thermal comfort panel
(same place, date, time and posture) and how it is made up: a bar for each part, to the right where
it warms the person and to the left where it cools them, in °C from the air temperature. The parts
are the sun on you, skylight, reflected light, warm surfaces and the cold sky (see
[Thermal comfort](#thermal-comfort)), and **Altogether** is their sum. It needs a weather file.

**Method** sets how the parts are put together, here and in the UTCI, and is remembered on this
computer. **Full balance** (the default) adds up the radiation the body takes in, in W/m², and finds the
temperature that gives as much; each bar is its share of the result. **Parts added** works out a rise
for each part and adds them, as SolarCal and ladybug-comfort do, to compare with them: it reads several
degrees higher in strong sun, as radiation goes with the fourth power of the temperature.

The method, its sources and its known gaps are in
[docs/theory/mean-radiant-temperature.md](docs/theory/mean-radiant-temperature.md).

## Sky view

Click **Tools → Sky view** for how much of the sky the [person](#people) can see, from the
middle of their body (or from your eye while walking). It is worked out again when they move, and
when layers are shown or hidden: everything shown cuts the sky down, trees and glass included.

- The **sky view factor** is the usual measure in urban climate studies: the share of the sky
  seen by a level surface facing up, so the sky overhead counts most and the sky near the horizon
  little. 1 is an open sky; a wall of even height all round, rising to an angle *h*, gives cos²*h*.
- The **share of the sky seen** counts all of the sky the same (1 − sin *h* for that wall), which is
  closer to what an upright person sees. The Thermal comfort panel uses it.

The picture is the sky as a fisheye lens looking straight up would see it (an equidistant
projection), laid out like a plan: north at the top, east on the right, the horizon round the edge,
and rings at 30° and 60° up. **Sky mask** draws the sky white and everything else black; **Fisheye**
draws the model in its layer or object colours, shaded by which way surfaces face. **Sun path** adds
the sun's path on the Date widget's date, with a dot each hour, and the sun at the Time widget's
time, so you can see when buildings hide it.

The renderer draws the world round the eye onto the six faces of a cube (256 × 256 texels a
face), recording what each texel sees; for the sky, each texel above the horizon is weighted by its
solid angle (and, for the sky view factor, by its cosine from straight up), and the weights of the
texels that see nothing are added up. The texels that see surfaces, above and below the horizon,
give the Thermal comfort panel its reflected light and sun-warmed surfaces. `node tools/test-skyview.js` checks the weights against
open sky, half a sky, and walls of known height.

## Measure

Click **Tools → Measure** for the distance between two points on the model. Press **Measure**, then
click two points: each snaps to the surface under the cursor, as when placing a person, and a line
follows the cursor from the first, with its length just above the cursor. Hold `Shift` for the
second point to keep it straight along x, y or z from the first: whichever line passes nearest the
cursor, at the point on it nearest the cursor, on a surface or not. The straight-line distance shows in the widget, with its
horizontal and vertical parts, and on the model beside the line. Lengths are in the model's units
(12,346 mm, 21.710 m, 71.230 ft). While picking, the button reads **Cancel** (as does
`Esc`); with a measurement it reads **Clear**, which clears it and goes back to **Measure**. The measurement goes when the widget or the model is closed.

## Selection

Click **Tools → Selection** to choose how a left drag on the model selects. **Mouse** is the usual:
a click selects the object under it (Shift-click adds or removes) and a drag moves the view.
**Free draw**: drag a shape round objects; on release it closes with a straight line from the end
back to the start, and every object inside it is selected. **Rectangle**: the same, with the
rectangle dragged out from corner to corner. Hold `Shift` as you let go to add to the selection,
or `Ctrl` to take out of it; `Esc` drops a shape part drawn. In both, a click still selects one
object, and the right and middle buttons still move the view. The widget says how many objects
are selected.

**Partly inside** sets whether objects only partly inside the shape are selected. **By direction**
(to start with) follows Rhino: a drag to the right selects only objects wholly inside (a window,
drawn solid), a drag to the left anything the shape touches (a crossing, drawn dashed). For a
rectangle it is the side its second corner is on; for a free shape, the way the drag first heads.
**Leave out** and **Include** fix it either way. Objects behind others are selected as well as
those in front, as in Rhino.

**Invert selection** selects every object shown that is not selected, and clears the rest.

Only objects shown are selected: not hidden, and on layers that are on. Curves and points are
selected as well as surfaces. Each object is judged by its outline: its outermost vertices in 26
directions (the axes and the diagonals of a cube), found when the model's batches are built, as
the vertex data then leaves for the GPU. A box is judged by its corners exactly; an object is
inside if all its outline is inside the shape on screen, and touches it if any of its outline is
inside or the shape meets the outline's convex hull. So a crossing that passes into the hollow of
an L-shaped object, or the inside of a curve's bend, can catch it.

## Lights

Point and spot lights light the model in any shading mode; they show best at night. Click
**Tools → Lights** (or press `G`) to open the Lights panel, which lists:

- **Torch**: the walker's torch, on and off with the checkbox or `T` in pedestrian mode.
- **From the Rhino file**: the file's point and spot lights, with their position, colour,
  intensity and, for spots, direction and cone. Rhino's intensity 1 is about as bright as a
  street light. Disabled lights are left out; directional, linear and rectangular lights are
  not used.
- **Added here**: lamps added with `B`, which puts a warm lamp just off the surface under the
  cursor (towards you). × removes one, `Shift+B` all of them. They are not saved with the file.

The panel's **?** button repeats the keys and limits. The switch in the panel's title, or the
bulb icon on the Lights button in the Tools menu (yellow and filled while on), turns the file's and
added lights on and off together. While they are on, the ticked lights shine, or all of them
when none is ticked; a lamp added while some are ticked is ticked too. The torch has its own
checkbox. Up to 8 lights shine at once (the torch first, then the list in order); the panel
marks the others "not shown". Light falls off with the square of the distance and fades out
by 30 m (40 m for the torch). A lamp in view is drawn as a small glowing bulb.

The first lights also cast shadows, from 512² shadow maps: one map for a spot light and six
(a cube) for a point light, 25 maps in all, e.g. the torch and four point lights. The panel
says which lights have shadows. A lamp's maps are drawn again only when it moves or what is
shown changes, so fixed lamps cost little after the first frame; the torch is redrawn as
you walk.

## What is shown

- Meshes, polysurfaces/Breps, extrusions, curves, points and block instances (nested,
  with "by parent" colours and materials).
- Colours follow Rhino's rules (layer, object, material or parent colour); Rendered mode uses
  the object's render material, including PBR base colours and transparency.
- Brep edges, mesh creases and boundaries are drawn as edges.
- Analysis meshes with vertex colours keep their colours.
- Hidden objects, layout (page space) objects and block definitions themselves are skipped.
- Point and spot lights light the model (see [Lights](#lights)).
- Not shown: annotations, text, dimensions, hatch patterns (hatches are filled solid), other light types, textures.

### Polysurfaces need render meshes

A browser cannot turn NURBS into triangles; only Rhino can. The viewer draws the render
meshes Rhino caches in the file. A normal **Save** includes them; **Save Small**, or files
written by other tools, may not. If anything is missing, the viewer tells you how many
objects were skipped. Fix: open the model in Rhino, show it in a shaded view, then save it
normally (or use `ExtractRenderMesh`).

## Large files

Files up to a few hundred MB load fine. Above 150 MB the viewer switches to the 64-bit
(memory64) build of rhino3dm automatically, and it also falls back to it if the 32-bit reader
runs out of memory. As a guide, a 494 MB masterplan (2.5 million triangles, 3,900 block
instances) loads in about 15 seconds.

Hiding objects makes a large model quicker to move around, as turning layers off does: what is
hidden is left out of the draws (the view, the shadows, ambient occlusion and picking), so it costs
memory but no drawing. On a 180 MB masterplan (1.6 million triangles, 15 million vertices) on a
laptop's built-in graphics, the GPU's time for a frame fell from about 50 ms to 9 ms with
everything hidden; before, hidden objects were still drawn, only off screen. Where hidden and
shown objects are finely mixed in one part of the model, that part is drawn whole and the hidden
objects are dropped in the drawing instead, so a scattered selection gains less.

Models far from the origin (e.g. on British National Grid coordinates) are re-centred in
double precision before conversion, so there is no jitter when zoomed in.

## Development

### Requirements

- [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/) 18 or later to build; 22.12 or
  later to run the Node test scripts, which load the sources as ES modules with `require`.
- `tar` on the path, which Windows 10 and later, macOS and Linux all include.
- A current Chrome or Microsoft Edge, for WebGPU.

The sources in `src/` are ES modules: `main.js` imports what it uses, and so on down. The page has
no framework. The one development dependency is [esbuild](https://esbuild.github.io/), which
bundles the modules into the single built file; a library from npm can be added the same way
(`npm install <name>`, then `import` it), and esbuild bundles it in too. The one such library is
[earcut](https://github.com/mapbox/earcut) (ISC licence), which fills hatches.

### Terms

- **Widget:** a panel that opens on the right of the screen, such as Sun, Weather, Thermal
  comfort, Sun exposure, Lights, Walk, Layers, Blocks or the CFD panels. In the code it is a
  `.chrome.panel` element in `src/index.html` (`sunPanel`, `weatherPanel` and so on), so search
  for "panel". The pop-ups (layer material, block, file) share the `panel-head` style but are not
  widgets. New code may use "widget", as the Date widget will.

### Setting up

```bash
git clone https://github.com/jramsden271/rhino3d_webgpu_viewer.git
```

```bash
cd rhino3d_webgpu_viewer
```

```bash
npm install
```

```bash
node build.js
```

`npm install` fetches esbuild into `node_modules/`. The first build needs an internet connection,
to download rhino3dm from the npm registry into `vendor/`. Both folders are git-ignored. After
that it works offline.

### Running it

```bash
node tools/serve.js
```

This serves the project on http://localhost:8123/ (`node tools/serve.js 9000` for another port).
The server is only for development; the built viewer does not need it.

- http://localhost:8123/src/index.html runs the sources unbuilt, as ES modules loaded by the
  browser, so a reload shows an edit straight away. It needs `vendor/`, so run `node build.js` once
  first. Modules do not load from `file://`, so this needs the server. A library added from npm
  is not found this way (the browser cannot resolve a bare `import 'name'`); use the built viewer
  for anything that imports one, or add an import map to `src/index.html`.
- http://localhost:8123/dist/index.html is the built viewer. Rebuild to see an edit.
- Adding `?model=/samples/x.3dm` to either opens a model straight away. No models come with the
  repository: create a `samples/` folder and put your own there (it and `*.3dm` files are git-ignored).

### Making a change

`main` is the live site, so work on the `develop` branch. Edit `src/`, then run `node build.js`,
which writes `dist/index.html` (git-ignored). Commit only the sources.

To update rhino3dm, change `RHINO3DM_VERSION` in `build.js` and rebuild.

### Releasing

`main` is the live site. To release:

1. Merge `develop` into `main`.
2. Build and run the tests on `main`.
3. Push `main`. Cloudflare Pages then builds and deploys it.

### Hosting

Cloudflare Pages installs the dependencies in `package.json` (it does this by itself when it finds
a lock file), then runs `node build.js` (build output directory `dist`) on each push and serves the
result as static files: `main` is the live site, and `develop` is a preview at
develop.<project>.pages.dev. No other branch is deployed. The build downloads rhino3dm from the npm
registry. If a build fails, the last good deployment stays live. Models
still stay on the computer of whoever opens them: the site only delivers the page.

### Tests and tools

There is no test framework; these are plain Node scripts that `require` the modules in `src/`
(`src/package.json` marks that folder as ES modules for Node). `test-epw.js` and the last three need files
of your own, and the last three also need `vendor/`. Behaviour in the browser is checked by hand.

| Command | What it does |
| --- | --- |
| `node tools/test-utci.js` | Checks the UTCI against reference values from ladybug-comfort, and SolarCal against jsthermalcomfort |
| `node tools/test-epw.js <folder or .epw files>` | Checks weather file reading against real files |
| `node tools/test-magic.js` | Checks where a magic block is placed |
| `node tools/test-lowdetail.js` | Checks the low detail of magic trees, how the batches hold it, and when it is drawn |
| `node tools/test-sun.js` | Checks the sun path diagram |
| `node tools/test-exposure.js` | Checks the analysis meshes and sun exposure periods |
| `node tools/test-person.js` | Checks the person figures: facing outwards, size, standing on the ground |
| `node tools/test-figure.js` | Checks the walking figure's poses: the same mesh in every pose, feet on the ground, stride, run, breathing |
| `node tools/test-strays.js` | Checks which objects are taken for stray geometry |
| `node tools/test-hatch.js [file.3dm]` | Checks how hatches are filled (boundaries, holes, islands); with a file, reads its hatches as the viewer does and reports how many filled and how long it took |
| `node tools/make-glass-test.js` | Writes `samples/glass-test.3dm`: a glazed façade, a glass screen, a glass roof and a tree by a building, for checking what is seen through glass and trees |
| `node tools/make-tree-test.js` | Writes `samples/tree-test.3dm`: floating canopies on sloping ground (one at an overhang) and flat tree symbols, for checking magic trees |
| `node tools/test-wind.js` | Checks the wind grid round a model, the inlet profile, the solid cells and the results map |
| `node tools/test-windpoint.js` | Checks the Wind at a point estimate: what it sees round a point, and that shelter, turning the site and units behave |
| `node tools/test-skyview.js` | Checks the sky view factors against skies with known answers, the surroundings on level ground, and the fisheye layout |
| `node tools/test-energy-materials.js` | Checks the energy materials library: values in range, groups, an energy material for every magic material, each material's look, and that magic materials keep their colours |
| `node tools/test-hover.js` | Checks the card of readouts under the cursor |
| `node tools/make-magic-block.js tree`, or `from <file.3dm> <block> <id> <name>` | Prints an entry for the magic block library in `src/magicblocks.js` |
| `node tools/test-extract.js <file.3dm>` | Runs the model extraction under Node and prints a summary |
| `node tools/probe.js <file.3dm>` | Summarises a file's contents and whether Breps have render meshes |
| `node tools/probe2.js <file.3dm>` | Prints the shapes of values returned by rhino3dm |

## Layout

```
dist/index.html          the built viewer, the only file anyone needs (git-ignored; built by build.js)
build.js                 bundles src/main.js and its imports with esbuild, and inlines it, style.css and rhino3dm (JS and both WASM builds) into dist/
src/index.html, style.css  page and UI
docs/theory/             the research and theory behind the calculations, one file each, with sources and known gaps
src/magicblocks.js       magic block library and how an instance is placed
src/hatch.js             hatches filled: their boundary curves read from the hatch's encoding, triangulated
src/extract.js           .3dm -> GPU batches (colours, blocks, curves, edges), sorted into grid cells so each view draws only the cells it can see; each object's outline, for selecting by shape
src/renderer.js          WebGPU renderer (reverse-Z depth, 4x MSAA, GPU picking, cascaded shadows); hidden objects left out of the draws
src/sun.js               solar position, sun direction and colour
src/mesh.js              meshes made for analysis: join, weld, split long edges, normals
src/exposure.js          sun exposure: the times in a period, and the surface to test from a layer
src/wind.js              Wind (CFD-lite): the grid round the model, the model in cells, the widget and its map
src/lbm.js               the lattice Boltzmann wind solver (WebGPU compute)
src/person.js            the person drawn in the model, standing or sitting on a stool; the walking figure's poses
src/measure.js           Measure: the distance between two points picked on the model, and its widget
src/selection.js         Selection: select what is inside a shape or rectangle drawn on screen, and invert the selection; its widget
src/skyview.js           sky view: the hemicube layout, sky view factors, the surfaces and sky seen by material, and the fisheye picture
src/epw.js               EnergyPlus weather files: location and hourly weather by date and time
src/clouds.js            cloud cover, sun and sky strength from the weather file; clear-sky models
src/utci.js              UTCI (Universal Thermal Climate Index), its stress categories, SolarCal sun on a person
src/cities.js            city list for the Set location dialog
src/dialog.js            centred dialog / message box (Dialog.open, Dialog.confirm)
src/recent.js            recent files list (file handles in IndexedDB)
src/windpoint.js         the Wind at a point widget: a quick estimate from the buildings round a point
src/windpointmodel.js    its trained networks, written by tools/windpoint/train.py
src/widgets.js           the widgets' places: left and right docks, floating, hooked cards; minimise, lock, make room
src/demo.js              the demo model, as base64 (written by tools/make-demo.js)
src/materials.js         magic materials: keyword rules and default colours
src/camera.js            Z-up orbit / pan / zoom camera, matching Rhino's named views
src/toolmenu.js          toolbar menus: a button with a popup that takes any content (ToolbarMenu), a list of choices (ChoiceList)
src/walk.js              pedestrian mode: walking, ground following, steps, falls, the follow view
src/main.js              file loading, input, layer panel, toolbar
tools/                   development helpers (local server, Node test scripts)
```

`src/utci.js` is the UTCI_approx polynomial (Bröde et al. 2009), with its coefficients taken
from the BHoM LadybugTools Toolkit (`external_comfort/utci.py`). `utci(ta, tr, va, rh)` takes
air and mean radiant temperature in °C, 10 m wind speed in m/s (clamped to 0.5-17, as
ladybug-comfort does) and relative humidity in %. `utciMany` runs it over arrays, and
`utciCategory` gives the stress band and its colour. `solarCal` gives the rise in mean radiant
temperature from sun and sky (SolarCal, ASHRAE 55's formulas and projection factor tables, as in
jsthermalcomfort's `solar_gain`, but with the weather file's measured diffuse radiation),
`skyLongwaveMrtDelta` the long-wave loss to the sky, and `surroundingsGains` the light reflected
and the warmth given off by the surfaces seen, from `skyview.js`'s `surroundingsView`, with
`surfaceResponse` giving how each energy material reflects, warms and emits (`skyview.js`'s
`skySeen` and `skyLightSeen` give the sky seen through glass and canopies, and its Perez-weighted
share). `node tools/test-utci.js` checks the UTCI against values from
ladybug-comfort, the sky loss against its formula, `solarCal` against jsthermalcomfort, and the
materials' warming against the plain 24 W/m²K,
which is a development dependency for that test only and is not bundled into the page.

## Future work

**Layer settings inside blocks.** Editing in the viewer stays basic; anything more complicated
belongs in Rhino. To fix common layer and display problems within blocks, a selected block could
offer three options:

- All sub-elements by layer
- All sub-elements by parent
- Restore layer settings of sub-elements

This replaces the earlier Explode block feature, which was removed to keep the viewer simple.
