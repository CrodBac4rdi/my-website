/**
 * Echte Eingaben wie von einem Menschen, das Spiel läuft dabei normal:
 *   node app/staubkorn/_pruefung/eingabe.mjs pc
 *   node app/staubkorn/_pruefung/eingabe.mjs touch --url http://localhost:3100
 *   node app/staubkorn/_pruefung/eingabe.mjs ausbau          # Laden, Kaufen, Seil, Druckluft, Ereignisse
 *   node app/staubkorn/_pruefung/eingabe.mjs stand           # Spielstand und Ertrag bei geschlossenem Spiel
 *   node app/staubkorn/_pruefung/eingabe.mjs finale          # Zusatz --ruhig: reduzierte Bewegung
 *   node app/staubkorn/_pruefung/eingabe.mjs seite           # steht das Spiel ohne die Website da?
 *   node app/staubkorn/_pruefung/eingabe.mjs werkstatt       # Drehen, Wechseln, Hineinfahren, Staubglas; Zusatz --touch
 * Alle dürfen gleichzeitig laufen. Rückgabewert 1, sobald etwas fehlschlägt.
 */
import { angaben, oeffne, starte } from './browser.mjs';

const { values: o, positionals: [art = 'pc'] } = angaben({ url: { type: 'string', default: 'http://localhost:3000' }, ruhig: { type: 'boolean', default: false }, touch: { type: 'boolean', default: false } });
const browser = await starte();
let schlecht = 0;
const pruefe = (name, gut, wert = '') => {
  if (!gut) schlecht++;
  console.log(`${gut ? 'OK  ' : 'FEHL'} ${name} ${wert}`);
};

const { page, context, fehler } = await oeffne(browser, `${o.url}/staubkorn?debug&q=low${art === 'seite' || art === 'werkstatt' ? '' : '&pc=glas-tower'}`, art === 'touch' || o.touch ? { geraet: 'iPhone 13', groesse: '320x480', dpr: 1 } : { groesse: '480x270', ruhig: o.ruhig });
const lies = () =>
  page.evaluate(() => {
    const g = window.__staubkorn, { eco, machines, zones, finds, troubles } = g.play;
    return {
      x: g.robot.pos.x, z: g.robot.pos.z, dx: g.robot.nozzle.x, dz: g.robot.nozzle.z, sog: g.robot.suction, fliegt: g.robot.flying, yaw: g.rig.yaw, zoom: g.rig.zoom, weit: g.rig.wide, t: g.time,
      tank: eco.tank, geld: eco.bank, stufen: { ...eco.level }, laeuft: [...machines.on].sort(), bereiche: [...zones].sort(), funde: finds.found, luft: g.play.air.ready, not: troubles.now?.kind ?? null, dunkel: machines.dark,
      tipps: g.hud.state.hints, naht: g.stage.shared.uWipe.value, fertig: g.hud.state.done, offen: g.hud.state.open, weg: g.hud.state.away, sauber: g.stage.dust.cleaned,
    };
  });
const bis = async (wenn, ms = 12_000) => {
  const ende = Date.now() + ms;
  let s = await lies();
  while (!wenn(s) && Date.now() < ende) {
    await page.waitForTimeout(120);
    s = await lies();
  }
  return s;
};

