// keeper-score.mjs: the sound of "The Keeper's Log" (examples/brushwork-keeper.html), synthesised.
//   node tools/film/keeper-score.mjs out.wav
// A concertina air in D (two detuned reeds a note), plucked bass, a bell when the lamp is lit; and the place:
// the sea on the rock, gulls, the wind getting up, rain, thunder a little after each flash, and the one crack
// that puts the lamp out. After it the air is gone: only the weather, until one thin reed takes the tune up
// again (the lantern at the rail), a lower one answers it (the boat), and in the morning the whole tune comes
// home. The times are the film's (see the page: dusk 22, lamp lit 30.5, the bank 40, gale 58, at sea 74,
// the strike 93, the lantern 100, the answer 114, morning 134; the picture ends at 158 and is held 4 s).
import fs from 'node:fs';

const SR = 48000, DUR = 162, N = SR * DUR;
const L = new Float32Array(N), R = new Float32Array(N), WL = new Float32Array(N), WR = new Float32Array(N);   // dry, and what goes to the room
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rnd = mulberry32(18731104);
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
/** A gull: a mewing note that rises and falls, a little hoarse. */
function mew(f0, dur) {
  const n = Math.floor(dur * SR), out = new Float32Array(n); let ph = 0; const s = [0, 0];
  for (let i = 0; i < n; i++) {
    const u = i / n, f = f0 * (0.78 + 0.5 * Math.sin(Math.PI * Math.pow(u, 0.55)) - 0.12 * u); ph += TAU * f / SR;
    out[i] = (Math.sin(ph) + 0.55 * Math.sin(2 * ph + 0.4) + 0.3 * Math.sin(3 * ph) + 0.12 * band(s, 2 * f, 3)) * Math.pow(Math.sin(Math.PI * u), 1.4) * 0.5;
  }
  return out;
}
/** Thunder: a crack if it is near, then the roll, bumping away into the distance. */
function thunder(near, len) {
  const n = Math.floor(len * SR), out = new Float32Array(n); let a = 0, b = 0, c = 0; const s = [0, 0];
  const bumps = []; for (let t = 0.05; t < len * 0.7; t += 0.25 + 0.9 * rnd()) bumps.push([t, (0.4 + 0.6 * rnd()) * Math.exp(-t / (len * 0.3)), 0.25 + 0.5 * rnd()]);
  for (let i = 0; i < n; i++) {
    const t = i / SR, w = rnd() * 2 - 1;
    a += (w - a) * 0.02; b += (a - b) * 0.012; c += (w - c) * 0.09;                          // the roll: the lows; the crack: the middle
    let e = Math.exp(-t / 0.5) * (0.5 + near); for (const [bt, ba, bw] of bumps) if (t > bt) e += ba * Math.exp(-(t - bt) / bw) * smooth(bt, bt + 0.06, t);
    const crack = near * (c - a) * (Math.exp(-t / 0.09) * 2.4 + 0.7 * Math.exp(-((t - 0.16) ** 2) / 0.002) + 0.5 * Math.exp(-((t - 0.31) ** 2) / 0.004)) + near * 0.25 * band(s, 2400, 1.2) * Math.exp(-t / 0.05);
    out[i] = (b * 30 * e + crack * 1.6) * Math.min(1, t / 0.004) * Math.min(1, (len - t) / 1.5);
  }
  return out;
}

// ---- the air -----------------------------------------------------------------------------
// three beats to the bar; a phrase is [beat, note, beats] …
const A = [[0, 62, 1], [1, 66, 1], [2, 69, 1], [3, 71, 2], [5, 69, 1], [6, 66, 1], [7, 64, 1], [8, 62, 1], [9, 64, 3]];
const B = [[0, 62, 1], [1, 66, 1], [2, 69, 1], [3, 71, 2], [5, 74, 1], [6, 69, 1], [7, 66, 1], [8, 64, 1], [9, 62, 3]];
const C = [[0, 74, 2], [2, 71, 1], [3, 69, 2], [5, 66, 1], [6, 69, 1], [7, 71, 1], [8, 74, 1], [9, 76, 3], [12, 74, 2], [14, 71, 1], [15, 69, 1], [16, 66, 1], [17, 64, 1], [18, 66, 2], [20, 64, 1], [21, 62, 3]];
/** Play a phrase on the reeds from t0, a bar lasting `bar` seconds. */
function air(t0, bar, phrase, { gain = 0.05, pan = 0.1, up = 0, bright = 1, wet = 0.35, fade = null } = {}) {
  const beat = bar / 3;
  phrase.forEach(([b, m, len], i) => { const t = t0 + b * beat + (rnd() - 0.5) * 0.02, g = gain * (0.9 + 0.2 * Math.sin(i * 1.9)) * (b % 3 === 0 ? 1.08 : 1) * (fade ? fade(t) : 1); lay(reed(hz(m + up), len * beat * 0.94, bright), t, g * 2.5, pan, wet); });
}
const K = (t, m, v = 0.5, pan = 0) => lay(pluck(hz(m), 4.5, 0.3 + 0.4 * v, m < 50 ? 5 : 3.6), t + (rnd() - 0.5) * 0.012, 0.66 * v, pan, 0.3);
/** The left hand: a bass note on the bar, the chord's fifth and third after it. */
function bass(t0, bar, chords, v = 0.4) {
  const R = { D: [38, 45, 54], G: [43, 50, 59], A: [45, 52, 61], Bm: [47, 54, 62], Dm: [38, 45, 53] }, beat = bar / 3;
  chords.forEach((c, i) => { const [r, f, th] = R[c], t = t0 + i * bar; K(t, r, v, -0.2); K(t + beat, f + 12, v * 0.5, 0.25); K(t + 2 * beat, th + 12, v * 0.45, 0.3); });
}

