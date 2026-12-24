import * as THREE from 'three';
import { buildGlassTower } from '../cases/glassTower';
import type { Spot } from '../cases/caseTypes';
import { BALANCE, UPGRADES, type UpgradeId } from '../config/balance';
import { FRAME, isTouchDevice, pickQuality, type Quality } from '../config/quality';
import { clamp, clamp01, damp, lerp, smoothstep } from '../core/math';
import { buildMinis, type MiniGeometry } from '../robot/minis';
import { buildRobot, type RobotGeometry } from '../robot/model';
import type { Robot, RobotInput } from '../robot/robot';
import { CameraRig } from './cameraRig';
import { UPGRADE_IDS } from './economy';
import { HudStore, type Marker, type Offer } from './hud';
import { Input } from './input';
import { Play } from './play';
import { dustyAgain, SaveSlot } from './save';
import { Stage } from './stage';

const APERTURE = 0.145;
/** Blende in der Totale: Werkstatt und vordere Tischkante verschwimmen */
const APERTURE_WIDE = 1.15;
/** Abstand zwischen zwei Sicherungen in s */
const SAVE_EVERY = 10;
/** Abwesenheit unter einer Minute ist keine Meldung wert */
const AWAY_MIN = 60;

/** Fenster, Eingabe, Kamera, Bild und Speichern. Die Spielregeln stehen in play.ts. */
export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly stage: Stage;
  readonly q: Quality;
  readonly hud: HudStore;
  readonly play: Play;
  readonly robot: Robot;
  readonly rig: CameraRig;
  readonly input: Input;
  slot: SaveSlot;
  time = 0;
  /** Testbetrieb: Bilder nur auf Zuruf */
  auto = true;
  ready = false;
  aperture = APERTURE;
  private readonly ray = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly col = new THREE.Color();
  private wipe = { on: false, from: null as { x: number; y: number } | null };
  /** Totale, bis wieder jemand steuert */
  private showcase = false;
  /** Kurzer Blick auf alles, Rest in Sekunden */
  private glance = 0;
  private intro = 0;
  private raf = 0;
  private last = 0;
  private scale = 1;
  /** Regler der Auflösung: `ceil` ruckelte zuletzt und bleibt `patience` Messungen lang tabu */
  private readonly perf = { sum: 0, n: 0, rest: 0, ceil: Infinity, patience: 0 };
  private readonly touch = isTouchDevice();
  private goal = FRAME.fast;
  private fps = 0;
  private gone = false;
  private css = { w: 1, h: 1 };
  private readonly resize: ResizeObserver;
  private readonly calm: boolean;
  private saveIn = SAVE_EVERY;
  private leftAt = 0;
  private pub = 0;
  private readonly botW = new THREE.Vector3();
  private readonly nozW = new THREE.Vector3();
  private readonly mark = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
    const gl = this.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    this.q = pickQuality(ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '');
    this.calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const query = new URLSearchParams(window.location.search);
    this.auto = !query.has('test');
    this.hud = new HudStore(this.touch);
    const fine = this.q.name !== 'low';
    let robot!: RobotGeometry, minis!: MiniGeometry;
    const content = buildGlassTower(this.q, this.renderer.capabilities.getMaxAnisotropy(), (labels) => {
      robot = buildRobot(labels, fine);
      minis = buildMinis(labels, fine);
    });
    this.stage = new Stage(this.renderer, content, this.q);
    this.play = new Play(this.stage, { hud: this.hud, shake: (a) => this.rig.shake(a), glance: (s) => this.look(s) }, { robot, minis });
    this.robot = this.play.robot;
    this.rig = new CameraRig(this.stage.camera, content);
    this.input = new Input(canvas);
    this.input.onAction = (k) => {
      // Klicken gehört beim Vergleichen zur Naht, nicht zum Roboter
      if (k === 'look' || (k === 'suck' && !this.wipe.on)) this.show(false);
      this.hud.hintDone(k);
    };
    this.input.onKey = (code, down) => {
      if (down) this.key(code);
    };
    this.rig.yaw = 0.5;
    this.rig.snap(this.robot.pos, content.levels.list[0]);
    this.rig.still = this.calm;
    if (this.calm) this.intro = 99;
    else {
      // Los geht es mit dem Blick auf alles, was zu tun ist
      this.rig.overview(true, 0);
      this.rig.overview(false, 3);
      this.hud.set({ wide: true });
    }
    this.slot = new SaveSlot(this.auto || query.has('stand') ? `staubkorn-${content.id}` : null);
    this.resume();
    document.addEventListener('visibilitychange', this.onVisible);
    window.addEventListener('pagehide', this.onLeave);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(canvas);
    this.fit();
  }

  // ---- Spielstand ------------------------------------------------------------------

  private resume() {
    const d = this.slot.load();
    if (!d) return;
    this.play.load(d);
    const { hints } = this.hud.state;
    this.hud.set({ hints: { drive: hints.drive && !d.hints.includes('drive'), suck: hints.suck && !d.hints.includes('suck'), look: hints.look && !d.hints.includes('look') }, summary: this.play.finished });
    this.credit((Date.now() - d.at) / 1000, d.rate);
  }

  /** Dauerertrag für die Zeit, in der das Spiel zu war */
  private credit(seconds: number, rate: number) {
    const time = Math.min(seconds, BALANCE.offline.hours * 3600), gain = Math.floor(time * rate);
    if (!(seconds > AWAY_MIN) || gain < 10) return;
    this.play.eco.earn(gain);
    this.hud.set({ away: { gain, seconds: Math.round(time) } });
  }

  save() {
    if (this.gone) return;
    const { hints } = this.hud.state;
    const ok = this.slot.store(this.play.save((['drive', 'suck', 'look'] as const).filter((k) => !hints[k])));
    if (!ok && this.hud.state.saves) this.hud.toast('Dein Browser speichert den Spielstand nicht');
    this.hud.set({ saves: ok });
    this.saveIn = SAVE_EVERY;
  }

  private readonly onLeave = () => this.save();

  private readonly onVisible = () => {
    if (document.hidden) {
      this.leftAt = Date.now();
      this.input.release();
      this.save();
    } else if (this.leftAt) {
      this.credit((Date.now() - this.leftAt) / 1000, this.play.offlineRate);
      this.leftAt = 0;
      this.last = 0;
    }
  };

  /** Neu verstauben: Geld und Ausbau bleiben. `all`: ganz von vorn. Danach muss das Spiel neu aufgebaut werden. */
  renew(all = false) {
    if (all) this.slot.clear();
    else {
      this.slot.store(dustyAgain(this.play.save(['drive', 'suck', 'look'])));
    }
    this.gone = true;
  }

  // ---- Bild und Tempo --------------------------------------------------------------

  /** Hinter dem Ladebildschirm: Shader übersetzen, erstes Bild rechnen, Tempo messen. Dann loslaufen. */
  async start() {
    this.step(1 / 60);
    if (this.auto) {
      await this.stage.compile();
      if (this.gone) return;
      this.draw();
      this.checkDepth();
      this.measure();
      this.raf = requestAnimationFrame(this.frame);
    }
    this.ready = true;
  }

  private checkDepth() {
    const { camera, pipeline } = this.stage;
    if (pipeline.depthWorks(0.5, 0.5, camera.position.distanceTo(this.rig.target))) return;
    pipeline.dropMsaa();
    this.stage.shared.uGrain.value = 1;
    this.draw();
  }

  /** Ein paar Bilder stoppen und die Auflösung gleich passend wählen. */
  private measure() {
    const gl = this.renderer.getContext(), px = new Uint8Array(4);
    let best = Infinity;
    for (let i = 0, spent = 0; i < 5 && spent < 160; i++) {
      const t = performance.now();
      this.draw();
      // erst das Auslesen wartet, bis die Grafikkarte fertig ist
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const ms = performance.now() - t;
      spent += ms;
      best = Math.min(best, ms);
    }
    this.setScale(Math.sqrt((this.goal * 0.84) / best));
    if (this.touch && this.scale < 0.85) this.steady(Math.sqrt((FRAME.steady * 0.84) / best));
  }

  /** Handys, die 60 Bilder nicht schaffen, laufen gleichmäßig mit 30 und zeigen dafür mehr Pixel. */
  private steady(scale: number) {
    this.goal = FRAME.steady;
    this.perf.ceil = Infinity;
    this.setScale(scale);
  }

  private setScale(s: number) {
    const d = window.devicePixelRatio || 1;
    s = clamp(s, 0.5, Math.min(d, this.q.maxPixelRatio) / Math.min(d, this.q.pixelRatio));
    if (Math.abs(s - this.scale) < 0.015) return false;
    this.scale = s;
    this.applySize();
    return true;
  }

  private fit() {
    const w = Math.max(2, this.canvas.clientWidth), h = Math.max(2, this.canvas.clientHeight);
    this.css = { w, h };
    this.applySize();
  }

  private applySize() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.q.pixelRatio) * this.scale;
    // Obergrenze: 4K-Schirme rechnen nicht mehr Pixel als nötig
    const cap = Math.min(1, Math.sqrt((this.q.name === 'ultra' ? 8.3e6 : 3.7e6) / (this.css.w * this.css.h * dpr * dpr)));
    const w = Math.max(2, Math.round((this.css.w * dpr * cap) / 2) * 2), h = Math.max(2, Math.round((this.css.h * dpr * cap) / 2) * 2);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.stage.setSize(w, h);
  }

  private readonly frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    if (!this.last) this.last = now;
    const ms = now - this.last;
    if (this.goal === FRAME.steady && ms < this.goal - 4) return;
    this.last = now;
    if (document.hidden) return;
    this.adapt(ms);
    // höchstens drei Rechenschritte nachholen
    const dt = Math.min(ms / 1000, 0.1);
    const n = Math.max(1, Math.min(3, Math.ceil(dt / (1 / 45))));
    for (let i = 0; i < n; i++) this.step(dt / n);
    this.draw();
  };

  /** Auflösung nachregeln, bis die Zielbildrate passt. */
  private adapt(ms: number) {
    const p = this.perf;
    // einzelne Hänger (Tabwechsel) sollen den Schnitt nicht verderben
    p.sum += Math.min(ms, 250);
    if (++p.n < 45 && p.sum < 2000) return;
    const avg = p.sum / p.n;
    this.fps = 1000 / avg;
    p.sum = p.n = 0;
    if (p.rest > 0) {
      p.rest--;
      return;
    }
    const { goal, scale, stage } = this;
    if (avg > goal * 1.18) {
      p.ceil = scale;
      p.patience = 40;
      if (this.setScale(scale * clamp(Math.sqrt(goal / avg), 0.78, 0.94))) p.rest = 1;
      if (this.touch && goal === FRAME.fast && this.scale < 0.8) return this.steady(this.scale * 1.35);
      // erst Pixel sparen, dann an Schatten und Filz
      if ((this.scale < 0.78 && stage.eased === 0) || (this.scale < 0.62 && stage.eased === 1)) stage.ease();
    } else if (avg < goal * 1.03) {
      // Luft nach oben: in kleinen Schritten schärfer werden
      const up = scale * 1.06;
      if (--p.patience > 0 && up > p.ceil * 0.98) return;
      if (this.setScale(up)) p.rest = 3;
    }
  }

  // ---- Simulation ---------------------------------------------------------------

  step(dt: number) {
    this.time += dt;
    const { stage, robot, input, rig, play } = this, { shared, content } = stage;
    shared.uTime.value = this.time;
    if (this.intro < 3) this.intro += dt;
    if (this.glance > 0) {
      this.glance -= dt;
      if (this.glance <= 0 && !this.showcase) rig.overview(false, 1.3);
    }

    // Kamera
    rig.yaw += input.turn + input.turnKeys * 1.9 * dt;
    rig.tilt = clamp(rig.tilt + input.tilt, -0.2, 0.75);
    rig.zoom = clamp(rig.zoom * input.zoom, 0.55, 1.9);
    input.turn = input.tilt = 0;
    input.zoom = 1;

    const cmd = this.command(dt);
    robot.viewer.copy(stage.camera.position).sub(robot.lift);
    stage.beginGlows();
    this.lamps();
    play.step(dt, this.time, cmd);
    this.updateWipe(dt);

    const f = robot.forward(), { level } = play;
    const bot = this.botW.copy(robot.pos).add(robot.lift), nozzle = this.nozW.copy(robot.nozzle).add(robot.lift);
    rig.update(dt, bot, nozzle, { x: f.x * robot.speed, z: f.z * robot.speed }, level, robot.flying);
    stage.aimLight(rig.target, rig.wide);
    shared.uNoz.value.set(robot.nozzle.x, robot.nozzle.y, robot.nozzle.z, robot.flying ? 0 : robot.suction * (play.eco.full ? 0.35 : 1));
    shared.uNozR.value = play.eco.radius;
    shared.uSink.value[0].copy(robot.nozzle);
    shared.uBot.value.set(robot.pos.x, robot.pos.y, robot.pos.z, 0.56);
    shared.uPeekA.value.set(bot.x, bot.y + 0.42, bot.z, rig.peek);
    shared.uPeekB.value.set(nozzle.x, nozzle.y + 0.12, nozzle.z);
    this.spots(dt);
    stage.pipeline.exposure = content.grade.exposure * (1 + smoothstep(1.2, 4, play.finale) * smoothstep(24, 16, play.finale) * (0.1 + 0.25 * rig.wide));
    if (play.finale > 4.5 && play.finale < 5) this.hud.set({ summary: true });
    if (play.finale > 0 && play.finale < 0.1) this.show(true);
    this.publish(dt);
    this.saveIn -= dt;
    if (this.saveIn <= 0) this.save();
  }

  /** Eingabe → Fahrt und Düse in Weltrichtungen */
  private command(dt: number): RobotInput {
    const { input, rig, robot } = this;
    const cmd: RobotInput = { moveX: 0, moveZ: 0, aim: null, suck: false };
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

  private key(code: string) {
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
    return this.intro > 1.5 && this.glance <= 0 && !this.play.showtime && !this.wipe.on;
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

  private pick(x: number, y: number): { x: number; z: number } | null {
    this.ray.setFromCamera(this.ndc.set(x, y), this.stage.camera);
    const { origin: o, direction: d } = this.ray.ray;
    o.sub(this.robot.lift);
    // durchs Guckloch zielt man auf das, was dahinter liegt
    const over = this.rig.peek > 0.5 ? this.robot.pos.y + 2 : Infinity;
    const hit = this.stage.content.field.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 40, over);
    if (hit) return { x: hit.x, z: hit.z };
    if (d.y > -0.02) return null;
    const t = -o.y / d.y;
    return { x: o.x + d.x * t, z: o.z + d.z * t };
  }

  /** Totale des ganzen PCs, bis wieder jemand steuert */
  private show(on: boolean) {
    if (on === this.showcase || (!on && this.play.showtime)) return;
    this.showcase = on;
    this.rig.overview(on, on ? 2.6 : 1.2);
  }

  /** Kurzer Blick auf den ganzen PC */
  private look(seconds: number) {
    if (this.calm || this.showcase) return;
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
    const w = this.wipe, u = this.stage.shared.uWipe, mid = this.rig.target.x, half = 7 + 16 * this.rig.wide;
    if (!w.on && u.value < -900) return;
    if (u.value < -900) u.value = mid - half;
    if (!w.on) {
      u.value -= dt * (13 + 24 * this.rig.wide);
      if (u.value < mid - half) u.value = -1000;
      return;
    }
    const p = this.input.pointer;
    // In der Totale steht die Wand senkrecht: Dort zählt der Bildschirmort auf Höhe der Bildmitte
    const at = (x: number) => (this.rig.wide > 0.5 ? this.across(x) : (this.pick(x, p!.y)?.x ?? mid));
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
    // Arbeitslicht am Arm: In der Sonne fällt es nicht auf, unter der Grafikkarte sieht man damit etwas
    col.setRGB(1, 0.9, 0.74);
    stage.glow(lerp(robot.pos.x, n.x, 0.7), robot.pos.y + 2.2 + L.y, lerp(robot.pos.z, n.z, 0.7) + L.z, 10, col, wake * 2.2);
  }

  /** Leuchtende Bauteile werfen Licht auf ihre Umgebung, die nächsten zuerst */
  private spots(dt: number) {
    const { stage, col, play: { power } } = this, { content } = stage, { target } = this.rig;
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

  // ---- Anzeige ---------------------------------------------------------------------

  private publish(dt: number) {
    this.pub += dt;
    if (this.pub < 0.09) return;
    this.pub = 0;
    const { play, hud } = this, { eco, stage, content } = play, c = stage.dust.cleaned, t = play.troubles.now;
    const shop: Offer[] = UPGRADE_IDS.map((id) => ({ id, level: eco.level[id], max: UPGRADES[id].price.length, price: eco.price(id), ok: eco.canBuy(id) }));
    const offer = eco.offer, hop = play.station();
    const tenth = (v: number) => Math.round(v * 200) / 200;
    hud.set({
      tank: Math.round(eco.tank), capacity: eco.capacity, bank: Math.floor(eco.bank), rate: Math.round(play.rate * 60), idle: Math.round(play.offlineRate * 60), earned: Math.round(eco.earned),
      cleaned: c > 0.998 ? 1 : Math.floor(c * 1000) / 1000,
      zones: content.zones.map((z) => ({ id: z.id, name: z.name, clean: tenth(stage.dust.zoneCleaned(z.id)), done: play.zones.has(z.id) })),
      parts: [play.machines.on.size, play.machines.list.length],
      goal: play.goal && { text: play.goal.text, progress: play.goal.progress === null ? null : tenth(play.goal.progress), shop: play.goal.shop ?? false },
      alarm: t && { kind: t.kind, phase: t.phase, place: t.name, left: Math.ceil(Math.max(0, t.left)), time: tenth(clamp01(t.left / (t.phase === 'warnt' ? BALANCE.event.fall.warn : t.total))), cleaned: tenth(t.cleaned) },
      shop, offer: offer ? shop.find((o) => o.id === offer)! : null, air: eco.level.air,
      rope: hop && { label: hop.up ? `Hinauf: ${hop.anchor.name}` : 'Hinunter', ready: eco.level.hook > 0, price: eco.price('hook') ?? 0 },
      finds: [play.finds.found, play.finds.list.length],
      seconds: Math.floor(play.played), atDock: play.atDock, wide: this.rig.wide > 0.4, done: play.finished, touch: this.input.touch || (hud.state.touch && !this.input.cursor),
    });
  }

  /** Wegweiser: Alarm, Auftrag, Fundort, Depot. Liegt das Ziel woanders, zeigen sie zum Seil. */
  markers(): Marker[] {
    const { play } = this, { robot, content, troubles: { now: t }, goal, dog } = play, out: Marker[] = [];
    if (this.showcase || this.glance > 0 || this.intro < 2 || play.ride || this.wipe.on) return out;
    const add = (id: string, text: string, tone: Marker['tone'], at: Spot, hide: number) => {
      // Ein Störfall ist größer als ein Fleck: Da reicht der Arm vom Nachbargebiet aus nicht
      const hop = id === 'alarm' ? play.ropes.toward(play.nav.areaAt(robot.pos.x, robot.pos.z), play.nav.areaAt(at.x, at.z), true) : play.ropes.leg(robot.pos, at);
      const to = hop ? (hop.up ? hop.anchor.a : hop.anchor.b) : at;
      if (Math.hypot(to.x - robot.pos.x, to.z - robot.pos.z) < (hop ? 1.2 : hide)) return;
      out.push({ id, text: hop && id !== 'alarm' ? 'Zum Seil' : text, tone, ...this.locate(to, 1.5) });
    };
    if (t) add('alarm', t.name || 'Lawine', t.kind === 'fall' ? 'dock' : 'alarm', t, t.r * 0.8);
    if (play.eco.full || goal?.id === 'depot') add('depot', 'Depot', 'dock', content.dock, 1.2);
    else if (goal?.at && !t) add('goal', 'Hier lang', 'goal', goal.at, 3.4);
    const p = dog?.pointing;
    if (p?.state === 'verborgen') add('find', 'Fund', 'find', p.item, 1.6);
    return out;
  }

  private locate(at: Spot, lift: number) {
    const { w, h } = this.css, { content } = this.stage, ground = content.field.at(at.x, at.z);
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
    const v = this.eye.set(x, y, z).project(this.stage.camera);
    return v.z > 1 ? null : { x: (v.x * 0.5 + 0.5) * this.css.w, y: (0.5 - v.y * 0.5) * this.css.h };
  }

  draw(target: THREE.WebGLRenderTarget | null = null) {
    this.stage.pipeline.fade = this.calm ? 1 : smoothstep(0, 0.8, this.intro);
    const { focus, wide } = this.rig;
    this.stage.render(focus, this.aperture * (APERTURE_WIDE / APERTURE) ** wide, this.rig.target, this.time, wide, target);
  }

  // ---- Prüfwerkzeuge ---------------------------------------------------------------

  /** Freie Kamera für Testbilder */
  view(w: number, h: number, pos: [number, number, number], target: [number, number, number], fov = 32, aperture = APERTURE, wide = 0) {
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    const s = this.stage;
    s.setSize(w, h);
    s.camera.fov = fov;
    s.camera.position.set(...pos);
    s.camera.lookAt(...target);
    s.camera.updateProjectionMatrix();
    const t = new THREE.Vector3(...target);
    s.aimLight(t, wide);
    s.render(s.camera.position.distanceTo(t), aperture, t, this.time, wide);
    return this.renderer.info.render.triangles;
  }

  get stats() {
    const i = this.renderer.info;
    return { fps: this.fps, calls: i.render.calls, tris: i.render.triangles, quality: this.q.name, scale: this.scale, eased: this.stage.eased, size: this.stage.pipeline.size.toArray(), tank: this.play.eco.tank, bank: this.play.eco.bank, cleaned: clamp01(this.stage.dust.cleaned) };
  }

  dispose() {
    this.save();
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.resize.disconnect();
    document.removeEventListener('visibilitychange', this.onVisible);
    window.removeEventListener('pagehide', this.onLeave);
    this.input.dispose();
    this.play.dispose();
    this.stage.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
