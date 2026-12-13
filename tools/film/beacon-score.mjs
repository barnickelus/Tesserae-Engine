// beacon-score.mjs: the sound under the narration of "Why the Internet Is Still a Signal Fire"
// (examples/brushwork-beacon.html), synthesised.
//   node tools/film/beacon-score.mjs out.wav
// It is a bed for a voice, so it is sparse: a held chord for each place, a few plucked notes, and the lights
// themselves made audible. Each beacon is a bell a step higher than the last; the torches are plucked as they
// rise; the towers creak; the mirror, the lighthouse and the ship's lamp sound their own flashes; Bell's beam
// is a wavering note that a cloud cuts off; the wire is a key clicking in the rain; the glass rings when it is
// made pure; the cable and the chip are notes on a grid, on or off; and the drawing is charcoal and one reed.
// The times are the film's (SHOTS in the page): the cable 0, a fire on a hill 18.5 (lit 24.5), the watchman 33
// (fires 45.9, 53.2, 55.8, 57.9, 60.3), the torches 85.5, the towers 125.7, the mirror 155.8, the name 175.8,
// the photophone 192.3 (cloud 211.6), the wire 214.6, the glass 233.9 (pure from 255.6), the sea floor 262.2,
// the mask 289.3 (flashes every 3 s from 290.2), the chip 302.7, the drawing 318.8, the sun 335; the picture
// ends at 350 and is held to 357.
import fs from 'node:fs';
const SR = 48000, DUR = 357, N = SR * DUR;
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


/** The page's own Morse: the times, in seconds, at which each flash starts, and how long it lasts. */
function morse(pat, unit, t0, t1) {
  const iv = []; let x = 0;
  for (const ch of pat) { if (ch === ' ') { x += 2 * unit; continue; } const len = (ch === '-' ? 3 : 1) * unit; iv.push([x, len]); x += len + unit; }
  const total = x + 7 * unit, out = [];
  for (let base = t0; base < t1; base += total) for (const [a, len] of iv) if (base + a + len < t1) out.push([base + a, len]);
  return out;
}
const noise = (len, f0, f1, q, shape) => { const n = Math.floor(len * SR), out = new Float32Array(n), s = [0, 0]; for (let i = 0; i < n; i++) { const u = i / n; out[i] = band(s, f0 + (f1 - f0) * u, q) * shape(u); } return out; };
const P1 = [[0, 62, 2], [2, 65, 1], [3, 69, 1], [4, 67, 2], [6, 64, 2], [8, 65, 1], [9, 67, 1], [10, 69, 2], [12, 74, 3.4]];   // the tune

// ---- the cable: a deep chord, and notes on a grid, there or not -------------------------------------------
const grid = (t0, t1, step, p, g, scale = [69, 72, 74, 76, 79, 81, 84, 86]) => {
  for (let t = t0; t < t1; t += step) if (rnd() < p) K(t, scale[Math.floor(rnd() * scale.length)], g * smooth(t0, t0 + 2.5, t) * (1 - smooth(t1 - 2.5, t1, t)) * (0.7 + 0.6 * rnd()), rnd() * 1.6 - 0.8, 1.4);
};
pad([38, 45], 0, 19.5, 0.028, 2.5, 3); pad([57, 62], 3, 19.5, 0.011, 4, 3);
grid(1.5, 18.4, 0.2, 0.42, 0.13);
[[1.2, 38], [8.2, 33], [14.8, 38]].forEach(([t, m]) => K(t, m, 0.5, -0.1, 6));

