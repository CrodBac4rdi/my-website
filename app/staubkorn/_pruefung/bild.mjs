/**
 * Ein Bild aus dem Spiel, vorher beliebiges JavaScript in der Seite:
 *   node app/staubkorn/_pruefung/bild.mjs start.png "pruef.lauf(3); pruef.zeig()"
 *   node app/staubkorn/_pruefung/bild.mjs - "pruef.automatik()" --q low        (nur Ergebnis)
 *   ... --pc glas-tower|…|bank (bank = Werkstatt)  --q high|mid|low|ultra  --groesse 1600x900  --dpr 2  --geraet "iPhone 15 Pro"  --url http://localhost:3000
 */
import { angaben, oeffne, starte } from './browser.mjs';

const { values: o, positionals: [ziel, code = 'pruef.lauf(3); pruef.zeig()'] } = angaben({
  url: { type: 'string', default: 'http://localhost:3000' }, q: { type: 'string', default: 'high' },
  groesse: { type: 'string' }, dpr: { type: 'string' }, geraet: { type: 'string' }, pc: { type: 'string', default: 'glas-tower' },
});
const browser = await starte();
try {
  const { page, fehler } = await oeffne(browser, `${o.url}/staubkorn?test&q=${o.q}&pc=${o.pc}`, o);
  const ergebnis = await page.evaluate(code);
  if (ziel && ziel !== '-') {
    // Einblendungen der Oberfläche auslaufen lassen
    await page.evaluate(() => new Promise((fertig) => {
      let n = 0;
      const bild = () => (++n > 45 ? fertig() : requestAnimationFrame(bild));
      bild();
    }));
    await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished.catch(() => {}))));
    await page.screenshot({ path: ziel });
  }
  console.log(JSON.stringify({ ergebnis, fehler }, null, 1));
} finally {
  await browser.close();
}
