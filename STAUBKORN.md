# Staubkorn

Browser-Spiel unter `/staubkorn`: Ein Reinigungsroboter, etwa 1 cm groß, saugt verstaubte PCs sauber.
Dieses Dokument hält den Stand fest, damit eine neue Session ohne Vorwissen weitermachen kann.

## Stand

| Etappe | Inhalt | Stand |
| --- | --- | --- |
| 1 | Roboter, Saugen und Staub auf einem Stück Mainboard | fertig, abgenommen |
| 2 | Case 2 (Glas-Tower) komplett mit Upgrades, Helfern und Spielstand | fertig und live, wartet auf Rückmeldung |
| 3 | Werkstatt, Case 1 und Case 4 | offen |
| 4 | Case 3 und 5 | offen |
| 5 | Case 6 und 7, Sound, Balancing, Leistung | offen |

Nach jeder Etappe: committen, pushen, stoppen und zeigen. Die nächste beginnt erst nach der Rückmeldung.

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

## Etappe 2: Was es gibt

Der Glas-Tower steht auf einer Werkbank. Die Kamera fliegt durch die Seitenscheibe hinein bis zum Roboter.

- **Drei Spielflächen:** das Blech über dem Netzteil, die SSD darauf und die Rückplatte der Grafikkarte. Hinauf geht es am Seil mit dem Greifhaken.
- **Laufende Teile:** Lüfterplatine → Lichtzentrale (RGB an) → Frontlüfter → Grafikkarte → SSD → Pumpe. Jedes gibt einen Bonus und danach Dauerertrag. Der erste Lüfter pustet die verstopften Durchfahrten im Kabelkanal frei.
- **Eigene Mechanik, Luftstrom:** Böen laufen sichtbar durch den Staub, schieben Roboter und Wollmäuse, hinter hohen Teilen ist Windschatten. Frische Wollmäuse rollen von der Front herein und bringen extra viel.
- **Ausbau:** Saugkraft, Tank, Antrieb, Druckluft, Greifhaken, Helfer (bis zu 4), Roboterhund „Pixel“. Der gelbe Knopf kauft die Empfehlung direkt.
- **Selbst ran:** Kurzschluss (sonst fällt der Strom aus), Hitzestau (halber Ertrag), Staublawine (doppelter Ertrag). Wer nichts tut, bekommt nichts, das Spiel erholt sich aber nach 75 Sekunden von selbst.
- **Druckluft** putzt auch, was der Arm nicht erreicht: Pumpe, Arbeitsspeicher, Spannungswandler, Frontlüfter, Kühler der Grafikkarte.
- **Spielstand** im `localStorage` (`staubkorn-glas-tower`): Staubkarte, Ausbau, Teile, Wollmäuse, Funde. Offline-Ertrag für höchstens 8 Stunden, danach die Karte „Willkommen zurück“.
- **Finale:** Sind 93 % jedes Bereichs sauber und alles läuft, fährt die Kamera zurück, eine Druckwelle nimmt den Rest mit. Danach vergleicht der Knopf den ganzen PC vorher und nachher.

| | PC | iPhone |
| --- | --- | --- |
| Fahren | WASD oder Pfeile | linker Daumen |
| Saugen | Maus zielt, linke Taste saugt; Leertaste saugt geradeaus | rechter Daumen zielt und saugt |
| Kamera | rechte Taste ziehen, Q/E, Mausrad | zwei Finger |
| Druckluft, Seil | F, R | Knöpfe |
| Empfehlung kaufen, Ausbau | B, U | Knöpfe |
| Vorher/Nachher | V | Knopf oben rechts |

### Die drei größten Schwächen beim Selbstspielen

1. **Ein Kurzschluss ließ sich nicht beheben.** Er lag auf der Grafikkarte in einem Rahmen, an den die Düse nicht herankam: Strom für immer weg, kein Ende möglich. Die Stelle ist verlegt, jedes Ereignis endet jetzt spätestens von selbst, und `pruef.stoerungen()` löst alle an jeder Stelle aus.
2. **Die Kamera blieb hinter Stütze und Kabeln hängen.** An 72 von 672 geprüften Stellungen war der Roboter verdeckt. Jetzt sucht sie sich den bequemsten freien Platz (steiler, näher, seitlich herum), übrig sind 4.
3. **Unter der Grafikkarte war es am Anfang fast schwarz.** Der Arm trägt jetzt ein Arbeitslicht.

Außerdem behoben: Eine Nacht offline hätte den ganzen Ausbau bezahlt; ein beschädigter Spielstand ließ das Spiel abstürzen; Aufträge schickten unnötig das Seil hinauf; Wegweiser verschwanden hinter Knöpfen; auf sehr kleinen Handys lag ein Knopf außerhalb des Bildes; der Roboter fuhr durch die Speicherriegel.