const pc = async (a) => {
  const { mouse, keyboard } = page;
  await mouse.move(313, 153);
  let s = await bis((s) => Math.hypot(s.dx - a.dx, s.dz - a.dz) > 0.15);
  pruefe('Düse folgt der Maus', Math.hypot(s.dx - a.dx, s.dz - a.dz) > 0.15);
  await keyboard.down('KeyW');
  s = await bis((s) => s.z < a.z - 0.6);
  await keyboard.up('KeyW');
  pruefe('W fährt nach oben', s.z < a.z - 0.6, `z ${a.z.toFixed(2)} → ${s.z.toFixed(2)}`);
  await mouse.down();
  s = await bis((s) => s.tank > 0.4 && s.sog > 0.5);
  pruefe('Maustaste saugt', s.tank > 0.4, `Tank ${s.tank.toFixed(1)}`);
  await mouse.up();
  s = await bis((s) => s.sog < 0.1);
  pruefe('Loslassen stoppt', s.sog < 0.1);
  await mouse.move(200, 133);
  await mouse.down({ button: 'right' });
  await mouse.move(280, 133, { steps: 3 });
  await mouse.up({ button: 'right' });
  s = await bis((s) => Math.abs(s.yaw - a.yaw) > 0.2);
  pruefe('Rechte Maustaste dreht die Kamera', Math.abs(s.yaw - a.yaw) > 0.2, s.yaw.toFixed(2));
  const vorher = s.zoom;
  await mouse.wheel(0, 300);
  s = await bis((s) => s.zoom > vorher + 0.05);
  pruefe('Mausrad zoomt', s.zoom > vorher + 0.05, s.zoom.toFixed(2));
  pruefe('Hinweise verschwinden', !s.tipps.drive && !s.tipps.suck && !s.tipps.look);
  await keyboard.press('KeyV');
  await bis((s) => s.naht > -900);
  await mouse.move(400, 133);
  await page.waitForTimeout(1500);
  const rechts = await lies();
  await mouse.move(100, 133);
  s = await bis((s) => s.naht < rechts.naht - 0.8);
  pruefe('Vorher/Nachher folgt der Maus', s.naht < rechts.naht - 0.8, `${rechts.naht.toFixed(2)} → ${s.naht.toFixed(2)}`);
  await keyboard.press('KeyV');
  s = await bis((s) => s.naht < -900);
  pruefe('Vergleich schließt', s.naht < -900);
  await page.getByRole('button', { name: 'Vorher zeigen' }).click();
  await bis((s) => s.naht > -900);
  await page.getByRole('button', { name: 'Nachher zeigen' }).click();
  await bis((s) => s.naht < -900);
  await keyboard.down('Space');
  s = await bis((s) => s.sog > 0.5);
  pruefe('Leertaste saugt auch nach Klick auf den Knopf', s.sog > 0.5 && s.naht < -900);
  await keyboard.up('Space');
  await keyboard.press('Slash');
  await page.waitForTimeout(300);
  pruefe('Tastenkürzel der Website bleiben aus', (await page.locator('[role=dialog]').count()) === 0);
  pruefe('Weg zurück zur Werkstatt', await page.getByRole('button', { name: 'Zurück zur Werkstatt' }).isVisible());
};

const touch = async (a) => {
  const cdp = await context.newCDPSession(page);
  const finger = (type, ...punkte) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: punkte.map(([id, x, y]) => ({ id, x, y })) });
  await finger('touchStart', [1, 80, 380]);
  await finger('touchMove', [1, 80, 330]);
  let s = await bis((s) => s.z < a.z - 0.5);
  pruefe('Linker Daumen fährt', s.z < a.z - 0.5, `z ${a.z.toFixed(2)} → ${s.z.toFixed(2)}`);
  await finger('touchStart', [1, 80, 330], [2, 240, 380]);
  await finger('touchMove', [1, 80, 330], [2, 275, 360]);
  s = await bis((s) => s.sog > 0.5 && s.tank > 1);
  pruefe('Rechter Daumen saugt', s.tank > 1, `Tank ${s.tank.toFixed(1)}`);
  await finger('touchEnd');
  s = await bis((s) => s.sog < 0.1);
  pruefe('Loslassen stoppt', s.sog < 0.1);
  const yaw = s.yaw;
  await finger('touchStart', [3, 190, 380]);
  await finger('touchStart', [3, 190, 380], [4, 280, 380]);
  for (let i = 1; i <= 5; i++) await finger('touchMove', [3, 190 + i * 10, 380], [4, 280 + i * 10, 380]);
  s = await bis((s) => Math.abs(s.yaw - yaw) > 0.15);
  pruefe('Zwei Finger drehen die Kamera', Math.abs(s.yaw - yaw) > 0.15, (s.yaw - yaw).toFixed(2));
  await finger('touchEnd');
  const k = await page.getByRole('button', { name: 'Vorher zeigen' }).boundingBox();
  await finger('touchStart', [5, k.x + k.width / 2, k.y + k.height / 2]);
  await finger('touchEnd');
  s = await bis((s) => s.naht > -900);
  pruefe('Tippen auf Vorher', s.naht > -900);
  await finger('touchStart', [6, 270, 300]);
  await finger('touchMove', [6, 280, 300]);
  await page.waitForTimeout(1500);
  const rechts = await lies();
  await finger('touchMove', [6, 50, 300]);
  s = await bis((s) => s.naht < rechts.naht - 0.8);
  pruefe('Finger zieht die Naht', s.naht < rechts.naht - 0.8, `${rechts.naht.toFixed(2)} → ${s.naht.toFixed(2)}`);
  await finger('touchEnd');
  pruefe('Seite scrollt nicht', (await page.evaluate(() => window.scrollY)) === 0);
};

