# tess: Blender for a language model

A thin layer over headless Blender (Cycles), shaped for a model that writes and
changes scenes in text. Blender is unchanged and does all of the rendering.
What changes is what the model has to write, read and look at:

| | Blender's Python API | tess |
|---|---|---|
| A scene is | a script of node and operator calls | one line per object, from kits |
| A change is | an edit to that script, after reading it | `tess set scene.tess stick.watts=9` |
| A mistake comes back as | a traceback, one at a time, after Blender starts | every problem at once, one line each, with a suggestion, before Blender starts |
| A render comes back as | a log, then a picture to look at | a few lines of numbers: exposure, and each object's share of the frame, box, brightness and blur |
| Quality | whatever the script set | the film settings by default (Cycles, adaptive sampling, OIDN, AgX) |

## A whole scene

This is First Sight's study shot (Dublin, 1688), complete. It renders the same
picture as the 105 lines of Python it replaces (see *Measured* below):

```
render res=1600x900 samples=96
pass candle only=candle look=standard exposure=-1 depth=16
pass room without=candle look=standard exposure=-1 depth=16

mat oak2 from=oak space=world
box desk size=2.4x1.2x0.05 at=0,0,-0.05 mat=oak2 bevel=0.004
box wall size=4x0.05x2.4 at=0,0.72,-0.2 mat=plaster
window at=0.46,0.69,0.62
page at=-0.035,-0.015 rot=-9
inkwell at=0.19,0.02
quill at=inkwell.mouth rot=-12,-27,20
chamberstick stick at=-0.3,0.16 group=candle
book book1 at=0.5,0.3 rot=14
book book2 on=book1 at=0.49,0.31 size=0.15x0.21x0.032 rot=-6 mat=vellum
book book3 at=-0.62,0.34 size=0.19x0.27x0.05 rot=-21 color=#2c2a1c rough=0.6

light rim at=0.9,0.55,0.75 look=0.1,0,0.05 size=0.5x0.7 watts=4.5 color=#7fb4dc
light fill at=-0.2,-1.4,0.9 look=0,0,0.05 size=1.6x0.25 watts=1 color=#f3c990
cam at=-0.1,-0.98,0.4 look=-0.02,0.1,0.115 lens=42 f=2.2 focus=quill.neck
```

## Commands

```
export TESS_BLENDER=/path/to/blender          # else `blender` on the PATH
python3 blend/tess.py info [KIT|mats]           # the kits, lines and materials there are
python3 blend/tess.py check SCENE               # check it; no Blender
python3 blend/tess.py set SCENE stick.watts=9 cam.at+=0,0,0.05 book3.rough=-
python3 blend/tess.py frame SCENE               # where each object lands, how sharp; no render (under a second)
python3 blend/tess.py frame SCENE --frames 1-96 --every 8     # the same, as ranges over a moving shot
python3 blend/tess.py render SCENE [--draft] [--pass room] [--with cam.lens=35] [--out F] [--full] [--json]
python3 blend/tess.py render SCENE --frame 48   # a still from a moving shot
python3 blend/tess.py render SCENE --engine three [--baked]   # the same scene drawn by three.js (below)
python3 blend/tess.py film SCENE [--frames A-B] [--every N] [--draft] [--engine three]   # a moving shot (below)
python3 blend/tess.py film SCENE --engine mosaic   # the moving shot, rebuilt from tesserae (below)
python3 blend/tess.py export SCENE [--bake] [--out BASE]      # a GLB + its camera and lights, for three.js
```

`set` rewrites only the lines it touches and keeps comments; `+=` and `-=`
nudge numbers and vectors; `key=-` clears a key back to its default. The
patched scene must still check, or nothing is written. `--with` applies the same
edits to one render without saving them. `--draft` renders at a quarter of the
size and 16 samples.

The same commands are one MCP tool, `blend`, in the Tesserae MCP server
(`mcp/server.mjs`), for clients without a shell; set `TESS_BLENDER` in the
server's environment.

### What a render says

```
ok scenes/out/first-sight-a.png 1600x900 96spp 85.3s
exposure p5 .004 p50 .036 p95 .366 clip 0.09% crush 26.7% bg 0.0%
obj cov% x0 y0 x1 y1 luma blur(px) in%
page 5.91 .34 .66 .61 .93 .35 1.3 100
quill 1.21 .57 .12 .73 .64 .06 1.0 100
book3 1.2 .00 .46 .11 .63 .25 6.7 33
...
warn: ...
```

