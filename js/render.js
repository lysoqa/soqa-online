// Zeichnen: Szene, Figuren, Effekte, Namensschilder, Kamera
const R = { pixel: true, ents: new Map(), npcs: [], plates: new Map(), texts: [], projs: [], rings: [], tele: new Map(), sens: 1 };
const CAM = { off: 0, pitch: .38, dist: 12, y: 0 };

function renderInit() {
  R.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  R.renderer.shadowMap.enabled = true; R.renderer.shadowMap.type = THREE.PCFShadowMap;
  $('game').prepend(R.renderer.domElement);
  R.scene = new THREE.Scene();
  R.scene.background = new THREE.Color(0x8fc7ff);
  R.scene.fog = new THREE.Fog(0x8fc7ff, 60, 150);
  R.camera = new THREE.PerspectiveCamera(60, 1, .1, 420);
  R.hemi = new THREE.HemisphereLight(0xcfe8ff, 0x4a5a2a, 1.25); R.scene.add(R.hemi);
  R.sun = new THREE.DirectionalLight(0xfff0d0, 2.3); R.sun.castShadow = true;
  R.sun.shadow.mapSize.set(2048, 2048);
  Object.assign(R.sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 160 });
  R.scene.add(R.sun, R.sun.target);
  R.torch = new THREE.PointLight(0xffb060, 0, 26, 1.4); R.scene.add(R.torch);
  // Partikel
  const N = 900;
  R.pmesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .9 }), N);
  R.pmesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); R.pmesh.frustumCulled = false;
  R.pmesh.setColorAt(0, new THREE.Color(1, 1, 1));
  R.scene.add(R.pmesh); R.parts = []; R.pN = N;
  // Zielkreis
  R.ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.25, 24), new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, opacity: .85, depthWrite: false }));
  R.ring.rotation.x = -Math.PI / 2; R.ring.visible = false; R.scene.add(R.ring);
  addEventListener('resize', resize); resize();
}
function resize() {
  R.renderer.setPixelRatio(R.pixel ? .5 : Math.min(2, devicePixelRatio));
  R.renderer.setSize(innerWidth, innerHeight);
  R.renderer.domElement.classList.toggle('pixel', R.pixel);
  R.camera.aspect = innerWidth / innerHeight; R.camera.updateProjectionMatrix();
}

// ---------- NPCs ----------
function spawnNpcs() {
  for (const n of NPCS) {
    const look = NPC_LOOKS[n.look];
    const m = makeHumanoid({ ...look, female: look.female });
    const y = heightAt(n.x, n.z);
    m.g.position.set(n.x, y, n.z);
    const toCenter = Object.values(CAMPS).reduce((a, c) => Math.hypot(c.x - n.x, c.z - n.z) < Math.hypot(a.x - n.x, a.z - n.z) ? c : a);
    m.g.rotation.y = Math.atan2(toCenter.x - n.x, toCenter.z - n.z);
    R.scene.add(m.g);
    m.g.traverse(o => o.userData.pick = 'n:' + n.id);
    // Quest-Zeichen
    const mark = new THREE.Group(); mark.position.set(n.x, y + 4.4, n.z); R.scene.add(mark);
    const ex = new THREE.Group(); glowPart(ex, .3, .8, .3, 0xffd84a, 0, .35, 0); glowPart(ex, .3, .3, .3, 0xffd84a, 0, -.4, 0); mark.add(ex);
    const q = new THREE.Group(); glowPart(q, .6, .22, .3, 0xffd84a, 0, .75, 0); glowPart(q, .22, .4, .3, 0xffd84a, .2, .5, 0); glowPart(q, .22, .25, .3, 0xffd84a, 0, .2, 0); glowPart(q, .22, .22, .3, 0xffd84a, 0, -.3, 0); mark.add(q);
    R.npcs.push({ def: n, m, y, mark, ex, q, t: Math.random() * 5 });
    addSolid({ x: n.x, z: n.z, r: .7 });
  }
}

