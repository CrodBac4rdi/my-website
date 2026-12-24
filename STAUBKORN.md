# Staubkorn

Browser-Spiel unter `/staubkorn`: Ein Reinigungsroboter, etwa 1 cm groß, saugt verstaubte PCs sauber.
Dieses Dokument hält den Stand fest, damit eine neue Session ohne Vorwissen weitermachen kann.

## Stand

| Etappe | Inhalt | Stand |
| --- | --- | --- |
| 1 | Roboter, Saugen und Staub auf einem Stück Mainboard | fertig, wartet auf Rückmeldung |
| 2 | Case 2 (Glas-Tower) komplett mit Upgrades, Helfern und Spielstand | offen |
| 3 | Werkstatt, Case 1 und Case 4 | offen |
| 4 | Case 3 und 5 | offen |
| 5 | Case 6 und 7, Sound, Balancing, Leistung | offen |

Nach jeder Etappe: committen, pushen, stoppen und zeigen. Die nächste beginnt erst nach der Rückmeldung.
Branch: `claude/awesome-bohr-saf8yg`, nie direkt auf `main`.
Gearbeitet wird nur am Spiel, also in `app/staubkorn/`. Die Website HORIZON bleibt, wie sie ist.

## Auftrag im Wortlaut

> Baue in diesem Repo ein Browser-Spiel mit Three.js unter /staubkorn. Qualität geht vor Tempo.
>
> **SPIEL** Ich steuere einen etwa 1 cm großen Reinigungsroboter in verstaubten, realistischen PCs. Mischung aus selbst spielen und Incremental Game.
> - Kern: Staub saugen, Ertrag kassieren, Upgrades kaufen. Staub verschwindet sichtbar genau dort, wo ich sauge.
> - Saubere Bauteile laufen wieder an (Lüfter, LEDs, Pumpe), geben einen Bonus und öffnen neue Bereiche.
> - Upgrades: Saugkraft, Tank, Tempo, Greifhaken, Druckluft.
> - Automatisierung: Helferroboter saugen allein, ein kleiner Roboterhund erschnüffelt versteckte Teile.
> - Selbst ran muss ich bei Kurzschluss, Hitzestau, Staublawine. Aktiv spielen bringt deutlich mehr als Zuschauen.
> - Fertige PCs stehen in der Werkstatt und bringen weiter Ertrag, auch offline (max. 8 Stunden). Spielstand in localStorage.
> - Erstes Upgrade nach 1 Minute, erster Helfer nach 5, erster PC fertig nach etwa 15.
>
> **CASES** jeder mit eigener Form, eigenem Aufbau, eigener Mechanik
> 1. Beiger 90er-Bürotower: Flachbandkabel, Diskettenlaufwerk, eng.
> 2. Moderner Glas-Tower: RGB, große Grafikkarte, starker Luftstrom.
> 3. Mini-ITX: extrem eng, alles verschachtelt, Hitze als Gegner.
> 4. Table-PC: Hardware liegend unter einer Glasplatte, weite Fläche, Custom-Wasserkühlung mit Hartrohren und fließendem Wasser.
> 5. Wandmontierter Open-Frame-PC: Klettern, Absturzgefahr.
> 6. Steampunk-Mod: Messing, Kupferrohre, Manometer, Zahnräder.
> 7. Finale: Showcase-Mod nach deiner eigenen Idee. Überrasch mich.
>
> **LOOK** realistisch, wie eine Makroaufnahme
> - Korrekter Aufbau, echte Proportionen, Leiterbahnen, Lötstellen, Schrauben, Kabel. Physikalisch basierte Materialien.
> - Staub ist der Star: Flusen, Schichten, Wollmäuse, Partikel im Licht. Vorher/Nachher muss richtig befriedigen.
> - Licht aus plausiblen Quellen, weiche Schatten, geringe Schärfentiefe. Keine echten Marken.
> - Werkstatt als Menü: Die Cases stehen auf der Werkbank, ich drehe sie und fahre per Kamera nahtlos hinein.
>
> **TECHNIK**
> - PC: WASD und Maus. iPhone: Touch. Ziel 60 fps am PC, 30 am iPhone.
> - Baukasten für Bauteile, damit Cases sie teilen. Es wird immer nur ein Case geladen. Modelle, Texturen, Sound im Code.
> - Balancing-Werte in einer eigenen Datei.
> - Eigener Branch, nicht main. Rest der Website bleibt unverändert.
>
> **ETAPPEN** jede committen und pushen, dann stoppen und mir zeigen (siehe Tabelle oben). Halte den Stand in STAUBKORN.md fest, damit eine neue Session weitermachen kann. Arbeite ohne Subagenten.
>
> **PRÜFEN** Spiele jede Etappe selbst im Browser, mach Screenshots, nenne die 3 größten Schwächen und behebe sie, bevor du stoppst.

