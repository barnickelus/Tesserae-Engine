// mark-score.mjs: the sound of "Is and Is Not" (examples/brushwork-mark.html), synthesised.
//   node tools/film/mark-score.mjs out.wav
// Charcoal on paper while the drawing is made, and a few plucked notes. At night the sea, and each beacon
// a bell a step higher than the last, with its fire under it; the lighthouse sounds its name as it flashes
// it: short, short, long. In the machine a hum, a clock, and a bright chord for each flash of the lamp; over
// the chip the clock goes on and notes come and go on its grid, on or off. Then one reed by the candle.
// Each channel of the painting adds a note to a chord until all six sound. The drawing again, the tune again,
// and as the eye goes into the sun everything thins to one high note.
// The times are the film's (see the page): the fire 24 (lit 28, answered 34.5), the chain 40 (43, 46.5, 50; the
// lighthouse from 53.5, every 6 s), the name 58, the mask 76 (flashes at 78, 81, 84, 87, 90), the chip 92,
// the candle 108, the channels 126 (three seconds each), the sun 148; the picture ends at 174 and is held 6 s.
import fs from 'node:fs';
const SR = 48000, DUR = 180, N = SR * DUR;
const L = new Float32Array(N), R = new Float32Array(N), WL = new Float32Array(N), WR = new Float32Array(N);   // dry, and what goes to the room
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rnd = mulberry32(20261213);
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function key(x, ks) { if (x <= ks[0][0]) return ks[0][1]; for (let i = 1; i < ks.length; i++) if (x <= ks[i][0]) { const [xa, a] = ks[i - 1], [xb, b] = ks[i]; return a + (b - a) * smooth(xa, xb, x); } return ks[ks.length - 1][1]; }
const TAU = 6.283185307;

/** Lay a mono sound into the mix at t seconds: gain, pan (−1 … 1), and how much of it the room hears. */
function lay(snd, t, gain = 1, pan = 0, wet = 0.3) {
  const i0 = Math.round(t * SR), gl = gain * Math.cos((pan + 1) * Math.PI / 4), gr = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < snd.length && i0 + i < N; i++) { if (i0 + i < 0) continue; const v = snd[i]; L[i0 + i] += v * gl; R[i0 + i] += v * gr; WL[i0 + i] += v * gl * wet; WR[i0 + i] += v * gr * wet; }
}
/** A state-variable band of noise, one sample: s = [low, band]. */
const band = (s, fc, q) => { const k = 2 * Math.sin(Math.PI * Math.min(0.24, fc / SR)), w = rnd() * 2 - 1; s[0] += k * s[1]; const hi = w - s[0] - s[1] / q; s[1] += k * hi; return s[1]; };

