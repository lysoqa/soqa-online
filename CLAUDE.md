# Soqa Online – Hinweise für Claude

Eigenständiges Online-Rollenspiel in 3D (Klötzchen-/Low-Poly-Stil, alles im Code gebaut), angelehnt an das Genre von WoW: offene Welt mit Gebieten, Quests, Stufen 1–20, Beute, Dungeons, Gruppen.
Der Nutzer vibecodet, spricht Deutsch und ist kein Profi. Kurz und verständlich erklären, Antworten auf Deutsch.
**Eigene Welt, eigene Namen:** nichts aus WoW nachbauen (keine Namen, Orte, Figuren). **Hat nichts mit Soulgrind zu tun**, kein Code aus Soqa Adventure oder Alien Survivors.

## Starten
- Testen im Browser: `node tools/server.js`, dann http://localhost:8767 (Doppelklick auf `index.html` geht auch, Online-Welt braucht Internet).
- Kein Build. `index.html` lädt `lib/three.min.js` (Three.js r159, letzte Version mit klassischer Datei), `lib/peerjs.min.js` und `js/*.js` als **klassische Scripts** (gemeinsame globale Variablen, Reihenfolge beachten). Keine ES-Module: der Soqa Launcher öffnet Spiele als Datei (`file://`), da gehen Module nicht.

## Vom Nutzer festgelegt
- 3D wie die Probe (Kamera hinter der Figur, WASD + Maus wie in WoW), Pixel-Look umschaltbar (halbe Auflösung).
- Online mit Lobby-Code (PeerJS, ein Spieler hostet), Code so, dass später ein echter Server dazukommen kann.
- Klassen: Krieger (Tank), Magier, Priester (Heiler), Jäger. Jeweils männlich und weiblich.
- Name: Soqa Online. Im Soqa Launcher (ab Launcher 0.10.0).

## Technik
- Welt: Radius `WORLD_R = 330` um Eichenhain (0,0). Gebiete als Himmelsrichtungen (`zoneWeights` in `world.js`): Mitte Eichental, Norden Nebelsumpf, Osten Glutberge, Westen Frostgipfel, Süden Küste/Meer. Höhe aus Rauschen (`rawHeight`/`heightAt`), Lager und Dungeon-Tore werden flach gemacht (`FLATS`), Seen/Lava eingegraben (`POOLS`).
- Deko (Bäume, Felsen …) wird pro 60er-Feld zu einem Netz zusammengefügt (`Merger` in `models.js`), Kollision über Kreise/Rechtecke im Raster (`addSolid`/`collide`).
- Dungeons liegen weit weg bei x = 2000 / 3000 (`DUNGEONS.ox`), Räume aus Zellen (`CELL = 4`), Gänge verbinden die Räume der Reihe nach. Portale: Tor in der Welt ↔ Ausgang im Startraum.
- Figuren aus Klötzchen (`makeHumanoid`, `makeBeast` …), feste Teile werden zusammengefasst (`compactModel`), Arme/Beine/Kopf bleiben beweglich (`animate`).
- Netz: Der **Host rechnet die Welt** (`sim.js`: Gegner, Schaden, Heilung, Bosse, Bodenmarkierungen `W.tele`). Jeder Spieler bewegt seine **eigene Figur selbst** (`ME` in `game.js`) und schickt 15x/s Position + Werte (`myState`). Fähigkeiten: Client prüft Abklingzeit/Ziel, schickt `cast`, Host wendet sie an. Host schickt 15x/s `packSnapshot` (Gegner nur in 100er-Umkreis) plus Ereignisse (`ev`), die alle mit `applyEvent` anzeigen.
- Belohnungen (EP, Gold, Beute, Quest-Fortschritt) rechnet **jeder Spieler selbst** beim `kill`-Ereignis, wenn er in `credit` steht (eigene Beute für jeden).
- Solo = Host ohne Mitspieler (gleicher Code). `VIEW()` liefert `W` (Host) oder `MIRROR` (Gast).
- Hintergrund-Takt (Worker in `main.js`): läuft die Logik weiter, wenn das Fenster minimiert ist.
- **Eigene 3D-Modelle** (vom Nutzer, `.glb`): in `modelle/` legen, dann `node tools/modelle.js` → packt sie als Base64 in `js/assets.js` (wegen `file://` im Launcher kein Nachladen). `js/glb.js` liest sie (`parseGLB`, nur stehende Modelle ohne Skelett/Draco), `assetModel(name, {length, flip, turn})` richtet die längste Achse nach oben aus und skaliert. Waffen-Zuordnung in `WEAPON_MODELS` (`data.js`); fehlt das Modell, wird das Klötzchen-Schwert gebaut.
- Spielstand: `localStorage['soqa-online-save']` (bis 6 Helden mit Stufe, Ausrüstung, Taschen, Quests, Gold, Position; Optionen).