## Etappe 1: Was es gibt

- **Spielfeld:** die rechte untere Ecke eines ATX-Mainboards, 16 × 12,5 cm. PCIe-Steckplätze, SSD-Kühler mit Rampe, Arbeitsspeicher, Chipsatz-Kühler mit 40-mm-Lüfter, SATA, Netzteilstecker, Knopfzelle, Taster, Diagnose-LEDs, Pfostenstecker und Hunderte SMD-Teile. Links und hinten begrenzt ein Staubwall das Feld.
- **Staub:** dicker Filz mit echter Saugspur, einzelne Haare und Fasern, 14 Wollmäuse, die zur Düse rollen, fliegende Flusen, Teilchen im Licht, Staubfilm auf jedem Bauteil.
- **Roboter:** Radaufhängung, zweigliedriger Arm mit Glastrichter und Bürstenkranz, Faltenschlauch, Tank mit Zyklon, ein Auge mit Lidern und Stimmungen.
- **Ablauf:** Die Kamera fliegt über die verstaubte Platine zum Roboter. Saugen, vollen Tank am Depot leeren, Bauteile laufen wieder an und geben einen Bonus. Sind 95 % geschafft und der Lüfter läuft, zieht die Kamera zurück und eine Druckwelle bläst den Rest weg. Dauer 6 bis 7 Minuten.
- **Vorher/Nachher:** Knopf oder Taste V, die Naht folgt Maus oder Finger. Nach dem Finale vergleicht sie die ganze Platine.

| | PC | iPhone |
| --- | --- | --- |
| Fahren | WASD oder Pfeile | linker Daumen |
| Saugen | Maus zielt, linke Taste saugt; Leertaste saugt geradeaus | rechter Daumen zielt und saugt |
| Kamera | rechte Taste ziehen, Q/E, Mausrad | zwei Finger |

### Die drei größten Schwächen beim Selbstspielen

1. **Große Teile ließen sich nicht säubern.** Die Düse kletterte an Bauteilkanten hoch und saugte dort nichts, zwei Bauteile versperrten den rechten Gang. Jetzt gleitet sie an Kanten entlang, saugt auch in Spalten, und der Gang ist frei. Der automatische Spieler kam erst auf 6 %, jetzt auf 98 %.
2. **Das Licht war flach und grau.** Jetzt wirft ein unsichtbares Gehäuse Fensterkreuz-Schatten, warmes Hauptlicht trifft auf kühles Umgebungslicht.
3. **Saugen hatte keine Wucht.** Jetzt heben sich Flusen aus dem Filz und fliegen in die Düse, im Trichter und im Tank kreist ein Wirbel, Wollmäuse beulen den Schlauch aus.

Außerdem behoben: Bis das Spiel geladen war, sah man die Website dahinter; am Rand verschwand Staub in langen Streifen und die Platinenschrift stand dort gespiegelt; Kleinteile ragten sauber aus dem Filz; der Roboter fuhr durch die Speicherriegel; Audio-Ecke und SSD-Kühler waren nicht erreichbar; die Kamera verlor den Roboter hinter Bauteilen; das Finale zeigte nur eine dunkle Ecke statt der sauberen Platine; Anzeigen waren auf hellem Staub schlecht lesbar; Safari meldet höchstens 4 Prozessorkerne, deshalb wäre jedes iPhone auf der unscharfen Sparstufe gelandet.

### Geprüft

