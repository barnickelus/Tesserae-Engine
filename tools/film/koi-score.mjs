// koi-score.mjs: the sound of "Koi: a year at the pond" (examples/brushwork-koi.html), synthesised.
//   node tools/film/koi-score.mjs out.wav
// Plucked strings (Karplus–Strong), glass bells (decaying partials), slow pads, and the place itself:
// water lapping, birds in the spring, rain in the autumn, wind and quiet in the winter. At the start and the
// end, the brush: a soft swish as each pass of the painting is laid, and as it is lifted again. The times are
// the film's (see the page: the picture is laid from 2.5 s, summer at 40, autumn at 70, rain from 79, winter
// at 100, the passes lifted from 128).
import fs from 'node:fs';

const SR = 48000, DUR = 142, N = SR * DUR;
const L = new Float32Array(N), R = new Float32Array(N), WL = new Float32Array(N), WR = new Float32Array(N);   // dry, and what goes to the room
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rnd = mulberry32(20261212);
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function key(x, ks) { if (x <= ks[0][0]) return ks[0][1]; for (let i = 1; i < ks.length; i++) if (x <= ks[i][0]) { const [xa, a] = ks[i - 1], [xb, b] = ks[i]; return a + (b - a) * smooth(xa, xb, x); } return ks[ks.length - 1][1]; }

/** Lay a mono sound into the mix at t seconds: gain, pan (−1 … 1), and how much of it the room hears. */
function lay(snd, t, gain = 1, pan = 0, wet = 0.3) {
  const i0 = Math.round(t * SR), gl = gain * Math.cos((pan + 1) * Math.PI / 4), gr = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < snd.length && i0 + i < N; i++) { if (i0 + i < 0) continue; const v = snd[i]; L[i0 + i] += v * gl; R[i0 + i] += v * gr; WL[i0 + i] += v * gl * wet; WR[i0 + i] += v * gr * wet; }
}