| Datei | Inhalt |
|---|---|
| `js/data.js` | **Alle Werte**: Klassen, Fähigkeiten, Gegner, Bosse, Gebiete, Spawns, Dungeons, NPCs, Quests, Gegenstände, Preise, EP-Kurve |
| `js/core.js` | Mathe, Zufall, Rauschen, Toasts, Chat-Zeilen, Eingabe-Zustand |
| `js/sound.js` | Töne und Musik (im Code erzeugt, Tonleiter je Gebiet) |
| `js/models.js` | Klötzchen-Modelle, `Merger`, `compactModel`, Animation, Sammelobjekte |
| `js/world.js` | Gelände, Gebiete, Deko, Lager/Gebäude, Dungeons, Kollision, Kartenbild |
| `js/sim.js` | Host: Spieler-Werte, Fähigkeiten (`hostCast`), Gegner-KI, Bosse, Snapshot |
| `js/net.js` | PeerJS: Welt erstellen/beitreten, senden/empfangen |
| `js/render.js` | Three.js-Szene, Figuren abgleichen, Partikel, Geschosse, Namensschilder, Kamera |
| `js/game.js` | Meine Figur: Spielstand, Werte, Gegenstände, Quests, Beute, Fähigkeiten, Bewegung, Ereignisse |
| `js/ui.js` | HTML-Oberfläche: Menüs, Charaktererstellung, HUD, Fenster (C/B/L/M), NPC/Händler, Tooltips |
| `js/main.js` | Start, Eingabe, Spielschleife |

## Testen
Im Browser-Pane mit `node tools/server.js` (Port 8767; Eintrag „mmo“ steht in der `launch.json` von Soqa Adventure, weil das Pane dort liest). Szenarien per JavaScript, z. B.:
`newChar('Test','magier','w',0,0); UI.sel=SAVE.chars.length-1; startWorld('solo'); teleport(0,-300)`.
Mehrspieler mit zwei Tabs: Tab 1 `startWorld('host')` (Code steht in `NET.code`), Tab 2 eigenen Helden anlegen und `startWorld('join','CODE')`.
Ist das Browser-Pane versteckt, läuft es mit ~3 Bildern/s – Bildrate dann nicht ernst nehmen.
Nach Tests `localStorage.removeItem('soqa-online-save')`. Der Nutzer testet das Spielgefühl selbst. Balance-Werte immer in `data.js` bündeln und sagen, wo sie stehen.

## Releases (Soqa Launcher)
Repo `lysoqa/soqa-online` (öffentlich). Der Launcher holt das Spiel aus dem neuesten Release (Eintrag in `C:/Users/lk24/Projekte/Soulgrind/src/games.default.json`, dort liegt nur der Launcher-Code).
1. `GAME_VERSION` in `js/data.js` erhöhen (Host und Gäste brauchen dieselbe Version), committen, pushen. Commits mit `339582153+lysoqa@users.noreply.github.com`, nie mit privater E-Mail.
2. Zip: `C:\Windows\System32\tar.exe -a -cf SoqaOnline-<version>.zip index.html js lib`
3. `gh release create v<version> SoqaOnline-<version>.zip --title "Soqa Online <version>" --notes-file notes-<version>.md`. Patch Notes auf Deutsch, für Spieler.
