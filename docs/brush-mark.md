# The brush mark

> The tessera's painted counterpart. A tessera is a tile, laid once, that shows
> whatever light reaches it. A brush mark is held to a point on a surface too, but
> every frame it is repainted from the picture it stands in for. One mark carries
> all of a painter's decisions for one touch of the brush.

The parts:

| Part | Where |
|---|---|
| The rules, as tested pure functions | [`src/core/brush.ts`](../src/core/brush.ts) |
| The mark's data shape | [`src/core/BrushMark.ts`](../src/core/BrushMark.ts) |
| The tests | [`tools/test/brush.test.mjs`](../tools/test/brush.test.mjs) |
| The module any three.js page can use | [`examples/lib/brush-kit.js`](../examples/lib/brush-kit.js) |
| The demo | [`examples/brushwork.html`](../examples/brushwork.html) |
| A world to walk, painted live | [`examples/brushwork-world.html`](../examples/brushwork-world.html) |

## How a frame is painted

1. **The picture.** The scene renders as usual into a target: linear colour with
   mipmaps, plus depth. This is the "model" the painter looks at. Nothing in it is
   shown.
2. **The canvas.** A toned ground with a linen weave.
3. **The passes**, bottom to top, the way an oil painter works:

| Pass | What it is | Anchored to | Gate |
|---|---|---|---|
| 0 block-in | big, dark, loose: the whole canvas | the screen | — |
| 1 masses | each form's large planes | its surface | — |
| 2 modelling | planes turning from light to shade | its surface | — |
| 3 detail | the drawing: small marks run along edges | its surface | only where the picture has an edge |
| 4 accents | thick lights | its surface | only where the picture is brighter than around it and well above the frame's mean |

Marks within a pass are blue noise: no two marks of one surface, facing the same
way, sit closer than 0.7 of their spacing. Background surfaces can be painted
*loose*: bigger, longer, freer marks, and only the first passes.

## What a mark carries

Fields are either **placed** (chosen once from the style and a seed) or **read**
(filled every frame from the picture under the mark).

| Value | Placed or read | What it does |
|---|---|---|
| anchor, normal | placed | the point it is held to; it rides with its object |
| flow | placed | the way the form runs there: *fall* (down the form) or *contour* (round it), turned by a jitter |
| length, width, curve | placed, then read | the stroke's size and bend; on screen they scale with distance. Sizes spread over octaves within a pass, and the masses broaden where the picture is flat (see *The range of brushes*) |
| **colour** | read | the picture under the mark, pre-filtered to the mark's size (a mipmap level). The drawing pass reads sharper |
| **tone** | placed | a value shift in stops: the block-in sits low, accents high |
| **opacity** | placed, then read | glaze to opaque. *Lean darks*: in the masses and modelling, darks are laid thin |
| **brush speed** | placed | slow is blunt and loaded; fast tapers to its lift and runs dry (*paint load*) |
| **texture** | placed | bristle coarseness: how many streaks, and how unevenly they run dry |
| **impasto** | placed, then read | paint thickness. *Fat over lean*: lights are thick, darks thin. Its relief is lit by the light on the canvas, a gallery light that is separate from the scene's |
| **stipple** | placed | 0 a stroke … 1 a row of dabs |
| **optical blend** | placed | the colour split from its neighbour's along a warm–cool axis (*optical pair*). The pair mixes back exactly, at the same value |
| **edge control** | placed, then read | found to lost. Where the picture shows another surface, a found edge stops the mark and a lost one spills over. Nothing paints over what is in front of it, unless both are far off and the mark is lost. *Vision* loses edges away from where the eye is (see below) |
| **focus** | read | the lens's blur at the mark's depth: it widens the mark and loses its edge |
| direction | read | the flow, laid across the line of sight (flat on a receding plane, along a turning outline), then turned to run along an edge where the picture has one (the isophote) |

## The rules (`src/core/brush.ts`)