// ---------- Figuren abgleichen ----------
function entMesh(id, make) {
  let e = R.ents.get(id);
  if (!e) { const m = make(); R.scene.add(m.g); m.g.traverse(o => o.userData.pick = id); e = { m, x: null, z: null, y: 0, rot: 0, t: Math.random() * 10, swing: 0, seq: -1, used: true }; R.ents.set(id, e); }
  e.used = true; return e;
}
function playerKey(p) { return [p.cls, p.gen, p.skin, p.hair, p.glow || 0].join('|'); }
function syncEntities(dt) {
  for (const e of R.ents.values()) e.used = false;
  const V = VIEW();
  const meX = ME.x, meZ = ME.z;
  // Spieler
  for (const p of V.players.values()) {
    const id = 'p:' + p.id, isMe = p.id === NET.myId;
    let e = R.ents.get(id);
    const key = playerKey(isMe ? { ...p, ...CHAR, glow: CHAR_GLOW() } : p);
    if (e && e.key !== key) { R.scene.remove(e.m.g); if (e.horse) R.scene.remove(e.horse.g); R.ents.delete(id); e = null; }
    e = entMesh(id, () => makeHero(isMe ? { cls: CHAR.cls, gen: CHAR.gen, skin: CHAR.skin, hair: CHAR.hair, glow: CHAR_GLOW() } : p));
    e.key = key;
    const tx = isMe ? ME.x : p.x, ty = isMe ? ME.y : p.y, tz = isMe ? ME.z : p.z, trot = isMe ? ME.rot : p.rot;
    if (e.x === null || isMe || Math.hypot(tx - e.x, tz - e.z) > 20) { e.x = tx; e.z = tz; e.y = ty; e.rot = trot; }
    else { const k = Math.min(1, dt * 12); e.x = lerp(e.x, tx, k); e.z = lerp(e.z, tz, k); e.y = lerp(e.y, ty, k); e.rot += wrapAngle(trot - e.rot) * k; }
    const mounted = isMe ? ME.mounted : p.mounted;
    if (mounted && !e.horse) { e.horse = makeHorse(); R.scene.add(e.horse.g); }
    if (e.horse) { e.horse.g.visible = !!mounted && !(isMe ? ME.dead : p.dead); e.horse.g.position.set(e.x, e.y, e.z); e.horse.g.rotation.y = e.rot; if (mounted) { const w = Math.sin(e.t * 9) * Math.min(1, (isMe ? ME.mv : p.mv)); e.horse.legs.forEach((L, i) => L.rotation.x = (i % 3 ? w : -w) * .8); e.horse.tail.rotation.y = Math.sin(e.t * 3) * .2; } }
    e.m.g.position.set(e.x, e.y, e.z); e.m.g.rotation.y = e.rot;
    e.t += dt; e.swing = Math.max(0, e.swing - dt * 3.2);
    const casting = isMe ? !!ME.cast : !!p.cast;
    animate(e.m, { t: e.t, move: isMe ? ME.mv : p.mv, swing: e.swing, cast: casting, dead: isMe ? ME.dead : p.dead, mounted, air: isMe ? ME.air : p.air }, dt);
    e.m.g.visible = !(isMe && CAM.dist < 2.2);
  }
  // Gegner
  for (const en of V.enemies.values()) {
    const id = 'e:' + en.id;
    if (Math.abs(en.x - meX) > 110 || Math.abs(en.z - meZ) > 110) continue;
    const e = entMesh(id, () => makeEnemy(en.type));
    if (e.x === null || Math.hypot(en.x - e.x, en.z - e.z) > 15) { e.x = en.x; e.z = en.z; e.y = en.y; e.rot = en.rot; }
    else { const k = Math.min(1, dt * 10); e.x = lerp(e.x, en.x, k); e.z = lerp(e.z, en.z, k); e.y = lerp(e.y, en.y, k); e.rot += wrapAngle(en.rot - e.rot) * k; }
    if (e.seq !== en.atkSeq) { if (e.seq >= 0) e.swing = 1; e.seq = en.atkSeq; }
    e.t += dt; e.swing = Math.max(0, e.swing - dt * 3);
    e.m.g.position.set(e.x, e.y, e.z); e.m.g.rotation.y = e.rot;
    e.deadT = en.dead ? (e.deadT || 0) + dt : 0;
    e.m.g.visible = !(en.dead && e.deadT > 6);
    animate(e.m, { t: e.t, move: en.mv, swing: e.swing, cast: en.castT > 0, dead: en.dead }, dt);
    if (en.enraged && !en.dead && Math.random() < dt * 8) particle(e.x + rnd(-1, 1), e.y + rnd(1, 3), e.z + rnd(-1, 1), 0, 2, 0, .6, .25, 0xff3a1a);
  }
  for (const [id, e] of R.ents) if (!e.used) { R.scene.remove(e.m.g); disposeModel(e.m.g); if (e.horse) { R.scene.remove(e.horse.g); disposeModel(e.horse.g); } R.ents.delete(id); }
}