// afternoon: the air, twice through its first half
air(2.5, 2.5, A, { gain: 0.05 }); air(12.5, 2.5, B, { gain: 0.052 });
bass(2.5, 2.5, ['D', 'G', 'D', 'A', 'D', 'G', 'D', 'D'], 0.36);
// dusk: the second half, higher; the lamp is lit on its long note; it thins as the glass falls
air(22.5, 2.5, C, { gain: 0.046, fade: (t) => 1 - 0.55 * smooth(36, 42, t) });
bass(22.5, 2.5, ['D', 'D', 'G', 'A', 'Bm', 'D', 'A', 'D'], 0.3);
lay(bell(hz(74), 9, 0.8), 30.5, 0.19, 0.15, 0.7); lay(bell(hz(62), 9, 0.7), 30.55, 0.11, -0.1, 0.7);
pad([50, 57, 66], 1.5, 42, 0.026);
// the glass falling, the gale, at sea: no air now. A low fifth, the minor third creeping in, then a note that does not belong
pad([38, 45], 39, 93.6, 0.03, 8, 0.5); pad([26], 56, 93.6, 0.03, 10, 0.5);
pad([53], 52, 93.6, 0.012, 8, 0.5); pad([56], 74, 93.6, 0.012, 12, 0.5); pad([63], 82, 93.6, 0.006, 9, 0.5);
[[44, 50, 5], [49, 53, 5], [54, 52, 4], [58.5, 50, 6], [65, 53, 3], [68, 55, 3], [71, 57, 5], [76.5, 58, 4], [80.5, 57, 4], [84.5, 53, 3.5], [88, 52, 4.6]]
  .forEach(([t, m, len]) => lay(reed(hz(m - 12), len, 0.8, 0.5), t, 0.085, -0.1, 0.45));
// the strike: nothing left but the weather. Then one reed, alone and slow: the lantern at the rail
air(102, 3.0, A, { gain: 0.034, pan: 0.2, bright: 0.85, wet: 0.5 });
// the answer: a lower reed takes the second half; then the two together
air(119.6, 2.8, B, { gain: 0.05, pan: -0.3, up: -12, bright: 0.9, wet: 0.45 });
air(125.2, 2.8, [[0, 69, 1], [1, 66, 1], [2, 64, 1], [3, 66, 3]], { gain: 0.034, pan: 0.2, bright: 0.85, wet: 0.5 });
pad([38, 45, 50], 112, 136, 0.03, 8, 6);
// morning: all of it, and home
air(134.6, 2.5, A, { gain: 0.05 }); air(144.6, 2.5, B, { gain: 0.054 });
air(134.6, 2.5, [[9, 61, 3]], { gain: 0.03, pan: -0.25 }); air(144.6, 2.5, [[3, 67, 2], [5, 69, 1], [6, 66, 1], [7, 62, 1], [8, 61, 1], [9, 57, 3]], { gain: 0.03, pan: -0.25 });
bass(134.6, 2.5, ['D', 'G', 'D', 'A', 'D', 'G', 'A', 'D'], 0.4);
pad([50, 57, 62, 66], 133, 161.5, 0.028, 5, 6);
lay(reed(hz(62), 5.2, 1, 0.4), 154.6, 0.1, 0.1, 0.5); lay(reed(hz(66), 5.2, 1, 0.4), 154.6, 0.07, -0.2, 0.5); lay(reed(hz(50), 5.2, 0.9, 0.4), 154.6, 0.085, 0, 0.5);
K(154.6, 38, 0.5, -0.1); K(154.68, 50, 0.4, 0.1); K(154.76, 57, 0.36, 0.2);
lay(bell(hz(74), 8, 0.8), 154.7, 0.14, 0.1, 0.7);

