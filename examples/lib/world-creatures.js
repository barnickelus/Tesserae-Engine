/**
 * world-creatures: the valley's animals, built of rigid parts like the wayfarer and painted the same way
 * (each part a carrier of brush marks, parts of a kind sharing one placement).
 *
 *   birds       a flock wheeling over the meadow by day; two crows round the tower, calling
 *   bats        flitting about the wayfarer from dusk and through the night
 *   deer        a small herd that grazes, looks up when you come near, and bounds off if you come nearer
 *   rabbits     that sit and nibble, and hop away zigzagging
 *   ducks       paddling about the lake, keeping their distance, quacking
 *   butterflies about the wayfarer on fine days
 *   fireflies   points of light over the grass at night (drawn over the painting, hidden behind what's nearer)
 *
 *   const life = createCreatures(THREE, { scene, brush, partOf, height, blocked, lake, lakeR, worldR, rand, call });
 *   life.update(dt, { me, time: 'dusk', weather: 'clear', camera });
 *   life.near(x, z, r)   // the nearest animal on the ground within r: { x, y, z, kind }, or null
 *
 * `call(kind, { x, z })` is how a creature makes a sound (world-audio's call()).
 */
export function createCreatures(THREE, { scene, brush, partOf, height, blocked, lake, lakeR, worldR, rand = Math.random, call = () => {} }) {
  const FUR = { speed: [0.45, 0.15], texture: [0.75, 0.15], impasto: [0.4, 0.15], curve: [0.2, 0.2] };
  const FEATHER = { speed: [0.55, 0.15], texture: [0.55, 0.2], impasto: [0.35, 0.15], curve: [0.15, 0.1] };
  const M = (r, g, b, o = {}) => new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(r, g, b), roughness: 0.85, ...o });
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const groups = { birds: [], crows: [], bats: [], deer: [], rabbits: [], ducks: [], butterflies: [] };

  // a rigid part: a mesh on its pivot, with its marks
  function part(kind, name, geo, mat, parent, pos = [0, 0, 0], paint = {}) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos); m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    if (paint) brush.add(m, partOf(geo), { scale: 1, last: 2, brush: FUR, flow: 'any', turn: 0.4, ...paint, key: `${kind}-${name}` });
    return m;
  }
  const pivot = (parent, pos) => { const g = new THREE.Group(); g.position.set(...pos); parent.add(g); return g; };
  function spot(r, tries = 200, ok = () => true, [cx, cz] = [0, 0]) {     // somewhere open on the meadow
    for (let i = 0; i < tries; i++) {
      const a = rand() * 6.283, d = Math.sqrt(rand()) * r, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (!blocked(x, z) && Math.hypot(x - lake[0], z - lake[1]) > lakeR + 5 && ok(x, z)) return [x, z];
    }
    return [10, 10];
  }

  // ---- birds: a flock, crows, bats -------------------------------------------------
  function bird(kind, col, size) {
    const root = new THREE.Group(), m = M(...col), paint = { scale: 0.7 * size, brush: FEATHER };
    part(kind, 'body', new THREE.CapsuleGeometry(0.045 * size, 0.13 * size, 4, 8).rotateX(Math.PI / 2), m, root, [0, 0, 0], paint);
    part(kind, 'head', new THREE.SphereGeometry(0.04 * size, 8, 6), m, root, [0, 0.015 * size, 0.1 * size], paint);
    const wings = [-1, 1].map((s) => {
      const p = pivot(root, [s * 0.03 * size, 0.01 * size, 0]);
      part(kind, 'wing', new THREE.BoxGeometry(0.26 * size, 0.01 * size, 0.1 * size).translate(0.13 * size, 0, 0), m, p, [0, 0, 0], paint);
      p.scale.x = s; return p;
    });
    scene.add(root);
    return { root, wings, flap: rand() * 6, glide: 0 };
  }
  const flock = { x: 20, z: -20, a: 0, t: 0 };
  for (let i = 0; i < 9; i++) {
    const b = bird('bird', [0.07, 0.065, 0.07], 1);
    Object.assign(b, { off: [rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1], ph: rand() * 6.283, x: 0, y: 30, z: 0 });
    groups.birds.push(b);
  }
  for (let i = 0; i < 2; i++) { const b = bird('crow', [0.03, 0.03, 0.035], 2.4); b.ph = i * Math.PI + 0.3; groups.crows.push(b); }
  for (let i = 0; i < 4; i++) { const b = bird('bat', [0.09, 0.07, 0.06], 1.1); Object.assign(b, { ph: rand() * 6.283, x: 0, y: 5, z: 0, vx: 0, vy: 0, vz: 0 }); groups.bats.push(b); }

  function flyTo(b, x, y, z, dt, lead = 0.25) {
    const dx = x - b.root.position.x, dy = y - b.root.position.y, dz = z - b.root.position.z;
    b.root.position.set(x, y, z);
    if (dt > 0 && dx * dx + dz * dz > 1e-8) {
      const yaw = Math.atan2(dx, dz);
      b.root.rotation.set(0, 0, 0); b.root.rotation.y = yaw;
      b.root.rotation.x = -Math.atan2(dy, Math.hypot(dx, dz)) * 0.8;
      b.root.rotation.z = Math.max(-0.9, Math.min(0.9, wrap(yaw - (b.yaw ?? yaw)) / dt * -lead));   // banking into the turn
      b.yaw = yaw;
    }
  }
  function flapWings(b, dt, rate, climb) {
    b.glide -= dt;
    if (b.glide < -2 - 3 * rand()) b.glide = 0.8 + 1.5 * rand();      // flap a while, glide a while
    const gliding = b.glide > 0 && climb < 0.5;
    b.flap += dt * rate * (gliding ? 0.2 : 1);
    const a = gliding ? 0.12 + 0.05 * Math.sin(b.flap) : 0.75 * Math.sin(b.flap);
    for (const w of b.wings) w.rotation.z = a * Math.sign(w.scale.x);
  }

  // ---- deer ------------------------------------------------------------------------------
  const deerMat = M(0.33, 0.2, 0.1), deerDark = M(0.2, 0.13, 0.07), deerPale = M(0.62, 0.52, 0.4), antlerMat = M(0.45, 0.38, 0.28);
  function deer(stag) {
    const root = new THREE.Group(), paint = { scale: 1.3 };
    const body = pivot(root, [0, 0, 0]);
    part('deer', 'body', new THREE.CapsuleGeometry(0.27, 0.72, 5, 12).rotateX(Math.PI / 2).scale(0.85, 1, 1), deerMat, body, [0, 0.98, 0], paint);
    part('deer', 'rump', new THREE.SphereGeometry(0.12, 10, 8).scale(1, 0.9, 0.5), deerPale, body, [0, 1.0, -0.6], paint);
    const neck = pivot(body, [0, 1.08, 0.42]);
    part('deer', 'neck', new THREE.CylinderGeometry(0.075, 0.12, 0.7, 10).translate(0, 0.35, 0), deerMat, neck, [0, 0, 0], paint);
    const head = pivot(neck, [0, 0.68, 0]);
    part('deer', 'head', new THREE.CapsuleGeometry(0.075, 0.2, 4, 10).rotateX(Math.PI / 2).translate(0, 0, 0.1), deerMat, head, [0, 0, 0], paint);
    part('deer', 'nose', new THREE.SphereGeometry(0.04, 8, 6), deerDark, head, [0, -0.01, 0.27], paint);
    for (const s of [-1, 1]) part('deer', 'ear', new THREE.ConeGeometry(0.045, 0.16, 6).rotateZ(s * -1.1), deerMat, head, [s * 0.1, 0.08, 0.0], paint);
    if (stag) for (const s of [-1, 1]) {
      const a = pivot(head, [s * 0.05, 0.08, 0.04]); a.rotation.set(-0.35, 0, s * -0.45);
      part('deer', 'antler', new THREE.CylinderGeometry(0.012, 0.022, 0.42, 5).translate(0, 0.21, 0), antlerMat, a, [0, 0, 0], paint);
      for (const [y, r] of [[0.15, 0.9], [0.3, -0.7]]) { const t = pivot(a, [0, y, 0]); t.rotation.x = r; part('deer', 'tine', new THREE.CylinderGeometry(0.008, 0.015, 0.16, 4).translate(0, 0.08, 0), antlerMat, t, [0, 0, 0], paint); }
    }
    const legs = [[-1, 0.4], [1, 0.4], [-1, -0.42], [1, -0.42]].map(([s, z]) => {
      const p = pivot(body, [s * 0.14, 0.88, z]);
      part('deer', 'leg', new THREE.CylinderGeometry(0.045, 0.028, 0.9, 6).translate(0, -0.45, 0), deerDark, p, [0, 0, 0], paint);
      return p;
    });
    const tail = pivot(body, [0, 1.06, -0.68]);
    part('deer', 'tail', new THREE.ConeGeometry(0.05, 0.14, 6).rotateX(-2.4), deerPale, tail, [0, 0, 0], paint);
    scene.add(root);
    return { root, body, neck, head, legs, tail };
  }
  {
    const [hx, hz] = spot(22, 400, (x, z) => Math.hypot(x, z - 4) > 30, [4, -52]);   // a glade off the path, where you'll come on them
    for (let i = 0; i < 4; i++) {
      const d = deer(i === 0);
      let x = hx + (rand() - 0.5) * 10, z = hz + (rand() - 0.5) * 10;
      if (blocked(x, z)) [x, z] = [hx, hz];
      Object.assign(d, { x, z, yaw: rand() * 6.283, speed: 0, phase: rand() * 6, state: 'graze', t: rand() * 4, graze: 1, alert: 0, tx: x, tz: z, home: [hx, hz], hoof: 0 });
      groups.deer.push(d);
    }
  }

  // ---- rabbits ---------------------------------------------------------------------------
  const rabMat = M(0.4, 0.31, 0.22), rabTail = M(0.85, 0.82, 0.76), rabEar = M(0.45, 0.32, 0.26);
  function rabbit() {
    const root = new THREE.Group(), paint = { scale: 0.7 };
    const body = pivot(root, [0, 0, 0]);
    part('rabbit', 'body', new THREE.SphereGeometry(0.12, 12, 10).scale(0.85, 0.85, 1.3), rabMat, body, [0, 0.12, 0], paint);
    part('rabbit', 'head', new THREE.SphereGeometry(0.07, 10, 8).scale(0.9, 1, 1.15), rabMat, body, [0, 0.22, 0.14], paint);
    const ears = [-1, 1].map((s) => {
      const p = pivot(body, [s * 0.03, 0.27, 0.11]); p.rotation.set(-0.5, 0, s * -0.15);
      part('rabbit', 'ear', new THREE.CapsuleGeometry(0.018, 0.09, 3, 6).scale(1.3, 1, 0.5).translate(0, 0.06, 0), rabEar, p, [0, 0, 0], paint);
      return p;
    });
    part('rabbit', 'tail', new THREE.SphereGeometry(0.035, 8, 6), rabTail, body, [0, 0.15, -0.17], paint);
    scene.add(root);
    return { root, body, ears };
  }
  for (let i = 0; i < 6; i++) {
    const r = rabbit(), [x, z] = spot(i < 4 ? 30 : worldR * 0.7, 300, (x, z) => Math.hypot(x, z - 4) > 10);
    Object.assign(r, { x, z, yaw: rand() * 6.283, hop: 0, hopT: rand() * 3, flee: 0, y: 0 });
    groups.rabbits.push(r);
  }

  // ---- ducks -------------------------------------------------------------------------------
  const drake = M(0.42, 0.38, 0.33), hen = M(0.42, 0.3, 0.18), green = M(0.04, 0.22, 0.1, { roughness: 0.4 }), bill = M(0.85, 0.55, 0.12);
  function duck(male) {
    const root = new THREE.Group(), paint = { scale: 0.7, brush: FEATHER };
    part('duck', male ? 'drake' : 'hen', new THREE.SphereGeometry(0.15, 12, 10).scale(0.9, 0.6, 1.5), male ? drake : hen, root, [0, 0.04, 0], paint);
    const head = pivot(root, [0, 0.17, 0.18]);
    part('duck', male ? 'dhead' : 'hhead', new THREE.SphereGeometry(0.065, 10, 8), male ? green : hen, head, [0, 0, 0], paint);
    part('duck', 'bill', new THREE.BoxGeometry(0.045, 0.016, 0.08), bill, head, [0, -0.01, 0.08], paint);
    part('duck', 'tail', new THREE.ConeGeometry(0.06, 0.12, 6).rotateX(-1.9), male ? drake : hen, root, [0, 0.1, -0.22], paint);
    scene.add(root);
    return { root, head };
  }
  for (let i = 0; i < 5; i++) {
    const d = duck(i % 2 === 0), a = rand() * 6.283, r = lakeR * (0.3 + 0.45 * rand());
    Object.assign(d, { x: lake[0] + Math.cos(a) * r, z: lake[1] + Math.sin(a) * r, yaw: rand() * 6.283, turn: 0, speed: 0.3, t: rand() * 5, quack: 4 + rand() * 12, bob: rand() * 6 });
    groups.ducks.push(d);
  }

  // ---- butterflies --------------------------------------------------------------------------
  const BUTTER = [[0.92, 0.42, 0.06], [0.95, 0.93, 0.82], [0.25, 0.42, 0.9], [0.95, 0.8, 0.15]];
  for (let i = 0; i < 7; i++) {
    const root = new THREE.Group(), c = BUTTER[i % 4], m = M(...c, { side: THREE.DoubleSide, roughness: 0.6 }), paint = { scale: 0.35, last: 3, brush: FEATHER };
    part('butterfly', 'body', new THREE.CapsuleGeometry(0.006, 0.03, 2, 4).rotateX(Math.PI / 2), M(0.05, 0.04, 0.03), root, [0, 0, 0], paint);
    const wings = [-1, 1].map((s) => {
      const p = pivot(root, [0, 0, 0]);
      part('butterfly', `wing${i % 4}`, new THREE.CircleGeometry(0.035, 7).scale(1.1, 1, 1).rotateX(-Math.PI / 2).translate(0.035, 0, 0), m, p, [0, 0, 0], paint);
      p.scale.x = s; return p;
    });
    scene.add(root);
    groups.butterflies.push({ root, wings, x: 0, y: 1, z: 0, ph: rand() * 6.283, home: null, flap: rand() * 6 });
  }

  // ---- fireflies: points of light over the painting, hidden behind what's nearer -------------------
  const NF = 90, fpos = new Float32Array(NF * 3), fseed = new Float32Array(NF);
  const flies = [];
  for (let i = 0; i < NF; i++) { flies.push({ x: 0, y: 0, z: 0, ph: rand() * 6.283, sp: 0.4 + rand() * 0.8, r: 3 + rand() * 26, a: rand() * 6.283 }); fseed[i] = rand(); }
  const fgeo = new THREE.BufferGeometry();
  fgeo.setAttribute('position', new THREE.BufferAttribute(fpos, 3)); fgeo.setAttribute('seed', new THREE.BufferAttribute(fseed, 1));
  const fireU = { uTime: { value: 0 }, uOn: { value: 0 }, uDepth: brush.uniforms.uDepth, uNear: brush.uniforms.uNear, uFar: brush.uniforms.uFar, uRes: brush.uniforms.uRes, uPx: { value: 1 } };
  const fireflies = new THREE.Points(fgeo, new THREE.ShaderMaterial({
    uniforms: fireU, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute float seed; uniform float uTime, uOn, uPx; varying float vA; varying float vZ;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0); vZ = -mv.z;
        float blink = smoothstep(0.55, 0.95, sin(uTime * (0.7 + seed) + seed * 40.0) * 0.5 + 0.5);
        vA = uOn * blink;
        gl_PointSize = uPx * (2.0 + 5.0 * blink) * clamp(6.0 / vZ, 0.35, 2.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      #include <packing>
      uniform sampler2D uDepth; uniform float uNear, uFar; uniform vec2 uRes; varying float vA; varying float vZ;
      void main() {
        float behind = -perspectiveDepthToViewZ(texture2D(uDepth, gl_FragCoord.xy / uRes).r, uNear, uFar);
        if (vA < 0.01 || vZ > behind + 0.2) discard;
        float d = length(gl_PointCoord - 0.5) * 2.0, a = vA * smoothstep(1.0, 0.0, d);
        gl_FragColor = vec4(vec3(0.75, 1.0, 0.35) * a * (0.6 + 1.4 * smoothstep(0.5, 0.0, d)), a);
      }`,
  }));
  fireflies.frustumCulled = false; fireflies.layers.set(1); fireflies.renderOrder = 4.8;
  scene.add(fireflies);

  // ---- each frame ------------------------------------------------------------------------------
  let T = 0;
  const pos = (o) => ({ x: o.root.position.x, z: o.root.position.z });
  function update(dt, { me, time = 'dusk', weather = 'clear', camera, pixelRatio = 1 }) {
    T += dt;
    const night = time === 'night', wet = weather === 'rain' || weather === 'snow', fine = weather === 'clear' || weather === 'cloudy';
    const dayBirds = !night && weather !== 'rain' && weather !== 'fog', bats = (night || time === 'dusk') && !wet;

    // the flock: a centre that wanders the sky, each bird about it on its own loop
    for (const b of groups.birds) b.root.visible = dayBirds;
    if (dayBirds) {
      flock.t += dt * 0.07;
      flock.x = 45 * Math.sin(flock.t * 1.3) + 20 * Math.sin(flock.t * 3.1);
      flock.z = -25 + 45 * Math.cos(flock.t) + 15 * Math.sin(flock.t * 2.3);
      const fy = Math.max(height(flock.x, flock.z), 2) + 22 + 6 * Math.sin(flock.t * 2.7);
      for (const b of groups.birds) {
        b.ph += dt * 0.6;
        const x = flock.x + 7 * b.off[0] + 3 * Math.sin(b.ph + b.off[2] * 3), z = flock.z + 7 * b.off[2] + 3 * Math.cos(b.ph * 1.1 + b.off[0] * 3);
        const y = fy + 3 * b.off[1] + Math.sin(b.ph * 1.7) * 1.5;
        const climb = (y - b.root.position.y) / Math.max(dt, 1e-3);
        flyTo(b, x, y, z, dt); flapWings(b, dt, 16, climb);
      }
    }
    // crows round the tower, now and then a call
    for (const b of groups.crows) {
      b.root.visible = !night && weather !== 'fog';
      if (!b.root.visible) continue;
      b.ph += dt * 0.32;
      const r = 13 + 4 * Math.sin(b.ph * 0.7), x = 44 + Math.cos(b.ph) * r, z = -70 + Math.sin(b.ph) * r;
      flyTo(b, x, height(44, -70) + 20 + 3 * Math.sin(b.ph * 1.3), z, dt, 0.5); flapWings(b, dt, 9, 0);
      if (rand() < dt * 0.06) call('caw', pos(b));
    }
    // bats: about the wayfarer, quick and jinking
    for (const b of groups.bats) {
      b.root.visible = bats;
      if (!bats) continue;
      b.ph += dt * (1.6 + 0.4 * Math.sin(T + b.ph));
      const r = 6 + 3 * Math.sin(b.ph * 0.37), x = me.x + Math.cos(b.ph) * r + 1.5 * Math.sin(T * 5.3 + b.ph), z = me.z + Math.sin(b.ph * 1.13) * r + 1.5 * Math.cos(T * 4.7 + b.ph);
      flyTo(b, x, Math.max(height(x, z), me.y) + 3.5 + 1.5 * Math.sin(b.ph * 2.3 + T * 3), z, dt, 0.15); flapWings(b, dt, 26, 1);
    }

    // deer: graze, look up, bound off
    for (const d of groups.deer) {
      const dx = d.x - me.x, dz = d.z - me.z, dist = Math.hypot(dx, dz), loud = me.speed > 3 ? 1.6 : 1;
      d.t -= dt;
      if (dist < 10 * loud && d.state !== 'flee') { d.state = 'flee'; d.t = 3 + rand() * 2; call('hoof', { x: d.x, z: d.z }); }
      else if (d.state !== 'flee' && dist < 22 * loud) { if (d.state !== 'alert') { d.state = 'alert'; d.t = 2 + rand() * 3; } }
      if (d.t < 0) {
        if (d.state === 'flee' && dist < 26) d.t = 1;
        else if (d.state === 'graze' && rand() < 0.4) {
          d.state = 'walk'; d.t = 2 + rand() * 4;
          const a = rand() * 6.283; d.tx = d.home[0] + Math.cos(a) * 10; d.tz = d.home[1] + Math.sin(a) * 10;
        } else { d.state = 'graze'; d.t = 3 + rand() * 6; }
      }
      let want = 0, head = d.yaw;
      if (d.state === 'flee') { want = 7.5; head = Math.atan2(dx, dz) + 0.4 * Math.sin(T * 0.7 + d.home[0]); }
      else if (d.state === 'walk') { want = 0.9; head = Math.atan2(d.tx - d.x, d.tz - d.z); }
      else if (d.state === 'alert') head = d.yaw;
      d.yaw += wrap(head - d.yaw) * Math.min(1, dt * (d.state === 'flee' ? 4 : 1.5));
      d.speed += (want - d.speed) * Math.min(1, dt * 3);
      const nx = d.x + Math.sin(d.yaw) * d.speed * dt, nz = d.z + Math.cos(d.yaw) * d.speed * dt;
      if (!blocked(nx, nz) && Math.hypot(nx - lake[0], nz - lake[1]) > lakeR + 2) { d.x = nx; d.z = nz; }
      else { d.yaw += 1.5 * dt * 3; d.speed *= 0.8; }
      if (d.state === 'flee' && dist > 40) { d.home = [d.x, d.z]; }
      const run = smooth(1.5, 5, d.speed), walk = smooth(0.05, 0.8, d.speed);
      d.phase += dt * (d.speed > 2 ? d.speed * 1.6 : d.speed * 4.2);
      const graze = d.state === 'graze' ? 1 : 0, alert = d.state === 'alert' ? 1 : 0;
      d.graze += (graze - d.graze) * Math.min(1, dt * 2); d.alert += (alert - d.alert) * Math.min(1, dt * 4);
      // the bound: fore and hind legs together, the body rising; the walk: diagonal pairs
      const bound = Math.sin(d.phase);
      d.legs.forEach((l, i) => {
        const fore = i < 2, walkSwing = 0.45 * Math.sin(d.phase + (i === 0 || i === 3 ? 0 : Math.PI));
        const boundSwing = fore ? 0.9 * bound : -0.9 * bound;
        l.rotation.x = walk * (1 - run) * walkSwing + run * boundSwing;
      });
      const g = height(d.x, d.z);
      d.root.position.set(d.x, g + run * 0.35 * Math.max(0, Math.sin(d.phase + 0.6)), d.z);
      d.root.rotation.y = d.yaw;
      d.body.rotation.x = run * 0.2 * Math.cos(d.phase);
      d.neck.rotation.x = 0.35 + d.graze * 1.95 - d.alert * 0.25 + 0.05 * Math.sin(T * 0.8 + d.home[1]);
      d.head.rotation.x = (0.2 + 1.3 * d.graze) - d.neck.rotation.x;
      // when alert, it looks at you
      const look = wrap(Math.atan2(-dx, -dz) - d.yaw);
      d.head.rotation.y = d.alert * Math.max(-1, Math.min(1, look)) * 0.8;
      d.tail.rotation.x = 0.4 * Math.sin(T * 6 + d.phase) * (0.3 + run);
      if (run > 0.5 && Math.floor(d.phase / Math.PI) !== d.hoof) { d.hoof = Math.floor(d.phase / Math.PI); call('hoof', { x: d.x, z: d.z }); }
    }

    // rabbits: sit, nibble; hop; flee in zigzags
    for (const r of groups.rabbits) {
      const dx = r.x - me.x, dz = r.z - me.z, dist = Math.hypot(dx, dz);
      if (dist < 6 * (me.speed > 3 ? 1.5 : 1)) r.flee = 2.5;
      r.flee -= dt; r.hopT -= dt;
      if (r.hop <= 0 && (r.flee > 0 || r.hopT < 0)) {
        r.hop = 1; r.hopT = 1.5 + rand() * 5;
        r.yaw = r.flee > 0 ? Math.atan2(dx, dz) + (rand() - 0.5) * 1.6 : r.yaw + (rand() - 0.5) * 2;
      }
      if (r.hop > 0) {
        const len = r.flee > 0 ? 1.1 : 0.45, dur = r.flee > 0 ? 0.32 : 0.4, v = len / dur;
        const nx = r.x + Math.sin(r.yaw) * v * dt, nz = r.z + Math.cos(r.yaw) * v * dt;
        if (!blocked(nx, nz) && Math.hypot(nx - lake[0], nz - lake[1]) > lakeR + 1) { r.x = nx; r.z = nz; } else r.yaw += Math.PI * 0.6;
        r.hop -= dt / dur;
      }
      const up = r.hop > 0 ? Math.sin((1 - r.hop) * Math.PI) : 0;
      r.root.position.set(r.x, height(r.x, r.z) + up * (r.flee > 0 ? 0.3 : 0.14), r.z);
      r.root.rotation.y = r.yaw;
      r.body.rotation.x = -0.35 * up + (r.hop > 0 ? 0 : 0.1 * Math.max(0, Math.sin(T * 7 + r.x)));     // nibbling
      for (const e of r.ears) e.rotation.x = -0.5 - 0.5 * up + (dist < 14 ? -0.25 : 0);
    }

    // ducks: paddle about, keep away from the wayfarer, quack
    for (const d of groups.ducks) {
      d.t -= dt;
      if (d.t < 0) { d.turn = (rand() - 0.5) * 0.8; d.t = 2 + rand() * 4; }
      const fromMe = Math.hypot(d.x - me.x, d.z - me.z), fromC = Math.hypot(d.x - lake[0], d.z - lake[1]);
      let want = d.yaw + d.turn * dt * 3;
      if (fromMe < 9) want = Math.atan2(d.x - me.x, d.z - me.z);
      if (fromC > lakeR * 0.8) want = Math.atan2(lake[0] - d.x, lake[1] - d.z);
      d.yaw += wrap(want - d.yaw) * Math.min(1, dt * 1.5);
      const sp = fromMe < 9 ? 0.9 : 0.3;
      d.speed += (sp - d.speed) * dt;
      d.x += Math.sin(d.yaw) * d.speed * dt; d.z += Math.cos(d.yaw) * d.speed * dt;
      d.bob += dt;
      d.root.position.set(d.x, 0.02 * Math.sin(d.bob * 2.1), d.z);
      d.root.rotation.set(0.04 * Math.sin(d.bob * 1.7), d.yaw, 0.05 * Math.sin(d.bob * 1.3));
      d.head.rotation.x = 0.15 * Math.sin(d.bob * 0.9);
      d.quack -= dt * (fromMe < 12 ? 3 : 1);
      if (d.quack < 0) { d.quack = 6 + rand() * 16; call('quack', { x: d.x, z: d.z }); }
    }

    // butterflies: about the wayfarer, on fine days
    const showB = !night && fine && time !== 'dusk';
    for (const b of groups.butterflies) {
      b.root.visible = showB;
      if (!showB) { b.home = null; continue; }
      if (!b.home || Math.hypot(b.home[0] - me.x, b.home[1] - me.z) > 16) {
        const a = rand() * 6.283, r = 3 + rand() * 9; b.home = [me.x + Math.cos(a) * r, me.z + Math.sin(a) * r];
      }
      b.ph += dt * 0.9;
      const x = b.home[0] + 1.6 * Math.sin(b.ph * 1.3) + 0.6 * Math.sin(b.ph * 4.1), z = b.home[1] + 1.6 * Math.cos(b.ph * 0.9) + 0.6 * Math.cos(b.ph * 3.7);
      flyTo(b, x, height(x, z) + 0.6 + 0.4 * Math.sin(b.ph * 2.3) + 0.15 * Math.sin(b.ph * 9), z, dt, 0.05);
      b.flap += dt * 22;
      for (const w of b.wings) w.rotation.z = (0.2 + 1.1 * Math.abs(Math.sin(b.flap))) * Math.sign(w.scale.x);
    }

    // fireflies, at night, over the grass about the wayfarer
    const on = night && !wet ? 1 : 0;
    fireU.uOn.value += (on - fireU.uOn.value) * Math.min(1, dt * 0.8);
    fireU.uTime.value = T; fireU.uPx.value = pixelRatio;
    fireflies.visible = fireU.uOn.value > 0.01;
    if (fireflies.visible) {
      flies.forEach((f, i) => {
        f.a += dt * f.sp * 0.08;
        if (Math.hypot(f.x - me.x, f.z - me.z) > 34 || f.y === 0) { f.x = me.x + Math.cos(f.a) * f.r; f.z = me.z + Math.sin(f.a) * f.r; }
        f.x += Math.sin(T * f.sp + f.ph) * dt * 0.4; f.z += Math.cos(T * f.sp * 0.8 + f.ph) * dt * 0.4;
        if (Math.hypot(f.x - lake[0], f.z - lake[1]) < lakeR) { f.x = me.x + Math.cos(f.a) * f.r; f.z = me.z + Math.sin(f.a) * f.r; }
        f.y = height(f.x, f.z) + 0.5 + 0.6 * (Math.sin(T * f.sp * 0.5 + f.ph) * 0.5 + 0.5);
        fpos[i * 3] = f.x; fpos[i * 3 + 1] = f.y; fpos[i * 3 + 2] = f.z;
      });
      fgeo.attributes.position.needsUpdate = true;
    }
  }
  // the nearest animal to (x, z) within r that's in sight (for a glance): its world position, or null
  const at = new THREE.Vector3();
  function near(x, z, r = 14) {
    let best = null, bd = r;
    for (const [k, list] of Object.entries(groups)) {
      if (k === 'birds' || k === 'bats' || k === 'crows') continue;               // too high and quick to follow
      for (const a of list) {
        if (!a.root.visible) continue;
        a.root.getWorldPosition(at);
        const d = Math.hypot(at.x - x, at.z - z);
        if (d < bd) { bd = d; best = { x: at.x, y: at.y + (k === 'deer' ? 1.1 : 0.2), z: at.z, kind: k }; }
      }
    }
    return best;
  }
  return { update, groups, fireflies, near };
}
