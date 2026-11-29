// Packt alle .glb-Dateien aus dem Ordner modelle/ in js/assets.js
// Aufruf: node tools/modelle.js   (Dateiname ohne .glb, klein geschrieben = Name im Spiel)
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const dir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'modelle');
if (!fs.existsSync(dir)) fs.mkdirSync(dir);
const out = {};
for (const f of fs.readdirSync(dir)) {
  if (!f.toLowerCase().endsWith('.glb')) continue;
  const name = f.slice(0, -4).toLowerCase().replace(/[^a-z0-9äöüß_-]/g, '');
  const buf = fs.readFileSync(path.join(dir, f));
  out[name] = buf.toString('base64');
  console.log(`${f} -> "${name}" (${Math.round(buf.length / 1024)} KB)`);
}
const js = '// Automatisch erzeugt von tools/modelle.js – nicht von Hand ändern\nconst ASSETS = ' + JSON.stringify(out, null, 1) + ';\n';
fs.writeFileSync(path.join(ROOT, 'js', 'assets.js'), js);
console.log(`${Object.keys(out).length} Modell(e) in js/assets.js geschrieben.`);
