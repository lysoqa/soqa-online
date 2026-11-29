// Klötzchen-Modelle: Figuren, Gegner, NPCs, Reittier, Deko (alles im Code gebaut)
const MDL = {};
function modelsInit() {
  // Graues Pixel-Rauschen als Grundtextur, Farbe kommt aus den Eckpunkten
  const c = document.createElement('canvas'); c.width = c.height = 8;
  const g = c.getContext('2d');
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = 200 + Math.random() * 55 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 1, 1); }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.colorSpace = THREE.SRGBColorSpace;
  MDL.tex = tex;
  MDL.mat = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, flatShading: true });
  MDL.glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  MDL.trans = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, flatShading: true, transparent: true, opacity: .8 });
  MDL.geo = {};
}
function colorize(geo, color, vary = 0) {
  const c = new THREE.Color(color), n = geo.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const k = 1 + (vary ? (Math.random() - .5) * vary : 0); arr[i * 3] = c.r * k; arr[i * 3 + 1] = c.g * k; arr[i * 3 + 2] = c.b * k; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}
function boxGeo(w, h, d, color) {
  const key = `${w}|${h}|${d}|${color}`;
  if (!MDL.geo[key]) MDL.geo[key] = colorize(new THREE.BoxGeometry(w, h, d), color);
  return MDL.geo[key];
}
// Ein Klötzchen an ein Elternteil hängen
function part(parent, w, h, d, color, x, y, z, mat) {
  const m = new THREE.Mesh(boxGeo(w, h, d, color), mat || MDL.mat);
  m.position.set(x, y, z); m.castShadow = true;
  parent.add(m); return m;
}
const glowPart = (p, w, h, d, c, x, y, z) => { const m = part(p, w, h, d, c, x, y, z, MDL.glow); m.castShadow = false; return m; };
function pivot(parent, x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

// ---------- Zusammenfügen vieler Teile zu einem Netz (für Bäume, Häuser, Wände) ----------
class Merger {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; }
  add(geo, m, color, vary = .12) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    const c = new THREE.Color(color), k = 1 + (Math.random() - .5) * vary;
    const nm = new THREE.Matrix3().getNormalMatrix(m), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.nor.push(v.x, v.y, v.z);
      this.col.push(c.r * k, c.g * k, c.b * k);
      if (uv) this.uv.push(uv.getX(i), uv.getY(i)); else this.uv.push(0, 0);
    }
  }
  box(w, h, d, color, x, y, z, ry = 0, rx = 0, rz = 0) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(w, h, d));
    this.add(MDL.unitBox || (MDL.unitBox = new THREE.BoxGeometry(1, 1, 1).toNonIndexed()), m, color);
  }
  shape(geo, color, x, y, z, s = 1, ry = 0, rx = 0, sy) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)), new THREE.Vector3(s, sy || s, s));
    this.add(geo, m, color);
  }
  addColored(geo, m) {  // Teil mit eigenen Eckpunkt-Farben übernehmen
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, c = g.attributes.color;
    const nm = new THREE.Matrix3().getNormalMatrix(m), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.nor.push(v.x, v.y, v.z);
      this.col.push(c.getX(i), c.getY(i), c.getZ(i));
      if (uv) this.uv.push(uv.getX(i), uv.getY(i)); else this.uv.push(0, 0);
    }
  }
  mesh(mat) {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat || MDL.mat); m.castShadow = true; m.receiveShadow = true;
    return m;
  }
}