// ---- the instruments -----------------------------------------------------------------
/** A plucked string: a delay line the length of its period, fed back through a gentle low-pass. */
function pluck(f, dur, bright = 0.6, t60 = 4) {
  const n = Math.floor(dur * SR), out = new Float32Array(n);
  const period = SR / f, Ni = Math.floor(period - 0.5), frac = period - 0.5 - Ni, ap = (1 - frac) / (1 + frac);
  const g = Math.pow(0.001, 1 / (f * t60)), buf = new Float32Array(Ni), ex = new Float32Array(Ni);
  let lp = 0; for (let i = 0; i < Ni; i++) { lp += ((rnd() * 2 - 1) - lp) * (0.15 + 0.8 * bright); ex[i] = lp; }
  const pick = Math.max(1, Math.floor(Ni * 0.14));                  // plucked near the bridge: a nasal, koto-like tone
  for (let i = 0; i < Ni; i++) buf[i] = ex[i] - 0.85 * ex[(i + pick) % Ni];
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
/** A glass bell: a few partials, the higher ones gone sooner. */
function bell(f, dur, soft = 1) {
  const n = Math.floor(dur * SR), out = new Float32Array(n), ratios = [1, 2.0, 3.01, 4.24, 5.43], amps = [1, 0.42, 0.2, 0.1, 0.05], ph = ratios.map(() => rnd() * 6.283);
  for (let i = 0; i < n; i++) {
    const t = i / SR; let v = 0;
    for (let k = 0; k < ratios.length; k++) v += amps[k] * Math.pow(soft, k) * Math.sin(6.283185 * f * ratios[k] * t + ph[k]) * Math.exp(-t / (dur * 0.28 / (1 + k * 0.9)));
    out[i] = v * Math.min(1, t / 0.006) * Math.min(1, (dur - t) / 0.3) * 0.6;
  }
  return out;
}
/** A held chord, breathing: each note a pair of slightly detuned tones, straight into the mix. */
function pad(notes, t0, t1, gain) {
  const i0 = Math.floor(t0 * SR), i1 = Math.min(N, Math.floor(t1 * SR)), rise = 3.5, fall = 4.5;
  for (const m of notes) {
    const f = hz(m), d = 0.0018 + 0.001 * rnd(), p1 = rnd() * 6.283, p2 = rnd() * 6.283, lf = 0.07 + 0.08 * rnd(), lp = rnd() * 6.283;
    for (let i = i0; i < i1; i++) {
      const t = i / SR, e = smooth(t0, t0 + rise, t) * (1 - smooth(t1 - fall, t1, t)) * (0.75 + 0.25 * Math.sin(6.283 * lf * t + lp)) * gain;
      const a = 6.283185 * f * t, vl = Math.sin(a * (1 - d) + p1) + 0.28 * Math.sin(2 * a * (1 - d) + p1) + 0.1 * Math.sin(3 * a + p2), vr = Math.sin(a * (1 + d) + p2) + 0.28 * Math.sin(2 * a * (1 + d) + p2) + 0.1 * Math.sin(3 * a + p1);
      L[i] += vl * e; R[i] += vr * e; WL[i] += vl * e * 0.4; WR[i] += vr * e * 0.4;
    }
  }
}
/** Noise through a band that moves: the brush on the canvas, a breath of wind. */
function swish(dur, f0, f1, q = 1.3) {
  const n = Math.floor(dur * SR), out = new Float32Array(n); let lo = 0, bp = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n, fc = f0 * Math.pow(f1 / f0, u), k = 2 * Math.sin(Math.PI * Math.min(0.24, fc / SR)), w = rnd() * 2 - 1;
    lo += k * bp; const hi = w - lo - bp / q; bp += k * hi;
    out[i] = bp * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.6)), 2);
  }
  return out;
}
/** A bird's note: a tone that slides, with a quick flutter. */
function chirp(f0, f1, dur) {
  const n = Math.floor(dur * SR), out = new Float32Array(n); let ph = 0;
  for (let i = 0; i < n; i++) { const u = i / n, f = f0 + (f1 - f0) * u + 120 * Math.sin(u * 40); ph += 6.283185 * f / SR; out[i] = Math.sin(ph) * Math.pow(Math.sin(Math.PI * u), 2); }
  return out;
}
/** A fish taking something from the surface: a small round plop. */
function plop() {
  const n = Math.floor(0.35 * SR), out = new Float32Array(n); let ph = 0, lp = 0;
  for (let i = 0; i < n; i++) { const t = i / SR, f = 620 * Math.exp(-t * 9) + 190; ph += 6.283185 * f / SR; lp += ((rnd() * 2 - 1) - lp) * 0.25; out[i] = (Math.sin(ph) * Math.exp(-t * 14) + 0.5 * lp * Math.exp(-t * 30)) * Math.min(1, t / 0.003); }
  return out;
}

// ---- the score -------------------------------------------------------------------------
const K = (t, m, v = 0.5, pan = 0) => lay(pluck(hz(m), 4.5, 0.35 + 0.5 * v, m < 55 ? 5 : m < 70 ? 3.6 : 2.6), t + (rnd() - 0.5) * 0.012, 0.34 * v, pan + (rnd() - 0.5) * 0.2, 0.32);
const roll = (t, ms, v = 0.45, pan = 0) => ms.forEach((m, i) => K(t - (ms.length - 1 - i) * 0.075, m, v * (0.7 + 0.3 * i / ms.length), pan));
const B = (t, m, v = 0.4, pan = 0, len = 5) => lay(bell(hz(m), len, 0.8), t, 0.17 * v, pan, 0.6);
const D3 = 50, A3 = 57, G3 = 55, B3 = 59, D4 = 62, E4 = 64, G4 = 67, A4 = 69, B4 = 71, D5 = 74, E5 = 76, G5 = 79, A5 = 81, Eb4 = 63, Bb4 = 70, Eb5 = 75, Bb5 = 82, D6 = 86;