// ---- the instruments -----------------------------------------------------------------
/** A concertina note: two reeds a few cents apart, the bellows leaning into it. */
function reed(f, dur, bright = 1, swell = 0.25) {
  const tail = 0.3, n = Math.floor((dur + tail) * SR), out = new Float32Array(n), d = 0.0022, H = Math.max(2, Math.min(12, Math.floor(5200 / f)));
  const p1 = rnd() * TAU, p2 = rnd() * TAU, amp = []; let sum = 0;
  for (let h = 1; h <= H; h++) { const a = (h % 2 ? 1 : 0.62) / Math.pow(h, 1.5 / bright) * (1 + 0.6 * Math.exp(-((h * f - 1400) ** 2) / 5e5)); amp.push(a); sum += a; }
  for (let i = 0; i < n; i++) {
    const t = i / SR, e = smooth(0, 0.085, t) * (1 - smooth(dur, dur + tail, t)) * (1 - swell + swell * Math.sin(Math.PI * clamp(t / dur) ** 0.7)) * (1 + 0.035 * Math.sin(TAU * 4.6 * t + p1));
    let v = 0; const a1 = TAU * f * (1 + d) * t + p1, a2 = TAU * f * (1 - d) * t + p2;
    for (let h = 1; h <= H; h++) v += amp[h - 1] * (Math.sin(h * a1) + Math.sin(h * a2));
    out[i] = v * e / (2 * sum) * 2.2;
  }
  return out;
}
/** A plucked string: a delay line the length of its period, fed back through a gentle low-pass. */
function pluck(f, dur, bright = 0.6, t60 = 4) {
  const n = Math.floor(dur * SR), out = new Float32Array(n);
  const period = SR / f, Ni = Math.floor(period - 0.5), frac = period - 0.5 - Ni, ap = (1 - frac) / (1 + frac);
  const g = Math.pow(0.001, 1 / (f * t60)), buf = new Float32Array(Ni), ex = new Float32Array(Ni);
  let lp = 0; for (let i = 0; i < Ni; i++) { lp += ((rnd() * 2 - 1) - lp) * (0.15 + 0.8 * bright); ex[i] = lp; }
  const pick = Math.max(1, Math.floor(Ni * 0.3));
  for (let i = 0; i < Ni; i++) buf[i] = ex[i] - 0.7 * ex[(i + pick) % Ni];
  let idx = 0, last = 0, pin = 0, pout = 0, peak = 1e-9;
  for (let i = 0; i < n; i++) {
    const x = buf[idx], avg = g * 0.5 * (x + last); last = x;
    const y = ap * avg + pin - ap * pout; pin = avg; pout = y;
    buf[idx] = y; idx = (idx + 1) % Ni;
    out[i] = x; if (Math.abs(x) > peak) peak = Math.abs(x);
  }
  const fade = Math.floor(0.15 * SR);
  for (let i = 0; i < n; i++) out[i] *= (1 / peak) * Math.min(1, i / 48) * Math.min(1, (n - i) / fade);
  return out;
}
/** A bell: partials that are not quite a chord, the higher ones gone sooner. */
function bell(f, dur, soft = 1) {
  const n = Math.floor(dur * SR), out = new Float32Array(n), ratios = [0.5, 1, 1.19, 1.5, 2.0, 2.51, 3.01], amps = [0.35, 1, 0.5, 0.3, 0.42, 0.16, 0.1], ph = ratios.map(() => rnd() * TAU);
  for (let i = 0; i < n; i++) {
    const t = i / SR; let v = 0;
    for (let k = 0; k < ratios.length; k++) v += amps[k] * Math.pow(soft, k) * Math.sin(TAU * f * ratios[k] * t + ph[k]) * Math.exp(-t / (dur * 0.3 / (1 + k * 0.7)));
    out[i] = v * Math.min(1, t / 0.004) * Math.min(1, (dur - t) / 0.3) * 0.5;
  }
  return out;
}
/** A held chord, breathing: each note a pair of slightly detuned tones, straight into the mix. */
function pad(notes, t0, t1, gain, rise = 3.5, fall = 4.5) {
  const i0 = Math.max(0, Math.floor(t0 * SR)), i1 = Math.min(N, Math.floor(t1 * SR));
  for (const m of notes) {
    const f = hz(m), d = 0.0018 + 0.001 * rnd(), p1 = rnd() * TAU, p2 = rnd() * TAU, lf = 0.07 + 0.08 * rnd(), lp = rnd() * TAU;
    for (let i = i0; i < i1; i++) {
      const t = i / SR, e = smooth(t0, t0 + rise, t) * (1 - smooth(t1 - fall, t1, t)) * (0.75 + 0.25 * Math.sin(TAU * lf * t + lp)) * gain;
      const a = TAU * f * t, vl = Math.sin(a * (1 - d) + p1) + 0.28 * Math.sin(2 * a * (1 - d) + p1) + 0.1 * Math.sin(3 * a + p2), vr = Math.sin(a * (1 + d) + p2) + 0.28 * Math.sin(2 * a * (1 + d) + p2) + 0.1 * Math.sin(3 * a + p1);
      L[i] += vl * e; R[i] += vr * e; WL[i] += vl * e * 0.4; WR[i] += vr * e * 0.4;
    }
  }
}
/** A glass note: a sine and its octave, soft at both ends. */
function glass(f, dur, bright = 0.3) {
  const tail = 0.5, n = Math.floor((dur + tail) * SR), out = new Float32Array(n), p = rnd() * TAU;
  for (let i = 0; i < n; i++) { const t = i / SR, e = smooth(0, 0.05, t) * (1 - smooth(dur, dur + tail, t)); out[i] = (Math.sin(TAU * f * t + p) + bright * Math.sin(TAU * 2 * f * t) + 0.08 * Math.sin(TAU * 3.01 * f * t)) * e * 0.5; }
  return out;
}
/** A tick: a short knock of wood. */
function tick(f = 1500, len = 0.05) { const n = Math.floor(len * SR), out = new Float32Array(n), s = [0, 0]; for (let i = 0; i < n; i++) out[i] = (band(s, f, 6) * 0.6 + 0.4 * Math.sin(TAU * f * 0.5 * i / SR)) * Math.exp(-i / (n * 0.22)); return out; }
const K = (t, m, v = 0.5, pan = 0, len = 4.5) => lay(pluck(hz(m), len, 0.3 + 0.4 * v, m < 50 ? 5 : 3.6), t + (rnd() - 0.5) * 0.012, 0.66 * v, pan, 0.3);
const tune = (t0, beat, notes, { gain = 0.1, pan = 0.1, up = 0, bright = 0.9, wet = 0.45 } = {}) => notes.forEach(([b, m, len], i) => lay(reed(hz(m + up), len * beat * 0.95, bright, 0.35), t0 + b * beat, gain * (0.9 + 0.2 * Math.sin(i * 1.9)), pan, wet));