- **exposure**: percentiles of the finished picture's brightness (0–1, after the
  look), the share of pixels clipped and crushed to black, and how much is
  background.
- **per object**: its share of the frame (from Cycles' object-index pass, so
  hidden parts don't count), its box in the frame (0–1 from the top left), its
  mean brightness, how blurred its centre is by depth of field (in pixels,
  from the lens, f-stop and focus), and how much of its outline lies inside
  the frame.
- **warn**: objects that can't be seen (out of frame, or behind something),
  clipped highlights.

A second render to the same file prints only the objects whose numbers
moved. The picture is still written, for the times only looking will do.

## The language

```
# a comment                        ('#' at the start of a word; '#rrggbb' after '=' is a colour)
<kind> [<name>] key=value ...      the name defaults to the kind: book, book2, ...
```

Values never contain spaces: `0.5` · `1,2,3` · `0.21x0.31` · `#e9dfc8` ·
`2700K` · `on` · `inkwell.mouth`.

- Lengths are metres; angles are degrees. z=0 is the surface things stand on.
- `at` is where a kit stands (its base), as `x,y`, `x,y,z` or another
  object's anchor. `on=book1` stands it on book1. `rot=-9` turns it about z;
  `rot=x,y,z` turns it fully.
- **Anchors** are named points: every object has `center`, `top` and `bottom`;
  kits add their own (`inkwell.mouth`, `quill.neck`, `chamberstick.flame`). A
  reference resolves after the object is built, so the quill follows the
  inkwell and the focus follows the quill.
- **Materials** come from a library by name (`tess info mats`). `color=` and
  `rough=` change a kit's main material; a `mat` line makes a new one
  (`mat calf2 from=calf base=#2c2a1c`). A procedural texture (the oak's grain,
  a feather's barbs) is laid in its object's own space, so it travels with
  the object; `space=world` fixes it to the room instead, for a texture that
  should run on across several objects.
- **Light groups**: `group=candle` on a kit or light, and a `pass` line
  (`only=candle` or `without=candle`) renders those lights alone or without
  them. A pass can also change the look, exposure, bit depth, samples or size.
- **Keys** move things over time; see *Moving shots* below.
- **Defaults** are the film settings: Cycles on the CPU, adaptive sampling at
  0.02, OIDN with albedo and normal, 6 bounces, indirect clamp 6, AgX Medium
  High Contrast, seed 7. A scene only says what differs.

## Adding a kit

A kit is a Python function in `tess/kits.py`. It builds around its own origin
with a few verbs (`box`, `cyl`, `grid`, `uvsphere`, `torus`, `light`, `mat`)
and returns its anchors. Its parameters, with defaults written in scene
syntax, are what `info` prints and `check` checks, without Blender:

```python
@kit("inkwell", "a dark glass inkwell with a pewter collar, ink inside", anchors=("mouth",),
     r=P("num", "0.034"), h=P("num", "0.045"), collar=P("mat", "pewter"))
def inkwell(b, v):
    r, h = v["r"], v["h"]; k = r / 0.034
    b.cyl("inkwell", r, h, (0, 0, h / 2), b.main_mat("inkglass"), bevel=0.004)
    b.cyl("collar", 0.022 * k, 0.012, (0, 0, h + 0.005), b.mat(v["collar"]), bevel=0.002)
    b.cyl("ink", 0.017 * k, 0.002, (0, 0, h + 0.011), b.mat("ink"))
    return {"mouth": (0, 0, h + 0.005), "top": (0, 0, h + 0.011)}
```

A kit is written once, in full Python, where care is cheap; every scene after
that names it in a line. That is where the savings come from.

## Measured on First Sight's study shot

Shot A of the First Sight sample was built from 341 lines of Python
(`blender/scenes.py`, three shots). It's rebuilt here as the 17-line scene
above, rendered through tess, and compared with the original.

**The same picture.** Built both ways, the scenes match object for object:
all 32 meshes with their modifiers (to 0.1 mm), every node value of every
material, the three lights, the camera, the world and every render setting.
Rendered at the original's settings (1600×900, 96 samples), the two light
passes differ from the original script's saved ones by an average of
0.010/255 (candle; worst pixel 5.4/255) and 0.0002/255 (room; worst 0.34/255).
That is within Cycles' own run-to-run jitter: rendering the original script
again differs from its saved candle pass by 0.042/255 (worst 14.6/255). The
renders take about the same time (85–93 s a pass against 84–86 s), because
Blender does the same work.

The rebuild turned up two things the script did without saying so. Its
`box()` helper called `transform_apply(scale=True)`, which applies location
and rotation as well, so the desk's oak grain was laid in world space (the
scene asks for that with `space=world`; left out, the grain moves 5 cm and
falls differently). And its fill light, given one size, was a 1.6 × 0.25 m
strip, because Blender's area lights default to 0.25 m deep; the scene file
now says `size=1.6x0.25`.

**What the model writes and reads.** Bytes, which track tokens closely
(Python and these scene lines both run at roughly 3–4 bytes a token):

| | scenes.py | tess |
|---|---|---|
| Shot A itself | 9,152 bytes, 105 lines | 860 bytes, 17 lines (1,155 with comments) |
| Render settings, world, helpers | 6,846 bytes, carried by every script | none: the defaults |
| Learning what there is | read the script: 22,730 bytes | `tess info`: 1,885 bytes |
| Brighten the candle | read the script, then edit `pl.energy = 7.0` | `set … stick.watts+=3`; reply: 20 bytes |
| 3×4 panes to 2×3 | edit two loop lines, four numbers (about 420 bytes) | `set … window.bars=2x3` |
| A render's answer | Blender's log (9–11 KB), then a picture to look at (about 1,800 tokens at this size) | 530 bytes; 320–420 after a change |
| A typo | 670 bytes: the first error only, after Blender starts | one line per error (30–80 bytes), all of them at once, in 0.1 s, without Blender |
| Where things land, how sharp | render, then look | `frame`: 0.7 s, under 600 bytes |

A real loop on this scene, as the model sees it:

```
$ tess set a.tess stick.watts+=3
stick.watts 7 -> 10
$ tess render a.tess --draft
ok out/a-draft.png 400x225 16spp 1.8s
exposure p5 .005 p50 .047 p95 .607 clip 0.11% crush 16.3% bg 0.0%
obj cov% x0 y0 x1 y1 luma blur(px) in%
desk 39.58 .00 .46 1.00 1.00 .16 0.1 5
page 5.9 .34 .66 .62 .93 .59 0.3 100
...
(4 objects unchanged since the last render)
$ tess set a.tess book3.at=-0.75,0.34
book3.at -0.62,0.34 -> -0.75,0.34
$ tess render a.tess --draft
...
book3 0.0 - - - - - 1.6 0
(7 objects unchanged since the last render)
warn: book3 unseen (out of frame)
```

The mistake is caught without anyone looking at a picture.

**What it doesn't save.** The kits had to be written: `kits.py` holds shot A's
seven kits in 7 KB, about as much as the Python they replace. So the first
scene in a new world costs what it always did; the savings come with every
later scene built from those kits, and with every change. And numbers do not
replace looking: they catch the mechanical mistakes (out of frame, hidden,
too dark, clipped, soft) so that the picture is opened for judgement, at
milestones, rather than after every edit.

## The same scene in three.js

`render --engine three` draws the scene file with three.js in headless Chromium
and answers with the same table, so a scene can be checked in seconds and then
put on a web page. `export` writes what the page needs:

```
scenes/out/first-sight-a.glb          meshes and materials (glTF), Y up; procedural materials
                                      (the oak's grain, the feather) baked to textures first
scenes/out/first-sight-a.three.json   camera, lights, sky, look, light groups, passes, objects
scenes/out/looks/agx-mhc-40.bin       Blender's view transform and look, as a 3D colour table
scenes/out/first-sight-a-baked.*      with --bake: and Cycles' light per part, as light maps
```

`examples/tess-view.html?scene=blend/scenes/out/first-sight-a` shows it, with
orbiting and a button for each light-group pass (`&pass=candle`; `&light=live`
ignores the light maps). The GLB is rebuilt, and the light re-baked, only when
something other than the camera, the render settings or the passes changed.

**Two ways to light it.** *Live*: three.js lights in Cycles' units, measured on
a white plane against Cycles (a point or spot light of P watts is P/4π candela;
an area light P/πA nits; the sky π × its strength as ambient), shadows from
point and spot lights, and the lit room captured once around the look point for
reflections and a first bounce. *Baked* (`--baked`, about 70 s more, once):
Cycles bakes each part's diffuse light, direct and bounced, into a light map
(denoised), and the live lights add only their highlights. Shadows from area
lights, bounce light and contact shadows then come from Cycles.

**The look is Blender's.** The frame is drawn linear, blurred for depth of
field (the camera's f-stop and focus, as a thin lens like Cycles'), then mapped
through a table the export samples from Blender's own AgX and look, so it is
the same view transform, not an approximation of it.

**One Cycles quirk is measured, not ignored.** Cycles shades a soft point light
as a disc at its centre, and the candle's flame stands in that disc: it hides
39% of the candle's light. Hiding the flame alone gives back exactly the
three.js brightness. three.js lights have no size, so the export ray-casts that
disc toward each part and the page dims the light by what is hidden
(`glow_shade` in the description). Before this the candle was 1.5× too bright.

Shot A, Cycles (96 samples, 111 s) against three.js, mean brightness per
object (0–1, as displayed):

| | Cycles | three.js live | three.js baked |
|---|---|---|---|
| p50 / p95 | .034 / .536 | .037 / .524 | .034 / .529 |
| desk | .133 | .129 | .129 |
| wall | .020 | .022 | .019 |
| window | .194 | .197 | .195 |
| page | .521 | .524 | .528 |
| inkwell | .030 | .028 | .028 |
| quill | .158 | .181 | .162 |
| stick (candle) | .156 | .105 | .136 |
| book1 / book2 | .019 / .178 | .039 / .236 | .035 / .208 |
| book3 | .334 | .333 | .330 |
| whole frame, mean error | | 5.1/255 (27.5 dB) | 4.3/255 (28.7 dB) |

Coverage and boxes match Cycles to the hundredth: the geometry and camera are
the same. A render takes about 12 s (5 s of Blender writing the camera and
lights, 7 s for Chromium with software WebGL); a rebuilt GLB adds about 15 s,
a bake about 70 s. In a browser with a GPU the scene runs live. The GLB is
1.8 MB (JPEG textures), the light maps 5 MB.

Where it still differs: the wax glows in Cycles by subsurface scattering and
three.js has none (the bake recovers part of it); the right-hand books are lit
by the rim area light, which casts no shadow in live three.js (the bake fixes
the desk under them, not all of their own faces); feathers' translucency;
brass reflects a capture taken at one point rather than the room around it.

**As a mosaic.** `examples/glb-sampler.html?model=../blend/scenes/out/first-sight-a-baked.glb`
rebuilds the scene from tesserae. It reads the `.three.json` beside the GLB, so
each tessera takes its colour from the surface it samples: albedo times Cycles'
baked light there, put through Blender's look. Metals, which have no diffuse
light to bake, are lit from the scene's lights instead. Tesserae follow the
scene's camera: about even in the picture, finer close up, sparse off screen.
They are flat tiles laid on their surface. The page opens in the tess camera's
view (`&view=orbit` for the old framing). Then orbit, and the shot's light
stays on the tiles. `&colour=albedo` lights the tiles with the page's own lamps
instead, and works for an export without `--bake`. In a browser, 250k cube
tiles took 20 s to sample and colour in software rendering (no GPU).

**A moving mosaic.** `--engine mosaic` (for `render` and `film`) draws the scene
with `examples/tess-mosaic.html`, built for films. The tiles are spread as the
camera sees them along its whole path. Each tile rides with its object, so
keyed objects carry their tiles. The camera follows the keys. A keyed light
changes each tile by that light's share of the light there (worked out
unshadowed), so the candle's flicker comes through in the tiles while they keep
Cycles' baked shadows. The light maps hold diffuse light only. Each tile adds
its highlights from each light (GGX for the base layer and the clearcoat,
following the camera), or the varnished desk would lose the candle's streak.
The tiles are laid as blue noise: a tile is kept only if no tile of the same
mesh, facing the same way, sits within 0.7 of its spacing, and each is 1.45 of
its spacing wide (`&cover=`), so they overlap a little and leave no cracks.
Scattered independently they covered about three quarters of each surface, and
the dark mortar showed through as black cracks. The same-mesh rule matters: the
desk's tiles under the page are hidden there and must not keep the page's own
out. On frame 49 of shot A, against Cycles: desk .118 (.14), page .531 (.531),
frame median .034 (.036). The mortar between tiles is the scene's own surfaces,
dark. Tiles are seeded, so every frame and every load shows the same mosaic.
It measures like the other engines (exposure, and each object's coverage and
brightness), and has no lens blur. Shot A's moving version, 150k tiles at
1600×900: about 11 s a frame here, in software rendering. The page itself
plays the shot in real time on a GPU: open
`examples/tess-mosaic.html?scene=blend/scenes/out/first-sight-a-move-baked`
and press ▶ play.

