/**
 * brush — the rules a brush mark follows, as plain tested functions.
 *
 * A brush mark (./BrushMark.ts) is the painted counterpart of a tessera. A
 * tessera is laid once and then shows whatever light reaches it. A mark is
 * held to a point on a surface too, but every frame it is repainted from the
 * picture it stands in for. Where it lands, the paint it carries, and how the
 * brush moved are all data. These rules turn the picture into that data. The
 * GPU side (examples/lib/brush-kit.js) runs the same arithmetic per mark.
 * tools/test/brush.test.mjs holds them to it.
 *
 *   opticalPair    two marks that mix, unresolved, to exactly one colour
 *   lightness      CIE L* of a linear luminance, 0–1, which the rules below read
 *   fatOverLean    lights carry thick paint, darks thin (impasto by value)
 *   leanDarks      darks are laid thin and let the ground through (opacity by value)
 *   paintLoad      the paint left on the brush along the stroke (speed, bristles)
 *   edgeSoftness   how lost a mark's edge is: its own edge, and the lens's blur
 *   strokeAxis     the way a mark runs: the form's flow, turned to an edge in the picture
 *   sizeSpread     a mark's size within its pass, spread evenly in octaves (spreadArea: its mean area)
 *   refineKeep     a finer mark is painted only where a coarser one could not say what is there
 *   broadenBy      a broad mark grows where the picture is flat at its size
 *   lostness       found where the eye is, lost toward the edges of vision and into the distance
 *   viewContour    the stroke lies across the line of sight: flat on a receding plane, along a turning outline
 *   focusContrast  contrast is pushed where the eye is
 *   airShares      air as its particles: molecules (blue), droplets (white, toward the sun), dust (warm)
 *   airOffsets     each particle's colour, centred so they mix back to the air's colour
 *   airColumn      how much air lies along a line of sight (how many particles to paint)
 *   hueOf          a colour's hue angle on the chroma axis, and how coloured it is for its value
 *   toneGround     the toned ground (imprimatura) for a picture: value under its key, hue in relation to it
 *                  (or under a sky: a bright orange, its complement, for the sky to be scumbled over; GLOW_HUES)
 *   overGround     thin paint mixed so that, over the ground, it reads as the colour meant (save the glow let through)
 *
 * Colours are linear light, as in ./optics.ts.
 */
import type { RGB } from './optics';

/** Relative luminance (as optics.ts's; kept here so this module has no runtime imports). */
const luminance = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smoothstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---- optical blend: colour split between neighbours, rejoined by the eye ----

/** Unit chroma directions carrying no luminance: red–green, then blue–yellow. */
const RG: RGB = (() => { const v: RGB = [1, -0.2126 / 0.7152, 0]; const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; })();
const BY: RGB = (() => { const a = 0.0722 / (0.2126 + 0.7152); const v: RGB = [-a, -a, 1]; const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; })();

/** The chroma direction at hue angle θ: luminance-free, unit length. */
export function chromaAxis(theta: number): RGB {
  const c = Math.cos(theta), s = Math.sin(theta);
  const v: RGB = [c * RG[0] + s * BY[0], c * RG[1] + s * BY[1], c * RG[2] + s * BY[2]];
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
}

/**
 * Divisionism, held exact. A colour c becomes two marks, c + k·d and c − k·d,
 * where d is a chroma direction with no luminance. Seen unresolved, the pair
 * mixes back to c. Seen resolved, both marks have c's luminance, so the split
 * shimmers without flickering in value. k is the amount times c's luminance,
 * cut back so both marks stay in gamut. A grey can still split; a black can't.
 */
export function opticalPair(c: RGB, amount: number, theta: number): [RGB, RGB] {
  const d = chromaAxis(theta);
  let k = Math.max(0, amount) * luminance(c);
  for (let i = 0; i < 3; i++) {
    const a = Math.abs(d[i]);
    if (a < 1e-9) continue;
    k = Math.min(k, c[i] / a, (1 - c[i]) / a);
  }
  k = Math.max(0, k);
  return [
    [c[0] + k * d[0], c[1] + k * d[1], c[2] + k * d[2]],
    [c[0] - k * d[0], c[1] - k * d[1], c[2] - k * d[2]],
  ];
}

// ---- paint by value --------------------------------------------------------

/** CIE L* of a linear luminance, scaled to 0–1: how light the eye calls it. */
export function lightness(Y: number): number {
  const y = Math.max(0, Y);
  return clamp01((y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y) / 100);
}