// Teile, die sich nicht gegeneinander bewegen, zu einem Netz zusammenfassen (weniger Zeichenaufrufe)
function compactModel(obj) {
  for (const c of [...obj.children]) if (c.children.length) compactModel(c);
  const groups = new Map();
  for (const c of obj.children) if (c.isMesh && !c.children.length && !c.userData.keep && c.geometry.attributes.color) {
    if (!groups.has(c.material)) groups.set(c.material, []); groups.get(c.material).push(c);
  }
  for (const [mat, list] of groups) {
    if (list.length < 2) continue;
    const M = new Merger();
    for (const c of list) { c.updateMatrix(); M.addColored(c.geometry, c.matrix); obj.remove(c); }
    const m = M.mesh(mat); m.receiveShadow = false; m.castShadow = mat !== MDL.glow; m.userData.merged = true;
    obj.add(m);
  }
  return obj;
}
function disposeModel(g) { g.traverse(o => { if (o.userData.merged) o.geometry.dispose(); }); }

// ---------- Menschenähnliche Figur (Spieler, NPCs, manche Gegner) ----------
// o: {body, accent, legs, skin, hair, female, hat, hood, robe, helmet, weapon, offhand, bones, crown, fur, glowWeapon}
function makeHumanoid(o) {
  const root = new THREE.Group();
  const body = pivot(root, 0, 0, 0);
  const fw = o.female ? .88 : 1;
  const legC = o.legs ?? o.body;
  const legL = pivot(body, -.24, 1.05, 0), legR = pivot(body, .24, 1.05, 0);
  for (const L of [legL, legR]) {
    if (o.bones) { part(L, .18, 1, .18, o.skin, 0, -.5, 0); }
    else { part(L, .36, 1, .4, legC, 0, -.5, 0); part(L, .4, .25, .5, o.boots ?? 0x4a3020, 0, -.92, .05); }
  }
  if (o.robe) part(body, .95 * fw, .7, .6, o.body, 0, .75, 0);   // Robensaum
  const torso = part(body, 1 * fw, 1.1, .6, o.bones ? 0x5a5448 : o.body, 0, 1.6, 0);
  if (o.bones) { for (let i = 0; i < 3; i++) part(body, .9 * fw, .1, .62, o.skin, 0, 1.3 + i * .28, 0); }
  if (o.accent != null && !o.bones) part(body, .9 * fw, .95, .05, o.accent, 0, 1.5, .31);
  if (o.belt != null) part(body, 1.04 * fw, .15, .64, o.belt, 0, 1.12, 0);
  if (o.fur) { part(body, 1.15 * fw, .4, .7, o.accent ?? 0xffffff, 0, 2.1, 0); }
  if (o.female && !o.bones) part(body, .7, .25, .2, o.body, 0, 1.8, .32);
  const head = pivot(body, 0, 2.15, 0);
  part(head, .75, .75, .7, o.skin, 0, .38, 0);
  if (!o.helmet && !o.hood && !o.bones) {
    part(head, .8, .25, .75, o.hair, 0, .78, -.02);
    part(head, .8, .45, .2, o.hair, 0, .5, -.3);
    if (o.female) { part(head, .78, .9, .22, o.hair, 0, .2, -.34); part(head, .15, .7, .5, o.hair, -.42, .3, -.05); part(head, .15, .7, .5, o.hair, .42, .3, -.05); }
    else if (o.beard) part(head, .6, .3, .2, o.hair, 0, .08, .33);
  }
  // Augen
  if (o.bones) { glowPart(head, .14, .12, .05, 0x8a3ad8, -.16, .42, .36); glowPart(head, .14, .12, .05, 0x8a3ad8, .16, .42, .36); }
  else { part(head, .12, .12, .05, 0x1a1a22, -.16, .42, .36); part(head, .12, .12, .05, 0x1a1a22, .16, .42, .36); }
  if (o.helmet) {
    part(head, .84, .5, .8, o.helmet, 0, .6, 0);
    part(head, .84, .3, .14, o.helmet, 0, .24, -.34);
    part(head, .12, .5, .7, o.helmet, -.4, .3, 0); part(head, .12, .5, .7, o.helmet, .4, .3, 0);
    if (o.plume) part(head, .12, .35, .55, o.plume, 0, 1, -.05);
    if (o.female) part(head, .2, .9, .2, o.hair, 0, .1, -.45);
  }
  if (o.hood) { part(head, .86, .55, .82, o.hood, 0, .62, -.02); part(head, .86, .6, .2, o.hood, 0, .3, -.36); part(head, .12, .55, .7, o.hood, -.42, .35, 0); part(head, .12, .55, .7, o.hood, .42, .35, 0); }
  if (o.hat) { part(head, 1.1, .12, 1.1, o.hat, 0, .8, 0); part(head, .6, .45, .6, o.hat, 0, 1.08, 0); part(head, .35, .4, .35, o.hat, .05, 1.45, -.05); part(head, .18, .3, .18, o.hat, .1, 1.75, -.1); }
  if (o.strawhat) { part(head, 1.3, .1, 1.3, 0xd8c070, 0, .8, 0); part(head, .7, .3, .7, 0xd8c070, 0, .95, 0); }
  if (o.crown) { part(head, .86, .25, .82, 0xe8b23a, 0, .85, 0); for (const x of [-.32, 0, .32]) part(head, .15, .25, .15, 0xe8b23a, x, 1.08, .3); }
  const armL = pivot(body, -.68 * fw, 2.05, 0), armR = pivot(body, .68 * fw, 2.05, 0);
  for (const A of [armL, armR]) {
    part(A, o.bones ? .18 : .32, .95, o.bones ? .18 : .36, o.bones ? o.skin : (o.sleeve ?? o.body), 0, -.42, 0);
    part(A, .3, .2, .32, o.gloves ?? o.skin, 0, -.95, 0);
  }
  if (o.pauldron != null) { part(armL, .5, .3, .5, o.pauldron, 0, 0, 0); part(armR, .5, .3, .5, o.pauldron, 0, 0, 0); }
  // Waffe (rechte Hand) – zeigt im Ruhezustand nach vorne
  const wpn = pivot(armR, 0, -.95, .1); wpn.rotation.x = Math.PI / 2;
  const glowC = o.glowWeapon;
  const W = o.weapon;
  const wm = o.weaponModel && assetModel(o.weaponModel.model, o.weaponModel);
  if (wm) { wm.position.y = -(o.weaponModel.start || 0); wpn.add(wm); }
  else if (W === 'sword') { part(wpn, .14, 1.4, .06, glowC ?? 0xd0d8e0, 0, .85, 0, glowC ? MDL.glow : null); part(wpn, .5, .1, .14, 0xe8b23a, 0, .15, 0); part(wpn, .1, .3, .1, 0x4a3020, 0, -.05, 0); }
  if (W === 'axe') { part(wpn, .12, 1.6, .12, 0x5a3a20, 0, .7, 0); part(wpn, .1, .7, .6, glowC ?? 0xb8c0c8, 0, 1.3, .25, glowC ? MDL.glow : null); }
  if (W === 'club') { part(wpn, .2, 1.2, .2, 0x6a4a2a, 0, .6, 0); part(wpn, .4, .5, .4, 0x5a3a1a, 0, 1.3, 0); }
  if (W === 'mace') { part(wpn, .12, 1.1, .12, 0x6a4a2a, 0, .55, 0); part(wpn, .35, .35, .35, glowC ?? 0xe8c060, 0, 1.15, 0, glowC ? MDL.glow : null); }
  if (W === 'staff') { part(wpn, .14, 2.6, .14, 0x6a4a2a, 0, .5, 0); glowPart(wpn, .32, .32, .32, glowC ?? o.orb ?? 0x9ae0ff, 0, 1.9, 0); }
  if (W === 'claws') { for (const x of [-.1, .1]) part(wpn, .06, .5, .06, 0xe8e8e8, x, .3, 0); }
  if (W === 'bow') { // Bogen in der linken Hand, aufrecht
    const bow = pivot(armL, 0, -.95, .15);
    part(bow, .1, 1.1, .1, 0x7a5030, 0, 0, .15); part(bow, .1, .6, .1, 0x7a5030, 0, .7, 0, null).rotation.x = .5; part(bow, .1, .6, .1, 0x7a5030, 0, -.7, 0).rotation.x = -.5;
    part(bow, .03, 2, .03, 0xe8e8e8, 0, 0, -.1, MDL.glow);
    if (glowC) glowPart(bow, .14, .3, .14, glowC, 0, 0, .2);
    part(body, .3, .9, .3, 0x6a4020, .3, 1.8, -.4).rotation.z = .3; // Köcher
  }
  if (o.offhand === 'shield') { part(armL, .12, 1, .85, o.shieldC ?? 0x2e5aa8, -.24, -.55, .2); part(armL, .14, .25, .25, 0xe8b23a, -.3, -.55, .2); }
  if (o.offhand === 'book') part(armL, .3, .4, .1, 0x8a2a2a, 0, -1.05, .2);
  if (o.apron) part(body, .8, 1.1, .05, 0x5a3a20, 0, 1.3, .32);
  if (o.cape != null) { const cape = pivot(body, 0, 2.15, -.32); part(cape, .95 * fw, 1.7, .08, o.cape, 0, -.85, 0); root.userData.cape = cape; }
  const s = o.size || 1; root.scale.setScalar(s);
  compactModel(root); return { g: root, body, legL, legR, armL, armR, head, kind: 'humanoid', h: 3 * s };
}