/** Spiel ohne Bilder ein Stück vorspulen */
const spule = (sek) => page.evaluate((n) => {
  for (let i = 0; i < n * 60; i++) window.__staubkorn.step(1 / 60);
}, sek);

const ausbau = async () => {
  const { keyboard } = page, knopf = (name) => page.getByRole('button', { name });
  await page.evaluate(() => window.pruef.kauf({}, 200));
  let s = await bis((s) => s.geld >= 200);
  await keyboard.press('KeyB');
  s = await bis((s) => s.stufen.suction === 1);
  pruefe('B kauft die Empfehlung', s.stufen.suction === 1 && s.geld < 200, `${s.geld.toFixed(0)} mg übrig`);
  await keyboard.press('KeyU');
  s = await bis((s) => s.offen);
  pruefe('U öffnet den Ausbau', s.offen && (await page.getByRole('heading', { name: 'Ausbau' }).isVisible()));
  pruefe('Zu Teures ist gesperrt', await knopf(/^Greifhaken für/).isDisabled());
  await page.evaluate(() => window.pruef.kauf({}, 5000));
  await knopf(/^Greifhaken für/).click();
  await knopf(/^Druckluft für/).click();
  s = await bis((s) => s.stufen.hook === 1 && s.stufen.air === 1);
  pruefe('Kaufen im Menü', s.stufen.hook === 1 && s.stufen.air === 1, `${s.geld.toFixed(0)} mg übrig`);
  await knopf('Von vorn anfangen').click();
  pruefe('Löschen fragt nach', await knopf('Wirklich alles löschen').isVisible());
  await knopf('Behalten').click();
  await keyboard.press('Escape');
  s = await bis((s) => !s.offen);
  pruefe('Escape schließt', !s.offen);
  await keyboard.press('KeyF');
  s = await bis((s) => s.luft < 0.9, 4000);
  pruefe('F stößt Luft aus', s.luft < 0.95, `wieder geladen zu ${(s.luft * 100).toFixed(0)} %`);
  await page.evaluate(() => {
    const { a } = window.__staubkorn.stage.content.anchors[0];
    window.pruef.setz(a.x, a.z + 0.3);
  });
  await page.getByRole('button', { name: /^Hinauf: / }).waitFor();
  await keyboard.press('KeyR');
  s = await bis((s) => s.z > 11 && !s.fliegt, 25_000);
  pruefe('R zieht am Seil auf die Karte', s.z > 11 && !s.fliegt, `z ${s.z.toFixed(1)}`);
  await keyboard.press('KeyR');
  s = await bis((s) => s.z < 10 && !s.fliegt, 25_000);
  pruefe('R bringt wieder hinunter', s.z < 10 && !s.fliegt, `z ${s.z.toFixed(1)}`);
  await page.evaluate(() => window.__staubkorn.play.stir('short'));
  await page.getByText('Kurzschluss').first().waitFor();
  await spule(28);
  s = await bis((s) => s.dunkel);
  pruefe('Kurzschluss führt zum Stromausfall', s.dunkel && (await page.getByText(/Kein Strom/).first().isVisible()));
  await page.evaluate(() => {
    const { now } = window.__staubkorn.play.troubles, { dust, content } = window.__staubkorn.stage;
    for (let a = 0; a < 6.3; a += 0.3)
      for (let r = 0; r < now.r; r += 0.3) {
        const x = now.x + Math.cos(a) * r, z = now.z + Math.sin(a) * r;
        dust.suck(x, z, 0.4, 8, content.field.at(x, z) + 0.05);
      }
  });
  await spule(1);
  s = await bis((s) => !s.dunkel && !s.not);
  pruefe('Saubere Stelle bringt den Strom zurück', !s.dunkel && !s.not);
};

