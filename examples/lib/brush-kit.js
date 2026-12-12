/**
 * brush-kit: the brush mark as a module any page can use.
 *
 * A picture is painted in passes, like an oil painter works: a block-in over
 * the whole canvas, then the masses of each form, the modelling, small marks
 * where the picture has edges, and thick lights last. Every mark is held to a
 * point on a surface (the block-in to the canvas), so marks ride with their
 * objects and hold still as the camera moves. Every frame each mark reads the
 * three.js picture under it:
 *   - its colour, pre-filtered to its own size;
 *   - the edge it is near;
 *   - the lens blur at its depth.
 * It then paints itself with everything it carries:
 *   colour, tone, opacity, brush speed, bristle texture, impasto, stipple,
 *   optical blend, edge control and focus.
 * The rules are src/core/brush.ts (tested in tools/test/brush.test.mjs). The
 * shaders below run the same arithmetic per mark; docs/brush-mark.md lays out
 * how it is packed.
 *
 *   STYLES        what a painter decides, per pass: size, shape, and each brush value with its spread
 *   placeMarks    surfaces → marks, blue noise per pass, each with its flow and brush
 *   blockInMarks  the canvas → the block-in pass, anchored to the screen
 *   createBrushwork  three.js: the picture each frame, then the marks painted from it
 *
 * No imports: three.js is passed in, as in tessera-kit.js.
 */

// ---- the rules (src/core/brush.ts), for the CPU side --------------------
const clamp01 = (x) => Math.min(1, Math.max(0, x));
export function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---- styles -------------------------------------------------------------
// Each pass: `size` (mark width, a share of the subject's height; for the
// block-in, of the canvas height), `aspect` (length ÷ width), `cover` (how many
// times its area the pass paints over), `flow` (contour: round the form; fall:
// down it; any: either), `turn` (radians of jitter on the flow), and each brush
// value as [mean, spread]. `gate` on a pass paints it only where the picture asks:
// 'edge' (detail) or 'light' (accents).
// The style's `ranges` spread each pass's sizes over that many octaves (largest ÷
// smallest = 2^range), and `refine` is where the smaller brushes go: a finer
// pass (modelling, detail) paints only where the picture at its size differs
// from the picture a pass coarser by more than `threshold` (each mark its own
// share of it), and the masses broaden by up to `broaden` where it doesn't.
// So flat light and open ground stay in big strokes, and the brushes get
// smaller toward the edges, the features, the busy places.
// The ground: `ground` is the canvas's colour as it comes; `tone`, if given, tones it for the picture
// (brush.ts toneGround): `value` × the picture's lightness, its hue `relation` to the picture's
// (complement · key · earth) at `chroma`, in the earths' hues (a ground is made of earth pigments), eased as
// the picture changes. Thin paint laid straight on it
// (the block-in) is mixed to read as the colour meant over it (brush.ts overGround), save `glow`.
// Under a sky (relation 'sky'): the ground is the sky's complement in red to orange (brush.ts GLOW_HUES), and
// with `scumble` the sky is painted that much thinner over it and the block-in there isn't mixed for it, so
// the orange shows through the blue to mix with it in the eye. The sky is what lies beyond createBrushwork's
// `sky` distance along the ray.
// The sketch has none: paper is the colour it is.
const P = (size, aspect, cover, flow, turn, brush, gate) => ({ size, aspect, cover, flow, turn, brush, gate });
const B = (o) => Object.assign({
  curve: [0.15, 0.3], speed: [0.5, 0.25], texture: [0.5, 0.25], impasto: [0.4, 0.2], stipple: [0, 0],
  blend: [0.07, 0.05], edge: [0.25, 0.15], tone: [0, 0.12], opacity: [0.92, 0.06],
}, o);

export const STYLES = {
  oil: {
    name: 'oil', ground: [0.22, 0.12, 0.06], tone: { relation: 'complement', value: 0.7, chroma: 0.6, glow: 0.5 }, relief: 1, gallery: [-0.45, 0.55, 0.7], blendHue: -1.2, follow: 1,
    ranges: [1.4, 1.2, 1.4, 1.2, 0.8], refine: { threshold: 0.05, octaves: 1.5, broaden: 0.6, widest: 0.07 }, contour: 0.85, punch: 0.35,
    passes: [
      P(0.09, 2.2, 1.6, 'any', 3.2, B({ speed: [0.75, 0.15], texture: [0.85, 0.1], impasto: [0.05, 0.05], edge: [0.6, 0.2], tone: [-0.45, 0.2], opacity: [0.85, 0.1], blend: [0.03, 0.03] })),
      P(0.022, 2.6, 2.0, 'fall', 0.45, B({ speed: [0.6, 0.2], texture: [0.7, 0.2], impasto: [0.25, 0.1], edge: [0.4, 0.15], tone: [-0.25, 0.15] })),
      P(0.010, 3.0, 1.9, 'contour', 0.35, B({ speed: [0.45, 0.25], texture: [0.5, 0.2], impasto: [0.45, 0.15], edge: [0.25, 0.1] })),
      P(0.0042, 2.2, 2.4, 'any', 0.25, B({ speed: [0.3, 0.2], texture: [0.3, 0.15], impasto: [0.5, 0.2], edge: [0.12, 0.08], blend: [0.08, 0.05] }), 'edge'),
      P(0.004, 1.6, 0.6, 'contour', 0.6, B({ speed: [0.2, 0.15], texture: [0.35, 0.2], impasto: [0.95, 0.05], edge: [0.15, 0.1], tone: [0.12, 0.08], blend: [0.02, 0.02] }), 'light'),
    ],
  },
  divisionist: {
    name: 'divisionist', ground: [0.55, 0.5, 0.42], tone: { relation: 'key', value: 1.25, chroma: 0.12, glow: 0.3 }, relief: 0.6, gallery: [-0.45, 0.55, 0.7], blendHue: -1.2, follow: 0.3,
    ranges: [1.2, 1.0, 1.0, 0.8, 0.6], refine: { threshold: 0.04, octaves: 1.2, broaden: 0.3, widest: 0.05 }, contour: 0.3, punch: 0.25,
    passes: [
      P(0.07, 1.4, 1.4, 'any', 3.2, B({ speed: [0.4, 0.2], texture: [0.4, 0.2], impasto: [0.05, 0.05], edge: [0.5, 0.2], tone: [-0.2, 0.2], opacity: [0.7, 0.1], blend: [0.3, 0.1] })),
      P(0.02, 1.3, 1.6, 'contour', 3.2, B({ speed: [0.15, 0.1], texture: [0.3, 0.2], impasto: [0.35, 0.15], stipple: [0.85, 0.1], edge: [0.15, 0.1], blend: [0.75, 0.15] })),
      P(0.009, 1.2, 1.8, 'contour', 3.2, B({ speed: [0.1, 0.1], texture: [0.3, 0.2], impasto: [0.45, 0.15], stipple: [1, 0], edge: [0.1, 0.05], blend: [0.9, 0.1] })),
      P(0.005, 1.1, 1.4, 'any', 3.2, B({ speed: [0.1, 0.1], impasto: [0.5, 0.15], stipple: [1, 0], edge: [0.08, 0.04], blend: [0.8, 0.1] }), 'edge'),
      P(0.0045, 1.0, 0.9, 'any', 3.2, B({ speed: [0.05, 0.05], impasto: [0.9, 0.1], stipple: [1, 0], edge: [0.1, 0.05], tone: [0.2, 0.1], blend: [0.5, 0.1] }), 'light'),
    ],
  },
  sketch: {
    name: 'sketch', ground: [0.62, 0.58, 0.5], relief: 0.35, gallery: [-0.45, 0.55, 0.7], blendHue: -1.2, follow: 1,
    ranges: [1.4, 1.2, 1.4, 1.2, 0.8], refine: { threshold: 0.05, octaves: 1.5, broaden: 0.4, widest: 0.06 }, contour: 0.85, punch: 0.3,
    passes: [
      P(0.11, 3.0, 0.9, 'any', 3.2, B({ speed: [0.9, 0.1], texture: [1, 0], impasto: [0, 0], edge: [0.7, 0.2], tone: [-0.3, 0.3], opacity: [0.45, 0.15], blend: [0, 0] })),
      P(0.03, 4.5, 1.1, 'fall', 0.3, B({ speed: [0.9, 0.1], texture: [0.95, 0.05], impasto: [0.08, 0.05], edge: [0.3, 0.1], opacity: [0.65, 0.15], blend: [0.05, 0.05] })),
      P(0.012, 5.0, 1.0, 'contour', 0.25, B({ speed: [0.85, 0.1], texture: [0.9, 0.1], impasto: [0.12, 0.05], edge: [0.2, 0.1], opacity: [0.75, 0.15], blend: [0.05, 0.05] })),
      P(0.005, 5.5, 1.2, 'any', 0.2, B({ speed: [0.8, 0.15], texture: [0.8, 0.1], impasto: [0.15, 0.05], edge: [0.08, 0.05], tone: [-0.35, 0.15] }), 'edge'),
      P(0.0045, 2.0, 0.6, 'contour', 0.5, B({ speed: [0.6, 0.2], texture: [0.6, 0.2], impasto: [0.4, 0.1], edge: [0.1, 0.05], tone: [0.2, 0.1] }), 'light'),
    ],
  },
};
// brush.ts sizeSpread / spreadArea, inline (this file has no build step)
const sizeSpread = (u, r) => 2 ** (r * (u - 0.5));
const spreadArea = (r) => (r < 1e-6 ? 1 : (2 ** r - 2 ** -r) / (2 * r * Math.LN2));
export const BRUSH_KEYS = ['curve', 'speed', 'texture', 'impasto', 'stipple', 'blend', 'edge', 'tone', 'opacity'];
const GATE = { edge: 1, light: 2 };

