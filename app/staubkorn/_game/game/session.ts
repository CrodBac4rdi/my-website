import * as THREE from 'three';
import type { CaseContent, Spot } from '../cases/caseTypes';
import { GRADE } from '../cases/light';
import { BALANCE, UPGRADES, type UpgradeId } from '../config/balance';
import { clamp, clamp01, damp, lerp, smoothstep } from '../core/math';
import type { MiniGeometry } from '../robot/minis';
import type { RobotGeometry } from '../robot/model';
import type { Robot, RobotInput } from '../robot/robot';
import { CameraRig } from './cameraRig';
import { UPGRADE_IDS } from './economy';
import { HudStore, type Marker, type Offer } from './hud';
import type { Input } from './input';
import type { Jar } from './jar';
import { Play } from './play';
import { dustyAgain } from './save';
import { Stage } from './stage';
import type { Studio } from './studio';

const APERTURE = 0.145;
/** Blende in der Totale: Werkstatt und vordere Tischkante verschwimmen */
export const APERTURE_WIDE = 1.15;
/** Abstand zwischen zwei Sicherungen in s */
const SAVE_EVERY = 10;
/** Kurze Abwesenheit meldet eine Zeile, erst eine lange die Tafel (s) */
const AWAY = { line: 60, board: 900 };

/** Was die Runde an einem PC vom Spiel braucht */
export interface SessionHost {
  readonly canvas: HTMLCanvasElement;
  readonly input: Input;
  readonly studio: Studio;
  readonly jar: Jar;
  /** Bildfläche in CSS-Pixeln */
  readonly css: { w: number; h: number };
  readonly touch: boolean;
  /** Reduzierte Bewegung: keine Kamerafahrten */
  readonly calm: boolean;
  /** Zurück zur Werkbank */
  leave(): void;
  /** Diesen PC neu aufbauen. `all`: ganz von vorn, sonst bleibt der Ausbau */
  renew(all: boolean): void;
}

/** Eine Runde an einem PC: Bühne, Spielregeln, Kamera, Anzeige und Spielstand. Die Regeln stehen in play.ts. */
export class Session {
  readonly stage: Stage;
  readonly play: Play;
  readonly robot: Robot;
  readonly rig: CameraRig;
  readonly hud: HudStore;
  aperture = APERTURE;
  /** Bild blendet am Anfang aus dem Schwarzen auf */
  fadeIn = false;
  private time = 0;
  private readonly ray = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly col = new THREE.Color();
  private wipe = { on: false, from: null as { x: number; y: number } | null };
  /** Totale, bis wieder jemand steuert */
  private showcase = false;
  /** Kurzer Blick auf alles, Rest in Sekunden */
  private glance = 0;
  private intro = 0;
  /** Unterwegs zur Werkbank: Der Roboter hört nicht mehr */
  private leaving = false;
  private saveIn = SAVE_EVERY;
  private pub = 0;
  private readonly botW = new THREE.Vector3();
  private readonly nozW = new THREE.Vector3();
  private readonly mark = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();

  constructor(readonly host: SessionHost, readonly content: CaseContent, geo: { robot: RobotGeometry; minis: MiniGeometry }) {
    this.hud = new HudStore(host.touch);
    this.stage = new Stage(host.studio, content);
    this.play = new Play(this.stage, { hud: this.hud, shake: (a) => this.rig.shake(a), glance: (s) => this.look(s), gain: () => host.jar.gain, start: host.jar.start }, geo);
    this.robot = this.play.robot;
    this.rig = new CameraRig(host.studio.camera, content);
    this.rig.yaw = content.yaw;
    this.rig.snap(this.robot.pos, content.levels.list[0]);
    this.rig.still = host.calm;
    if (host.calm) this.intro = 99;
    else {
      // Los geht es mit dem Blick auf alles, was zu tun ist
      this.rig.overview(true, 0);
      this.rig.overview(false, 3);
      this.hud.set({ wide: true });
    }
    this.resume();
  }