/**
 * Fat over lean, and thick lights: a painter loads the brush for the lights
 * and scrubs the darks thin. The factor by which a mark's own impasto is laid
 * goes from `lean` in the deepest dark to 1 in the light.
 */
export function fatOverLean(Y: number, lean = 0.3): number {
  return lean + (1 - lean) * smoothstep(0.25, 0.85, lightness(Y));
}

/**
 * Darks are laid thin and let the toned ground show; lights are opaque. The
 * factor on a mark's opacity goes from `thin` in the dark to 1 in the light.
 */
export function leanDarks(Y: number, thin = 0.6): number {
  return thin + (1 - thin) * smoothstep(0.1, 0.55, lightness(Y));
}

// ---- the stroke ------------------------------------------------------------

/**
 * Paint left on the brush at s (0 where the brush lands, 1 where it lifts).
 * A slow stroke stays loaded to the end. A fast one runs dry towards its tail.
 * Coarser bristles (`texture`) run dry sooner. Where a bristle's own
 * threshold is above the load, it leaves no paint: that is the dry-brush break.
 */
export function paintLoad(s: number, speed: number, texture: number): number {
  const t = clamp01(s);
  return clamp01(1 - clamp01(speed) * Math.pow(t, 1.6) * (0.55 + 0.45 * clamp01(texture)));
}

/**
 * How soft a mark's edge is, as a share of its width (0 sharp, 1 all fall-off).
 * The mark's own edge control, and the lens's circle of confusion in pixels
 * against the mark's width. Out of focus, edges are lost whatever the brush did.
 */
export function edgeSoftness(edge: number, cocPx: number, widthPx: number): number {
  return clamp01(Math.max(clamp01(edge), cocPx / Math.max(1e-6, widthPx)));
}

/**
 * The screen direction a mark runs in. `form` is its surface's flow, projected.
 * `grad` is the picture's luminance gradient there. Where the picture has an
 * edge (contrast above `onset`), the mark turns to run along it (the isophote),
 * as a painter cuts an edge with the brush. Both inputs are 2D and the result
 * is unit length; it keeps form's sense, so marks don't flip as the gradient
 * does.
 */
export function strokeAxis(form: [number, number], grad: [number, number], contrast: number, onset = 0.08, full = 0.35): [number, number] {
  const fl = Math.hypot(form[0], form[1]) || 1;
  const f: [number, number] = [form[0] / fl, form[1] / fl];
  const gl = Math.hypot(grad[0], grad[1]);
  if (gl < 1e-9) return f;
  let iso: [number, number] = [-grad[1] / gl, grad[0] / gl];
  if (iso[0] * f[0] + iso[1] * f[1] < 0) iso = [-iso[0], -iso[1]];
  const w = smoothstep(onset, full, contrast);
  const x = f[0] + (iso[0] - f[0]) * w, y = f[1] + (iso[1] - f[1]) * w;
  const l = Math.hypot(x, y);
  return l < 1e-9 ? iso : [x / l, y / l];
}

// ---- the range of brushes: big where the picture is broad, small where it is busy ----

/**
 * A mark's size, as a multiple of its pass's size. `u` is uniform on [0, 1).
 * Sizes are spread evenly in octaves over `range` (log₂ of largest ÷ smallest),
 * centred on the pass's size: a painter picks up the next brush, not a size in
 * between.
 */
export function sizeSpread(u: number, range: number): number {
  return Math.pow(2, range * (clamp01(u) - 0.5));
}

/**
 * The mean area of a mark under sizeSpread, as a multiple of the pass's size
 * squared. A pass's count is divided by it, so a wider range keeps its coverage.
 */
export function spreadArea(range: number): number {
  if (range < 1e-6) return 1;
  return (Math.pow(2, range) - Math.pow(2, -range)) / (2 * range * Math.LN2);
}

/**
 * How much of a finer mark is painted (0 … 1). A painter only goes back in with
 * a smaller brush where the bigger one could not say what is there. `err` is how
 * far the picture at the mark's size is from the picture a pass coarser (relative
 * colour difference). Each mark has its own threshold, `threshold` × 0.35 … 1.65,
 * from `u`, so the change from broad to busy is gradual rather than a line.
 * A threshold of 0 paints every mark.
 */
export function refineKeep(err: number, threshold: number, u: number): number {
  if (threshold <= 0) return 1;
  const t = threshold * (0.35 + 1.3 * clamp01(u));
  return smoothstep(0.7 * t, 1.3 * t, err);
}