// ---- night: each fire a bell a step higher, and its burning ------------------------------------------
const FIRES = [[24.5, 62, -0.2], [45.9, 62, 0.25], [53.2, 65, 0.15], [55.8, 69, 0.05], [57.9, 72, -0.1], [60.3, 74, -0.3]];
FIRES.forEach(([t, m, pan], k) => { lay(bell(hz(m), 8, 0.75), t + 0.1, k ? 0.15 : 0.19, pan, 0.7); K(t + 0.1, m - 24, 0.55, pan * 0.5); });
pad([38, 45], 23.5, 86, 0.026, 4, 4); pad([53], 33, 86, 0.011, 5, 4);
// the title: the tune's first notes, plucked
[[26.9, 62], [27.9, 65], [28.9, 69], [29.9, 74, 0.5]].forEach(([t, m, v = 0.4]) => K(t, m, v, 0.15));
[[26.9, 38], [29.9, 38]].forEach(([t, m]) => K(t, m, 0.5, -0.2, 6));
[[63.5, 62, 0.3], [66.5, 57, 0.3], [69.5, 65, 0.3], [72.5, 64, 0.3], [76, 62, 0.3], [79, 57, 0.3], [82.6, 50, 0.45]].forEach(([t, m, v]) => K(t, m, v, 0.1, 5));
{
  // fire: a low breath and crackle, more of it as more are lit (and, smaller, the torches on the wall)
  const lit = (t) => t < 33 ? smooth(24.5, 26, t) * 1.6 * (1 - smooth(32, 33, t)) : t < 85.5 ? FIRES.slice(1).reduce((a, [ft]) => a + smooth(ft, ft + 1.5, t), 0) * (1 - 0.5 * smooth(83.5, 85.5, t)) : 1.3 * (1 - smooth(123.7, 125.7, t));
  const s = [0, 0], s2 = [0, 0]; let pop = 0, popF = 0;
  for (let i = Math.floor(24.4 * SR); i < Math.floor(125.7 * SR); i++) {
    const t = i / SR, k = lit(t); if (k <= 0) continue;
    const g = 0.0035 + 0.0034 * k;
    if (rnd() < (1.5 + 2.2 * k) / SR) { pop = 0.6 + rnd(); popF = 0.9993 - 0.0006 * rnd(); }
    pop *= popF;
    const v = (band(s, 300 + 120 * Math.sin(t * 3.1), 1.2) * g * (0.7 + 0.3 * Math.sin(t * 7.3)) + (rnd() * 2 - 1) * pop * g * 1.6) * Math.min(1, k * 4);
    L[i] += v * (1 + 0.3 * Math.sin(t * 0.9)); R[i] += (v + band(s2, 420, 1.2) * g * 0.4 * Math.min(1, k * 4)) * (1 - 0.3 * Math.sin(t * 0.9));
  }
}

// ---- the torches: a note for the left hand's count, a note for the right's --------------------------------
pad([45, 52], 85.5, 126.5, 0.024, 3, 3); pad([57, 64], 92, 126.5, 0.01, 4, 3);
{
  const row = [57, 60, 62, 64, 67], col = [69, 72, 74, 76, 79];
  K(99.3, row[1], 0.55, -0.5); K(100.6, col[3], 0.55, 0.5);                     // two on the left; four on the right
  const r2 = mulberry32(7);
  for (let t = 104.9; t < 124; t += 2.0) { K(t + 0.15, row[Math.floor(r2() * 5)], 0.36, -0.5, 3); K(t + 0.5, col[Math.floor(r2() * 5)], 0.36, 0.5, 3); }
  [[86.5, 45], [92.6, 45], [104.3, 41], [109.9, 43], [116, 45]].forEach(([t, m]) => K(t, m - 12 < 33 ? m : m - 12, 0.45, -0.1, 6));
}

// ---- the towers: daylight, the arms creaking round, the tune on one reed ------------------------------
pad([50, 57, 62], 125.2, 156.5, 0.02, 2.5, 3);
tune(127.2, 1.0, P1, { gain: 0.06, pan: 0.15 });
tune(141.2, 1.0, P1.slice(0, 8), { gain: 0.05, pan: 0.15 });
[[127.2, 38], [131.2, 43], [135.2, 41], [139.2, 38], [141.2, 38], [145.2, 43], [149.2, 41], [152.6, 38]].forEach(([t, m]) => K(t, m, 0.4, -0.15, 6));
for (let n = 1; ; n++) { const t = 125.7 + 2.6 * n - 1; if (t > 154.5) break;
  [[t, 0.3], [t + 1.3, -0.3]].forEach(([tt, pan], j) => { lay(noise(0.7, 380, 620, 7, (u) => Math.sin(Math.PI * u) * (0.6 + 0.4 * Math.sin(u * 50))), tt, j ? 0.012 : 0.02, pan, 0.2); lay(tick(900, 0.05), tt + 0.72, j ? 0.02 : 0.035, pan, 0.25); }); }

