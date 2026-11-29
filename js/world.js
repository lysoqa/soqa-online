// Die Welt: Gelände, Gebiete, Deko, Lager, Dungeons, Kollision
const WORLD_SEED = 1337;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const SECTORS = { nebelsumpf: [0, -1], glutberge: [1, 0], frostgipfel: [-1, 0], kueste: [0, 1] };
const ROADS = [
  [0, 0, 0, -228], [0, -228, 0, -305], [0, 0, 228, 0], [228, 0, 305, 10], [0, 0, -228, 0], [-228, 0, -308, 0],
  [0, 0, 80, 80], [0, 0, -60, -60],
];

// Gewichte der Gebiete an einer Stelle (weich überblendet)
function zoneWeights(x, z) {
  const r = Math.hypot(x, z), out = { eichental: 1, nebelsumpf: 0, glutberge: 0, frostgipfel: 0, kueste: 0 };
  if (r < 1) return out;
  const f = smooth(105, 175, r);
  let sum = 0;
  for (const k in SECTORS) {
    const d = SECTORS[k], dot = (x * d[0] + z * d[1]) / r;
    const w = Math.pow(Math.max(0, dot), 3) * f * 1.6;
    out[k] = w; sum += w;
  }
  if (sum > 1) for (const k in SECTORS) out[k] /= sum;
  out.eichental = Math.max(0, 1 - Math.min(1, sum));
  return out;
}
function dungeonAt(x) { for (const k in DUNGEONS) { const d = DUNGEONS[k]; if (x >= d.ox - 50 && x < d.ox + d.w * CELL + 50) return k; } return null; }
function zoneAt(x, z) {
  const dk = dungeonAt(x); if (dk) return DUNGEONS[dk].zone;
  const w = zoneWeights(x, z); let best = 'eichental', bw = -1;
  for (const k in w) if (w[k] > bw) { bw = w[k]; best = k; }
  return best;
}
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
function roadDist(x, z) {
  const wx = x + noise2(x * .03, z * .03) * 5, wz = z + noise2(z * .03 + 50, x * .03) * 5;
  let d = 1e9; for (const r of ROADS) d = Math.min(d, segDist(wx, wz, r[0], r[1], r[2], r[3]));
  return d;
}
function rawHeight(x, z) {
  const w = zoneWeights(x, z), r = Math.hypot(x, z);
  const b1 = fbm(x * .012, z * .012), b2 = fbm(x * .045, z * .045);
  let h = (b1 + .95) * 4 * (w.eichental + w.kueste * .4) + b2 * 1.2;
  h += w.nebelsumpf * ((b1 + .3) * 1.8 - .6);
  h += w.glutberge * ((b1 + .6) * 7 + Math.abs(b2) * 5);
  h += w.frostgipfel * ((b1 + .6) * 9 + Math.abs(b2) * 6 + smooth(200, 320, r) * 10);
  h -= w.kueste * smooth(140, 230, r) * 12;
  if (r > 300 && w.kueste < .5) h += Math.pow(r - 300, 2) * .035 * (1 - w.kueste);
  return h;
}
const FLATS = [];   // {x, z, r, y}
function heightAt(x, z) {
  if (x > 1500) return 0;
  let h = rawHeight(x, z);
  for (const f of FLATS) { const d = Math.hypot(x - f.x, z - f.z); if (d < f.r * 1.8) h = lerp(f.y, h, smooth(f.r, f.r * 1.8, d)); }
  for (const p of POOLS) { const d = Math.hypot(x - p.x, z - p.z); if (d < p.r * 1.4) h = Math.min(h, lerp(p.y - 1.6, h, smooth(p.r * .6, p.r * 1.4, d))); }
  return h;
}
const SEA_Y = -3;