// ---- placing marks on surfaces ------------------------------------------

/**
 * parts: [{ positions: Float32Array (xyz per vertex, carrier space), normals, index (or null), opts }]
 * opts (optional, per part): how this surface is painted against the style.
 *   scale    mark size × (a background, or something far off, paints bigger)
 *   first, last   the passes it gets (default 1 … 4)
 *   stretch, cover, turn   length ×, coverage ×, extra jitter on the flow (radians)
 *   flow     'fall' | 'contour' | 'any': overrides the pass's
 *   brush    { speed: [mean, spread], stipple: …, … }: the material's own brush (foliage dabs, water sweeps)
 *   field    (x, y, z) → [fx, fy, fz]: where the surface is flat, the way marks run (a flow field)
 *   refine   × the style's refine threshold, 0 … 4 (0: the finer passes paint everywhere; ground you want
 *            to keep busy near the eye takes less than 1)
 * Returns per part, per surface pass (1…4), the marks packed for the GPU.
 * `H` is the subject's height (mark sizes are a share of it); `budget` scales every pass's count, by making
 * its marks bigger (coverage stays).
 * Marks are blue noise within a pass: a candidate is dropped if a mark of the same part,
 * facing the same way, is nearer than 0.7 of the spacing. Flow: 'fall' runs down the form
 * (the up axis projected onto the surface), 'contour' round it.
 */
export function placeMarks(parts, style, { H = 1, seed = 7, budget = 1, up = [0, 1, 0], maxPerPass = 250000 } = {}) {
  const rand = mulberry32(seed);
  const out = parts.map(() => []);
  // the area of each triangle, per part
  const O = parts.map((p) => p.opts || p.loose || {});
  const tris = parts.map((p) => {
    const idx = p.index || Uint32Array.from({ length: p.positions.length / 3 }, (_, i) => i);
    const n = idx.length / 3, cum = new Float64Array(n);
    let total = 0;
    const P = p.positions;
    for (let t = 0; t < n; t++) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      total += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      cum[t] = total;
    }
    return { idx, cum, total };
  });

  style.passes.forEach((pass, L) => {
    if (L === 0) return;                                   // the block-in is the canvas's
    // each part's marks: its own size (a loose background paints bigger) and count
    const ws = O.map((o) => pass.size * H * (o.scale ?? 1) / Math.sqrt(budget * (o.budget ?? 1)));   // a smaller budget: fewer, bigger marks
    const asp = O.map((o) => pass.aspect * (o.stretch ?? 1)), cov = O.map((o) => pass.cover * (o.cover ?? 1));
    const range = style.ranges ? style.ranges[L] : 0.6, area = spreadArea(range);     // a wide range: fewer marks, of every size
    const want = O.map((o, i) => (L > (o.last ?? 4) || L < (o.first ?? 1)) ? 0 : cov[i] * tris[i].total / (ws[i] * ws[i] * asp[i] * area));
    const sum = want.reduce((a, b) => a + b, 0);
    if (!sum) return;
    const target = Math.min(maxPerPass, Math.round(sum));
    const r2s = ws.map((w, i) => (0.7 * Math.sqrt(w * w * asp[i] / cov[i])) ** 2);
    const cs = Math.sqrt(Math.min(...r2s.filter((_, i) => want[i] > 0)));       // cells the finest keep-out wide
    const grid = new Map();
    const key = (x, y, z) => ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) | 0;
    const bufs = parts.map(() => ({ A: [], N: [], F: [], Bb: [], Pp: [], T: [] }));
    let n = 0, tries = 0;
    const cp = [0, 0, 0], cn = [0, 0, 0];
    while (n < target && tries < target * 6) {
      tries++;
      // pick a part by its share of the marks, then a triangle by area, then a point
      let y = rand() * sum, pi = 0;
      while (pi < parts.length - 1 && (y > want[pi] || !want[pi])) { y -= want[pi]; pi++; }
      const T = tris[pi], p = parts[pi], r2 = r2s[pi], w = ws[pi], len = w * asp[pi];
      const x = rand() * T.total;
      let lo = 0, hi = T.cum.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (T.cum[m] < x) lo = m + 1; else hi = m; }
      const a = T.idx[lo * 3] * 3, b = T.idx[lo * 3 + 1] * 3, c = T.idx[lo * 3 + 2] * 3;
      let u = rand(), v = rand(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const z = 1 - u - v;
      for (let k = 0; k < 3; k++) {
        cp[k] = p.positions[a + k] * z + p.positions[b + k] * u + p.positions[c + k] * v;
        cn[k] = p.normals[a + k] * z + p.normals[b + k] * u + p.normals[c + k] * v;
      }
      const nl = Math.hypot(cn[0], cn[1], cn[2]) || 1; cn[0] /= nl; cn[1] /= nl; cn[2] /= nl;
      // keep-out
      const ix = Math.floor(cp[0] / cs), iy = Math.floor(cp[1] / cs), iz = Math.floor(cp[2] / cs);
      const span = Math.ceil(Math.sqrt(r2) / cs);
      let near = false;
      for (let dx = -span; dx <= span && !near; dx++) for (let dy = -span; dy <= span && !near; dy++) for (let dz = -span; dz <= span && !near; dz++) {
        const cell = grid.get(key(ix + dx, iy + dy, iz + dz)); if (!cell) continue;
        for (const m of cell) {
          if (m[0] !== pi) continue;
          const ex = m[1] - cp[0], ey = m[2] - cp[1], ez = m[3] - cp[2];
          if (ex * ex + ey * ey + ez * ez < r2 && m[4] * cn[0] + m[5] * cn[1] + m[6] * cn[2] > 0.5) { near = true; break; }
        }
      }
      if (near) continue;
      const k0 = key(ix, iy, iz);
      (grid.get(k0) || grid.set(k0, []).get(k0)).push([pi, cp[0], cp[1], cp[2], cn[0], cn[1], cn[2]]);
      n++;
      // the form's flow here
      const fk = O[pi].flow || pass.flow, flowKind = fk === 'any' ? (rand() < 0.5 ? 'fall' : 'contour') : fk;
      const ud = up[0] * cn[0] + up[1] * cn[1] + up[2] * cn[2];
      let f = [up[0] - cn[0] * ud, up[1] - cn[1] * ud, up[2] - cn[2] * ud];         // down the form
      if (O[pi].field && Math.hypot(...f) < 0.5) {         // flat ground: the page's own flow field (wind in the grass)
        const v = O[pi].field(cp[0], cp[1], cp[2]), d = v[0] * cn[0] + v[1] * cn[1] + v[2] * cn[2];
        f = [v[0] - cn[0] * d, v[1] - cn[1] * d, v[2] - cn[2] * d];
      } else if (Math.hypot(...f) < 0.15) f = [1 - cn[0] * cn[0], -cn[0] * cn[1], -cn[0] * cn[2]];   // a flat top: any way across
      if (flowKind === 'contour') f = [cn[1] * f[2] - cn[2] * f[1], cn[2] * f[0] - cn[0] * f[2], cn[0] * f[1] - cn[1] * f[0]];
      let fl = Math.hypot(...f) || 1; f = f.map((q) => q / fl);
      const ang = (rand() - 0.5) * (pass.turn + (O[pi].turn ?? 0));     // turn in the tangent plane
      const g = [cn[1] * f[2] - cn[2] * f[1], cn[2] * f[0] - cn[0] * f[2], cn[0] * f[1] - cn[1] * f[0]];
      f = [f[0] * Math.cos(ang) + g[0] * Math.sin(ang), f[1] * Math.cos(ang) + g[1] * Math.sin(ang), f[2] * Math.cos(ang) + g[2] * Math.sin(ang)];
      const own = O[pi].brush;
      const j = (k) => { const [m, s] = (own && own[k]) || pass.brush[k]; return m + (rand() * 2 - 1) * s; };
      const sz = sizeSpread(rand(), range);
      const sd = rand(), sign = rand() < 0.5 ? -1 : 1;
      const o = bufs[pi];
      o.A.push(cp[0], cp[1], cp[2], L + Math.min(3.9, Math.max(0, O[pi].refine ?? 1)) / 10);   // pass, and its refine × in tenths
      o.N.push(cn[0], cn[1], cn[2], sd);
      o.F.push(f[0], f[1], f[2], len * sz * (0.8 + 0.4 * rand()));
      o.Bb.push(w * sz, j('curve') * (rand() < 0.5 ? -1 : 1), clamp01(j('speed')), clamp01(j('texture')));
      o.Pp.push(clamp01(j('impasto')), clamp01(j('stipple')), sign * Math.max(0, j('blend')), clamp01(j('edge')));
      o.T.push(j('tone'), clamp01(j('opacity')), style.blendHue + (rand() - 0.5) * 0.8, GATE[pass.gate] || 0);
    }
    bufs.forEach((o, pi) => {
      const count = o.A.length / 4;
      out[pi][L] = { count, A: new Float32Array(o.A), N: new Float32Array(o.N), F: new Float32Array(o.F), B: new Float32Array(o.Bb), P: new Float32Array(o.Pp), T: new Float32Array(o.T) };
    });
  });
  return out;
}

