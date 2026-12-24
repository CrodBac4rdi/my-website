import * as THREE from 'three';
import { buildBoardPiece } from '../cases/boardPiece';
import { BALANCE } from '../config/balance';
import { FRAME, isTouchDevice, pickQuality, type Quality } from '../config/quality';
import { clamp, clamp01, damp, makeRng, smoothstep } from '../core/math';
import { makeGlassMaterial } from '../render/glass';
import { JarFill } from '../dust/jarFill';
import { buildRobot, type RobotGeometry } from '../robot/model';
import { armReach, RIM, Robot, type RobotInput } from '../robot/robot';
import { DriveMap } from '../world/driveMap';
import { CameraRig } from './cameraRig';
import { FanFx } from './fanFx';
import { HudStore } from './hud';
import { Input } from './input';
import { PowerBank, showChase, showNumber } from './power';
import { Stage } from './stage';

const APERTURE = 0.145;
/** So lange läuft das Finale ungestört, auch wenn noch ein Daumen auf dem Schirm liegt (Sekunden) */
const FINALE = 6;

/** Spielablauf: Eingabe → Roboter → Staub → Belohnung → Bild. */
export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly stage: Stage;
  readonly q: Quality;
  readonly hud: HudStore;
  readonly robot: Robot;
  readonly rig: CameraRig;
  readonly input: Input;
  readonly map: DriveMap;
  readonly power: PowerBank;
  readonly fans: FanFx[] = [];
  time = 0;
  /** im Tank, noch nicht im Depot */
  tank = 0;
  bank = 0;
  /** Testbetrieb: Bilder nur auf Zuruf */
  auto = true;
  ready = false;
  aperture = APERTURE;
  private readonly ray = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly rng = makeRng(4711);
  private readonly prevNozzle = new THREE.Vector3();
  private readonly jar: THREE.Mesh;
  private readonly trash: { dispose(): void }[] = [];
  private readonly done = new Set<string>();
  private readonly col = new THREE.Color();
  private tuftDebt = 0;
  private slow = 0;
  private wipe = { on: false, from: null as { x: number; y: number } | null };
  /** Radius der Reinigungswelle beim Finale, -1 = ruht */
  private sweep = -1;
  private showcase = false;
  private burst: { region: number; t: number; x: number; z: number } | null = null;
  private intro = 0;
  private played = 0;
  private started = false;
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
  private wow = 0;
  private happy = 0;
  private nudged = false;
  private finale = 0;
  private readonly resize: ResizeObserver;
  private readonly calm: boolean;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
    const gl = this.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    this.q = pickQuality(ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '');
    this.calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.auto = !new URLSearchParams(window.location.search).has('test');
    this.hud = new HudStore(BALANCE.tank.capacity, this.touch);
    const fine = this.q.name !== 'low';
    let geo!: RobotGeometry;
    const content = buildBoardPiece(this.q, this.renderer.capabilities.getMaxAnisotropy(), (labels) => {
      geo = buildRobot(labels, fine);
    });
    const stage = (this.stage = new Stage(this.renderer, content, this.q));
    this.robot = new Robot(stage.shared, geo, stage.tufts.tex, { clearcoat: this.q.clearcoat, fine });
    stage.scene.add(this.robot.group);
    this.map = new DriveMap(content.field);
    stage.dust.setReachable(
      this.map.reachable(content.start.x, content.start.z, { radius: BALANCE.robot.radius, rim: RIM, suction: BALANCE.suction.radius, reachUp: BALANCE.suction.reachUp, reach: armReach }),
    );
    this.robot.place(content.start.x, content.start.z, content.start.yaw, content.field.at(content.start.x, content.start.z));

    this.power = new PowerBank(stage.shared.uPower.value);
    for (const [slot, p] of content.always) this.power.set(slot, p);
    content.fans.forEach((f, i) => {
      const fx = new FanFx(stage.shared, f.spec, stage.rotors[i]);
      this.fans.push(fx);
      stage.scene.add(fx.disc);
    });

    // Glas am Depot
    const j = content.dock.jar;
    const glass = makeGlassMaterial(stage.shared, { tint: new THREE.Color(0.82, 0.92, 0.96), density: 0.06 });
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(j.r, j.r, j.h, 48, 1, true), glass);
    shell.position.set(j.x, j.y + j.h / 2, j.z);
    shell.renderOrder = 5;
    const fill = new JarFill(stage.shared, 4.3);
    this.jar = fill.mesh;
    this.jar.position.set(j.x, j.y + 0.03, j.z);
    stage.scene.add(shell, this.jar);
    this.trash.push(glass, shell.geometry, fill);

    this.rig = new CameraRig(stage.camera);
    this.input = new Input(canvas);
    this.input.onAction = (k) => {
      this.started = true;
      // Klicken gehört beim Vergleichen zur Naht, nicht zum Roboter
      if (k === 'look' || (k === 'suck' && !this.wipe.on)) this.show(false);
      this.hud.hintDone(k);
    };
    this.input.onKey = (code, down) => {
      if (code === 'KeyV' && down) this.toggleWipe();
    };
    this.prevNozzle.copy(this.robot.nozzle);
    this.rig.snap(this.robot.pos.x, this.robot.pos.y, this.robot.pos.z, content.field.rect);
    this.rig.still = this.calm;
    if (this.calm) this.intro = 99;
    else {
      // Los geht es mit dem Blick auf alles, was zu tun ist
      this.rig.overview(true, 0);
      this.rig.overview(false, 3);
    }
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(canvas);
    this.fit();
  }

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
    const { stage, robot, input, rig } = this;
    const { dust, content, shared } = stage;
    shared.uTime.value = this.time;

    // Kamera
    rig.yaw += input.turn + input.turnKeys * 1.9 * dt;
    rig.tilt = clamp(rig.tilt + input.tilt, -0.2, 0.75);
    rig.zoom = clamp(rig.zoom * input.zoom, 0.55, 1.9);
    input.turn = input.tilt = 0;
    input.zoom = 1;
    if (this.intro < 3) this.intro += dt;

    // Eingabe → Weltrichtung
    const d = input.drive();
    if (d.x !== 0 || d.y !== 0) this.show(false);
    const c = Math.cos(rig.yaw), s = Math.sin(rig.yaw);
    const cmd: RobotInput = { moveX: d.x * c - d.y * s, moveZ: -d.x * s - d.y * c, aim: null, suck: false };
    const awake = this.intro > 1.5;
    if (!awake) cmd.moveX = cmd.moveZ = 0;
    else if (input.touch) {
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
    robot.fill = this.tank / BALANCE.tank.capacity;
    const full = this.tank >= BALANCE.tank.capacity;
    this.wow = Math.max(0, this.wow - dt);
    this.happy = Math.max(0, this.happy - dt);
    robot.mood = this.wow > 0 ? 'wow' : this.happy > 0 ? 'happy' : full ? 'full' : cmd.suck ? 'busy' : 'normal';
    robot.viewer.copy(stage.camera.position);
    robot.update(dt, this.time, cmd, this.map, dust);
    if (robot.bump > 0.85) rig.shake(0.02 * robot.bump);

    this.vacuum(dt, full);
    this.dock(dt, cmd);
    this.revive(dt);
    this.celebrate(dt);
    this.updateWipe(dt);
    for (const f of this.fans) f.update(dt);

    const f = robot.forward();
    rig.update(dt, robot.pos, robot.nozzle, { x: f.x * robot.speed, z: f.z * robot.speed }, content.field);
    stage.aimLight(rig.target.x, 0.4, rig.target.z, rig.wide);
    shared.uNoz.value.set(robot.nozzle.x, robot.nozzle.y, robot.nozzle.z, robot.suction * (full ? 0.35 : 1));
    shared.uNozR.value = BALANCE.suction.radius;
    shared.uBot.value.set(robot.pos.x, robot.pos.y, robot.pos.z, 0.56);
    shared.uPeekA.value.set(robot.pos.x, robot.pos.y + 0.42, robot.pos.z, rig.peek);
    shared.uPeekB.value.set(robot.nozzle.x, robot.nozzle.y + 0.12, robot.nozzle.z);
    this.lights(dt, full);
    this.publish(dt);
  }

  private pick(x: number, y: number): { x: number; z: number } | null {
    this.ray.setFromCamera(this.ndc.set(x, y), this.stage.camera);
    const { origin: o, direction: d } = this.ray.ray;
    // durchs Guckloch zielt man auf das, was dahinter liegt
    const over = this.rig.peek > 0.5 ? this.robot.pos.y + 2 : Infinity;
    const hit = this.stage.content.field.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 40, over);
    if (hit) return { x: hit.x, z: hit.z };
    if (d.y > -0.02) return null;
    const t = -o.y / d.y;
    return { x: o.x + d.x * t, z: o.z + d.z * t };
  }

  private vacuum(dt: number, full: boolean) {
    const { stage, robot } = this;
    const { dust, strands, tufts, bunnies } = stage;
    const S = BALANCE.suction;
    const n = robot.nozzle, p = this.prevNozzle;
    const pull = robot.suction * (full ? BALANCE.tank.fullPenalty : 1);
    let gained = 0;
    if (robot.suction > 0.05) {
      // Trichterrand: solange die Düse in der Luft schwebt, kommt unten kaum etwas an
      const lift = Math.max(0, n.y - robot.nozzleRest);
      const near = smoothstep(0.3, 0.06, lift), y = n.y + lift * 2;
      const len = Math.hypot(n.x - p.x, n.z - p.z);
      const steps = Math.max(1, Math.min(8, Math.ceil(len / (S.radius * 0.35))));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, x = p.x + (n.x - p.x) * t, z = p.z + (n.z - p.z) * t;
        gained += dust.suck(x, z, S.radius, (S.power * pull * near * dt) / steps, y).mg;
      }
      if (!full) strands.suck(n.x, n.z, S.radius * near, this.time);
      // Flusen fliegen sichtbar aus dem Randbereich in den Trichter
      this.tuftDebt += dt * 85 * pull * near;
      while (this.tuftDebt > 1) {
        this.tuftDebt--;
        const a = this.rng() * Math.PI * 2, r = S.radius * this.rng.range(0.7, 2.3);
        const x = n.x + Math.cos(a) * r, z = n.z + Math.sin(a) * r, m = dust.massAt(x, z), y = stage.content.field.at(x, z);
        if (this.rng() < m * 1.5 && Math.abs(y - robot.nozzleRest) < 0.6) tufts.toNozzle(x, y + dust.depthAt(x, z) * 0.7, z, this.time, 0.022 + 0.05 * m * this.rng.range(0.4, 1.3));
      }
    }
    robot.flow = damp(robot.flow, clamp01((gained / Math.max(dt, 1e-3)) * 0.13), 7, dt);
    p.copy(n);
    this.collect(gained);
    bunnies.update(dt, n, full ? robot.suction * 0.25 : robot.suction, { x: robot.pos.x, y: robot.pos.y, z: robot.pos.z, r: 0.42 }, {
      grab: () => {
        this.wow = 0.9;
        this.rig.shake(0.012);
      },
      eaten: (b, mg) => {
        this.collect(mg);
        robot.gulp(0.022 + b.r * 0.05);
        this.happy = 1.1;
        this.wow = 0;
        this.rig.shake(0.02);
        this.hud.toast('Wollmaus erwischt', mg);
      },
    });
  }

  private collect(mg: number) {
    const cap = BALANCE.tank.capacity;
    const before = this.tank;
    this.tank = Math.min(cap, this.tank + mg);
    if (before < cap && this.tank >= cap) {
      this.hud.toast('Tank voll. Zurück zum Depot!');
      this.hud.set({ hints: { ...this.hud.state.hints, dock: true } });
    }
  }

  private atDock = false;

  private dock(dt: number, cmd: RobotInput) {
    const { robot, stage } = this;
    const { dock } = stage.content;
    const dx = robot.pos.x - (dock.x - Math.sin(dock.yaw) * 0.2), dz = robot.pos.z - (dock.z - Math.cos(dock.yaw) * 0.2);
    this.atDock = Math.hypot(dx, dz) < 0.75;
    if (this.atDock && this.tank > 0 && !cmd.suck) {
      const m = Math.min(this.tank, BALANCE.tank.unloadRate * dt);
      this.tank -= m;
      this.bank += m;
      if (this.rng() < dt * 9) robot.gulp(0.012);
      if (this.tank <= 0) {
        this.happy = 1.4;
        this.hud.hintDone('dock');
      }
    }
    // Glas füllt sich, bleibt aber auch nach vielen Fuhren lesbar
    const level = 1 - Math.exp(-this.bank / 900);
    const j = dock.jar;
    const y = this.jar.scale.y / (j.h * 0.93);
    const next = damp(y, Math.max(0.004, level), 6, dt);
    this.jar.visible = this.bank > 0.5;
    this.jar.scale.set(j.r * 0.95, next * j.h * 0.93, j.r * 0.95);
  }

  /** Saubere Bauteile laufen wieder an. */
  private revive(dt: number) {
    const { stage, power } = this;
    const { dust, content, tufts, bunnies, strands } = stage;
    if (this.burst) {
      const b = this.burst, fan = this.fans.find((f) => f.spec.region === b.region)!;
      b.t += dt;
      const k = dust.thinRegion(b.region, Math.exp(-dt * 3.2));
      this.collect(k * 0.35);
      if (b.t > 0.5 && b.t < 1.9) tufts.burst(b.x, fan.spec.dustY, b.z, fan.spec.radius * 0.95, this.time, Math.round(dt * 55 + this.rng()));
      if (b.t > 0.6 && b.t - dt <= 0.6) {
        bunnies.blast(b.x, b.z, 4.2, 9);
        strands.clearCircle(b.x, b.z, fan.spec.radius, this.time);
        this.rig.shake(0.035);
      }
      if (b.t > 2.6) {
        dust.thinRegion(b.region, 0);
        this.burst = null;
      }
    }
    this.slow += dt;
    if (this.slow < 0.2) return;
    this.slow = 0;
    for (const s of content.spots) {
      if (this.done.has(s.id)) continue;
      let clean: number;
      if (s.region) clean = dust.regionCleaned(s.region);
      else {
        let a = 0, n = 0;
        for (let i = 0; i < 16; i++) {
          const r = s.r * Math.sqrt((i + 0.5) / 16), t = i * 2.4;
          a += dust.massAt(s.x + Math.cos(t) * r, s.z + Math.sin(t) * r);
          n++;
        }
        clean = 1 - a / n / 0.45;
      }
      if (clean < BALANCE.parts.reviveAt) continue;
      this.done.add(s.id);
      s.slots.forEach((slot, i) => power.turnOn(slot, s.power, 0.15 + i * 0.1 + (s.region ? 0.5 : 0)));
      const gain = s.region ? BALANCE.parts.fanBonus : BALANCE.parts.ledBonus;
      this.bank += gain;
      if (s.region) {
        const fan = this.fans.find((f) => f.spec.region === s.region);
        if (fan) {
          fan.running = true;
          this.burst = { region: s.region, t: 0, x: fan.spec.x, z: fan.spec.z };
        }
        this.happy = 2.2;
        this.hud.toast('Lüfter läuft wieder', gain);
      } else this.hud.toast(`${s.id} leuchtet wieder`, gain);
    }
    if (this.hud.state.done || dust.cleaned < BALANCE.areaDoneAt) return;
    // Der Lüfter ist der Höhepunkt: Ohne ihn gibt es kein Finale
    if (content.spots.some((s) => s.region && !this.done.has(s.id))) {
      if (!this.nudged) this.hud.toast('Fast fertig. Nur der Lüfter steht noch.');
      this.nudged = true;
    } else {
      this.hud.set({ done: true });
      this.finale = 0.001;
      this.show(true);
      content.finaleSlots.forEach((slot, i) => power.turnOn(slot, 0.9, 0.4 + i * 0.5));
      this.hud.toast('Bereich sauber', 250);
      this.bank += 250;
      this.happy = 4;
    }
  }

  /** Totale der ganzen Platine, bis wieder jemand steuert */
  private show(on: boolean) {
    if (on === this.showcase || (!on && this.finale < FINALE)) return;
    this.showcase = on;
    this.rig.overview(on, on ? 2.6 : 1.2);
  }

  /** Finale: Die Kamera zieht zurück, vom Lüfter aus läuft eine Druckwelle über die Platine. */
  private celebrate(dt: number) {
    if (this.finale <= 0) return;
    this.finale += dt;
    if (this.finale > FINALE - 1.5) this.hud.set({ summary: true });
    const { dust, strands, tufts, bunnies, content } = this.stage;
    const c = this.fans[0]?.spec ?? this.robot.pos;
    if (this.finale > 1.3 && this.sweep < 0) {
      this.sweep = 0;
      this.rig.shake(0.03);
    }
    this.stage.pipeline.exposure = content.grade.exposure * (1 + smoothstep(1, 14, this.sweep) * (0.12 + 0.28 * this.rig.wide));
    if (this.sweep >= 0 && this.sweep < 17) {
      this.sweep += dt * 6.5;
      dust.blowOff(c.x, c.z, this.sweep, Math.exp(-dt * 11));
      strands.clearCircle(c.x, c.z, this.sweep, this.time);
      bunnies.sweep(c.x, c.z, this.sweep);
      this.stage.shared.uOuter.value = 1 - smoothstep(6, 15, this.sweep);
      this.tuftDebt += dt * tufts.count * 0.8;
      while (this.tuftDebt > 1) {
        this.tuftDebt--;
        const a = this.rng() * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), x = c.x + dx * this.sweep, z = c.z + dz * this.sweep;
        if (content.field.inside(x, z) && dust.initialAt(x, z) > 0.15) tufts.fling(x, content.field.at(x, z) + 0.05, z, dx, dz, this.time);
      }
    }
  }

  toggleWipe() {
    const w = this.wipe;
    w.on = !w.on;
    w.from = this.input.pointer;
    this.input.sticks = !w.on;
    if (w.on) this.input.release();
    // Ist alles geschafft, vergleicht die Naht die ganze Platine
    if (w.on && this.hud.state.done) this.show(true);
    this.hud.set({ wiping: w.on });
  }

  /** Die Naht zwischen Vorher und Nachher folgt Maus oder Finger. */
  private updateWipe(dt: number) {
    const w = this.wipe, u = this.stage.shared.uWipe, mid = this.rig.target.x, half = 7 + 4 * this.rig.wide;
    if (!w.on && u.value < -900) return;
    if (u.value < -900) u.value = mid - half;
    if (!w.on) {
      u.value -= dt * 13;
      if (u.value < mid - half) u.value = -1000;
      return;
    }
    const p = this.input.pointer;
    const goal = p && p !== w.from ? (this.pick(p.x, p.y)?.x ?? mid) : mid;
    u.value = damp(u.value, clamp(goal, mid - half, mid + half), 7, dt);
  }

  private lights(dt: number, full: boolean) {
    const { stage, robot, power, col } = this;
    const { shared, content, dust } = stage;
    power.update(dt);
    if (content.displaySlot !== null) {
      if (this.finale > 2) showChase(shared.uPower.value, content.displaySlot, this.finale);
      else showNumber(shared.uPower.value, content.displaySlot, dust.cleaned * 100, 1);
    }
    if (this.finale > 0) {
      for (const s of content.finaleSlots) if (power.isOn(s) && this.finale > 2) power.set(s, 0.8 + 0.25 * Math.sin(this.finale * 1.1 + s));
    }
    const wake = this.intro > 1.7 ? (this.intro < 2.3 && Math.sin(this.intro * 60) > 0.2 ? 0.2 : 1) : 0;
    robot.power(wake, full);
    stage.beginGlows();
    const n = robot.nozzle;
    col.setRGB(1, 0.86, 0.62);
    stage.glow(n.x, n.y + 0.1, n.z, 1.25, col, wake * (0.035 + 0.2 * robot.suction));
    const f = robot.forward();
    col.setRGB(1, 0.9, 0.74);
    stage.glow(robot.pos.x + f.x * 0.95, robot.pos.y + 0.3, robot.pos.z + f.z * 0.95, 2.1, col, wake * 0.16);
    const lit = content.spots
      .filter((s) => power.level(s.slots[0]) > 0.05)
      .map((s) => ({ s, d: Math.hypot(s.x - this.rig.target.x, s.z - this.rig.target.z) }))
      .sort((a, b) => a.d - b.d);
    for (const { s } of lit) {
      const big = s.region ? 1 : 0;
      col.set(s.color);
      stage.glow(s.x, s.y + 0.1 + big * 0.35, s.z, big ? 3.4 : 0.9, col, power.level(s.slots[0]) * (big ? 0.55 : 0.035));
    }
  }

  private pub = 0;

  private publish(dt: number) {
    if (this.started && !this.hud.state.done) this.played += dt;
    this.pub += dt;
    if (this.pub < 0.09) return;
    this.pub = 0;
    const c = this.stage.dust.cleaned;
    this.hud.set({
      tank: Math.round(this.tank), bank: Math.round(this.bank), cleaned: c > 0.998 ? 1 : Math.floor(c * 1000) / 1000,
      seconds: Math.floor(this.played), atDock: this.atDock, touch: this.input.touch || (this.hud.state.touch && !this.input.cursor),
    });
  }

  /** Wegweiser zum Depot in CSS-Pixeln, sobald der Tank fast voll ist */
  dockMarker(): { x: number; y: number; angle: number } | null {
    if (this.atDock || this.showcase || this.tank < BALANCE.tank.capacity * 0.92) return null;
    const { dock } = this.stage.content, { w, h } = this.css;
    const v = this.mark.set(dock.x, 1.7, dock.z).project(this.stage.camera);
    const behind = v.z > 1 ? -1 : 1;
    const sx = (v.x * behind * 0.5 + 0.5) * w, sy = (0.5 - v.y * behind * 0.5) * h;
    const x = clamp(sx, 74, w - 74);
    // an den Seiten unterhalb von Tankanzeige und Depotstand bleiben
    const top = x > 190 && x < w - 170 ? 90 : h > 480 ? 260 : 184;
    const y = clamp(sy, top, Math.max(top, h - 120));
    const off = Math.hypot(sx - x, sy - y);
    return { x, y, angle: off > 12 || behind < 0 ? Math.atan2(sy - y, sx - x) - Math.PI / 2 : 0 };
  }

  private readonly mark = new THREE.Vector3();

  draw(target: THREE.WebGLRenderTarget | null = null) {
    this.stage.pipeline.fade = this.calm ? 1 : smoothstep(0, 0.8, this.intro);
    this.stage.render(this.rig.focus, this.aperture, this.rig.target, target);
  }

  // ---- Prüfwerkzeuge ---------------------------------------------------------------

  /** Freie Kamera für Testbilder */
  view(w: number, h: number, pos: [number, number, number], target: [number, number, number], fov = 32, aperture = APERTURE) {
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    const s = this.stage;
    s.setSize(w, h);
    s.camera.fov = fov;
    s.camera.position.set(...pos);
    s.camera.lookAt(...target);
    s.camera.updateProjectionMatrix();
    const t = new THREE.Vector3(...target);
    s.aimLight(t.x, 0.4, t.z);
    s.render(s.camera.position.distanceTo(t), aperture, t);
    return this.renderer.info.render.triangles;
  }

  get stats() {
    const i = this.renderer.info;
    return { fps: this.fps, calls: i.render.calls, tris: i.render.triangles, quality: this.q.name, scale: this.scale, eased: this.stage.eased, size: this.stage.pipeline.size.toArray(), tank: this.tank, bank: this.bank, cleaned: clamp01(this.stage.dust.cleaned) };
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.resize.disconnect();
    this.input.dispose();
    this.robot.dispose();
    for (const f of this.fans) f.dispose();
    for (const t of this.trash) t.dispose();
    this.stage.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