  get canvas() {
    return this.host.canvas;
  }

  get input() {
    return this.host.input;
  }

  // ---- Spielstand ------------------------------------------------------------------

  private resume() {
    const d = this.host.jar.pc(this.content.id);
    if (!d) return;
    this.play.load(d);
    const { hints } = this.hud.state;
    this.hud.set({ hints: { drive: hints.drive && !d.hints.includes('drive'), suck: hints.suck && !d.hints.includes('suck'), look: hints.look && !d.hints.includes('look') }, summary: this.play.finished });
    if (!d.finished) this.credit((Date.now() - d.at) / 1000, d.rate);
  }

  /** Dauerertrag für die Zeit, in der niemand an diesem PC war */
  credit(seconds: number, rate = this.play.offlineRate) {
    const time = Math.min(seconds, BALANCE.offline.hours * 3600), gain = Math.floor(time * rate * this.host.jar.gain);
    if (this.play.finished || !(seconds > AWAY.line) || gain < 10) return;
    this.play.eco.earn(gain);
    if (seconds > AWAY.board) this.hud.set({ away: { gain, seconds: Math.round(time) } });
    else this.hud.toast('Der PC lief weiter', gain);
  }

  save() {
    const { hints } = this.hud.state, { play, host: { jar } } = this;
    // Ist der PC fertig, landet alles im gemeinsamen Glas
    if (play.finished) {
      jar.bank += play.eco.bank + play.eco.tank;
      play.eco.bank = play.eco.tank = 0;
    }
    const ok = jar.store(this.content.id, play.save((['drive', 'suck', 'look'] as const).filter((k) => !hints[k]))) && jar.save();
    if (!ok && this.hud.state.saves) this.hud.toast('Dein Browser speichert den Spielstand nicht');
    this.hud.set({ saves: ok });
    this.saveIn = SAVE_EVERY;
  }

  /** Neu verstauben: Der Ausbau bleibt. `all`: ganz von vorn. Danach wird die Runde neu aufgebaut. */
  forget(all: boolean) {
    const { jar } = this.host, { id } = this.content;
    if (all) jar.clear(id);
    else {
      this.save();
      jar.store(id, dustyAgain(this.play.save(['drive', 'suck', 'look'])));
    }
  }

  renew(all = false) {
    this.host.renew(all);
  }

  /** Kamera zurück in die Totale, danach übernimmt die Werkbank */
  depart(seconds: number) {
    this.leaving = true;
    this.input.release();
    if (this.wipe.on) this.toggleWipe();
    this.shop(false);
    this.hud.set({ away: null, summary: false });
    this.rig.overview(true, seconds);
  }

  // ---- Ablauf ----------------------------------------------------------------------