// ---- the paper: charcoal, and a few notes ------------------------------------------------------------
{
  // each stroke a breath of dry noise, drawn across; more of them while the drawing is being made
  const stroke = (t, len, g, pan) => { const n = Math.floor(len * SR), out = new Float32Array(n), s = [0, 0], s2 = [0, 0], f0 = 1800 + 2600 * rnd();
    for (let i = 0; i < n; i++) { const u = i / n; out[i] = (band(s, f0 * (0.8 + 0.5 * u), 1.1) + 0.5 * band(s2, 5200, 0.8)) * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.6)), 1.5) * (0.7 + 0.3 * Math.sin(u * 60 + f0)); }
    lay(out, t, g, pan, 0.12); };
  for (let t = 4.7; t < 15.2; t += 0.16 + 0.42 * rnd()) stroke(t, 0.16 + 0.34 * rnd(), 0.05 * (0.5 + rnd()) * (1 - 0.6 * smooth(11, 15.2, t)), rnd() * 1.4 - 0.7);
  for (let t = 15.6; t < 21; t += 0.9 + 1.6 * rnd()) stroke(t, 0.2 + 0.3 * rnd(), 0.022, rnd() * 1.4 - 0.7);
}
pad([50, 57], 5, 25.5, 0.02, 5, 3); pad([64], 10, 25.5, 0.01, 5, 3);
[[8.6, 57], [10.1, 62], [11.6, 64], [13.1, 69, 0.6], [16.4, 65], [17.9, 64], [19.4, 60], [20.9, 62, 0.6]].forEach(([t, m, v = 0.42]) => K(t, m, v, 0.15));
[[8.6, 38], [13.1, 41], [16.4, 36], [20.9, 38]].forEach(([t, m]) => K(t, m, 0.5, -0.2));