| Rule | Statement | Test |
|---|---|---|
| `opticalPair(c, amount, θ)` | c ± k·d, d a chroma axis with no luminance | the pair's mean is c; both have c's luminance; both stay in gamut |
| `lightness(Y)` | CIE L* / 100 | 18% grey ≈ 0.5 |
| `fatOverLean(Y)` | impasto factor, `lean` in the dark … 1 in the light | monotone in value |
| `leanDarks(Y)` | opacity factor, `thin` in the dark … 1 in the light | darks glaze, lights cover |
| `paintLoad(s, speed, texture)` | paint left on the brush along the stroke | a slow stroke stays loaded; a fast, coarse one runs dry at its tail; monotone |
| `edgeSoftness(edge, coc, width)` | the larger of the brush's edge and the lens's blur ÷ width | the lens takes edges the brush cut |
| `strokeAxis(form, grad, contrast)` | the form's flow, turned toward the isophote as contrast rises | follows form on flats, the edge at edges, never flips sense |
| `toneGround(mean, {relation, value, chroma, hues})` | the toned ground for a picture: value × its L*, hue opposite / with / earth, in the earths' hues (or `GLOW_HUES`, red to orange, under a sky), chroma relative to value | at the value asked and in gamut; complement, key and earth hold; the nearest earth hue; a nocturne gets a dark ground; under a blue, violet or cyan sky a bright red-orange that quiets the blue it mixes with, at its value |
| `overGround(colour, ground, opacity, glow)` | thin paint mixed to read as the colour meant over the ground, save the glow | opacity·paint + (1 − opacity)·ground = the colour meant; never below black |

The vertex and fragment shaders in `brush-kit.js` run the same arithmetic per
mark.

## How a mark is packed

Six `vec4` instance attributes on a 10×1 quad strip:

| Attribute | x | y | z | w |
|---|---|---|---|---|
| `aA` | anchor x | anchor y | anchor z | pass |
| `aN` | normal x | normal y | normal z | seed |
| `aF` | flow x | flow y | flow z | length |
| `aB` | width | curve | speed | texture |
| `aP` | impasto | stipple | ±blend (sign: which side of the pair) | edge |
| `aT` | tone | opacity | blend hue θ | gate (0 none, 1 edge, 2 light, −1 anchored to the screen) |

Block-in marks keep their anchor in NDC and their flow as a screen direction.

## Styles

A style is the set of a painter's decisions per pass: size, aspect, coverage,
flow, jitter, and a mean and spread for every brush value. Three ship:

| Style | What it is |
|---|---|
| **oil** | a ground toned for the picture (its complement, in the earths, under its key); contour modelling, thick lights |
| **divisionist** | a pale ground in the picture's own hue; dabs; strong optical blend; little edge-following |
| **sketch** | paper, the colour it is; long fast dry strokes, dark hatching in the drawing pass |

In the demo, a slider scales each value on every mark live: size, opacity, tone,
speed, texture, impasto, stipple, blend, edge, curve, the two gates,
edge-following, aperture, relief, refine, broaden, sight, punch and contour.

### The ground: toned for the picture

A painter rarely paints on white. The canvas is toned first (the
imprimatura), and the ground is chosen for the painting to come. Where it
shows, between strokes, through dry-brush and scumble, and through the thin
darks, it is part of the painting's colour.

Measured in the valley (a frame painted on a black ground, then on a white
one): the ground shows through about 2% of the frame. Nearly all of that is in
the sky and on the tower, where the paint is a scumble and a stipple, and there
it shows in whole gaps. So the ground matters less for how much of it shows
than for what it is where it does.

`style.tone` sets it:

- **Value under the key.** The ground's lightness is `value` × the picture's
  lightness. Oil uses 0.7, so the ground sits just below the middle of the
  picture. A fixed ground can't do this, because the key changes:
  - the old fixed sienna was lighter than the night sky, so it glinted through
    it as orange flecks that read as holes;
  - toned, the flecks there sit about 2 L* under their surround (they were
    4 L* over);
  - at dusk they sit about 5 L* under the sky's scumble: dark under light, the
    scumble's own look.
- **Hue in relation to the picture.**
  - `complement` (oil): the flecks vibrate against the paint over them. Where
    they are too small to resolve, they mix in optically and quiet it, which
    binds the colours together.
  - `key`: the picture's own hue; harmony by sameness.
  - `earth`: a warm earth whatever the picture.
- **In the earths.** Grounds are made of earth pigments, so the hue is the
  nearest earth (`EARTH_HUES`: red oxide through sienna to ochre, and green
  earth). Without this, the complement of a green-and-blue landscape is a
  violet, which no one would tone a canvas with.
  - Under the valley by day or dusk the nearest earth is green earth.
  - Under its night it is a dark red earth.
  - Under the warm studio it is green earth again: terre verte, the old
    masters' ground under flesh.
