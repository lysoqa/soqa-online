// Eigene 3D-Modelle (.glb) laden. Die Dateien aus modelle/ stecken als Text in js/assets.js
// (erzeugt mit: node tools/modelle.js), damit sie auch im Soqa Launcher (file://) funktionieren.
const GLB = { cache: {} };

function b64ToBytes(b64) { const s = atob(b64), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }

// .glb auslesen und als Three.js-Gruppe zurückgeben (nur stehende Modelle, ohne Skelett)
function parseGLB(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('Keine .glb-Datei');
  let off = 12, json = null, bin = null;
  while (off < bytes.byteLength) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true), data = bytes.subarray(off + 8, off + 8 + len);
    if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(data));
    if (type === 0x004E4942) bin = data;
    off += 8 + len;
  }
  if ((json.extensionsRequired || []).length) throw new Error('Nicht unterstützt: ' + json.extensionsRequired.join(', '));
  const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  const accessor = i => {
    const a = json.accessors[i], bv = json.bufferViews[a.bufferView], T = TYPES[a.componentType], n = SIZE[a.type];
    const start = bin.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || 0, el = n * T.BYTES_PER_ELEMENT;
    let arr;
    if (!stride || stride === el) arr = new T(bin.buffer.slice(start, start + a.count * el));
    else { arr = new T(a.count * n); const src = new DataView(bin.buffer); for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) { const o = start + k * stride + c * T.BYTES_PER_ELEMENT; arr[k * n + c] = T === Float32Array ? src.getFloat32(o, true) : T === Uint16Array ? src.getUint16(o, true) : T === Uint8Array ? src.getUint8(o) : src.getUint32(o, true); } }
    if (a.normalized && T !== Float32Array) { const max = T === Uint8Array ? 255 : T === Uint16Array ? 65535 : 1; arr = Float32Array.from(arr, v => v / max); }
    return { arr, n };
  };
  // Texturen (eingebettete Bilder)
  const texs = (json.textures || []).map(t => {
    const img = json.images[t.source]; if (img.bufferView === undefined) return null;
    const bv = json.bufferViews[img.bufferView], data = bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
    const url = URL.createObjectURL(new Blob([data], { type: img.mimeType || 'image/png' }));
    const tex = new THREE.TextureLoader().load(url);
    tex.magFilter = THREE.NearestFilter; tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false;
    return tex;
  });
  const mats = (json.materials || []).map(m => {
    const pbr = m.pbrMetallicRoughness || {}, f = pbr.baseColorFactor || [1, 1, 1, 1];
    const mat = new THREE.MeshLambertMaterial({ color: new THREE.Color(f[0], f[1], f[2]), flatShading: true, side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide });
    if (pbr.baseColorTexture && texs[pbr.baseColorTexture.index]) mat.map = texs[pbr.baseColorTexture.index];
    if (f[3] < 1 || m.alphaMode === 'BLEND') { mat.transparent = true; mat.opacity = f[3]; }
    if (m.emissiveFactor && Math.max(...m.emissiveFactor) > .3) mat.emissive = new THREE.Color(...m.emissiveFactor);
    return mat;
  });
  const meshes = (json.meshes || []).map(me => {
    const g = new THREE.Group();
    for (const p of me.primitives) {
      if (p.mode !== undefined && p.mode !== 4) continue;   // nur Dreiecke
      const geo = new THREE.BufferGeometry(), at = p.attributes;
      const pos = accessor(at.POSITION); geo.setAttribute('position', new THREE.BufferAttribute(pos.arr, 3));
      if (at.NORMAL !== undefined) geo.setAttribute('normal', new THREE.BufferAttribute(accessor(at.NORMAL).arr, 3));
      if (at.TEXCOORD_0 !== undefined) geo.setAttribute('uv', new THREE.BufferAttribute(accessor(at.TEXCOORD_0).arr, 2));
      let vc = false;
      if (at.COLOR_0 !== undefined) { const c = accessor(at.COLOR_0); geo.setAttribute('color', new THREE.BufferAttribute(c.arr, c.n)); vc = true; }
      if (p.indices !== undefined) geo.setIndex(new THREE.BufferAttribute(accessor(p.indices).arr, 1));
      if (at.NORMAL === undefined) geo.computeVertexNormals();
      let mat = p.material !== undefined ? mats[p.material] : new THREE.MeshLambertMaterial({ color: 0xcccccc, flatShading: true });
      if (vc) { mat = mat.clone(); mat.vertexColors = true; }
      const m = new THREE.Mesh(geo, mat); m.castShadow = true;
      g.add(m);
    }
    return g;
  });
  const build = i => {
    const n = json.nodes[i], o = n.mesh !== undefined ? meshes[n.mesh].clone() : new THREE.Group();
    if (n.matrix) new THREE.Matrix4().fromArray(n.matrix).decompose(o.position, o.quaternion, o.scale);
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    for (const c of n.children || []) o.add(build(c));
    return o;
  };
  const root = new THREE.Group(), scene = json.scenes ? json.scenes[json.scene || 0] : { nodes: json.nodes.map((_, i) => i) };
  for (const i of scene.nodes) root.add(build(i));
  return root;
}

// Modell holen: längste Seite wird auf "length" Einheiten gebracht und entlang der Höhe (Y) ausgerichtet.
// opt: { length, flip (Griff/Spitze tauschen), turn (um die Längsachse drehen, in Grad) }
function assetModel(name, opt = {}) {
  if (typeof ASSETS === 'undefined' || !ASSETS[name]) return null;
  if (!GLB.cache[name]) {
    try { GLB.cache[name] = parseGLB(b64ToBytes(ASSETS[name])); }
    catch (e) { console.warn('Modell ' + name + ':', e.message); GLB.cache[name] = false; }
  }
  if (!GLB.cache[name]) return null;
  const inner = GLB.cache[name].clone();
  const box = new THREE.Box3().setFromObject(inner), size = box.getSize(new THREE.Vector3());
  // längste Achse nach Y drehen
  if (size.x >= size.y && size.x >= size.z) inner.rotation.z = Math.PI / 2;
  else if (size.z >= size.y && size.z >= size.x) inner.rotation.x = Math.PI / 2;
  const wrap = new THREE.Group(); wrap.add(inner);
  wrap.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(wrap), s2 = b2.getSize(new THREE.Vector3());
  const k = (opt.length || 1) / Math.max(s2.x, s2.y, s2.z);
  inner.position.sub(new THREE.Vector3((b2.min.x + b2.max.x) / 2, b2.min.y, (b2.min.z + b2.max.z) / 2));
  const out = new THREE.Group(); out.add(wrap); wrap.scale.setScalar(k);
  if (opt.flip) { wrap.rotation.z = Math.PI; wrap.position.y = opt.length || 1; }
  if (opt.turn) out.rotation.y = opt.turn * Math.PI / 180;
  out.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return out;
}