/**
 * How much a broad mark grows where the picture is flat at its size (≥ 1):
 * up to 1 + `broaden` where `err` is well under `threshold`, 1 where it is over.
 */
export function broadenBy(err: number, threshold: number, broaden: number): number {
  if (threshold <= 0) return 1;
  return 1 + broaden * (1 - smoothstep(0.5 * threshold, 1.5 * threshold, err));
}

// ---- vision: where the eye is, edges are found; away from it, they are lost ----

/**
 * How lost a mark is (0 found … 1 lost), from where it sits in the field of
 * vision and in depth. A painter keeps found edges and full contrast where the
 * eye goes and lets them go elsewhere.
 *   ndc       the mark's place on the canvas, −1 … 1
 *   gaze      [cx, cy, rx, ry]: the centre of interest and the reach of clear
 *             sight (an ellipse, in the same units). Inside it nothing is lost
 *             by place; by 1.8× its reach, all of it is (× `field`).
 *   depth     the mark's distance; `focus` the distance the eye is at.
 *   far       [onset, full] in natural log of depth ÷ focus: past onset, distance
 *             (the air between) loses it; at full, all of it.
 *   near      the same for nearer than the focus (log of focus ÷ depth).
 * Place and depth combine as independent losses: 1 − (1 − a)(1 − b).
 */
export function lostness(
  ndc: [number, number], gaze: [number, number, number, number], depth: number, focus: number,
  { field = 1, far = [1.6, 4.2] as [number, number], near = [0.7, 1.6] as [number, number] } = {},
): number {
  const ex = (ndc[0] - gaze[0]) / gaze[2], ey = (ndc[1] - gaze[1]) / gaze[3];
  const place = clamp01(field) * smoothstep(1, 1.8, Math.hypot(ex, ey));
  const lr = Math.log(Math.max(depth, 1e-6) / Math.max(focus, 1e-6));
  const deep = Math.max(smoothstep(far[0], far[1], lr), smoothstep(near[0], near[1], -lr));
  return 1 - (1 - place) * (1 - deep);
}

/**
 * The way a stroke lies to describe its form, as seen: across the line of
 * sight, along the surface (normal × view). On a receding plane (the ground)
 * that lies flat across it; at a turning form it runs along the outline. The
 * weight is how well it is defined: the sine of the angle between the normal
 * and the eye (0 where the surface faces the eye square on, and any way will
 * do). Returns [unit direction, weight].
 */
export function viewContour(normal: [number, number, number], view: [number, number, number]): [[number, number, number], number] {
  const [nx, ny, nz] = normal, [vx, vy, vz] = view;
  const nl = Math.hypot(nx, ny, nz) || 1, vl = Math.hypot(vx, vy, vz) || 1;
  const c: [number, number, number] = [(ny * vz - nz * vy) / (nl * vl), (nz * vx - nx * vz) / (nl * vl), (nx * vy - ny * vx) / (nl * vl)];
  const s = Math.hypot(...c);
  if (s < 1e-9) return [[0, 0, 0], 0];
  return [[c[0] / s, c[1] / s, c[2] / s], s];
}

/**
 * Contrast where the eye is: the colour pushed away from its surround (`mean`,
 * the picture a size coarser) by 1 + punch × (1 − lost), kept ≥ 0. Lost, it
 * is the colour as it was.
 */
export function focusContrast(c: RGB, mean: RGB, punch: number, lost: number): RGB {
  const k = 1 + punch * (1 - clamp01(lost));
  return [0, 1, 2].map((i) => Math.max(0, mean[i] + (c[i] - mean[i]) * k)) as unknown as RGB;
}

// ---- air: a gas, painted as its particles ----
//
// Air is a mixture, and each part of it handles light its own way. Gas molecules
// scatter short waves (Rayleigh scattering): blue, much the same in every direction.
// Water droplets and haze scatter all colours, mostly forward (Mie scattering): white,
// glowing toward the sun. Dust and smoke scatter warm and partly forward. The
// air is painted as a stipple of those particles: each dot is one of them, as
// many as the air between the eye and what is behind it holds, and their
// colours mix back, in the eye, to the colour of the air.

/** Rayleigh's phase function, normalised so its mean over all directions is 1. `c`: cos of the angle to the light. */
export function rayleighPhase(c: number): number { return 0.75 * (1 + c * c); }

/** Henyey–Greenstein's phase function (g: 0 even, → 1 all forward), normalised so its mean over all directions is 1. */
export function henyeyGreenstein(c: number, g: number): number {
  return (1 - g * g) / Math.pow(Math.max(1e-9, 1 + g * g - 2 * g * c), 1.5);
}