// ---- night: each fire a bell a step higher, and its burning ----------------------------------------------
lay(bell(hz(38), 9, 0.5), 24.0, 0.16, 0, 0.6);
pad([38, 45], 24, 60, 0.03, 4, 6); pad([53], 33, 60, 0.012, 5, 6);
const FIRES = [[28, 62, -0.5], [34.5, 65, -0.25], [43, 69, 0], [46.5, 72, 0.2], [50, 74, 0.4]];
FIRES.forEach(([t, m, pan], k) => { lay(bell(hz(m), 8, 0.75), t + 0.15, 0.17, pan, 0.7); K(t + 0.15, m - 24, 0.55, pan * 0.5); });
{
  // the fires: a low breath and crackle, more of it as more are lit; gone when we leave the coast
  const s = [0, 0], s2 = [0, 0]; let pop = 0, popF = 0;
  for (let i = Math.floor(27.8 * SR); i < Math.floor(77 * SR); i++) {
    const t = i / SR, lit = FIRES.reduce((a, [ft]) => a + smooth(ft, ft + 1.5, t), 0), g = (0.006 + 0.004 * lit) * (1 - smooth(57, 60, t) * 0.55) * (1 - smooth(74.5, 77, t));
    if (rnd() < (2.5 + 2.2 * lit) / SR) { pop = 0.6 + rnd(); popF = 0.9993 - 0.0006 * rnd(); }
    pop *= popF;
    const v = band(s, 300 + 120 * Math.sin(t * 3.1), 1.2) * g * (0.7 + 0.3 * Math.sin(t * 7.3)) + (rnd() * 2 - 1) * pop * g * 1.6;
    L[i] += v * (1 + 0.3 * Math.sin(t * 0.9)); R[i] += (v + band(s2, 420, 1.2) * g * 0.4) * (1 - 0.3 * Math.sin(t * 0.9));
  }
}
// the lighthouse: its name, short short long, as it shows it
for (let c = 53.5; c < 76; c += 6) { const g = 0.075 * (c < 58 ? 0.7 : 1) * (c > 71 ? 0.85 : 1);
  lay(glass(hz(76), 0.42), c + 0.15, g, 0.35, 0.6); lay(glass(hz(76), 0.42), c + 1.3, g, 0.35, 0.6); lay(glass(hz(81), 1.25), c + 3.0, g * 1.05, 0.35, 0.65); }
pad([45, 52, 57], 56, 77, 0.024, 5, 4); pad([60, 64], 60, 77, 0.01, 5, 4);
[[59.5, 45], [65.5, 41], [71.5, 43]].forEach(([t, m]) => K(t + 3.0, m - 12, 0.5, -0.1, 6));

// ---- the machine: a hum, a clock, and a chord for each flash --------------------------------------------
{
  for (let i = Math.floor(75.5 * SR); i < Math.floor(108.6 * SR); i++) {
    const t = i / SR, e = smooth(75.5, 78, t) * (1 - smooth(106.5, 108.6, t)) * 0.012 * (t < 92 ? 1 : 0.6);
    const v = Math.sin(TAU * 55 * t) + 0.45 * Math.sin(TAU * 110 * t + 0.4) + 0.2 * Math.sin(TAU * 165 * t + 1.1);
    L[i] += v * e; R[i] += v * e * 0.94;
  }
  for (let t = 76; t < 107.9; t += 0.5) lay(tick(1300 + (Math.round(t * 2) % 4 === 0 ? 500 : 0), 0.045), t, 0.035 * smooth(76, 78, t) * (Math.round(t * 2) % 4 === 0 ? 1.3 : 0.8), 0.3 * Math.sin(t * 3), 0.25);
}
[78, 81, 84, 87, 90].forEach((t, k) => {
  const ch = [[69, 76, 81], [69, 76, 83], [71, 76, 84], [72, 79, 84], [74, 81, 86]][k];
  ch.forEach((m, j) => lay(glass(hz(m), 1.55, 0.5), t + 0.02 * j, 0.05, [-0.4, 0, 0.4][j], 0.7));
  lay(tick(700, 0.07), t, 0.07, 0, 0.3); lay(tick(520, 0.08), t + 1.7, 0.05, 0, 0.3);
  K(t, [33, 33, 36, 38, 38][k], 0.55, -0.1, 3);
  // the stage moving on
  if (k < 4) { const n = Math.floor(1.0 * SR), out = new Float32Array(n), s = [0, 0]; for (let i = 0; i < n; i++) { const u = i / n; out[i] = band(s, 500 + 500 * Math.sin(Math.PI * u), 5) * Math.sin(Math.PI * u) * 0.5; } lay(out, t + 1.9, 0.03, 0.2, 0.3); }
});
pad([33, 45], 76, 108.4, 0.022, 3, 2.5);
// the chip: on the clock's grid a note sounds, or it does not
{
  const scale = [69, 72, 74, 76, 79, 81, 84, 86];
  for (let t = 92.5; t < 107.6; t += 0.25) {
    const g = smooth(92.5, 95, t) * (1 - 0.5 * smooth(105, 107.6, t));
    if (rnd() < 0.46) K(t, scale[Math.floor(rnd() * scale.length)], 0.22 * g * (0.7 + 0.6 * rnd()), rnd() * 1.6 - 0.8, 1.6);
    if (Math.round(t * 4) % 8 === 2) K(t, [45, 45, 48, 43][Math.floor((t - 92.5) / 4) % 4], 0.5 * g, -0.15, 3);
  }
  pad([57, 64], 92, 108.4, 0.014, 3, 2.5);
}

