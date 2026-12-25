# Staubkorn

Browser-Spiel unter `/staubkorn`: Ein Reinigungsroboter, etwa 1 cm groß, saugt verstaubte PCs sauber.
Dieses Dokument hält den Stand fest, damit eine neue Session ohne Vorwissen weitermachen kann.

## Stand

| Etappe | Inhalt | Stand |
| --- | --- | --- |
| 1 | Roboter, Saugen und Staub auf einem Stück Mainboard | fertig, abgenommen |
| 2 | Case 2 (Glas-Tower) komplett mit Upgrades, Helfern und Spielstand | fertig, abgenommen (30 fps auf dem iPhone bestätigt) |
| 3 | Werkstatt, Case 1 (Büro-Tower) und Case 4 (Table-PC) | fertig und live, wartet auf Rückmeldung |
| 4 | Case 3 und 5 | offen |
| 5 | Case 6 und 7, Sound, Balancing, Leistung | offen |

Nach jeder Etappe: committen, pushen, stoppen und zeigen. Die nächste beginnt erst nach der Rückmeldung.

Die Seite dient zugleich als Prototyp für eine spätere eigenständige Fassung am Computer. Vorgeschlagen, aber noch nicht bestätigt: als Nächstes Ton, Englisch, Gamepad und Einstellungen, danach erst die übrigen Cases.

- **Entwickelt** wird auf dem Branch `claude/awesome-bohr-saf8yg`.
- **Live schalten** heißt: denselben Stand nach `main` pushen, Vercel veröffentlicht ihn unter https://www.imaginaryops.com/staubkorn. Das ist erlaubt, solange sich an der Website HORIZON nichts ändert. Vor jedem Mal prüfen (siehe „Vor dem Live-Schalten“).
- Gearbeitet wird nur am Spiel, also in `app/staubkorn/` und an diesem Dokument. HORIZON bleibt, wie es ist.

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

## Was es gibt

### Werkstatt

Das Spiel beginnt an einer langen Werkbank. Dort stehen alle PCs so staubig oder sauber, wie man sie verlassen hat. Wischen oder Ziehen dreht sie, die Pfeile wechseln, der gelbe Knopf fliegt per Kamera hinein. Eine Staubwolke vor der Linse verdeckt den Moment, in dem der eine PC geladen wird.

- **Staubglas:** gemeinsame Kasse. Fertige PCs zahlen ein, an der Werkbank, beim Putzen eines anderen PCs und bei geschlossenem Spiel (höchstens 8 Stunden, halb so viel).
- **Werkstatt-Ausbau** gilt für jeden PC und wird aus dem Staubglas bezahlt: Feiner Filter, Starker Motor, Großer Tank, Mitfahrer, Spürnase, Dauerläufer.
- Fertige PCs lassen sich im Ausbau neu verstauben und noch einmal putzen.

### Drei PCs

| | Büro-Tower (Case 1) | Glas-Tower (Case 2) | Table-PC (Case 4) |
| --- | --- | --- | --- |
| Form | liegt offen auf der Seite, beige, 1996 | steht, Seitenscheibe | Holztisch, Hardware liegend unter Glas auf einer Seekarte |
| Flächen | Hauptplatine, Festplatte, Lüfterfront, Diskettenlaufwerk (Seil) | Blech über dem Netzteil, SSD, Grafikkarte (Seil) | Seekarte, Lüfterbahn, Hauptplatine, Grafikkarte (Seil) |
| Eigene Mechanik | Flachbandkabel als Rampe auf die Festplatte, Turbotaste: 9 Sekunden schneller fahren und stärker saugen | Luftstrom schiebt Roboter und Wollmäuse, frische rollen herein | Wasser läuft sichtbar Rohr für Rohr weiter, der Lüfter fegt seine Bahn frei, Leck als Ereignis |
| Läuft wieder an | Prozessor, Festplatte, Turboplatine, Frontlüfter, Diskettenlaufwerk, Netzteil | Lüfterplatine, RGB, Frontlüfter, Grafikkarte, SSD, Pumpe | Pumpe, Lüfterplatine mit Licht, Prozessor, SSD, Grafikkarte, Radiator |
| Neben dem PC | Röhrenmonitor, dessen Startbild mit jedem reparierten Teil eine Zeile weiterkommt, Tastatur, Maus, Disketten | Tasse, Druckluft, Schrauben | Kühlmittel, Kaktus, Gamepad, Verschraubungen |

