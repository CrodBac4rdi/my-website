import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

// Playwright ist in der Cloud-Umgebung global installiert, nicht im Projekt
const load = createRequire(import.meta.url);
const { chromium, devices } = load('playwright');

/** Angaben hinter dem Skriptnamen: feste Plätze zuerst, dann --name wert */
export function angaben(options) {
  return parseArgs({ allowPositionals: true, options });
}

/** Software-Grafik: langsam (etwa 1–4 Bilder pro Sekunde), zeichnet aber dieselben Shader. */
export function starte() {
  return chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
}

export async function oeffne(browser, url, { geraet, groesse = geraet ? undefined : '1280x720', dpr, ruhig } = {}) {
  const [width, height] = (groesse ?? '').split('x').map(Number);
  const context = await browser.newContext({
    ...(geraet && devices[geraet]),
    ...(groesse && { viewport: { width, height } }),
    ...(dpr && { deviceScaleFactor: Number(dpr) }),
    ...(ruhig && { reducedMotion: 'reduce' }),
  });
  const page = await context.newPage();
  const fehler = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  page.on('console', (m) => {
    // Netzfehler, fehlende Schlüssel der Website und Analyse-Skripte, die es nur auf Vercel gibt, gehören nicht zum Spiel
    if (m.type() === 'error' && !/Failed to load resource|vercel|TMDB_API_KEY/i.test(m.text())) fehler.push(m.text().slice(0, 400));
  });
  await page.route(/vercel-scripts|supabase|tmdb/, (r) => r.abort());
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  // Bricht das Spiel beim Aufbau ab, soll das sofort auffallen
  for (let i = 0; !(await page.evaluate(() => !!window.__staubkorn?.ready)); i++) {
    if (fehler.length || i > 240) throw new Error(`Spiel startet nicht: ${fehler.join('\n') || 'keine Antwort'}`);
    await page.waitForTimeout(250);
  }
  await page.addScriptTag({ path: fileURLToPath(new URL('seite.js', import.meta.url)) });
  return { context, page, fehler };
}