// ---- the candle: one reed ------------------------------------------------------------------------
const P1 = [[0, 62, 2], [2, 65, 1], [3, 69, 1], [4, 67, 2], [6, 64, 2], [8, 65, 1], [9, 67, 1], [10, 69, 2], [12, 74, 3.4]];
tune(109.2, 1.0, P1, { gain: 0.1, pan: 0.1 });
pad([38, 50, 57], 108.6, 127, 0.022, 3, 3);
[[109.2, 38], [113.2, 43], [117.2, 41], [121.2, 38]].forEach(([t, m]) => K(t, m, 0.42, -0.15, 6));
// the channels: each one adds its note; then all of them
[[126, 38], [129, 45], [132, 53], [135, 60], [138, 64], [141, 69]].forEach(([t, m], k, all) => {
  K(t + 0.05, m, 0.6, -0.4 + 0.16 * k, 6); lay(glass(hz(m + 12), 2.6, 0.25), t + 0.05, 0.035, -0.4 + 0.16 * k, 0.6);
  pad([m], t, 148.5, 0.011, 1.2, 3);
});
[38, 45, 53, 60, 64, 69].forEach((m, k) => K(144.3 + 0.07 * k, m, 0.6, -0.4 + 0.16 * k, 6));
lay(bell(hz(74), 7, 0.7), 144.35, 0.1, 0.1, 0.7);

// ---- the drawing again, the tune again; then into the sun ---------------------------------------------
tune(149.2, 1.0, P1.slice(0, 8), { gain: 0.085, pan: 0.1 });
tune(159.2, 1.0, [[0, 69, 2], [2, 72, 1], [3, 74, 3], [6, 76, 2], [8, 81, 5]], { gain: 0.075, pan: 0.1, bright: 0.8, wet: 0.6 });
[[149.2, 38, 0.45], [151.2, 57, 0.3], [153.2, 43, 0.45], [155.2, 55, 0.3], [157.2, 41, 0.45], [159.2, 38, 0.45], [162.2, 45, 0.4], [165.2, 38, 0.4]].forEach(([t, m, v]) => K(t, m, v, -0.15, 6));
pad([50, 57, 62], 148, 168, 0.02, 3, 6); pad([69, 76], 158, 172, 0.012, 5, 5);
lay(glass(hz(81), 9.5, 0.12), 167.2, 0.05, 0, 0.8); lay(glass(hz(93), 8, 0.05), 168.5, 0.014, 0.2, 0.8);
lay(bell(hz(62), 8, 0.6), 173.6, 0.09, 0, 0.7);

