/**
 * Helfer für Prüfskripte. Laufen in der Spielseite mit `?test`: Dort steht das Spiel
 * unter window.__staubkorn und rechnet nur auf Zuruf.
 */
(() => {
  const spiel = () => window.__staubkorn;

  const info = () => {
    const g = spiel(), r = (v) => +v.toFixed(2);
    if (!g.session) return { ...g.stats, zeit: r(g.time), vorn: g.view.state.index };
    return { ...g.stats, ort: g.robot.pos.toArray().map(r), duese: g.robot.nozzle.toArray().map(r), zeit: r(g.time), laeuft: [...g.play.machines.on] };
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

  /** Maus auf einen Punkt der Karte stellen (Angaben in cm). */
  const ziel = (x, z) => {
    const g = spiel(), { field, levels } = g.stage.content;
    const v = levels.toWorld(g.robot.pos.clone().set(x, field.at(x, z), z)).project(g.stage.camera);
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

  /** Roboter umsetzen, Kamera gleich mit. `dreh` = Blickrichtung der Kamera */
  const setz = (x, z, yaw = 0, dreh = 0.3) => {
    const g = spiel(), { field, levels } = g.stage.content, l = levels.at(z);
    g.robot.place(x, z, yaw, field.at(x, z));
    g.robot.lift.set(0, l.y, l.z);
    g.rig.overview(false, 0);
    g.rig.yaw = dreh;
    g.rig.snap({ x, y: field.at(x, z) + l.y, z: z + l.z }, l);
    g.session.intro = 9;
  };

  /** Staub auf einen Rest setzen (0.1 = 10 % bleiben liegen), überall oder nur in einem Bereich. */
  const putz = (rest = 0, zone = 0) => {
    const d = spiel().stage.dust;
    for (let k = 0; k < d.mass.length; k++) {
      if (zone && d.field.zone[k] !== zone) continue;
      d.mass[k] = d.mass[k] * rest < 0.012 ? 0 : d.mass[k] * rest;
      d.write(k);
    }
    d.dirty.push([0, 0, d.nx - 1, d.nz - 1]);
    d.recount();
    spiel().stage.strands.clear((x, z) => d.massAt(x, z) < d.initialAt(x, z) * 0.5, 0);
  };

  /** Guthaben setzen und bis zur gewünschten Stufe kaufen: kauf({ suction: 2, air: 1 }) */
  const kauf = (stufen, guthaben = 0) => {
    const p = spiel().play;
    for (const [id, n] of Object.entries(stufen))
      while (p.eco.level[id] < n) {
        p.eco.bank = 1e6;
        if (!p.buy(id)) break;
      }
    p.eco.bank = guthaben;
  };

  /**
   * Automatischer Spieler: folgt den Aufträgen, kauft Empfehlungen, kümmert sich um Störungen und bringt volle
   * Tanks zum Depot. `steuern(dt)` vor jedem Schritt aufrufen.
   */
  const pilot = () => {
    const g = spiel(), p = g.play, { dust, content } = g.stage, f = dust.field, { ropes, eco } = p;
    const nav = new p.nav.constructor(p.map, 0.46, [content.start, ...content.anchors.flatMap((a) => [a.a, a.b])], content.levels);
    const zu = (x, z) => g.robot.blockers.some((b) => Math.hypot(b.x - x, b.z - z) < b.r * 0.86 + 0.45);
    const aufgegeben = new Set(), stand = { fuhren: 0, unerreicht: [] };
    let aim = null, fahrt = [0, 0], fleck = null, weg = [], dran = 0, uhr = 0, plan = '', denk = 0, sog = false, kaufIn = 2, klemmt = 0;
    g.session.pick = () => aim;
    g.input.cursor = { x: 0, y: 0 };
    g.input.drive = () => {
      const c = Math.cos(g.rig.heading), s = Math.sin(g.rig.heading);
      return { x: fahrt[0] * c - fahrt[1] * s, y: -fahrt[0] * s - fahrt[1] * c };
    };
    /** Kommt der Arm von hier aus auf diese Höhe? Von oben hinab reicht er nicht weit */
    const passt = (x, z, hoch) => {
      const d = hoch - f.at(x, z);
      return d < 1.4 && d > -0.75;
    };
    /** Weg zu einer Stelle; `von`, `bis`: gewünschter Abstand dazu, `hoch`: Höhe, auf der dort gesaugt wird */
    const hin = (x, z, von, bis, hoch = null) => {
      nav.flood(g.robot.pos.x, g.robot.pos.z, zu);
      let best = -1, kosten = Infinity;
      for (let k = 0; k < nav.dist.length; k++) {
        if (nav.dist[k] < 0) continue;
        const d = Math.hypot(nav.x(k) - x, nav.z(k) - z);
        if (d > bis || d < von || (hoch !== null && !passt(nav.x(k), nav.z(k), hoch))) continue;
        const c = nav.cm(k) + 1.5 * Math.abs(d - (von + bis) / 2);
        if (c < kosten) {
          kosten = c;
          best = k;
        }
      }
      weg = best < 0 ? [] : nav.path(best);
      return best >= 0;
    };
    const hier = () => nav.areaAt(g.robot.pos.x, g.robot.pos.z);
    /** Gibt es in Armreichweite eine Stelle, zu der ein Weg führt? */
    const standplatz = (x, z, hoch) => {
      for (const d of [0.8, 1.2, 1.55, 1.8])
        for (let i = 0; i < 12; i++) {
          const a = Math.floor((x + Math.cos(i * 0.524) * d - f.rect.x0) / 0.24), b = Math.floor((z + Math.sin(i * 0.524) * d - f.rect.z0) / 0.24);
          const n = b * nav.w + a;
          if (a >= 0 && b >= 0 && a < nav.w && b < nav.h && nav.dist[n] >= 0 && passt(nav.x(n), nav.z(n), hoch)) return true;
        }
      return false;
    };
    /** Schmutziger Fleck, der `wo` erfüllt: nah und viel */
    const suche = (wo) => {
      const n = g.robot.nozzle, q = g.robot.pos, r = f.rect;
      nav.flood(q.x, q.z, zu);
      let best = null, kosten = Infinity;
      for (let j = 2; j < f.nz; j += 7)
        for (let i = 2; i < f.nx; i += 7) {
          const k = j * f.nx + i;
          if (!dust.reachable[k] || dust.mass[k] <= 0.13 || aufgegeben.has(k)) continue;
          const x = r.x0 + (i + 0.5) * f.cell, z = r.z0 + (j + 0.5) * f.cell;
          // Was unter den eigenen Rädern liegt, kommt dran, wenn er weitergefahren ist
          if (!wo(x, z, k) || Math.hypot(x - q.x, z - q.z) < 0.6) continue;
          const c = Math.hypot(x - n.x, z - n.z) + 0.25 * Math.hypot(x - q.x, z - q.z) - 0.8 * dust.mass[k];
          if (c >= kosten) continue;
          // Wohin kein Weg führt, braucht er nicht zu wollen
          if ((Math.hypot(x - q.x, z - q.z) > 1.6 || !passt(q.x, q.z, f.h[k])) && !standplatz(x, z, f.h[k])) continue;
          kosten = c;
          best = { k, x, z };
        }
      return best;
    };
    const wechsle = (neu) => {
      if (plan === neu) return;
      plan = neu;
      weg = [];
      fleck = null;
      dran = 0;
    };
    /** Zu einer Stelle fahren, notfalls übers Seil. true = da */
    const reise = (x, z, nah, fernst = nah) => {
      const hop = ropes.toward(p.nav.areaAt(g.robot.pos.x, g.robot.pos.z), p.nav.areaAt(x, z), true);
      if (hop) {
        const a = hop.up ? hop.anchor.a : hop.anchor.b;
        if (Math.hypot(a.x - g.robot.pos.x, a.z - g.robot.pos.z) < 0.9) {
          if (eco.level.hook) p.climb();
          return false;
        }
        x = a.x;
        z = a.z;
        fernst = 0.7;
      }
      if (Math.hypot(x - g.robot.pos.x, z - g.robot.pos.z) <= fernst && !hop) return true;
      if (!weg.length && denk <= 0) {
        denk = 0.4;
        hin(x, z, 0, fernst * 0.8);
      }
      return false;
    };
    const putzen = (dt, wo) => {
      // Unterwegs läuft die Uhr kaum: Der Weg kann lang sein
      dran += weg.length ? dt * 0.15 : dt;
      if (fleck && dran > 4) {
        aufgegeben.add(fleck.k);
        stand.unerreicht.push([+fleck.x.toFixed(1), +fleck.z.toFixed(1)]);
        fleck = null;
      }
      if (!fleck || dust.mass[fleck.k] < 0.08) {
        fleck = suche(wo);
        dran = 0;
        if (!fleck) return false;
        weg = [];
        const { x, z } = g.robot.pos, hoch = f.h[fleck.k];
        if ((Math.hypot(fleck.x - x, fleck.z - z) > 1.45 || !passt(x, z, hoch)) && !hin(fleck.x, fleck.z, 0.75, 1.5, hoch)) hin(fleck.x, fleck.z, 1.4, 1.95, hoch);
      }
      sog = true;
      const R = eco.radius * 0.3;
      aim = { x: fleck.x + R * Math.sin(uhr * 15), z: fleck.z + R * Math.cos(uhr * 15) };
      return true;
    };
    const steuern = (dt) => {
      const q = g.robot.pos, t = p.troubles.now, ziel = p.goal;
      uhr += dt;
      denk -= dt;
      sog = false;
      aim = null;
      fahrt = [0, 0];
      kaufIn -= dt;
      if (kaufIn <= 0 && eco.offer) {
        p.buy(eco.offer);
        kaufIn = 2.5;
      }
      if (p.ride) {
        weg = [];
        fleck = null;
        return true;
      }
      const inZone = (z) => (x, y, k) => f.zone[k] === z;
      let los = true;
      if (eco.full || (plan === 'depot' && eco.tank > 1)) {
        if (plan !== 'depot') stand.fuhren++;
        wechsle('depot');
        const { dock } = content;
        reise(dock.x - Math.sin(dock.yaw) * 0.4, dock.z - Math.cos(dock.yaw) * 0.4, 0.5);
      } else if (t && t.phase !== 'warnt') {
        wechsle('alarm');
        // Auf derselben Etage findet er selbst eine Stelle, von der aus der Arm reicht
        const da = p.nav.areaAt(q.x, q.z) === p.nav.areaAt(t.x, t.z);
        const nass = t.kind === 'leak' && da && p.troubles.puddle.wettest(q.x, q.z);
        if (nass) {
          // Pfütze: dahin, wo das meiste Wasser steht
          if (Math.hypot(nass.x - q.x, nass.z - q.z) > 1.5) reise(nass.x, nass.z, 1.4);
          else weg = [];
          sog = true;
          aim = nass;
        } else if (da || reise(t.x, t.z, t.r + 0.9)) {
          if (t.kind === 'heat' && eco.level.air && p.air.wait <= 0 && Math.hypot(t.x - q.x, t.z - q.z) < 2.4) p.blow();
          los = putzen(dt, (x, z) => Math.hypot(x - t.x, z - t.z) < t.r);
        }
      } else if (ziel?.id === 'depot') {
        wechsle('depot');
        const { dock } = content;
        reise(dock.x - Math.sin(dock.yaw) * 0.4, dock.z - Math.cos(dock.yaw) * 0.4, 0.5);
      } else if (ziel?.id.endsWith('-seil')) {
        wechsle('seil');
        if (reise(ziel.at.x, ziel.at.z, 0.7)) p.climb();
      } else {
        const m = p.machines.list.find((o) => o.id === ziel?.id);
        if (m && 'air' in m.by) {
          wechsle('luft');
          if (reise(m.at.x, m.at.z, 1.4) && p.air.wait <= 0) p.blow();
        } else if (m) {
          wechsle(m.id);
          const wo = 'region' in m.by ? (x, z, k) => f.region[k] === m.by.region : inZone(m.by.zone);
          if (!putzen(dt, wo)) los = putzen(dt, () => true);
        } else if (ziel?.id.startsWith('rest-')) {
          wechsle(ziel.id);
          const zone = +ziel.id.slice(5);
          if (!putzen(dt, inZone(zone))) los = putzen(dt, () => true);
        } else {
          wechsle('frei');
          los = putzen(dt, () => true);
        }
      }
      if (sog && eco.level.air && p.air.wait <= 0 && fleck && dust.mass[fleck.k] > 0.4 && Math.hypot(fleck.x - q.x, fleck.z - q.z) < 1.5) p.blow();
      saugen(sog);
      while (weg.length && Math.hypot(weg[0].x - q.x, weg[0].z - q.z) < 0.28) weg.shift();
      if (weg.length) {
        const dx = weg[0].x - q.x, dz = weg[0].z - q.z, l = Math.hypot(dx, dz) || 1;
        fahrt = [dx / l, dz / l];
        // festgefahren: neu planen
        klemmt = Math.abs(g.robot.speed) < 0.4 ? klemmt + dt : 0;
        if (klemmt > 1) {
          weg = [];
          dran += 2;
          klemmt = 0;
        }
      }
      return los || !!t || !!p.ride || hier() > 1;
    };
    /** Steuerung wieder an Maus, Tasten und Finger übergeben */
    const stopp = () => {
      saugen(false);
      delete g.session.pick;
      delete g.input.drive;
      g.input.cursor = null;
    };
    return { steuern, stopp, stand };
  };

  /**
   * Spielt ohne Bilder durch und schreibt mit. `unerreicht` nennt Stellen, an denen er scheitert; die kann meist
   * auch ein Mensch nicht säubern. `bis(g)` beendet früher.
   */
  const automatik = (maxSek = 1500, { bis = (g) => g.play.finished, takt = 30 } = {}) => {
    const g = spiel(), p = g.play, { dust, bunnies } = g.stage, a = pilot(), t0 = g.time, buch = [], verlauf = [], uhr = () => `${Math.floor((g.time - t0) / 60)}:${String(Math.floor((g.time - t0) % 60)).padStart(2, '0')}`;
    const { toast } = g.hud, kaufe = p.buy;
    g.hud.toast = (text, gain) => buch.push(`${uhr()} ${text}${gain ? ` +${Math.round(gain)}` : ''}`);
    p.buy = (id) => {
      const ok = kaufe.call(p, id);
      if (ok) buch.push(`${uhr()} KAUF ${id} ${p.eco.level[id]}`);
      return ok;
    };
    let auftrag = '';
    for (let n = 0; n < maxSek * takt && !bis(g); n++) {
      a.steuern(1 / takt);
      g.step(1 / takt);
      if (p.goal && p.goal.id !== auftrag) {
        auftrag = p.goal.id;
        buch.push(`${uhr()} > ${p.goal.text}`);
      }
      if (n % (60 * takt) === 0) verlauf.push(`${uhr()} ${(dust.cleaned * 100).toFixed(0)} % · ${Math.round(p.eco.earned)} mg · ${p.rate.toFixed(2)}/s`);
    }
    a.stopp();
    g.hud.toast = toast;
    delete p.buy;
    return { sekunden: Math.round(g.time - t0), sauber: +(dust.cleaned * 100).toFixed(1), fertig: p.finished, verdient: Math.round(p.eco.earned), stufen: { ...p.eco.level }, wollmaeuse: bunnies.list.filter((b) => b.alive).length, verlauf, buch, ...a.stand };
  };

  /** Löst jedes Ereignis an jeder vorgesehenen Stelle aus: Kommt man hin, wird man fertig? Meldet Sekunden oder das Scheitern. */
  const stoerungen = () => {
    const g = spiel(), p = g.play, { content, bunnies } = g.stage, alle = { ...content.trouble }, liste = [];
    kauf({ suction: 1, tank: 4, hook: 1 });
    p.loop?.settle(() => true);
    putz(0.15);
    for (const b of bunnies.list) if (b.stuck) b.alive = false;
    const a = pilot(), oben = (z) => content.levels.at(z).id;
    for (const art of Object.keys(alle))
      for (const s of alle[art]) {
        const start = [content.start, ...content.anchors.map((o) => o.b)].find((o) => oben(o.z) === oben(s.z));
        setz(start.x, start.z);
        content.trouble = { short: [], heat: [], fall: [], leak: [], [art]: [s] };
        p.troubles.now = null;
        p.troubles.begin(art, () => true, { x: 1e3, z: 1e3 });
        const t0 = g.time, t = p.troubles.now;
        while (p.troubles.now && g.time - t0 < 45) {
          a.steuern(1 / 30);
          g.step(1 / 30);
          p.troubles.wait = 1e9;
        }
        liste.push(`${p.troubles.now ? 'FEHL' : 'OK  '} ${art} ${t.name} (${s.x.toFixed(1)}, ${s.z.toFixed(1)}): ${p.troubles.now ? `nur ${Math.round(t.cleaned * 100)} % geschafft` : `${(g.time - t0).toFixed(0)} s`}`);
      }
    content.trouble = alle;
    a.stopp();
    return liste;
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
    const fahrbar = g.play.map.roam([content.start, ...content.anchors.flatMap((a) => [a.a, a.b])], 0.46);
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
    // Außerhalb von <main> blendet die Seite alles aus
    document.querySelector('main').append(c);
    return { bleibtStaubig: +(offen / alles).toFixed(3) };
  };

  window.pruef = { info, lauf, ziel, saugen, zeig, setz, putz, kauf, pilot, automatik, stoerungen, karte };
})();