// Aussehen der Spielerklassen
function heroLook(cls, female, skin, hair, glow) {
  const base = { female, skin: SKIN[skin] ?? SKIN[0], hair: HAIR[hair] ?? HAIR[0], glowWeapon: glow };
  if (cls === 'krieger') return { ...base, weaponModel: WEAPON_MODELS.krieger, body: 0xa8afb8, accent: 0xa83030, legs: 0x7a8088, helmet: 0xb8bfc8, plume: 0xd83a3a, pauldron: 0x9098a0, gloves: 0x8a9098, weapon: 'sword', offhand: 'shield', shieldC: 0xa83030, belt: 0x4a3020, beard: true };
  if (cls === 'magier') return { ...base, body: 0x3a4ab8, accent: 0xe8c060, robe: true, legs: 0x2a3a98, hat: 0x2a3290, weapon: 'staff', orb: 0x9ae0ff, belt: 0xe8c060, boots: 0x2a2a4a };
  if (cls === 'priester') return { ...base, body: 0xe8e4d8, accent: 0xe8b23a, robe: true, legs: 0xd8d4c8, weapon: 'mace', offhand: 'book', belt: 0xe8b23a, boots: 0x8a7050, cape: 0xe8b23a };
  return { ...base, body: 0x6a4a2a, accent: 0x3a6a2a, legs: 0x5a3e22, hood: female ? null : 0x3a6a2a, weapon: 'bow', belt: 0x3a2414, cape: 0x3a6a2a, gloves: 0x4a3020, beard: true };
}
function makeHero(p) {
  const glow = p.glow ? RARITY[p.glow].color : null;
  return makeHumanoid(heroLook(p.cls, p.gen === 'w', p.skin, p.hair, glow ? parseInt(glow.slice(1), 16) : null));
}
const NPC_LOOKS = {
  guard: { body: 0xa8afb8, accent: 0x2e5aa8, helmet: 0xb8bfc8, plume: 0x2e5aa8, weapon: 'sword', offhand: 'shield', pauldron: 0x9098a0, skin: 0xd8a878, hair: 0x3a2414, beard: true },
  farmer: { body: 0x8a6a3a, accent: 0x5a8a3a, legs: 0x5a4a3a, strawhat: true, skin: 0xe8b890, hair: 0x8a5a2a, female: true },
  mage: { body: 0x5a3a8a, accent: 0xe8c060, robe: true, hat: 0x4a2a7a, weapon: 'staff', orb: 0xc89aff, skin: 0xe8c8a0, hair: 0xd8d8d8, beard: true },
  ranger: { body: 0x5a4028, accent: 0x3a6a2a, hood: 0x3a6a2a, weapon: 'bow', cape: 0x3a6a2a, skin: 0xd8a878, hair: 0x8a5a2a, female: true },
  merchant: { body: 0x8a6a2a, accent: 0xd8b83a, legs: 0x4a3a2a, belt: 0x3a2414, skin: 0xe8c8a0, hair: 0x3a2414, beard: true, strawhat: false, hat: null },
  smith: { body: 0x7a5a40, apron: true, sleeve: 0xd8a878, legs: 0x4a3a2a, weapon: 'mace', skin: 0xd8a878, hair: 0xc84a1a, female: true },
  witch: { body: 0x2a4a2a, accent: 0x6a8a3a, robe: true, hat: 0x1a3a1a, weapon: 'staff', orb: 0x7ae08a, skin: 0xc8d8a8, hair: 0x5a5a5a },
};