const stand = async () => {
  const KEY = 'staubkorn-glas-tower';
  const neuLaden = async () => {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__staubkorn?.ready, null, { timeout: 60_000 });
    await page.addScriptTag({ path: new URL('seite.js', import.meta.url).pathname });
  };
  /** Zeitstempel zurückstellen, als wäre das Spiel so lange zu gewesen */
  const warte = (stunden) => page.evaluate(([key, h]) => {
    const g = window.__staubkorn;
    g.save();
    const d = JSON.parse(localStorage.getItem(key));
    d.at -= h * 3.6e6;
    // Beim Verlassen soll nicht noch einmal gespeichert werden
    g.save = g.session.save = () => {};
    localStorage.setItem(key, JSON.stringify(d));
    return d.rate;
  }, [KEY, stunden]);
  await page.evaluate(() => window.pruef.automatik(330));
  const a = await lies();
  pruefe('Etwas zum Speichern', a.laeuft.length > 3 && a.sauber > 0.3, `${(a.sauber * 100).toFixed(1)} %, läuft: ${a.laeuft.join(' ')}`);
  await neuLaden();
  let s = await lies();
  const gleich = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  pruefe('Stufen, Teile, Bereiche und Funde bleiben', gleich(s.stufen, a.stufen) && gleich(s.laeuft, a.laeuft) && gleich(s.bereiche, a.bereiche) && s.funde === a.funde);
  pruefe('Geld und Tank bleiben', Math.abs(s.geld - a.geld) < 60 && Math.abs(s.tank - a.tank) < 60, `${a.geld.toFixed(0)} → ${s.geld.toFixed(0)} mg, Tank ${a.tank.toFixed(0)} → ${s.tank.toFixed(0)}`);
  pruefe('Der Staub liegt, wo er lag', Math.abs(s.sauber - a.sauber) < 0.01, `${(a.sauber * 100).toFixed(1)} → ${(s.sauber * 100).toFixed(1)} %`);
  pruefe('Kein Ertrag für ein kurzes Neuladen', s.weg === null);
  for (const [h, zaehlt] of [[3, 3], [30, 8]]) {
    const rate = await warte(h);
    await neuLaden();
    s = await lies();
    pruefe(`${h} Stunden weg zahlen ${zaehlt}`, !!s.weg && Math.abs(s.weg.gain - rate * zaehlt * 3600) < 3 * rate + 30, `+${s.weg?.gain} mg`);
    await page.getByRole('button', { name: 'Weiter', exact: true }).click();
    s = await bis((s) => s.weg === null);
  }
  pruefe('Weiter schließt die Meldung', s.weg === null);
  await page.evaluate((key) => {
    window.__staubkorn.save = window.__staubkorn.session.save = () => {};
    localStorage.setItem(key, '{"v":1,"at":"kaputt","level":{"suction":99},"dust":"%%%","bunnies":[null]}');
  }, KEY);
  await neuLaden();
  s = await lies();
  pruefe('Kaputter Spielstand stürzt nicht ab', s.sauber < 0.02, `Saugkraft ${s.stufen.suction}`);
};