// ---- the mirror: every flash a high note; the far peak answers lower --------------------------------
pad([45, 52, 61], 155.8, 176.5, 0.018, 2.5, 3);
[[156.7, 45], [164.3, 40], [170.3, 45]].forEach(([t, m]) => K(t, m, 0.42, -0.1, 6));
[...morse('.-.. .. --. .... -', 0.21, 156.8, 165.3), ...morse('.-.. .. --. .... -', 0.21, 170.2, 175.6)].forEach(([t, len]) => lay(glass(hz(88), len * 0.9, 0.15), t, 0.03, -0.3, 0.5));
morse('--- -.-', 0.21, 166.2, 169.7).forEach(([t, len]) => lay(glass(hz(81), len * 0.9, 0.15), t, 0.02, 0.45, 0.7));

// ---- the name: the lighthouse sounds its rhythm, and the ship's lamp chatters --------------------------
pad([38, 45, 53], 175.8, 193, 0.024, 2.5, 3);
for (let c = 176.2; c < 191.5; c += 6) { lay(glass(hz(76), 0.42), c + 0.15, 0.06, 0.35, 0.6); lay(glass(hz(76), 0.42), c + 1.3, 0.06, 0.35, 0.6); lay(glass(hz(81), 1.25), c + 3.0, 0.063, 0.35, 0.65); }
morse('-.-. --.- -.. .', 0.19, 185.2, 192.1).forEach(([t, len]) => { lay(tick(2100, 0.03), t, 0.03, -0.25, 0.2); lay(glass(hz(69), len * 0.85, 0.4), t, 0.022, -0.25, 0.4); });
[[176.7, 38], [182.7, 41], [188.7, 43]].forEach(([t, m]) => K(t, m, 0.45, -0.1, 6));

// ---- the photophone: a voice on a beam of light, until the cloud --------------------------------------
pad([43, 50, 59], 192.3, 213, 0.02, 2.5, 1.6); pad([62, 66], 196, 212.4, 0.009, 3, 1);
[[193.2, 43], [197.2, 50], [199.2, 55, 0.3], [202.5, 47], [206.5, 52, 0.3], [208.5, 43]].forEach(([t, m, v = 0.42]) => K(t, m, v, -0.1, 6));
{
  // the beam: a tone that wavers like speech, cut off as the cloud comes over
  const p = rnd() * TAU; let ph = 0;
  for (let i = Math.floor(196.5 * SR); i < Math.floor(212.4 * SR); i++) {
    const t = i / SR, syll = 0.5 + 0.5 * Math.sin(TAU * 2.7 * t + 2 * Math.sin(t * 1.3)), f = hz(74) * (1 + 0.035 * Math.sin(TAU * 0.9 * t) + 0.02 * Math.sin(TAU * 5.3 * t + p));
    ph += TAU * f / SR;
    const e = smooth(196.5, 199, t) * (1 - smooth(211.5, 212.3, t)) * (0.35 + 0.65 * syll) * 0.016, v = (Math.sin(ph) + 0.3 * Math.sin(2 * ph) + 0.12 * Math.sin(3 * ph)) * e;
    L[i] += v * 0.8; R[i] += v; WL[i] += v * 0.4; WR[i] += v * 0.5;
  }
}
K(212.6, 31, 0.6, 0, 6);