### In jedem PC

- **Ausbau:** Saugkraft, Tank, Antrieb, Druckluft, Greifhaken, Helfer (bis zu 4), Roboterhund „Pixel“. Der gelbe Knopf kauft die Empfehlung direkt.
- **Selbst ran:** Kurzschluss (sonst fällt der Strom aus), Hitzestau (halber Ertrag), Staublawine (doppelter Ertrag), im Table-PC das Leck (aufschlürfen, sonst Stromausfall). Wer nichts tut, bekommt nichts, das Spiel erholt sich aber nach 75 Sekunden von selbst.
- **Druckluft** putzt auch, was der Arm nicht erreicht.
- **Spielstand** im `localStorage`: `staubkorn-<id>` je PC (Staubkarte, Ausbau, Teile, Wollmäuse, Funde), `staubkorn-werkstatt` für Staubglas und Vorteile.
- **Finale:** Sind 93 % jedes Bereichs sauber und alles läuft, fährt die Kamera zurück, eine Druckwelle nimmt den Rest mit. Danach vergleicht der Knopf den ganzen PC vorher und nachher.

| | PC | iPhone |
| --- | --- | --- |
| Werkbank | ziehen, A/D oder Pfeile, Enter, U Werkstatt | wischen, Knöpfe |
| Fahren | WASD oder Pfeile | linker Daumen |
| Saugen | Maus zielt, linke Taste saugt; Leertaste saugt geradeaus | rechter Daumen zielt und saugt |
| Kamera | rechte Taste ziehen, Q/E, Mausrad | zwei Finger |
| Druckluft, Seil | F, R | Knöpfe |
| Empfehlung kaufen, Ausbau | B, U | Knöpfe |
| Vorher/Nachher | V | Knopf oben rechts |

## Etappe 3: die drei größten Schwächen beim Selbstspielen

1. **Am Handy verdeckten Meldungen und Wegweiser einander und den Roboter.** Meldungen stehen jetzt am Rand unter dem Auftrag, Wegweiser weichen Knöpfen, Meldungen und einander aus.
2. **Die Kamera verlor Roboter und Düse.** Hinter Speicherriegeln war die Düse unsichtbar, bei Seilfahrten rutschte der Roboter an den Bildrand, im Büro-Tower liefen Seil und Flachbandkabel durchs Blech. Das Guckloch gilt jetzt auch für die Düse, am Seil bleibt der Roboter in der Bildmitte, Seil und Kabel laufen vor dem Laufwerkskäfig.
3. **Nach einem fertigen PC ging es nicht weiter.** Der gelbe Knopf führte nur wieder in den fertigen PC hinein. Jetzt führt er zum nächsten staubigen.

Außerdem behoben: Ein gerade fertiger PC zeigte „Kein Strom“ statt seines Ertrags, und der Feine Filter wirkte nicht auf schon fertige PCs. Die Schwächen früherer Etappen stehen in der Git-Geschichte dieses Dokuments.

### Geprüft

- Echte Eingaben auf dem Produktions-Build, alle bestanden, keine Fehler in der Konsole: PC 13, Touch 8, Ausbau und Ereignisse 12, Spielstand 10, eigenständige Seite 6, Werkstatt 18, Werkstatt mit dem Finger 17, Durchlauf mit Finale 10, dasselbe mit reduzierter Bewegung 10.
- Alle Ereignisorte sind lösbar: Büro-Tower 12, Glas-Tower 12, Table-PC 16.
- Der automatische Spieler schafft jeden PC bis 100 %:

| | erstes Upgrade | erster Helfer | fertig |
| --- | --- | --- | --- |
| Büro-Tower | 0:53 | 3:30 | 10:29 |
| Glas-Tower | 0:45 | 2:38 | 8:27 |
| Table-PC | 0:37 | 3:42 | 9:21 |

  Ein Mensch braucht geschätzt das Anderthalbfache, also etwa 13 bis 16 Minuten je PC. Das sollte jemand mit der Uhr nachprüfen.
