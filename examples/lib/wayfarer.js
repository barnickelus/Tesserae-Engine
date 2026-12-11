/**
 * wayfarer: the valley's walker, built of rigid parts on a small rig and painted in brush marks.
 *
 *   The figure   a long coat, shaped and belted, its skirt in four panels open at the front that swing
 *                with the legs and trail in the wind; turned-back cuffs; a scarf whose ends stream
 *                behind; a wide-brimmed hat with a dented crown and a feather; a satchel, and a bedroll
 *                on the back; boots with soles and heels; a face with brow, nose, ears and jaw; and the
 *                lantern, with its cage, hanging from the right hand.
 *   The walk     the feet are planted. Each leg is a two-bone chain solved to a foot target on the ground
 *                (the stance carries it back at exactly the body's speed, the swing lifts it forward), so
 *                the feet don't slide and stand level on slopes. The hips drop as far as the lower foot
 *                needs. The arms swing against the legs. The body leans into a run and banks into turns.
 *                A jump tucks the legs; a landing gives at the knees.
 *   The rest     the cloth is on springs: the coat panels, the scarf ends, the lantern's pendulum. The head
 *                turns to look at an animal nearby, or idly about. Standing at night, the lantern is held
 *                up. Breath moves the chest.
 *   Painting     each material its own brush: cloth in long strokes that follow the drape, skin in small
 *                soft blended ones, leather and metal with impasto for the glints.
 *
 *   const w = createWayfarer(THREE, { brush, partOf, height });
 *   scene.add(w.group);
 *   w.pose(dt, me, { lookAt: { x, y, z } | null, night, wind: [x, z] });   // me: { x, y, z, yaw, speed, phase, air }
 *   w.setCoat('rust');                                                     // one of COATS
 *
 * `w.body` is every mesh but the lantern's (what first person hides); `w.lantern` is its light.
 * The phase advances by CYCLE metres a stride: wayfarer.cycle(speed) gives the metres per 2π.
 */
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Coat and scarf, each pair a coat and the scarf that answers it. */
export const COATS = {
  teal: { coat: [0.05, 0.15, 0.17], scarf: [0.45, 0.09, 0.04] },
  rust: { coat: [0.3, 0.085, 0.035], scarf: [0.05, 0.19, 0.23] },
  ochre: { coat: [0.36, 0.23, 0.06], scarf: [0.06, 0.08, 0.26] },
  plum: { coat: [0.16, 0.05, 0.12], scarf: [0.5, 0.35, 0.06] },
  moss: { coat: [0.09, 0.13, 0.045], scarf: [0.42, 0.16, 0.04] },
  slate: { coat: [0.1, 0.11, 0.13], scarf: [0.48, 0.08, 0.06] },
};

const THIGH = 0.44, SHIN = 0.44, ANKLE = 0.075, HIP = 0.965;
/** Metres the body covers in one stride (two steps, 2π of phase): longer as it runs. */
export function cycle(speed) { return 1.36 + 1.2 * Math.min(1, Math.max(0, (speed - 2.2) / 2.8)); }