// the picture laid in: the brush, and a few first notes
{
  const laid = (t) => [0, 1, 2, 3, 4].reduce((s, Lp) => s + smooth(2.5 + Lp * 2.1, 5.2 + Lp * 2.1, t), 0);
  for (let t = 2.5; t < 14.2;) { const dur = 0.25 + 0.5 * rnd(), up = rnd() < 0.5; lay(swish(dur, up ? 900 : 2600, up ? 2800 : 1100), t, 0.05 + 0.04 * rnd(), rnd() * 1.6 - 0.8, 0.15); t += 0.22 + 0.5 * rnd() + (laid(t + 0.4) - laid(t) < 0.02 ? 0.6 : 0); }
  for (let t = 128.5; t < 137.2;) { const dur = 0.35 + 0.5 * rnd(); lay(swish(dur, 2400, 800), t, 0.04 + 0.03 * rnd(), rnd() * 1.6 - 0.8, 0.2); t += 0.45 + 0.7 * rnd(); }
  [[3.0, D3, 0.5], [5.4, A3, 0.45], [7.5, D4, 0.45], [8.6, E4, 0.4], [9.6, A4, 0.5], [11.4, B4, 0.42], [12.3, A4, 0.4], [13.0, E4, 0.38]].forEach(([t, m, v]) => K(t, m, v, -0.1));
}
// spring: a tune in the open five-note scale on D
{
  const T = [[14, A4], [15, B4], [15.5, D5], [16.5, B4], [17, A4], [18, G4], [19, E4], [19.5, G4], [20.5, A4],
    [22, D5], [23, E5], [23.5, D5], [24.5, B4], [25, A4], [26, B4], [27, G4], [27.5, E4], [28.5, D4],
    [30, A4], [30.5, D5], [31, E5], [32, G5], [32.5, E5], [33.5, D5], [34.5, B4], [35, A4], [36, G4], [36.5, A4], [37.5, B4], [38.5, A4]];
  T.forEach(([t, m], i) => K(t, m, 0.5 + 0.12 * Math.sin(i * 1.7), 0.15));
  roll(14, [D4, A4], 0.4, 0.15); roll(22, [A4, D5], 0.4, 0.15);
  [[14, D3], [16, A3], [18, G3], [20, D3], [22, D3], [24, B3], [26, G3], [28, A3], [30, D3], [32, G3], [34, A3], [36, D3], [38, 45]].forEach(([t, m]) => K(t, m, 0.42, -0.25));
  B(30, A5, 0.35, 0.4); B(34.5, D6, 0.25, -0.4); B(38.5, A5, 0.3, 0.3);
}
// summer: the strings run, and glass over them
{
  const CH = { G: [43, 50, 55, 59, 62, 67], Em: [40, 47, 52, 55, 59, 64], D: [38, 45, 50, 52, 57, 62], Bm: [47, 54, 57, 59, 62, 66 + 1] };
  const seq = ['G', 'Em', 'D', 'G', 'Em', 'Bm', 'D', 'D'], order = [0, 2, 3, 4, 5, 4, 3, 2];
  seq.forEach((c, b) => order.forEach((k, i) => { const t = 40 + b * 4 + i * 0.5, v = (i === 0 ? 0.5 : 0.3) * (1 - 0.5 * smooth(66, 72, t)); K(t, CH[c][k], v, i % 2 ? 0.3 : -0.3); }));
  [[40, D5, 0.5], [42, E5, 0.45], [44, G5, 0.5], [48, E5, 0.45], [49, D5, 0.4], [50, B4, 0.45], [52, A4, 0.45], [56, B4, 0.4], [57, D5, 0.45], [58, E5, 0.45], [60, G5, 0.5], [62.3, A5, 0.5], [64, G5, 0.45], [65, E5, 0.4], [66, D5, 0.45], [68, B4, 0.4]]
    .forEach(([t, m, v], i) => B(t, m, v, i % 2 ? 0.35 : -0.35));
}
// autumn: the same hand, slower, in the darker scale; then rain
{
  [[72, D4], [73, Eb4], [74, G4], [75.5, A4], [77, Bb4], [78, A4], [79, G4], [80.5, Eb4], [82, D4],
    [84, A4], [85, Bb4], [86, D5], [87.5, Bb4], [89, A4], [90, G4], [91.5, A4],
    [93, D5], [94, Eb5], [95, D5], [96.5, Bb4], [98, A4], [99.5, G4], [101, Eb4], [102.5, D4]].forEach(([t, m], i) => K(t, m, 0.46 + 0.08 * Math.sin(i * 2.1), 0.1));
  [[72, D3], [76, 43], [80, D3], [84, 45], [88, D3], [92, 43], [96, 45], [100, D3]].forEach(([t, m]) => K(t, m, 0.42, -0.25));
}
// winter: almost nothing; then the first tune once more, and the last note
{
  [[105, D6, 0.4], [108.5, A5, 0.4], [112, Bb5, 0.35], [113.2, A5, 0.35], [116.5, D5, 0.4], [120, G5, 0.35], [123.5, A5, 0.35]].forEach(([t, m, v], i) => B(t, m, v, i % 2 ? 0.4 : -0.4, 7));
  [[106, D3], [114, 45], [122, D3]].forEach(([t, m]) => K(t, m, 0.4, -0.2));
  [[127, A4, 0.45], [128.2, B4, 0.45], [129.4, D5, 0.5], [131.2, B4, 0.42], [132.2, A4, 0.42], [133.6, E4, 0.4]].forEach(([t, m, v]) => K(t, m, v, 0.1));
  roll(135.2, [D3, A3, D4], 0.5, 0); B(135.2, D5, 0.4, 0, 7);
}
pad([50, 57, 64], 10, 42, 0.02);
pad([43, 50, 59, 62], 39, 72, 0.018);
pad([38, 45, 55], 69, 105, 0.022); pad([58], 74, 102, 0.008);
pad([38, 57, 62], 101, 141, 0.018); pad([81], 106, 134, 0.004);