// ---------- Partikel ----------
function particle(x, y, z, vx, vy, vz, life, size, color, grav = 0) {
  if (R.parts.length >= R.pN) R.parts.shift();
  R.parts.push({ x, y, z, vx, vy, vz, life, max: life, size, c: new THREE.Color(color), grav });
}
function burst(x, y, z, n, color, spd = 4, size = .25, life = .7, up = 2) {
  for (let i = 0; i < n; i++) particle(x, y, z, rnd(-spd, spd), rnd(0, spd) + up, rnd(-spd, spd), life * rnd(.6, 1.2), size * rnd(.6, 1.3), color, 8);
}
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function updateParticles(dt) {
  const P = R.parts;
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; p.life -= dt; if (p.life <= 0) { P.splice(i, 1); continue; } p.vy -= p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
  for (let i = 0; i < R.pN; i++) {
    const p = P[i];
    if (!p) { _m4.makeScale(0, 0, 0); R.pmesh.setMatrixAt(i, _m4); continue; }
    const s = p.size * Math.min(1, p.life / p.max * 2);
    _m4.compose(_v.set(p.x, p.y, p.z), _q, _s.set(s, s, s)); R.pmesh.setMatrixAt(i, _m4); R.pmesh.setColorAt(i, p.c);
  }
  R.pmesh.instanceMatrix.needsUpdate = true; if (R.pmesh.instanceColor) R.pmesh.instanceColor.needsUpdate = true;
}

