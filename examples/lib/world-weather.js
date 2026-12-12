/**
 * world-weather: the valley's time of day and weather, and how each is painted.
 *
 *   time     dawn · day · dusk · night        the sun (the moon at night), the sky's colours, the haze,
 *                                             the light's colour, the exposure, the lantern
 *   weather  clear · cloudy · rain · fog · snow
 *                                             cloud cover, how much of the sun gets through, the air
 *                                             (visibility, humidity: brush-kit's air stipple), fog,
 *                                             falling rain or snow, the ground wet or lying under snow
 *
 * The picture changes (sky, light, materials), and the brush marks, which take their colour from the
 * picture, follow. What falls is drawn after the marks, as particles, like the air: rain as thin slanting
 * streaks, snow as soft flakes, each in three depths, hidden behind whatever is nearer than its depth.
 * The stars are points of that kind too, only where the sky is clear and dark. Rain brings lightning.
 * A change eases over a couple of seconds.
 *
 *   const wx = createWeather(THREE, { renderer, scene, camera, brush, sun, hemi, lantern, sunDir, materials });
 *   const sky = new THREE.Mesh(new THREE.SphereGeometry(480, 48, 24), wx.skyMat);   // the sky's material is the weather's
 *   wx.set({ time: 'night', weather: 'snow' });     // or ({ ... }, true) at once
 *   wx.update(dt);                                  // each frame, after the camera has moved
 *   wx.onFlash = (delay) => …                       // lightning: thunder follows after `delay` seconds
 */