- **Chroma relative to value** (`chroma` 0.6: between a raw umber and a burnt
  sienna), so a dark ground stays an earth and doesn't glow like a dye.
- **Read from the picture.** The ground is computed from the picture's mean
  (its last mip) into one texel each frame, and eased over about a second, so
  it follows the time of day and the weather but not every turn of the head.
- **The block-in is mixed for it.** The thin first layer, laid straight on the
  ground, is mixed so that over it it reads as the colour meant (`overGround`),
  save `glow`: oil lets half the ground's warmth or coolness through.

**Under the sky: an orange ground, for an optical blend** (`relation: 'sky'`,
the valley's default). A painter lays a bright red-orange under a blue sky and
scumbles the sky over it thin, so the orange comes through the blue in flecks
and through the paint, and the eye mixes the two. Complements mixed in the eye
make a warm, luminous grey-blue that neither paint makes alone, and up close
the blue vibrates against the orange.

- **The sky's complement.** The ground is read from the sky alone: the mean of
  the picture where it lies beyond `sky` metres along the ray (the world's dome,
  `createBrushwork({ sky: 476 })`). Its hue is that colour's opposite, kept
  between a cadmium red and an orange (`GLOW_HUES`). A blue sky gets an orange,
  and a sky leaning cyan gets a redder one.
- **Bright.** Its value is 0.95 × the sky's L* and its chroma 1.1 relative to
  that, as far as gamut allows. It is lit, not an earth.
- **The sky scumbled thin.** Marks where the picture is the sky are laid at
  1 − `scumble` of their opacity (0.65 in the valley; `&scumble=`). There the
  block-in isn't mixed to hide the ground: the blue is laid as it is, and the
  orange is left to show.
- Seen close in the sky: with the earth ground, the gaps show as a few
  brown patches; with this one, orange threads through the whole sky between
  the blue dabs.

`&ground=sky | complement | key | earth | untoned` and the world's HUD menu switch
the relation. `brush.setGround([r, g, b])` fixes the colour, and
`brush.setGround(null)` gives the style's own. `brush.groundColour()` reads
the ground as it now is (linear RGB), to hold a tone fixed. `&show=ground` paints the marks
grey, so the ground shows in its colour wherever it comes through.

### Vision: found where the eye is, lost elsewhere

Edge control follows focus and the field of vision (`brush.ts`: `lostness`,
`focusContrast`). Every mark works out how *lost* it is, from 0 (found) to 1:

- **By place.** The gaze is a centre of interest and an ellipse of clear sight
  around it (`vision.gaze`, moved with `setGaze`). Inside the ellipse nothing is
  lost. By 1.8 times its reach, everything is.
- **By depth.** Past the focus distance the air loses edges and contrast
  (`vision.far`, in the log of depth ÷ focus: from 1.6, about 5×, to 4.2, about
  65×). Too near is lost too.

A lost mark:

- reads the picture softer, so it says less and has less contrast;
- has a softer edge, and spills over a silhouette;
- gets no small brushes, because the refine threshold rises to 3×;
- gets no drawing or accents, and carries thinner paint.

Where two far surfaces meet, such as a hill against the mountains or the
mountains against the sky, lost marks paint across the edge from both sides,
so a far edge cannot read as near. A found mark gets contrast pushed from its
surround (`punch`) and a refine threshold of 0.6×, so smaller brushes come in
sooner.

**The stroke lies the way the form goes** (`viewContour`): across the line of
sight, along the surface (normal × view). On a receding plane, such as the
ground, it lies flat across it and curves with the land. At a turning form it
runs along the outline. Where a surface faces the eye square on, it keeps its
placed flow. A style's `contour` sets how far strokes turn (oil and sketch
0.85, divisionist 0.3). Each stroke wanders about ±20°, like a hand.

`brushwork-world.html` sets the gaze each frame between the wayfarer and the
way ahead, and the focus at the wayfarer. `&show=lost` maps it.

### Matter: each material in its own way, and air as its particles

Each material is painted the way its matter behaves:

- **Solids** take strokes. Stone is laid in blocks, grass is swept along the
  wind, and foliage is dabbed.
- **Liquids** are dragged long and level, and carry what they reflect.
- **Gas, the air,** is a **stipple of its particles** (`brush.ts`:
  `airShares`, `airOffsets`, `airColumn`).

Air is a mixture, and each part of it handles light its own way:

