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
python3 blend/tess.py render SCENE [--draft] [--pass room] [--with cam.lens=35] [--out F] [--full] [--json]
```

`set` rewrites only the lines it touches and keeps comments; `+=` and `-=`
nudge numbers and vectors; `key=-` clears a key back to its default. The
patched scene must still check, or nothing is written. `--with` applies the same
edits to one render without saving them. `--draft` renders at a quarter of the
size and 16 samples.

The same five commands are one MCP tool, `blend`, in the Tesserae MCP server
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

## Files

```
blend/tess.py            the command line
blend/tess/lang.py       parse, check, patch, info (no Blender)
blend/tess/spec.py       the core lines: render, world, pass, mat, light, cam
blend/tess/kits.py       the kits
blend/tess/mats.py       the material library
blend/tess/scene.py      inside Blender: build, light-group passes, render, measure
blend/scenes/            scenes (renders go to scenes/out/, not committed)
blend/test/test_lang.py  python3 -m unittest discover -s blend/test
```

## Not yet

- Animation: a `key` line (`key cam.at 1=... 156=... ease=out`) for shots
  like First Sight's B and C.
- One render for every light group (Cycles light-group passes) instead of a
  render per pass.
- A three.js back end for instant previews of the same scene file.