const finale = async () => {
  const { mouse, keyboard } = page;
  let s = await lies();
  pruefe(o.ruhig ? 'Einstieg ohne Kamerafahrt' : 'Einstieg beginnt in der Totale', o.ruhig ? s.weit === 0 : s.weit > 0, s.weit.toFixed(2));
  // im Zeitraffer durchspielen, am Ende drückt noch jemand auf Fahren und Saugen
  const lauf = await page.evaluate(() => {
    const g = window.__staubkorn, r = window.pruef.automatik(1200);
    g.input.drive = () => ({ x: 0, y: 0.3 });
    for (let i = 0; i < 170; i++) {
      g.input.onAction('suck');
      g.step(1 / 60);
    }
    delete g.input.drive;
    return { ...r, wo: [g.robot.pos.x, g.robot.pos.z], ziel: g.play.goal, ertrag: g.hud.state.rate };
  });
  pruefe('Der automatische Spieler wird fertig', lauf.fertig, lauf.fertig ? `${(lauf.sekunden / 60).toFixed(1)} Minuten` : JSON.stringify(lauf));
  pruefe('Der fertige PC bringt sofort Ertrag', lauf.ertrag > 0, `${lauf.ertrag} mg pro Minute`);
  await page.waitForTimeout(300);
  s = await lies();
  const knopf = (name) => page.getByRole('button', { name, exact: true });
  pruefe('Finale lässt sich nicht aus Versehen abbrechen', s.weit === 1 && (await knopf('Umsehen').count()) === 0);
  await page.evaluate(() => {
    for (let i = 0; i < 230; i++) window.__staubkorn.step(1 / 60);
  });
  s = await bis((s) => s.weit === 1);
  pruefe('Finale zeigt den ganzen PC', s.fertig && s.weit === 1 && s.sauber > 0.99, `${(s.sauber * 100).toFixed(1)} % sauber`);
  await keyboard.down('KeyW');
  s = await bis((s) => s.weit === 0);
  await keyboard.up('KeyW');
  pruefe('Fahren holt die Kamera zurück', s.weit === 0);
  await page.getByRole('button', { name: 'Vorher zeigen' }).click();
  s = await bis((s) => s.weit === 1);
  pruefe('Vergleich zeigt den ganzen PC', s.weit === 1);
  await mouse.move(330, 133);
  await page.waitForTimeout(2000);
  const rechts = await lies();
  await mouse.move(150, 133);
  await mouse.down();
  await mouse.up();
  s = await bis((s) => s.naht < rechts.naht - 2);
  pruefe('Naht folgt der Maus, auch nach einem Klick', s.naht < rechts.naht - 2 && s.weit === 1, `${rechts.naht.toFixed(2)} → ${s.naht.toFixed(2)}`);
  await page.getByRole('button', { name: 'Nachher zeigen' }).click();
  await keyboard.press('KeyU');
  await knopf('Neu verstauben').click();
  await page.waitForFunction(() => window.__staubkorn.session && !window.__staubkorn.session.hud.state.done && !window.__staubkorn.view.state.cloud, null, { timeout: 60_000 });
  s = await lies();
  pruefe('Neu verstauben: Staub ist zurück, der Ausbau bleibt', s.sauber < 0.01 && s.tank < 5 && s.stufen.hook === 1 && !s.laeuft.length, `${(s.sauber * 100).toFixed(1)} %`);
};

/** Von der Website darf auf der Spielseite nichts zu sehen, anzutippen oder zu scrollen sein. */
const allein = (p) =>
  p.evaluate(() => {
    const haupt = document.querySelector('main');
    return {
      fremd: [...document.body.children].filter((e) => e !== haupt && e.tagName !== 'NEXTJS-PORTAL' && e.getClientRects().length).map((e) => e.tagName),
      scrollt: document.documentElement.scrollHeight > window.innerHeight,
      text: document.body.innerText.replace(/\s+/g, ' ').trim(),
    };
  });

const seite = async () => {
  // So sieht die Seite aus, solange das Skript des Spiels noch unterwegs ist
  const roh = await (await browser.newContext({ viewport: { width: 390, height: 664 }, javaScriptEnabled: false })).newPage();
  await roh.goto(`${o.url}/staubkorn`);
  let s = await allein(roh);
  pruefe('Vor dem Laden nur der Ladetext', !s.fremd.length && !s.scrollt && /Staub wird verteilt/.test(s.text), s.text);
  s = await allein(page);
  pruefe('Im Spiel nichts von der Website', !s.fremd.length && !s.scrollt, s.fremd.join(' '));
  pruefe('Eigener Titel, kein Manifest der Website', (await page.title()) === 'Staubkorn' && (await page.locator('link[rel=manifest]').count()) === 0);
  await page.getByRole('link', { name: 'Spiel verlassen' }).click();
  await page.waitForURL(`${o.url}/`);
  await page.locator('header').first().waitFor({ state: 'visible' });
  s = await allein(page);
  pruefe('Nach dem Verlassen ist die Website wie immer', s.fremd.includes('HEADER') && s.fremd.includes('FOOTER') && s.scrollt);
  await page.evaluate(() => delete window.__staubkorn);
  await page.goBack();
  await page.waitForFunction(() => window.__staubkorn?.ready, null, { timeout: 60_000 });
  s = await allein(page);
  pruefe('Zurück im Spiel ist sie wieder weg', !s.fremd.length && !s.scrollt, s.fremd.join(' '));
};

