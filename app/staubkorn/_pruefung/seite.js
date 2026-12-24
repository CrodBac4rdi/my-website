/**
 * Helfer für Prüfskripte. Laufen in der Spielseite mit `?test`: Dort steht das Spiel
 * unter window.__staubkorn und rechnet nur auf Zuruf.
 */
(() => {
  const spiel = () => window.__staubkorn;

  const info = () => {
    const g = spiel(), r = (v) => +v.toFixed(2);
    return { ...g.stats, ort: g.robot.pos.toArray().map(r), duese: g.robot.nozzle.toArray().map(r), zeit: r(g.time), laeuft: [...g.done] };
  };

  /** Spielzeit vorspulen, ohne zu zeichnen. `proBild(t)` läuft vor jedem Schritt. */
  const lauf = (sek, proBild) => {
    const g = spiel(), n = Math.round(sek * 60);
    for (let i = 0; i < n; i++) {
      proBild?.(i / 60);
      g.step(1 / 60);
    }
    return info();
  };

  /** Maus auf einen Punkt der Platine stellen (Angaben in cm). */
  const ziel = (x, z) => {
    const g = spiel(), v = g.robot.pos.clone().set(x, g.stage.content.field.at(x, z), z).project(g.stage.camera);
    g.input.cursor = { x: v.x, y: v.y };
  };

  const saugen = (an) => {
    spiel().input.suckHeld = an;
  };

  /** Ein Bild in Fenstergröße zeichnen. */
  const zeig = () => {
    const g = spiel();
    g.fit();
    g.draw();
    return info();
  };

  /** Staub überall auf einen Rest setzen (0.1 = 10 % bleiben liegen). */
  const putz = (rest = 0) => {
    const d = spiel().stage.dust;
    for (let k = 0; k < d.mass.length; k++) {
      d.mass[k] = d.mass[k] * rest < 0.012 ? 0 : d.mass[k] * rest;
      d.write(k);
    }
    d.dirty = [0, 0, d.nx - 1, d.nz - 1];
    d.recount();
  };

  /**
   * Automatischer Spieler: sucht den nächsten schmutzigen Fleck, fährt per Wegsuche hin,
   * saugt ihn weg und bringt volle Tanks zum Depot. `steuern(dt)` vor jedem Schritt
   * aufrufen, `false` heißt: nichts mehr zu tun.
   */
  const pilot = () => {
    const g = spiel(), { dust, content } = g.stage, f = dust.field, r = f.rect;
    const RADIUS = 0.45, C = 0.12;
    const W = Math.ceil((r.x1 - r.x0) / C), H = Math.ceil((r.z1 - r.z0) / C);
    const cx = (i) => r.x0 + (i + 0.5) * C, cz = (j) => r.z0 + (j + 0.5) * C;
    const frei = Array.from({ length: W * H }, (_, k) => g.map.clearance(cx(k % W), cz(Math.floor(k / W))) >= RADIUS);
    // Schritte jeder Zelle bis zum Ziel (Breitensuche)
    const karte = (istZiel) => {
      const weg = new Int32Array(W * H).fill(-1), offen = [];
      for (let k = 0; k < frei.length; k++)
        if (frei[k] && istZiel(cx(k % W), cz(Math.floor(k / W)))) {
          weg[k] = 0;
          offen.push(k);
        }
      for (let a = 0; a < offen.length; a++) {
        const k = offen[a], i = k % W, j = Math.floor(k / W);
        for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const n = (j + y) * W + i + x;
          if (i + x < 0 || i + x >= W || j + y < 0 || j + y >= H || !frei[n] || weg[n] >= 0) continue;
          weg[n] = weg[k] + 1;
          offen.push(n);
        }
      }
      return weg;
    };
    const nah = (x, z, d) => (a, b) => Math.hypot(a - x, b - z) < d;
    const { start } = content;
    const heim = karte(nah(start.x, start.z, 0.3));
    const aufgegeben = new Set(), stand = { fuhren: 0, unerreicht: [] };
    const naechster = () => {
      const n = g.robot.nozzle, p = g.robot.pos;
      let best = null, kosten = Infinity;
      for (let j = 2; j < f.nz; j += 7)
        for (let i = 2; i < f.nx; i += 7) {
          const k = j * f.nx + i;
          if (!dust.reachable[k] || dust.mass[k] <= 0.13 || aufgegeben.has(k)) continue;
          const x = r.x0 + (i + 0.5) * f.cell, z = r.z0 + (j + 0.5) * f.cell;
          const c = Math.hypot(x - n.x, z - n.z) + 0.25 * Math.hypot(x - p.x, z - p.z);
          if (c < kosten) {
            kosten = c;
            best = { k, x, z };
          }
        }
      return best;
    };

    let aim = null, fahrt = [0, 0], fleck = null, weg = heim, zumDepot = false, dran = 0, uhr = 0;
    g.pick = () => aim;
    g.input.cursor = { x: 0, y: 0 };
    g.input.drive = () => {
      const c = Math.cos(g.rig.yaw), s = Math.sin(g.rig.yaw);
      return { x: fahrt[0] * c - fahrt[1] * s, y: -fahrt[0] * s - fahrt[1] * c };
    };
    const steuern = (dt) => {
      const p = g.robot.pos;
      uhr += dt;
      if (!zumDepot && g.tank >= 259) {
        zumDepot = true;
        weg = karte(nah(start.x - 0.25, start.z, 0.45));
        stand.fuhren++;
      } else if (zumDepot && g.tank <= 0) {
        zumDepot = false;
        fleck = null;
      }
      if (!zumDepot) {
        dran += dt;
        if (fleck && dran > 4) {
          aufgegeben.add(fleck.k);
          stand.unerreicht.push([+fleck.x.toFixed(1), +fleck.z.toFixed(1)]);
          fleck = null;
        }
        if (!fleck || dust.mass[fleck.k] < 0.08) {
          fleck = naechster();
          dran = 0;
          if (!fleck) return false;
          let d = Infinity;
          for (let k = 0; k < heim.length; k++) if (heim[k] >= 0) d = Math.min(d, Math.hypot(cx(k % W) - fleck.x, cz(Math.floor(k / W)) - fleck.z));
          const { x, z } = fleck, weit = Math.max(1.4, d + 0.12);
          weg = karte((a, b) => Math.hypot(a - x, b - z) < weit && Math.hypot(a - x, b - z) > 0.9);
        }
      }
      aim = zumDepot ? null : { x: fleck.x + 0.12 * Math.sin(uhr * 15), z: fleck.z + 0.12 * Math.cos(uhr * 15) };
      saugen(!zumDepot);
      // zur Nachbarzelle mit dem kürzesten Restweg
      const ci = Math.min(W - 1, Math.max(0, Math.floor((p.x - r.x0) / C))), cj = Math.min(H - 1, Math.max(0, Math.floor((p.z - r.z0) / C)));
      let best = weg[cj * W + ci] < 0 ? Infinity : weg[cj * W + ci], richtung = null;
      if (best > 0)
        for (let y = Math.max(0, cj - 3); y <= Math.min(H - 1, cj + 3); y++)
          for (let x = Math.max(0, ci - 3); x <= Math.min(W - 1, ci + 3); x++) {
            const v = weg[y * W + x];
            if (v < 0 || v >= best) continue;
            best = v;
            richtung = [cx(x) - p.x, cz(y) - p.z];
          }
      const l = richtung ? Math.hypot(...richtung) || 1 : 1;
      fahrt = richtung ? [richtung[0] / l, richtung[1] / l] : [0, 0];
      return true;
    };
    /** Steuerung wieder an Maus, Tasten und Finger übergeben */
    const stopp = () => {
      saugen(false);
      delete g.pick;
      delete g.input.drive;
      g.input.cursor = null;
    };
    return { steuern, stopp, stand };
  };

  /**
   * Lässt den Piloten ohne Bilder durchspielen. `unerreicht` nennt Stellen, an denen er
   * scheitert; die kann meist auch ein Mensch nicht säubern.
   */
  const automatik = (maxSek = 480) => {
    const g = spiel(), { dust, bunnies } = g.stage, p = pilot(), t0 = g.time, verlauf = [];
    for (let n = 0; n < maxSek * 30 && !g.hud.state.done && p.steuern(1 / 30); n++) {
      g.step(1 / 30);
      if (n % 600 === 0) verlauf.push(`${Math.round(g.time - t0)} s: ${(dust.cleaned * 100).toFixed(0)} %`);
    }
    p.stopp();
    return {
      sekunden: Math.round(g.time - t0), sauber: +(dust.cleaned * 100).toFixed(1), fertig: g.hud.state.done, depot: Math.round(g.bank), tank: Math.round(g.tank),
      laeuft: [...g.done], wollmaeuse: bunnies.list.filter((b) => b.alive).length, verlauf, ...p.stand,
    };
  };

  /**
   * Legt eine Karte des Bereichs über das Bild: blau = befahrbar, grün = nur mit dem Arm
   * erreichbar, rot = bleibt staubig, grau = Oberseiten von Bauteilen. Gitter in cm.
   */
  const karte = () => {
    const g = spiel(), { dust, content } = g.stage, f = dust.field, { rect: r, cell } = f, S = 4;
    const c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = f.nx * S;
    c.height = f.nz * S;
    const fahrbar = g.map.roam(content.start.x, content.start.z, 0.46);
    let offen = 0, alles = 0;
    for (let k = 0; k < f.h.length; k++) {
      const h = f.h[k], hell = Math.min(255, 60 + h * 110), da = dust.reachable[k];
      alles += dust.initial[k];
      if (!da) offen += dust.initial[k];
      const farbe = !da ? [190, 50 + h * 20, 50 + h * 20] : h >= 0.13 ? [hell, hell, hell] : fahrbar[k] ? [60, 120, 230] : [70, 170, 90];
      x.fillStyle = `rgb(${farbe.map(Math.round)})`;
      x.fillRect((k % f.nx) * S, Math.floor(k / f.nx) * S, S, S);
    }
    x.font = '22px sans-serif';
    x.strokeStyle = 'rgba(255,255,255,0.2)';
    x.fillStyle = '#fff';
    x.beginPath();
    for (let u = Math.ceil(r.x0); u < r.x1; u++) {
      const a = ((u - r.x0) / cell) * S;
      x.moveTo(a, 0);
      x.lineTo(a, c.height);
      x.fillText(u, a - 6, 20);
    }
    for (let v = Math.ceil(r.z0); v < r.z1; v++) {
      const a = ((v - r.z0) / cell) * S;
      x.moveTo(0, a);
      x.lineTo(c.width, a);
      x.fillText(v, 4, a + 8);
    }
    x.stroke();
    c.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;object-fit:contain;background:#000;z-index:9999';
    document.body.append(c);
    return { bleibtStaubig: +(offen / alles).toFixed(3) };
  };

  window.pruef = { info, lauf, ziel, saugen, zeig, putz, pilot, automatik, karte };
})();