export const TIMES = {
  dawn: {
    sun: [0.82, 0.2, 0.42], sunCol: [1.0, 0.66, 0.52], sunI: 2.6, hemiSky: [0.45, 0.5, 0.72], hemiGround: [0.15, 0.11, 0.1], hemiI: 0.65,
    zen: [0.16, 0.24, 0.52], hor: [1.0, 0.68, 0.58], glow: [1.0, 0.55, 0.45], overcast: [0.5, 0.46, 0.5], cloudLit: [1.0, 0.76, 0.7], cloudShade: [0.52, 0.44, 0.54],
    haze: [0.72, 0.6, 0.6], exposure: 1.0, lantern: 2.5, stars: 0, moon: 0, env: 0.5, light: 0.7, vis: 0.75, hum: 0.5, amount: 0.8,
  },
  day: {
    sun: [-0.35, 0.85, -0.4], sunCol: [1.0, 0.95, 0.86], sunI: 3.4, hemiSky: [0.52, 0.66, 0.95], hemiGround: [0.2, 0.17, 0.1], hemiI: 0.9,
    zen: [0.1, 0.28, 0.72], hor: [0.62, 0.74, 0.88], glow: [1.0, 0.95, 0.85], overcast: [0.62, 0.64, 0.68], cloudLit: [1.0, 1.0, 1.0], cloudShade: [0.62, 0.66, 0.75],
    haze: [0.62, 0.7, 0.8], exposure: 0.8, lantern: 0.4, stars: 0, moon: 0, env: 0.6, light: 1, vis: 1.1, hum: 0, amount: 0.8,
  },
  dusk: {
    sun: [-0.8, 0.34, -0.3], sunCol: [1.0, 0.7, 0.42], sunI: 3.6, hemiSky: [0.4, 0.5, 0.75], hemiGround: [0.16, 0.11, 0.06], hemiI: 0.7,
    zen: [0.09, 0.2, 0.52], hor: [1.0, 0.6, 0.32], glow: [1.0, 0.6, 0.3], overcast: [0.42, 0.36, 0.36], cloudLit: [1.0, 0.78, 0.55], cloudShade: [0.55, 0.42, 0.45],
    haze: [0.62, 0.5, 0.42], exposure: 0.95, lantern: 4, stars: 0, moon: 0, env: 0.5, light: 0.75, vis: 1, hum: 0, amount: 0.8,
  },
  night: {
    sun: [0.35, 0.6, 0.55], sunCol: [0.55, 0.66, 1.0], sunI: 0.45, hemiSky: [0.14, 0.2, 0.42], hemiGround: [0.02, 0.02, 0.04], hemiI: 0.3,
    zen: [0.006, 0.012, 0.04], hor: [0.035, 0.05, 0.1], glow: [0.25, 0.3, 0.45], overcast: [0.035, 0.04, 0.055], cloudLit: [0.22, 0.25, 0.33], cloudShade: [0.03, 0.035, 0.05],
    haze: [0.035, 0.045, 0.08], exposure: 1.3, lantern: 7, stars: 1, moon: 1, env: 0.25, light: 0.14, vis: 1, hum: 0.2, amount: 0.5,
  },
};
export const WEATHERS = {
  clear: { cloud: 0.25, sun: 1, hemi: 1, grey: 0, disc: 1, vis: 220, hum: 0.5, fog: [70, 600], skyFog: 0, rain: 0, snow: 0, snowCover: 0, wet: 0, starMul: 1, exposure: 1 },
  cloudy: { cloud: 0.85, sun: 0.28, hemi: 1.15, grey: 0.65, disc: 0.15, vis: 160, hum: 0.9, fog: [55, 420], skyFog: 0.1, rain: 0, snow: 0, snowCover: 0, wet: 0, starMul: 0.2, exposure: 1.05 },
  rain: { cloud: 1, sun: 0.12, hemi: 1.05, grey: 0.8, disc: 0, vis: 110, hum: 1.4, fog: [25, 240], skyFog: 0.35, rain: 1, snow: 0, snowCover: 0, wet: 1, starMul: 0, exposure: 1.1 },
  fog: { cloud: 0.7, sun: 0.25, hemi: 1.15, grey: 0.6, disc: 0.12, vis: 38, hum: 3, fog: [2, 95], skyFog: 0.85, rain: 0, snow: 0, snowCover: 0, wet: 0.35, starMul: 0, exposure: 1.05 },
  snow: { cloud: 0.92, sun: 0.3, hemi: 1.2, grey: 0.7, disc: 0.05, vis: 100, hum: 1.0, fog: [18, 230], skyFog: 0.4, rain: 0, snow: 1, snowCover: 1, wet: 0, starMul: 0.1, exposure: 1.0 },
};
export const TIME_NAMES = Object.keys(TIMES), WEATHER_NAMES = Object.keys(WEATHERS);

const mixA = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const scaleA = (a, s) => a.map((v) => v * s);

/** What the light, sky and air are for a time and a weather (all numbers or arrays, so they ease). */
export function look(time, weather) {
  const T = TIMES[time] || TIMES.dusk, W = WEATHERS[weather] || WEATHERS.clear, oc = T.overcast;
  return {
    sunDir: T.sun, sunCol: mixA(T.sunCol, oc.map((v) => v / Math.max(...oc)), W.grey * 0.5), sunI: T.sunI * W.sun,
    hemiSky: mixA(T.hemiSky, scaleA(oc, 1.25), W.grey * 0.7), hemiGround: T.hemiGround, hemiI: T.hemiI * W.hemi,
    zen: mixA(T.zen, scaleA(oc, 0.85), W.grey), hor: mixA(T.hor, scaleA(oc, 1.12), W.grey),
    glow: scaleA(T.glow, 0.25 + 0.75 * W.sun), disc: W.disc, moon: T.moon,
    cloud: W.cloud, cloudLit: mixA(T.cloudLit, oc, W.grey * 0.6), cloudShade: mixA(T.cloudShade, scaleA(oc, 0.8), W.grey * 0.5),
    haze: mixA(mixA(T.haze, oc, W.grey * 0.8), scaleA(oc, 1.3), W.skyFog * 0.6), skyFog: W.skyFog,
    fogNear: W.fog[0], fogFar: W.fog[1], exposure: T.exposure * W.exposure, lantern: T.lantern * (weather === 'clear' ? 1 : 1.2),
    stars: T.stars * W.starMul, env: T.env, light: T.light * (0.65 + 0.35 * W.sun),
    vis: W.vis * T.vis, hum: W.hum + T.hum, amount: T.amount,
    rain: W.rain, snow: W.snow, snowCover: W.snowCover, wet: W.wet,
  };
}