// ---------- Kollision ----------
const SOLID = { cell: 16, map: new Map() };
function solidKey(cx, cz) { return cx * 10007 + cz; }
function addSolid(s) {
  const x0 = s.r != null ? s.x - s.r : s.x0, x1 = s.r != null ? s.x + s.r : s.x1, z0 = s.r != null ? s.z - s.r : s.z0, z1 = s.r != null ? s.z + s.r : s.z1;
  for (let cx = Math.floor(x0 / SOLID.cell); cx <= Math.floor(x1 / SOLID.cell); cx++)
    for (let cz = Math.floor(z0 / SOLID.cell); cz <= Math.floor(z1 / SOLID.cell); cz++) {
      const k = solidKey(cx, cz); if (!SOLID.map.has(k)) SOLID.map.set(k, []); SOLID.map.get(k).push(s);
    }
}
function collide(o, r) {
  const dk = dungeonAt(o.x);
  if (dk && o.x > 1500) return collideDungeon(DUNGEONS[dk], o, r);
  const list = SOLID.map.get(solidKey(Math.floor(o.x / SOLID.cell), Math.floor(o.z / SOLID.cell)));
  if (list) for (const s of list) {
    if (s.r != null) {
      const dx = o.x - s.x, dz = o.z - s.z, d = Math.hypot(dx, dz), m = s.r + r;
      if (d < m && d > .001) { o.x = s.x + dx / d * m; o.z = s.z + dz / d * m; }
    } else if (o.x > s.x0 - r && o.x < s.x1 + r && o.z > s.z0 - r && o.z < s.z1 + r) {
      const px = Math.min(o.x - (s.x0 - r), (s.x1 + r) - o.x), pz = Math.min(o.z - (s.z0 - r), (s.z1 + r) - o.z);
      if (px < pz) o.x = o.x - (s.x0 - r) < (s.x1 + r) - o.x ? s.x0 - r : s.x1 + r;
      else o.z = o.z - (s.z0 - r) < (s.z1 + r) - o.z ? s.z0 - r : s.z1 + r;
    }
  }
  const rr = Math.hypot(o.x, o.z);
  if (rr > WORLD_R) { o.x *= WORLD_R / rr; o.z *= WORLD_R / rr; }
}
function dCell(d, x, z) { const cx = Math.floor((x - d.ox) / CELL), cz = Math.floor((z - d.oz) / CELL); return (cx < 0 || cz < 0 || cx >= d.w || cz >= d.h) ? 0 : d.grid[cz * d.w + cx]; }
function collideDungeon(d, o, r) {
  const cx = Math.floor((o.x - d.ox) / CELL), cz = Math.floor((o.z - d.oz) / CELL);
  for (let j = cz - 1; j <= cz + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) {
    if (i >= 0 && j >= 0 && i < d.w && j < d.h && d.grid[j * d.w + i]) continue;
    const x0 = d.ox + i * CELL, z0 = d.oz + j * CELL, x1 = x0 + CELL, z1 = z0 + CELL;
    const nx = clamp(o.x, x0, x1), nz = clamp(o.z, z0, z1), dx = o.x - nx, dz = o.z - nz, dd = Math.hypot(dx, dz);
    if (dd < r) { if (dd > .0001) { o.x = nx + dx / dd * r; o.z = nz + dz / dd * r; } else { o.x = d.ox + (cx + .5) * CELL; o.z = d.oz + (cz + .5) * CELL; } }
  }
}
function canWalk(x, z) { return x > 1500 || heightAt(x, z) > SEA_Y - .8; }

// ---------- Dungeon-Raster ----------
function buildDungeonGrids() {
  for (const k in DUNGEONS) {
    const d = DUNGEONS[k]; d.grid = new Uint8Array(d.w * d.h);
    const dig = (x, z) => { if (x >= 1 && z >= 1 && x < d.w - 1 && z < d.h - 1) d.grid[z * d.w + x] = 1; };
    const cen = r => [Math.floor(r.x + r.w / 2), Math.floor(r.z + r.h / 2)];
    d.rooms.forEach((r, i) => {
      for (let z = r.z; z < r.z + r.h; z++) for (let x = r.x; x < r.x + r.w; x++) dig(x, z);
      if (i > 0) {
        const [ax, az] = cen(d.rooms[i - 1]), [bx, bz] = cen(r);
        for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x++) { dig(x, az); dig(x, az + 1); }
        for (let z = Math.min(az, bz); z <= Math.max(az, bz); z++) { dig(bx, z); dig(bx + 1, z); }
      }
      r.cx = d.ox + (r.x + r.w / 2) * CELL; r.cz = d.oz + (r.z + r.h / 2) * CELL;
    });
    const s = d.rooms[0]; d.start = { x: s.cx, z: s.cz + 3 }; d.exit = { x: s.cx, z: s.cz - 4 };
  }
}

