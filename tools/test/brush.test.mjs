// The brush mark's rules (src/core/brush.ts), as properties.
//   node --test test/*.test.mjs        (from tools/; Node ≥ 22 strips the types)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { luminance } from '../../src/core/optics.ts';
import {
  chromaAxis, opticalPair, lightness, fatOverLean, leanDarks, paintLoad, edgeSoftness, strokeAxis,
  sizeSpread, spreadArea, refineKeep, broadenBy, lostness, viewContour, focusContrast,
  rayleighPhase, henyeyGreenstein, airShares, airOffsets, airColumn, AIR_TINTS,
  luminanceOf, hueOf, toneGround, overGround, EARTH, EARTH_HUES, GLOW_HUES, earthHue,
} from '../../src/core/brush.ts';

const close = (a, b, eps = 1e-9, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} ${a} vs ${b}`);

test('a chroma axis carries no light, at every hue', () => {
  for (let t = 0; t < 2 * Math.PI; t += 0.3) {
    const d = chromaAxis(t);
    close(luminance(d), 0, 1e-12, `θ=${t}`);
    close(Math.hypot(...d), 1, 1e-12);
  }
});

test('an optical pair mixes back to its colour, at its luminance, in gamut', () => {
  const colours = [[0.5, 0.3, 0.2], [0.9, 0.85, 0.7], [0.05, 0.04, 0.03], [0.2, 0.5, 0.8], [1, 1, 1], [0, 0, 0], [0.18, 0.18, 0.18]];
  for (const c of colours) for (const amt of [0, 0.3, 1, 5]) for (const th of [0, 1, 2.5, 4]) {
    const [a, b] = opticalPair(c, amt, th);
    for (let i = 0; i < 3; i++) {
      close((a[i] + b[i]) / 2, c[i], 1e-12, `mean ${c} ${amt} ${th}`);
      assert.ok(a[i] >= -1e-12 && a[i] <= 1 + 1e-12 && b[i] >= -1e-12 && b[i] <= 1 + 1e-12, `gamut ${a} ${b}`);
    }
    close(luminance(a), luminance(c), 1e-12, 'a keeps the value');
    close(luminance(b), luminance(c), 1e-12, 'b keeps the value');
  }
});

test('a mid colour does split, and more with a larger amount', () => {
  const c = [0.4, 0.3, 0.25];
  const gap = (amt) => { const [a, b] = opticalPair(c, amt, 0.7); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
  assert.ok(gap(0.2) > 0.01);
  assert.ok(gap(0.6) > gap(0.2));
  close(gap(0), 0, 1e-12, 'no blend, no split');
});

test('lightness is CIE L*: 18% grey sits near the middle', () => {
  close(lightness(0), 0, 1e-12);
  close(lightness(1), 1, 1e-9);
  close(lightness(0.18), 0.495, 0.005);
});

test('fat over lean: thick lights, thin darks, monotone in value', () => {
  close(fatOverLean(0), 0.3, 1e-9);
  close(fatOverLean(1), 1, 1e-9);
  let prev = 0;
  for (let y = 0; y <= 1; y += 0.02) { const f = fatOverLean(y); assert.ok(f >= prev - 1e-12); prev = f; }
});

test('lean darks: darks glaze, lights cover', () => {
  close(leanDarks(0), 0.6, 1e-9);
  close(leanDarks(1), 1, 1e-9);
  assert.ok(leanDarks(0.02) < leanDarks(0.2));
});

test('paint load: a slow stroke stays loaded; a fast, coarse one runs dry at its tail', () => {
  for (let s = 0; s <= 1; s += 0.1) close(paintLoad(s, 0, 1), 1, 0, 'speed 0');
  close(paintLoad(0, 1, 1), 1, 0, 'every stroke lands loaded');
  assert.ok(paintLoad(1, 1, 1) < 0.01, 'fast hog runs out');
  assert.ok(paintLoad(1, 1, 0) > paintLoad(1, 1, 1), 'sable holds more');
  let prev = 1;
  for (let s = 0; s <= 1; s += 0.05) { const l = paintLoad(s, 0.8, 0.5); assert.ok(l <= prev + 1e-12); prev = l; }
});

test('edge softness: the lens takes edges the brush cut', () => {
  close(edgeSoftness(0.1, 0, 10), 0.1, 1e-12);
  close(edgeSoftness(0.1, 5, 10), 0.5, 1e-12);
  close(edgeSoftness(0, 50, 10), 1, 1e-12, 'clamped');
});

test('stroke axis: follows the form on flats, turns along an edge, keeps its sense', () => {
  const form = [1, 0];
  assert.deepEqual(strokeAxis(form, [0, 0], 0), [1, 0]);
  const flat = strokeAxis(form, [1, 0], 0.01);
  close(flat[0], 1, 1e-9, 'below onset the form wins');
  const edge = strokeAxis(form, [0.2, 1], 0.9);       // an edge running mostly along x
  close(Math.hypot(...edge), 1, 1e-12);
  const iso = [1 / Math.hypot(1, 0.2), -0.2 / Math.hypot(1, 0.2)];
  close(edge[0], iso[0], 1e-9, 'runs along the isophote'); close(edge[1], iso[1], 1e-9);
  const back = strokeAxis([-1, 0], [0.2, 1], 0.9);
  assert.ok(back[0] < 0, 'keeps the form’s sense');
});

test('sizes spread evenly in octaves over the range, centred on the pass', () => {
  for (const r of [0, 0.5, 1.6, 3]) {
    close(sizeSpread(0, r), 2 ** (-r / 2), 1e-12); close(sizeSpread(1, r), 2 ** (r / 2), 1e-12); close(sizeSpread(0.5, r), 1, 1e-12);
    let prev = 0;
    for (let u = 0; u <= 1; u += 0.05) { const m = sizeSpread(u, r); assert.ok(m >= prev - 1e-12); prev = m; }
    // equal steps in u are equal steps in octaves
    close(Math.log2(sizeSpread(0.3, r)) - Math.log2(sizeSpread(0.1, r)), Math.log2(sizeSpread(0.9, r)) - Math.log2(sizeSpread(0.7, r)), 1e-12);
  }
});

test('spreadArea is the mean area of the spread, so coverage holds at any range', () => {
  for (const r of [0, 0.4, 1.6, 3]) {
    let s = 0; const n = 100000;
    for (let i = 0; i < n; i++) s += sizeSpread((i + 0.5) / n, r) ** 2;
    close(s / n, spreadArea(r), 1e-6, `r=${r}`);
  }
  close(spreadArea(0), 1, 0);
  assert.ok(spreadArea(2) > spreadArea(1));
});

test('a finer mark is painted where the coarser could not say enough, and not where it could', () => {
  for (const u of [0, 0.3, 0.7, 0.999]) {
    close(refineKeep(0, 0.12, u), 0, 0, 'flat: none');
    close(refineKeep(1, 0.12, u), 1, 0, 'busy: all');
    let prev = -1;
    for (let e = 0; e <= 0.5; e += 0.01) { const k = refineKeep(e, 0.12, u); assert.ok(k >= prev && k >= 0 && k <= 1); prev = k; }
  }
  // the marks' thresholds differ, so part-way, part of them are painted
  const share = (e) => { let s = 0; for (let i = 0; i < 1000; i++) s += refineKeep(e, 0.12, (i + 0.5) / 1000); return s / 1000; };
  assert.ok(share(0.12) > 0.3 && share(0.12) < 0.7, `${share(0.12)}`);
  assert.ok(share(0.06) < share(0.12) && share(0.12) < share(0.2));
  close(refineKeep(0, 0, 0.5), 1, 0, 'threshold 0: every mark');
});

test('a broad mark grows where flat, and stays its size where busy', () => {
  close(broadenBy(0, 0.12, 0.6), 1.6, 1e-12);
  close(broadenBy(1, 0.12, 0.6), 1, 1e-12);
  close(broadenBy(0, 0, 0.6), 1, 0);
  let prev = Infinity;
  for (let e = 0; e <= 0.5; e += 0.01) { const b = broadenBy(e, 0.12, 0.6); assert.ok(b <= prev + 1e-12 && b >= 1); prev = b; }
});

test('found where the eye is; lost toward the edge of vision and into the distance', () => {
  const g = [0, -0.1, 0.5, 0.85];
  close(lostness([0, -0.1], g, 6, 6), 0, 1e-12, 'at the gaze, at focus');
  close(lostness([0.3, 0.4], g, 6, 6), 0, 1e-12, 'inside clear sight');
  close(lostness([0.95, -0.1], g, 6, 6), 1, 1e-12, 'at 1.9× the reach');
  // monotone outward, and in depth both ways
  let prev = -1;
  for (let x = 0; x <= 1; x += 0.05) { const l = lostness([x, -0.1], g, 6, 6); assert.ok(l >= prev - 1e-12); prev = l; }
  prev = -1;
  for (let d = 6; d < 1000; d *= 1.3) { const l = lostness([0, -0.1], g, d, 6); assert.ok(l >= prev - 1e-12); prev = l; }
  assert.ok(lostness([0, -0.1], g, 500, 6) > 0.99, 'the far mountains are lost');
  assert.ok(lostness([0, -0.1], g, 80, 6) < 0.5, 'the middle distance keeps something');
  assert.ok(lostness([0, -0.1], g, 1.0, 6) > 0.99, 'too near is lost too');
  // place and depth combine; neither can make it more found
  const a = lostness([0.7, -0.1], g, 6, 6), b = lostness([0, -0.1], g, 60, 6), ab = lostness([0.7, -0.1], g, 60, 6);
  close(ab, 1 - (1 - a) * (1 - b), 1e-12);
  assert.ok(ab >= Math.max(a, b));
  close(lostness([0.95, -0.1], g, 6, 6, { field: 0 }), 0, 1e-12, 'field 0: place loses nothing');
});

test('a stroke lies across the line of sight: flat on the ground, along an outline', () => {
  // the ground, from any eye above it: the stroke is horizontal and across the view
  for (const v of [[0, 0.3, 1], [1, 0.8, -0.2], [-0.4, 0.1, 0.9]]) {
    const [d, w] = viewContour([0, 1, 0], v);
    close(d[1], 0, 1e-12, 'flat');
    close(d[0] * v[0] + d[2] * v[2], 0, 1e-12, 'across the view');
    close(Math.hypot(...d), 1, 1e-12);
    close(w, Math.sqrt(1 - (v[1] / Math.hypot(...v)) ** 2), 1e-12, 'sin of the angle');
  }
  // a column's side, seen from the side: along its height
  const [d] = viewContour([1, 0, 0], [0, 0, 1]);
  close(Math.abs(d[1]), 1, 1e-12);
  // facing the eye square on: no way is better
  const [d0, w0] = viewContour([0, 0, 1], [0, 0, 2]);
  close(w0, 0, 1e-12); assert.deepEqual(d0, [0, 0, 0]);
});

test('contrast is pushed where the eye is, and left alone where it is lost', () => {
  const c = [0.5, 0.3, 0.2], m = [0.3, 0.3, 0.3];
  assert.deepEqual(focusContrast(c, m, 0.4, 1), c);
  const f = focusContrast(c, m, 0.4, 0);
  for (let i = 0; i < 3; i++) close(f[i] - m[i], 1.4 * (c[i] - m[i]), 1e-12);
  for (const v of focusContrast([0.01, 0.9, 0.0], [0.5, 0.5, 0.5], 2, 0)) assert.ok(v >= 0);
});

const sphereMean = (f) => { let s = 0; const n = 200000; for (let i = 0; i < n; i++) s += f(-1 + 2 * (i + 0.5) / n); return s / n; };

test('the phase functions are normalised: their mean over all directions is 1', () => {
  close(sphereMean(rayleighPhase), 1, 1e-6);
  for (const g of [0, 0.4, 0.7]) close(sphereMean((c) => henyeyGreenstein(c, g)), 1, 1e-3, `g=${g}`);
  assert.ok(henyeyGreenstein(1, 0.7) > henyeyGreenstein(-1, 0.7) * 50, 'forward');
});

test('air is its particles: shares sum to 1, droplets glow toward the sun, the sky overhead is molecules', () => {
  for (const c of [-1, -0.3, 0, 0.5, 0.99]) for (const e of [-0.1, 0, 0.1, 0.5, 1]) {
    const s = airShares(c, e);
    close(s[0] + s[1] + s[2], 1, 1e-12);
    for (const v of s) assert.ok(v >= 0);
  }
  assert.ok(airShares(0.95, 0.1)[1] > airShares(-0.5, 0.1)[1], 'toward the sun, more droplets');
  assert.ok(airShares(0, 0.9)[0] > airShares(0, 0.02)[0], 'overhead, more molecules');
  assert.ok(airShares(0, 0.0)[2] > airShares(0, 0.5)[2], 'dust hangs low');
  assert.deepEqual(airShares(0.3, 0.2, { humidity: 0, dust: 0 }), [1, 0, 0]);
});

test('the particles mix back to the air\'s colour, at its value', () => {
  for (const sh of [[1, 0, 0], [0.6, 0.3, 0.1], [0.2, 0.5, 0.3], airShares(0.9, 0.05)]) {
    const o = airOffsets(sh);
    for (let i = 0; i < 3; i++) close(sh.reduce((a, p, j) => a + p * o[j][i], 0), 0, 1e-12, 'mean colour');
    close(sh.reduce((a, p, j) => a + p * luminance(o[j]), 0), 0, 1e-12, 'mean value');
  }
  // and they differ: blue molecules, warm dust
  const o = airOffsets([0.5, 0.3, 0.2]);
  assert.ok(o[0][2] - o[0][0] > 0.3, 'molecules are blue');
  assert.ok(o[2][0] - o[2][2] > 0.3, 'dust is warm');
  assert.ok(luminance(o[1]) > luminance(o[0]), 'droplets are lighter than molecules');
  assert.equal(AIR_TINTS.length, 3);
});

test('the air column grows with distance toward all of it', () => {
  close(airColumn(0, 300), 0, 0);
  close(airColumn(300, 300), 1 - Math.exp(-1), 1e-12);
  let prev = -1;
  for (let d = 0; d < 3000; d += 50) { const a = airColumn(d, 300); assert.ok(a > prev && a < 1); prev = a; }
});

test('luminanceOf undoes lightness', () => {
  for (let Y = 0; Y <= 1; Y += 0.01) close(luminanceOf(lightness(Y)), Y, 1e-9, `Y=${Y}`);
});

test('hueOf reads back the hue it was made with, and a grey has no chroma', () => {
  for (let th = -3; th < 3; th += 0.4) {
    const d = chromaAxis(th), c = [0.3 + 0.1 * d[0], 0.3 + 0.1 * d[1], 0.3 + 0.1 * d[2]];
    const h = hueOf(c);
    close(Math.cos(h.theta), Math.cos(th), 1e-9); close(Math.sin(h.theta), Math.sin(th), 1e-9);
    close(h.chroma, 0.1 / 0.3, 1e-9);
  }
  close(hueOf([0.4, 0.4, 0.4]).chroma, 0, 1e-12);
});

const scenes = { day: [0.18, 0.26, 0.2], dusk: [0.32, 0.22, 0.14], night: [0.012, 0.018, 0.04], studio: [0.08, 0.06, 0.05], grey: [0.2, 0.2, 0.2] };
test('the ground sits under the picture\'s key, at the value asked, in gamut', () => {
  for (const [name, m] of Object.entries(scenes)) for (const value of [0.6, 0.8, 1, 1.3]) for (const relation of ['complement', 'key', 'earth']) {
    const g = toneGround(m, { relation, value });
    close(lightness(luminance(g)), Math.min(1, value * lightness(luminance(m))), 1e-9, `${name} ${relation} ${value}`);
    for (const v of g) assert.ok(v >= -1e-12 && v <= 1 + 1e-12, `${name} ${relation} gamut ${g}`);
  }
  // a nocturne gets a dark ground, a sunlit day a lighter one
  assert.ok(luminance(toneGround(scenes.night)) < 0.3 * luminance(toneGround(scenes.day)));
});

test('the ground\'s hue answers the picture: opposite it, with it, or earth', () => {
  for (const name of ['day', 'dusk', 'night']) {
    const m = scenes[name], hm = hueOf(m);
    const comp = hueOf(toneGround(m, { relation: 'complement' })), key = hueOf(toneGround(m, { relation: 'key' }));
    const free = { earths: false };
    assert.ok(Math.cos(hueOf(toneGround(m, { relation: 'complement', ...free })).theta - hm.theta) < -0.99, `${name} complement`);
    assert.ok(Math.cos(hueOf(toneGround(m, { relation: 'key', ...free })).theta - hm.theta) > 0.99, `${name} key`);
    // in earths: the earth hue nearest the one asked
    close(Math.cos(comp.theta - earthHue(hm.theta + Math.PI)), 1, 1e-9, `${name} complement in earths`);
    close(Math.cos(key.theta - earthHue(hm.theta)), 1, 1e-9, `${name} key in earths`);
    close(Math.cos(hueOf(toneGround(m, { relation: 'earth' })).theta - EARTH), 1, 1e-9, `${name} earth`);
  }
  close(Math.cos(hueOf(toneGround(scenes.grey)).theta - EARTH), 1, 1e-9, 'a grey picture: earth');
  assert.ok(hueOf(toneGround(scenes.day, { chroma: 0 })).chroma < 1e-9, 'chroma 0: a grey ground');
});

test('thin paint over the ground reads as the colour meant, save the glow', () => {
  const ground = [0.2, 0.1, 0.05];
  for (const c of [[0.5, 0.4, 0.3], [0.1, 0.3, 0.6], [0.6, 0.6, 0.6]]) for (const a of [0.5, 0.85, 1]) {
    const p = overGround(c, ground, a, 0);
    for (let i = 0; i < 3; i++) close(a * p[i] + (1 - a) * ground[i], c[i], 1e-12, `${c} ${a}`);
    assert.deepEqual(overGround(c, ground, a, 1), c);
  }
  // no paint is darker than black: a deep dark lets the ground through regardless
  const d = overGround([0.01, 0.01, 0.01], ground, 0.7, 0);
  assert.ok(d.every((v) => v >= 0) && d[0] === 0);
  assert.deepEqual(overGround([0.3, 0.2, 0.1], ground, 1, 0), [0.3, 0.2, 0.1]);
});

test('a ground is made in the earths: the nearest earth hue, and earth hues are kept', () => {
  const inEarth = (t) => EARTH_HUES.some(([a, b]) => [-1, 0, 1].some((k) => t + 2 * Math.PI * k >= a - 1e-12 && t + 2 * Math.PI * k <= b + 1e-12));
  for (let t = -Math.PI; t < Math.PI; t += 0.05) {
    const e = earthHue(t);
    assert.ok(inEarth(e), `θ=${t} → ${e}`);
    if (inEarth(t)) close(Math.cos(e - t), 1, 1e-12);
  }
  // the landscape's grounds: a green day → red earth, a warm dusk → green earth, a blue night → ochre
  const th = (m) => hueOf(toneGround(m)).theta;
  assert.ok(th([0.18, 0.26, 0.2]) > -0.6 && th([0.18, 0.26, 0.2]) <= -0.1 + 1e-9, 'day: red earth');
  assert.ok(Math.cos(th([0.32, 0.22, 0.14]) - 2.9) > Math.cos(0.45), 'dusk: green earth');
  assert.ok(th([0.012, 0.018, 0.04]) < -0.9, 'night: ochre');
});

test('a ground\'s chroma is relative to its value, as far as gamut allows', () => {
  for (const m of Object.values(scenes)) for (const chroma of [0.2, 0.6, 0.85]) {
    const g = toneGround(m, { chroma }), h = hueOf(g);
    assert.ok(h.chroma <= chroma + 1e-9, `${m} ${chroma}: ${h.chroma}`);
  }
  close(hueOf(toneGround(scenes.day, { chroma: 0.4 })).chroma, 0.4, 1e-9, 'in gamut: as asked');
});


test('a ground under a sky: the sky\'s complement, a bright red-orange, mixing back to a warm grey-blue', () => {
  const skies = { blue: [0.32, 0.45, 0.75], dusk: [0.55, 0.45, 0.55], violet: [0.4, 0.35, 0.7], cyan: [0.3, 0.55, 0.65] };
  for (const [name, sky] of Object.entries(skies)) {
    const g = toneGround(sky, { relation: 'complement', value: 0.95, chroma: 1.1, hues: GLOW_HUES }), h = hueOf(g);
    assert.ok(h.theta >= GLOW_HUES[0][0] - 1e-9 && h.theta <= GLOW_HUES[0][1] + 1e-9, `${name}: red to orange (${h.theta})`);
    assert.ok(g[0] > g[1] && g[1] > g[2], `${name}: an orange, red over yellow over blue (${g})`);
    assert.ok(h.chroma > 0.8, `${name}: bright (${h.chroma})`);
    close(lightness(luminance(g)), 0.95 * lightness(luminance(sky)), 1e-9, `${name}: just under the sky's value`);
    // seen together, a little orange through the blue: the mix greys the blue toward warm, keeping its value
    const mix = sky.map((v, i) => 0.8 * v + 0.2 * g[i]);
    if (name !== 'dusk') assert.ok(hueOf(mix).chroma < hueOf(sky).chroma, `${name}: the mix is quieter than the sky alone`);
    assert.ok(Math.abs(lightness(luminance(mix)) - lightness(luminance(sky))) < 0.02, `${name}: and as light`);
  }
  // a sky that leans cyan gets the redder ground (cyan's complement is red)
  const th = (sky) => hueOf(toneGround(sky, { value: 0.95, chroma: 1.1, hues: GLOW_HUES })).theta;
  assert.ok(th(skies.cyan) > th(skies.violet), 'cyan sky: the redder ground');
});