// ---- the sky ---------------------------------------------------------------------------------
export function skyMaterial(THREE, U) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: true, fog: false, uniforms: U,
    vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform vec3 uSun, uZen, uHor, uGlow, uCloudLit, uCloudShade, uHaze;
      uniform float uCloud, uTime, uSkyFog, uDisc, uMoon, uFlash;
      varying vec3 vDir;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n(p); p *= 2.03; a *= 0.5; } return s; }
      void main() {
        vec3 d = normalize(vDir); float y = max(d.y, -0.2);
        vec3 c = mix(uHor, uZen, pow(smoothstep(-0.02, 0.75, y), 0.6));
        float s = max(dot(d, uSun), 0.0);
        c += uGlow * (pow(s, 6.0) * 0.6 + pow(s, 60.0) * 1.5);
        // the disc: the sun, or the moon (a little larger, paler, with its seas)
        vec3 sunDisc = vec3(4.0, 3.2, 2.2) * smoothstep(0.9993, 0.9997, s);
        vec3 tang = normalize(cross(uSun, vec3(0.0, 1.0, 0.0))), bit = cross(tang, uSun);
        vec2 mp = vec2(dot(d, tang), dot(d, bit)) * 40.0;
        vec3 moonDisc = vec3(1.25, 1.3, 1.45) * (0.78 + 0.22 * n(mp * 1.7 + 3.0)) * smoothstep(0.99895, 0.9992, s);
        c += uDisc * mix(sunDisc, moonDisc, uMoon);
        vec2 p = d.xz / (d.y + 0.12) * 1.6 + vec2(uTime * 0.006, uTime * 0.002);
        float th = mix(0.62, 0.3, uCloud);
        float cl = smoothstep(th, th + 0.28, fbm(p + vec2(3.0, 1.0))) * smoothstep(0.02, 0.2, d.y);
        cl = max(cl, 0.92 * smoothstep(0.75, 1.0, uCloud) * smoothstep(-0.05, 0.12, d.y));    // overcast: the whole dome
        vec3 cc = mix(uCloudShade, uCloudLit, pow(s, 3.0) * (1.0 - 0.6 * smoothstep(0.6, 1.0, uCloud)) + 0.25 * fbm(p * 2.0 + 7.0) * uCloud);
        c = mix(c, cc, cl * 0.85);
        c = mix(c, uHaze, uSkyFog * (1.0 - 0.55 * smoothstep(0.0, 0.7, y)));
        c += uFlash * vec3(0.75, 0.8, 1.0) * (0.4 + cl);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// ---- what falls, and the stars: particles drawn after the marks ----------------------------------------
const FALL_VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FALL_FRAG = /* glsl */`
#include <packing>
uniform sampler2D uRef, uDepth;
uniform vec2 uRes, uProj;
uniform float uNear, uFar, uFocalPx, uTime, uRain, uSnow, uStars, uLight, uPx;
uniform mat3 uCamRot;
varying vec2 vUv;
float h1(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float segment(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float t = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * t); }
void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 d = normalize(uCamRot * vec3(ndc / uProj, -1.0));
  float behind = -perspectiveDepthToViewZ(texture(uDepth, vUv).r, uNear, uFar) * length(vec3(ndc / uProj, 1.0));
  // directions round the eye, in pixels: what falls turns with the world as you look about
  vec2 q = vec2(atan(d.x, -d.z), asin(clamp(d.y, -1.0, 1.0))) * uFocalPx;
  vec4 acc = vec4(0.0);
  vec3 scene = textureLod(uRef, vUv, 5.0).rgb;
  // stars, where the sky is clear and dark
  if (uStars > 0.01 && behind > 420.0 && d.y > 0.02) {
    float cs = 9.0 * uPx;
    vec2 g = q / cs, c = floor(g);
    float s1 = h1(vec3(c, 1.0)), s2 = h1(vec3(c, 2.0)), s3 = h1(vec3(c, 3.0));
    if (s1 < 0.16) {
      vec2 pc = c + 0.2 + 0.6 * vec2(s2, s3);
      float r = length((g - pc) * cs * vec2(cos(asin(d.y)), 1.0)) / uPx;
      float bright = pow(h1(vec3(c, 4.0)), 2.5) * (0.75 + 0.25 * sin(uTime * (2.0 + 3.0 * s2) + s3 * 30.0));
      float dark = smoothstep(0.05, 0.012, lum(texture(uRef, vUv).rgb));
      float a = uStars * dark * smoothstep(0.02, 0.2, d.y) * smoothstep(0.6 + bright, 0.0, r) * (0.35 + 0.65 * bright);
      vec3 col = mix(vec3(0.8, 0.85, 1.0), vec3(1.0, 0.9, 0.75), h1(vec3(c, 5.0))) * (0.8 + 1.6 * bright);
      acc = vec4(col * a, a);
    }
  }
  // rain: thin slanting streaks at three depths; snow: soft flakes, swaying
  for (int k = 0; k < 3; k++) {
    float fk = float(k), sk = (k == 0 ? 2.2 : (k == 1 ? 1.25 : 0.7)) * uPx, depth = k == 0 ? 2.5 : (k == 1 ? 6.0 : 14.0);
    if (behind < depth) continue;
    if (uRain > 0.01) {
      vec2 cell = vec2(16.0, 110.0) * sk, L = vec2(0.12, 1.0) * 46.0 * sk;
      vec2 p = q + vec2(0.0, uTime * 1100.0 * sk / uPx * 0.55) + fk * vec2(37.0, 91.0);
      vec2 c = floor(p / cell), lp = p - c * cell;
      float s1 = h1(vec3(c, 11.0 + fk)), s2 = h1(vec3(c, 12.0 + fk)), s3 = h1(vec3(c, 13.0 + fk));
      if (s3 < 0.75 * uRain) {
        vec2 a = vec2((0.15 + 0.6 * s1) * cell.x, (0.05 + 0.5 * s2) * cell.y);
        float t = clamp(dot(lp - a, L) / dot(L, L), 0.0, 1.0);     // a streak brightens toward its foot
        float dd = segment(lp, a, a + L), w = 0.55 * sqrt(sk);
        float al = smoothstep(w + 0.6, w * 0.3, dd) * smoothstep(0.0, 0.3, t) * (k == 0 ? 0.16 : 0.24);
        vec3 col = vec3(0.78, 0.82, 0.9) * (0.35 * uLight + 1.6 * lum(scene) + 0.02);
        acc = acc * (1.0 - al) + vec4(col * al, al);
      }
    }
    if (uSnow > 0.01) {
      vec2 cell = vec2(34.0) * sk;
      vec2 p = q + vec2(0.0, uTime * 55.0 * sk / uPx) + fk * vec2(53.0, 29.0);
      vec2 c = floor(p / cell);
      for (int j = 0; j <= 1; j++) {                       // its own cell, and the one above (they sway)
        vec2 cc = c + vec2(0.0, float(j));
        float s1 = h1(vec3(cc, 21.0 + fk)), s2 = h1(vec3(cc, 22.0 + fk)), s3 = h1(vec3(cc, 23.0 + fk));
        if (s3 > 0.8 * uSnow) continue;
        vec2 fc = (cc + vec2(0.2 + 0.6 * s1, 0.2 + 0.6 * s2)) * cell + vec2(sin(uTime * (0.9 + s1) + s2 * 20.0) * 6.0 * sk, 0.0);
        float r = (1.0 + 0.9 * s1) * sk, dd = length(p - fc);
        float al = smoothstep(r + 0.8, r * 0.2, dd) * 0.85;
        vec3 col = vec3(0.93, 0.95, 1.0) * (0.25 + 0.95 * uLight + 0.6 * lum(scene));
        acc = acc * (1.0 - al) + vec4(col * al, al);
      }
    }
  }
  if (acc.a < 0.003) discard;
  gl_FragColor = vec4(acc.rgb / acc.a, acc.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---- snow lying, the ground wet: a patch for MeshStandardMaterials ----------------------------------
export function weatherMaterial(mat, U) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSnowCover = U.uSnowCover; sh.uniforms.uWet = U.uWet;
    sh.fragmentShader = `uniform float uSnowCover, uWet;
      float wxh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float wxn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(wxh(i), wxh(i + vec2(1, 0)), f.x), mix(wxh(i + vec2(0, 1)), wxh(i + vec2(1, 1)), f.x), f.y); }
      ` + sh.fragmentShader.replace('#include <lights_physical_fragment>', /* glsl */`
      {
        vec3 wn = inverseTransformDirection(normal, viewMatrix);
        vec3 wp = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
        float up = smoothstep(0.3, 0.8, wn.y), patchy = wxn(wp.xz * 0.6) * 0.6 + wxn(wp.xz * 2.3) * 0.4;
        float s = uSnowCover * up * smoothstep(0.62 - 0.5 * uSnowCover, 0.75 - 0.5 * uSnowCover, patchy + 0.1 * wn.y);
        diffuseColor.rgb *= 1.0 - 0.45 * uWet * (0.35 + 0.65 * up);
        roughnessFactor = mix(roughnessFactor, 0.28, uWet * up * 0.85);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.83, 0.88), s);
        roughnessFactor = mix(roughnessFactor, 0.8, s);
      }
      #include <lights_physical_fragment>`);
  };
  mat.customProgramCacheKey = () => 'weather';
  mat.needsUpdate = true;
  return mat;
}