// ---------- Gegner-Startpunkte (nur der Host braucht sie) ----------
function spawnList() {
  const rand = seeded(WORLD_SEED + 7), out = [];
  for (const s of SPAWNS) for (let i = 0; i < s.n; i++) {
    let x, z, tries = 0;
    do { const a = rand() * 6.283, d = Math.sqrt(rand()) * s.r; x = s.x + Math.cos(a) * d; z = s.z + Math.sin(a) * d; tries++; }
    while (tries < 20 && (heightAt(x, z) < SEA_Y + .5 || POOLS.some(p => Math.hypot(x - p.x, z - p.z) < p.r)));
    out.push({ type: s.type, lvl: s.lvl[0] + Math.floor(rand() * (s.lvl[1] - s.lvl[0] + 1)), x, z });
  }
  for (const k in DUNGEONS) {
    const d = DUNGEONS[k];
    d.rooms.forEach(r => {
      if (r.boss) out.push({ type: r.boss, lvl: d.lvl + (r.end ? 1 : 0), x: r.cx, z: r.cz, dungeon: k, boss: true });
      if (r.mobs) r.mobs.forEach((grp, gi) => {
        const gx = d.ox + (r.x + 2 + (gi % 2) * (r.w - 4)) * CELL, gz = d.oz + (r.z + 2 + Math.floor(gi / 2) * (r.h - 4)) * CELL;
        for (let i = 0; i < grp[1]; i++) out.push({ type: grp[0], lvl: d.lvl - 1 + (i % 2), x: gx + (i % 2) * 3, z: gz + Math.floor(i / 2) * 3, dungeon: k, elite: true, pack: k + r.x + '_' + gi });
      });
    });
  }
  return out;
}
let GATHER_NODES = [];
function buildGatherNodes() {
  const rand = seeded(WORLD_SEED + 11); GATHER_NODES = [];
  GATHER.forEach((g, gi) => { for (let i = 0; i < g.n; i++) { const a = rand() * 6.283, d = Math.sqrt(rand()) * g.r; GATHER_NODES.push({ id: gi * 100 + i, item: g.item, model: g.model, x: g.x + Math.cos(a) * d, z: g.z + Math.sin(a) * d }); } });
}