/** The block-in: marks over the whole canvas on a jittered grid, anchored to the screen (NDC). */
export function blockInMarks(style, aspect, { seed = 11, budget = 1 } = {}) {
  const pass = style.passes[0], rand = mulberry32(seed);
  const w = pass.size, len = w * pass.aspect;                       // shares of the canvas height
  const range = style.ranges ? style.ranges[0] : 0.6;
  const n = Math.round(budget * pass.cover * aspect / (w * len * spreadArea(range)));
  const A = [], N = [], F = [], Bb = [], Pp = [], T = [];
  const j = (k) => { const [m, s] = pass.brush[k]; return m + (rand() * 2 - 1) * s; };
  const cols = Math.ceil(Math.sqrt(n * aspect)), rows = Math.ceil(n / cols);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = ((c + rand()) / cols) * 2 - 1, y = ((r + rand()) / rows) * 2 - 1;
    const a = (rand() - 0.5) * pass.turn, sz = sizeSpread(rand(), range);
    A.push(x, y, 0, 0); N.push(0, 0, 1, rand());
    F.push(Math.cos(a), Math.sin(a), 0, len * sz);
    Bb.push(w * sz, j('curve'), clamp01(j('speed')), clamp01(j('texture')));
    Pp.push(clamp01(j('impasto')), clamp01(j('stipple')), (rand() < 0.5 ? -1 : 1) * Math.max(0, j('blend')), clamp01(j('edge')));
    T.push(j('tone'), clamp01(j('opacity')), style.blendHue + (rand() - 0.5) * 0.8, -1);   // −1: anchored to the screen
  }
  return { count: A.length / 4, A: new Float32Array(A), N: new Float32Array(N), F: new Float32Array(F), B: new Float32Array(Bb), P: new Float32Array(Pp), T: new Float32Array(T) };
}