  step(dt: number, time: number) {
    this.time = time;
    const { stage, robot, input, rig, play, host: { studio } } = this, { shared } = stage;
    if (this.intro < 3) this.intro += dt;
    if (this.glance > 0) {
      this.glance -= dt;
      if (this.glance <= 0 && !this.showcase && !this.leaving) rig.overview(false, 1.3);
    }

    // Kamera
    rig.yaw += input.turn + input.turnKeys * 1.9 * dt;
    rig.tilt = clamp(rig.tilt + input.tilt, -0.2, 0.75);
    rig.zoom = clamp(rig.zoom * input.zoom, 0.55, 1.9);
    input.turn = input.tilt = 0;
    input.zoom = 1;

    const cmd = this.command(dt);
    robot.viewer.copy(stage.camera.position).sub(robot.lift);
    studio.beginGlows();
    this.lamps();
    play.step(dt, time, cmd);
    this.updateWipe(dt);

    const f = robot.forward(), { level } = play;
    const bot = this.botW.copy(robot.pos).add(robot.lift), nozzle = this.nozW.copy(robot.nozzle).add(robot.lift);
    rig.rush = play.turbo && play.turbo.left > 0 ? 1 : 0;
    rig.update(dt, bot, nozzle, { x: f.x * robot.speed, z: f.z * robot.speed }, level, robot.flying);
    studio.aimLight(rig.target, rig.wide);
    shared.uNoz.value.set(robot.nozzle.x, robot.nozzle.y, robot.nozzle.z, robot.flying ? 0 : robot.suction * (play.eco.full ? 0.35 : 1));
    shared.uNozR.value = play.eco.radius;
    shared.uSink.value[0].copy(robot.nozzle);
    shared.uBot.value.set(robot.pos.x, robot.pos.y, robot.pos.z, 0.56);
    shared.uPeekA.value.set(bot.x, bot.y + 0.42, bot.z, rig.peek);
    shared.uPeekB.value.set(nozzle.x, nozzle.y + 0.12, nozzle.z);
    this.spots(dt);
    studio.pipeline.exposure = GRADE.exposure * (1 + smoothstep(1.2, 4, play.finale) * smoothstep(24, 16, play.finale) * (0.1 + 0.25 * rig.wide));
    if (play.finale > 4.5 && play.finale < 5 && !this.hud.state.summary && !this.leaving) {
      // Rest und Bonus wandern jetzt ins Glas
      this.save();
      this.hud.set({ summary: true });
    }
    if (play.finale > 0 && play.finale < 0.1) this.show(true);
    this.publish(dt);
    this.saveIn -= dt;
    if (this.saveIn <= 0) this.save();
  }

  /** Eingabe → Fahrt und Düse in Weltrichtungen */
  private command(dt: number): RobotInput {
    const { input, rig, robot } = this;
    const cmd: RobotInput = { moveX: 0, moveZ: 0, aim: null, suck: false };
    if (this.leaving) return cmd;
    const d = input.drive();
    if (d.x !== 0 || d.y !== 0) this.show(false);
    if (this.intro <= 1.5 || this.glance > 0 || this.play.showtime) return cmd;
    const c = Math.cos(rig.heading), s = Math.sin(rig.heading);
    cmd.moveX = d.x * c - d.y * s;
    cmd.moveZ = -d.x * s - d.y * c;
    if (input.touch) {
      const r = input.right;
      if (r.active) {
        cmd.suck = true;
        const l = Math.hypot(r.x, r.y);
        if (l > 0.16) {
          const reach = 0.75 + (BALANCE.suction.reach - 0.75) * smoothstep(0.16, 1, l);
          const x = r.x / l, y = -r.y / l;
          cmd.aim = { x: robot.pos.x + (x * c - y * s) * reach, z: robot.pos.z + (-x * s - y * c) * reach };
        }
      }
      // Kamera zieht in Fahrtrichtung nach, der rechte Daumen hat zu tun
      if (Math.abs(d.x) > 0.25) rig.yaw -= d.x * 0.62 * dt;
    } else {
      cmd.suck = input.suckHeld || input.space;
      if (input.cursor && !input.space) cmd.aim = this.pick(input.cursor.x, input.cursor.y);
    }
    return cmd;
  }

  /** Erste Handlung des Spielers */
  action(kind: 'drive' | 'suck' | 'look') {
    // Klicken gehört beim Vergleichen zur Naht, nicht zum Roboter
    if (kind === 'look' || (kind === 'suck' && !this.wipe.on)) this.show(false);
    this.hud.hintDone(kind);
  }

  key(code: string) {
    if (code === 'KeyV') this.toggleWipe();
    if (code === 'KeyF') this.blow();
    if (code === 'KeyR') this.climb();
    if (code === 'KeyU') this.shop(!this.hud.state.open);
    if (code === 'KeyB' && this.hud.state.offer) this.buy(this.hud.state.offer.id);
    if (code === 'Escape') {
      if (this.hud.state.open) this.shop(false);
      else if (this.wipe.on) this.toggleWipe();
    }
  }

  private get free() {
    return this.intro > 1.5 && this.glance <= 0 && !this.leaving && !this.play.showtime && !this.wipe.on;
  }

  blow() {
    if (!this.free) return;
    this.show(false);
    this.play.blow();
  }