### Geprüft

- Echte Eingaben auf dem Produktions-Build, alle bestanden, keine Fehler in der Konsole: PC 13, Touch 8, Ausbau und Ereignisse 12, Spielstand 10, eigenständige Seite 6, Durchlauf mit Finale 9, dasselbe mit reduzierter Bewegung 9.
- Alle 12 Ereignisorte sind lösbar.
- Der automatische Spieler braucht 8:30 Minuten: erstes Upgrade nach 0:49, erster Helfer nach 3:04. Ein Mensch braucht geschätzt das Anderthalbfache, also etwa 13 bis 15 Minuten. Das sollte jemand mit der Uhr nachprüfen.
- `npx tsc --noEmit`, `npx eslint app/staubkorn` und `npm run build` laufen durch. `npm run lint` meldet weiterhin 83 ältere Probleme außerhalb des Spiels.
- **Nicht prüfbar in der Cloud:** echte Bildraten und Safari auf einem echten iPhone, hier gibt es nur Software-Grafik. Auf dem Handy sind es in Stufe `mid` etwa 1,3 Millionen Dreiecke und 160 Zeichenaufrufe pro Bild.

## Etappe 1 in Kürze

Ein Stück Mainboard (16 × 12,5 cm) mit Roboter, Staub, Vorher/Nachher und Finale. Der Bereich selbst ist im Tower aufgegangen, der alte Case steht in Commit `d25548d^` und früher (`_game/cases/boardPiece.ts`). Geblieben sind Baukasten, Staubsystem, Roboter und Bildkette.

Leistung regelt sich selbst:

- `Game.start()` übersetzt hinter dem Ladebildschirm alle Shader, prüft einmal, ob die Tiefe stimmt, und misst dann, wie schnell das Gerät zeichnet.
- Danach folgt die Auflösung der Bildrate, nach oben wie nach unten. Reicht das nicht, kommt der Schatten nur in jedem zweiten Bild, dann wird der Filz dünner.
- Der PC zielt auf 60 Bilder pro Sekunde. Handys, die das nicht schaffen, laufen gleichmäßig mit 30 und zeigen dafür mehr Pixel.
- Der Regler ist bisher nur mit erdachten Gerätezeiten simuliert. `?fps` in der Adresse zeigt die echten Werte auf jedem Gerät.

## Loslegen

```bash
npm ci
npm run dev                 # http://localhost:3000/staubkorn
```

In der Cloud-Umgebung „my-website“ installiert ein Setup-Skript die Pakete schon beim Start.

| Zusatz in der Adresse | Wirkung |
| --- | --- |
| `?q=low`, `mid`, `high`, `ultra` | Qualitätsstufe erzwingen |
| `?debug` | Spiel läuft normal und steht unter `window.__staubkorn` |
| `?fps` | zeigt unten links Bilder pro Sekunde, Stufe, Auflösung und Sparmaßnahmen, auch auf dem iPhone |
| `?test` | wie `debug`, rechnet und zeichnet aber nur auf Zuruf (`step`, `draw`, `view`); mit `&stand` auch mit Spielstand |

Prüfwerkzeuge in `app/staubkorn/_pruefung/` (brauchen das in der Cloud vorinstallierte Playwright und einen laufenden Server):

```bash
node app/staubkorn/_pruefung/bild.mjs bild.png "pruef.automatik(40); pruef.zeig()"
node app/staubkorn/_pruefung/bild.mjs - "pruef.automatik()" --q low --groesse 480x270     # spielt alles durch, mit Protokoll
node app/staubkorn/_pruefung/bild.mjs - "pruef.stoerungen()" --q low --groesse 480x270    # ist jedes Ereignis überall lösbar?
node app/staubkorn/_pruefung/bild.mjs karte.png "pruef.karte()" --q low --groesse 1300x1000  # was ist befahrbar, was bleibt staubig?
node app/staubkorn/_pruefung/eingabe.mjs pc          # echte Eingaben; auch: touch, ausbau, stand, seite, finale, finale --ruhig
node app/staubkorn/_pruefung/film.mjs clip.mp4 "pruef.lauf(3)" "pruef.ziel(Math.sin(t), 2); pruef.saugen(true)" --sek 4
```

In der Seite hilft `pruef`: `setz(x, z, yaw, dreh)` stellt den Roboter hin, `kauf({ suction: 2 }, guthaben)` baut aus, `putz(rest, zone)` wischt Bereiche sauber, `pilot()` ist der automatische Spieler. Ereignis auslösen: `__staubkorn.play.stir('short' | 'heat' | 'fall')`.

### Vor dem Live-Schalten