// ---- the wire: rain, a low chord, and a key clicking --------------------------------------------
pad([38, 45, 53], 213.6, 235, 0.026, 2.5, 3);
{
  const s1 = [0, 0], s2 = [0, 0];
  for (let i = Math.floor(213.8 * SR); i < Math.floor(234.6 * SR); i++) {
    const t = i / SR, g = 0.011 * smooth(213.8, 216, t) * (1 - smooth(232, 234.6, t)) * (0.8 + 0.2 * Math.sin(t * 0.7));
    L[i] += band(s1, 3400, 0.7) * g; R[i] += band(s2, 4100, 0.7) * g;
  }
  morse('.-- .. .-. .', 0.085, 219.5, 232.5).forEach(([t, len]) => { lay(tick(2600, 0.018), t, 0.028, 0.3, 0.15); lay(tick(1900, 0.018), t + len, 0.02, 0.3, 0.15); });
  [[215.5, 38], [221.5, 36], [226.8, 34], [230.8, 33]].forEach(([t, m]) => K(t, m, 0.5, -0.1, 6));
}

// ---- the glass: near silence; then the light runs, and the strand rings -----------------------------
pad([45, 57], 234, 263, 0.016, 3, 3);
[[234.9, 45], [240.9, 52, 0.3], [244.6, 41], [250.6, 48, 0.3]].forEach(([t, m, v = 0.42]) => K(t, m, v, -0.1, 6));
[[245.5, 81], [248, 81], [250.5, 81], [253, 81]].forEach(([t, m], k) => lay(glass(hz(m), 0.5, 0.1), t, 0.03 * (1 - 0.2 * k), -0.5, 0.6));   // the light, dying a little way in
[69, 73, 76, 81, 85, 88].forEach((m, k) => lay(glass(hz(m), 5.5 - 0.3 * k, 0.2), 255.7 + 0.42 * k, 0.03, -0.6 + 0.24 * k, 0.8));
lay(bell(hz(69), 7, 0.7), 258.3, 0.07, 0.3, 0.8); K(255.7, 33, 0.55, -0.1, 6);

// ---- the sea floor: the deep chord, and the grid, faster ----------------------------------------
pad([38, 45], 261.8, 290, 0.03, 2.5, 3); pad([57, 62, 66], 266, 290, 0.01, 4, 3);
grid(263, 289, 0.2, 0.36, 0.11); grid(277, 289, 0.1, 0.3, 0.07, [81, 84, 86, 88, 91, 93]);
[[262.3, 38], [267.3, 33], [272.3, 35], [277, 38], [282.4, 38]].forEach(([t, m]) => K(t, m, 0.5, -0.1, 6));
K(282.45, 74, 0.5, 0.4, 2); lay(tick(1200, 0.04), 283.5, 0.04, -0.4, 0.2);     // light on for one; light off for zero
lay(bell(hz(62), 8, 0.75), 285.5, 0.13, -0.2, 0.7); K(285.5, 38, 0.55, -0.1);   // the watchman's signal

// ---- the mask and the chip: a hum, a clock, a chord for each flash; then on, or off ---------------------
{
  for (let i = Math.floor(289 * SR); i < Math.floor(319.2 * SR); i++) {
    const t = i / SR, e = smooth(289, 291, t) * (1 - smooth(317, 319.2, t)) * 0.01 * (t < 302.7 ? 1 : 0.6);
    const v = Math.sin(TAU * 55 * t) + 0.45 * Math.sin(TAU * 110 * t + 0.4) + 0.2 * Math.sin(TAU * 165 * t + 1.1);
    L[i] += v * e; R[i] += v * e * 0.94;
  }
  for (let t = 289.7; t < 318.4; t += 0.5) lay(tick(1300 + (Math.round(t * 2) % 4 === 0 ? 500 : 0), 0.045), t, 0.026 * smooth(289.7, 291.5, t) * (1 - smooth(316, 318.4, t)) * (Math.round(t * 2) % 4 === 0 ? 1.3 : 0.8), 0.3 * Math.sin(t * 3), 0.25);
}
[290.2, 293.2, 296.2, 299.2, 302.2].forEach((t, k) => {
  const ch = [[69, 76, 81], [69, 76, 83], [71, 76, 84], [72, 79, 84], [74, 81, 86]][k];
  ch.forEach((m, j) => lay(glass(hz(m), 1.55, 0.5), t + 0.02 * j, 0.04, [-0.4, 0, 0.4][j], 0.7));
  lay(tick(700, 0.07), t, 0.05, 0, 0.3); K(t, [33, 33, 36, 38, 38][k], 0.5, -0.1, 3);
  if (k < 4) lay(noise(1.0, 500, 500, 5, (u) => Math.sin(Math.PI * u) * 0.5), t + 1.9, 0.022, 0.2, 0.3);
});
pad([33, 45], 289.3, 319.2, 0.02, 3, 2.5); pad([57, 64], 302.5, 319.2, 0.012, 3, 2.5);
grid(303.2, 317.8, 0.25, 0.44, 0.17);
[[303.2, 45], [307.2, 45], [311.2, 48], [315.2, 43]].forEach(([t, m]) => K(t, m, 0.45, -0.15, 3));

