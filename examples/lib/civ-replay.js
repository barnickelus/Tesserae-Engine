/**
 * civ-replay: a valley that ran itself, played back in paint.
 *
 * The history comes from project-synapse's civ-world experiment (experiments/civ-world/world.py, exported season
 * by season by replay.py): six villages, their people, weather, harvests and hungers, raids, deeds, the stories
 * people tell and how those drift, the customs that grow from them, and a stranger from beyond the hills. This
 * plays it in the painted valley:
 *
 *   the land      each village where its land is: two by a stream that comes down from the rim, one on the lake
 *                 shore (its coast), two on high ground, one in the woods. Houses as many as its people need,
 *                 and its people about the green (children smaller), in their village's colour.
 *   the seasons   spring green, summer gold, autumn rust, winter frost; the season's weather as the world had
 *                 it (a flood or a storm as rain, bitter cold as snow, a drought as a hard clear light); the
 *                 stream up in a flood.
 *   the customs   a feast's pole on the green, and each spring a fire and the village round it; a rite's stone
 *                 with its lamps, lit and walked round in the season it is meant to keep the weather off; a
 *                 taboo's barred posts on the side toward the village it won't trade with.
 *   what happens  a raid: a band in the raiders' colour comes over the fields, and smoke goes up; the
 *                 stranger: the wayfarer walks in, stays the year, and walks off over the hills.
 *   the eye       goes where the story is (the season's weightiest event), or where you send it. The painting
 *                 is found there and lost elsewhere, as it is round the wayfarer.
 *   the panel     the year and the season; the true record as it happens; and what the village in view holds
 *                 to be so: how many hold it, how one of them came to know it, and whether it happened,
 *                 drifted from what happened, never happened, or is a judgment.
 *
 *   const sites = civSites(data, terrain);                 // before the trees, so the woods leave room
 *   const civ = createCivReplay(THREE, { data, sites, ... });
 *   civ.update(dt);                                        // each frame: plays on, moves the eye (me, cam)
 *   civ.seek(season);                                      // jump to a season (0 … years × 4 − 1)
 *
 * It only reads the export. Nothing the villagers believe is evidence about the real world.
 */

/** The stream: from the rim in the north-west down to the lake. */
export const RIVER_COURSE = [[-132, 44], [-112, 34], [-92, 22], [-76, 8], [-62, -4], [-50, -14], [-40, -21], [-33, -26]];
export function polyDist(pts, x, z) {
  let best = 1e9;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}

/** Village colours: coats and the raiders' band, one per village. */
const COLOURS = [[0.36, 0.1, 0.05], [0.06, 0.16, 0.26], [0.3, 0.24, 0.07], [0.08, 0.17, 0.12], [0.2, 0.07, 0.17], [0.1, 0.1, 0.12],
  [0.35, 0.18, 0.05], [0.15, 0.2, 0.25]];
const BUILD = {                    // walls, roof, by the land: timber and thatch, stone and slate, whitewash, logs and shingle
  river: { walls: [0.5, 0.45, 0.36], roof: [0.42, 0.33, 0.17], pitch: 1.0 },
  hill: { walls: [0.4, 0.38, 0.35], roof: [0.17, 0.17, 0.2], pitch: 0.75 },
  coast: { walls: [0.74, 0.72, 0.66], roof: [0.38, 0.3, 0.16], pitch: 0.9 },
  forest: { walls: [0.28, 0.18, 0.1], roof: [0.22, 0.15, 0.09], pitch: 1.1 },
};
const PRIORITY = { stranger: 9, custom: 7, raid: 6, settlers: 5, sickness: 5, deed: 4, rite: 3, famine: 3, disaster: 2 };
export const MARK_COLOUR = { true: '#9fc58a', drifted: '#e9c58f', false: '#e58d76', opinion: '#a9b6d8' };

/**
 * Where each village stands, by its land. `terrain`: { height, lakeDist, riverDist, pathDist, woods, tower, worldR }.
 * Greedy, in the villages' order: the best-scoring flat spot of its kind, clear of the path, the start, the tower
 * and the villages already placed.
 */