/** Werkbank: drehen, wechseln, hinein und zurück, Staubglas und Vorteile */
const werkstatt = async () => {
  const { mouse, keyboard } = page, knopf = (name) => page.getByRole('button', { name });
  const sieh = () => page.evaluate(() => {
    const g = window.__staubkorn, { memory: m, programs } = g.renderer.info, v = g.view.state;
    return {
      modus: v.mode, vorn: v.index, pcs: v.pcs.length, wolke: v.cloud?.phase ?? null, im: g.session?.content.id ?? null, dreh: g.bench.current?.yaw, neig: g.bench.lean, sauber: v.pcs[v.index]?.clean,
      glas: g.jar.bank, vorteile: { ...g.jar.perks }, geo: m.geometries, tex: m.textures, prog: programs.length, zurueck: v.away, offen: v.open, t: g.time,
    };
  });
  const warte = async (wenn, ms = 25_000) => {
    const ende = Date.now() + ms;
    let s = await sieh();
    while (!wenn(s) && Date.now() < ende) {
      await page.waitForTimeout(100);
      s = await sieh();
    }
    return s;
  };
  const neuLaden = async () => {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__staubkorn?.ready, null, { timeout: 60_000 });
    await page.addScriptTag({ path: new URL('seite.js', import.meta.url).pathname });
  };
  let zieh;
  if (o.touch) {
    const cdp = await context.newCDPSession(page);
    const finger = (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y]) => ({ id: 1, x, y })) });
    zieh = async (x0, y0, x1, y1) => {
      await finger('touchStart', [x0, y0]);
      for (let i = 1; i <= 6; i++) await finger('touchMove', [x0 + ((x1 - x0) * i) / 6, y0 + ((y1 - y0) * i) / 6]);
      await finger('touchEnd');
    };
  } else
    zieh = async (x0, y0, x1, y1) => {
      await mouse.move(x0, y0);
      await mouse.down();
      await mouse.move(x1, y1, { steps: 6 });
      await mouse.up();
    };
  let s = await warte((s) => s.t > 0.5);
  pruefe('Das Spiel beginnt an der Werkbank', s.modus === 'bench' && s.im === null && (await knopf(/Losputzen/).isVisible()), `${s.pcs} PCs`);
  await zieh(120, 130, 220, 130);
  s = await warte((s) => Math.abs(s.dreh) > 0.4, 8000);
  pruefe('Ziehen dreht den PC', s.dreh > 0.4, s.dreh.toFixed(2));
  await zieh(120, 100, 120, 160);
  s = await warte((s) => s.neig > 0.1, 8000);
  pruefe('Senkrecht ziehen neigt den Blick', s.neig > 0.1, s.neig.toFixed(2));
  const anfang = s.vorn;
  for (let i = 0; i < s.pcs; i++) await page.evaluate(() => window.__staubkorn.select(window.__staubkorn.view.state.index - 1));
  s = await sieh();
  pruefe('Links ist am ersten PC Schluss', s.vorn === 0 && (await knopf('Vorheriger PC').isDisabled()));
  if (s.pcs > 1) {
    await knopf('Nächster PC').click();
    s = await warte((s) => s.vorn === 1);
    pruefe('Knopf wechselt den PC', s.vorn === 1);
    if (!o.touch) {
      await keyboard.press('KeyD');
      s = await warte((s) => s.vorn === Math.min(2, s.pcs - 1));
      await keyboard.press('ArrowLeft');
      await keyboard.press('ArrowLeft');
      s = await warte((s) => s.vorn === 0);
      pruefe('Tasten wechseln den PC', s.vorn === 0);
    }
  }
  await page.evaluate((i) => window.__staubkorn.select(i), anfang);
  const name = await page.evaluate(() => window.__staubkorn.view.state.pcs[window.__staubkorn.view.state.index]);
  await knopf(/Losputzen/).click();
  s = await warte((s) => s.wolke === 'hold');
  pruefe('Staubwolke nennt den PC', s.wolke === 'hold' && (await page.getByRole('status').getByText(name.name).isVisible()));
  s = await warte((s) => s.im && s.wolke === null);
  pruefe('Hinein in den PC', s.im === name.id && s.modus === 'case', s.im ?? '');
  await page.evaluate(() => {
    window.pruef.putz(0.6);
    window.pruef.lauf(3);
  });
  const zuhause = async () => {
    await knopf('Zurück zur Werkstatt').click();
    return warte((s) => s.modus === 'bench' && s.wolke === null && s.im === null);
  };
  s = await zuhause();
  pruefe('Zurück an der Werkbank', s.modus === 'bench' && s.im === null);
  s = await warte((s) => s.sauber > 0.2);
  pruefe('Die Karte zeigt den Fortschritt', s.sauber > 0.2 && (await page.getByText(/% sauber/).isVisible()) && (await knopf('Weiterputzen').isVisible()), `${s.sauber * 100} %`);
  // Nichts darf sich ansammeln, wenn man oft wechselt
  const mess = [];
  for (let i = 0; i < 2; i++) {
    await knopf('Weiterputzen').click();
    await warte((s) => s.im && s.wolke === null);
    s = await zuhause();
    mess.push([s.geo, s.tex, s.prog]);
  }
  pruefe('Kein Speicher bleibt hängen', mess[1][0] <= mess[0][0] && mess[1][1] <= mess[0][1] && mess[1][2] <= mess[0][2], JSON.stringify(mess));
  await page.evaluate(() => (window.__staubkorn.jar.bank = 1000));
  await knopf(/Werkstatt/).click();
  s = await warte((s) => s.offen);
  pruefe('Zu Teures ist gesperrt', await knopf(/^Starker Motor für/).isDisabled());
  await knopf(/^Feiner Filter für/).click();
  s = await warte((s) => s.vorteile.yield === 1);
  pruefe('Vorteil kaufen', s.vorteile.yield === 1 && s.glas < 200, `${s.glas.toFixed(0)} mg übrig`);
  await knopf('Werkstatt schließen').click();
  await neuLaden();
  s = await sieh();
  pruefe('Vorteile bleiben nach dem Neuladen', s.vorteile.yield === 1 && s.vorn === anfang);
  // Ein fertiger PC, das Spiel war drei Stunden zu. Der Filter von eben zählt auch für ihn.
  const rate = 0.5, filter = 1.1;
  await page.evaluate((r) => {
    const g = window.__staubkorn, id = g.view.state.pcs[g.view.state.index].id, d = g.jar.pc(id), k = 'staubkorn-werkstatt';
    g.jar.store(id, { ...d, finished: true, cleaned: 1, rate: r, bank: 0, tank: 0 });
    g.jar.save();
    const w = JSON.parse(localStorage.getItem(k));
    w.at -= 3 * 3.6e6;
    g.save = g.jar.save = () => {};
    localStorage.setItem(k, JSON.stringify(w));
  }, rate);
  await neuLaden();
  s = await sieh();
  pruefe('Fertiger PC verdient auch bei geschlossenem Spiel', !!s.zurueck && Math.abs(s.zurueck.gain - rate * filter * 3 * 3600) < 20, `+${s.zurueck?.gain} mg`);
  await knopf('Weiter').click();
  const vorher = await sieh();
  s = await warte((s) => s.glas > vorher.glas + 0.5);
  pruefe('Das Staubglas füllt sich beim Zuschauen', s.glas > vorher.glas + 0.5 && (await knopf('Reinschauen').isVisible()));
  await knopf('Zum nächsten PC').click();
  s = await warte((s) => s.vorn !== vorher.vorn);
  pruefe('Nach dem fertigen PC geht es beim nächsten weiter', s.vorn !== vorher.vorn && (await knopf('Losputzen').isVisible()));
};

try {
  if (art === 'werkstatt' || art === 'seite') await { werkstatt, seite }[art]();
  else {
    if (art !== 'finale') await bis((s) => s.t > 1.6);
    await { pc, touch, ausbau, stand, finale }[art](await lies());
  }
  pruefe('Keine Fehler in der Konsole', fehler.length === 0, fehler.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}
process.exitCode = schlecht ? 1 : 0;