// ---- the shaders ----------------------------------------------------------
// Instance layout (6 × vec4): see docs/brush-mark.md.
//   aA anchor.xyz, pass + refine/10   aN normal.xyz, seed   aF flow.xyz, length
//   aB width, curve, speed, texture   aP impasto, stipple, ±blend, edge   aT tone, opacity, hue, gate (−1 screen)
const VERT = /* glsl */`
#include <packing>
uniform sampler2D uRef, uDepth;
uniform vec2 uRes;
uniform float uNear, uFar, uFocalPx, uFocus, uAperture, uFollow, uLean;
uniform vec3 uK0;          // global scales: size, opacity, tone (stops)
uniform vec4 uK1;          // speed, texture, impasto, stipple (scales)
uniform vec4 uK2;          // blend, edge, curve, gate strength
uniform vec4 uRefine;      // the range of brushes: threshold, octaves to the pass coarser, broaden, widest (share of the canvas height)
uniform vec4 uGaze;        // the centre of interest (NDC) and the reach of clear sight (an ellipse, NDC)
uniform vec4 uVision;      // how much the edge of sight loses, distance lost from … to (ln of depth ÷ focus), contrast where found
uniform float uContour;    // how far strokes turn to lie across the line of sight (brush.ts viewContour)
uniform sampler2D uGroundTex;   // the ground's colour (1×1, the key pass's)
uniform float uGlow;       // how much of the ground thin paint lets through (brush.ts overGround)
uniform vec2 uProj;        // the projection's x and y scale: a pixel's ray
uniform vec3 uScumble;     // the sky (from this distance along the ray), how thin it is painted there (0 … 1), and
                           // whether the ground is left to show through it as it is (1) or mixed for (0)
uniform float uLaid[5];    // how much of each pass has been laid so far (0 … 1): a painting part-way through
attribute vec4 aA, aN, aF, aB, aP, aT;
varying vec2 vST;          // along (0 lands … 1 lifts), across (−0.65 … 0.65 of the width)
varying vec3 vCol;
varying vec4 vB;           // width px, length px, speed, texture
varying vec4 vP;           // impasto (after value), stipple, edge softness, seed
varying vec4 vData;        // opacity (after value, gates, visibility), contrast, luminance, pass
varying vec4 vRaw;         // for the data view: tone, blend, coc px, gate
varying vec3 vZ;           // the mark's distance along its ray (0: the canvas's), how far it reaches in depth, how lost it is
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float lstar(float Y) { Y = max(Y, 0.0); return clamp((Y > 0.008856 ? 116.0 * pow(Y, 1.0 / 3.0) - 16.0 : 903.3 * Y) / 100.0, 0.0, 1.0); }
vec3 chromaAxis(float th) {                          // brush.ts: luminance-free, unit
  vec3 RG = normalize(vec3(1.0, -0.2126 / 0.7152, 0.0));
  vec3 BY = normalize(vec3(-0.0722 / 0.9278, -0.0722 / 0.9278, 1.0));
  return normalize(cos(th) * RG + sin(th) * BY);
}
void main() {
  float pass = floor(aA.w + 1e-3), refineK = (aA.w - pass) * 10.0, seed = aN.w, gate = aT.w;
  if (gate < -0.5) refineK = 1.0;
  bool screen = gate < -0.5;
  vec4 clip; vec2 dirPx; float wpx, lpx, depth, facing = 1.0;
  vec3 nW = vec3(0.0, 0.0, 1.0), wpW = vec3(0.0);
  if (screen) {
    clip = vec4(aA.xy, 0.0, 1.0);
    dirPx = aF.xy;
    wpx = aB.x * uRes.y * uK0.x; lpx = aF.w * uRes.y * uK0.x;
    depth = uFar;
  } else {
    vec4 wp = modelMatrix * vec4(aA.xyz, 1.0);
    vec4 vp = viewMatrix * wp;
    clip = projectionMatrix * vp;
    depth = -vp.z;
    wpW = wp.xyz;
    nW = normalize(mat3(modelMatrix) * aN.xyz);
    facing = dot(nW, normalize(cameraPosition - wp.xyz));
    vec3 fW = normalize(mat3(modelMatrix) * aF.xyz);
    vec4 c2 = projectionMatrix * viewMatrix * vec4(wp.xyz + fW * aF.w * 0.5, 1.0);
    dirPx = (c2.xy / c2.w - clip.xy / clip.w) * uRes * 0.5;
    if (dot(dirPx, dirPx) < 1e-6) dirPx = vec2(1.0, 0.0);
    wpx = aB.x * uK0.x * uFocalPx / max(depth, 1e-3);
    lpx = aF.w * uK0.x * uFocalPx / max(depth, 1e-3);
  }
  vec2 ndc = clip.xy / clip.w, uv = ndc * 0.5 + 0.5;
  // is it the sky? (scumbled thin there, over a ground laid for it to show through)
  float skyK = uScumble.y > 0.0 ? smoothstep(uScumble.x * 0.985, uScumble.x,
    -perspectiveDepthToViewZ(texture(uDepth, clamp(uv, 0.0, 1.0)).r, uNear, uFar) * length(vec3(ndc / uProj, 1.0))) : 0.0;
  // is its point what the picture shows there? (not behind something, not facing away)
  float vis = 1.0;
  if (!screen) {
    float zref = -perspectiveDepthToViewZ(texture(uDepth, uv).r, uNear, uFar);
    vis = step(depth, zref + max(aB.x * 2.0, 0.004 * depth)) * smoothstep(-0.1, 0.15, facing);
    if (clip.w <= 0.0 || any(lessThan(uv, vec2(-0.05))) || any(greaterThan(uv, vec2(1.05)))) vis = 0.0;
  }
  // vision (brush.ts lostness): found where the eye is; lost toward the edges of sight, and into the distance
  // (or too near), as the air and the eye lose them
  float lostPlace = uVision.x * smoothstep(1.0, 1.8, length((ndc - uGaze.xy) / uGaze.zw));
  float lr = screen ? 0.0 : log(max(depth, 1e-3) / max(uFocus, 1e-3));
  float lostDeep = screen ? 0.0 : max(smoothstep(uVision.y, uVision.z, lr), smoothstep(0.7, 1.6, -lr));
  float lost = 1.0 - (1.0 - lostPlace) * (1.0 - lostDeep);
  // read the picture, pre-filtered to the mark's size; a lost mark reads it softer still (less said, less contrast)
  float lod = log2(max(1.0, wpx * (gate > 0.5 && gate < 1.5 ? 0.35 : 0.6))) + lost;
  vec3 col = textureLod(uRef, uv, lod).rgb;
  float Y = lum(col);
  vec2 px = 1.0 / uRes, r = px * max(1.0, wpx * 0.75);
  float lx = lum(textureLod(uRef, uv + vec2(r.x, 0.0), lod).rgb) - lum(textureLod(uRef, uv - vec2(r.x, 0.0), lod).rgb);
  float ly = lum(textureLod(uRef, uv + vec2(0.0, r.y), lod).rgb) - lum(textureLod(uRef, uv - vec2(0.0, r.y), lod).rgb);
  vec2 g = vec2(lx, ly);
  float contrast = clamp(0.5 * length(g) / (Y + 0.03), 0.0, 1.0);
  // which way it runs: the form's flow, laid across the line of sight (brush.ts viewContour: flat on a
  // receding plane, along a turning outline), then turned along an edge in the picture (strokeAxis)
  vec2 D = normalize(dirPx);
  if (!screen && uContour > 0.0) {
    vec3 C = cross(nW, normalize(cameraPosition - wpW));
    float sw = length(C);
    if (sw > 1e-4) {
      vec4 c3 = projectionMatrix * viewMatrix * vec4(wpW + C / sw * aF.w * 0.5, 1.0);
      vec2 dc = (c3.xy / c3.w - clip.xy / clip.w) * uRes * 0.5;
      if (dot(dc, dc) > 1e-6) {
        dc = normalize(dc);
        float j = (fract(seed * 13.7 + 0.17) - 0.5) * 0.7;            // the hand's wander, about ±20°
        dc = vec2(cos(j) * dc.x - sin(j) * dc.y, sin(j) * dc.x + cos(j) * dc.y);
        if (dot(dc, D) < 0.0) dc = -dc;
        vec2 m = mix(D, dc, uContour * smoothstep(0.25, 0.85, sw));
        D = length(m) > 1e-5 ? normalize(m) : dc;
      }
    }
  }
  if (length(g) > 1e-6) {
    vec2 iso = normalize(vec2(-g.y, g.x));
    if (dot(iso, D) < 0.0) iso = -iso;
    float w = smoothstep(0.08, 0.35, contrast) * (screen ? 1.0 : uFollow);
    vec2 m = mix(D, iso, w);
    D = length(m) > 1e-5 ? normalize(m) : iso;
  }
  // the range of brushes (brush.ts refineKeep, broadenBy): how far the picture here, at this mark's size,
  // is from the picture a pass coarser. The finer passes paint only where that says something the bigger
  // brush could not; the broad ones grow where it doesn't.
  // Where the eye is, smaller brushes come in sooner; where it isn't, they hardly come at all.
  vec3 colC = textureLod(uRef, uv, lod + uRefine.y).rgb;
  if (uRefine.x > 0.0) {
    float err = max(length(col - colC) / (lum(colC) + 0.05), 0.6 * contrast);
    float seen = mix(0.6, 3.0, lost);
    if (pass > 1.5 && pass < 3.5) {
      float t = uRefine.x * refineK * seen * (0.35 + 1.3 * fract(seed * 7.13 + 0.31));
      vis *= smoothstep(0.7 * t, 1.3 * t, err);
    } else if (pass < 1.5) {
      float t = max(uRefine.x * refineK * seen, 1e-4);
      float b = 1.0 + uRefine.z * (1.0 - smoothstep(0.5 * t, 1.5 * t, err));
      b = min(b, max(1.0, uRefine.w * uRes.y / wpx));          // no wider than the widest brush on the canvas
      wpx *= b; lpx = min(lpx * mix(1.0, b, 0.6), max(lpx, 3.0 * uRefine.w * uRes.y));
    }
  }
  // contrast where the eye is (brush.ts focusContrast): the colour pushed from its surround
  // (held to a share of the colour itself, so a dark beside a glare is deepened, never put out)
  col = clamp(colC + (col - colC) * (1.0 + uVision.w * (1.0 - lost)), col * 0.62, col * 1.6);
  Y = lum(col);
  // the passes that paint only where the picture asks; the drawing and the accents go where the eye is
  if (gate > 0.5 && gate < 1.5) vis *= mix(1.0, smoothstep(0.05, 0.18, contrast), uK2.w) * (1.0 - 0.85 * lost);   // detail: at edges
  if (gate > 1.5) {                                                                                // accents: brighter than around
    float Ym = lum(textureLod(uRef, uv, lod + 2.0).rgb), Yf = lum(textureLod(uRef, vec2(0.5), 20.0).rgb);
    vis *= mix(1.0, smoothstep(1.1, 1.5, Y / (Ym + 1e-4)) * smoothstep(2.0, 3.5, Y / (Yf + 1e-4)), uK2.w) * (1.0 - lost);
  }
  // at an edge a painter shortens the stroke
  lpx *= mix(1.0, 0.6, smoothstep(0.1, 0.4, contrast));
  // focus: the lens's blur at this depth, in pixels
  float coc = screen ? 0.0 : uAperture * uFocalPx * abs(depth - uFocus) / max(depth * uFocus, 1e-3);
  wpx = max(wpx + 0.5 * coc, 1.5); lpx = max(lpx + 0.5 * coc, wpx);
  float soft = clamp(max(max(min(clamp(aP.w * uK2.y, 0.0, 1.0), 0.08 + 8.0 / wpx), coc / wpx), 0.6 * lost), 0.0, 1.0);   // edgeSoftness: a big brush keeps a firm edge, unless it is lost
  // a painting part-way through: each pass is laid mark by mark, from where the eye is outward (and by chance)
  float laid = uLaid[int(pass + 0.5)];
  if (laid < 1.0) {
    float order = mix(fract(seed * 91.7 + 0.23), clamp(length((ndc - uGaze.xy) * vec2(0.5, 0.7)), 0.0, 1.0), 0.4);
    vis *= smoothstep(order, order + 0.05, laid * 1.05);
  }
  // value: fat over lean, lean darks
  float L = lstar(Y);
  float fat = 0.3 + 0.7 * smoothstep(0.25, 0.85, L);
  float lean = uLean + (1.0 - uLean) * smoothstep(0.1, 0.55, L);
  float opac = clamp(aT.y * uK0.y, 0.0, 1.0) * (pass > 0.5 && pass < 2.5 ? lean : 1.0) * vis * (1.0 - uScumble.y * skyK);   // darks thin in the masses, not in the drawing
  // a mark that lays no paint (hidden, turned away, not asked for by the picture) is not drawn at all
  if (opac < 0.004) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  // tone, then the optical pair (brush.ts opticalPair, one side per mark)
  col *= exp2(aT.x + uK0.z);
  float amt = abs(aP.z) * uK2.x, sgn = sign(aP.z);
  vec3 d = chromaAxis(aT.z);
  float k = amt * lum(col);
  for (int i = 0; i < 3; i++) { float a = abs(d[i]); if (a > 1e-6) k = min(k, min(col[i], max(0.0, 1.0 - col[i])) / a); }
  col += sgn * max(k, 0.0) * d;
  // the block-in is laid straight on the ground, thin: mixed to read right over it, save the glow (brush.ts overGround)
  if (pass < 0.5) {
    float a0 = max(clamp(aT.y * uK0.y, 0.0, 1.0), 1e-3);
    vec3 gr = texture(uGroundTex, vec2(0.5)).rgb, exact = max((col - (1.0 - a0) * gr) / a0, 0.0);
    col = exact + (col - exact) * mix(uGlow, 1.0, skyK * uScumble.z);
  }
  // the quad: along D, across its normal, bent
  float s = position.x, v = position.y * 1.3;
  vec2 N = vec2(-D.y, D.x);
  float bend = clamp(aB.y * uK2.z, -1.0, 1.0) * lpx * ((s - 0.5) * (s - 0.5) - 0.25);
  vec2 off = D * (s - 0.5) * lpx + N * (v * wpx + bend);
  clip.xy += off * 2.0 / uRes * clip.w;
  gl_Position = clip;
  vST = vec2(s, v);
  vCol = col;
  vB = vec4(wpx, lpx, clamp(aB.z * uK1.x, 0.0, 1.0), clamp(aB.w * uK1.y, 0.0, 1.0));
  vP = vec4(clamp(aP.x * uK1.z, 0.0, 1.0) * fat * (1.0 - 0.6 * lost), clamp(aP.y * uK1.w, 0.0, 1.0), soft, seed);
  vData = vec4(opac, contrast, Y, pass);
  vRaw = vec4(aT.x + uK0.z, amt, coc, gate);
  float dist = screen ? 0.0 : length((viewMatrix * modelMatrix * vec4(aA.xyz, 1.0)).xyz);   // along its ray, not view depth
  vZ = screen ? vec3(0.0, 0.0, lost) : vec3(dist, aF.w * uK0.x * 0.6 + 0.015 * dist, lost);
}`;