/** A constituent's tint: a hue on the chroma axis (as chromaAxis), how strong, and a value shift (linear light). */
export interface Tint { theta: number; chroma: number; value: number }
/** Molecules, droplets, dust. */
export const AIR_TINTS: Tint[] = [
  { theta: 1.5, chroma: 0.7, value: -0.04 },    // molecules: blue, a shade dark
  { theta: -1.4, chroma: 0.15, value: 0.12 },   // droplets: white, a touch gold
  { theta: -0.55, chroma: 0.5, value: 0 },      // dust: ochre
];

/**
 * The share of the light each constituent sends to the eye along a line of
 * sight: [molecules, droplets, dust], summing to 1.
 *   cosSun     cos of the angle between the line of sight and the sun
 *   elevation  the line of sight's height above the horizon (sine)
 *   humidity, dust   how much of each the air holds, against its molecules (1)
 * Water and dust hang low, so a line of sight near the horizon passes through
 * more of them.
 */
export function airShares(cosSun: number, elevation: number, { humidity = 0.5, dust = 0.2 } = {}): [number, number, number] {
  const low = 1 - smoothstep(0, 0.3, elevation), lower = 1 - smoothstep(0, 0.12, elevation);
  const wm = rayleighPhase(cosSun);
  const wd = Math.max(0, humidity) * (1 + 3 * low) * henyeyGreenstein(cosSun, 0.7);
  const ws = Math.max(0, dust) * (1 + 4 * lower) * henyeyGreenstein(cosSun, 0.4);
  const s = wm + wd + ws;
  return [wm / s, wd / s, ws / s];
}

/**
 * Each constituent's offset from the air's colour (per unit of its luminance),
 * centred on the shares, so the particles, in those shares, mix back to the
 * colour exactly: Σ shareᵢ · offsetᵢ = 0.
 */
export function airOffsets(shares: number[], tints: Tint[] = AIR_TINTS): RGB[] {
  const t = tints.map((k) => { const d = chromaAxis(k.theta); return [0, 1, 2].map((i) => k.chroma * d[i] + k.value); });
  const mean = [0, 1, 2].map((i) => t.reduce((a, ti, j) => a + shares[j] * ti[i], 0));
  return t.map((ti) => [ti[0] - mean[0], ti[1] - mean[1], ti[2] - mean[2]] as RGB);
}

/** How much air lies along a line of sight `distance` long, 0 … 1 (Beer–Lambert; `visibility` is the 1/e distance). */
export function airColumn(distance: number, visibility: number): number {
  return 1 - Math.exp(-Math.max(0, distance) / Math.max(1e-9, visibility));
}

// ---- the ground --------------------------------------------------------------

/** The luminance at a CIE lightness L (0–1): lightness's inverse. */
export function luminanceOf(L: number): number {
  const f = (L * 100 + 16) / 116;
  return L > 0.08 ? f * f * f : (L * 100 * 27) / 24389;
}

/**
 * A colour's hue: its angle θ on the chroma axis (chromaAxis(θ) points its way)
 * and its chroma relative to its luminance (0 for a grey).
 */
export function hueOf(c: RGB): { theta: number; chroma: number } {
  const Y = luminance(c), d = [c[0] - Y, c[1] - Y, c[2] - Y];           // luminance-free: in the plane RG and BY span
  const a = d[0] * RG[0] + d[1] * RG[1] + d[2] * RG[2], b = d[0] * BY[0] + d[1] * BY[1] + d[2] * BY[2];
  const g = RG[0] * BY[0] + RG[1] * BY[1] + RG[2] * BY[2];              // RG and BY aren't orthogonal
  const x = (a - g * b) / (1 - g * g), y = (b - g * a) / (1 - g * g);
  return { theta: Math.atan2(y, x), chroma: Math.hypot(...d) / Math.max(Y, 1e-6) };
}

/** The old masters' warm earth (a burnt sienna's hue), where a ground's hue has nothing else to go by. */
export const EARTH = -0.6;
/**
 * The hues grounds are made in: the earths. The warm run (red oxide, burnt
 * sienna, yellow ochre) and green earth. No earth is violet or blue.
 */
export const EARTH_HUES: [number, number][] = [[-1.35, -0.1], [2.55, 3.3]];
/**
 * The hues of a bright warm ground laid under a sky: red to orange (a cadmium
 * red, a vermilion, a cadmium orange). Under a blue sky the complement is an
 * orange-yellow, and the nearest of these an orange; a sky that leans cyan
 * gets the redder end.
 */