// ---- the place ---------------------------------------------------------------------------
{
  // water, all the way through: a band of noise that comes and goes like lapping
  let lo = 0, bp = 0, lo2 = 0, bp2 = 0;
  for (let i = 0; i < N; i++) {
    const t = i / SR, lap = 0.5 + 0.5 * Math.sin(t * 1.9 + 1.3 * Math.sin(t * 0.37)), g = 0.011 * (0.35 + 0.65 * lap * lap) * smooth(0, 2.5, t) * (1 - smooth(DUR - 4, DUR - 1, t)) * key(t, [[0, 1], [100, 1], [112, 0.45]]);
    const k = 2 * Math.sin(Math.PI * (500 + 250 * lap) / SR), k2 = 2 * Math.sin(Math.PI * (640 + 200 * lap) / SR);
    let w = rnd() * 2 - 1; lo += k * bp; let hi = w - lo - bp / 0.9; bp += k * hi;
    w = rnd() * 2 - 1; lo2 += k2 * bp2; hi = w - lo2 - bp2 / 0.9; bp2 += k2 * hi;
    L[i] += bp * g; R[i] += bp2 * g;
  }
  // rain: a hiss, and the nearer drops
  let hl = 0, hr = 0, ll = 0, lr = 0;
  const rainAt = (t) => key(t, [[79, 0], [85, 0.5], [94, 0.72], [100, 0.5], [105, 0]]);
  for (let i = Math.floor(78 * SR); i < Math.floor(106 * SR); i++) {
    const g = rainAt(i / SR) * 0.06; let w = rnd() * 2 - 1; ll += (w - ll) * 0.55; hl += (ll - hl) * 0.04; L[i] += (ll - hl) * g;
    w = rnd() * 2 - 1; lr += (w - lr) * 0.55; hr += (lr - hr) * 0.04; R[i] += (lr - hr) * g;
  }
  for (let t = 79; t < 105; t += 0.012 + 0.05 * rnd()) if (rnd() < rainAt(t) * 1.2) { const f = 1800 + 3800 * rnd(); lay(swish(0.012 + 0.02 * rnd(), f, f * 0.8, 3), t, 0.05 + 0.1 * rnd() * rnd(), rnd() * 2 - 1, 0.25); }
  // wind, in the winter: low, slow
  let wl = 0, wb = 0, wl2 = 0, wb2 = 0;
  for (let i = Math.floor(99 * SR); i < N; i++) {
    const t = i / SR, g = key(t, [[99, 0], [109, 0.03], [128, 0.022], [140, 0]]) * (0.6 + 0.4 * Math.sin(t * 0.43 + Math.sin(t * 0.17) * 2));
    const fc = 260 + 140 * Math.sin(t * 0.31 + 1.7 * Math.sin(t * 0.11)), k = 2 * Math.sin(Math.PI * fc / SR);
    let w = rnd() * 2 - 1; wl += k * wb; let hi = w - wl - wb / 2.2; wb += k * hi;
    w = rnd() * 2 - 1; wl2 += k * wb2; hi = w - wl2 - wb2 / 2.2; wb2 += k * hi;
    L[i] += wb * g; R[i] += wb2 * g;
  }
  // birds: in the spring morning, a few in the summer
  const song = (t, kind, pan, g) => {
    if (kind === 0) { let u = t; for (let k = 0, n = 2 + Math.floor(rnd() * 3); k < n; k++) { lay(chirp(5200 + 600 * rnd(), 4300 + 400 * rnd(), 0.07 + 0.03 * rnd()), u, g, pan, 0.5); u += 0.13 + 0.05 * rnd(); } }
    else { let u = t; for (let k = 0, n = 3 + Math.floor(rnd() * 4); k < n; k++) { const up = k % 2; lay(chirp(up ? 2700 : 3500, up ? 3600 : 2900, 0.09 + 0.04 * rnd()), u, g * 0.9, pan, 0.5); u += 0.15 + 0.06 * rnd(); } }
  };
  for (let t = 9; t < 39; t += 2.8 + 4.5 * rnd()) song(t, rnd() < 0.6 ? 0 : 1, rnd() * 1.8 - 0.9, 0.012 + 0.012 * rnd());
  for (let t = 42; t < 68; t += 6 + 7 * rnd()) song(t, rnd() < 0.5 ? 0 : 1, rnd() * 1.8 - 0.9, 0.008 + 0.008 * rnd());
  // where a fish comes up
  [[33.5, 0.5], [52.5, 0.3], [62, -0.2], [75, 0.1]].forEach(([t, pan]) => lay(plop(), t + 0.25, 0.14, pan, 0.35));
}