// ---------- Geschosse ----------
const PROJ_COL = { fire: 0xff7a1a, frost: 0x7ad8ff, arcane: 0xc87aff, holy: 0xffe880, arrow: 0x8a6a3a, poison: 0x6ae83a, net: 0xd8d8d8 };
function entPos(id) {
  const e = R.ents.get(id);
  if (e) return { x: e.x, y: e.y + (e.m.h || 2.5) * .55, z: e.z };
  const V = VIEW();
  if (id.startsWith('e:')) { const o = V.enemies.get(+id.slice(2)); if (o) return { x: o.x, y: o.y + 1.5, z: o.z }; }
  if (id.startsWith('p:')) { const o = V.players.get(id.slice(2)); if (o) return { x: o.x, y: o.y + 1.6, z: o.z }; }
  return null;
}
function spawnProj(k, from, to, t) {
  const a = entPos(from); if (!a) return;
  const col = PROJ_COL[k] || 0xffffff;
  const g = new THREE.Group();
  if (k === 'arrow' || k === 'poison') { part(g, .08, .08, 1.2, 0x8a6a3a, 0, 0, 0); glowPart(g, .14, .14, .2, col, 0, 0, .6); }
  else if (k === 'net') { glowPart(g, .8, .8, .1, col, 0, 0, 0); }
  else { glowPart(g, .5, .5, .5, col, 0, 0, 0); glowPart(g, .3, .3, .3, 0xffffff, 0, 0, 0); }
  g.position.set(a.x, a.y, a.z); R.scene.add(g);
  R.projs.push({ g, k, to, t: 0, max: Math.max(.05, t), sx: a.x, sy: a.y, sz: a.z, col });
  sfx(k === 'poison' || k === 'net' ? 'arrow' : k);
}
function updateProjs(dt) {
  for (let i = R.projs.length - 1; i >= 0; i--) {
    const p = R.projs[i]; p.t += dt;
    const b = entPos(p.to), f = Math.min(1, p.t / p.max);
    if (!b || f >= 1) {
      if (b) burst(b.x, b.y, b.z, p.k === 'arrow' ? 3 : 10, p.col, 3, .25, .5, 1);
      R.scene.remove(p.g); R.projs.splice(i, 1); continue;
    }
    const x = lerp(p.sx, b.x, f), y = lerp(p.sy, b.y, f) + Math.sin(f * Math.PI) * (p.k === 'arrow' ? 1.2 : .4), z = lerp(p.sz, b.z, f);
    p.g.lookAt(x + (b.x - p.sx), y, z + (b.z - p.sz));
    p.g.position.set(x, y, z);
    if (p.k !== 'arrow' && Math.random() < .8) particle(x, y, z, rnd(-.5, .5), rnd(-.5, .5), rnd(-.5, .5), .35, .22, p.col);
  }
}

// ---------- Ringe und Bodenmarkierungen ----------
function ringFx(x, z, r, color, dur = .5) {
  const m = new THREE.Mesh(new THREE.RingGeometry(.8, 1, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .8, depthWrite: false, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, heightAt(x, z) + .3, z); R.scene.add(m);
  R.rings.push({ m, r, t: 0, max: dur });
}
function updateRings(dt) {
  for (let i = R.rings.length - 1; i >= 0; i--) {
    const r = R.rings[i]; r.t += dt; const f = r.t / r.max;
    if (f >= 1) { R.scene.remove(r.m); r.m.geometry.dispose(); R.rings.splice(i, 1); continue; }
    r.m.scale.setScalar(.2 + f * r.r); r.m.material.opacity = .8 * (1 - f);
  }
}
function updateTele() {
  const seen = new Set();
  for (const t of VIEW().tele) {
    seen.add(t.id);
    let o = R.tele.get(t.id);
    if (!o) {
      const g = new THREE.Group();
      const edge = new THREE.Mesh(new THREE.RingGeometry(t.r - .25, t.r, 40), new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: .9, depthWrite: false, side: THREE.DoubleSide }));
      const fill = new THREE.Mesh(new THREE.CircleGeometry(t.r, 40), new THREE.MeshBasicMaterial({ color: 0xff5a2a, transparent: true, opacity: .35, depthWrite: false, side: THREE.DoubleSide }));
      edge.rotation.x = fill.rotation.x = -Math.PI / 2;
      g.add(edge, fill); g.position.set(t.x, heightAt(t.x, t.z) + .25, t.z); R.scene.add(g);
      o = { g, fill }; R.tele.set(t.id, o);
      if (Math.hypot(ME.x - t.x, ME.z - t.z) < t.r + 4) sfx('warn');
    }
    o.fill.scale.setScalar(Math.max(.02, 1 - t.t / t.max));
  }
  for (const [id, o] of R.tele) if (!seen.has(id)) { R.scene.remove(o.g); R.tele.delete(id); }
}