// ---------- Tiere und Monster ----------
function makeBeast(t) {
  const root = new THREE.Group(), body = pivot(root, 0, 0, 0);
  const c1 = t.c1, c2 = t.c2;
  part(body, 1, .9, 2, c1, 0, 1.15, 0);
  part(body, 1.05, .5, 1.2, c2, 0, 1.5, .2);
  const head = pivot(body, 0, 1.45, 1.05);
  part(head, .8, .75, .8, c1, 0, 0, .25);
  part(head, .5, .4, .55, c2, 0, -.12, .8);
  part(head, .2, .3, .1, c1, -.25, .5, .1); part(head, .2, .3, .1, c1, .25, .5, .1);
  glowPart(head, .14, .1, .05, t.eye ?? 0xffd84a, -.22, .12, .66); glowPart(head, .14, .1, .05, t.eye ?? 0xffd84a, .22, .12, .66);
  if (t.tusks) { part(head, .08, .3, .08, 0xf0e8d0, -.22, -.1, 1.05); part(head, .08, .3, .08, 0xf0e8d0, .22, -.1, 1.05); }
  const legs = [];
  for (const [x, z] of [[-.35, .7], [.35, .7], [-.35, -.7], [.35, -.7]]) { const L = pivot(body, x, .8, z); part(L, .28, .8, .28, c2, 0, -.4, 0); legs.push(L); }
  const tail = pivot(body, 0, 1.4, -1); part(tail, .2, .2, .8, c1, 0, 0, -.35); tail.rotation.x = .5;
  root.scale.setScalar(t.size || 1);
  compactModel(root); return { g: root, body, head, legs, tail, kind: 'beast', h: 2.2 * (t.size || 1) };
}
function makeLizard(t) {
  const root = new THREE.Group(), body = pivot(root, 0, 0, 0);
  part(body, 1, .55, 2.2, t.c1, 0, .65, 0);
  for (let i = 0; i < 4; i++) glowPart(body, .2, .25, .2, t.c2, 0, 1.05, -.8 + i * .5);
  const head = pivot(body, 0, .75, 1.1); part(head, .7, .45, .9, t.c1, 0, 0, .35); glowPart(head, .12, .1, .05, 0xffe060, -.25, .12, .7); glowPart(head, .12, .1, .05, 0xffe060, .25, .12, .7);
  const legs = [];
  for (const [x, z] of [[-.6, .6], [.6, .6], [-.6, -.6], [.6, -.6]]) { const L = pivot(body, x, .55, z); part(L, .25, .55, .25, t.c1, 0, -.27, 0); legs.push(L); }
  const tail = pivot(body, 0, .65, -1.1); part(tail, .4, .3, 1.6, t.c1, 0, 0, -.7);
  root.scale.setScalar(t.size || 1);
  compactModel(root); return { g: root, body, head, legs, tail, kind: 'beast', h: 1.5 * (t.size || 1) };
}
function makeSlimeM(t) {
  const root = new THREE.Group(), body = pivot(root, 0, 0, 0);
  const j = new THREE.Mesh(boxGeo(1.4, 1.1, 1.4, t.c1), MDL.trans); j.position.y = .55; j.castShadow = true; body.add(j);
  part(j, .8, .5, .8, t.c2, 0, -.15, 0);
  part(j, .18, .28, .05, 0x101010, -.28, .15, .71); part(j, .18, .28, .05, 0x101010, .28, .15, .71);
  glowPart(j, .08, .08, .05, 0xffffff, -.25, .22, .74); glowPart(j, .08, .08, .05, 0xffffff, .31, .22, .74);
  root.scale.setScalar(t.size || 1);
  compactModel(root); return { g: root, body, jelly: j, kind: 'slime', h: 1.4 * (t.size || 1) };
}
function makeFrog(t) {
  const root = new THREE.Group(), body = pivot(root, 0, 0, 0);
  part(body, 1.4, .8, 1.3, t.c1, 0, .6, 0); part(body, 1.2, .3, 1, t.c2, 0, .3, .1);
  for (const x of [-.4, .4]) { part(body, .4, .4, .4, t.c1, x, 1.1, .35); part(body, .2, .2, .05, 0x101010, x, 1.15, .56); }
  const legs = [];
  for (const [x, z] of [[-.75, -.3], [.75, -.3]]) { const L = pivot(body, x, .5, z); part(L, .4, .35, .9, t.c1, 0, -.2, 0); legs.push(L); }
  root.scale.setScalar(t.size || 1);
  compactModel(root); return { g: root, body, legs, kind: 'frog', h: 1.5 * (t.size || 1) };
}
function makeWisp(t) {
  const root = new THREE.Group(), body = pivot(root, 0, 0, 0);
  const core = glowPart(body, .7, .7, .7, t.c1, 0, 1.6, 0); core.userData.keep = true;
  const orbit = pivot(body, 0, 1.6, 0);
  for (let i = 0; i < 4; i++) glowPart(orbit, .22, .22, .22, t.c2, Math.cos(i * 1.57) * .9, (i % 2) * .3 - .15, Math.sin(i * 1.57) * .9);
  root.scale.setScalar(t.size || 1);
  compactModel(root); return { g: root, body, core, orbit, kind: 'wisp', h: 2.4 * (t.size || 1) };
}
function makeGolem(t) {
  const root = new THREE.Group(), body = pivot(root, 0, 0, 0);
  const legL = pivot(body, -.4, 1, 0), legR = pivot(body, .4, 1, 0);
  for (const L of [legL, legR]) part(L, .6, 1, .6, t.c1, 0, -.5, 0);
  part(body, 1.7, 1.4, 1.1, t.c1, 0, 1.75, 0);
  glowPart(body, 1.2, .15, 1.12, t.c2, 0, 1.6, 0); glowPart(body, .15, .8, 1.12, t.c2, .3, 1.9, 0);
  const head = pivot(body, 0, 2.5, .15); part(head, .6, .5, .6, t.c1, 0, .2, 0);
  glowPart(head, .4, .1, .05, t.c2, 0, .25, .31);
  const armL = pivot(body, -1.05, 2.3, 0), armR = pivot(body, 1.05, 2.3, 0);
  for (const A of [armL, armR]) { part(A, .55, 1.5, .55, t.c1, 0, -.7, 0); part(A, .7, .6, .7, t.c1, 0, -1.6, 0); glowPart(A, .58, .1, .58, t.c2, 0, -.5, 0); }
  root.scale.setScalar(t.size || 1);
  compactModel(root); return { g: root, body, legL, legR, armL, armR, head, kind: 'humanoid', h: 3 * (t.size || 1) };
}
function makeSpider(t) {
  const root = new THREE.Group(), body = pivot(root, 0, 0, 0);
  part(body, .9, .6, .9, t.c1, 0, .9, .4);
  part(body, 1.3, 1, 1.5, t.c1, 0, 1.1, -.8); glowPart(body, .5, .1, .6, t.c2, 0, 1.62, -.8);
  for (const x of [-.2, .2]) { glowPart(body, .14, .14, .05, t.c2, x, 1, .86); }
  const legs = [];
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
    const L = pivot(body, s * .4, .95, .6 - i * .3); L.rotation.y = s * (-.5 + i * .35);
    part(L, 1.2, .12, .12, t.c1, s * .6, .2, 0).rotation.z = s * -.4;
    part(L, .12, .9, .12, t.c1, s * 1.15, -.35, 0);
    legs.push(L);
  }
  root.scale.setScalar(t.size || 1);
  compactModel(root); return { g: root, body, legs, kind: 'spider', h: 1.8 * (t.size || 1) };
}
function makeEnemy(type) {
  const t = ENEMY_TYPES[type];
  if (t.model === 'beast') return makeBeast(t);
  if (t.model === 'lizard') return makeLizard(t);
  if (t.model === 'slime') return makeSlimeM(t);
  if (t.model === 'frog') return makeFrog(t);
  if (t.model === 'wisp') return makeWisp(t);
  if (t.model === 'golem') return makeGolem(t);
  if (t.model === 'spider') return makeSpider(t);
  return makeHumanoid({ body: t.c1, accent: t.c2, skin: t.skin, hair: 0x2a1a10, hood: t.hood ? t.c2 : null, robe: t.robe, bones: t.bones, crown: t.crown, fur: t.fur,
    weapon: t.weapon || (t.ranged ? 'staff' : null), orb: t.ranged ? (t.ranged.proj === 'fire' ? 0xff7a2a : 0x9ae0ff) : null, size: t.size, belt: 0x3a2414 });
}
function makeHorse() {
  const root = new THREE.Group(), body = pivot(root, 0, 0, 0);
  part(body, 1.1, 1.1, 2.6, 0x7a5030, 0, 1.9, 0);
  part(body, 1.15, .3, 1.1, 0x8a2a2a, 0, 2.5, -.1);     // Sattel
  const neck = pivot(body, 0, 2.3, 1.2); neck.rotation.x = -.6;
  part(neck, .6, 1.3, .6, 0x7a5030, 0, .5, 0); part(neck, .62, 1.3, .2, 0x2a1a10, 0, .5, -.35);
  const head = pivot(neck, 0, 1.1, .1); head.rotation.x = 1.1; part(head, .55, 1.1, .55, 0x7a5030, 0, .3, .2);
  part(head, .15, .25, .1, 0x7a5030, -.2, .1, -.3);
  const legs = [];
  for (const [x, z] of [[-.35, .95], [.35, .95], [-.35, -.95], [.35, -.95]]) { const L = pivot(body, x, 1.45, z); part(L, .3, 1.45, .3, 0x6a4024, 0, -.72, 0); part(L, .34, .2, .34, 0x2a1a10, 0, -1.4, 0); legs.push(L); }
  const tail = pivot(body, 0, 2.2, -1.3); part(tail, .25, 1.2, .25, 0x2a1a10, 0, -.5, -.1); tail.rotation.x = .4;
  compactModel(root); return { g: root, body, legs, tail, neck };
}