- Echte Eingaben auf dem Produktions-Build: PC 13 von 13, Touch 8 von 8, eigenständige Seite 6 von 6, Einstieg und Finale 8 von 8 Prüfungen bestanden (auch mit reduzierter Bewegung), keine Fehler in der Konsole.
- Automatischer Spieler schafft das ganze Feld samt Finale.
- `npx tsc --noEmit`, `npx eslint app/staubkorn` und `npm run build` laufen durch. `npm run lint` meldet weiterhin 83 ältere Probleme außerhalb des Spiels.
- **Nicht prüfbar in der Cloud:** echte Bildraten und Safari auf einem echten iPhone, hier gibt es nur Software-Grafik.

### Leistung regelt sich selbst

- `Game.start()` übersetzt hinter dem Ladebildschirm alle Shader, prüft einmal, ob die Tiefe stimmt, und misst dann, wie schnell das Gerät zeichnet.
- Danach folgt die Auflösung der Bildrate, nach oben wie nach unten. Reicht das nicht, kommt der Schatten nur in jedem zweiten Bild, dann wird der Filz dünner.
- Der PC zielt auf 60 Bilder pro Sekunde. Handys, die das nicht schaffen, laufen gleichmäßig mit 30 und zeigen dafür mehr Pixel.
- Der Regler ist bisher nur mit erdachten Gerätezeiten simuliert. `?fps` in der Adresse zeigt die echten Werte auf jedem Gerät.

## Loslegen

```bash
npm ci
npm run dev                 # http://localhost:3000/staubkorn
```

In der Cloud-Umgebung „my-website“ installiert ein Setup-Skript die Pakete schon beim Start. Fehlt danach `three`, stammen sie noch von `main`: auf diesem Branch einmal `npm ci` ausführen.

| Zusatz in der Adresse | Wirkung |
| --- | --- |
| `?q=low`, `mid`, `high`, `ultra` | Qualitätsstufe erzwingen |
| `?debug` | Spiel läuft normal und steht unter `window.__staubkorn` |
| `?fps` | zeigt unten links Bilder pro Sekunde, Stufe, Auflösung und Sparmaßnahmen, auch auf dem iPhone |
| `?test` | wie `debug`, rechnet und zeichnet aber nur auf Zuruf (`step`, `draw`, `view`) |

Prüfwerkzeuge in `app/staubkorn/_pruefung/` (brauchen das in der Cloud vorinstallierte Playwright und einen laufenden Server):

```bash
node app/staubkorn/_pruefung/bild.mjs bild.png "pruef.automatik(40); pruef.zeig()"
node app/staubkorn/_pruefung/bild.mjs - "pruef.automatik()" --q low --groesse 480x270   # spielt alles durch
node app/staubkorn/_pruefung/bild.mjs karte.png "pruef.karte()" --q low --groesse 1300x1000  # was ist befahrbar, was bleibt staubig?
node app/staubkorn/_pruefung/eingabe.mjs pc                                             # auch: touch, seite, finale, finale --ruhig
node app/staubkorn/_pruefung/film.mjs clip.mp4 "pruef.lauf(3)" "pruef.ziel(Math.sin(t), 2); pruef.saugen(true)" --sek 4
```

## Aufbau des Codes

Alles liegt in `app/staubkorn/`, Ordner mit Unterstrich sind keine Routen. three.js wird nur auf dieser Seite geladen (etwa 220 kB komprimiert).

| Ordner | Inhalt |
| --- | --- |
| `_game/config` | `balance.ts` alle Spielwerte, `quality.ts` die vier Qualitätsstufen |
| `_game/game` | `game.ts` Spielablauf, `stage.ts` Szene aus einem Case, `cameraRig.ts`, `input.ts`, `power.ts` LEDs und Anzeige, `hud.ts` Zustand für React |
| `_game/robot` | `model.ts` Form, `robot.ts` Fahren, Arm, Schlauch, Mimik |
| `_game/dust` | `dustField.ts` Staubmenge und Ertrag, `shells.ts` Filz, `strands.ts` Fasern, `bunnies.ts` Wollmäuse, `tufts.ts` Flusen, `swirl.ts` Wirbel, `jarFill.ts` Tankinhalt, `motes.ts` Schwebeteilchen |
| `_game/world` | `heightfield.ts` Höhenkarte, `driveMap.ts` befahrbare und erreichbare Stellen, `aoBake.ts` Umgebungsverdeckung |
| `_game/build` | Baukasten: `kit.ts` setzt Modell, Leiterbild und Kollision gemeinsam, `meshBuilder.ts`, `boardArt.ts` zeichnet Platinen, `labelAtlas.ts` Beschriftungen, `surfaces.ts` Materialien, `parts/` Bauteile |
| `_game/cases` | `caseTypes.ts` beschreibt, was ein Case liefern muss, `boardPiece.ts` ist der aus Etappe 1 |
| `_game/render` | `surface.ts` Material für alle Bauteile, `pipeline.ts` Bildkette, `shadows.ts` weiche Schatten, `environment.ts` Spiegelungen, `glsl.ts` gemeinsame Shader-Bausteine |
| `_game/ui` | Seite, Ladebildschirm und Anzeigen in React |