// ---------- Schwebende Zahlen ----------
function floatText(x, y, z, text, color, size = 18) {
  const d = h('div', 'ftext', esc(text)); d.style.color = color; d.style.fontSize = size + 'px';
  $('ui3d').appendChild(d);
  R.texts.push({ d, x: x + rnd(-.5, .5), y, z: z + rnd(-.5, .5), t: 0, max: 1.1 });
}
const _p = new THREE.Vector3();
function project(x, y, z) {
  _p.set(x, y, z).project(R.camera);
  if (_p.z > 1) return null;
  return [(_p.x + 1) / 2 * innerWidth, (1 - _p.y) / 2 * innerHeight];
}
function updateTexts(dt) {
  for (let i = R.texts.length - 1; i >= 0; i--) {
    const t = R.texts[i]; t.t += dt; t.y += dt * 1.6;
    if (t.t >= t.max) { t.d.remove(); R.texts.splice(i, 1); continue; }
    const s = project(t.x, t.y, t.z);
    if (!s) { t.d.style.display = 'none'; continue; }
    t.d.style.display = ''; t.d.style.left = s[0] + 'px'; t.d.style.top = s[1] + 'px'; t.d.style.opacity = Math.min(1, (t.max - t.t) * 3);
  }
}

// ---------- Namensschilder ----------
function conColor(lvl) { const d = lvl - CHAR.lvl; return d >= 5 ? '#ff3030' : d >= 3 ? '#ff8a2a' : d >= -2 ? '#ffd84a' : d >= -4 ? '#3ec04a' : '#9d9d9d'; }
function plate(id) {
  let p = R.plates.get(id);
  if (!p) { p = { d: h('div', 'plate'), used: true }; p.d.innerHTML = '<div class="pn"></div><div class="pb"><div></div></div>'; $('ui3d').appendChild(p.d); R.plates.set(id, p); p.n = p.d.firstChild; p.b = p.d.lastChild; p.bf = p.b.firstChild; }
  p.used = true; return p;
}
function updatePlates() {
  for (const p of R.plates.values()) p.used = false;
  const V = VIEW();
  const show = (id, x, y, z, name, color, hp, maxHp, showBar) => {
    if (Math.hypot(x - ME.x, z - ME.z) > 48) return;
    const s = project(x, y, z); if (!s) return;
    const p = plate(id);
    if (p.name !== name) { p.n.textContent = name; p.name = name; }
    p.n.style.color = color;
    p.b.style.display = showBar ? '' : 'none';
    if (showBar) p.bf.style.width = Math.max(0, hp / maxHp * 100) + '%';
    p.d.style.left = s[0] + 'px'; p.d.style.top = s[1] + 'px'; p.d.style.display = '';
    p.d.classList.toggle('sel', ME.target === id);
  };
  for (const en of V.enemies.values()) {
    const e = R.ents.get('e:' + en.id); if (!e || en.dead) continue;
    const t = ENEMY_TYPES[en.type];
    show('e:' + en.id, e.x, e.y + e.m.h + .5, e.z, `${t.name} ${en.lvl}${en.elite || en.boss || en.rare ? '★' : ''}`, ME.target === 'e:' + en.id ? '#ffffff' : en.fight && en.tgt === NET.myId ? '#ff5050' : conColor(en.lvl), en.hp, en.max, en.hp < en.max || ME.target === 'e:' + en.id);
  }
  for (const pl of V.players.values()) {
    if (pl.id === NET.myId) continue;
    const e = R.ents.get('p:' + pl.id); if (!e) continue;
    show('p:' + pl.id, e.x, e.y + 3.6 + (pl.mounted ? 1.3 : 0), e.z, pl.name + (pl.dead ? ' (tot)' : ''), '#7fe08a', pl.hp, pl.maxHp, true);
  }
  for (const n of R.npcs) show('n:' + n.def.id, n.def.x, n.y + 3.7, n.def.z, n.def.name + (n.def.title ? ` <${n.def.title}>` : ''), '#ffd84a', 1, 1, false);
  for (const [id, p] of R.plates) if (!p.used) p.d.style.display = 'none';
}