| Particle | Scatters | Painted as |
|---|---|---|
| gas molecules | short waves, much the same every way (Rayleigh scattering) | blue dots |
| water droplets, haze | all colours, mostly forward (Mie scattering; Henyey–Greenstein, g 0.7) | white dots, a touch gold, crowding toward the sun |
| dust, smoke | warm, partly forward (g 0.4) | ochre dots, hanging low |

Each particle is a dot on a lattice of directions round the eye (a cube's
faces), so the stipple turns with the world as the sky does and stays put
as you walk. Every frame, each dot works out four things from what lies
behind it:

- **Whether it shows.** A particle shows as the air along its line of sight
  holds: 1 − e^(−distance ÷ visibility). Near air is clear, the far ridge is
  veiled, and the sky is all particles. In front of something nearer than
  the particle's background, the air is thinner.
- **What it is.** It is a molecule, a droplet or dust, in the shares that
  line of sight sends to the eye. Those shares come from the phase function
  of each against the angle to the sun, and from how near the horizon the
  line runs, since water and dust hang low.
- **Its colour.** Its tint is centred on those shares, so the particles mix
  back, in the eye, to exactly the colour of the air, at its value.
- **Its drift.** It moves a little, as particles do.

```js
createBrushwork(THREE, { …, air: { visibility: 220, humidity: 0.5, dust: 0.25, sun: [x, y, z] } });
```

Leave `air` out where there is none to see, such as the studio.