// ---------- Welt bauen (Three.js) ----------
const WORLD = { chunks: [], anim: [], fires: [], portals: [], glowMats: [], solidMeshes: [] };
function worldInit() {
  for (const k in CAMPS) { const c = CAMPS[k]; FLATS.push({ x: c.x, z: c.z, r: k === 'eichenhain' ? 30 : 20, y: rawHeight(c.x, c.z) }); }
  for (const k in DUNGEONS) { const d = DUNGEONS[k].door; FLATS.push({ x: d.x, z: d.z, r: 8, y: rawHeight(d.x, d.z) }); }
  for (const p of POOLS) p.y = rawHeight(p.x, p.z) - .3;
  for (const f of FLATS) for (const p of POOLS) { /* Seen nicht in Lagern */ }
  buildDungeonGrids();
  buildGatherNodes();
}
function buildWorld(scene) {
  buildTerrain(scene);
  buildWater(scene);
  buildScenery(scene);
  buildCamps(scene);
  buildDungeons(scene);
}
function terrainColor(x, z, h, slope) {
  const w = zoneWeights(x, z), c = new THREE.Color(0, 0, 0), tmp = new THREE.Color();
  const n = noise2(x * .08, z * .08);
  for (const k in w) { if (!w[k]) continue; const g = ZONES[k].grass; tmp.setHex(n > .2 ? g[1] : g[0]); c.r += tmp.r * w[k]; c.g += tmp.g * w[k]; c.b += tmp.b * w[k]; }
  const rd = roadDist(x, z);
  if (rd < 2.6) { tmp.setHex(w.frostgipfel > .5 ? 0xb8b0a8 : w.glutberge > .5 ? 0x5a4a40 : 0xa8844e); c.lerp(tmp, smooth(2.6, 1.4, rd)); }
  if (slope > .7) { tmp.setHex(w.frostgipfel > .5 ? 0x9aa4b0 : w.glutberge > .5 ? 0x3a2a24 : 0x7a7468); c.lerp(tmp, smooth(.7, 1.2, slope)); }
  if (w.frostgipfel > .4 && h > 10) { tmp.setHex(0xf4f8ff); c.lerp(tmp, smooth(10, 14, h)); }
  if (h < SEA_Y + 1.2) { tmp.setHex(0xe0d098); c.lerp(tmp, smooth(SEA_Y + 1.2, SEA_Y + .2, h)); }
  return c;
}
function buildTerrain(scene) {
  const size = 720, seg = 300;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i);
    const sl = Math.abs(heightAt(x + 1.2, z) - y) + Math.abs(heightAt(x, z + 1.2) - y);
    const c = terrainColor(x, z, y, sl); cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  const tc = document.createElement('canvas'); tc.width = tc.height = 16; const g = tc.getContext('2d');
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const v = 185 + Math.random() * 70 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 1, 1); }
  const tex = new THREE.CanvasTexture(tc); tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(size / 3, size / 3); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, vertexColors: true }));
  m.receiveShadow = true; scene.add(m); WORLD.terrain = m;
}
function buildWater(scene) {
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshLambertMaterial({ color: 0x2a6ac0, transparent: true, opacity: .8 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(0, SEA_Y, 0); scene.add(sea);
  const mats = { water: new THREE.MeshLambertMaterial({ color: 0x3a7ac8, transparent: true, opacity: .78 }), lava: new THREE.MeshBasicMaterial({ color: 0xff5a10 }), ice: new THREE.MeshLambertMaterial({ color: 0xc8e8ff, transparent: true, opacity: .9 }) };
  for (const p of POOLS) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(p.r * 1.25, 20), mats[p.kind]);
    m.rotation.x = -Math.PI / 2; m.position.set(p.x, p.y - .5, p.z); m.receiveShadow = p.kind !== 'lava'; scene.add(m);
    if (p.kind === 'water' && zoneAt(p.x, p.z) === 'nebelsumpf') m.material = new THREE.MeshLambertMaterial({ color: 0x4a6a4a, transparent: true, opacity: .85 });
    if (p.kind === 'lava') WORLD.anim.push({ m, kind: 'lava' });
  }
}
// ---- Deko-Bausteine ----
const DECOR = {
  eiche(M, G, x, y, z, s, r) {
    M.box(.8 * s, 3 * s, .8 * s, 0x6b4426, x, y + 1.5 * s, z);
    M.box(3.4 * s, 2.2 * s, 3.4 * s, 0x3d8a2e, x, y + 3.6 * s, z, r);
    M.box(2.4 * s, 1.6 * s, 2.4 * s, 0x4ca238, x, y + 5.2 * s, z, r + .4);
    M.box(1.4 * s, 1 * s, 1.4 * s, 0x5cb444, x + .4 * s, y + 6.1 * s, z - .3 * s, r);
    return .9 * s;
  },
  birke(M, G, x, y, z, s, r) {
    M.box(.5 * s, 5 * s, .5 * s, 0xe8e4d8, x, y + 2.5 * s, z); M.box(.52 * s, .2 * s, .52 * s, 0x2a2a2a, x, y + 2 * s, z);
    M.box(2.2 * s, 2.6 * s, 2.2 * s, 0x8ac848, x, y + 5.2 * s, z, r); M.box(1.4 * s, 1.4 * s, 1.4 * s, 0x9ad858, x, y + 6.8 * s, z, r);
    return .5 * s;
  },
  busch(M, G, x, y, z, s, r) { M.box(1.8 * s, 1.1 * s, 1.6 * s, 0x3a7a28, x, y + .5 * s, z, r); M.box(1.1 * s, .8 * s, 1.1 * s, 0x4a9a34, x + .3, y + 1 * s, z, r); if (Math.random() < .4) M.box(.2, .2, .2, 0xd83a3a, x + .6 * s, y + 1.05 * s, z + .5 * s); return 0; },
  blumen(M, G, x, y, z) { const c = pick([0xe8d83a, 0xe85a8a, 0xffffff, 0x8a6ae8]); for (let i = 0; i < 4; i++) { const a = x + rnd(-1, 1), b = z + rnd(-1, 1); M.box(.08, .4, .08, 0x3a8a2a, a, y + .2, b); M.box(.25, .15, .25, c, a, y + .45, b); } return 0; },
  gras(M, G, x, y, z, s, r, c = 0x4a9a2a) { for (let i = 0; i < 5; i++) M.box(.1, rnd(.4, .8), .1, c, x + rnd(-.6, .6), y + .25, z + rnd(-.6, .6), 0, rnd(-.3, .3)); return 0; },
  fels(M, G, x, y, z, s, r, c = 0x8a8a84) { const g = MDL.rockGeo || (MDL.rockGeo = new THREE.DodecahedronGeometry(1, 0)); M.shape(g, c, x, y + s * .3, z, s, r, r * .5, s * .75); return s * .85; },
  palme(M, G, x, y, z, s, r) {
    for (let i = 0; i < 6; i++) M.box(.5 * s, 1 * s, .5 * s, 0x8a6a3a, x + i * .18 * s, y + (i + .5) * s, z, 0, 0, -.12);
    const tx = x + 1.1 * s, ty = y + 6.2 * s;
    for (let i = 0; i < 6; i++) { const a = i * 1.047 + r; M.box(2.6 * s, .15 * s, .7 * s, 0x3a9a3a, tx + Math.cos(a) * 1.2 * s, ty - .3 * s, z + Math.sin(a) * 1.2 * s, -a, 0, .35); }
    return .5 * s;
  },
  sumpfbaum(M, G, x, y, z, s, r) {
    M.box(1.2 * s, 4.5 * s, 1.2 * s, 0x3a3020, x, y + 2.2 * s, z);
    M.box(.5 * s, 1.5 * s, .5 * s, 0x3a3020, x + .8 * s, y + .5 * s, z, 0, 0, .6);
    M.box(4.4 * s, 1.2 * s, 4.4 * s, 0x2a4a22, x, y + 4.8 * s, z, r);
    M.box(3 * s, 1 * s, 3 * s, 0x34582a, x, y + 5.8 * s, z, r + .3);
    for (let i = 0; i < 4; i++) { const a = r + i * 1.57; M.box(.25 * s, 1.6 * s, .25 * s, 0x5a6a3a, x + Math.cos(a) * 1.9 * s, y + 3.6 * s, z + Math.sin(a) * 1.9 * s); }
    return 1 * s;
  },
  pilz(M, G, x, y, z, s) { M.box(.4 * s, 1.2 * s, .4 * s, 0xe8e0c8, x, y + .6 * s, z); G.box(1.6 * s, .5 * s, 1.6 * s, pick([0x7ad8e8, 0xd87ae8, 0x9ae87a]), x, y + 1.35 * s, z); return .3 * s; },
  schilf(M, G, x, y, z) { DECOR.gras(M, G, x, y, z, 1, 0, 0x7a8a4a); for (let i = 0; i < 3; i++) M.box(.1, 1.5, .1, 0x8a7a4a, x + rnd(-.5, .5), y + .75, z + rnd(-.5, .5)); return 0; },
  totbaum(M, G, x, y, z, s, r) {
    M.box(.8 * s, 4 * s, .8 * s, 0x2a2220, x, y + 2 * s, z);
    M.box(.4 * s, 2 * s, .4 * s, 0x2a2220, x + .8 * s, y + 3.5 * s, z, r, 0, -.7);
    M.box(.4 * s, 1.6 * s, .4 * s, 0x2a2220, x - .6 * s, y + 3 * s, z, r, 0, .8);
    G.box(.2 * s, .2 * s, .2 * s, 0xff6a20, x + .2 * s, y + 1 * s, z + .41 * s);
    return .5 * s;
  },
  lavafels(M, G, x, y, z, s, r) { DECOR.fels(M, G, x, y, z, s, r, 0x3a2c28); G.box(.25 * s, .8 * s, .25 * s, 0xff6a20, x, y + s * .5, z + s * .62); return s * .85; },
  obsidian(M, G, x, y, z, s, r) { M.box(.8 * s, 3 * s, .8 * s, 0x1a1420, x, y + 1.4 * s, z, r, .2, .15); M.box(.6 * s, 2 * s, .6 * s, 0x2a2030, x + .7, y + 1 * s, z + .3, r, -.2, -.3); return .6 * s; },
  tanne(M, G, x, y, z, s, r) {
    M.box(.6 * s, 2 * s, .6 * s, 0x4a3020, x, y + 1 * s, z);
    for (let i = 0; i < 4; i++) { const w = (3.2 - i * .7) * s, yy = y + (1.8 + i * 1.2) * s; M.box(w, 1.1 * s, w, 0x2a5a3a, x, yy, z, r + i * .4); M.box(w * .8, .3 * s, w * .8, 0xf0f4ff, x, yy + .6 * s, z, r + i * .4); }
    return .7 * s;
  },
  eiskristall(M, G, x, y, z, s, r) { G.box(.6 * s, 2.6 * s, .6 * s, 0xa8e0ff, x, y + 1.2 * s, z, r, .15, .2); G.box(.4 * s, 1.6 * s, .4 * s, 0xd8f4ff, x + .5, y + .7 * s, z - .3, r, -.3, -.2); return .5 * s; },
  schneefels(M, G, x, y, z, s, r) { DECOR.fels(M, G, x, y, z, s, r, 0x9aa4b0); M.box(s * 1.2, s * .3, s * 1.2, 0xf4f8ff, x, y + s * 1, z, r); return s * .85; },
};
const DECOR_SETS = {
  eichental: [['eiche', .32], ['birke', .1], ['busch', .14], ['blumen', .14], ['gras', .2], ['fels', .1]],
  kueste: [['palme', .3], ['fels', .2], ['gras', .25], ['busch', .25]],
  nebelsumpf: [['sumpfbaum', .34], ['pilz', .16], ['schilf', .3], ['fels', .1], ['busch', .1]],
  glutberge: [['totbaum', .3], ['lavafels', .3], ['obsidian', .2], ['fels', .2]],
  frostgipfel: [['tanne', .5], ['schneefels', .25], ['eiskristall', .15], ['gras', .1]],
};
function buildScenery(scene) {
  const rand = seeded(WORLD_SEED), CH = 60, chunks = new Map();
  const get = (x, z) => { const k = Math.floor(x / CH) + ',' + Math.floor(z / CH); if (!chunks.has(k)) chunks.set(k, { M: new Merger(), G: new Merger() }); return chunks.get(k); };
  const spawnCenters = SPAWNS.map(s => [s.x, s.z]);
  for (let gx = -WORLD_R - 20; gx < WORLD_R + 20; gx += 6.5) for (let gz = -WORLD_R - 20; gz < WORLD_R + 20; gz += 6.5) {
    const x = gx + rand() * 5, z = gz + rand() * 5, r = Math.hypot(x, z);
    if (r > WORLD_R + 25) continue;
    const zone = zoneAt(x, z), y = heightAt(x, z);
    if (y < SEA_Y + .4) continue;
    if (roadDist(x, z) < 4) continue;
    if (FLATS.some(f => Math.hypot(x - f.x, z - f.z) < f.r + 6)) continue;
    if (POOLS.some(p => Math.hypot(x - p.x, z - p.z) < p.r * 1.3)) continue;
    const dens = (r > WORLD_R - 15 ? .9 : .45) * (zone === 'frostgipfel' ? 1.1 : 1);
    let pr = rand(); if (pr > dens) continue;
    if (spawnCenters.some(c => Math.hypot(x - c[0], z - c[1]) < 9) && rand() < .7) continue;
    const set = DECOR_SETS[zone]; let roll = rand(), kind = set[0][0];
    for (const [k, p] of set) { if (roll < p) { kind = k; break; } roll -= p; }
    const s = .75 + rand() * .6, rot = rand() * 6.28;
    const ch = get(x, z);
    const col = DECOR[kind](ch.M, ch.G, x, y - .1, z, s, rot);
    if (col > 0) addSolid({ x, z, r: col });
  }
  for (const [, ch] of chunks) {
    const m = ch.M.mesh(); if (m) { scene.add(m); WORLD.solidMeshes.push(m); }
    const g = ch.G.mesh(MDL.glow); if (g) { g.castShadow = false; scene.add(g); }
  }
  // Sammelobjekte bauen
  for (const n of GATHER_NODES) { const g = makeGather(n.model); g.position.set(n.x, heightAt(n.x, n.z), n.z); scene.add(g); n.mesh = g; }
}

