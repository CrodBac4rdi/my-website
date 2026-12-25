/**
 * Clip aus dem Spiel, Bild für Bild gerechnet (braucht ffmpeg):
 *   node app/staubkorn/_pruefung/film.mjs clip.mp4 "pruef.lauf(2)" "pruef.ziel(Math.sin(t) * 2, 2); pruef.saugen(true)" --sek 5
 * Zweite Angabe: einmal vorab. Dritte: vor jedem Bild, `t` sind die Sekunden seit Beginn.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { angaben, oeffne, starte } from './browser.mjs';

const { values: o, positionals: [ziel, vorab = 'pruef.lauf(3)', proBild = ''] } = angaben({
  url: { type: 'string', default: 'http://localhost:3000' }, q: { type: 'string', default: 'high' }, sek: { type: 'string', default: '4' }, fps: { type: 'string', default: '30' },
  groesse: { type: 'string' }, geraet: { type: 'string' }, dpr: { type: 'string' }, pc: { type: 'string', default: 'glas-tower' },
});
const fps = Number(o.fps), bilder = Math.round(Number(o.sek) * fps);
const browser = await starte();
const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-', '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', ziel], { stdio: ['pipe', 'inherit', 'inherit'] });
try {
  const { page, fehler } = await oeffne(browser, `${o.url}/staubkorn?test&q=${o.q}&pc=${o.pc}`, o);
  await page.evaluate(vorab);
  await page.evaluate(`window.vorBild = (t) => { ${proBild} }`);
  for (let i = 0; i < bilder; i++) {
    await page.evaluate(([t, schritte]) => {
      for (let k = 0; k < schritte; k++) {
        window.vorBild(t + k / 60);
        window.__staubkorn.step(1 / 60);
      }
      window.pruef.zeig();
    }, [i / fps, Math.round(60 / fps)]);
    if (!ffmpeg.stdin.write(await page.screenshot({ type: 'jpeg', quality: 95 }))) await once(ffmpeg.stdin, 'drain');
  }
  ffmpeg.stdin.end();
  await once(ffmpeg, 'close');
  console.log(JSON.stringify({ bilder, fehler }));
} finally {
  await browser.close();
}