**First person** (`&view=first`, the **V** key or the HUD's eye button):

- The camera sits at the wayfarer's eye with a small bob in the step. The body
  is hidden, but the lantern and its light stay.
- The gaze is the centre of the view. The focus is the distance along the look
  to the ground, so what you look at is found and the rest is lost.
- On a computer, a click locks the pointer for mouse-look, and Esc lets go.

The canvas's resolution follows the frame rate (`&res=auto`): it drops when
the frame rate can't hold 30 and rises when there is room. Phones and tablets
start at budget 0.6.
`&show=air` paints the particles by kind: blue molecules, white droplets,
gold dust.

### Time of day, weather, sound and animals

The valley has four times of day and five weathers. Change them from the HUD's
two menus, with **T** and **Y**, or with `&time=` and `&weather=` in the URL.
`lib/world-weather.js` holds the presets and eases from one to the next over a
couple of seconds.

| | What changes |
|---|---|
| dawn · day · dusk · night | Where the sun is (the moon at night) and its colour; the sky's zenith, horizon and clouds; the haze; the exposure; how bright the lantern is |
| clear · cloudy · rain · fog · snow | Cloud cover and how much sun gets through; the air's visibility and humidity (so the air stipple thickens); fog; rain or snow falling; the ground wet, or lying under snow |

How each is painted:

- **The picture changes, and the marks follow.** Marks take their colour from
  the picture, so a new sky, light or ground shows up in the paint by itself.
- **Wet and snowy ground** come from a small patch to the standard materials
  (`weatherMaterial`). Wet ground is darker and glossier. Snow lies on surfaces
  that face up, in patches, and the marks paint it.
- **What falls is drawn after the marks**, as particles, like the air. Rain is
  thin slanting streaks and snow is soft swaying flakes, each at three depths.
  A layer is hidden behind anything nearer than its depth, and the particles
  turn with the world as you look about.
- **Stars** are particles of the same kind. They show only where the sky is
  clear and dark, so clouds and the moon's glow hide them.
- **Rain brings lightning**, and thunder follows a few seconds later.

**Sound and music** (`lib/world-audio.js`) are all made in the browser with
Web Audio: no sound files. **M** or the HUD button turns the music on and off,
and **N** does the same for the sound.

- **Music:** a slow lo-fi loop of pads, electric piano, bass and brushed drums.
  Its key, tempo and brightness follow the time of day. Night has no drums,
  and rain mellows it.
- **Sounds:**
  - footsteps by what's underfoot: grass, path, sand, shallows or snow;
  - the jump and the landing;
  - wind in gusts, rain, and water lapping near the lake;
  - birdsong by day, and owls, crickets and frogs by night;
  - the animals' own calls, panned to where they are.

**Animals** (`lib/world-creatures.js`) are built of rigid parts, like the
wayfarer, and each part carries its own marks.

- **Birds:** a flock wheeling over the meadow by day.
- **Crows:** two, circling the tower and calling.
- **Bats:** about the wayfarer from dusk.
- **Deer:** a herd in a glade off the path. They graze, look up at you as you
  come near, and bound off if you come nearer.
- **Rabbits:** they nibble, then hop away in zigzags.
- **Ducks:** paddling on the lake, keeping their distance and quacking.
- **Butterflies:** about the wayfarer on fine days.
- **Fireflies:** points of light at night.

### The range of brushes

A painter works from big brushes to small ones, and only goes back in with a
smaller brush where the bigger one could not say what is there. The marks do
the same (`brush.ts`: `sizeSpread`, `spreadArea`, `refineKeep`, `broadenBy`):

- **Each pass spreads its sizes** evenly in octaves over the style's
  `ranges[pass]` (largest ÷ smallest = 2^range), centred on the pass's size.
  The count is divided by the spread's mean area, so coverage stays.
- **The finer passes refine.** Every frame, a modelling or drawing mark compares
  the picture at its own size with the picture a pass coarser (`refine.octaves`
  up the mip chain). It is painted only where the difference is over
  `refine.threshold`. Each mark has its own share of that threshold, 0.35 to
  1.65 of it, so the change from broad to busy is gradual.
- **The masses broaden** by up to `refine.broaden` where the picture is flat at
  their size, but never wider than `refine.widest` (a share of the canvas
  height) or longer than three times that.
- A big brush keeps a firm edge: softness is a share of the width only up to
  about eight pixels, unless the lens blurs it.

So flat light, open ground and sky stay in broad strokes, and the brushes get
smaller towards edges, features and busy places. In oil, sizes run from about
2 px to about 50 px at 720 p, about six octaves. `&show=size` maps every
mark's width, from 2 px (dark blue) to 256 px (yellow).

## Seeing the data

`&show=` draws each mark in false colour by one value, from dark blue (0) to
yellow (1). It shows what every mark is carrying:

```
pass tone opacity speed texture impasto stipple blend edge contrast focus size lost air ground
```

`&show=picture` shows the three.js render the marks read.

## Carriers, and painting a world

Marks ride on **carriers**, which can be added and removed at any time:

```js
const brush = createBrushwork(THREE, { renderer, scene, camera, style, H: 1.8 });
const h = brush.add(mesh, { positions, normals, index }, { scale: 6, last: 2, brush: GRASS, field, key: 'ground3,4:0', fade: 0.7 });
h.remove();                                // fades out, then goes
brush.tick(dt); brush.render('paint');     // each frame
```

Each carrier is painted on its own terms against the style:

| Option | What it does |
|---|---|
| `scale` | mark size × (something far off paints bigger) |
| `first`, `last` | which passes it gets |
| `stretch`, `cover`, `turn` | length ×, coverage ×, extra jitter on the flow |
| `flow` | `fall`, `contour` or `any`, overriding the pass |
| `brush` | the material's own brush: any brush value as `[mean, spread]` |
| `field` | on flat ground, the way marks run (a flow field: wind in the grass) |
| `refine` | × the style's refine threshold, 0 to 4. 0 paints the finer passes everywhere; below 1 keeps ground near the eye busy |
| `key` | carriers with the same key share one placement (twenty trees of one kind are placed once) |
| `fade` | seconds to cross-fade in and out |

`budget` trades count for size: half the budget gives half the marks, each
bigger, so coverage stays.

`brushwork-world.html` is built on this:

- **The world.** A seeded valley: meadow, a lake, woods of broadleaf and fir,
  boulders, a path up to a ruined tower, mountains all round, and a sky dome that
  travels with the eye.
- **The wayfarer** (`lib/wayfarer.js`). A playable figure of rigid parts on a
  small rig, with a lantern whose light the marks read like any other. See
  *The wayfarer* below.
- **Distance bands.** Every carrier has detail levels by distance from the
  wayfarer: fine and many close to, broad further off, a few big strokes for the
  mountains. When a carrier changes band it is painted again, cross-fading.
- **Brushes per material.** Grass sweeps along a wind field, foliage is dabbed,
  water is dragged long, stone is laid in blocks, and the sky is scumbled.

The edge test compares distances along each pixel's ray, not view depth, so a
sky dome round the eye stays whole.

## The wayfarer

`lib/wayfarer.js` builds the figure and moves it:

```js
const w = createWayfarer(THREE, { brush, partOf, height, coat: 'teal' });
w.pose(dt, me, { lookAt, night, wind });   // me: { x, y, z, yaw, speed, phase, air }
w.setCoat('rust');
```

- **The figure.** A coat shaped on a lathe and belted, with lapels; its skirt
  in four panels open at the front, lined. Sleeves with turned-back cuffs, hands
  with a thumb. A scarf with two ends. A face with jaw, nose, ears, eyes and
  brows, and hair under a wide hat whose brim turns up, with a dented crown, a
  band and a feather. Satchel, bedroll, boots with soles and heels, and a
  lantern with a cage.
- **The walk.** The feet are planted. Each leg is a two-bone chain solved to a
  foot target on the ground. In the stance the foot is carried back at the
  body's speed, and the heel rolls up off the toe. In the swing it lifts
  forward. The hips go as high as the legs can reach to both feet, so the rise
  and fall of the walk comes of the stride, and on a slope the hips drop for
  the lower foot. The phase is two steps per stride length (`cycle(speed)`),
  so nothing slides.
- **The body.** The arms swing against the legs; the lantern arm swings less.
  The body leans into a run and banks into a turn, the hips and shoulders
  twist against each other, and the chest breathes. A jump tucks the legs and
  lifts the arms; a landing gives at the knees.
- **The cloth.** The coat panels, the scarf ends and the lantern are on
  springs. The panels follow the thighs and trail with the speed and the wind,
  and flare in a jump. The scarf ends stream behind.
- **The head.** It turns to look at an animal within about 14 m
  (`life.near`), or looks idly about.
- **At night.** Standing still, the wayfarer holds the lantern up.
- **The brushes.** Cloth is painted in long strokes that follow the drape.
  Skin has small, soft, blended marks. Leather and metal are thick with impasto
  for the glints.
- **Coats.** Teal, rust, ochre, plum, moss or slate, each with a scarf in a
  colour that answers it (the HUD, or `&coat=`). The marks read the picture,
  so a new colour needs no new placement.

## A film: Koi, a year at the pond

`examples/brushwork-koi.html` is a film, not a game: 138 seconds of a koi pond
through one year, every frame painted in marks.

- **It is painted in front of you.** The film opens on the bare toned canvas.
  The passes are laid one after another (block-in, masses, modelling, drawing,
  lights) while the fish already swim, and lifted again at the end.
  `brush.setLaid([a0, a1, a2, a3, a4])` says how much of each pass is on the
  canvas (0 to 1). A pass is laid mark by mark, nearest the gaze first.
- **The year.** A spring dawn with mist and cherry petals; a summer noon with
  lilies open and light netted on the bed; an autumn afternoon that turns to
  rain; a winter night with snow, a lit stone lantern and the moon on the
  water. Light, water, leaves and the ground's tone are keyed to the film's
  time.
- **Any frame alone.** Everything is a function of the time `t` (the fish
  follow closed paths at a speed the season sets), so `koiAt(t)` draws any
  frame without the ones before it. A long film can then be rendered in
  parallel.
- **On twos.** It is painted at 12 frames a second and shown at 24, each
  painting held for two frames, as drawn animation is.

```
node tools/film/capture.mjs frames/ 0 1655        # f00000.jpg … (split the span over several runs to go faster)
tools/film/koi-film.sh frames/ koi.mp4            # lettering, sound and the encode
```

`tools/film/koi-score.mjs` writes the sound: plucked strings, glass bells,
pads, water, birds, rain, wind and the brush, all synthesised. `capture.mjs`
skips frames already made, so a stopped run can be started again.

Two things the film needed from the kit: `createBrushwork({ segments })`
(pieces along a stroke; 4 is enough for small marks and quicker than 10), and
marks that lay no paint are no longer rasterised at all.

## Rendering headless

```
cd tools
node page-shot.mjs "examples/brushwork.html?style=oil" out.png --size 1280x720 --shows picture,paint,impasto
node page-shot.mjs "examples/brushwork.html" frames/ --frames 0:143:24      # f0000.png … at t = n/24
node page-shot.mjs "examples/brushwork-world.html?budget=0.5" frames/ --frames 0:191:24   # the wayfarer walks the path
```

At 1280×720 with about 100k marks, a frame takes about 5 s in software
rendering. On a GPU the page plays live.

## Next

- **Tess scenes in Cycles' light.** The picture the marks read can be the baked
  export (tess-mosaic's colour) instead of three.js's light, so `tess film
  --engine brush` paints the First Sight shot.
- **Importance.** Finer marks where the surface's albedo varies (a face),
  like the tessera's importance octree.