// ---------- Lager und Gebäude ----------
function house(M, x, z, rot, w = 7, d = 6, wall = 0xd8c8a0, roof = 0x8a3a2a) {
  const y = heightAt(x, z), sw = rot % 2 ? d : w, sd = rot % 2 ? w : d;
  M.box(sw, 4, sd, wall, x, y + 2, z);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) M.box(.5, 4.1, .5, 0x5a3a20, x + a * sw / 2, y + 2, z + b * sd / 2);
  const roofM = new THREE.Matrix4().compose(new THREE.Vector3(x, y + 5.6, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 4, 0)), new THREE.Vector3(sw * .78, 3.2, sd * .78));
  M.add(MDL.roofGeo || (MDL.roofGeo = new THREE.ConeGeometry(1, 1, 4, 1)), roofM, roof);
  const dx = [0, 1, 0, -1][rot], dz = [1, 0, -1, 0][rot];
  M.box(rot % 2 ? .2 : 1.4, 2.4, rot % 2 ? 1.4 : .2, 0x4a2a14, x + dx * sw / 2, y + 1.2, z + dz * sd / 2);
  M.box(rot % 2 ? .2 : 1, 1, rot % 2 ? 1 : .2, 0xffd88a, x + dx * sw / 2 + (rot % 2 ? 0 : 2), y + 2.4, z + dz * sd / 2 + (rot % 2 ? 2 : 0));
  addSolid({ x0: x - sw / 2, x1: x + sw / 2, z0: z - sd / 2, z1: z + sd / 2 });
}
function tent(M, x, z, c = 0x8a6a3a) {
  const y = heightAt(x, z);
  M.shape(MDL.roofGeo || (MDL.roofGeo = new THREE.ConeGeometry(1, 1, 4, 1)), c, x, y + 1.6, z, 3, Math.PI / 4, 0, 3.2);
  addSolid({ x, z, r: 2.4 });
}
function palisade(M, cx, cz, r, gaps, c = 0x6a4a2a) {
  for (let a = 0; a < 6.283; a += 1.6 / r) {
    if (gaps.some(g => Math.abs(wrapAngle(a - g)) < .2)) continue;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, y = heightAt(x, z);
    M.box(.7, 3.6, .7, c, x, y + 1.6, z); M.box(.4, .5, .4, c, x, y + 3.6, z, 0, .7, .7);
    addSolid({ x, z, r: .6 });
  }
}
function campfire(scene, x, z) {
  const y = heightAt(x, z), M = new Merger();
  for (let i = 0; i < 7; i++) M.box(.4, .35, .4, 0x777777, x + Math.cos(i * .9) * .9, y + .15, z + Math.sin(i * .9) * .9);
  M.box(1.4, .2, .25, 0x4a2a14, x, y + .2, z, .5); M.box(1.4, .2, .25, 0x4a2a14, x, y + .25, z, -.6);
  scene.add(M.mesh());
  const f = new THREE.Group(); f.position.set(x, y, z); scene.add(f);
  const a = glowPart(f, .6, .9, .6, 0xff8a20, 0, .6, 0), b = glowPart(f, .35, .6, .35, 0xffe060, 0, .7, 0);
  const light = new THREE.PointLight(0xff8a30, 25, 16, 1.6); light.position.set(x, y + 1.5, z); scene.add(light);
  WORLD.fires.push({ a, b, light });
  addSolid({ x, z, r: 1 });
}
function banner(M, x, z, c) { const y = heightAt(x, z); M.box(.25, 6, .25, 0x5a3a20, x, y + 3, z); M.box(.1, 2.2, 1.4, c, x, y + 4.6, z + .75); addSolid({ x, z, r: .4 }); }
function buildCamps(scene) {
  const M = new Merger();
  // Eichenhain
  house(M, -18, -14, 0); house(M, 18, -18, 0, 8, 6, 0xd8c8a0, 0x3a5a8a); house(M, -22, 8, 1); house(M, 24, 18, 3, 7, 6, 0xc8b890, 0x6a4a2a); house(M, -6, 24, 2, 9, 6);
  {
    const x = -10, z = -8, y = heightAt(x, z) - .2; // Turm
    M.shape(new THREE.CylinderGeometry(3, 3.3, 10, 10), 0x8c8278, x - 5, y + 5, z - 14);
    M.shape(new THREE.ConeGeometry(3.9, 3.5, 10), 0x6b3a22, x - 5, y + 11.7, z - 14);
    addSolid({ x: x - 5, z: z - 14, r: 3.4 });
  }
  // Brunnen, Marktstände, Amboss
  { const y = heightAt(0, 0); M.shape(new THREE.CylinderGeometry(1.8, 1.8, 1.2, 10), 0x9a9490, 0, y + .5, 0); M.shape(new THREE.CylinderGeometry(1.4, 1.4, .1, 10), 0x3a7ac8, 0, y + 1.05, 0); M.box(.25, 3, .25, 0x5a3a20, -1.6, y + 1.5, 0); M.box(.25, 3, .25, 0x5a3a20, 1.6, y + 1.5, 0); M.box(3.6, .6, 1.6, 0x8a3a2a, 0, y + 3.1, 0); addSolid({ x: 0, z: 0, r: 2 }); }
  for (const [x, z, c] of [[12, 9, 0xd8b83a], [-6, 19, 0x8a8a8a]]) { const y = heightAt(x, z); M.box(3, 1, 1.4, 0x6a4a2a, x, y + .5, z); M.box(3.4, .15, 2, c, x, y + 2.6, z, 0, .2); M.box(.2, 2.6, .2, 0x5a3a20, x - 1.5, y + 1.3, z - .8); M.box(.2, 2.6, .2, 0x5a3a20, x + 1.5, y + 1.3, z - .8); addSolid({ x0: x - 1.5, x1: x + 1.5, z0: z - .7, z1: z + .7 }); }
  { const y = heightAt(-3, 14); M.box(1.2, .8, .6, 0x3a3a3a, -3, y + .9, 14); M.box(.6, .5, .5, 0x5a5a5a, -3, y + .25, 14); }
  palisade(M, 0, 0, 34, [0, Math.PI / 2, Math.PI, -Math.PI / 2, Math.PI / 4, -3 * Math.PI / 4]);
  campfire(scene, 6, 2);
  // Außenposten
  const outpost = (cx, cz, flag, tents) => {
    palisade(M, cx, cz, 20, [Math.atan2(-cz, -cx), Math.atan2(-cz, -cx) + Math.PI], tents === 'ice' ? 0x8a9aa8 : 0x5a3a20);
    tent(M, cx - 10, cz - 8, tents === 'ice' ? 0xa8b8c8 : 0x7a5a3a); tent(M, cx + 10, cz - 9, 0x8a6a3a); tent(M, cx - 9, cz + 11, 0x6a5a3a);
    house(M, cx + 9, cz + 10, 3, 6, 5, tents === 'ice' ? 0xc8d0d8 : 0xb8a888, flag);
    banner(M, cx + 3, cz - 3, flag); campfire(scene, cx, cz);
  };
  outpost(CAMPS.moorwacht.x, CAMPS.moorwacht.z, 0x2e5aa8, 'swamp');
  outpost(CAMPS.glutfeste.x, CAMPS.glutfeste.z, 0xa83030, 'lava');
  outpost(CAMPS.frosthof.x, CAMPS.frosthof.z, 0x5a8ab8, 'ice');
  // Wegelager der Banditen
  tent(M, 98, 84, 0x5a3a2a); tent(M, 108, 96, 0x4a2a2a); campfire(scene, 102, 90);
  // Dungeon-Eingänge
  for (const k in DUNGEONS) {
    const d = DUNGEONS[k], x = d.door.x, z = d.door.z, y = heightAt(x, z), c = k === 'frostzitadelle' ? 0xa8c0d8 : 0x5a5450;
    const across = Math.abs(x) > Math.abs(z); // Tor quer zum Weg
    if (across) { M.box(2, 9, 2, c, x, y + 4.5, z - 4); M.box(2, 9, 2, c, x, y + 4.5, z + 4); M.box(2.4, 2, 10, c, x, y + 9.5, z); addSolid({ x, z: z - 4, r: 1.4 }); addSolid({ x, z: z + 4, r: 1.4 }); }
    else { M.box(2, 9, 2, c, x - 4, y + 4.5, z); M.box(2, 9, 2, c, x + 4, y + 4.5, z); M.box(10, 2, 2.4, c, x, y + 9.5, z); addSolid({ x: x - 4, z, r: 1.4 }); addSolid({ x: x + 4, z, r: 1.4 }); }
    const p = new THREE.Mesh(new THREE.PlaneGeometry(6, 8), new THREE.MeshBasicMaterial({ color: d.torch, transparent: true, opacity: .75, side: THREE.DoubleSide }));
    p.position.set(x, y + 4.2, z); if (across) p.rotation.y = Math.PI / 2; scene.add(p);
    WORLD.portals.push({ m: p, x, z, dungeon: k, kind: 'in' });
  }
  const m = M.mesh(); scene.add(m); WORLD.solidMeshes.push(m);
}