`tools/tess-three.mjs` is the headless half: it serves the repo, opens the
page at the scene's size, writes the PNG and measures it with an index pass,
the way `scene.py` measures a Cycles render.

## Moving shots

A `key` line changes one setting over time, and one line holds all of that
setting's keys:

```
render res=1600x900 fps=24
key cam.at 1=-0.1,-0.98,0.4 96=-0.06,-0.74,0.31          # a push-in over four seconds
key cam.focus 1=quill.neck 30=quill.neck 84=page.center  # hold, then pull focus to the page
key stick.watts 1=7 9=6.4 17=7.5 25=6.8 ... ease=smooth   # the candle breathes
```

- What can be keyed: the camera's `at look lens f focus roll`; a light's `at
  look watts color`; the world's `strength color`; any kit's `at rot scale`, plus
  what a kit lists as live (the chamberstick's `watts`). Anything else would
  rebuild the object, and `check` says so and lists what can be keyed.
- Values are read as the setting's own type, so an anchor works wherever the
  setting takes one (`focus`, `look`, `at`). Every key on a line is the same sort.
- Anchors stay where the still put them: a key on `book1.at` moves book1, but
  not book2 standing `on=book1`; key both.
- Between keys, `ease=` is `inout` (the default: off one key, onto the
  next), `linear`, `in`, `out`, `smooth` (one curve through every key, for a
  flicker or a drift) or `step`. Before the first key and after the last, the
  value holds.
- The in-betweens are worked out once, in plain Python (`tess/anim.py`), and
  three.js plays the same numbers: the export carries every frame's camera,
  lights and keyed objects, so the engines can't drift apart.

`render --frame N` takes a still at frame N (else the render line's `frame`).
`frame --frames A-B --every N` sweeps the framing over the shot in about a
second, without rendering:

```
frames 1-96 every 8 (13 framings)
cam lens 42.0mm f2.2 focus .79–1.07m hfov 46.4°
obj in% dist(m) blur(px) box(union x0 y0 x1 y1)
page 100 .79–1.04 .3–1.5 .29 .58 .67 .95
quill 79–100 .80–1.05 .4–1.2 .57 -.15 .84 .66
...
warn: window unseen f65-96
```

`film` draws every frame of the keys (or `--frames A-B`, every Nth) into
`scenes/out/<scene>.film/f0001.png ...`, joins them into an mp4 (ffmpeg, at
`fps`), lays five of them side by side in a `.sheet.png`, and answers in ranges
rather than pictures: each object's coverage, brightness, blur and share in
frame over the shot. Then it says what goes wrong, and when: an object that
leaves the frame, a brightness that jumps from one frame to the next, clipping.

Shot A with those keys (`scenes/first-sight-a-move.tess`), 25 frames at draft
size (400×225): Cycles at 16 samples took 41 s and three.js took 33 s. The
three.js frames differ from Cycles' by 5.4–5.8/255 (mean absolute error), flat
across the shot; the still differs by 5.1. Getting it flat took one fix:
three.js used to capture its reflections around wherever the camera was looking,
so a push-in brightened the frame by up to half. The capture point is now
fixed for the whole shot.

In baked light, the light maps hold one frame's light: moving or relit
objects keep that frame's shadows, and `export --bake` notes which ones do.
The viewer plays a moving shot (▶ play) and takes `&frame=N`.

## Files

```
blend/tess.py            the command line
blend/tess/lang.py       parse, check, patch, info (no Blender)
blend/tess/spec.py       the core lines: render, world, pass, mat, light, cam
blend/tess/kits.py       the kits
blend/tess/mats.py       the material library
blend/tess/scene.py      inside Blender: build, light-group passes, keys, render, measure
blend/tess/anim.py       the in-betweens of key lines (no Blender; three.js plays the same numbers)
blend/tess/export.py     inside Blender: GLB, light maps, colour tables, the description for three.js
examples/tess-view.html  the three.js page (live or baked light, passes, Blender's look, depth of field)
examples/tess-mosaic.html  the scene as a moving mosaic of tiles in Cycles' baked light (--engine mosaic)
tools/tess-three.mjs     the page in headless Chromium: PNG and measurements for `render --engine three`
blend/scenes/            scenes (renders go to scenes/out/, not committed)
blend/test/test_lang.py  python3 -m unittest discover -s blend/test
```

## Not yet

- Motion blur, and keys on a kit's own shape (a page's curl), which would
  rebuild it every frame.
- One render for every light group (Cycles light-group passes) instead of a
  render per pass.
- three.js: shadows for area lights in live light; light-group passes in baked
  light (one bake per group); subsurface scattering.