const FRAG = /* glsl */`
#include <packing>
uniform sampler2D uDepth;
uniform vec2 uRes;
uniform float uNear, uFar;
uniform vec2 uProj;        // the projection's x and y scale: a pixel's ray
uniform vec3 uGallery;     // the light on the canvas itself (relief)
uniform float uRelief;
uniform int uShow;         // 0 paint; else one value as false colour (see SHOW)
uniform float uFade;       // this carrier's marks coming in or going (1: fully there)
varying vec2 vST;
varying vec3 vCol;
varying vec4 vB, vP, vData, vRaw;
varying vec3 vZ;
float hash(float n) { return fract(sin(n) * 43758.5453123); }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float vnoise(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
vec3 ramp(float t) {       // dark blue → teal → yellow
  t = clamp(t, 0.0, 1.0);
  return mix(mix(vec3(0.05, 0.03, 0.25), vec3(0.0, 0.55, 0.55), smoothstep(0.0, 0.5, t)), vec3(1.0, 0.9, 0.2), smoothstep(0.5, 1.0, t));
}
void main() {
  float s = vST.x, v = vST.y, wpx = vB.x, lpx = vB.y, speed = vB.z, tex = vB.w;
  float imp = vP.x, stip = vP.y, soft = max(vP.z, 1.2 / wpx), seed = vP.w;
  // the footprint: lands round, a fast stroke tapers to its lift, a slow one ends blunt
  float capA = clamp(0.5 * wpx / lpx, 0.02, 0.5);
  float hw = 0.5 * mix(1.0, 1.0 - 0.8 * s * s, speed);
  hw *= sqrt(clamp(s / capA, 0.0, 1.0)) * sqrt(clamp((1.0 - s) / (capA * (1.0 - speed) + 1e-3), 0.0, 1.0));
  float body = smoothstep(-0.5 * soft, 0.5 * soft, hw - abs(v));
  // bristles: each leaves paint while the brush's load is above its own threshold (brush.ts paintLoad)
  float nb = mix(6.0, 30.0, tex) * clamp(wpx / 12.0, 0.4, 1.6);
  float br = vnoise((v + 0.65) * nb + seed * 97.0);
  float load = clamp(1.0 - speed * pow(s, 1.6) * (0.55 + 0.45 * tex), 0.0, 1.0);
  float thr = 0.45 + (br - 0.5) * 0.9 * tex;
  float dry = smoothstep(thr - 0.06, thr + 0.06, load + 0.45 * (1.0 - speed));
  float stroke = body * mix(1.0, dry, smoothstep(0.0, 0.2, speed * tex + speed * 0.3));
  // stipple: the stroke as a row of dabs
  float n = max(1.0, floor(lpx / (wpx * 0.85)));
  float ci = floor(s * n), cs = fract(s * n);
  vec2 q = vec2((cs - 0.5) * lpx / n / wpx, v + (hash(ci + seed * 7.0) - 0.5) * 0.3);
  float rr = 0.3 + 0.14 * hash(ci * 3.1 + seed * 13.0);
  float dab = smoothstep(rr + 0.5 * soft, rr - 0.5 * soft, length(q));
  float mask = mix(stroke, dab, stip);
  // impasto: paint stands up along the bristles and piles where the brush lifts
  float ridge = vnoise((v + 0.65) * nb * 2.3 + seed * 17.0);
  float h = imp * mask * (0.55 + 0.45 * ridge + 0.6 * smoothstep(0.7, 1.0, s) * (1.0 - stip));
  vec2 gh = vec2(dFdx(h), dFdy(h)) * uRelief * 6.0;
  float a = mask * vData.x * uFade;
  // edge control: where the picture shows another surface, a found edge stops the mark;
  // a lost one lets it spill over (by its softness). Nothing paints over what is in front of it,
  // unless both are far off and the mark is lost: then the edge between them goes too.
  if (vZ.x > 0.0) {
    vec2 ndc = gl_FragCoord.xy / uRes * 2.0 - 1.0;
    float z = -perspectiveDepthToViewZ(texture(uDepth, gl_FragCoord.xy / uRes).r, uNear, uFar) * length(vec3(ndc / uProj, 1.0));
    float off = smoothstep(vZ.y, 2.0 * vZ.y, abs(z - vZ.x));
    float allow = vZ.z * smoothstep(0.25, 0.6, z / vZ.x);
    a *= z < vZ.x ? mix(1.0 - off, 1.0, 0.8 * allow) : mix(1.0, max(0.85 * smoothstep(0.15, 0.8, vP.z), vZ.z), off);
  }
  if (a < 0.004) discard;
  vec3 nrm = normalize(vec3(-gh, 1.0));
  float shade = 1.0 + 0.8 * (dot(nrm, uGallery) - uGallery.z);
  float spec = pow(max(0.0, dot(reflect(-uGallery, nrm), vec3(0.0, 0.0, 1.0))), 40.0) * imp * 0.35 * uRelief;
  vec3 c = vCol * shade + spec * (0.6 + 0.4 * vCol);
  if (uShow > 0) {
    float t = uShow == 1 ? vData.w / 4.0 : uShow == 2 ? vRaw.x * 0.5 + 0.5 : uShow == 3 ? vData.x : uShow == 4 ? speed
            : uShow == 5 ? tex : uShow == 6 ? imp : uShow == 7 ? stip : uShow == 8 ? vRaw.y : uShow == 9 ? soft
            : uShow == 10 ? vData.y : uShow == 11 ? vRaw.z / 20.0 : uShow == 12 ? log2(wpx / 2.0) / 7.0   // size: 2 … 256 px
            : vZ.z;
    c = uShow >= 14 ? vec3(lum(vCol)) * 0.45 * shade : ramp(t) * shade;    // air, ground: the marks grey
    a = mask;
  }
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The data view: which value each mark shows as false colour. */
export const SHOW = ['paint', 'pass', 'tone', 'opacity', 'speed', 'texture', 'impasto', 'stipple', 'blend', 'edge', 'contrast', 'focus', 'size', 'lost', 'air', 'ground'];

const CANVAS_VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const CANVAS_FRAG = /* glsl */`
uniform sampler2D uGroundTex; uniform vec2 uRes;
varying vec2 vUv;
void main() {
  vec2 p = vUv * uRes / 3.0;                         // a linen weave, about 3 px a thread
  float wx = 0.5 + 0.5 * sin(p.x * 3.14159) * sign(sin(p.y * 1.5708));
  float wy = 0.5 + 0.5 * sin(p.y * 3.14159) * sign(sin(p.x * 1.5708 + 1.0));
  float weave = mix(wx, wy, 0.5);
  gl_FragColor = vec4(texture(uGroundTex, vec2(0.5)).rgb * (0.9 + 0.2 * weave), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;


// The ground for the picture (brush.ts toneGround), eased toward it: one texel, read by the canvas and the marks.
const KEY_FRAG = /* glsl */`
#include <packing>
uniform sampler2D uRef, uPrev, uDepth;
uniform vec3 uGround;      // the canvas as it comes (relation 0), and where toning starts
uniform vec4 uTone;        // relation (0 as it comes, 1 complement, 2 key, 3 earth, 4 under the sky), value, chroma, ease (0 … 1 this frame)
uniform vec2 uProj;
uniform float uNear, uFar, uSky;   // the sky: from this distance along the ray
varying vec2 vUv;
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float lstar(float Y) { Y = max(Y, 0.0); return clamp((Y > 0.008856 ? 116.0 * pow(Y, 1.0 / 3.0) - 16.0 : 903.3 * Y) / 100.0, 0.0, 1.0); }
float lumOf(float L) { float f = (L * 100.0 + 16.0) / 116.0; return L > 0.08 ? f * f * f : L * 100.0 * 27.0 / 24389.0; }
const vec3 RG = vec3(0.958546, -0.284937, 0.000000), BY = vec3(-0.077351, -0.077351, 0.993999);   // brush.ts's chroma axes
void main() {
  vec3 g = uGround;
  if (uTone.x > 0.5) {
    vec3 m = textureLod(uRef, vec2(0.5), 20.0).rgb;            // the picture's mean
    bool sky = uTone.x > 3.5;
    if (sky) {                                                 // under the sky: the sky's mean, where it shows
      vec4 acc = vec4(0.0);
      for (int i = 0; i < 6; i++) for (int j = 0; j < 5; j++) {
        vec2 p = vec2(0.08 + 0.168 * float(i), 0.3 + 0.16 * float(j)), ndc = p * 2.0 - 1.0;
        float z = -perspectiveDepthToViewZ(texture(uDepth, p).r, uNear, uFar) * length(vec3(ndc / uProj, 1.0));
        acc += smoothstep(uSky * 0.985, uSky, z) * vec4(textureLod(uRef, p, 5.0).rgb, 1.0);
      }
      if (acc.w > 0.5) m = acc.rgb / acc.w;
    }
    float Y = lum(m), Yg = lumOf(min(1.0, uTone.y * lstar(Y)));
    vec3 d = m - Y;
    float a = dot(d, RG), b = dot(d, BY), gg = dot(RG, BY);
    vec2 h = vec2(a - gg * b, b - gg * a) / (1.0 - gg * gg);
    float w = uTone.x > 2.5 && !sky ? 0.0 : smoothstep(0.03, 0.15, length(d) / max(Y, 1e-6));
    vec2 dir = w * normalize(h + 1e-9) * (uTone.x < 1.5 || sky ? -1.0 : 1.0) + (1.0 - w) * vec2(cos(-0.6), sin(-0.6));   // brush.ts EARTH
    float th = atan(dir.y, dir.x), best = th, far = 1e9;         // the nearest earth hue (brush.ts earthHue), or red to orange under a sky (GLOW_HUES)
    for (int j = 0; j < 2; j++) for (int k = -1; k <= 1; k++) {
      vec2 arc = sky ? vec2(-0.7, -0.15) : j == 0 ? vec2(-1.35, -0.1) : vec2(2.55, 3.3);
      float t = th + 6.2831853 * float(k), c = clamp(t, arc.x, arc.y);
      if (abs(t - c) < far) { far = abs(t - c); best = c; }
    }
    vec3 ax = normalize(cos(best) * RG + sin(best) * BY);
    float kmax = 1e9;
    for (int i = 0; i < 3; i++) if (abs(ax[i]) > 1e-6) kmax = min(kmax, ax[i] < 0.0 ? Yg / -ax[i] : (1.0 - Yg) / ax[i]);
    g = Yg + min(max(uTone.z, 0.0) * Yg, max(kmax, 0.0)) * ax;     // chroma relative to its value
  }
  gl_FragColor = vec4(mix(texture(uPrev, vec2(0.5)).rgb, g, uTone.w), 1.0);
}`;

// ---- air: a gas, painted as its particles (brush.ts airShares, airOffsets, airColumn) --------------
// A stipple in front of everything, one particle per cell of a lattice on the directions round the eye
// (a cube's faces), so it turns with the world as the sky does. A particle is shown as the air between
// the eye and what is behind it holds (airColumn); it is a molecule (blue), a droplet (white, bright
// toward the sun) or dust (warm) in the shares that line of sight sends (airShares), coloured so that,
// in those shares, the particles mix back to the colour of the air (airOffsets). It drifts a little.
const AIR_VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const AIR_FRAG = /* glsl */`
#include <packing>
uniform sampler2D uRef, uDepth;
uniform vec2 uRes, uProj;
uniform float uNear, uFar, uFocalPx, uTime;
uniform mat3 uCamRot;      // the camera's turn (to the world)
uniform mat4 uVP;          // a world direction to the canvas
uniform vec3 uSunDir;
uniform vec4 uAir;         // visibility (the 1/e distance), humidity, dust, colour amount
uniform vec4 uDot;         // cell (px), dot radius (share of a cell), coverage, drift (share of a cell)
uniform int uShow;
varying vec2 vUv;
float h1(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 chromaAxis(float th) {
  vec3 RG = normalize(vec3(1.0, -0.2126 / 0.7152, 0.0));
  vec3 BY = normalize(vec3(-0.0722 / 0.9278, -0.0722 / 0.9278, 1.0));
  return normalize(cos(th) * RG + sin(th) * BY);
}
vec3 tint(float th, float chroma, float value) { return chroma * chromaAxis(th) + value; }
float hg(float c, float g) { return (1.0 - g * g) / pow(max(1e-6, 1.0 + g * g - 2.0 * g * c), 1.5); }
vec3 shares(float c, float e) {
  float low = 1.0 - smoothstep(0.0, 0.3, e), lower = 1.0 - smoothstep(0.0, 0.12, e);
  vec3 w = vec3(0.75 * (1.0 + c * c), uAir.y * (1.0 + 3.0 * low) * hg(c, 0.7), uAir.z * (1.0 + 4.0 * lower) * hg(c, 0.4));
  return w / (w.x + w.y + w.z);
}
float rayDist(vec2 uv) {
  vec2 ndc = uv * 2.0 - 1.0;
  return -perspectiveDepthToViewZ(texture(uDepth, uv).r, uNear, uFar) * length(vec3(ndc / uProj, 1.0));
}
vec3 toFace(vec3 d) {
  vec3 a = abs(d);
  if (a.x >= a.y && a.x >= a.z) return vec3(d.x > 0.0 ? 0.0 : 1.0, d.z / a.x, d.y / a.x);
  if (a.y >= a.z) return vec3(d.y > 0.0 ? 2.0 : 3.0, d.x / a.y, d.z / a.y);
  return vec3(d.z > 0.0 ? 4.0 : 5.0, d.x / a.z, d.y / a.z);
}
vec3 fromFace(float f, vec2 uv) {
  if (f < 1.5) return normalize(vec3(f < 0.5 ? 1.0 : -1.0, uv.y, uv.x));
  if (f < 3.5) return normalize(vec3(uv.x, f < 2.5 ? 1.0 : -1.0, uv.y));
  return normalize(vec3(uv.x, uv.y, f < 4.5 ? 1.0 : -1.0));
}
void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 d = normalize(uCamRot * vec3(ndc / uProj, -1.0));
  vec3 F = toFace(d);
  float N = max(4.0, floor(2.0 * uFocalPx / uDot.x));
  float tp = 1.0 - exp(-rayDist(vUv) / uAir.x);
  vec3 t0 = tint(1.5, 0.7, -0.04), t1 = tint(-1.4, 0.15, 0.12), t2 = tint(-0.55, 0.5, 0.0);   // brush.ts AIR_TINTS
  vec4 acc = vec4(0.0);
  for (int layer = 0; layer < 2; layer++) {
    vec2 off = vec2(layer == 0 ? 0.0 : 0.5);
    vec2 g = (F.yz * 0.5 + 0.5) * N + off, cl = floor(g);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 c = cl + vec2(i, j);
      if (any(lessThan(c - off, vec2(-0.5))) || any(greaterThan(c - off, vec2(N - 0.5)))) continue;
      vec3 key = vec3(c, F.x * 7.0 + float(layer) * 131.0);
      float s1 = h1(key), s2 = h1(key + 17.1), s3 = h1(key + 41.7), s4 = h1(key + 73.3), s5 = h1(key + 5.9);
      vec2 drift = uDot.w * vec2(sin(uTime * (0.6 + s4) + s1 * 40.0), cos(uTime * (0.5 + s5) + s2 * 40.0));
      vec2 pc = c + vec2(0.15 + 0.7 * s1, 0.15 + 0.7 * s2) + drift;
      float rad = uDot.y * (0.75 + 0.5 * s3), dd = length(g - pc);
      if (dd > rad) continue;
      // the particle's line of sight, and what is behind it
      vec3 pd = fromFace(F.x, (pc - off) / N * 2.0 - 1.0);
      vec4 clip = uVP * vec4(pd, 0.0);
      if (clip.w <= 0.0) continue;
      vec2 puv = clamp(clip.xy / clip.w * 0.5 + 0.5, 0.0, 1.0);
      float tc = 1.0 - exp(-rayDist(puv) / uAir.x);
      // as many particles as the air there holds; in front of something nearer, the air is thinner
      float held = smoothstep(0.1, 0.9, tc);
      float shown = smoothstep(s4 - 0.04, s4 + 0.04, held * uDot.z);
      float a = (0.3 + 0.6 * held) * shown * clamp(tp / max(tc, 1e-4), 0.0, 1.0) * smoothstep(rad, rad * 0.4, dd);
      if (a < 0.003) continue;
      // which particle it is, and its colour
      vec3 sh = shares(dot(pd, uSunDir), pd.y);
      vec3 mean = sh.x * t0 + sh.y * t1 + sh.z * t2;
      vec3 tk = s5 < sh.x ? t0 : (s5 < sh.x + sh.y ? t1 : t2);
      vec3 base = textureLod(uRef, puv, log2(uDot.x)).rgb;
      vec3 col = max(base + uAir.w * lum(base) * (tk - mean), 0.0);
      if (uShow == 14) col = s5 < sh.x ? vec3(0.15, 0.3, 0.95) : (s5 < sh.x + sh.y ? vec3(0.95) : vec3(0.95, 0.55, 0.12));
      acc = acc * (1.0 - a) + vec4(col * a, a);
    }
  }
  if ((uShow > 0 && uShow != 14) || acc.a < 0.003) discard;
  gl_FragColor = vec4(acc.rgb / acc.a, acc.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---- three.js -------------------------------------------------------------

/**
 * createBrushwork(THREE, { renderer, scene, camera, style, H, budget, focus, aperture, carriers })
 * The picture is the scene on layer 0 (render target: colour with mips + depth); the brushwork lives on
 * layer 1. Marks ride on carriers, added and removed at any time:
 *
 *   const h = brush.add(object, part, opts)   // part: { positions, normals, index } in object's space;
 *                                             // opts: see placeMarks, plus key (identical carriers with
 *                                             // the same key share one placement) and fade (seconds)
 *   h.remove()                                 // fades out, then goes
 *
 * `carriers: [{ object, part }]` adds those at the start.
 * `air: { visibility, humidity, dust, sun: [x, y, z], amount, cell, size, coverage, drift }`: the air as a stipple
 * of its particles (molecules, droplets, dust) in front of everything; leave it out where there is none to see.
 * `vision: { gaze: [cx, cy, rx, ry], field, far: [onset, full] }`: where the eye is (brush.ts lostness).
 * `sky`: the distance along the ray beyond which the picture is the sky (default: the far plane), for the
 * ground under the sky (setGround({ relation: 'sky', scumble })).
 * `segments`: how many pieces a mark's quad bends in (default 10; 4 is enough for small marks, and every
 * vertex reads the picture, so it costs in proportion).
 * Edges are found and contrast pushed inside the gaze ellipse at the focus distance; toward the edge of
 * sight (by `field`) and into the distance (ln depth ÷ focus from onset to full) they are lost. Move the
 * gaze with setGaze(cx, cy) as the subject moves. A style's `contour` lays strokes across the line of
 * sight (brush.ts viewContour) and its `punch` is the contrast where the eye is.
 */
export function createBrushwork(THREE, { renderer, scene, camera, carriers = [], style, H = 1, budget = 1, focus = 3, aperture = 0, seed = 7,
  vision = {}, air = null, sky = null, segments = 10 }) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const ref = new THREE.WebGLRenderTarget(size.x, size.y, {
    type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true,
  });
  ref.depthTexture = new THREE.DepthTexture(size.x, size.y);
  ref.depthTexture.type = THREE.UnsignedIntType;

  const uniforms = {
    uRef: { value: ref.texture }, uDepth: { value: ref.depthTexture },
    uRes: { value: size.clone() }, uNear: { value: camera.near }, uFar: { value: camera.far },
    uFocalPx: { value: 1 }, uFocus: { value: focus }, uAperture: { value: aperture }, uFollow: { value: style.follow }, uLean: { value: style.lean ?? 0.8 },
    uK0: { value: new THREE.Vector3(1, 1, 0) }, uK1: { value: new THREE.Vector4(1, 1, 1, 1) }, uK2: { value: new THREE.Vector4(1, 1, 1, 1) },
    uRefine: { value: new THREE.Vector4() },
    uGaze: { value: new THREE.Vector4(...(vision.gaze || [0, 0.1, 0.55, 0.85])) },
    uVision: { value: new THREE.Vector4(vision.field ?? 1, ...(vision.far || [1.6, 4.2]), 0) },
    uContour: { value: 0 },
    uLaid: { value: [1, 1, 1, 1, 1] },
    uGroundTex: { value: null }, uGlow: { value: 1 }, uScumble: { value: new THREE.Vector3(sky ?? camera.far * 0.999, 0, 0) },
    uGallery: { value: new THREE.Vector3(...style.gallery).normalize() }, uRelief: { value: style.relief }, uShow: { value: 0 }, uFade: { value: 1 }, uProj: { value: new THREE.Vector2(1, 1) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  });
  const quad = new THREE.PlaneGeometry(1, 1, Math.max(1, Math.round(segments)), 1);   // a mark bends along its length: more segments, a smoother bend
  quad.translate(0.5, 0, 0);                         // x: 0 … 1 along, y: −0.5 … 0.5 across
  const canvasMat = new THREE.ShaderMaterial({
    uniforms: { uGroundTex: uniforms.uGroundTex, uRes: uniforms.uRes },
    vertexShader: CANVAS_VERT, fragmentShader: CANVAS_FRAG, depthTest: false, depthWrite: false,
  });
  // the ground: one texel, toned for the picture and eased (KEY_FRAG), ping-ponged
  const keyRT = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
  const keyU = { uRef: uniforms.uRef, uPrev: { value: keyRT[1].texture }, uGround: { value: new THREE.Color(...style.ground) }, uTone: { value: new THREE.Vector4(0, 0.7, 0.6, 1) },
    uDepth: uniforms.uDepth, uProj: uniforms.uProj, uNear: uniforms.uNear, uFar: uniforms.uFar, uSky: { value: sky ?? camera.far * 0.999 } };
  const keyScene = new THREE.Scene(), keyCam = new THREE.Camera();
  const keyMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: keyU, vertexShader: CANVAS_VERT, fragmentShader: KEY_FRAG, depthTest: false, depthWrite: false }));
  keyMesh.frustumCulled = false; keyScene.add(keyMesh);
  let keyI = 0, keyAt = -1, keyOver = null, keyJump = true;
  const RELATIONS = { complement: 1, key: 2, earth: 3, sky: 4 };
  function toneKey() {                               // after the picture: the ground for it
    const fixed = Array.isArray(keyOver) ? keyOver : null;
    const st = fixed ? null : keyOver ? { ...(style.tone || {}), ...keyOver } : style.tone;
    keyU.uGround.value.setRGB(...(fixed || style.ground));
    uniforms.uGlow.value = st ? st.glow ?? 0.5 : 1;
    uniforms.uScumble.value.y = st?.scumble ?? 0; uniforms.uScumble.value.z = st?.relation === 'sky' ? 1 : 0;
    keyU.uTone.value.set(!st ? 0 : RELATIONS[st.relation] || 1, st?.value ?? 0.7, st?.chroma ?? 0.6,
      keyJump ? 1 : 1 - Math.exp(-Math.max(0, clock - keyAt) / 0.8));
    keyJump = false; keyAt = clock;
    keyU.uPrev.value = keyRT[keyI].texture; keyI ^= 1;
    const cur = renderer.getRenderTarget();
    renderer.setRenderTarget(keyRT[keyI]); renderer.render(keyScene, keyCam); renderer.setRenderTarget(cur);
    uniforms.uGroundTex.value = keyRT[keyI].texture;
  }
  uniforms.uGroundTex.value = keyRT[0].texture;
  // the air, if the scene has any to speak of (a studio doesn't)
  let airMesh = null;
  const airU = {
    uRef: uniforms.uRef, uDepth: uniforms.uDepth, uRes: uniforms.uRes, uProj: uniforms.uProj, uNear: uniforms.uNear, uFar: uniforms.uFar,
    uFocalPx: uniforms.uFocalPx, uShow: uniforms.uShow, uTime: { value: 0 },
    uCamRot: { value: new THREE.Matrix3() }, uVP: { value: new THREE.Matrix4() },
    uSunDir: { value: new THREE.Vector3(...(air?.sun || [0, 1, 0])).normalize() },
    uAir: { value: new THREE.Vector4(air?.visibility ?? 300, air?.humidity ?? 0.5, air?.dust ?? 0.2, air?.amount ?? 0.8) },
    uDot: { value: new THREE.Vector4(air?.cell ?? 10, air?.size ?? 0.45, air?.coverage ?? 1, air?.drift ?? 0.08) },
  };
  if (air) {
    airMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: airU, vertexShader: AIR_VERT, fragmentShader: AIR_FRAG, transparent: true, depthTest: false, depthWrite: false,
    }));
    airMesh.frustumCulled = false; airMesh.renderOrder = 4.5; airMesh.layers.set(1);
    scene.add(airMesh);
  }
  const viewTurn = new THREE.Matrix4();
  const canvas = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), canvasMat);
  canvas.frustumCulled = false; canvas.renderOrder = -10; canvas.layers.set(1);
  scene.add(canvas);

  const geomOf = (m) => {
    const g = new THREE.InstancedBufferGeometry();
    // its own attribute objects (over the shared arrays): disposing one geometry must not delete another's buffers
    g.setIndex(new THREE.BufferAttribute(quad.index.array, 1)); g.setAttribute('position', new THREE.BufferAttribute(quad.getAttribute('position').array, 3));
    for (const [k, a] of [['aA', m.A], ['aN', m.N], ['aF', m.F], ['aB', m.B], ['aP', m.P], ['aT', m.T]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, 4));
    g.instanceCount = m.count;
    return g;
  };
  const stats = { passes: [0, 0, 0, 0, 0], total: 0, carriers: 0 };
  const cache = new Map();                           // key → { geoms: [[pass, geometry, count]], users }
  const handles = new Set();
  let block = null, clock = 0;
  function fadeHook(mesh, h) {
    mesh.onBeforeRender = () => {
      const f = h.fade();
      if (f !== uniforms.uFade.value) { uniforms.uFade.value = f; material.uniformsNeedUpdate = true; }
    };
  }
  function placeFor(part, opts) {
    const k = opts.key;
    if (k && cache.has(k)) { const c = cache.get(k); c.users++; return c; }
    const placed = placeMarks([{ ...part, opts }], style, { H, seed: opts.seed ?? seed, budget })[0];
    const c = { key: k, users: 1, geoms: placed.map((m, L) => (m && m.count ? [L, geomOf(m), m.count] : null)).filter(Boolean) };
    if (k) cache.set(k, c);
    return c;
  }
  function release(c) {
    if (--c.users > 0) return;
    for (const [, g] of c.geoms) g.dispose();
    if (c.key) cache.delete(c.key);
  }
  function count(c, sign) { for (const [L, , n] of c.geoms) stats.passes[L] += sign * n; stats.total = stats.passes.reduce((a, b) => a + b, 0); stats.carriers += sign; }
  function attach(h) {
    h.placed = placeFor(h.part, h.opts);
    h.meshes = h.placed.geoms.map(([L, g]) => {
      const mesh = new THREE.Mesh(g, material);
      mesh.frustumCulled = false; mesh.renderOrder = L; mesh.layers.set(1);
      fadeHook(mesh, h);
      h.object.add(mesh);
      return mesh;
    });
    count(h.placed, 1);
  }
  function detach(h) {
    for (const m of h.meshes) m.parent && m.parent.remove(m);
    count(h.placed, -1); release(h.placed);
    h.meshes = [];
  }
  function add(object, part, opts = {}) {
    const fadeIn = opts.fade ?? 0;
    const h = {
      object, part, opts, born: clock, dying: null, meshes: [],
      fade() {
        const a = fadeIn > 0 ? Math.min(1, (clock - h.born) / fadeIn) : 1;
        const b = h.dying === null ? 1 : Math.max(0, 1 - (clock - h.dying) / (opts.fade || 1e-6));
        return Math.min(a, b);
      },
      remove(now = false) {
        if (!handles.has(h)) return;
        if (now || !opts.fade) { handles.delete(h); detach(h); } else if (h.dying === null) h.dying = clock;
      },
    };
    handles.add(h); attach(h);
    return h;
  }
  function buildBlock(st) {
    if (block) { scene.remove(block); block.geometry.dispose(); stats.passes[0] = 0; }
    const m = blockInMarks(st, size.x / size.y, { seed: seed + 4, budget: Math.sqrt(budget) });
    block = new THREE.Mesh(geomOf(m), material);
    block.frustumCulled = false; block.renderOrder = 0; block.layers.set(1);
    block.onBeforeRender = () => { if (uniforms.uFade.value !== 1) { uniforms.uFade.value = 1; material.uniformsNeedUpdate = true; } };
    scene.add(block);
    stats.passes[0] = m.count; stats.total = stats.passes.reduce((a, b) => a + b, 0);
  }
  function setLook(st) {
    keyJump = true;
    uniforms.uGallery.value.set(...st.gallery).normalize();
    uniforms.uRelief.value = st.relief; uniforms.uFollow.value = st.follow; uniforms.uLean.value = st.lean ?? 0.8;
    const rf = st.refine || {}; uniforms.uRefine.value.set(rf.threshold ?? 0, rf.octaves ?? 1.5, rf.broaden ?? 0, rf.widest ?? 1);
    uniforms.uContour.value = st.contour ?? 0; uniforms.uVision.value.w = st.punch ?? 0;
  }
  buildBlock(style); setLook(style);
  for (const c of carriers) add(c.object, c.part, c.opts || c.part.loose || {});

  return {
    uniforms, stats, ref, add, air: airU,
    get style() { return style; },
    /** Where the eye is: the centre of interest on the canvas (NDC) and the reach of clear sight around it. */
    setGaze(cx, cy, rx = uniforms.uGaze.value.z, ry = uniforms.uGaze.value.w) { uniforms.uGaze.value.set(cx, cy, rx, ry); },
    /**
     * The ground: [r, g, b] (linear) to fix the canvas's colour; { relation, value, chroma, glow, scumble } to tone it
     * for the picture otherwise than the style does; null for the style's own.
     */
    setGround(g) { keyOver = Array.isArray(g) ? [...g] : g ? { ...g } : null; keyJump = true; },
    /** The ground's colour as it now is (linear RGB), e.g. to hold a toned ground fixed with setGround([r, g, b]). */
    groundColour() { const px = new Uint16Array(4); renderer.readRenderTargetPixels(keyRT[keyI], 0, 0, 1, 1, px); return [0, 1, 2].map((i) => THREE.DataUtils.fromHalfFloat(px[i])); },
    /**
     * A painting part-way through: how much of each pass has been laid, 0 … 1 (block-in, masses, modelling,
     * detail, accents). Marks land from where the eye is outward. [1, 1, 1, 1, 1] is the finished picture.
     */
    setLaid(laid) { for (let i = 0; i < 5; i++) uniforms.uLaid.value[i] = Math.min(1, Math.max(0, laid[i] ?? 1)); },
    /** A new style: every carrier is placed again. */
    setStyle(st) {
      style = st;
      const hs = [...handles];
      for (const h of hs) detach(h);
      for (const h of hs) { if (h.dying !== null) handles.delete(h); else attach(h); }
      buildBlock(st); setLook(st);
    },
    /** Advance the clock fades run on (seconds); drops carriers that have faded out. */
    tick(dt) {
      clock += dt; airU.uTime.value = clock;
      for (const h of handles) if (h.dying !== null && h.fade() <= 0) { handles.delete(h); detach(h); }
    },
    /** The picture, then the painting. `show`: 'paint', 'picture', or a SHOW name. */
    render(show = 'paint') {
      renderer.getDrawingBufferSize(size);
      if (ref.width !== size.x || ref.height !== size.y) { ref.setSize(size.x, size.y); uniforms.uRes.value.copy(size); buildBlock(style); }
      uniforms.uNear.value = camera.near; uniforms.uFar.value = camera.far;
      uniforms.uFocalPx.value = 0.5 * size.y / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      uniforms.uProj.value.set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]);
      camera.layers.set(0);
      if (show === 'picture') { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      const bg = scene.background;
      renderer.setRenderTarget(ref); renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      toneKey();
      uniforms.uShow.value = Math.max(0, SHOW.indexOf(show));
      if (airMesh) {
        airU.uCamRot.value.setFromMatrix4(camera.matrixWorld);
        viewTurn.copy(camera.matrixWorldInverse).setPosition(0, 0, 0);
        airU.uVP.value.multiplyMatrices(camera.projectionMatrix, viewTurn);
      }
      scene.background = null;
      const sm = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;    // the painting casts nothing
      camera.layers.set(1); renderer.render(scene, camera); camera.layers.set(0);
      renderer.shadowMap.autoUpdate = sm;
      scene.background = bg;
    },
    dispose() { ref.dispose(); material.dispose(); canvasMat.dispose(); for (const r of keyRT) r.dispose(); keyMesh.material.dispose(); if (airMesh) { scene.remove(airMesh); airMesh.material.dispose(); airMesh.geometry.dispose(); } for (const h of [...handles]) h.remove(true); if (block) block.geometry.dispose(); },
  };
}