// ---- the place: the sea under the coast, by day far off, by night nearer --------------------------------------
{
  const sea = (t) => key(t, [[0, 0], [2.5, 0.25], [23.5, 0.25], [24.2, 0.7], [57, 0.7], [60, 0.5], [74, 0.5], [77, 0], [147.5, 0], [149, 0.25], [164, 0.2], [170, 0]]);
  const s1 = [0, 0], s2 = [0, 0];
  for (let i = 0; i < N; i++) {
    const t = i / SR, k = sea(t); if (k <= 0) continue;
    const per = 7.2, ph = t / per + 0.35 * Math.sin(t * 0.13), u = ph - Math.floor(ph), wave = Math.pow(smooth(0, 0.3, u) * (1 - smooth(0.3, 1, u)), 1.4), wave2 = Math.pow(Math.max(0, Math.sin(TAU * (t / (per * 0.63) + 0.4))), 3);
    const g = 0.022 * k * (0.25 + 0.75 * wave + 0.3 * wave2), fc = 420 + 500 * wave;
    L[i] += band(s1, fc, 0.8) * g; R[i] += band(s2, fc * 1.12, 0.8) * g;
  }
}

// ---- the room: eight delay lines feeding each other, the highs dying first ---------------------
{
  const len = [1423, 1777, 2137, 2539, 2903, 3323, 3761, 4211].map((n) => Math.floor(n * SR / 44100)), bufs = len.map((n) => new Float32Array(n)), idx = len.map(() => 0), lp = len.map(() => 0);
  const rt = 3.2, gains = len.map((n) => Math.pow(0.001, n / SR / rt)), x = new Float32Array(8), y = new Float32Array(8);
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < 8; k++) { const v = bufs[k][idx[k]]; lp[k] += (v - lp[k]) * 0.5; x[k] = lp[k] * gains[k]; }
    for (let k = 0; k < 8; k += 2) { y[k] = x[k] + x[k + 1]; y[k + 1] = x[k] - x[k + 1]; }
    for (let k = 0; k < 8; k += 4) { x[k] = y[k] + y[k + 2]; x[k + 1] = y[k + 1] + y[k + 3]; x[k + 2] = y[k] - y[k + 2]; x[k + 3] = y[k + 1] - y[k + 3]; }
    for (let k = 0; k < 4; k++) { y[k] = x[k] + x[k + 4]; y[k + 4] = x[k] - x[k + 4]; }
    const inL = WL[i], inR = WR[i];
    for (let k = 0; k < 8; k++) { bufs[k][idx[k]] = y[k] * 0.35355 + (k % 2 ? inR : inL); idx[k] = (idx[k] + 1) % len[k]; }
    L[i] += 0.5 * (x[0] + x[2] + x[4] + x[6]) * 0.35; R[i] += 0.5 * (x[1] + x[3] + x[5] + x[7]) * 0.35;
  }
}

// ---- out: the loudest moments leaned on (so the quiet ones need not be lost under them), then 16-bit stereo ----
const knee = 0.22, soft = (v) => { const a = Math.abs(v); return a < knee ? v : Math.sign(v) * (knee + (1 - knee) * Math.tanh((a - knee) / (1 - knee) * 0.9)); };
let peak = 0; for (let i = 0; i < N; i++) { L[i] = soft(L[i]); R[i] = soft(R[i]); peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); }
const g = 0.84 / Math.max(peak, 1e-9), pcm = Buffer.alloc(44 + N * 4);
pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + N * 4, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(2, 22);
pcm.writeUInt32LE(SR, 24); pcm.writeUInt32LE(SR * 4, 28); pcm.writeUInt16LE(4, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) { pcm.writeInt16LE(Math.round(clamp(L[i] * g, -1, 1) * 32767), 44 + i * 4); pcm.writeInt16LE(Math.round(clamp(R[i] * g, -1, 1) * 32767), 46 + i * 4); }
const out = process.argv[2] || 'mark-score.wav';
fs.writeFileSync(out, pcm);
console.log(`${out}: ${DUR} s, peak before scaling ${peak.toFixed(3)}`);