1. `npx tsc --noEmit`, `npx eslint app/staubkorn`, `npm run build`, dann alle Prüfungen oben gegen `next start`. Den Server nach jedem Build neu starten: Ein alter liefert veraltete Dateien, und das Spiel startet nicht.
2. `git diff --stat main` darf nur `app/staubkorn/`, `STAUBKORN.md`, `package.json` und `package-lock.json` nennen, die beiden letzten nur mit `three`.
3. HORIZON mit und ohne neuen Stand vergleichen: beide Stände bauen, dieselben Seiten am PC und auf dem iPhone fotografieren und die CSS-Dateien gegenüberstellen.

## Aufbau des Codes

Alles liegt in `app/staubkorn/`, Ordner mit Unterstrich sind keine Routen. three.js wird nur auf dieser Seite geladen.

| Ordner | Inhalt |
| --- | --- |
| `_game/config` | `balance.ts` alle Spielwerte, Preise und Boni, `quality.ts` die vier Qualitätsstufen |
| `_game/game` | `game.ts` Ablauf und Bildschleife, `play.ts` Spielregeln eines Cases, `stage.ts` Szene, `cameraRig.ts`, `input.ts`, `hud.ts` Zustand für React. Regeln einzeln: `economy.ts`, `goals.ts` Aufträge, `machines.ts` laufende Teile, `trouble.ts` Ereignisse, `ropes.ts` Seile, `air.ts` Druckluft, `helpers.ts`, `dog.ts`, `walker.ts` kleine Roboter, `finds.ts` Funde, `save.ts` Spielstand |
| `_game/robot` | `model.ts` Form, `robot.ts` Fahren, Arm, Schlauch, Mimik, `minis.ts` Helfer und Hund |
| `_game/dust` | `dustField.ts` Staubmenge und Ertrag, `shells.ts` Filz, `strands.ts` Fasern, `bunnies.ts` Wollmäuse, `tufts.ts` Flusen, `swirl.ts` Wirbel, `jarFill.ts` Tankinhalt, `motes.ts` Schwebeteilchen |
| `_game/world` | `levels.ts` Etagen, `heightfield.ts` Höhenkarte, `driveMap.ts` befahrbare und erreichbare Stellen, `nav.ts` Wegsuche, `sight.ts` Sicht der Kamera, `wind.ts` Luftstrom, `roomLight.ts` Raumlicht, `aoBake.ts` Umgebungsverdeckung |
| `_game/build` | Baukasten: `kit.ts` setzt Modell, Leiterbild und Kollision gemeinsam, `meshBuilder.ts`, `boardArt.ts` zeichnet Platinen, `labelAtlas.ts` Beschriftungen, `surfaces.ts` Materialien, `parts/` Bauteile |
| `_game/cases` | `caseTypes.ts` beschreibt, was ein Case liefern muss, `glassTower/` der Tower (`plan.ts` Maße und Nummern, `play.ts` Spielflächen, `board.ts` Mainboard, `shell.ts` Gehäuse, `index.ts` alles zusammen), `workshop.ts` die Werkbank |
| `_game/render` | `surface.ts` Material für alle Bauteile, `glass.ts`, `backdrop.ts` unscharfe Werkstatt, `contacts.ts` Schattensaum, `pipeline.ts` Bildkette, `shadows.ts` weiche Schatten, `environment.ts` Spiegelungen, `glsl.ts` gemeinsame Shader-Bausteine, `shared.ts` gemeinsame Uniforms |
| `_game/fx` | `puffs.ts` Staubwolken, `marks.ts` Markierungen am Boden |
| `_game/ui` | Oberfläche in React mit eigenem CSS-Modul, `Overlay.tsx` alles, was pro Bild wandert |

So greift es ineinander:

- **Einheiten:** 1 = 1 cm. x nach rechts (Gehäusefront), y nach oben, z zum Betrachter (Glasseite). Der Roboter schaut bei `yaw = 0` nach −z.
- **Aufgeklappte Karte:** Es gibt nur eine Höhen- und eine Staubkarte. Die Etagen liegen darauf nebeneinander und werden erst beim Zeichnen an ihren Platz verschoben (`levels.toWorld`, im Shader `toWorld`). Roboter, Staub, Helfer und Wollmäuse rechnen immer in Kartenkoordinaten. Abstände zwischen zwei Etagen bedeuten auf der Karte nichts.
- **Staubkarte:** Rot = Menge, Grün = plattgefahren, Blau = Anfangszustand, Alpha = Höhe der Oberfläche. Die CPU rechnet Ertrag und Bild aus denselben Zahlen, Filz, Film und Fasern lesen sie im Shader.
- **`field.zone`, `field.region`:** Bereiche mit eigenem Fortschritt und Bauteile, die anlaufen. `field.cliff` sperrt Stellen nur für die Räder, die Düse darf hin.
- **`shared.ts`:** Uniforms, die sich alle Shader per Referenz teilen, jeder mit Erklärung.
- **`uPower`:** 48 Leuchtplätze. Bauteile tragen ihren Platz im Vertex, `PowerBank` schaltet sie. Belegung: `SLOT` in `glassTower/plan.ts`.
- **`uVeil`:** Staubschleier der Kulisse, die nur Druckluft sauber bekommt.
- **Kamera:** `PERCHES` in `cameraRig.ts` nennt die Ausweichplätze, die bequemsten zuerst. `Sight` weiß aus einem 5-mm-Raster aller Teile, ob ein Platz freie Sicht hat. Hilft keiner, schneidet ein weiches Guckloch das Hindernis auf.
- **Wege:** `ropes.leg(von, nach)` sagt, ob der Spieler dafür ans Seil muss.