// ---------- Quest-Zeichen und Sammelobjekte ----------
function updateMarkers(dt) {
  for (const n of R.npcs) {
    const st = CHAR ? npcQuestState(n.def.id) : null;
    n.mark.visible = !!st; n.ex.visible = st === '!'; n.q.visible = st === '?' || st === 'grey';
    if (st === 'grey') n.q.children.forEach(c => c.material = R.greyMat || (R.greyMat = new THREE.MeshBasicMaterial({ color: 0x9a9a9a })));
    else n.q.children.forEach(c => c.material = MDL.glow);
    n.t += dt; n.mark.rotation.y += dt * 1.5; n.mark.position.y = n.y + 4.4 + Math.sin(n.t * 2.5) * .15;
    if (n.def.look !== 'guard') n.m.armL.rotation.x = Math.sin(n.t * .7) * .1;
  }
  for (const g of GATHER_NODES) {
    const need = CHAR && gatherNeeded(g.item), avail = !GATHER_PICKED.has(g.id);
    g.mesh.visible = avail;
    if (avail && need) { g.mesh.rotation.y += dt; if (Math.random() < dt * 3 && Math.hypot(g.x - ME.x, g.z - ME.z) < 50) particle(g.x + rnd(-.5, .5), heightAt(g.x, g.z) + rnd(.5, 1.5), g.z + rnd(-.5, .5), 0, 1, 0, 1, .15, 0xffe880); }
  }
  for (const p of WORLD.portals) { p.m.material.opacity = .55 + Math.sin(performance.now() / 300) * .2; if (Math.random() < dt * 6 && Math.hypot(p.x - ME.x, p.z - ME.z) < 40) particle(p.x + rnd(-2, 2), heightAt(p.x, p.z) + rnd(1, 7), p.z + rnd(-2, 2), 0, 1, 0, 1, .2, p.m.material.color.getHex()); }
  for (const f of WORLD.fires) { const k = 1 + Math.sin(performance.now() / 60 + f.light.position.x) * .15; f.a.scale.y = k; f.b.scale.y = 2 - k; f.light.intensity = 22 + k * 8; }
  for (const a of WORLD.anim) if (a.kind === 'lava') a.m.material.color.setHSL(.05, 1, .45 + Math.sin(performance.now() / 500) * .05);
}

