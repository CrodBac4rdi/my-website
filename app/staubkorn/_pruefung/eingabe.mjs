/**
 * Echte Eingaben wie von einem Menschen, das Spiel läuft dabei normal:
 *   node app/staubkorn/_pruefung/eingabe.mjs pc
 *   node app/staubkorn/_pruefung/eingabe.mjs touch --url http://localhost:3100
 *   node app/staubkorn/_pruefung/eingabe.mjs finale          # Zusatz --ruhig: reduzierte Bewegung
 *   node app/staubkorn/_pruefung/eingabe.mjs seite           # steht das Spiel ohne die Website da?
 * Alle dürfen gleichzeitig laufen. Rückgabewert 1, sobald etwas fehlschlägt.
 */
import { angaben, oeffne, starte } from './browser.mjs';

const { values: o, positionals: [art = 'pc'] } = angaben({ url: { type: 'string', default: 'http://localhost:3000' }, ruhig: { type: 'boolean', default: false } });
const browser = await starte();
let schlecht = 0;
const pruefe = (name, gut, wert = '') => {
  if (!gut) schlecht++;
  console.log(`${gut ? 'OK  ' : 'FEHL'} ${name} ${wert}`);
};

const { page, context, fehler } = await oeffne(browser, `${o.url}/staubkorn?debug&q=low`, art === 'touch' ? { geraet: 'iPhone 13', groesse: '320x480', dpr: 1 } : { groesse: '480x270', ruhig: o.ruhig });
const lies = () =>
  page.evaluate(() => {
    const g = window.__staubkorn;
    return { x: g.robot.pos.x, z: g.robot.pos.z, dx: g.robot.nozzle.x, dz: g.robot.nozzle.z, yaw: g.rig.yaw, zoom: g.rig.zoom, tank: g.tank, sog: g.robot.suction, t: g.time, tipps: g.hud.state.hints, naht: g.stage.shared.uWipe.value, weit: g.rig.wide, fertig: g.hud.state.done, sauber: g.stage.dust.cleaned };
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
  pruefe('Zurück-Link', (await page.getByRole('link', { name: /Spiel verlassen/ }).getAttribute('href')) === '/');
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

const finale = async () => {
  const { mouse, keyboard } = page;
  let s = await lies();
  pruefe(o.ruhig ? 'Einstieg ohne Kamerafahrt' : 'Einstieg beginnt in der Totale', o.ruhig ? s.weit === 0 : s.weit > 0, s.weit.toFixed(2));
  // im Zeitraffer durchspielen, am Ende drückt noch jemand auf Fahren und Saugen
  await page.evaluate(() => {
    const g = window.__staubkorn;
    window.pruef.automatik(600);
    g.input.drive = () => ({ x: 0, y: 0.3 });
    for (let i = 0; i < 170; i++) {
      g.input.onAction('suck');
      g.step(1 / 60);
    }
    delete g.input.drive;
  });
  await page.waitForTimeout(300);
  s = await lies();
  const neu = page.getByRole('button', { name: 'Neu verstauben' });
  pruefe('Finale lässt sich nicht aus Versehen abbrechen', s.weit === 1 && (await neu.count()) === 0);
  await page.evaluate(() => {
    for (let i = 0; i < 230; i++) window.__staubkorn.step(1 / 60);
  });
  s = await bis((s) => s.weit === 1);
  pruefe('Finale zeigt die ganze Platine', s.fertig && s.weit === 1 && s.sauber > 0.99, `${(s.sauber * 100).toFixed(1)} % sauber`);
  await keyboard.down('KeyW');
  s = await bis((s) => s.weit === 0);
  await keyboard.up('KeyW');
  pruefe('Fahren holt die Kamera zurück', s.weit === 0);
  await page.getByRole('button', { name: 'Vorher zeigen' }).click();
  s = await bis((s) => s.weit === 1);
  pruefe('Vergleich zeigt die ganze Platine', s.weit === 1);
  await mouse.move(330, 133);
  await page.waitForTimeout(2000);
  const rechts = await lies();
  await mouse.move(150, 133);
  await mouse.down();
  await mouse.up();
  s = await bis((s) => s.naht < rechts.naht - 2);
  pruefe('Naht folgt der Maus, auch nach einem Klick', s.naht < rechts.naht - 2 && s.weit === 1, `${rechts.naht.toFixed(2)} → ${s.naht.toFixed(2)}`);
  await page.getByRole('button', { name: 'Nachher zeigen' }).click();
  await neu.click();
  await page.waitForFunction(() => window.__staubkorn?.ready && !window.__staubkorn.hud.state.done, null, { timeout: 60_000 });
  s = await lies();
  pruefe('Neu verstauben beginnt von vorn', s.sauber < 0.01 && s.tank === 0);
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

try {
  if (art !== 'finale') await bis((s) => s.t > 1.6);
  await { pc, touch, finale, seite }[art](await lies());
  pruefe('Keine Fehler in der Konsole', fehler.length === 0, fehler.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}
process.exitCode = schlecht ? 1 : 0;