## Regeln und Fallen

- `three` ist auf 0.188.0 festgelegt. `shadows.ts` ersetzt einen Teil des Schatten-Shaders und bricht mit einer Fehlermeldung ab, wenn eine neue Version dort anders aussieht.
- `next dev` schreibt bei jedem Start einen Block in `AGENTS.md`. Vor dem Commit `git checkout -- AGENTS.md`.
- `npm install` mit npm 10 entfernt `libc`-Angaben aus `package-lock.json`. Danach den Diff prüfen, er darf nur ergänzen.
- Kommentare deutsch, Bezeichner englisch. Farben und Schriften nach `docs/DESIGN_SYSTEM.md`, aber in `game.module.css`: Tailwind-Klassen im Spiel würden das gemeinsame Stylesheet von HORIZON vergrößern.
- Erfundene Marken: Kieselwerk, Atlas (Mainboard), Orkan X9 (Grafikkarte), Gezeiten (Pumpe), Stromquell (Netzteil), K7 Pro (SSD), Pustekuchen (Druckluft).
- Neue Bauteile brauchen eine Kollisionsform (`k.solid`, `k.disc`), sonst fährt der Roboter hindurch. Danach mit `pruef.karte()` prüfen, ob noch jede Ecke erreichbar ist: Gassen brauchen mindestens 1 cm. Was von oben hereinragt, gehört in `OVERHANG`.
- Neue Ereignisorte immer mit `pruef.stoerungen()` prüfen. Ist einer unlösbar, bleibt der Strom weg.
- Ändert sich der Grundriss eines fertigen Cases, passt die gespeicherte Staubkarte nicht mehr. `play.load()` fängt das ab: Geld und Ausbau bleiben, der PC ist wieder staubig. Ändert sich das Format, `VERSION` in `save.ts` erhöhen.
- Große Beschriftungen vorher mit `k.block` sperren, sonst setzt `populate` Kleinteile darauf.
- Bauteile sollen den Rand der Karte nicht genau berühren, die Höhenkarte setzt sich dort nach außen fort.
- Das Spiel ist eine eigene Seite ohne die Website: `page.tsx` blendet per CSS alles im Body außer `<main>` aus und erbt weder Titel noch Manifest. Was das Spiel zeigt, muss deshalb in `<main>` liegen, ein Portal nach `document.body` bliebe unsichtbar.
- Schilder im Bild weichen allem aus, was `data-solid` trägt. Neue Knöpfe über dem Spielfeld brauchen das Attribut.
- Die Seite steht auf `noindex`, bis alles fertig ist (`page.tsx`). Bis dahin fehlt auch noch ein eigenes Symbol für den Home-Bildschirm, dort erscheint das von HORIZON.

## Einstieg in Etappe 3

- **Neuer Case:** Ordner neben `glassTower/`, liefert ein `CaseContent`. `Game` baut den Tower noch fest ein, dort kommt die Auswahl hin. Es bleibt immer nur ein Case geladen, beim Wechsel `dispose()`.
- **Werkstatt:** `cases/workshop.ts` und `render/backdrop.ts` zeigen die Werkbank schon hinter dem Tower. Als Menü braucht es leichte Modelle der anderen Cases zum Drehen; `rig.overview(an, Sekunden)` ist der nahtlose Flug hinein und heraus.
- **Spielstände:** Je Case ein Eintrag `staubkorn-<id>`. Fertige PCs sollen in der Werkstatt weiter Ertrag bringen: Dafür braucht es eine gemeinsame Kasse, bisher hat jeder Case seine eigene (`economy.ts`).
- **Case 4 (liegend):** `overview.pitch` steiler, eine einzige große Etage. Für Hartrohre gibt es `parts/liquid.ts`, fließendes Wasser fehlt.
- **Case 5 (Wand):** Etagen kennen nur Verschiebung, keine Drehung. Eine senkrechte Spielfläche braucht dort eine Matrix.