export function civSites(data, T) {
  const slope = (x, z) => Math.hypot(T.height(x + 2, z) - T.height(x - 2, z), T.height(x, z + 2) - T.height(x, z - 2)) / 4;
  const score = {
    river: (x, z) => { const d = T.riverDist(x, z); return d < 10 || d > 15 ? -1e9 : -Math.abs(d - 12) * 0.3; },
    coast: (x, z) => { const d = T.lakeDist(x, z); return d < 9 || d > 14 ? -1e9 : -Math.abs(d - 11) * 0.3; },
    hill: (x, z) => T.height(x, z) * 0.6,
    forest: (x, z) => (T.woods(x, z) < 0.54 ? -1e9 : T.woods(x, z) * 20),
  };
  const chosen = [];
  for (const v of data.villages) {
    let best = null, bs = -1e9;
    for (let x = -105; x <= 105; x += 3) for (let z = -105; z <= 105; z += 3) {
      if (Math.hypot(x, z) > T.worldR - 30 || T.pathDist(x, z) < 10 || Math.hypot(x, z - 4) < 20) continue;
      if (Math.hypot(x - T.tower[0], z - T.tower[1]) < 22 || T.lakeDist(x, z) < 9 || T.riverDist(x, z) < 9) continue;
      if (chosen.some((c) => Math.hypot(c.x - x, c.z - z) < 38)) continue;
      const sl = slope(x, z);
      if (sl > 0.22) continue;
      const s = score[v.terrain](x, z) - sl * 12 - Math.hypot(x, z) * 0.02;
      if (s > bs) { bs = s; best = { x, z }; }
    }
    best = best || { x: 0, z: 40 };
    chosen.push({ ...best, r: 13, terrain: v.terrain });
  }
  return chosen;
}