// ---------- Dungeons ----------
function buildDungeons(scene) {
  for (const k in DUNGEONS) {
    const d = DUNGEONS[k], M = new Merger(), G = new Merger();
    for (let z = 0; z < d.h; z++) for (let x = 0; x < d.w; x++) {
      const wx = d.ox + (x + .5) * CELL, wz = d.oz + (z + .5) * CELL;
      if (d.grid[z * d.w + x]) {
        M.box(CELL, .4, CELL, (x + z) % 2 ? d.floor : new THREE.Color(d.floor).multiplyScalar(.85).getHex(), wx, -.2, wz);
        if (Math.random() < .04) M.box(.6, .3, .4, 0xd8d0b8, wx + rnd(-1, 1), .1, wz + rnd(-1, 1), rnd(0, 3));
      } else {
        let edge = false;
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + a, nz = z + b; if (nx >= 0 && nz >= 0 && nx < d.w && nz < d.h && d.grid[nz * d.w + nx]) edge = true; }
        if (!edge) continue;
        M.box(CELL, 7, CELL, d.wall, wx, 3.5, wz);
        if (Math.random() < .12) { G.box(.4, .6, .4, d.torch, wx, 4, wz + (d.grid[(z + 1) * d.w + x] ? CELL / 2 + .2 : -CELL / 2 - .2)); }
      }
    }
    const wm = M.mesh(); wm.userData.dungeon = k; scene.add(wm); d.mesh = wm;
    const gm = G.mesh(MDL.glow); if (gm) scene.add(gm);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(5, 7), new THREE.MeshBasicMaterial({ color: 0x7ae8ff, transparent: true, opacity: .7, side: THREE.DoubleSide }));
    p.position.set(d.exit.x, 3.5, d.exit.z); scene.add(p);
    WORLD.portals.push({ m: p, x: d.exit.x, z: d.exit.z, dungeon: k, kind: 'out' });
  }
}

// ---------- Kartenbild (für Minikarte und große Karte) ----------
function buildMapImage() {
  const S = 360, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), img = g.createImageData(S, S), sc = (WORLD_R + 20) * 2 / S;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = -WORLD_R - 20 + i * sc, z = -WORLD_R - 20 + j * sc, y = heightAt(x, z);
    let col;
    if (y < SEA_Y) col = new THREE.Color(0x2a5aa0);
    else { col = terrainColor(x, z, y, 0); if (POOLS.some(p => Math.hypot(x - p.x, z - p.z) < p.r)) { const p = POOLS.find(p => Math.hypot(x - p.x, z - p.z) < p.r); col.setHex(p.kind === 'lava' ? 0xff5a10 : p.kind === 'ice' ? 0xc8e8ff : 0x3a7ac8); } }
    col.convertLinearToSRGB();
    const shade = 1 + clamp((heightAt(x + 2, z - 2) - y) * -.08, -.25, .25);
    const k = (j * S + i) * 4; img.data[k] = col.r * 255 * shade; img.data[k + 1] = col.g * 255 * shade; img.data[k + 2] = col.b * 255 * shade; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  WORLD.map = c; WORLD.mapScale = sc;
}