So greift es ineinander:

- **Einheiten:** 1 = 1 cm. x nach rechts, z zum Betrachter, y nach oben. Der Roboter schaut bei `yaw = 0` nach −z.
- **Staubkarte:** Raster mit 0,3 mm. Rot = Menge, Grün = plattgefahren, Blau = Anfangszustand, Alpha = Höhe der Oberfläche. Die CPU rechnet Ertrag und Bild aus denselben Zahlen, Filz, Film und Fasern lesen sie im Shader.
- **`shared.ts`:** Uniforms, die sich alle Shader per Referenz teilen. `uWipe` ist die Vorher/Nachher-Naht, `uOuter` der Staubwall, `uZone` ist für senkrechte Flächen in Case 5 vorgesehen.
- **`uPower`:** 48 Leuchtplätze. Bauteile tragen ihren Platz im Vertex, `PowerBank` schaltet sie. Belegung: oben in `boardPiece.ts` und `model.ts`.
- **Zeichenaufwand:** Bauteile sind zu wenigen Netzen verschmolzen, etwa 66 Zeichenaufrufe pro Bild.

## Regeln und Fallen

- `three` ist auf 0.188.0 festgelegt. `shadows.ts` ersetzt einen Teil des Schatten-Shaders und bricht mit einer Fehlermeldung ab, wenn eine neue Version dort anders aussieht.
- `next dev` schreibt bei jedem Start einen Block in `AGENTS.md`. Vor dem Commit `git checkout -- AGENTS.md`.
- `npm install` mit npm 10 entfernt `libc`-Angaben aus `package-lock.json`. Danach den Diff prüfen, er darf nur ergänzen.
- Kommentare deutsch, Bezeichner englisch. Oberfläche nach `docs/DESIGN_SYSTEM.md`.
- Erfundene Marken: Kieselwerk, Platine KW-Z770 Atlas.
- Neue Bauteile brauchen in `boardPiece.ts` eine Kollisionsform (`k.solid`, `k.disc`), sonst fährt der Roboter hindurch. Danach mit `pruef.karte()` prüfen, ob noch jede Ecke erreichbar ist: Gassen brauchen mindestens 1 cm.
- Große Beschriftungen vorher mit `k.block` sperren (Liste direkt nach `routeBoard` in `boardPiece.ts`), sonst setzt `populate` Kleinteile darauf.
- Bauteile sollen den linken und hinteren Feldrand nicht genau berühren. Die Höhenkarte setzt sich dort nach außen fort und schneidet den Staubwall ab.
- Das Spiel ist eine eigene Seite ohne die Website: `page.tsx` blendet per CSS alles im Body außer `<main>` aus und erbt weder Titel noch Manifest. Was das Spiel zeigt, muss deshalb in `<main>` liegen, ein Portal nach `document.body` bliebe unsichtbar.
- Die Seite steht auf `noindex`, bis alles fertig ist (`page.tsx`). Bis dahin fehlt auch noch ein eigenes Symbol für den Home-Bildschirm, dort erscheint das von HORIZON.

## Bauplan Etappe 2 (Glas-Tower)

Festgelegt am Anfang der Etappe. Einheiten: 1 = 1 cm, x nach rechts (Gehäusefront), y nach oben, z zum Betrachter (Glasseite).