// ---------- Animation ----------
// st: {move, t, swing (0..1), cast (bool), dead, mounted, air}
function animate(m, st, dt) {
  const t = st.t, mv = st.move;
  if (m.dead !== !!st.dead) { m.dead = !!st.dead; m.g.rotation.z = st.dead ? (m.kind === 'humanoid' ? 1.5 : 3.1) : 0; m.body.position.y = st.dead ? .4 : 0; }
  if (st.dead) return;
  const w = Math.sin(t * (mv > 1 ? 11 : 8)) * Math.min(1, mv);
  if (m.kind === 'humanoid') {
    if (st.mounted) { m.legL.rotation.x = m.legR.rotation.x = -1.3; m.legL.rotation.z = -.35; m.legR.rotation.z = .35; }
    else { m.legL.rotation.x = w * .75; m.legR.rotation.x = -w * .75; m.legL.rotation.z = m.legR.rotation.z = 0; }
    if (st.air && !st.mounted) { m.legL.rotation.x = -.6; m.legR.rotation.x = .3; }
    m.armL.rotation.x = st.cast ? -1.2 + Math.sin(t * 10) * .1 : -w * .55;
    if (st.swing > 0) m.armR.rotation.x = -2.6 * Math.sin(st.swing * Math.PI);
    else m.armR.rotation.x = st.cast ? -1.2 + Math.sin(t * 10 + 1) * .1 : w * .55;
    m.armL.rotation.z = st.cast ? .2 : 0; m.armR.rotation.z = st.cast ? -.2 : 0;
    m.body.position.y = st.mounted ? 1.3 : (mv > 0 ? Math.abs(w) * .08 : Math.sin(t * 2) * .03);
    if (m.g.userData.cape) m.g.userData.cape.rotation.x = .1 + Math.min(1, mv) * .35 + Math.sin(t * 3) * .04;
  } else if (m.kind === 'beast' || m.kind === 'spider') {
    m.legs.forEach((L, i) => L.rotation.x = (i % 2 ? w : -w) * .7);
    if (m.tail) m.tail.rotation.y = Math.sin(t * 4) * .3;
    if (m.head) m.head.rotation.x = st.swing > 0 ? -Math.sin(st.swing * Math.PI) * .6 : 0;
    m.body.position.y = mv > 0 ? Math.abs(w) * .1 : Math.sin(t * 2) * .02;
  } else if (m.kind === 'slime') {
    const hop = Math.abs(Math.sin(t * 5)) * (mv > 0 ? 1 : .25);
    m.body.position.y = hop * .6;
    m.jelly.scale.set(1 + (1 - hop) * .15, .85 + hop * .25 + (st.swing > 0 ? .3 : 0), 1 + (1 - hop) * .15);
  } else if (m.kind === 'frog') {
    const hop = Math.abs(Math.sin(t * 4)) * Math.min(1, mv);
    m.body.position.y = hop * .9; m.legs.forEach(L => L.rotation.x = hop * .8);
  } else if (m.kind === 'wisp') {
    m.body.position.y = Math.sin(t * 2) * .3; m.orbit.rotation.y += dt * 3; m.core.rotation.y += dt;
  }
}