// ---- the place ---------------------------------------------------------------------------
const storm = (t) => key(t, [[0, 0], [40, 0.06], [50, 0.3], [58, 0.8], [74, 1], [96, 1], [102, 0.55], [124, 0.5], [131, 0.32], [134, 0.12], [140, 0.035], [DUR, 0.025]]);
{
  // the sea on the rock: a wash that comes and goes; in the gale it booms
  const s1 = [0, 0], s2 = [0, 0], b1 = [0, 0], b2 = [0, 0];
  for (let i = 0; i < N; i++) {
    const t = i / SR, st = storm(t), per = 7.5 - 2.5 * st, ph = t / per + 0.35 * Math.sin(t * 0.13), u = ph - Math.floor(ph);
    const wave = Math.pow(smooth(0, 0.3, u) * (1 - smooth(0.3, 1, u)), 1.4), wave2 = Math.pow(Math.max(0, Math.sin(TAU * (t / (per * 0.63) + 0.4))), 3);
    const g = (0.016 + 0.045 * st) * (0.25 + 0.75 * wave + 0.3 * wave2) * smooth(0, 2.5, t) * (1 - smooth(DUR - 3.5, DUR - 0.5, t));
    const fc = 420 + 500 * wave + 500 * st;
    L[i] += band(s1, fc, 0.8) * g + band(b1, 70, 1.4) * g * 3.5 * st * wave; R[i] += band(s2, fc * 1.12, 0.8) * g + band(b2, 62, 1.4) * g * 3.5 * st * wave2;
  }
  // the wind: a low body, and a whistle in the lantern's bars that goes up with the gusts
  const w1 = [0, 0], w2 = [0, 0], h1 = [0, 0], h2 = [0, 0];
  for (let i = 0; i < N; i++) {
    const t = i / SR, st = storm(t), gust = 0.55 + 0.45 * Math.sin(t * 0.41 + 2 * Math.sin(t * 0.17) + Math.sin(t * 1.3) * 0.5), env = (0.004 + 0.07 * st) * (0.45 + 0.55 * gust) * smooth(0, 3, t) * (1 - smooth(DUR - 3.5, DUR - 0.5, t));
    const fc = 240 + 160 * gust + 120 * st, fw = 520 + 520 * gust * st + 90 * Math.sin(t * 0.9);
    L[i] += band(w1, fc, 1.6) * env + band(h1, fw, 9) * env * 0.5 * st * gust; R[i] += band(w2, fc * 1.07, 1.6) * env + band(h2, fw * 1.19, 9) * env * 0.42 * st * gust;
  }
  // rain
  const rainAt = (t) => key(t, [[56.5, 0], [60, 0.7], [74, 1], [96, 1], [102, 0.55], [124, 0.5], [131, 0.3], [134.5, 0]]);
  let hl = 0, hr = 0, ll = 0, lr = 0;
  for (let i = Math.floor(56 * SR); i < Math.floor(135 * SR); i++) {
    const g = rainAt(i / SR) * 0.05; let w = rnd() * 2 - 1; ll += (w - ll) * 0.55; hl += (ll - hl) * 0.04; L[i] += (ll - hl) * g;
    w = rnd() * 2 - 1; lr += (w - lr) * 0.55; hr += (lr - hr) * 0.04; R[i] += (lr - hr) * g;
  }
  // thunder: after each flash, by how far off it was; the strike is on top of us
  [[61.6, 2.4, 0.1, 0.22, -0.5], [66.9, 1.7, 0.2, 0.26, 0.4], [71.6, 1.2, 0.3, 0.3, -0.2], [78.4, 1.5, 0.25, 0.28, 0.5], [84.6, 0.8, 0.45, 0.36, -0.3],
    [93.0, 0.02, 1.0, 0.9, 0], [97.6, 1.6, 0.25, 0.3, 0.4], [106.5, 2.6, 0.1, 0.2, -0.4], [118.0, 3.0, 0.05, 0.16, 0.3], [124.6, 3.6, 0.03, 0.12, -0.5], [130.2, 4.2, 0, 0.09, 0.2]]
    .forEach(([t, late, near, g, pan]) => lay(thunder(near, 6 + 5 * rnd() + 3 * near), t + late, g, pan, 0.5));
  // gulls: in the afternoon, and again when it is over
  const cry = (t, pan, g) => { let u = t; const f = 1250 + 500 * rnd(); for (let k = 0, n = 2 + Math.floor(rnd() * 4); k < n; k++) { const d = 0.28 + 0.25 * rnd(); lay(mew(f * (1 - 0.03 * k), d), u, g * (1 - 0.1 * k), pan, 0.6); u += d + 0.06 + 0.1 * rnd(); } };
  for (let t = 1.2; t < 21; t += 2.6 + 4.2 * rnd()) cry(t, rnd() * 1.8 - 0.9, 0.022 + 0.022 * rnd());
  for (let t = 136.5; t < 156; t += 2.4 + 4 * rnd()) cry(t, rnd() * 1.8 - 0.9, 0.022 + 0.022 * rnd());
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
const out = process.argv[2] || 'keeper-score.wav';
fs.writeFileSync(out, pcm);
console.log(`${out}: ${DUR} s, peak before scaling ${peak.toFixed(3)}`);