export function createCivReplay(THREE, { data, sites, scene, brush, partOf, painted, height, riverDist, lakeDist, brushes,
  wx, WEATHERS, setScene, me, cam, wayfarer, materials, river, others = [] }) {
  const N = data.seasons.length, Y = data.years, names = data.season_names;
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...c), roughness: 0.85, ...o });
  const rand = ((s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(data.seed * 977 + 3);
  const { STONE, FOLIAGE, GRASS } = brushes;
  const CLOTH = { speed: [0.55, 0.15], texture: [0.6, 0.15], impasto: [0.35, 0.15], curve: [0.2, 0.2] };
  const flat = (x, z, r) => Math.min(...[[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => height(x + a, z + b)));
  // a few seasons' worth of weather the world didn't have presets for
  WEATHERS.frost = { ...WEATHERS.clear, cloud: 0.4, snowCover: 0.55, hum: 0.7, vis: 180 };
  WEATHERS.drought = { ...WEATHERS.clear, cloud: 0.05, hum: 0.2, vis: 150, exposure: 1.05 };
  WEATHERS.storm = { ...WEATHERS.rain, cloud: 1, sun: 0.08, vis: 90, hum: 1.6 };

  // ---- the villages -----------------------------------------------------------------------------
  const maxLiving = data.villages.map((_, i) => Math.max(...data.seasons.map((s) => s.living[i])));
  const villages = data.villages.map((v, i) => {
    const site = sites[i], b = BUILD[v.terrain] || BUILD.river, colour = COLOURS[i % COLOURS.length];
    const group = new THREE.Group(); scene.add(group);
    const y0 = height(site.x, site.z);
    const mats = { walls: M(b.walls, { roughness: 0.95 }), roof: M(b.roof, { roughness: 1 }), dark: M([0.05, 0.035, 0.03]), coat: M(colour),
      skin: M([0.55, 0.37, 0.27], { roughness: 0.6 }), legs: M([0.14, 0.12, 0.1]) };
    // houses round a green, as many as it ever needs; shown as many as it needs now
    const houses = [], need = Math.min(14, Math.ceil(maxLiving[i] / 4));
    for (let k = 0, tries = 0; houses.length < need && tries < 300; tries++, k++) {
      const a = (k * 2.399) % (Math.PI * 2), r = 7 + 5 * ((k * 0.618) % 1) + Math.floor(k / 9) * 4;
      const x = site.x + Math.cos(a) * r, z = site.z + Math.sin(a) * r;
      if (lakeDist(x, z) < 4 || riverDist(x, z) < 4.5 || houses.some((h) => Math.hypot(h.x - x, h.z - z) < 5.2)) continue;
      const w = 3.2 + 1.2 * rand(), d = 2.6 + 0.6 * rand(), h = 2.1 + 0.3 * rand();
      const yb = flat(x, z, 2.2);
      const house = new THREE.Group();
      house.position.set(x, yb, z); house.rotation.y = -a + Math.PI / 2 + (rand() - 0.5) * 0.4;
      const walls = new THREE.Mesh(new THREE.BoxGeometry(w, h + 1.2, d).translate(0, (h - 1.2) / 2, 0), mats.walls);
      const rg = new THREE.CylinderGeometry(1, 1, w + 0.6, 3).rotateZ(Math.PI / 2).rotateX(Math.PI).scale(1, b.pitch * 1.3, (d / 2 + 0.35) / 0.866)
        .translate(0, h + 0.55 * b.pitch, 0);
      const roof = new THREE.Mesh(rg, mats.roof);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.5, 0.1).translate(0, 0.75, d / 2 + 0.03), mats.dark);
      for (const m of [walls, roof, door]) { m.castShadow = m.receiveShadow = true; house.add(m); }
      group.add(house);
      house.updateMatrixWorld(true);
      painted(walls, walls.geometry, [{ dist: 32, opts: { scale: 1.8, last: 3, brush: STONE, flow: 'fall', turn: 0.2 } },
        { dist: 110, opts: { scale: 5, last: 1, brush: STONE } }, { dist: Infinity, opts: { scale: 12, last: 1, brush: STONE } }], `civ-walls-${i}-${houses.length}`);
      painted(roof, rg, [{ dist: 32, opts: { scale: 1.8, last: 3, brush: GRASS, flow: 'fall', stretch: 1.6, turn: 0.15 } },
        { dist: 110, opts: { scale: 5, last: 1, brush: GRASS, flow: 'fall' } }, { dist: Infinity, opts: { scale: 12, last: 1, brush: GRASS } }], `civ-roof-${i}-${houses.length}`);
      houses.push({ x, z, y: yb, group: house, a });
    }
    // the people about the green (one figure for about three), children smaller
    const people = [];
    for (let k = 0; k < 14; k++) {
      const g = figure(mats, `civ-fig-${i}`);
      g.visible = false; group.add(g);
      const a = rand() * 6.28, r = 3 + 6 * rand();
      people.push({ g, x: site.x + Math.cos(a) * r, z: site.z + Math.sin(a) * r, tx: 0, tz: 0, wait: rand() * 3, ph: rand() * 6, child: false, yaw: 0 });
    }
    // customs: a feast's pole, a rite's stone and lamps, a taboo's barred posts
    const pole = new THREE.Group(); pole.position.set(site.x, flat(site.x, site.z, 1), site.z); group.add(pole);
    const poleM = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 6, 8).translate(0, 3, 0), M([0.4, 0.3, 0.18]));
    pole.add(poleM);
    painted(poleM, poleM.geometry, [{ dist: 40, opts: { scale: 0.8, last: 3, brush: STONE, flow: 'fall' } }], `civ-pole-${i}`);
    for (let k = 0; k < 6; k++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.06, 3.2, 0.12).translate(0, -1.6, 0), M(k % 2 ? colour : [0.75, 0.68, 0.5], { side: THREE.DoubleSide }));
      rib.position.set(0, 5.9, 0); rib.rotation.set(0.45, (k / 6) * Math.PI * 2, 0, 'YXZ'); pole.add(rib);
    }
    const fire = new THREE.Group(); fire.position.set(site.x + 2.5, flat(site.x + 2.5, site.z, 1), site.z + 1.5); group.add(fire);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.6, 8).translate(0, 0.8, 0), M([1, 0.5, 0.15], { emissive: new THREE.Color().setRGB(1, 0.42, 0.1), emissiveIntensity: 4 }));
    const logs = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.3, 10).translate(0, 0.15, 0), M([0.12, 0.08, 0.05]));
    const fireLight = new THREE.PointLight(new THREE.Color().setRGB(1, 0.55, 0.25), 6, 22, 2); fireLight.position.y = 1.4;
    fire.add(flame, logs, fireLight);
    const sa = Math.atan2(site.z, site.x) + Math.PI * 0.85, stx = site.x + Math.cos(sa) * 9, stz = site.z + Math.sin(sa) * 9;
    const stone = new THREE.Group(); stone.position.set(stx, flat(stx, stz, 1) - 0.2, stz); group.add(stone);
    const stoneM = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.6, 0.55, 2, 4, 2).translate(0, 1.3, 0), M([0.35, 0.33, 0.3]));
    stone.add(stoneM);
    painted(stoneM, stoneM.geometry, [{ dist: 40, opts: { scale: 1, last: 3, brush: STONE, flow: 'fall' } }], `civ-stone-${i}`);
    const lamps = [0, 1, 2].map((k) => {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), M([1, 0.8, 0.45], { emissive: new THREE.Color().setRGB(1, 0.6, 0.25), emissiveIntensity: 0 }));
      const a = (k / 3) * Math.PI * 2; l.position.set(Math.cos(a) * 1.4, 0.35, Math.sin(a) * 1.4); stone.add(l); return l;
    });
    const stoneLight = new THREE.PointLight(new THREE.Color().setRGB(1, 0.65, 0.3), 0, 14, 2); stoneLight.position.y = 1; stone.add(stoneLight);
    const bars = {};
    data.villages.forEach((o, j) => {
      if (j === i) return;
      const dx = sites[j].x - site.x, dz = sites[j].z - site.z, l = Math.hypot(dx, dz), px = site.x + dx / l * 15, pz = site.z + dz / l * 15;
      const g = new THREE.Group(); g.position.set(px, flat(px, pz, 1), pz); g.rotation.y = -Math.atan2(dz, dx) + Math.PI / 2; group.add(g);
      const red = M([0.32, 0.07, 0.04]);
      for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 2.2, 6).translate(s * 1.1, 1.1, 0), red); g.add(p); }
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.14).translate(0, 1.6, 0).rotateZ(0.25), red); g.add(bar);
      const bar2 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.14).translate(0, 1.6, 0).rotateZ(-0.25), red); g.add(bar2);
      g.visible = false; bars[o.name] = g;
    });
    // smoke, for a raid
    const smoke = new THREE.Group(); group.add(smoke);
    const puffs = [];
    for (let k = 0; k < 2; k++) {
      const h = houses[k] || { x: site.x, z: site.z, y: y0 };
      for (let j = 0; j < 6; j++) {
        const p = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), M([0.16, 0.15, 0.15], { transparent: true, opacity: 0.6, roughness: 1, depthWrite: false }));
        p.userData = { x: h.x, z: h.z, y: h.y + 3, j };
        smoke.add(p); puffs.push(p);
      }
    }
    const embers = new THREE.PointLight(new THREE.Color().setRGB(1, 0.4, 0.12), 0, 26, 2); embers.position.set(site.x, y0 + 3, site.z); group.add(embers);
    smoke.visible = false;
    return { ...v, site, y: y0, group, mats, houses, people, pole, fire, flame, fireLight, stone, lamps, stoneLight, bars, smoke, puffs, embers, colour };
  });
  // a raiding band, in the raiders' colour
  const band = { group: new THREE.Group(), people: [], from: null, to: null, t: 0 };
  scene.add(band.group);
  const bandMats = data.villages.map((_, i) => villages[i].mats);
  for (let k = 0; k < 7; k++) { const g = figure(villages[0].mats, 'civ-fig-band'); band.group.add(g); band.people.push({ g, off: [(rand() - 0.5) * 6, (rand() - 0.5) * 6], ph: rand() * 6 }); }
  band.group.visible = false;

  function figure(mats, key) {
    const g = new THREE.Group();
    const parts = [
      ['coat', new THREE.ConeGeometry(0.32, 1.1, 10, 1, true).translate(0, 0.95, 0), mats.coat, { brush: CLOTH, flow: 'fall', scale: 0.9 }],
      ['chest', new THREE.CylinderGeometry(0.17, 0.24, 0.45, 10).translate(0, 1.55, 0), mats.coat, { brush: CLOTH, flow: 'fall', scale: 0.9 }],
      ['head', new THREE.SphereGeometry(0.13, 10, 8).translate(0, 1.92, 0), mats.skin, { brush: STONE, flow: 'contour', scale: 0.6 }],
      ['legL', new THREE.CylinderGeometry(0.06, 0.05, 0.5, 6).translate(0, -0.25, 0), mats.legs, null],
      ['legR', new THREE.CylinderGeometry(0.06, 0.05, 0.5, 6).translate(0, -0.25, 0), mats.legs, null],
    ];
    for (const [name, geo, mat, paint] of parts) {
      const m = new THREE.Mesh(geo, mat); m.castShadow = true;
      if (name.startsWith('leg')) { m.position.set(name === 'legL' ? -0.1 : 0.1, 0.5, 0); g.userData[name] = m; }
      g.add(m);
      if (paint) brush.add(m, partOf(geo), { ...paint, last: 3, key: `${key}-${name}` });
    }
    g.userData.coat = g.children[0]; g.userData.chest = g.children[1];
    return g;
  }

  // ---- the stream -------------------------------------------------------------------------------
  // ---- playing ----------------------------------------------------------------------------------
  const S = { at: 0, season: -1, playing: true, speed: 1, follow: true, focus: 0, held: 0, clock: 0, last: null, events: [] };
  const SEASON_SECONDS = 3;
  const yearOf = (t) => Math.floor(t / 4);
  const active = (c, year) => c.began <= year && (c.ended === null || year < c.ended);
  const stranger = data.stranger;
  const st = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, phase: 0, air: false };

  function weightiest(s) {
    let best = null;
    for (const e of s.events || []) {
      const w = (PRIORITY[e.kind] || 1) + (e.dead || 0) * 0.3;
      if (!best || w > best.w) best = { w, e };
    }
    return best && best.w >= 3 ? best.e : null;
  }
  function believedAt(t) {                                         // the latest winter at or before t
    const w = Math.floor((t + 1) / 4) * 4 - 1;
    return w >= 0 ? data.seasons[w].believed : null;
  }

  function enter(t) {                                              // a new season: weather, customs, people
    const s = data.seasons[t], year = yearOf(t), season = names[t % 4];
    S.season = t; S.last = s;
    for (const e of s.events || []) S.events.unshift({ t, ...e });
    S.events.length = Math.min(S.events.length, 60);
    if (S.follow) { const e = weightiest(s); if (e) { S.focus = e.village; S.held = 0; } else if ((S.held += 1) > 6) { S.focus = (S.focus + 1) % villages.length; S.held = 0; } }
    // the weather as the world had it, and the light of the season
    const wmap = { fair: season === 'winter' ? 'frost' : 'clear', drought: 'drought', flood: 'rain', storm: 'storm', 'bitter cold': 'snow' };
    let weather = wmap[s.weather] || 'clear';
    const here = (s.events || []).filter((e) => e.village === S.focus);
    if (here.some((e) => e.kind === 'sickness')) weather = 'fog';
    const feast = data.customs.some((c) => c.kind === 'feast' && c.village === S.focus && active(c, year)) && season === 'spring';
    const rite = data.customs.some((c) => c.kind === 'rite' && c.village === S.focus && active(c, year) && c.season === season) || here.some((e) => e.kind === 'rite');
    const raid = here.some((e) => e.kind === 'raid');
    const time = raid ? 'night' : feast || rite ? 'dusk' : season === 'winter' ? 'dawn' : 'day';
    setScene({ time, weather });
    const tint = { spring: [[1, 1, 1], [1, 1, 1]], summer: [[1.1, 1.03, 0.82], [1.05, 1.02, 0.85]], autumn: [[1.18, 0.95, 0.68], [1.55, 0.85, 0.35]],
      winter: [[0.92, 0.92, 0.98], [0.7, 0.62, 0.55]] }[season];
    const dry = s.weather === 'drought' ? [1.2, 1.05, 0.7] : [1, 1, 1];
    target.terrain = tint[0].map((v, k) => v * dry[k]); target.leaf = tint[1];
    target.river = s.weather === 'flood' ? 0.9 : 0;
    // the villages
    villages.forEach((v, i) => {
      const n = s.living[i], kids = s.children[i];
      const houses = Math.min(v.houses.length, Math.ceil(n / 4));
      v.houses.forEach((h, k) => { h.group.visible = k < houses; });
      const shown = Math.min(v.people.length, Math.ceil(n / 3)), small = Math.round(shown * kids / Math.max(1, n));
      v.people.forEach((p, k) => { p.g.visible = k < shown; p.child = k >= shown - small; p.g.scale.setScalar(p.child ? 0.62 : 1); });
      const cs = data.customs.filter((c) => c.village === i && active(c, year));
      v.pole.visible = cs.some((c) => c.kind === 'feast');
      v.stone.visible = cs.some((c) => c.kind === 'rite');
      for (const [name, g] of Object.entries(v.bars)) g.visible = cs.some((c) => c.kind === 'taboo' && c.other === name);
      v.feasting = season === 'spring' && v.pole.visible;
      v.riting = cs.some((c) => c.kind === 'rite' && c.season === season) || (s.events || []).some((e) => e.village === i && e.kind === 'rite');
      v.raided = (s.events || []).some((e) => e.village === i && e.kind === 'raid');
      v.smoke.visible = v.raided; v.smokeT = 0;
      v.fire.visible = v.feasting;
    });
    const r = (s.events || []).find((e) => e.kind === 'raid' && e.village === S.focus) || (s.events || []).find((e) => e.kind === 'raid');
    if (r && r.attacker !== undefined) {
      band.from = villages[r.attacker].site; band.to = villages[r.village].site; band.t = 0; band.group.visible = true;
      for (const p of band.people) { p.g.userData.coat.material = bandMats[r.attacker].coat; p.g.userData.chest.material = bandMats[r.attacker].coat; }
    } else band.group.visible = false;
    // the stranger: walks in in the season they came, stays the year, walks off over the hills
    if (stranger) {
      const v = villages[stranger.village], here = t >= stranger.arrived && t <= stranger.left;
      wayfarer.visible = here;
      st.leaving = t === stranger.left; st.arriving = t === stranger.arrived;
      const out = Math.atan2(v.site.z, v.site.x);
      st.from = [v.site.x + Math.cos(out) * 45, v.site.z + Math.sin(out) * 45];
      st.at = [v.site.x + 3, v.site.z - 2];
      st.T = 0;
    }
  }

  const target = { terrain: [1, 1, 1], leaf: [1, 1, 1], river: 0 };
  const cur = { terrain: [1, 1, 1], leaf: [1, 1, 1], river: 0 };
  function update(dt) {
    S.clock += dt;
    if (S.playing) S.at = Math.min(N - 1e-3, S.at + dt * S.speed / SEASON_SECONDS);
    const t = Math.floor(S.at);
    if (t !== S.season) enter(t);
    const k = 1 - Math.exp(-dt * 1.5);
    for (const key of ['terrain', 'leaf']) cur[key] = cur[key].map((v, i) => v + (target[key][i] - v) * k);
    cur.river += (target.river - cur.river) * k;
    materials.terrain.color.setRGB(...cur.terrain); materials.leaf.color.setRGB(...cur.leaf);
    if (river) river.position.y = cur.river;
    // the eye: to the village in view, slowly round it
    const v = villages[S.focus], ke = 1 - Math.exp(-dt * 1.2);
    me.x += (v.site.x - me.x) * ke; me.z += (v.site.z - me.z) * ke; me.y = height(me.x, me.z);
    if (S.clock - (S.dragged || -9) > 4) cam.yaw += dt * 0.05;
    // the people
    villages.forEach((vl, i) => {
      for (const p of vl.people) {
        if (!p.g.visible) continue;
        let tx, tz, sp = p.child ? 1.3 : 0.9;
        if (vl.feasting) {                                       // round the fire and the pole
          const a = p.ph + S.clock * 0.25, r = p.child ? 3.5 : 5.5; tx = vl.site.x + Math.cos(a) * r; tz = vl.site.z + Math.sin(a) * r;
        } else if (vl.riting) {                                  // walking round the stone with the lamps
          const a = p.ph + S.clock * 0.18, r = 3; tx = vl.stone.position.x + Math.cos(a) * r; tz = vl.stone.position.z + Math.sin(a) * r; sp = 0.6;
        } else if (vl.raided) {                                  // running for the houses
          const h = vl.houses[Math.floor(p.ph * 10) % Math.max(1, vl.houses.length)] || vl.site; tx = h.x; tz = h.z; sp = 2.6;
        } else {
          p.wait -= dt;
          if (p.wait < 0) { const a = rand() * 6.28, r = 2 + 9 * rand(); p.tx = vl.site.x + Math.cos(a) * r; p.tz = vl.site.z + Math.sin(a) * r; p.wait = 3 + 6 * rand(); }
          tx = p.tx; tz = p.tz;
        }
        walk(p, tx, tz, sp, dt);
      }
      if (vl.smoke.visible) {
        vl.smokeT += dt;
        for (const q of vl.puffs) {
          const u = ((S.clock * 0.25 + q.userData.j / 6) % 1);
          q.position.set(q.userData.x + Math.sin(u * 5 + q.userData.j) * 0.6 * u, q.userData.y + u * 8, q.userData.z + u * 1.5);
          q.scale.setScalar(0.35 + u * 1.3); q.material.opacity = 0.6 * (1 - u) * Math.min(1, u * 6);
        }
        vl.embers.intensity = 8 * (0.7 + 0.3 * Math.sin(S.clock * 9));
      } else vl.embers.intensity = 0;
      if (vl.fire.visible) { vl.flame.scale.set(1, 0.85 + 0.25 * Math.sin(S.clock * 11 + i), 1); vl.fireLight.intensity = 6 * (0.85 + 0.15 * Math.sin(S.clock * 13)); }
      const lit = vl.riting ? 1 : 0;
      for (const l of vl.lamps) l.material.emissiveIntensity = 4 * lit;
      vl.stoneLight.intensity = 5 * lit;
    });
    if (band.group.visible) {                                    // over the fields toward the village, then among the houses
      band.t = Math.min(1, band.t + dt * S.speed / (SEASON_SECONDS * 0.8));
      const u = band.t * band.t * (3 - 2 * band.t), bx = band.from.x + (band.to.x - band.from.x) * (0.35 + 0.6 * u), bz = band.from.z + (band.to.z - band.from.z) * (0.35 + 0.6 * u);
      for (const p of band.people) walk(p, bx + p.off[0], bz + p.off[1], 3, dt, true);
    }
    // the stranger
    if (stranger && wayfarer.visible) {
      st.T += dt * S.speed / SEASON_SECONDS;
      let tx = st.at[0], tz = st.at[1];
      if (st.arriving) { const u = Math.min(1, st.T * 1.4); tx = st.from[0] + (st.at[0] - st.from[0]) * u; tz = st.from[1] + (st.at[1] - st.from[1]) * u; }
      if (st.leaving) { const u = Math.min(1, st.T * 1.2); tx = st.at[0] + (st.from[0] - st.at[0]) * u; tz = st.at[1] + (st.from[1] - st.at[1]) * u; if (u >= 1) wayfarer.visible = false; }
      const dx = tx - st.x, dz = tz - st.z, d = Math.hypot(dx, dz);
      if (d > 30) { st.x = tx; st.z = tz; }
      const v = Math.min(d / Math.max(dt, 1e-3), 1.4 * Math.max(1, S.speed));
      st.speed += ((d > 0.05 ? Math.min(v, 2.2) : 0) - st.speed) * Math.min(1, dt * 5);
      if (d > 0.05) { st.yaw = Math.atan2(dx, dz); const s = Math.min(d, v * dt); st.x += dx / d * s; st.z += dz / d * s; }
      st.y = height(st.x, st.z); st.phase += st.speed * dt / 1.4 * Math.PI * 2;
      wayfarer.position.set(st.x, st.y, st.z); wayfarer.rotation.y = st.yaw;
      wayfarer.userData.pose?.(dt, st);
    }
  }
  function walk(p, tx, tz, sp, dt, run = false) {
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    let moving = d > 0.3;
    if (d > 25) { p.x = tx; p.z = tz; moving = false; }
    if (moving) { const s = Math.min(d, sp * dt); p.x += dx / d * s; p.z += dz / d * s; const want = Math.atan2(dx, dz); p.yaw += Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw)) * Math.min(1, dt * 6); }
    p.ph += dt * (moving ? sp * 4 : 0);
    const sw = moving ? Math.sin(p.ph) * (run ? 0.8 : 0.5) : 0;
    p.g.userData.legL.rotation.x = sw; p.g.userData.legR.rotation.x = -sw;
    const bob = moving ? Math.abs(Math.cos(p.ph)) * 0.04 : 0;
    p.g.position.set(p.x, height(p.x, p.z) + bob * (p.child ? 0.6 : 1), p.z); p.g.rotation.y = p.yaw;
  }

  // ---- the panel --------------------------------------------------------------------------------
  const el = document.createElement('div'); el.id = 'civ';
  const css = document.createElement('style');
  css.textContent = `
    #civ { position: fixed; top: 12px; right: 12px; width: 340px; max-height: calc(100vh - 24px); overflow: auto; padding: 10px 12px;
      border-radius: 8px; background: rgba(22,16,10,.78); border: 1px solid rgba(255,230,200,.12); font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: #e7e0d4; }
    #civ h3 { margin: 0; font-size: 15px; color: #e9c58f; font-weight: 600; font-variant-numeric: tabular-nums; }
    #civ h4 { margin: 10px 0 2px; font-size: 13px; color: #f0e2c8; }
    #civ h5 { margin: 10px 0 4px; font-size: 11px; color: #bfae95; letter-spacing: .08em; text-transform: uppercase; font-weight: 600; }
    #civ button, #civ select { font: inherit; color: #eadfcf; background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.16); border-radius: 6px; padding: 3px 9px; margin: 6px 4px 0 0; cursor: pointer; }
    #civ button[aria-pressed="true"] { background: rgba(233,197,143,.22); border-color: rgba(233,197,143,.5); }
    #civ input[type=range] { width: 100%; margin: 8px 0 2px; accent-color: #e9c58f; }
    #civ ul { list-style: none; margin: 0; padding: 0; }
    #civ li { margin: 0 0 7px; }
    #civ .v { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
    #civ .v button { margin: 0; padding: 2px 7px; }
    #civ .v i { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 5px; }
    #civ .mark { font-size: 11px; white-space: nowrap; }
    #civ .how, #civ .began, #civ .meta { color: #b8ab98; font-size: 11px; }
    #civ .chron li { color: #d9cdb8; }
    #civ .chron .yr { color: #9d907d; font-variant-numeric: tabular-nums; }
    #civ .note { color: #9d907d; font-size: 11px; margin-top: 10px; }
    #civ .note a { color: #e9c58f; }
    #civ.min .body { display: none; }
    @media (max-width: 720px) { #civ { top: auto; bottom: 8px; right: 8px; left: 8px; width: auto; max-height: 46vh; } }
    body.still #civ { display: none; }`;
  document.head.appendChild(css);
  el.innerHTML = `
    <h3 id="civ-when">—</h3>
    <div><button id="civ-play" aria-pressed="true">pause</button><button id="civ-speed">1×</button><button id="civ-follow" aria-pressed="true">follow the story</button><button id="civ-min">hide</button></div>
    <input id="civ-year" type="range" min="0" max="${N - 1}" step="1" value="0" aria-label="year">
    <div class="body">
      <div class="v" id="civ-villages"></div>
      <h4 id="civ-name">—</h4>
      <div class="meta" id="civ-customs"></div>
      <h5 id="civ-bh">What they hold to be so</h5>
      <ul id="civ-believed"></ul>
      <h5>What happened (the true record)</h5>
      <ul class="chron" id="civ-chron"></ul>
      <p class="note">A valley that runs itself: project-synapse's civ-world experiment, seed ${data.seed}${stranger ? `, with ${stranger.kind === 'rescue' ? 'a stranger who rescues three children' : 'a stranger who spreads a lie'} in year ${stranger.year}` : ''}. Nothing the villagers believe is evidence about the real world.</p>
      ${others.map((o) => `<p class="note"><a href="${o.href}">${o.label} →</a></p>`).join('')}
    </div>`;
  document.body.appendChild(el);
  const $ = (id) => el.querySelector('#' + id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const SPEEDS = [1, 3, 10, 30];
  $('civ-play').onclick = () => { S.playing = !S.playing; $('civ-play').textContent = S.playing ? 'pause' : 'play'; $('civ-play').setAttribute('aria-pressed', S.playing); };
  $('civ-speed').onclick = () => { S.speed = SPEEDS[(SPEEDS.indexOf(S.speed) + 1) % SPEEDS.length]; $('civ-speed').textContent = `${S.speed}×`; };
  $('civ-follow').onclick = () => { S.follow = !S.follow; $('civ-follow').setAttribute('aria-pressed', S.follow); };
  $('civ-min').onclick = () => { el.classList.toggle('min'); $('civ-min').textContent = el.classList.contains('min') ? 'show' : 'hide'; };
  $('civ-year').oninput = (e) => seek(+e.target.value);
  villages.forEach((v, i) => {
    const b = document.createElement('button');
    b.innerHTML = `<i style="background:rgb(${v.colour.map((c) => Math.round(255 * Math.min(1, c * 2.2))).join(',')})"></i>${esc(v.name)}`;
    b.onclick = () => { S.focus = i; S.follow = false; $('civ-follow').setAttribute('aria-pressed', false); panel(true); };
    $('civ-villages').appendChild(b);
  });
  let shown = '';
  function panel(force = false) {
    const t = Math.max(0, S.season), s = data.seasons[t], year = yearOf(t), v = villages[S.focus];
    $('civ-when').textContent = `Year ${year} · ${names[t % 4]} · ${s.weather}`;
    if (document.activeElement !== $('civ-year')) $('civ-year').value = t;
    const key = `${t}|${S.focus}`;
    if (key === shown && !force) return;
    shown = key;
    [...$('civ-villages').children].forEach((b, i) => { b.setAttribute('aria-pressed', i === S.focus); b.title = `${villages[i].terrain}, ${s.living[i]} living`; });
    $('civ-name').textContent = `${v.name} · ${v.terrain} · ${s.living[S.focus]} living${s.hungry[S.focus] > 0.15 ? ' · hungry' : ''}`;
    const cs = data.customs.filter((c) => c.village === S.focus && active(c, year)).map((c) => c.kind === 'feast'
      ? `a feast each spring for ${c.hero}${c.stranger ? ' (the stranger)' : ''}, since year ${c.began}`
      : c.kind === 'rite' ? `${c.rite} against the ${c.weather} when ${c.omen} appears, since year ${c.began}` : `no trade with ${c.other}, since year ${c.began}`);
    $('civ-customs').innerHTML = cs.length ? 'Customs: ' + cs.map(esc).join('; ') + '.' : 'No customs kept.';
    const bel = believedAt(t);
    const wy = Math.floor((t + 1) / 4) - 1;
    $('civ-bh').textContent = bel ? `What they hold to be so (winter of year ${wy})` : 'What they hold to be so (from the first winter)';
    $('civ-believed').innerHTML = !bel ? '' : (bel[S.focus].length ? bel[S.focus].map((b) => {
      const c = data.claims[b.claim], mk = data.marks[c.truth];
      const began = (c.truth === 'drifted' || c.truth === 'false') && c.root !== b.claim ? `<div class="began">It began as: “${esc(data.claims[c.root].text)}”</div>` : '';
      return `<li>“${esc(cap(c.text))}” <span class="meta">${b.held} hold it</span><br><span class="mark" style="color:${MARK_COLOUR[c.truth]}">● ${esc(mk)}</span>${began}<div class="how">How they know: ${esc(b.how)}.</div></li>`;
    }).join('') : '<li class="meta">Nobody is left.</li>');
    $('civ-chron').innerHTML = S.events.slice(0, 12).map((e) => `<li><span class="yr">${yearOf(e.t)} ${names[e.t % 4]}</span> ${esc(e.text)}</li>`).join('');
  }
  function seek(t) {
    t = Math.max(0, Math.min(N - 1, Math.floor(t)));
    S.at = t + 0.001; S.events = [];
    for (let k = Math.max(0, t - 40); k < t; k++) for (const e of data.seasons[k].events || []) S.events.unshift({ t: k, ...e });
    S.season = -1;
    enter(t); panel(true);
  }
  const orbit = () => { S.dragged = S.clock; };
  addEventListener('pointerdown', orbit); addEventListener('wheel', orbit, { passive: true });

  // first frame
  const s0 = villages[0].site;
  me.x = s0.x; me.z = s0.z; me.y = height(s0.x, s0.z);
  cam.dist = 30; cam.pitch = 0.42;
  wayfarer.visible = false;
  return {
    villages, state: S,
    update(dt) { update(dt); panel(); },
    seek, focus(i) { S.focus = i; S.follow = false; panel(true); },
    set playing(v) { S.playing = v; },
  };
}

/** The stream as water: a ribbon down its course, a little under the banks. */
export function riverRibbon(THREE, course, height, width = 3.4) {
  const pts = [];
  for (let i = 0; i < course.length - 1; i++) {
    const [ax, az] = course[i], [bx, bz] = course[i + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5);
    for (let k = 0; k < n; k++) pts.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  pts.push(course[course.length - 1]);
  const pos = [], idx = [];
  let lowest = Infinity;
  pts.forEach(([x, z], i) => {
    const [px, pz] = pts[Math.max(0, i - 1)], [nx, nz] = pts[Math.min(pts.length - 1, i + 1)];
    const dx = nx - px, dz = nz - pz, l = Math.hypot(dx, dz) || 1, ox = -dz / l * width / 2, oz = dx / l * width / 2;
    lowest = Math.min(lowest, height(x, z) + 0.45);                // water runs down: never back up
    pos.push(x + ox, lowest, z + oz, x - ox, lowest, z - oz);
    if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