// ---------- Kleine Weltobjekte (Sammelsachen, Portale) ----------
function makeGather(kind) {
  const g = new THREE.Group();
  if (kind === 'kohl') { part(g, .7, .55, .7, 0x6ab83a, 0, .3, 0); part(g, .5, .5, .5, 0x9ad85a, 0, .5, 0); }
  if (kind === 'kraut') { for (let i = 0; i < 5; i++) glowPart(g, .12, .8, .12, 0x5ae8b8, Math.cos(i * 1.3) * .25, .4, Math.sin(i * 1.3) * .25).rotation.z = Math.cos(i) * .4; }
  if (kind === 'kristall') { glowPart(g, .4, 1.1, .4, 0xff8a2a, 0, .55, 0).rotation.z = .2; glowPart(g, .3, .7, .3, 0xffc04a, .3, .35, .1).rotation.z = -.4; part(g, .9, .2, .9, 0x4a3028, 0, .1, 0); }
  if (kind === 'eisblume') { part(g, .1, .6, .1, 0x8ab8d8, 0, .3, 0); for (let i = 0; i < 5; i++) glowPart(g, .25, .1, .25, 0xc8f0ff, Math.cos(i * 1.26) * .2, .65, Math.sin(i * 1.26) * .2); glowPart(g, .15, .15, .15, 0xffffff, 0, .7, 0); }
  return g;
}