- Last auf dem Handy in Stufe `mid` beim Fahren, pro Bild: 109 bis 184 Zeichenaufrufe und 1,0 bis 1,3 Millionen Dreiecke. Der Glas-Tower liegt am unteren Ende, mit ihm sind 30 fps auf einem echten iPhone bestätigt.
- `npx tsc --noEmit`, `npx eslint app/staubkorn` und `npm run build` laufen durch. `npm run lint` meldet weiterhin ältere Probleme außerhalb des Spiels.
- HORIZON: 20 Ansichten mit und ohne Spiel verglichen, bitgenau gleich.
- **Nicht prüfbar in der Cloud:** echte Bildraten und Safari auf einem echten iPhone, hier gibt es nur Software-Grafik.

## Loslegen

```bash
npm ci
npm run dev                 # http://localhost:3000/staubkorn
```

In der Cloud-Umgebung „my-website“ installiert ein Setup-Skript die Pakete schon beim Start.

| Zusatz in der Adresse | Wirkung |
| --- | --- |
| `?pc=buero-tower`, `glas-tower`, `table-pc` | ohne Werkbank direkt in diesen PC |
| `?q=low`, `mid`, `high`, `ultra` | Qualitätsstufe erzwingen |
| `?debug` | Spiel läuft normal und steht unter `window.__staubkorn` |
| `?fps` | zeigt unten links Bilder pro Sekunde, Stufe, Auflösung und Sparmaßnahmen, auch auf dem iPhone |
| `?test` | wie `debug`, rechnet und zeichnet aber nur auf Zuruf (`step`, `draw`, `view`); mit `&stand` auch mit Spielstand |

Prüfwerkzeuge in `app/staubkorn/_pruefung/` (brauchen das in der Cloud vorinstallierte Playwright und einen laufenden Server). `--pc` wählt den PC, `--pc bank` die Werkbank, ohne Angabe ist es der Glas-Tower:

```bash
node app/staubkorn/_pruefung/bild.mjs bild.png "pruef.automatik(40); pruef.zeig()" --pc table-pc
node app/staubkorn/_pruefung/bild.mjs bank.png "__staubkorn.select(0); pruef.lauf(3); pruef.zeig()" --pc bank
node app/staubkorn/_pruefung/bild.mjs - "pruef.automatik()" --q low --groesse 480x270     # spielt alles durch, mit Protokoll
node app/staubkorn/_pruefung/bild.mjs - "pruef.stoerungen()" --q low --groesse 480x270    # ist jedes Ereignis überall lösbar?
node app/staubkorn/_pruefung/bild.mjs karte.png "pruef.karte()" --q low --groesse 1300x1000  # was ist befahrbar, was bleibt staubig?
node app/staubkorn/_pruefung/eingabe.mjs pc          # echte Eingaben; auch: touch, ausbau, stand, seite, finale, finale --ruhig, werkstatt, werkstatt --touch
node app/staubkorn/_pruefung/film.mjs clip.mp4 "pruef.lauf(3)" "pruef.ziel(Math.sin(t), 2); pruef.saugen(true)" --sek 4
```

In der Seite hilft `pruef`: `setz(x, z, yaw, dreh)` stellt den Roboter hin, `kauf({ suction: 2 }, guthaben)` baut aus, `putz(rest, zone)` wischt Bereiche sauber, `pilot()` ist der automatische Spieler. Ereignis auslösen: `__staubkorn.play.stir('short' | 'heat' | 'fall' | 'leak')`. Freie Kamera: `__staubkorn.shot(breite, höhe, [ort], [ziel], öffnungswinkel, blende)`.

Während eine lange Prüfung gegen `next dev` läuft, keine Spieldateien ändern: Der Server lädt die Seite dann neu.

### Vor dem Live-Schalten

1. `npx tsc --noEmit`, `npx eslint app/staubkorn`, `npm run build`, dann alle Prüfungen oben gegen `next start`. Den Server nach jedem Build neu starten: Ein alter liefert veraltete Dateien, und das Spiel startet nicht.
2. `git diff --stat main` darf nur `app/staubkorn/`, `STAUBKORN.md`, `package.json` und `package-lock.json` nennen, die beiden letzten nur mit `three`.
3. HORIZON mit und ohne neuen Stand vergleichen: beide Stände bauen, dieselben Seiten am PC und auf dem iPhone fotografieren und die CSS-Dateien gegenüberstellen.

## Aufbau des Codes

Alles liegt in `app/staubkorn/`, Ordner mit Unterstrich sind keine Routen. three.js wird nur auf dieser Seite geladen.