// ---- the controller ------------------------------------------------------------------------------------
export function createWeather(THREE, { renderer, scene, camera, brush, sun, hemi, lantern, sunDir, materials = [], time = 'dusk', weather = 'clear', rand = Math.random }) {
  const C = (a) => new THREE.Color().setRGB(...a);
  const U = {
    uSun: { value: sunDir }, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
    uCloudLit: { value: new THREE.Color() }, uCloudShade: { value: new THREE.Color() }, uHaze: { value: new THREE.Color() },
    uCloud: { value: 0.25 }, uTime: { value: 0 }, uSkyFog: { value: 0 }, uDisc: { value: 1 }, uMoon: { value: 0 }, uFlash: { value: 0 },
  };
  const skyMat = skyMaterial(THREE, U);
  const MU = { uSnowCover: { value: 0 }, uWet: { value: 0 } };
  for (const m of materials) weatherMaterial(m, MU);

  const B = brush.uniforms;
  const FU = {
    uRef: B.uRef, uDepth: B.uDepth, uRes: B.uRes, uProj: B.uProj, uNear: B.uNear, uFar: B.uFar, uFocalPx: B.uFocalPx,
    uTime: { value: 0 }, uRain: { value: 0 }, uSnow: { value: 0 }, uStars: { value: 0 }, uLight: { value: 1 }, uPx: { value: 1 },
    uCamRot: { value: new THREE.Matrix3() },
  };
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: FU, vertexShader: FALL_VERT, fragmentShader: FALL_FRAG, transparent: true, depthTest: false, depthWrite: false,
  }));
  fall.frustumCulled = false; fall.renderOrder = 4.6; fall.layers.set(1);
  scene.add(fall);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMat));
  let envRT = null, envT = 0, envDirty = true;
  function bakeEnv() {
    const rt = pmrem.fromScene(envScene, 0.02);
    if (envRT) envRT.dispose();
    envRT = rt; scene.environment = rt.texture; envDirty = false;
  }

  let now = look(time, weather), goal = now, settled = false, flash = 0, flashT = 8 + rand() * 12;
  const ctl = { time, weather, skyMat, uniforms: U, materialUniforms: MU, fall, lantern, onFlash: null, get look() { return now; } };
  function apply() {
    const L = now;
    sunDir.set(...L.sunDir).normalize();
    sun.color.copy(C(L.sunCol)); sun.intensity = L.sunI;
    hemi.color.copy(C(L.hemiSky)); hemi.groundColor.copy(C(L.hemiGround)); hemi.intensity = L.hemiI + 2.5 * flash;
    for (const [k, v] of [['uZen', L.zen], ['uHor', L.hor], ['uGlow', L.glow], ['uCloudLit', L.cloudLit], ['uCloudShade', L.cloudShade], ['uHaze', L.haze]]) U[k].value.setRGB(...v);
    U.uCloud.value = L.cloud; U.uSkyFog.value = L.skyFog; U.uDisc.value = L.disc; U.uMoon.value = L.moon; U.uFlash.value = flash;
    if (scene.fog) { scene.fog.color.setRGB(...L.haze); scene.fog.near = L.fogNear; scene.fog.far = L.fogFar; }
    renderer.toneMappingExposure = L.exposure;
    scene.environmentIntensity = L.env;
    if (ctl.lantern) ctl.lantern.intensity = L.lantern;
    if (brush.air) {
      brush.air.uSunDir.value.copy(sunDir);
      brush.air.uAir.value.x = L.vis; brush.air.uAir.value.y = L.hum; brush.air.uAir.value.w = L.amount;
    }
    FU.uRain.value = L.rain; FU.uSnow.value = L.snow; FU.uStars.value = L.stars; FU.uLight.value = L.light;
    MU.uSnowCover.value = L.snowCover; MU.uWet.value = L.wet;
  }
  ctl.set = ({ time: t = ctl.time, weather: w = ctl.weather } = {}, instant = false) => {
    ctl.time = t; ctl.weather = w; goal = look(t, w); settled = false;
    if (instant) { now = goal; settled = true; apply(); bakeEnv(); }
  };
  ctl.update = (dt) => {
    U.uTime.value += dt; FU.uTime.value += dt;
    FU.uPx.value = renderer.getPixelRatio();
    camera.updateMatrixWorld(); FU.uCamRot.value.setFromMatrix4(camera.matrixWorld);
    // lightning, in the rain (or a storm): a flicker or two, and thunder after
    if ((WEATHERS[ctl.weather]?.rain || 0) > 0) {
      flashT -= dt;
      if (flashT < 0) { flashT = 12 + rand() * 25; flash = 1; ctl.onFlash?.(0.8 + rand() * 3.5); }
    }
    const was = flash;
    flash = flash > 0.02 ? flash * Math.exp(-dt * 9) + (rand() < dt * 6 ? 0.5 * flash : 0) : 0;
    if (!settled) {
      const k = 1 - Math.exp(-dt * 1.6);
      let far = 0;
      const next = {};
      for (const key of Object.keys(goal)) {
        const a = now[key], b = goal[key];
        next[key] = Array.isArray(b) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k;
        far = Math.max(far, Array.isArray(b) ? Math.max(...b.map((v, i) => Math.abs(v - next[key][i]) / (Math.abs(v) + 0.05))) : Math.abs(b - next[key]) / (Math.abs(b) + 0.05));
      }
      now = next;
      if (far < 0.01) { now = goal; settled = true; envDirty = true; }
      else if ((envT += dt) > 0.6) { envT = 0; envDirty = true; }
      apply();
    } else if (flash || was) apply();
    if (envDirty) bakeEnv();
  };
  apply(); bakeEnv();
  return ctl;
}