// ---- the room: eight delay lines feeding each other, the highs dying first ---------------------
{
  const len = [1423, 1777, 2137, 2539, 2903, 3323, 3761, 4211].map((n) => Math.floor(n * SR / 44100)), bufs = len.map((n) => new Float32Array(n)), idx = len.map(() => 0), lp = len.map(() => 0);
  const rt = 3.6, gains = len.map((n) => Math.pow(0.001, n / SR / rt)), x = new Float32Array(8), y = new Float32Array(8);
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < 8; k++) { const v = bufs[k][idx[k]]; lp[k] += (v - lp[k]) * 0.55; x[k] = lp[k] * gains[k]; }
    // a Hadamard mix (8 × 8), scaled to keep the energy
    for (let k = 0; k < 8; k += 2) { y[k] = x[k] + x[k + 1]; y[k + 1] = x[k] - x[k + 1]; }
    for (let k = 0; k < 8; k += 4) { x[k] = y[k] + y[k + 2]; x[k + 1] = y[k + 1] + y[k + 3]; x[k + 2] = y[k] - y[k + 2]; x[k + 3] = y[k + 1] - y[k + 3]; }
    for (let k = 0; k < 4; k++) { y[k] = x[k] + x[k + 4]; y[k + 4] = x[k] - x[k + 4]; }
    const inL = WL[i], inR = WR[i];
    for (let k = 0; k < 8; k++) { bufs[k][idx[k]] = y[k] * 0.35355 + (k % 2 ? inR : inL); idx[k] = (idx[k] + 1) % len[k]; }
    L[i] += 0.5 * (x[0] + x[2] + x[4] + x[6]) * 0.35; R[i] += 0.5 * (x[1] + x[3] + x[5] + x[7]) * 0.35;
  }
}

// ---- out: a soft ceiling, then 16-bit stereo -------------------------------------------------
let peak = 0; for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
const g = 0.84 / Math.max(peak, 1e-9), pcm = Buffer.alloc(44 + N * 4);
pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + N * 4, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(2, 22);
pcm.writeUInt32LE(SR, 24); pcm.writeUInt32LE(SR * 4, 28); pcm.writeUInt16LE(4, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) { pcm.writeInt16LE(Math.round(clamp(L[i] * g, -1, 1) * 32767), 44 + i * 4); pcm.writeInt16LE(Math.round(clamp(R[i] * g, -1, 1) * 32767), 46 + i * 4); }
const out = process.argv[2] || 'koi-score.wav';
fs.writeFileSync(out, pcm);
console.log(`${out}: ${DUR} s, peak before scaling ${peak.toFixed(3)}`);