`Game` (Fenster, Eingabe, Bildschleife) wechselt zwischen `Workshop` (Werkbank, zeigt PCs als `StandIn`) und `Session` (eine Runde: `Stage` zeigt, `Play` kennt die Regeln, `CameraRig`, `HudStore`). Beide zeichnen über dasselbe `Studio` (Renderer, Licht, Bildkette).

| Ordner | Inhalt |
| --- | --- |
| `_game/config` | `balance.ts` alle Spielwerte, Preise und Boni, `quality.ts` die vier Qualitätsstufen |
| `_game/game` | Ablauf: `game.ts`, `workshop.ts`, `standin.ts`, `session.ts`, `studio.ts`, `stage.ts`, `cameraRig.ts`, `input.ts`, `hud.ts` Zustand für React. Regeln: `play.ts`, `economy.ts`, `jar.ts` Staubglas, `goals.ts` Aufträge, `machines.ts` laufende Teile, `trouble.ts` Ereignisse, `ropes.ts` Seile, `air.ts` Druckluft, `turbo.ts`, `loop.ts` Wasserkreislauf, `helpers.ts`, `dog.ts`, `walker.ts` kleine Roboter, `finds.ts` Funde, `save.ts` Spielstand. Bewegte Teile: `fanFx.ts`, `power.ts` Leuchten und Ziffern |
| `_game/robot` | `model.ts` Form, `robot.ts` Fahren, Arm, Schlauch, Mimik, `minis.ts` Helfer und Hund |
| `_game/dust` | `dustField.ts` Staubmenge und Ertrag, `shells.ts` Filz, `strands.ts` Fasern, `bunnies.ts` Wollmäuse, `tufts.ts` Flusen, `swirl.ts` Wirbel, `jarFill.ts` Tankinhalt, `motes.ts` Schwebeteilchen |
| `_game/world` | `levels.ts` Etagen, `heightfield.ts` Höhenkarte, `driveMap.ts` befahrbare und erreichbare Stellen, `nav.ts` Wegsuche, `sight.ts` Sicht der Kamera, `wind.ts` Luftstrom, `roomLight.ts` Raumlicht, `aoBake.ts` Umgebungsverdeckung |
| `_game/build` | Baukasten: `kit.ts` setzt Modell, Leiterbild und Kollision gemeinsam, `meshBuilder.ts`, `boardArt.ts` zeichnet Platinen (auch Papier: `paper`, `print`), `labelAtlas.ts` Beschriftungen, `surfaces.ts` Materialien, `waterMesh.ts` Rohre und Kammern, `channel.ts` gefräster Wasserkanal, `parts/` Bauteile |
| `_game/cases` | `index.ts` Liste der PCs, `caseTypes.ts` was ein Case liefern muss, `workshop.ts` Werkbank, `light.ts` Licht und Farbstimmung. Je PC ein Ordner `officeTower/`, `glassTower/`, `tablePc/`: `plan.ts` Maße und Nummern, `play.ts` Spielflächen, `board.ts` Mainboard, `shell.ts` Gehäuse, `decor.ts` Kleinkram daneben, `index.ts` alles zusammen |
| `_game/render` | `surface.ts` Material für alle Bauteile, `water.ts` Wasser in Rohren, `tint.ts` Licht durchs Wasser, `glass.ts`, `backdrop.ts` unscharfe Werkstatt, `contacts.ts` Schattensaum, `pipeline.ts` Bildkette, `shadows.ts` weiche Schatten, `environment.ts` Spiegelungen, `glsl.ts` gemeinsame Shader-Bausteine, `shared.ts` gemeinsame Uniforms |
| `_game/fx` | `puffs.ts` Staubwolken und Tropfen, `marks.ts` Markierungen am Boden, `puddle.ts` Pfütze |
| `_game/ui` | Oberfläche in React mit eigenem CSS-Modul: `Bench.tsx` Werkbank, `Cloud.tsx` Staubwolke beim Wechsel, `Hud.tsx`, `Shop.tsx`, `Overlay.tsx` alles, was pro Bild wandert |

So greift es ineinander:

- **Einheiten:** 1 = 1 cm. x nach rechts (Gehäusefront), y nach oben, z zum Betrachter (offene oder gläserne Seite). Der Roboter schaut bei `yaw = 0` nach −z. Die Sonne steht in jedem PC gleich: Was in Höhe y liegt, wirft seinen Schatten nach (x − 1,35 y, z − 0,96 y).
- **Aufgeklappte Karte:** Es gibt nur eine Höhen- und eine Staubkarte je PC. Die Etagen liegen darauf nebeneinander und werden erst beim Zeichnen an ihren Platz verschoben (`levels.toWorld`, im Shader `toWorld`). Roboter, Staub, Helfer und Wollmäuse rechnen immer in Kartenkoordinaten. Abstände zwischen zwei Etagen bedeuten auf der Karte nichts.
- **Staubkarte:** Rot = Menge, Grün = plattgefahren, Blau = Anfangszustand, Alpha = Höhe der Oberfläche. Die CPU rechnet Ertrag und Bild aus denselben Zahlen, Filz, Film und Fasern lesen sie im Shader.
- **`field.zone`, `field.region`:** Bereiche mit eigenem Fortschritt und Bauteile, die anlaufen. `field.cliff` sperrt Stellen nur für die Räder, die Düse darf hin.
- **Art eines Netzes** (`CaseMesh.kind`): `part` bekommt Staub aus der Karte, `set` aus einem Schleier (`uVeil`, geht mit Druckluft oder beim Anlaufen weg), `pcb` ist eine gezeichnete Platine, `acryl` eine Platte über einem Wasserkanal.
- **`shared.ts`:** Uniforms, die sich alle Shader per Referenz teilen, jeder mit Erklärung. Was jeder PC auf der Werkbank für sich braucht, steht zusätzlich in `OWN` (`standin.ts`), was die Bank von ihm übernimmt, in `LENT` (`workshop.ts`).
- **`uPower`:** 48 Leuchtplätze. Bauteile tragen ihren Platz im Vertex, `PowerBank` schaltet sie. Belegung: `SLOT` in der `plan.ts` jedes PCs.
- **Wasser:** `WaterLoop` füllt die Abschnitte nacheinander, sobald die Maschine des Abschnitts läuft. `WaterMesh` trägt Weg, Achse und Radius in den Vertices, `water.ts` bricht den Blick an der Rohrwand und verfolgt ihn durch den Querschnitt. Die Pfütze beim Leck ist eine kleine Strömungsrechnung auf der CPU.
- **Kamera:** `PERCHES` in `cameraRig.ts` nennt die Ausweichplätze, die bequemsten zuerst. `Sight` weiß aus einem 5-mm-Raster aller Teile, ob ein Platz freie Sicht hat. Hilft keiner, schneidet ein weiches Guckloch das Hindernis auf, für den Roboter wie für die Düse.
- **Wege:** `ropes.leg(von, nach)` sagt, ob der Spieler dafür ans Seil muss.
- **Shader:** `Studio.pin()` hält übersetzte Programme am Leben, sonst übersetzt jeder PC-Wechsel sie neu.

## Einen neuen PC bauen

1. Ordner in `cases/` anlegen, `plan.ts` zuerst: Maße, `SLOT`, `REGION`, `ZONE`, `VEIL`. Danach Spielflächen, Gehäuse und `index.ts` mit einem `CaseContent`.
2. In `cases/index.ts` eintragen: Name, Zeile für die Werkbank, Platz (`x` so, dass die Matten sich nicht berühren) und `decor`. Den Rest macht die Werkbank selbst.
3. In `balance.ts` Boni unter der `id` eintragen: `MACHINES`, `AIRED`, bei Wasser `LOOPS`.
4. Prüfen: `pruef.karte()` (Gassen, Reichweite), `pruef.stoerungen()`, `pruef.automatik()` bis 100 %, Bilder am PC und Handy, Last auf dem Handy (höchstens etwa 1,3 Millionen Dreiecke und 185 Aufrufe pro Bild in `mid`).

Dabei gilt:

- **Höhen:** Beim Fahren sieht die Kamera nur, was niedriger als etwa 2,5 cm ist. Der Arm reicht 1,45 cm hoch und 1,85 cm weit. Alles Höhere ist Kulisse, also `set` mit eigenem Schleier und eigener Kollisionsform.
- **Gassen** brauchen mindestens 1 cm. Neue Bauteile brauchen eine Kollisionsform (`k.solid`, `k.disc`), sonst fährt der Roboter hindurch. Was von oben hereinragt, gehört in `OVERHANG`.
- Nur Stellen, die der Arm erreicht, zählen für „sauber“.
- **Plätze sind begrenzt:** 48 Leuchten, 8 Schleier, 3 Etagen, 7 Lampengruppen, 8 Ringe, 6 Senken, 4 Wasserabschnitte. Schleier 7 gehört der Werkbank.
- **Etiketten:** Nach den Spielflächen `labels.detail = 0.5`, bei Fundstücken 0.8, vor `extraLabels(labels)` wieder 1. Die Konsole meldet, wie voll der Atlas ist.
- **`openBottom`** bei Quadern, die auf der Platine sitzen, spart ein Drittel der Dreiecke.
- Große Beschriftungen vorher mit `k.block` sperren, sonst setzt `populate` Kleinteile darauf.
- Bauteile sollen den Rand der Karte nicht genau berühren, die Höhenkarte setzt sich dort nach außen fort.
- Neue Ereignisorte immer mit `pruef.stoerungen()` prüfen. Ist einer unlösbar, bleibt der Strom weg.

## Regeln und Fallen

- `three` ist auf 0.188.0 festgelegt. `shadows.ts` ersetzt einen Teil des Schatten-Shaders und bricht mit einer Fehlermeldung ab, wenn eine neue Version dort anders aussieht.
- `next dev` schreibt bei jedem Start einen Block in `AGENTS.md`. Vor dem Commit `git checkout -- AGENTS.md`.
- `npm install` mit npm 10 entfernt `libc`-Angaben aus `package-lock.json`. Danach den Diff prüfen, er darf nur ergänzen.
- Kommentare deutsch, Bezeichner englisch. Farben und Schriften nach `docs/DESIGN_SYSTEM.md`, aber in `game.module.css`: Tailwind-Klassen im Spiel würden das gemeinsame Stylesheet von HORIZON vergrößern.
- Erfundene Marken: Kieselwerk und Atlas (Mainboards, Festplatte), Orkan X9 (Grafikkarte), Gezeiten (Wasserkühlung), Stromquell (Netzteil), K7 Pro (SSD), Pustekuchen (Druckluft), Sturmwind und Leiseluft (Lüfter), Reinklang (Soundkarte), Flut 360 (Radiator), Hafenbrause (Kronkorken).
- Ändert sich der Grundriss eines fertigen Cases, passt die gespeicherte Staubkarte nicht mehr. `play.load()` fängt das ab: Geld und Ausbau bleiben, der PC ist wieder staubig. Ändert sich das Format, `VERSION` in `save.ts` erhöhen.
- `SaveData.rate` ist der Ertrag ohne Werkstatt-Bonus. Den rechnet `Jar.flow` dazu, sonst gilt ein neuer Filter nicht für alte PCs.
- Das Spiel ist eine eigene Seite ohne die Website: `page.tsx` blendet per CSS alles im Body außer `<main>` aus und erbt weder Titel noch Manifest. Was das Spiel zeigt, muss deshalb in `<main>` liegen, ein Portal nach `document.body` bliebe unsichtbar.
- Schilder im Bild weichen allem aus, was `data-solid` trägt. Neue Knöpfe über dem Spielfeld brauchen das Attribut.
- Die Seite steht auf `noindex`, bis alles fertig ist (`page.tsx`). Bis dahin fehlt auch noch ein eigenes Symbol für den Home-Bildschirm, dort erscheint das von HORIZON.
- Leistung regelt sich selbst: Hinter dem Ladebildschirm misst `Game.measure()`, wie schnell das Gerät zeichnet, danach folgt die Auflösung der Bildrate. Reicht das nicht, kommt der Schatten nur in jedem zweiten Bild, dann wird der Filz dünner. Handys, die 60 Bilder nicht schaffen, laufen gleichmäßig mit 30.

## Einstieg in die nächste Etappe

- **Case 3 (Mini-ITX):** Hitze als Gegner gibt es bisher nur als Ereignis (`heat` in `trouble.ts`), dort als Dauerzustand ausbauen.
- **Case 5 (Wand):** Etagen kennen nur Verschiebung, keine Drehung. Eine senkrechte Spielfläche braucht in `levels.ts` und im Shader `toWorld` eine Matrix.
- **Ton:** Es gibt noch keinen. Browser erlauben ihn erst nach der ersten Berührung, `Game.enter()` ist der richtige Moment.
- **Englisch:** Texte stehen in den React-Dateien, in `goals.ts`, `trouble.ts` und in der `index.ts` jedes PCs.