  climb() {
    if (!this.free) return;
    this.show(false);
    if (!this.play.climb() && this.play.station()) this.shop(true);
  }

  buy(id: UpgradeId) {
    if (!this.play.buy(id)) return;
    this.pub = 1;
    this.saveIn = Math.min(this.saveIn, 1);
  }

  shop(open: boolean) {
    this.play.hold = open;
    this.hud.set({ open });
  }

  closeAway() {
    this.hud.set({ away: null });
  }

  closeSummary() {
    this.hud.set({ summary: false });
    this.show(false);
  }

  leave() {
    this.host.leave();
  }

  // ---- Blick -----------------------------------------------------------------------

  private pick(x: number, y: number): { x: number; z: number } | null {
    this.ray.setFromCamera(this.ndc.set(x, y), this.stage.camera);
    const { origin: o, direction: d } = this.ray.ray;
    o.sub(this.robot.lift);
    // durchs Guckloch zielt man auf das, was dahinter liegt
    const over = this.rig.peek > 0.5 ? this.robot.pos.y + 2 : Infinity;
    const hit = this.content.field.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 40, over);
    if (hit) return { x: hit.x, z: hit.z };
    if (d.y > -0.02) return null;
    const t = -o.y / d.y;
    return { x: o.x + d.x * t, z: o.z + d.z * t };
  }

  /** Totale des ganzen PCs, bis wieder jemand steuert */
  private show(on: boolean) {
    if (on === this.showcase || this.leaving || (!on && this.play.showtime)) return;
    this.showcase = on;
    this.rig.overview(on, on ? 2.6 : 1.2);
  }

  /** Kurzer Blick auf den ganzen PC */
  private look(seconds: number) {
    if (this.host.calm || this.showcase || this.leaving) return;
    this.glance = seconds;
    this.rig.overview(true, 1.1);
  }

  toggleWipe() {
    const w = this.wipe;
    w.on = !w.on;
    w.from = this.input.pointer;
    this.input.sticks = !w.on;
    if (w.on) this.input.release();
    // Ist alles geschafft, vergleicht die Naht den ganzen PC
    if (w.on && this.play.finished) this.show(true);
    this.hud.set({ wiping: w.on });
  }

  /** Die Naht zwischen Vorher und Nachher folgt Maus oder Finger. */
  private updateWipe(dt: number) {
    const w = this.wipe, u = this.stage.shared.uWipe, { overview: o } = this.content, mid = this.rig.target.x, half = 7 + Math.max(16, o.w / 2 - 7) * this.rig.wide;
    if (!w.on && u.value < -900) return;
    if (u.value < -900) u.value = mid - half;
    if (!w.on) {
      u.value -= dt * (13 + 24 * this.rig.wide);
      if (u.value < mid - half) u.value = -1000;
      return;
    }
    const p = this.input.pointer;
    // Steht der PC aufrecht im Bild, zählt der Bildschirmort auf Höhe der Bildmitte, sonst die Stelle am Boden
    const at = (x: number) => (this.rig.wide > 0.5 && o.pitch < 0.6 ? this.across(x) : (this.pick(x, p!.y)?.x ?? mid));
    const goal = p && p !== w.from ? at(p.x) : mid;
    u.value = damp(u.value, clamp(goal, mid - half, mid + half), 7, dt);
  }

  /** x in der Ebene der Rückwand unter einem Bildschirmpunkt (−1..1) */
  private across(x: number) {
    const { origin: o, direction: d } = (this.ray.setFromCamera(this.ndc.set(x, 0), this.stage.camera), this.ray.ray);
    return Math.abs(d.z) < 1e-3 ? o.x : o.x - (d.x / d.z) * o.z;
  }

  /** Lampen des Roboters */
  private lamps() {
    const { stage, robot, col, play } = this;
    const wake = this.intro > 1.7 ? (this.intro < 2.3 && Math.sin(this.intro * 60) > 0.2 ? 0.2 : 1) : 0;
    robot.power(wake, play.eco.full);
    const n = robot.nozzle, L = robot.lift, dark = play.machines.dark ? 2.2 : 1;
    col.setRGB(1, 0.86, 0.62);
    stage.glow(n.x, n.y + 0.1 + L.y, n.z + L.z, 1.25, col, wake * (0.035 + 0.2 * robot.suction) * dark);
    // Arbeitslicht am Arm: In der Sonne fällt es nicht auf, unter großen Bauteilen sieht man damit etwas
    col.setRGB(1, 0.9, 0.74);
    stage.glow(lerp(robot.pos.x, n.x, 0.7), robot.pos.y + 2.2 + L.y, lerp(robot.pos.z, n.z, 0.7) + L.z, 10, col, wake * 2.2);
  }

  /** Leuchtende Bauteile werfen Licht auf ihre Umgebung, die nächsten zuerst */
  private spots(dt: number) {
    const { stage, col, content, play: { power } } = this, { target } = this.rig;
    power.update(dt);
    const lit = content.spots
      .filter((s) => power.level(s.slots[0]) > 0.05)
      .map((s) => ({ s, w: content.levels.toWorld(this.mark.set(s.x, s.y, s.z)).clone() }))
      .sort((a, b) => a.w.distanceTo(target) - b.w.distanceTo(target));
    for (const { s, w } of lit) {
      col.set(s.color);
      stage.glow(w.x, w.y + 0.35, w.z, 3.4, col, power.level(s.slots[0]) * 0.55);
    }
  }

  draw(target: THREE.WebGLRenderTarget | null = null) {
    const { studio, calm } = this.host, { focus, wide } = this.rig;
    studio.pipeline.fade = calm || !this.fadeIn ? 1 : smoothstep(0, 0.8, this.intro);
    this.stage.render({ focus, aperture: this.aperture * (APERTURE_WIDE / APERTURE) ** wide, at: this.rig.target, wide, target }, this.time);
  }

  // ---- Anzeige ---------------------------------------------------------------------

  private publish(dt: number) {
    this.pub += dt;
    if (this.pub < 0.09) return;
    this.pub = 0;
    const { play, hud, content, host: { jar } } = this, { eco, stage } = play, c = stage.dust.cleaned, t = play.troubles.now, done = play.finished;
    const shop: Offer[] = UPGRADE_IDS.map((id) => ({ id, level: eco.level[id], max: UPGRADES[id].price.length, price: eco.price(id), ok: eco.canBuy(id) }));
    const offer = eco.offer, hop = play.station();
    const tenth = (v: number) => Math.round(v * 200) / 200;
    hud.set({
      tank: Math.round(eco.tank), capacity: eco.capacity, bank: Math.floor(done ? jar.bank + eco.bank : eco.bank), earned: Math.round(eco.earned),
      rate: Math.round((done ? jar.flow(play.offlineRate, true) : play.rate) * 60), idle: Math.round((done ? jar.flow(play.offlineRate, false) : play.offlineRate * jar.gain) * 60),
      cleaned: c > 0.998 ? 1 : Math.floor(c * 1000) / 1000,
      zones: content.zones.map((z) => ({ id: z.id, name: z.name, clean: tenth(stage.dust.zoneCleaned(z.id)), done: play.zones.has(z.id) })),
      parts: [play.machines.on.size, play.machines.list.length],
      goal: play.goal && { text: play.goal.text, progress: play.goal.progress === null ? null : tenth(play.goal.progress), shop: play.goal.shop ?? false },
      alarm: t && { kind: t.kind, phase: t.phase, place: t.name, left: Math.ceil(Math.max(0, t.left)), time: tenth(clamp01(t.left / (t.phase === 'warnt' ? BALANCE.event.fall.warn : t.total))), cleaned: tenth(t.cleaned) },
      shop, offer: offer && !done ? shop.find((o) => o.id === offer)! : null, air: eco.level.air, turbo: play.turbo ? Math.ceil((play.turbo.left / BALANCE.turbo.time) * 30) / 30 : 0,
      rope: hop && { label: hop.up ? `Hinauf: ${hop.anchor.name}` : 'Hinunter', ready: eco.level.hook > 0, price: eco.price('hook') ?? 0 },
      finds: [play.finds.found, play.finds.list.length],
      seconds: Math.floor(play.played), atDock: play.atDock, wide: this.rig.wide > 0.4, done, touch: this.input.touch || (hud.state.touch && !this.input.cursor),
    });
  }

  /** Wegweiser: Alarm, Auftrag, Fundort, Depot. Liegt das Ziel woanders, zeigen sie zum Seil. */
  markers(): Marker[] {
    const { play } = this, { robot, content, troubles: { now: t }, goal, dog } = play, out: Marker[] = [];
    if (this.showcase || this.leaving || this.glance > 0 || this.intro < 2 || play.ride || this.wipe.on) return out;
    const add = (id: string, text: string, tone: Marker['tone'], at: Spot, hide: number) => {
      // Ein Störfall ist größer als ein Fleck: Da reicht der Arm vom Nachbargebiet aus nicht
      const hop = id === 'alarm' ? play.ropes.toward(play.nav.areaAt(robot.pos.x, robot.pos.z), play.nav.areaAt(at.x, at.z), true) : play.ropes.leg(robot.pos, at);
      const to = hop ? (hop.up ? hop.anchor.a : hop.anchor.b) : at;
      if (Math.hypot(to.x - robot.pos.x, to.z - robot.pos.z) < (hop ? 1.2 : hide)) return;
      const sign: Marker = { id, text: hop && id !== 'alarm' ? 'Zum Seil' : text, tone, ...this.locate(to, 1.5) };
      // Führen zwei Wege über dasselbe Seil, reicht ein Schild
      if (!out.some((m) => m.text === sign.text && Math.hypot(m.spot.x - sign.spot.x, m.spot.y - sign.spot.y) < 2)) out.push(sign);
    };
    if (t) add('alarm', t.name || 'Lawine', t.kind === 'fall' ? 'dock' : 'alarm', t, t.r * 0.8);
    if (play.eco.full || goal?.id === 'depot') add('depot', 'Depot', 'dock', content.dock, 1.2);
    else if (goal?.at && !t) add('goal', 'Hier lang', 'goal', goal.at, 3.4);
    const p = dog?.pointing, { turbo } = play;
    if (p?.state === 'verborgen') add('find', 'Fund', 'find', p.item, 1.6);
    if (turbo?.ready && !turbo.used && !t) add('turbo', 'Turbo', 'find', turbo.key, 0.9);
    return out;
  }

  private locate(at: Spot, lift: number) {
    const { w, h } = this.host.css, { content } = this, ground = content.field.at(at.x, at.z);
    const project = (up: number) => {
      const v = content.levels.toWorld(this.mark.set(at.x, ground + up, at.z)).project(this.stage.camera), behind = v.z > 1, k = behind ? -0.5 : 0.5;
      return { x: (v.x * k + 0.5) * w, y: (0.5 - v.y * k) * h, behind };
    };
    const s = project(lift), low = h < 480, tall = h > w;
    const x = clamp(s.x, tall ? 52 : 96, w - (tall ? 52 : 96)), y = clamp(s.y, low ? 92 : tall ? 210 : 140, h - (low ? 70 : tall ? 250 : 120));
    const off = Math.hypot(s.x - x, s.y - y);
    return { x, y, angle: off > 10 || s.behind ? Math.atan2(s.y - y, s.x - x) : null, spot: project(0) };
  }

  /** Bildschirmort eines Weltpunkts in CSS-Pixeln, null = hinter der Kamera */
  screen(x: number, y: number, z: number) {
    const v = this.eye.set(x, y, z).project(this.stage.camera), { w, h } = this.host.css;
    return v.z > 1 ? null : { x: (v.x * 0.5 + 0.5) * w, y: (0.5 - v.y * 0.5) * h };
  }

  dispose() {
    this.play.dispose();
    this.stage.dispose();
  }
}