// ---- the drawing: charcoal, the tune; then into the sun ------------------------------------------
{
  const stroke = (t, len, g, pan) => { const f0 = 1800 + 2600 * rnd(); lay(noise(len, f0 * 0.8, f0 * 1.3, 1.1, (u) => Math.pow(Math.sin(Math.PI * Math.pow(u, 0.6)), 1.5) * (0.7 + 0.3 * Math.sin(u * 60 + f0))), t, g, pan, 0.12); };
  for (let t = 320; t < 330.5; t += 0.16 + 0.42 * rnd()) stroke(t, 0.16 + 0.34 * rnd(), 0.034 * (0.5 + rnd()) * (1 - 0.6 * smooth(327, 330.5, t)), rnd() * 1.4 - 0.7);
  for (let t = 331; t < 335; t += 0.9 + 1.6 * rnd()) stroke(t, 0.2 + 0.3 * rnd(), 0.016, rnd() * 1.4 - 0.7);
}
pad([50, 57, 62], 318.6, 350, 0.02, 3, 6); pad([69, 76], 338, 354, 0.011, 5, 5);
tune(320.2, 1.0, P1.slice(0, 8), { gain: 0.05, pan: 0.1 });
tune(335.2, 1.0, [[0, 62, 2], [2, 65, 1], [3, 69, 1], [4, 67, 2], [6, 69, 2], [8, 72, 1], [9, 74, 3], [12, 76, 2], [14, 81, 5]], { gain: 0.05, pan: 0.1, bright: 0.8, wet: 0.6 });
[[320.2, 38], [324.2, 43], [328.2, 41], [332.2, 38], [335.2, 38], [339.2, 43], [343.2, 45], [347.2, 38]].forEach(([t, m]) => K(t, m, 0.42, -0.15, 6));
lay(glass(hz(81), 9, 0.12), 345.5, 0.04, 0, 0.8); lay(glass(hz(93), 7.5, 0.05), 346.8, 0.012, 0.2, 0.8);
lay(bell(hz(62), 8, 0.6), 350.6, 0.11, 0, 0.7); K(350.6, 38, 0.5, 0, 6);

// ---- the place: the sea under the coast --------------------------------------------------------------
{
  const sea = (t) => key(t, [[0, 0], [18, 0], [19.5, 0.7], [83, 0.7], [85.5, 0], [175, 0], [176.5, 0.7], [190.5, 0.7], [192.5, 0], [318.5, 0], [320, 0.22], [344, 0.18], [350, 0]]);
  const s1 = [0, 0], s2 = [0, 0];
  for (let i = 0; i < N; i++) {
    const t = i / SR, k = sea(t); if (k <= 0) continue;
    const per = 7.2, ph = t / per + 0.35 * Math.sin(t * 0.13), u = ph - Math.floor(ph), wave = Math.pow(smooth(0, 0.3, u) * (1 - smooth(0.3, 1, u)), 1.4), wave2 = Math.pow(Math.max(0, Math.sin(TAU * (t / (per * 0.63) + 0.4))), 3);
    const g = 0.02 * k * (0.25 + 0.75 * wave + 0.3 * wave2), fc = 420 + 500 * wave;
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
const out = process.argv[2] || 'beacon-score.wav';
fs.writeFileSync(out, pcm);
console.log(`${out}: ${DUR} s, peak before scaling ${peak.toFixed(3)}`);
