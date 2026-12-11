/**
 * world-audio: the valley's sound, made in the browser with Web Audio. No files: every note and noise
 * is synthesised.
 *
 *   music   a slow lo-fi loop that follows the time of day: warm pads, an electric piano picking out the
 *           chords, a round bass, brushed drums and a little vinyl dust. Dawn is light, day bright, dusk
 *           warm, night drumless and low; rain mellows it.
 *   sound   the world: footsteps by what's underfoot (grass, gravel path, sand, shallows, snow), the jump and
 *           the landing, wind in gusts, rain and far thunder, water lapping near the lake; birdsong by day
 *           (a warbler's run, a blackbird's whistle, a two-note call), owls, crickets and frogs by night;
 *           ducks, deer and wings as the creatures make them. Each is panned and quietened by where it is.
 *
 *   const audio = createAudio();
 *   audio.setMusic(true); audio.setSound(true);         // from a click: browsers start sound only then
 *   audio.setScene({ time: 'dusk', weather: 'rain' });
 *   audio.update(dt, { listener: { x, z, yaw }, step: 'grass' | null, speed, jumped, landed, lake, wind });
 *   audio.call('quack', { x, z }); audio.thunder(delay);
 */
export function createAudio() {
  let ctx = null, master, musicBus, sfxBus, verb, noise, musicOn = false, soundOn = false;
  const scene = { time: 'dusk', weather: 'clear' };
  const L = { x: 0, z: 0, yaw: 0 };                         // the listener (the camera)
  const beds = {};
  let next = 0, step8 = 0, timer = null, mood = null, birdT = 2, owlT = 8, frogT = 3, cricketT = 0.5, dripT = 0;

  // ---- set-up -------------------------------------------------------------------------------
  function init() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.85;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.01;
    master.connect(comp); comp.connect(ctx.destination);
    musicBus = gainNode(0, master); sfxBus = gainNode(0, master);
    verb = ctx.createConvolver(); verb.buffer = impulse(3.2, 2.4); verb.connect(gainNode(0.5, master));
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // the beds: wind, rain, water, a little vinyl hiss under the music
    beds.wind = bed([['bandpass', 420, 0.5]], sfxBus);
    beds.gust = bed([['bandpass', 1300, 1.2]], sfxBus);
    beds.rain = bed([['highpass', 1100, 0.6], ['lowpass', 7500, 0.5]], sfxBus);
    beds.water = bed([['lowpass', 380, 0.8]], sfxBus);
    beds.hiss = bed([['lowpass', 2600, 0.4], ['highpass', 300, 0.5]], musicBus);
    return true;
  }
  function gainNode(v, to) { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
  function impulse(sec, decay) {
    const n = ctx.sampleRate * sec, b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** decay; }
    return b;
  }
  function bed(filters, to) {
    const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
    let node = s;
    for (const [type, f, q] of filters) { const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; node.connect(fl); node = fl; }
    const g = gainNode(0, to); node.connect(g); s.start(0, Math.random() * 2);
    return g;
  }
  const ramp = (param, v, sec = 0.4) => { param.cancelScheduledValues(ctx.currentTime); param.setTargetAtTime(v, ctx.currentTime, sec); };
  // where a sound is: pan by its bearing from the camera's look, quieter with distance
  function place(p) {
    if (!p) return { pan: 0, g: 1 };
    const dx = p.x - L.x, dz = p.z - L.z, d = Math.hypot(dx, dz) || 1;
    const fx = -Math.sin(L.yaw), fz = -Math.cos(L.yaw), rx = -fz, rz = fx;      // forward, and right of it
    return { pan: Math.max(-0.9, Math.min(0.9, (dx * rx + dz * rz) / d)), g: 1 / (1 + d / (p.near || 9)) };
  }
  function out(dest, pan, send = 0) {
    const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(dest);
    if (send > 0) { const s = gainNode(send, verb); p.connect(s); }
    return p;
  }

  // ---- voices ---------------------------------------------------------------------------------
  function burst({ t = ctx.currentTime, dur, type = 'bandpass', f, q = 1, g, attack = 0.003, dest = sfxBus, pan = 0, send = 0, rate = 1, f2 }) {
    const s = ctx.createBufferSource(); s.buffer = noise; s.playbackRate.value = rate;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const a = ctx.createGain(); a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(g, t + attack); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(a); a.connect(out(dest, pan, send));
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  function tone({ t = ctx.currentTime, type = 'sine', f, f2, dur, g, attack = 0.01, dest = sfxBus, pan = 0, send = 0, vib = 0, vibF = 6, filter }) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    if (vib) { const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = vibF; lg.gain.value = vib; lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t + dur + 0.05); }
    const a = ctx.createGain(); a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(g, t + attack); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (filter) { const fl = ctx.createBiquadFilter(); fl.type = filter[0]; fl.frequency.value = filter[1]; fl.Q.value = filter[2] ?? 1; o.connect(fl); node = fl; }
    node.connect(a); a.connect(out(dest, pan, send));
    o.start(t); o.stop(t + dur + 0.05);
  }
  const STEPS = {
    grass: (t, g, pan) => { burst({ t, dur: 0.13, f: 1700, q: 0.7, g: 0.16 * g, pan }); burst({ t, dur: 0.09, f: 320, q: 0.8, g: 0.12 * g, pan }); },
    path: (t, g, pan) => { for (let i = 0; i < 4; i++) burst({ t: t + i * 0.012 + Math.random() * 0.01, dur: 0.05, type: 'highpass', f: 2600 + Math.random() * 1500, q: 0.7, g: 0.09 * g, pan }); burst({ t, dur: 0.1, f: 800, g: 0.1 * g, pan }); },
    sand: (t, g, pan) => burst({ t, dur: 0.16, f: 650, q: 0.6, g: 0.17 * g, pan, attack: 0.02 }),
    water: (t, g, pan) => { burst({ t, dur: 0.28, f: 1100, f2: 500, q: 1.4, g: 0.2 * g, pan, attack: 0.01 }); burst({ t: t + 0.05, dur: 0.2, type: 'lowpass', f: 420, g: 0.12 * g, pan }); },
    snow: (t, g, pan) => { burst({ t, dur: 0.18, f: 2300, q: 2.5, g: 0.1 * g, pan, attack: 0.03 }); burst({ t, dur: 0.15, type: 'lowpass', f: 700, g: 0.14 * g, pan }); },
  };
  const BIRDS = {
    warbler(t, pan, g) {
      const n = 5 + (Math.random() * 6 | 0), base = 3200 + Math.random() * 1800;
      for (let i = 0; i < n; i++) {
        const f = base * (0.85 + 0.35 * Math.random()), tt = t + i * (0.055 + Math.random() * 0.03);
        tone({ t: tt, f, f2: f * (Math.random() < 0.5 ? 1.35 : 0.72), dur: 0.05 + Math.random() * 0.03, g: 0.05 * g, pan, send: 0.3, attack: 0.004 });
      }
    },
    blackbird(t, pan, g) {
      const n = 3 + (Math.random() * 3 | 0); let tt = t;
      for (let i = 0; i < n; i++) {
        const f = 1500 + Math.random() * 1400, d = 0.12 + Math.random() * 0.18;
        tone({ t: tt, f, f2: f * (0.8 + Math.random() * 0.5), dur: d, g: 0.06 * g, pan, send: 0.45, vib: 25, vibF: 18 });
        tone({ t: tt, f: f * 2, dur: d * 0.8, g: 0.012 * g, pan, send: 0.4 });
        tt += d + 0.03 + Math.random() * 0.08;
      }
    },
    twonote(t, pan, g) {
      tone({ t, f: 3900, f2: 3800, dur: 0.22, g: 0.05 * g, pan, send: 0.4 });
      tone({ t: t + 0.3, f: 3300, f2: 3250, dur: 0.28, g: 0.045 * g, pan, send: 0.4 });
    },
  };
  function owl(t, pan, g) {
    for (const [dt, f, d] of [[0, 410, 0.35], [0.55, 380, 0.18], [0.8, 392, 0.55]]) tone({ t: t + dt, f, f2: f * 0.94, dur: d, g: 0.09 * g, pan, send: 0.7, attack: 0.06, vib: 4, vibF: 7 });
  }
  function cricket(t, pan, g) { for (let i = 0; i < 3; i++) tone({ t: t + i * 0.035, f: 4600, dur: 0.018, g: 0.02 * g, pan, attack: 0.002 }); }
  function frog(t, pan, g) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(130, t); o.frequency.linearRampToValueAtTime(105, t + 0.3);
    const fl = ctx.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = 650; fl.Q.value = 4;
    const am = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 28; lg.gain.value = 0.5; am.gain.value = 0.5; lfo.connect(lg); lg.connect(am.gain);
    const a = ctx.createGain(); a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(0.12 * g, t + 0.03); a.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    o.connect(fl); fl.connect(am); am.connect(a); a.connect(out(sfxBus, pan, 0.3));
    o.start(t); lfo.start(t); o.stop(t + 0.35); lfo.stop(t + 0.35);
  }
  function quack(t, pan, g) {
    for (let i = 0, n = 1 + (Math.random() * 3 | 0); i < n; i++)
      tone({ t: t + i * 0.22, type: 'sawtooth', f: 290, f2: 220, dur: 0.16, g: 0.07 * g, pan, send: 0.25, filter: ['bandpass', 1150, 3], attack: 0.008 });
  }
  function hoof(t, pan, g) { tone({ t, f: 110, f2: 60, dur: 0.09, g: 0.12 * g, pan }); burst({ t, dur: 0.05, f: 900, g: 0.05 * g, pan }); }
  function flap(t, pan, g) { for (let i = 0; i < 4; i++) burst({ t: t + i * 0.07, dur: 0.06, f: 700, q: 0.6, g: 0.08 * g, pan, attack: 0.01 }); }
  function caw(t, pan, g) { for (let i = 0; i < 2; i++) tone({ t: t + i * 0.32, type: 'sawtooth', f: 520, f2: 430, dur: 0.22, g: 0.05 * g, pan, send: 0.5, filter: ['bandpass', 1400, 2] }); }
  const CALLS = { quack, hoof, flap, caw, owl, frog, ...BIRDS };

  // ---- music ------------------------------------------------------------------------------------
  // midi chords, a bar each; the moods differ in key, tempo, brightness and how much drum there is
  const MOODS = {
    dawn: { bpm: 70, drums: 0.45, bright: 1800, chords: [[62, 66, 69, 73], [59, 62, 66, 69], [55, 59, 62, 66], [57, 61, 64, 69]], scale: [62, 64, 66, 69, 71, 74, 76, 78] },
    day: { bpm: 80, drums: 1, bright: 2400, chords: [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]], scale: [60, 62, 65, 67, 69, 72, 74, 77] },
    dusk: { bpm: 72, drums: 0.8, bright: 1500, chords: [[51, 55, 58, 62], [48, 51, 55, 58], [44, 48, 51, 55], [46, 50, 53, 57]], scale: [63, 65, 67, 70, 72, 75, 77, 79] },
    night: { bpm: 62, drums: 0, bright: 900, chords: [[45, 52, 55, 59], [41, 48, 52, 57], [38, 45, 48, 53], [40, 47, 50, 56]], scale: [57, 60, 62, 64, 67, 69, 72, 74] },
  };
  const hz = (m) => 440 * 2 ** ((m - 69) / 12);
  function pad(notes, t, dur, bright) {
    for (const m of notes) for (const det of [-7, 7]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det;
      const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = bright * 0.5; fl.Q.value = 0.4;
      const a = ctx.createGain(); a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(0.018, t + 1.2); a.gain.setValueAtTime(0.018, t + dur - 0.2); a.gain.linearRampToValueAtTime(0.0001, t + dur + 1.4);
      o.connect(fl); fl.connect(a); a.connect(out(musicBus, det > 0 ? 0.25 : -0.25, 0.5));
      o.start(t); o.stop(t + dur + 1.5);
    }
  }
  function keys(m, t, g, bright) {                          // an electric piano: a sine with a decaying bell partial
    const f = hz(m), o = ctx.createOscillator(), mo = ctx.createOscillator(), mg = ctx.createGain();
    o.frequency.value = f; mo.frequency.value = f * 2; mg.gain.setValueAtTime(f * 1.6, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 0.9);
    mo.connect(mg); mg.connect(o.frequency);
    const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = bright * 1.6;
    const a = ctx.createGain(); a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(g, t + 0.006); a.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    o.connect(fl); fl.connect(a); a.connect(out(musicBus, (Math.random() - 0.5) * 0.5, 0.35));
    o.start(t); mo.start(t); o.stop(t + 1.7); mo.stop(t + 1.7);
  }
  function bass(m, t, d) { tone({ t, type: 'triangle', f: hz(m - 12), dur: d, g: 0.11, dest: musicBus, attack: 0.02, filter: ['lowpass', 400, 0.7] }); }
  function kick(t, g) { tone({ t, f: 120, f2: 42, dur: 0.32, g: 0.32 * g, dest: musicBus, attack: 0.003 }); }
  function snare(t, g) { burst({ t, dur: 0.16, f: 1900, q: 0.7, g: 0.07 * g, dest: musicBus, send: 0.2 }); tone({ t, f: 190, f2: 150, dur: 0.1, g: 0.04 * g, dest: musicBus }); }
  function hat(t, g) { burst({ t, dur: 0.035 + Math.random() * 0.02, type: 'highpass', f: 7500, q: 0.5, g: 0.028 * g, dest: musicBus }); }
  function crackle(t) { burst({ t, dur: 0.008, type: 'highpass', f: 3000, g: 0.025 * Math.random(), dest: musicBus }); }

  function schedule() {
    if (!ctx || !musicOn) return;
    const wet = scene.weather === 'rain' || scene.weather === 'fog' || scene.weather === 'snow';
    if (next < ctx.currentTime - 0.05) next = ctx.currentTime + 0.05;     // fell behind (a busy or hidden tab): pick up from now
    while (next < ctx.currentTime + 1.2) {                               // well ahead, so a throttled timer doesn't stall it
      if (!mood || step8 % 32 === 0) mood = MOODS[scene.time] || MOODS.dusk;       // a new mood starts with its phrase
      const M = mood, s = 60 / M.bpm / 2, bar = (step8 >> 3) % M.chords.length, i = step8 % 8;
      const ch = M.chords[bar], t = next + (i % 2 ? s * 0.16 : 0);                 // swung eighths
      const bright = M.bright * (wet ? 0.6 : 1), drums = M.drums * (wet ? 0.6 : 1);
      if (i === 0) { pad(ch, t, s * 8, bright); bass(ch[0], t, s * 3); }
      if (i === 5 && Math.random() < 0.6) bass(ch[Math.random() < 0.5 ? 0 : 2], t, s * 2);
      if (Math.random() < (i % 2 ? 0.35 : 0.6)) keys(ch[(Math.random() * 4) | 0] + (Math.random() < 0.3 ? 12 : 0), t, 0.05 + Math.random() * 0.03, bright);
      if (step8 % 32 >= 16 && Math.random() < 0.22) keys(M.scale[(Math.random() * M.scale.length) | 0] + 12, t, 0.035, bright);   // a little tune, the second half of the phrase
      if (drums > 0) {
        if (i === 0 || (i === 5 && Math.random() < 0.5)) kick(t, drums);
        if (i === 4) snare(t, drums);
        if (Math.random() < 0.85) hat(t, drums * (i % 2 ? 0.6 : 1));
      }
      if (Math.random() < 0.3) crackle(next + Math.random() * s);
      next += s; step8++;
    }
  }

  // ---- the world each frame -----------------------------------------------------------------------
  let gust = 0, gustT = 0, lap = 0;
  function update(dt, w = {}) {
    if (!ctx || !soundOn) return;
    Object.assign(L, w.listener || {});
    const t = ctx.currentTime, wx = scene.weather, night = scene.time === 'night';
    // wind in gusts; rain; the lake
    gustT -= dt; if (gustT < 0) { gust = Math.random(); gustT = 2 + Math.random() * 5; }
    const wind = (w.wind ?? 0.4) * (wx === 'rain' ? 1.4 : wx === 'fog' ? 0.4 : 1);
    ramp(beds.wind.gain, 0.05 + 0.1 * wind * (0.5 + gust), 1.2);
    ramp(beds.gust.gain, 0.025 * wind * gust * gust, 0.8);
    ramp(beds.rain.gain, wx === 'rain' ? 0.22 : 0, 1.5);
    lap += dt;
    const lake = w.lake ?? 99;
    ramp(beds.water.gain, Math.max(0, 1 - lake / 25) * (0.08 + 0.05 * Math.sin(lap * 1.3) + 0.03 * Math.sin(lap * 0.47)), 0.3);
    // underfoot
    if (w.step && STEPS[w.step]) STEPS[w.step](t, Math.min(1.3, 0.5 + (w.speed || 0) / 4), 0);
    if (w.jumped) burst({ t, dur: 0.25, f: 500, f2: 1400, q: 0.7, g: 0.06 });
    if (w.landed) { tone({ t, f: 95, f2: 45, dur: 0.18, g: 0.22 }); (STEPS[w.surface] || STEPS.grass)(t, 1.2, 0); }
    if (wx === 'rain' && (dripT -= dt) < 0) { dripT = 0.05 + Math.random() * 0.2; burst({ t, dur: 0.03, f: 2500 + Math.random() * 3000, q: 4, g: 0.03 * Math.random(), pan: Math.random() * 1.6 - 0.8 }); }
    // the unseen: birds in the woods by day, owls, crickets and frogs at night
    const away = () => { const a = Math.random() * 6.283, d = 14 + Math.random() * 30; return { x: L.x + Math.cos(a) * d, z: L.z + Math.sin(a) * d, near: 14 }; };
    const birdRate = night ? 0 : { dawn: 1.6, day: 0.8, dusk: 0.45 }[scene.time] * (wx === 'clear' ? 1 : wx === 'cloudy' ? 0.6 : 0.15);
    if (birdRate > 0 && (birdT -= dt * birdRate) < 0) {
      birdT = 1.5 + Math.random() * 3.5;
      const k = Object.keys(BIRDS)[(Math.random() * 3) | 0], p = place(away());
      BIRDS[k](t, p.pan, p.g * 1.4);
    }
    if (night && wx !== 'rain' && wx !== 'snow') {
      if ((cricketT -= dt) < 0) { cricketT = 0.12 + Math.random() * 0.35; const p = place(away()); cricket(t, p.pan, 0.6 + 0.8 * p.g); }
      if ((owlT -= dt) < 0) { owlT = 14 + Math.random() * 20; const p = place(away()); owl(t, p.pan, p.g * 1.6); }
    }
    if ((night || scene.time === 'dusk') && lake < 45 && (frogT -= dt) < 0) { frogT = 0.4 + Math.random() * 2.5; const p = place({ x: w.lakeX ?? L.x, z: w.lakeZ ?? L.z, near: 12 }); frog(t, p.pan + (Math.random() - 0.5) * 0.6, p.g); }
  }

  return {
    get on() { return { music: musicOn, sound: soundOn }; },
    setMusic(on) {
      if (!init()) return false;
      ctx.resume?.();
      musicOn = on; ramp(musicBus.gain, on ? 0.55 : 0, 0.6); ramp(beds.hiss.gain, on ? 0.012 : 0, 0.6);
      if (on) { next = Math.max(next, ctx.currentTime + 0.1); if (!timer) timer = setInterval(schedule, 120); }
      else if (timer) { clearInterval(timer); timer = null; }
      return true;
    },
    setSound(on) { if (!init()) return false; ctx.resume?.(); soundOn = on; ramp(sfxBus.gain, on ? 1 : 0, 0.4); if (!on) for (const k of ['wind', 'gust', 'rain', 'water']) ramp(beds[k].gain, 0, 0.3); return true; },
    setScene(s) { Object.assign(scene, s); },
    update,
    /** A creature's call where it is: quack hoof flap caw owl frog warbler blackbird twonote. */
    call(kind, pos) { if (!ctx || !soundOn || !CALLS[kind]) return; const p = place(pos); if (p.g > 0.03) CALLS[kind](ctx.currentTime, p.pan, p.g); },
    /** Thunder, far off, after `delay` seconds (the light comes first). */
    thunder(delay = 2) {
      if (!ctx || !soundOn) return;
      const t = ctx.currentTime + delay;
      burst({ t, dur: 3.5, type: 'lowpass', f: 160, f2: 60, q: 0.7, g: 0.5, attack: 0.15, send: 0.6, rate: 0.5 });
      burst({ t: t + 0.05, dur: 1.2, type: 'lowpass', f: 600, f2: 120, g: 0.18, attack: 0.02, rate: 0.7 });
    },
  };
}