export const GLOW_HUES: [number, number][] = [[-0.7, -0.15]];
/** The hue nearest θ in `arcs` (by default the earths). */
export function earthHue(theta: number, arcs: [number, number][] = EARTH_HUES): number {
  let best = theta, far = Infinity;
  for (const [a, b] of arcs) for (let k = -1; k <= 1; k++) {
    const t = theta + 2 * Math.PI * k, c = Math.min(b, Math.max(a, t)), d = Math.abs(t - c);
    if (d < far) { far = d; best = c; }
  }
  return best;
}

export type GroundRelation = 'complement' | 'key' | 'earth';
/**
 * The toned ground for a picture whose mean colour is `mean`: a painter tones
 * the canvas before painting, in relation to the picture to come.
 *
 * - **Value**: a share of the picture's lightness (L*). Under 1 sets it a little
 *   below the key, so where it shows between and through strokes it reads as a
 *   half-tone in the picture's own key, never as a hole: a ground lighter than
 *   a nocturne glints, one darker than a sunlit day goes dead.
 * - **Hue**: `complement` (opposite the picture's: the flecks vibrate against the
 *   passages over them, and where they are too small to see they mix in and
 *   quiet them, which is what binds the colours together), `key` (the picture's
 *   own: harmony by sameness), or `earth` (a warm earth whatever the picture). A
 *   near-grey picture has no hue to answer, so it falls back to earth.
 * - **Earths**: a ground is made of earth pigments, so its hue is the earth hue
 *   nearest the one asked (EARTH_HUES). Under a green and blue landscape the
 *   exact complement is a violet, and the nearest earth is a red oxide. Under a
 *   warm dusk it is a blue, and the nearest earth is green earth. Under a blue
 *   night it is a yellow, and the nearest earth is an ochre.
 *   `earths: false` lifts this; `hues` gives other arcs (GLOW_HUES).
 * - **Under a sky**: pass the sky's colour as `mean`, with GLOW_HUES, a value
 *   near 1 and a high chroma, and the ground is the bright orange a painter
 *   lays under a blue sky. The sky is then scumbled thin over it, so the orange
 *   shows through the blue in flecks and through the paint: at a distance the
 *   two mix optically to a warm, luminous grey-blue that neither makes alone.
 * - **Chroma**: relative to its value (chroma ÷ luminance, as hueOf reads it),
 *   as far as gamut allows. A burnt sienna is about 0.85 and a raw umber
 *   about 0.4, so a dark ground stays an earth and doesn't glow like a dye.
 */
export function toneGround(mean: RGB, { relation = 'complement' as GroundRelation, value = 0.7, chroma = 0.6, earths = true, hues = EARTH_HUES } = {}): RGB {
  const Yg = luminanceOf(Math.min(1, value * lightness(luminance(mean))));
  const h = hueOf(mean), w = relation === 'earth' ? 0 : smoothstep(0.03, 0.15, h.chroma);
  const t = relation === 'complement' ? h.theta + Math.PI : h.theta;
  const x = w * Math.cos(t) + (1 - w) * Math.cos(EARTH), y = w * Math.sin(t) + (1 - w) * Math.sin(EARTH);
  const th = Math.atan2(y, x), d = chromaAxis(earths ? earthHue(th, hues) : th);
  let kmax = Infinity;
  for (let i = 0; i < 3; i++) if (Math.abs(d[i]) > 1e-9) kmax = Math.min(kmax, d[i] < 0 ? Yg / -d[i] : (1 - Yg) / d[i]);
  const k = Math.min(Math.max(0, chroma) * Yg, Math.max(0, kmax));
  return [Yg + k * d[0], Yg + k * d[1], Yg + k * d[2]];
}

/**
 * Thin paint over the ground: laid at `opacity` over `ground` it reads as
 * opacity·paint + (1 − opacity)·ground. A painter mixes it so that it reads as
 * the colour meant, save for the glow they want through it: `glow` 0 mixes it
 * exactly (as far as paint can: none is darker than black), 1 lays the colour
 * meant as it is and lets the ground show through it.
 */
export function overGround(colour: RGB, ground: RGB, opacity: number, glow = 0): RGB {
  const a = Math.max(opacity, 1e-3);
  return [0, 1, 2].map((i) => {
    const exact = Math.max(0, (colour[i] - (1 - a) * ground[i]) / a);
    return exact + (colour[i] - exact) * clamp01(glow);
  }) as RGB;
}