// ---------- Kamera und Stimmung ----------
const _sky = new THREE.Color(), _fogC = new THREE.Color(), _camRay = new THREE.Raycaster();
function updateCamera(dt) {
  const zone = zoneAt(ME.x, ME.z), Z = ZONES[zone];
  _sky.setHex(Z.sky); R.scene.background.lerp(_sky, Math.min(1, dt * 2)); R.scene.fog.color.copy(R.scene.background);
  R.scene.fog.near = lerp(R.scene.fog.near, Z.fog[0], dt * 2); R.scene.fog.far = lerp(R.scene.fog.far, Z.fog[1], dt * 2);
  const dg = Z.dungeon;
  R.hemi.intensity = lerp(R.hemi.intensity, dg ? .45 : 1.25, dt * 3);
  R.sun.intensity = lerp(R.sun.intensity, dg ? .25 : 2.3, dt * 3);
  R.torch.intensity = lerp(R.torch.intensity, dg ? 60 : 0, dt * 3);
  R.torch.position.set(ME.x, ME.y + 4, ME.z);
  // Wetter
  if (Math.random() < dt * 30) {
    const x = ME.x + rnd(-30, 30), z = ME.z + rnd(-30, 30), y = ME.y + rnd(8, 16);
    if (zone === 'frostgipfel') particle(x, y, z, rnd(-.5, .5), -2.5, rnd(-.5, .5), 5, .15, 0xffffff);
    if (zone === 'glutberge') particle(x, ME.y + rnd(0, 4), z, rnd(-.3, .3), 1.2, rnd(-.3, .3), 4, .14, Math.random() < .5 ? 0xff7a2a : 0x5a5050);
    if (zone === 'nebelsumpf' && Math.random() < .3) particle(x, ME.y + rnd(.5, 3), z, rnd(-.4, .4), rnd(-.2, .2), rnd(-.4, .4), 4, .12, 0xd8ff7a);
  }
  const yaw = ME.rot + CAM.off;
  const tx = ME.x, ty = ME.y + 2.4 + (ME.mounted ? 1.2 : 0), tz = ME.z;
  let d = CAM.dist;
  const dirX = -Math.sin(yaw) * Math.cos(CAM.pitch), dirY = Math.sin(CAM.pitch), dirZ = -Math.cos(yaw) * Math.cos(CAM.pitch);
  if (dg) { // Kamera nicht durch Wände
    const D = DUNGEONS[dungeonAt(ME.x)];
    for (let s = .5; s <= d; s += .4) if (!dCell(D, tx + dirX * s, tz + dirZ * s) && ty + dirY * s < 7.5) { d = Math.max(1.5, s - .6); break; }
  } else { // Kamera nicht in Bäume und Häuser
    _camRay.set(_v.set(tx, ty, tz), _s.set(dirX, dirY, dirZ)); _camRay.far = d;
    const near = WORLD.solidMeshes.filter(m => m.geometry.boundingSphere.center.distanceTo(_v) < m.geometry.boundingSphere.radius + d);
    const hit = _camRay.intersectObjects(near, false)[0];
    if (hit) d = Math.max(1.5, hit.distance - .4);
  }
  let cx = tx + dirX * d, cy = ty + dirY * d, cz = tz + dirZ * d;
  if (!dg) cy = Math.max(cy, heightAt(cx, cz) + .7);
  R.camera.position.set(cx, cy, cz);
  R.camera.lookAt(tx, ty, tz);
  R.sun.position.set(ME.x + 35, ME.y + 60, ME.z + 25); R.sun.target.position.set(ME.x, ME.y, ME.z);
  // Zielkreis
  const te = ME.target ? R.ents.get(ME.target) : null;
  R.ring.visible = !!te && te.m.g.visible;
  if (te) {
    const isEnemy = ME.target.startsWith('e:'), s = isEnemy ? (ENEMY_TYPES[VIEW().enemies.get(+ME.target.slice(2))?.type]?.size || 1) * 1.3 : 1.1;
    R.ring.position.set(te.x, te.y + .15, te.z); R.ring.scale.setScalar(s); R.ring.material.color.setHex(isEnemy ? 0xff3a2a : 0x3ec04a);
  }
}
const _ray = new THREE.Raycaster();
function pickAt(sx, sy) {
  _ray.setFromCamera({ x: sx / innerWidth * 2 - 1, y: -sy / innerHeight * 2 + 1 }, R.camera);
  const objs = [];
  for (const e of R.ents.values()) if (e.m.g.visible) objs.push(e.m.g);
  for (const n of R.npcs) objs.push(n.m.g);
  for (const g of GATHER_NODES) if (g.mesh.visible && Math.hypot(g.x - ME.x, g.z - ME.z) < 40) objs.push(g.mesh);
  const hit = _ray.intersectObjects(objs, true)[0];
  if (!hit) return null;
  let o = hit.object; while (o && !o.userData.pick) { if (GATHER_NODES.some(g => g.mesh === o)) return 'g:' + GATHER_NODES.find(g => g.mesh === o).id; o = o.parent; }
  return o ? o.userData.pick : null;
}
function renderFrame(dt) {
  syncEntities(dt); updateParticles(dt); updateProjs(dt); updateRings(dt); updateTele(); updateTexts(dt); updateMarkers(dt); updateCamera(dt); updatePlates();
  R.renderer.render(R.scene, R.camera);
}