**Aufbau.** Der Tower steht. Man schaut durch die Glasseite auf das Mainboard an der Rückwand.
- Ebene A „Netzteilabdeckung“: Boden der Halle, x −20…18, z −8…9. Lüftungsschlitze, zwei SSDs, Kabeldurchlässe mit gesleevten Kabeln, Lüfterplatine, Leuchtlogo, Stütze der Grafikkarte, Depot.
- Ebene B „Grafikkarte“: die Rückplatte, Oberkante y = 18, x −19…10, z −7…5. Fenster zur Platine, Stromstecker, Logo. Nur mit dem Greifhaken.
- Kulisse: ATX-Mainboard als Wand bei z = −8,6 (x −21…3,4, y 2,2…32,7), Pumpe bei (−11, 25), 4 RAM-Riegel rechts davon, Radiator mit 3 Lüftern unter dem Deckel (y 35…40), 3 Frontlüfter bei x = 18,5…21, Hecklüfter links oben, Glasscheibe bei z = 10,5.

**Aufgeklappte Karte.** Eine Höhenkarte, eine Staubkarte. Ebene B liegt in Kartenkoordinaten hinter Ebene A (gleiches x, z versetzt) und wird nur beim Zeichnen an ihren Platz in der Welt verschoben. Roboter, Staub, Helfer und Wollmäuse rechnen immer in Kartenkoordinaten.

**Ablauf.** 1. Lüfterplatine freisaugen → unterster Frontlüfter läuft an und pustet die Wollmaus-Barriere weg. 2. Vor den Lüftern saugen → alle drei laufen, ab dann Böen. 3. Greifhaken kaufen → SSD-Dächer und Grafikkarte. 4. Rückplatte freisaugen, Pumpe mit Druckluft freiblasen. 5. 95 % und alles läuft → Finale.

**Eigene Mechanik: Luftstrom.** Böen laufen sichtbar durch den Staub wie durch ein Kornfeld, schieben Roboter und Wollmäuse, hinter hohen Teilen ist Windschatten. Frische Wollmäuse rollen von der Front herein, wer sie fängt, verdient extra.

**Wirtschaft.** Währung ist Staub in mg/g. Upgrades: Saugkraft, Tank, Tempo, Greifhaken, Druckluft, dazu Helferroboter und Roboterhund. Laufende Bauteile und fertige PCs bringen Ertrag pro Minute, auch offline (max. 8 h). Ereignisse: Kurzschluss, Hitzestau, Staublawine.

**Oberfläche.** Eigene CSS-Module statt Tailwind, damit das Spiel nichts zum gemeinsamen Stylesheet von Horizon beiträgt.

## Einstieg in Etappe 2

- Neuer Case: Funktion nach `CaseContent` neben `boardPiece.ts`, Bauteile aus `build/parts` wiederverwenden. `Game` ruft `buildBoardPiece` noch fest auf, dort die Auswahl einbauen.
- Spielstand: `DustField.snapshot()` und `restore()` packen die Staubkarte bereits klein, sind aber noch nirgends angeschlossen und ungetestet.
- Upgrades: Saugkraft, Tank und Tempo stecken als Zahlen in `balance.ts`. Sie werden direkt gelesen und brauchen eine veränderliche Kopie pro Spielstand.
- Helfer: `Robot` nimmt Eingaben als `RobotInput`. `pilot` in `_pruefung/seite.js` zeigt eine Wegsuche, die funktioniert.
- Totale: `rig.overview(an, Sekunden)` zeigt den ganzen Bereich, für Einstieg und Finale. Sie rechnet mit einem liegenden Feld; Case 5 (Wand) braucht dort eine eigene Blickrichtung. Die Schattenkarte wächst dabei mit (`SHADOW_WIDE` in `stage.ts`), ein größeres Feld braucht dort mehr.
- Kamera: Verdeckt ein Bauteil den Roboter, steigt sie. Überragt es ihn um mehr als 2 cm, bekommt es zusätzlich ein weiches Guckloch (`peek` in `cameraRig.ts`, `GLSL_PEEK` in `glsl.ts`). Das ist für die große Grafikkarte im Tower schon vorbereitet; es wirkt auf alles mit dem Bauteil-Material.