export function createWayfarer(THREE, { brush, partOf, height, coat = 'teal' }) {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...c), roughness: 0.8, ...o });
  const C = COATS[coat] || COATS.teal;
  const mat = {
    coat: M(C.coat, { roughness: 0.85 }), lining: M([0.22, 0.12, 0.06], { roughness: 0.8 }), scarf: M(C.scarf, { roughness: 0.9 }),
    hat: M([0.15, 0.095, 0.05], { roughness: 0.95 }), skin: M([0.55, 0.37, 0.27], { roughness: 0.6 }), hair: M([0.09, 0.06, 0.04], { roughness: 0.9 }),
    eye: M([0.03, 0.025, 0.02], { roughness: 0.3 }), trousers: M([0.17, 0.15, 0.12]), boots: M([0.08, 0.05, 0.035], { roughness: 0.5 }),
    inside: M([0.12, 0.07, 0.04], { roughness: 0.8, side: THREE.BackSide }),
    sole: M([0.03, 0.025, 0.02], { roughness: 0.7 }), leather: M([0.32, 0.17, 0.08], { roughness: 0.65 }), roll: M([0.28, 0.24, 0.17], { roughness: 0.95 }),
    feather: M([0.55, 0.42, 0.2], { roughness: 0.8, side: THREE.DoubleSide }),
    brass: M([0.6, 0.42, 0.18], { metalness: 1, roughness: 0.35 }), glass: M([1, 0.75, 0.4], { emissive: new THREE.Color().setRGB(1, 0.62, 0.25), emissiveIntensity: 5 }),
  };
  // each material's brush: cloth follows the drape, skin is small and blended, leather and metal stand up
  const CLOTH = { brush: { speed: [0.6, 0.15], texture: [0.65, 0.15], impasto: [0.35, 0.15], curve: [0.25, 0.2] }, flow: 'fall', turn: 0.25, scale: 1.5 };
  const SKIN = { brush: { speed: [0.3, 0.15], texture: [0.3, 0.15], impasto: [0.25, 0.1], blend: [0.12, 0.05], curve: [0.2, 0.15] }, flow: 'contour', scale: 0.9 };
  const HIDE = { brush: { speed: [0.35, 0.15], texture: [0.5, 0.2], impasto: [0.55, 0.15], curve: [0.1, 0.1] }, flow: 'contour', scale: 1.1 };
  const METAL = { brush: { speed: [0.2, 0.1], texture: [0.3, 0.15], impasto: [0.8, 0.1], curve: [0.05, 0.05] }, scale: 0.8 };
  const HAT = { brush: { speed: [0.5, 0.15], texture: [0.75, 0.15], impasto: [0.4, 0.15], curve: [0.3, 0.2] }, flow: 'contour', scale: 1.2 };

  const group = new THREE.Group(), rig = {}, body = [], LANTERN = new Set(['bail', 'cap', 'glass', 'base', 'cage', 'ring']);
  const plain = (g) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; };
  const merge = (gs) => mergeGeometries(gs.map(plain));
  function part(name, geo, m, parent, pos = [0, 0, 0], paint = CLOTH) {
    const mesh = new THREE.Mesh(geo, m);
    if (!LANTERN.has(name)) body.push(mesh);
    mesh.position.set(...pos); mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh);
    if (paint) brush.add(mesh, partOf(geo), { last: 4, ...paint, key: `wayfarer-${name}` });
    return mesh;
  }
  const pivot = (name, parent, pos) => { const g = new THREE.Group(); g.position.set(...pos); parent.add(g); rig[name] = g; return g; };
  const lathe = (pts, seg = 24) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const taper = (r0, r1, h, seg = 12) => new THREE.CylinderGeometry(r1, r0, h, seg).translate(0, -h / 2, 0);   // from its top, down

  // ---- the figure: +z is forward, the left side is −x ----
  const hips = pivot('hips', group, [0, HIP, 0]);
  part('seat', new THREE.SphereGeometry(0.16, 16, 10).scale(1, 0.62, 0.78), mat.trousers, hips, [0, -0.02, 0], { ...CLOTH, scale: 1.3 });
  // the coat's skirt: four panels from the waist, open at the front
  const PANELS = { FL: [-Math.PI / 2 - 0.12, Math.PI / 2 + 0.1], FR: [0.02, Math.PI / 2 + 0.1], BL: [Math.PI, Math.PI / 2 + 0.15], BR: [Math.PI / 2 - 0.15, Math.PI / 2 + 0.15] };
  const panels = {};
  for (const [k, [t0, tl]] of Object.entries(PANELS)) {
    const p = pivot('panel' + k, hips, [0, 0.07, 0]);
    const g = new THREE.CylinderGeometry(0.2, 0.34, 0.6, 10, 3, true, t0, tl).translate(0, -0.3, 0).scale(1, 1, 0.82);
    part('panel' + k, g, mat.coat, p, [0, 0, 0], { ...CLOTH, scale: 1.4 });
    part('lining' + k, g.clone(), mat.inside, p, [0, 0, 0], false);                          // the inside, seen as it swings
    panels[k] = { p, a: 0, v: 0, front: k[0] === 'F', side: k[1] === 'L' ? -1 : 1 };
  }
  const torso = pivot('torso', hips, [0, 0.07, 0]);
  const coatMesh = part('coat', lathe([[0.17, -0.02], [0.175, 0.08], [0.2, 0.22], [0.215, 0.36], [0.222, 0.44], [0.18, 0.53], [0.1, 0.578], [0.075, 0.6]]).scale(1, 1, 0.74), mat.coat, torso, [0, 0, 0], CLOTH);
  // the lapels, turned back in a V to the belt
  part('lapels', merge([-1, 1].map((s) => new THREE.BoxGeometry(0.075, 0.34, 0.018).rotateZ(-s * 0.3).rotateY(s * 0.35).translate(s * 0.07, 0.36, 0.148))), mat.coat, torso, [0, 0, 0], { ...CLOTH, scale: 1 });
  part('belt', new THREE.CylinderGeometry(0.18, 0.18, 0.05, 24, 1, true).scale(1, 1, 0.76), mat.leather, torso, [0, 0.03, 0], HIDE);
  part('buckle', new THREE.BoxGeometry(0.05, 0.045, 0.015), mat.brass, torso, [0, 0.03, 0.137], METAL);
  part('strap', new THREE.TorusGeometry(0.3, 0.014, 6, 32).rotateY(Math.PI / 2).scale(1, 1, 0.62).rotateZ(0.72), mat.leather, torso, [-0.02, 0.27, 0], HIDE);
  part('satchel', merge([new THREE.BoxGeometry(0.07, 0.2, 0.25), new THREE.BoxGeometry(0.075, 0.09, 0.255).translate(0.004, 0.06, 0)]), mat.leather, hips, [-0.24, -0.03, 0.03], HIDE);
  part('roll', merge([new THREE.CylinderGeometry(0.07, 0.07, 0.44, 14).rotateZ(Math.PI / 2), new THREE.TorusGeometry(0.073, 0.01, 4, 14).rotateY(Math.PI / 2).translate(-0.12, 0, 0),
    new THREE.TorusGeometry(0.073, 0.01, 4, 14).rotateY(Math.PI / 2).translate(0.12, 0, 0)]), mat.roll, torso, [0, 0.46, -0.21], { ...CLOTH, flow: 'contour', scale: 1.1 });
  const neck = pivot('neck', torso, [0, 0.58, 0]);
  part('neck', taper(0.05, 0.055, 0.12, 10).translate(0, 0.12, 0), mat.skin, neck, [0, 0, 0.005], SKIN);
  part('collar', new THREE.CylinderGeometry(0.105, 0.088, 0.1, 18, 1, true).scale(1, 1, 0.85), mat.coat, neck, [0, 0.02, -0.005], { ...CLOTH, scale: 1 });
  part('scarf', new THREE.TorusGeometry(0.085, 0.04, 10, 22).rotateX(Math.PI / 2).scale(1, 1, 0.9), mat.scarf, neck, [0, 0.05, 0.005], { ...CLOTH, flow: 'contour', scale: 1 });
  const tails = [-1, 1].map((s) => {
    const p = pivot('tail' + s, neck, [s * 0.035, 0.04, -0.08]);
    part('scarftail', new THREE.BoxGeometry(0.085, 0.34, 0.022).translate(0, -0.17, 0), mat.scarf, p, [0, 0, 0], { ...CLOTH, scale: 1 });
    return { p, ax: 0, vx: 0, az: 0, vz: 0, s };
  });
  const head = pivot('head', neck, [0, 0.12, 0]);
  part('skull', new THREE.SphereGeometry(0.1, 22, 16).scale(0.9, 1.05, 1), mat.skin, head, [0, 0.1, 0], SKIN);
  part('jaw', new THREE.SphereGeometry(0.07, 14, 10).scale(1, 0.8, 1.05), mat.skin, head, [0, 0.045, 0.035], SKIN);
  part('nose', new THREE.ConeGeometry(0.018, 0.05, 8).rotateX(Math.PI / 2 + 0.35), mat.skin, head, [0, 0.085, 0.105], SKIN);
  part('ears', merge([-1, 1].map((s) => new THREE.SphereGeometry(0.022, 8, 6).scale(0.5, 1, 0.8).translate(s * 0.09, 0.09, 0))), mat.skin, head, [0, 0, 0], SKIN);
  part('brows', merge([-1, 1].map((s) => new THREE.BoxGeometry(0.035, 0.008, 0.012).rotateZ(-s * 0.15).translate(s * 0.032, 0.122, 0.093))), mat.hair, head, [0, 0, 0], false);
  part('eyes', merge([-1, 1].map((s) => new THREE.SphereGeometry(0.009, 6, 5).translate(s * 0.032, 0.103, 0.09))), mat.eye, head, [0, 0, 0], false);
  part('hair', new THREE.SphereGeometry(0.104, 18, 12, Math.PI - 0.5, Math.PI + 1, 0.8, 1.3).scale(0.92, 1, 1).rotateX(-0.2), mat.hair, head, [0, 0.11, -0.012], { ...SKIN, flow: 'fall' });
  // the hat: a brim that turns up at the edge, a crown with a dent, its band and a feather
  part('brim', lathe([[0.001, 0.0], [0.12, 0.0], [0.24, -0.005], [0.285, 0.012], [0.3, 0.03], [0.302, 0.036], [0.288, 0.02], [0.24, 0.005], [0.12, 0.01], [0.001, 0.01]], 32), mat.hat, head, [0, 0.185, 0], HAT);
  part('crown', lathe([[0.125, 0], [0.122, 0.09], [0.112, 0.145], [0.08, 0.165], [0.04, 0.152], [0.001, 0.16]], 24).scale(1, 1, 1.12), mat.hat, head, [0, 0.19, 0], HAT);
  part('band', new THREE.CylinderGeometry(0.127, 0.128, 0.032, 24, 1, true).scale(1, 1, 1.12), mat.scarf, head, [0, 0.21, 0], { ...CLOTH, scale: 0.8 });
  part('feather', new THREE.ConeGeometry(0.018, 0.2, 6).scale(1, 1, 0.3).rotateZ(0.9).rotateX(0.2), mat.feather, head, [0.17, 0.27, -0.03], { ...HAT, flow: 'fall', scale: 0.8 });
  // arms: sleeves with turned-back cuffs, hands with a thumb
  const arms = {};
  for (const s of [-1, 1]) {
    const L = s < 0 ? 'L' : 'R';
    const sh = pivot('shoulder' + L, torso, [s * 0.225, 0.49, 0]);
    part('shoulder' + L, new THREE.SphereGeometry(0.075, 12, 8), mat.coat, sh, [0, 0, 0], CLOTH);
    part('upper' + L, taper(0.07, 0.058, 0.3), mat.coat, sh, [0, 0, 0], CLOTH);
    const el = pivot('elbow' + L, sh, [0, -0.29, 0]);
    part('elbow' + L, new THREE.SphereGeometry(0.058, 10, 8), mat.coat, el, [0, 0, 0], CLOTH);
    part('fore' + L, taper(0.057, 0.05, 0.25), mat.coat, el, [0, 0, 0], CLOTH);
    part('cuff' + L, new THREE.CylinderGeometry(0.068, 0.062, 0.065, 14, 1, true), mat.lining, el, [0, -0.225, 0], { ...CLOTH, scale: 0.9 });
    const hand = pivot('hand' + L, el, [0, -0.27, 0]);
    part('hand' + L, merge([new THREE.SphereGeometry(0.042, 10, 8).scale(0.75, 1.25, 0.55).translate(0, -0.045, 0),
      new THREE.CapsuleGeometry(0.014, 0.035, 3, 6).rotateZ(s * 0.6).translate(s * 0.028, -0.035, 0.018)]), mat.skin, hand, [0, 0, 0], SKIN);
    arms[L] = { sh, el, hand, s };
  }
  // legs: thigh, knee, ankle; boots with a sole and a heel
  const legs = {};
  for (const s of [-1, 1]) {
    const L = s < 0 ? 'L' : 'R';
    const hp = pivot('hip' + L, hips, [s * 0.095, -0.03, 0]);
    part('thigh' + L, taper(0.078, 0.06, THIGH), mat.trousers, hp, [0, 0, 0], { ...CLOTH, scale: 1.3 });
    const kn = pivot('knee' + L, hp, [0, -THIGH, 0]);
    part('knee' + L, new THREE.SphereGeometry(0.06, 10, 8), mat.trousers, kn, [0, 0, 0], false);
    part('shin' + L, taper(0.058, 0.048, SHIN - 0.12), mat.trousers, kn, [0, 0, 0], { ...CLOTH, scale: 1.2 });
    const an = pivot('ankle' + L, kn, [0, -SHIN, 0]);
    part('boot' + L, merge([taper(0.062, 0.056, 0.17).translate(0, 0.15, 0), new THREE.CapsuleGeometry(0.048, 0.12, 4, 10).rotateX(Math.PI / 2).scale(1.05, 0.8, 1).translate(0, -0.03, 0.045)]),
      mat.boots, an, [0, 0, 0], HIDE);
    part('sole' + L, merge([new THREE.BoxGeometry(0.1, 0.02, 0.24).translate(0, -0.063, 0.05), new THREE.BoxGeometry(0.085, 0.03, 0.06).translate(0, -0.055, -0.045)]), mat.sole, an, [0, 0, 0], false);
    legs[L] = { hp, kn, an, s };
  }
  // the lantern, hanging from the right hand: bail, cap, glass in its cage, base
  const lan = pivot('lantern', rig.handR, [0, -0.08, 0]);
  part('bail', new THREE.TorusGeometry(0.05, 0.006, 6, 16, Math.PI), mat.brass, lan, [0, -0.03, 0], METAL);
  part('cap', merge([new THREE.ConeGeometry(0.07, 0.06, 10), new THREE.CylinderGeometry(0.012, 0.012, 0.03, 6).translate(0, 0.04, 0)]), mat.brass, lan, [0, -0.1, 0], METAL);
  part('glass', new THREE.CylinderGeometry(0.05, 0.05, 0.13, 10), mat.glass, lan, [0, -0.2, 0], { ...METAL, scale: 0.7 });
  part('cage', merge([0, 1, 2, 3].map((k) => new THREE.CylinderGeometry(0.006, 0.006, 0.15, 4).translate(Math.cos(k * Math.PI / 2 + 0.785) * 0.058, 0, Math.sin(k * Math.PI / 2 + 0.785) * 0.058))), mat.brass, lan, [0, -0.2, 0], METAL);
  part('base', new THREE.CylinderGeometry(0.068, 0.062, 0.03, 10), mat.brass, lan, [0, -0.285, 0], METAL);
  const lantern = new THREE.PointLight(new THREE.Color().setRGB(1, 0.6, 0.28), 4, 14, 2);
  lantern.position.set(0, -0.2, 0); lan.add(lantern);

  // ---- the walk and the rest ----------------------------------------------------------------
  const S = { hipY: HIP - 0.02, prevYaw: null, turn: 0, landing: 0, wasAir: false, airT: 0, swingA: 0, swingV: 0, look: [0, 0], idle: 0, idleAim: 0, raise: 0, t: 0 };
  const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const spring = (o, key, vkey, target, k, c, dt) => { o[vkey] += dt * (k * (target - o[key]) - c * o[vkey]); o[key] += dt * o[vkey]; };
  function reset() { Object.assign(S, { hipY: HIP - 0.02, prevYaw: null, turn: 0, landing: 0, wasAir: false, swingA: 0, swingV: 0, raise: 0 }); for (const p of Object.values(panels)) { p.a = p.v = 0; } for (const t of tails) t.ax = t.vx = t.az = t.vz = 0; }

  // a two-bone leg reaching (dz forward, dy up) from its hip joint: [thigh, knee] rotations
  function reach(dz, dy) {
    const d = Math.min(THIGH + SHIN - 1e-3, Math.max(0.25, Math.hypot(dz, dy)));
    const knee = Math.PI - Math.acos(Math.min(1, Math.max(-1, (THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN))));
    const inner = Math.acos(Math.min(1, Math.max(-1, (THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d))));
    return [-(Math.atan2(dz, -dy) + inner), knee];
  }

  function pose(dt, me, { lookAt = null, night = false, wind = [0.6, 0.2] } = {}) {
    S.t += dt;
    const v = me.speed, w = smoothstep(0.05, 0.7, v), run = smoothstep(2.2, 5, v);
    const cy = Math.cos(me.yaw), sy = Math.sin(me.yaw);
    // turning: how fast the body turns, for the bank and the cloth
    if (S.prevYaw === null) S.prevYaw = me.yaw;
    const yawRate = dt > 0 ? wrap(me.yaw - S.prevYaw) / dt : 0; S.prevYaw = me.yaw;
    S.turn += (Math.max(-3, Math.min(3, yawRate)) - S.turn) * Math.min(1, dt * 6);
    if (S.wasAir && !me.air) S.landing = Math.min(1, 0.5 + Math.abs(me.vyLand || 0) / 8);
    S.wasAir = me.air;
    S.landing = Math.max(0, S.landing - dt * 3.5);
    S.airT = me.air ? Math.min(1, S.airT + dt * 6) : Math.max(0, S.airT - dt * 8);

    // the feet: planted through the stance, lifted through the swing
    const C = cycle(v), duty = 0.62 - 0.24 * run, stride = duty * C, lift = 0.1 + 0.12 * run;
    const ground = (x, z) => { const wx = me.x + cy * x + sy * z, wz = me.z - sy * x + cy * z; return Math.max(height(wx, wz), me.y - 0.15) - me.y; };   // (wading: the feet stay under the body)
    const feet = {};
    for (const [L, leg] of Object.entries(legs)) {
      const u = (((me.phase + (leg.s > 0 ? Math.PI : 0)) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (2 * Math.PI);
      let z, up;
      let heel = 0;                                                                  // the heel rising as the foot rolls off its toe
      if (u < duty) { const t = u / duty; z = stride * (0.42 - t); heel = 0.09 * smoothstep(0.55, 1, t) * (1 + run); up = heel; }
      else { const t = (u - duty) / (1 - duty); z = stride * (-0.58 + t * t * (3 - 2 * t)); up = lift * Math.sin(Math.PI * t) + 0.09 * (1 + run) * Math.max(0, 1 - t * 4); }
      z = w * z + (1 - w) * (leg.s > 0 ? -0.04 : 0.06);                  // standing: one foot a little ahead
      up *= w;
      const gy = ground(leg.s * 0.1, z);
      const slope = (ground(leg.s * 0.1, z + 0.12) - ground(leg.s * 0.1, z - 0.12)) / 0.24;
      feet[L] = { z, y: gy + ANKLE + up, slope, stance: u < duty, roll: Math.min(0.6, heel * 6) * w };
    }
    S.feet = feet;
    // the hips: as high as the stride allows, down as far as the lower foot needs
    // (the rise and fall of the walk comes of it: lowest with both feet down and apart)
    let hip = Infinity;
    for (const f of Object.values(feet)) hip = Math.min(hip, f.y + 0.03 + Math.sqrt(Math.max(0, (0.993 * (THIGH + SHIN)) ** 2 - f.z * f.z)));
    hip -= 0.02 * w + 0.07 * run + 0.18 * S.landing * (1 - S.airT);
    S.hipY += (hip - S.hipY) * Math.min(1, dt * 14);
    if (dt === 0) S.hipY = hip;
    hips.position.y = S.hipY;
    for (const [L, leg] of Object.entries(legs)) {
      const f = feet[L];
      let [th, kn] = reach(f.z, f.y - (S.hipY - 0.03));
      th = th * (1 - S.airT) + (-0.75 + (leg.s > 0 ? 0.25 : -0.1)) * S.airT;          // the jump: legs tucked
      kn = kn * (1 - S.airT) + 1.2 * S.airT;
      leg.hp.rotation.x = th; leg.kn.rotation.x = kn;
      leg.an.rotation.x = -(th + kn) - Math.atan(f.slope) * (1 - S.airT) + (f.stance ? f.roll : 0.25 * w) + 0.3 * S.airT;
      leg.hp.rotation.z = -leg.s * 0.03;
    }
    // the body: leans into a run, banks into a turn, twists against the stride, breathes
    const zl = (feet.L.z + 0.08 * stride) / Math.max(stride / 2, 1e-3);               // −1 … 1: the left foot back … ahead
    hips.rotation.y = 0.1 * w * zl;
    hips.rotation.z = 0.035 * w * Math.sin(me.phase);
    torso.rotation.x = 0.04 * w + 0.2 * run + 0.15 * S.landing;
    torso.rotation.y = -0.16 * w * zl;
    torso.rotation.z = Math.max(-0.25, Math.min(0.25, -S.turn * v * 0.04));
    const breath = 1 + 0.012 * Math.sin(S.t * (1.6 + 1.6 * run));
    coatMesh.scale.set(1 + (breath - 1) * 0.5, breath, 1 + (breath - 1) * 1.5);
    // the arms: against the legs; the lantern arm steadier, and held up when standing at night
    S.raise += ((night && v < 0.3 && !me.air ? 1 : 0) - S.raise) * Math.min(1, dt * 2);
    for (const [L, a] of Object.entries(arms)) {
      const same = L === 'L' ? zl : -zl, lanternArm = L === 'R';
      let swing = same * (0.32 * w + 0.35 * run) * (lanternArm ? 0.4 : 1);
      let elbow = -(0.12 + 0.25 * w + 0.75 * run) * (lanternArm ? 0.7 : 1);
      if (lanternArm) { swing = swing * (1 - S.raise) - 0.95 * S.raise; elbow = elbow * (1 - S.raise) - 0.7 * S.raise; }
      a.sh.rotation.x = swing - 0.5 * S.airT;
      a.sh.rotation.z = a.s * (0.1 + 0.08 * run + 0.4 * S.airT + (lanternArm ? 0.45 * S.raise : 0));   // out from the coat
      a.el.rotation.x = elbow;
      a.hand.rotation.x = lanternArm ? 0 : -0.1;
    }
    // the lantern swings as a pendulum driven by the hand, and hangs straight whatever the arm does
    S.swingV += dt * (-14 * Math.sin(S.swingA) - 2 * S.swingV + 3 * w * Math.cos(me.phase) - 2 * S.turn * w);
    S.swingA += dt * S.swingV;
    rig.lantern.rotation.x = S.swingA - arms.R.sh.rotation.x - arms.R.el.rotation.x - torso.rotation.x;
    // the head: to something worth a look, or idly about; steady against the twist
    let aim = null;
    if (lookAt) {
      const hx = me.x, hy = me.y + 1.65, hz = me.z, dx = lookAt.x - hx, dz = lookAt.z - hz;
      const lx = cy * dx - sy * dz, lz = sy * dx + cy * dz;                         // into the body's frame
      const yaw = Math.atan2(lx, lz);
      if (Math.abs(yaw) < 1.9) aim = [Math.max(-1.1, Math.min(1.1, yaw)), Math.max(-0.5, Math.min(0.4, Math.atan2(hy - lookAt.y, Math.hypot(dx, dz))))];
    }
    if (!aim) {
      S.idle -= dt;
      if (S.idle < 0) { S.idle = 2.5 + 4 * Math.random(); S.idleAim = v < 0.3 ? (Math.random() - 0.5) * 1.2 : (Math.random() - 0.5) * 0.4; }
      aim = [S.idleAim * (1 - 0.6 * w), 0.05 * w];
    }
    S.look[0] += (aim[0] - S.look[0]) * Math.min(1, dt * 3); S.look[1] += (aim[1] - S.look[1]) * Math.min(1, dt * 3);
    neck.rotation.y = 0.4 * S.look[0] - 0.5 * torso.rotation.y;
    head.rotation.y = 0.6 * S.look[0] - 0.5 * torso.rotation.y - hips.rotation.y * 0.5;
    head.rotation.x = S.look[1] - 0.6 * torso.rotation.x + 0.02 * Math.sin(S.t * 0.7);
    // the cloth: the coat's panels follow the thighs, trail with the speed and the wind, flare in a jump
    const fw = cy * wind[1] + sy * wind[0], sw = cy * wind[0] - sy * wind[1];        // the wind ahead and across
    const gust = 0.5 + 0.5 * Math.sin(S.t * 1.7) * Math.sin(S.t * 0.53 + 1);
    const drag = 0.06 * v + 0.08 * run - 0.12 * fw * gust;
    for (const p of Object.values(panels)) {
      const th = (p.side < 0 ? legs.L : legs.R).hp.rotation.x;
      const target = (p.front ? Math.min(0, th) * 0.6 : Math.max(0, th) * 0.6) + drag * (p.front ? 0.7 : 1.2)
        + S.airT * (p.front ? -0.3 : 0.3) + (p.front ? 0 : 0.04 * Math.sin(S.t * 2.3 + p.side));
      spring(p, 'a', 'v', target, 90, 9, Math.min(dt, 0.033));
      p.p.rotation.x = p.a;
      p.p.rotation.z = p.side * (0.04 + 0.12 * S.airT) + 0.05 * sw * gust;
    }
    // the scarf's ends stream behind
    for (const t of tails) {
      const flutter = Math.sin(S.t * (7 + t.s) + t.s) * (0.08 + 0.12 * Math.min(1, v / 5)) * (0.5 + gust);
      spring(t, 'ax', 'vx', 0.12 + 0.16 * v + 0.3 * S.airT - 0.4 * fw * gust + flutter, 60, 6, Math.min(dt, 0.033));
      spring(t, 'az', 'vz', t.s * 0.08 - 0.25 * S.turn * Math.min(1, v / 3) + 0.4 * sw * gust + 0.5 * flutter, 60, 6, Math.min(dt, 0.033));
      t.p.rotation.x = Math.min(1.15, t.ax); t.p.rotation.z = t.az;
    }
  }

  function setCoat(name) {
    const c = COATS[name]; if (!c) return;
    mat.coat.color.setRGB(...c.coat); mat.scarf.color.setRGB(...c.scarf);
  }
  return { group, rig, body, lantern, pose, reset, setCoat, materials: mat, state: S };
}
