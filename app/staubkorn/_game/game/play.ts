import * as THREE from 'three';
import type { CaseContent, Machine } from '../cases/caseTypes';
import { AIRED, BALANCE, LOOPS, MACHINES, UPGRADES, type UpgradeId } from '../config/balance';
import { clamp01, damp, makeRng, Noise2, smoothstep } from '../core/math';
import { Marks } from '../fx/marks';
import { Puffs } from '../fx/puffs';
import { JarFill } from '../dust/jarFill';
import { MeshBuilder } from '../build/meshBuilder';
import { makeGlassMaterial } from '../render/glass';
import { DOG_NAME, MiniKit, type MiniGeometry } from '../robot/minis';
import { ROPE, type RobotGeometry } from '../robot/model';
import { armReach, RIM, Robot, type RobotInput } from '../robot/robot';
import { DriveMap } from '../world/driveMap';
import type { Rect } from '../world/heightfield';
import type { Level } from '../world/levels';
import { Nav } from '../world/nav';
import { Air, bunch, bunnyRadius } from './air';
import { Dog } from './dog';
import { Economy, type Levels, UPGRADE_IDS } from './economy';
import { FanFx, MoverFx } from './fanFx';
import { type Find, Finds } from './finds';
import { type Goal, nextGoal } from './goals';
import { HELPER_RADIUS, Helpers } from './helpers';
import type { HudStore } from './hud';
import { WaterLoop } from './loop';
import { Machines } from './machines';
import { PowerBank, showChase, showNumber } from './power';
import { type Hop, type Ride, Ropes } from './ropes';
import { dustyAgain, packDust, type SaveData, unpackDust } from './save';
import type { Stage } from './stage';
import { type Trouble, type TroubleKind, Troubles } from './trouble';
import { Turbo } from './turbo';
import type { Field } from './walker';

/** Düse und Tank wachsen mit dem Ausbau */
const NOZZLE = [1, 1.1, 1.2, 1.32, 1.44, 1.56];
/** Dauer des Finales, bevor man wieder steuern darf */
const FINALE = 6;
const GOLD = new THREE.Color(1, 0.78, 0.2);

const TROUBLE: Record<TroubleKind, { late: string; done: string; over: string }> = {
  short: { late: 'Stromausfall! Saug die Stelle frei', done: 'Kurzschluss behoben', over: 'Der Strom ist wieder da' },
  heat: { late: 'Überhitzt! Der Ertrag bricht ein', done: 'Hitze zieht ab', over: 'Die Hitze hat sich verzogen' },
  fall: { late: '', done: 'Lawine weggeräumt', over: 'Die Lawine ist vorbei' },
  leak: { late: 'Wasser am Strom! Saug die Pfütze auf', done: 'Leck trockengelegt', over: 'Die Pfütze ist verdunstet' },
};

/** Was das Spiel von Kamera und Bild möchte */
export interface PlayHost {
  hud: HudStore;
  shake: (amount: number) => void;
  /** Kurz den ganzen PC zeigen, Sekunden */
  glance: (seconds: number) => void;
  /** Faktor auf allen Ertrag aus der Werkstatt */
  gain: () => number;
  /** Ausbau, mit dem der Roboter mindestens beginnt */
  start: Partial<Levels>;
}

/** Stelle, die noch zu putzen ist; `level`: Etage, von der aus sie gewählt wurde */
interface Rest {
  x: number;
  z: number;
  k: number;
  level: Level;
}

/** Druckwelle, die einen Bereich oder am Ende alles sauber fegt */
interface Wave {
  zone: number;
  x: number;
  z: number;
  r: number;
}

/** Luftstoß eines anlaufenden Lüfters: fegt sein Rechteck von +x nach −x leer */
interface Gust {
  rect: Rect;
  x: number;
  wait: number;
  mg: number;
}

/** Spielregeln eines Cases: Saugen, Ertrag, Ausbau, Maschinen, Helfer, Ereignisse, Finale. */
export class Play {
  readonly eco = new Economy();
  readonly content: CaseContent;
  readonly robot: Robot;
  readonly map: DriveMap;
  readonly nav: Nav;
  readonly power: PowerBank;
  readonly machines: Machines;
  readonly ropes: Ropes;
  readonly finds: Finds;
  readonly air: Air;
  readonly troubles: Troubles;
  readonly helpers: Helpers;
  readonly puffs: Puffs;
  readonly marks = new Marks();
  readonly turbo: Turbo | null;
  readonly loop: WaterLoop | null;
  dog: Dog | null = null;
  readonly zones = new Set<number>();
  finished = false;
  /** Sekunden seit Beginn des Finales, 0 = noch nicht, bleibt danach stehen */
  finale = 0;
  /** Spielzeit bis zum Abschluss */
  played = 0;
  atDock = false;
  goal: Goal | null = null;
  ride: Ride | null = null;
  /** Ereignisse und Uhren stehen still (Menü offen) */
  hold = false;
  time = 0;
  private readonly field: Field;
  private readonly kit: MiniKit;
  private readonly waves: Wave[] = [];
  private readonly gusts: Gust[] = [];
  private readonly loose: { m: Machine; t: number }[] = [];
  private readonly rng = makeRng(4711);
  private readonly noise = new Noise2(4712);
  private readonly prevNozzle = new THREE.Vector3();
  private readonly jar: THREE.Mesh;
  private readonly tether: THREE.Mesh;
  private readonly trash: { dispose(): void }[] = [];
  private tuftDebt = 0;
  private wade = 0;
  private slow = 0;
  private wow = 0;
  private happy = 0;
  private fresh = 12;
  /** Fegt beim Finale von der Front nach hinten (Welt x), Infinity = ruht */
  private front = Infinity;
  private shot = 0;
  private spot: Rest | null = null;
  private readonly home = new THREE.Vector3();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly c = new THREE.Vector3();

  constructor(readonly stage: Stage, private readonly host: PlayHost, geo: { robot: RobotGeometry; minis: MiniGeometry }) {
    const { content, q, shared, scene, dust } = stage, fine = q.name !== 'low';
    this.content = content;
    this.robot = new Robot(shared, geo.robot, stage.tufts.tex, { clearcoat: q.clearcoat, fine });
    this.map = new DriveMap(content.field);
    const seeds = [content.start, ...content.anchors.flatMap((a) => [a.a, a.b])];
    dust.setReachable(this.map.reachable(seeds, { radius: BALANCE.robot.radius, rim: RIM, suction: BALANCE.suction.radius, reachUp: BALANCE.suction.reachUp, reach: armReach }));
    this.nav = new Nav(this.map, HELPER_RADIUS, seeds, content.levels);

    this.power = new PowerBank(shared.uPower.value);
    for (const [slot, p] of content.always) this.power.set(slot, p);
    const fans = content.fans.map((f, i) => new FanFx(shared, f, stage.rotors[i]));
    this.machines = new Machines(stage, this.power, fans, (content.movers ?? []).map((v, i) => new MoverFx(v, stage.movers[i])));
    this.turbo = content.turbo ? new Turbo(content.turbo, shared.uPower.value) : null;
    this.loop = content.loop ? new WaterLoop(shared, content.loop) : null;
    this.ropes = new Ropes(content.anchors, content.levels, this.nav, stage.setMaterial);
    this.finds = new Finds(stage, stage.setMaterial);
    this.puffs = new Puffs(shared, q.name === 'low' ? 150 : 320);
    this.air = new Air(stage, this.puffs);
    this.troubles = new Troubles(stage, this.puffs, this.marks, (run) => !!this.loop && this.loop.front[run] >= this.loop.loop.sections[run].length);
    this.kit = new MiniKit(shared, geo.minis, q.clearcoat);
    this.field = { stage, map: this.map, nav: this.nav, ropes: this.ropes, player: this.robot.pos, closed: (x, z) => this.blocked(x, z) };
    this.helpers = new Helpers(this.field, this.kit);

    // Glas am Depot
    const j = content.dock.jar;
    const glass = makeGlassMaterial(shared, { tint: new THREE.Color(0.82, 0.92, 0.96), density: 0.06 });
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(j.r, j.r, j.h, 48, 1, true), glass);
    shell.position.set(j.x, j.y + j.h / 2, j.z);
    shell.renderOrder = 5;
    const fill = new JarFill(shared, 4.3);
    this.jar = fill.mesh;
    this.jar.position.set(j.x, j.y + 0.03, j.z);
    // Karabinerseil: ein Zylinder der Länge 1, wird gestreckt
    const m = new MeshBuilder();
    m.use(ROPE).cyl(0.016, 1, { seg: 8, bevel: 0 });
    this.tether = new THREE.Mesh(m.build(), stage.setMaterial);
    this.tether.visible = false;
    this.tether.castShadow = true;

    scene.add(this.robot.root, shell, this.jar, this.tether, this.ropes.group, this.finds.group, this.helpers.group, this.puffs.mesh, this.marks.mesh, ...fans.map((f) => f.disc));
    this.trash.push(glass, shell.geometry, fill, this.tether.geometry, this.robot, this.ropes, this.finds, this.puffs, this.marks, this.troubles, this.helpers, this.kit, ...fans);
    this.robot.place(content.start.x, content.start.z, content.start.yaw, content.field.at(content.start.x, content.start.z));
    this.prevNozzle.copy(this.robot.nozzle);
    this.equip();
    this.refit(true);
  }

  /** Vorteile aus der Werkstatt gelten von Anfang an */
  private equip() {
    const { level } = this.eco;
    for (const id of UPGRADE_IDS) level[id] = Math.max(level[id], Math.min(UPGRADES[id].price.length, this.host.start[id] ?? 0));
    Object.assign(this.eco.base, this.host.start);
  }

  get level() {
    return this.ride?.level ?? this.content.levels.at(this.robot.pos.z);
  }

  /** mg pro Sekunde, die von selbst hereinkommen */
  get rate() {
    return this.machines.rate * (this.finished ? BALANCE.finishedFactor : 1) * this.troubles.factor * this.host.gain();
  }

  /** mg pro Sekunde, während das Spiel zu ist, noch ohne den Ausbau der Werkstatt: Der gilt auch, wenn er später gekauft wird */
  get offlineRate() {
    const O = BALANCE.offline;
    return this.machines.rate * (this.finished ? BALANCE.finishedFactor * O.finished : O.open);
  }

  /** Durchfahrten sind zu, solange dort Wollmäuse klemmen */
  private blocked(x: number, z: number) {
    return this.robot.blockers.some((b) => Math.hypot(b.x - x, b.z - z) < b.r * 0.8 + HELPER_RADIUS);
  }

  // ---- Ein Schritt ---------------------------------------------------------------

  step(dt: number, time: number, cmd: RobotInput) {
    this.time = time;
    const { stage, robot, eco, puffs, marks } = this, { bunnies, content } = stage;
    marks.begin();
    robot.blockers = bunnies.list.filter((b) => b.alive && b.stuck);
    robot.top = eco.speed * (this.turbo?.speed ?? 1);
    robot.wind = robot.flying ? 0 : stage.wind.at(robot.pos.x, robot.pos.z);
    robot.fill = eco.tank / eco.capacity;
    this.wow = Math.max(0, this.wow - dt);
    this.happy = Math.max(0, this.happy - dt);
    robot.mood = this.wow > 0 ? 'wow' : this.happy > 0 ? 'happy' : eco.full ? 'full' : cmd.suck ? 'busy' : 'normal';
    if (this.ride) {
      cmd.suck = false;
      this.fly(dt);
    }
    robot.update(dt, time, cmd, this.map, stage.dust);
    if (robot.bump > 0.85) this.host.shake(0.02 * robot.bump);
    const { y, z } = this.level;
    robot.lift.set(0, y, z);
    this.home.copy(robot.pos).add(robot.lift);

    this.vacuum(dt);
    this.dock(dt);
    // Ein fertiger PC zahlt ins gemeinsame Glas, siehe jar.ts
    if (!this.finished) this.eco.earn(this.rate * dt);
    this.crew(dt);
    this.air.update(dt, time, {
      loose: (mg, x, z, dx, dz) => this.scatter(mg, x, z, dx, dz),
      hit: (t) => {
        const gain = AIRED[this.content.id]?.[t.id] ?? 100;
        this.reward(`${t.name} freigepustet`, gain);
        this.happy = 1.6;
      },
    });
    this.trouble(dt);
    this.troubles.flood(dt, time);
    this.splash(dt);
    this.revive(dt);
    this.sweep(dt);
    this.finds.update(dt, time, this.home, (f) => this.discover(f));
    this.machines.update(dt, time);
    this.ropes.update(dt);
    this.breeze(dt);
    this.rush(dt);
    this.stream(dt);
    if (!this.finished && !this.hold) this.played += dt;
    if (this.finale > 0 && this.finale < 60) this.finale += dt;
    if (this.finale > 2 && this.finale < 14) showChase(stage.shared.uPower.value, content.display, this.finale);
    else showNumber(stage.shared.uPower.value, content.display, stage.dust.cleaned * 100, this.power.dim);
    const p = this.dog?.pointing;
    if (p?.state === 'verborgen') {
      const w = content.levels.toWorld(this.a.set(p.item.x, content.field.at(p.item.x, p.item.z) + 0.34, p.item.z));
      marks.ring(w.x, w.y, w.z, 0.62, GOLD, 1, 0.6 + 0.4 * Math.sin(time * 6));
    }
    this.troubles.mark(time);
    marks.end();
    puffs.idle(time);
  }

  private vacuum(dt: number) {
    const { stage, robot, eco, time } = this, { dust, strands, tufts, bunnies } = stage;
    const n = robot.nozzle, p = this.prevNozzle, full = eco.full, R = eco.radius;
    const pull = robot.suction * (full ? BALANCE.tank.fullPenalty : 1), boost = this.turbo?.power ?? 1;
    let gained = 0, extra = 0;
    if (robot.suction > 0.05 && !robot.flying) {
      // Trichterrand: solange die Düse in der Luft schwebt, kommt unten kaum etwas an
      const lift = Math.max(0, n.y - robot.nozzleRest);
      const near = smoothstep(0.3, 0.06, lift), y = n.y + lift * 2;
      const steps = Math.max(1, Math.min(8, Math.ceil(Math.hypot(n.x - p.x, n.z - p.z) / (R * 0.35))));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, x = p.x + (n.x - p.x) * t, z = p.z + (n.z - p.z) * t;
        const mg = dust.suck(x, z, R, (eco.power * boost * pull * near * dt) / steps, y).mg;
        gained += mg;
        extra += mg * this.troubles.bonus(x, z);
      }
      if (!full) strands.suck(n.x, n.z, R * near, time);
      this.sip(dt, n, R, eco.power * boost * robot.suction * near);
      // Flusen fliegen sichtbar aus dem Randbereich in den Trichter
      this.tuftDebt += dt * 85 * pull * near;
      while (this.tuftDebt > 1) {
        this.tuftDebt--;
        const a = this.rng() * Math.PI * 2, r = R * this.rng.range(0.7, 2.3);
        const x = n.x + Math.cos(a) * r, z = n.z + Math.sin(a) * r, m = dust.massAt(x, z), y = stage.content.field.at(x, z);
        if (this.rng() < m * 1.5 && Math.abs(y - robot.nozzleRest) < 0.6) tufts.toNozzle(x, y + dust.depthAt(x, z) * 0.7, z, time, 0.022 + 0.05 * m * this.rng.range(0.4, 1.3));
      }
    }
    robot.flow = damp(robot.flow, clamp01((gained / Math.max(dt, 1e-3)) * 0.13), 7, dt);
    p.copy(n);
    this.collect(gained + extra);
    const mouth = { x: n.x, y: robot.flying ? -100 : n.y, z: n.z, suction: full ? robot.suction * 0.25 : robot.suction, maxR: 9 };
    bunnies.update(dt, [mouth, ...this.helpers.list.map((h) => h.mouth)], { x: robot.pos.x, y: robot.flying ? -100 : robot.pos.y, z: robot.pos.z, r: 0.42 }, stage.wind, {
      grab: (_, sink) => {
        if (sink) return;
        this.wow = 0.9;
        this.host.shake(0.012);
      },
      eaten: (b, mg, sink) => {
        const helper = this.helpers.list[sink - 1];
        if (helper) {
          helper.load += mg;
          return;
        }
        this.collect(mg);
        robot.gulp(0.022 + b.r * 0.05);
        this.happy = 1.1;
        this.wow = 0;
        this.host.shake(0.02);
        this.pop(`+${Math.round(mg * this.host.gain())}`, this.home);
      },
    });
  }

  /** Pfütze aufschlürfen: Das Wasser strömt zur Düse und fliegt in dicken Tropfen hinein. Dafür braucht es keinen Platz im Tank */
  private sip(dt: number, n: THREE.Vector3, r: number, power: number) {
    const { troubles, puffs, rng, content, time } = this, sip = BALANCE.event.leak.sip, got = troubles.sip(n.x, n.z, r * 1.25, 1 - Math.exp(-power * sip * dt));
    if (got <= 0) return;
    const w = content.levels.toWorld(this.a.copy(n));
    for (let k = Math.min(3, got * 60 + dt * 14); k > 0; k--) {
      if (rng() > k) continue;
      const a = rng() * Math.PI * 2, d = r * rng.range(0.5, 1.3), life = rng.range(0.1, 0.2), dx = Math.cos(a) * d, dz = Math.sin(a) * d, y = content.field.at(n.x, n.z) + 0.1 - n.y;
      puffs.add({ kind: 5, x: w.x + dx, y: w.y + y, z: w.z + dz, vx: -dx / life, vy: (0.16 - y) / life, vz: -dz / life, life, size: rng.range(0.03, 0.075), grow: 0.6 }, time);
    }
    if (rng() < dt * 9) troubles.puddle!.stir(n.x + rng.range(-0.2, 0.2), n.z + rng.range(-0.2, 0.2), 0.34, time);
    if (rng() < dt * 7) this.robot.gulp(0.01);
  }

  /** Räder im Wasser: Wellen und Spritzer */
  private splash(dt: number) {
    const { robot, puffs, home, time, troubles: { puddle } } = this;
    if (!puddle || robot.flying || Math.abs(robot.speed) < 0.6 || puddle.at(robot.pos.x, robot.pos.z) < 0.04) return;
    this.wade += dt * Math.abs(robot.speed);
    if (this.wade < 0.75) return;
    this.wade = 0;
    puddle.stir(robot.pos.x, robot.pos.z, 0.3, time);
    puffs.splash(home.x, home.y + 0.1, home.z, 3, 0.7 + 0.1 * Math.abs(robot.speed), time, home.y);
  }

  private pop(text: string, at: THREE.Vector3) {
    this.host.hud.pop(text, at.x, at.y + 1.1, at.z);
  }

  private collect(mg: number) {
    const { eco } = this, before = eco.full;
    mg *= this.host.gain();
    const got = Math.min(mg, eco.capacity - eco.tank);
    eco.tank += got;
    if (!before && eco.full) this.host.hud.toast('Tank voll');
  }

  private reward(text: string, gain: number) {
    this.eco.earn(gain);
    this.host.hud.toast(text, gain);
  }

  private dock(dt: number) {
    const { robot, eco, content } = this, { dock } = content;
    const dx = robot.pos.x - (dock.x - Math.sin(dock.yaw) * 0.2), dz = robot.pos.z - (dock.z - Math.cos(dock.yaw) * 0.2);
    this.atDock = !robot.flying && Math.hypot(dx, dz) < 0.85;
    if (this.atDock && eco.tank > 0) {
      const mg = Math.min(eco.tank, Math.max(BALANCE.tank.unloadMin, eco.capacity / BALANCE.tank.unloadTime) * dt);
      eco.tank -= mg;
      eco.earn(mg);
      if (this.rng() < dt * 9) robot.gulp(0.012);
      if (eco.tank <= 0) this.happy = 1.2;
    }
    // Glas zeigt das Guthaben, bleibt aber auch nach vielen Fuhren lesbar
    const j = dock.jar, next = damp(this.jar.scale.y / (j.h * 0.93), Math.max(0.004, 1 - Math.exp(-eco.bank / 900)), 6, dt);
    this.jar.visible = eco.bank > 0.5;
    this.jar.scale.set(j.r * 0.95, next * j.h * 0.93, j.r * 0.95);
  }

  /** Helfer und Hund */
  private crew(dt: number) {
    const { troubles, time } = this, t = troubles.now;
    const slow = this.machines.dark ? 1 : t?.kind === 'heat' && t.phase === 'zuSpaet' ? 0.5 : 0;
    this.eco.earn(this.helpers.update(dt, time, slow) * this.host.gain());
    this.dog?.update(dt, time, this.finds, () => this.host.hud.toast(`${DOG_NAME} hat etwas gewittert`));
  }

  /** Gelöster Staub ballt sich zu Wollmäusen zusammen */
  private scatter(mg: number, x: number, z: number, dx: number, dz: number) {
    const { bunnies, content } = this.stage, { rng } = this, area = content.levels.at(z).rect;
    for (const part of bunch(mg)) {
      const px = Math.min(area.x1 - 0.8, Math.max(area.x0 + 0.8, x + rng.range(-0.9, 0.9))), pz = Math.min(area.z1 - 0.8, Math.max(area.z0 + 0.8, z + rng.range(-0.9, 0.9)));
      bunnies.add(px, pz, bunnyRadius(part), { mg: part, vx: dx * rng.range(2, 5), vz: dz * rng.range(2, 5), vy: rng.range(1, 3) });
    }
  }

  private discover(f: Find) {
    const gain = f.pointed ? BALANCE.find.dogGain : BALANCE.find.gain;
    this.reward(f.item.name, gain);
    this.happy = 2;
    this.dog?.praise(f);
    const w = this.content.levels.toWorld(this.a.set(f.item.x, this.content.field.at(f.item.x, f.item.z) + 0.8, f.item.z));
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      this.puffs.add({ kind: 4, x: w.x, y: w.y, z: w.z, vx: Math.cos(a) * 1.6, vz: Math.sin(a) * 1.6, vy: this.rng.range(0.4, 2.2), life: this.rng.range(0.6, 1.3), size: this.rng.range(0.09, 0.2), drag: 2 }, this.time);
    }
  }

  /** Neue Wollmäuse wehen von der Front herein */
  private breeze(dt: number) {
    const { stage, rng, robot } = this, B = BALANCE.bunny;
    stage.wind.update(dt);
    if (stage.wind.level < 0.2 || this.hold) return;
    this.fresh -= dt;
    if (this.fresh > 0) return;
    this.fresh = rng.range(...B.freshEvery);
    const { rect } = this.content.levels.at(robot.pos.z), r = rng.range(0.3, 0.52);
    for (let i = 0; i < 12; i++) {
      const x = rect.x1 - 0.9, z = rng.range(rect.z0 + 1.2, rect.z1 - 1.2);
      // Nur dort, wo auch wirklich ein Lüfter bläst
      if (this.content.field.maxAround(x, z, r) > 0.3 || stage.wind.at(x, z) <= 0) continue;
      stage.bunnies.add(x, z, r, { life: B.freshLife, mg: B.mgPerRadius * r * B.freshFactor, vx: -4 });
      return;
    }
  }

  /** Turbotaste: Funken stieben von den Rädern, solange er läuft */
  private rush(dt: number) {
    const { turbo, robot, rng, machines } = this;
    if (!turbo) return;
    const live = machines.on.has(turbo.key.machine) && !machines.dark;
    if (turbo.update(dt, this.time, robot.flying ? null : robot.pos, live, this.power.dim)) {
      this.host.hud.toast('Turbo läuft');
      this.host.shake(0.05);
      this.happy = 2;
    }
    if (turbo.left <= 0 || Math.abs(robot.speed) < 1.5 || robot.flying) return;
    for (let n = dt * 46; n > 0; n--) {
      if (rng() > n) continue;
      const f = robot.forward(), side = (rng() < 0.5 ? -1 : 1) * 0.3, { x, y, z } = this.home, s = rng.range(2, 6);
      this.puffs.add({
        kind: 3, x: x - f.x * 0.34 - f.z * side, y: y + 0.06, z: z - f.z * 0.34 + f.x * side, vx: -f.x * s + rng.range(-1, 1), vz: -f.z * s + rng.range(-1, 1), vy: rng.range(1, 4.5),
        life: rng.range(0.18, 0.45), size: rng.range(0.018, 0.036), drag: 1, fall: 26,
      }, this.time, y + 0.02);
    }
  }

  /** Wasserkreislauf: Wo es ins leere Rohr schießt, fliegt der Staub davon */
  private stream(dt: number) {
    const { loop, machines, rng, puffs, time } = this;
    if (!loop) return;
    const before = loop.closed;
    loop.update(dt, (id) => machines.on.has(id), machines.dark ? 0 : 1);
    const at = loop.tip(this.a);
    if (at) for (let n = dt * 26; n > 0; n--) {
      if (rng() > n) continue;
      const a = rng() * Math.PI * 2, r = 0.7;
      puffs.add({ kind: 0, x: at.x + Math.cos(a) * r * 0.7, y: at.y + rng.range(-0.2, r), z: at.z + Math.sin(a) * r * 0.7, vx: Math.cos(a) * 1.4, vy: rng.range(-0.6, 0.8), vz: Math.sin(a) * 1.4, life: rng.range(0.9, 1.9), size: rng.range(0.3, 0.62), grow: 2.4, drag: 1.6, fall: 1.1 }, time);
    }
    if (before || !loop.closed) return;
    this.reward(loop.loop.done, LOOPS[this.content.id] ?? 0);
    this.happy = 2.6;
    this.host.glance(3.6);
  }

  // ---- Maschinen, Bereiche, Finale -------------------------------------------------

  private revive(dt: number) {
    const { machines, stage, air, zones, content } = this, { dust } = stage;
    // Was anläuft, schüttelt den Reststaub ab
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const l = this.loose[i];
      l.t += dt;
      if (l.t < 0.5) continue;
      if ('region' in l.m.by) dust.thinRegion(l.m.by.region, Math.exp(-dt * 5));
      if (l.t > 1.9) this.loose.splice(i, 1);
    }
    this.slow += dt;
    if (this.slow < 0.2) return;
    this.slow = 0;
    for (const m of machines.list) {
      if (machines.on.has(m.id) || !('air' in m.by ? air.aired.has(m.by.air) : machines.progress(m) >= 1)) continue;
      this.startUp(m);
    }
    for (const { id, name } of content.zones) {
      if (zones.has(id) || dust.zoneCleaned(id) < BALANCE.zoneDoneAt) continue;
      zones.add(id);
      this.waves.push({ zone: id, x: this.robot.pos.x, z: this.robot.pos.z, r: 0 });
      this.reward(`${name} ist sauber`, BALANCE.zoneBonus);
      this.happy = 2.4;
    }
    if (!this.finished && !this.ride && !this.troubles.now && !this.waves.length && zones.size === content.zones.length && machines.on.size === machines.list.length && (this.loop?.closed ?? true)) this.finish();
    this.goal = nextGoal(this);
  }

  private startUp(m: Machine) {
    const { stage, rng, time } = this, { x, z } = m.at, y = this.content.field.at(x, z);
    this.machines.start(m);
    this.loose.push({ m, t: 0 });
    this.reward(m.done, MACHINES[this.content.id]?.[m.id]?.gain ?? 0);
    this.happy = 2.2;
    if ('region' in m.by) stage.tufts.burst(x, y + 0.1, z, 1.2, time + 0.5, 34);
    if (m.rgb) this.host.glance(3.4);
    if (m.sweep) this.gusts.push({ rect: m.sweep, x: m.sweep.x1 + 1, wait: 1.1, mg: 0 });
    if (m.gates) {
      // Der Luftstoß löst, was in den Durchfahrten klemmt
      for (const g of this.content.gates) {
        stage.bunnies.blast(g.x + 1.4, g.z, 3.4, 11, { x: -1, z: 0 });
        const w = this.content.levels.toWorld(this.a.set(g.x, 0.4, g.z));
        this.puffs.cloud(w.x, w.y, w.z, 1.6, 16, time, 0);
      }
      this.host.shake(0.04);
    }
    if (!this.troubles.awake) this.troubles.wait = rng.range(38, 52);
    this.troubles.awake = true;
  }

  private finish() {
    this.finished = true;
    this.finale = 0.001;
    this.happy = 5;
    this.reward(`${this.content.name} ist blitzsauber`, BALANCE.finaleBonus);
  }

  /** Reinigungswellen: ringförmig durch einen Bereich, beim Finale von der Front durch das ganze Gehäuse */
  private sweep(dt: number) {
    const { stage, rng, time, content } = this, { dust, strands, tufts, bunnies, shared } = stage, { field } = content;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.r += dt * 9;
      const inside = (x: number, z: number) => Math.hypot(x - w.x, z - w.z) < w.r;
      dust.blowOff(inside, Math.exp(-dt * 11), w.zone);
      strands.clear((x, z) => field.zone[field.index(x, z)] === w.zone && inside(x, z), time, true);
      this.tuftDebt += dt * 170;
      while (this.tuftDebt > 1) {
        this.tuftDebt--;
        const a = rng() * Math.PI * 2, x = w.x + Math.cos(a) * w.r, z = w.z + Math.sin(a) * w.r;
        if (field.inside(x, z) && field.zone[field.index(x, z)] === w.zone && dust.initialAt(x, z) > 0.15) tufts.fling(x, field.at(x, z) + 0.05, z, Math.cos(a), Math.sin(a), time, 0.8);
      }
      if (w.r > 44) this.waves.splice(i, 1);
    }

    this.gust(dt);

    // Kulisse: Der Schleier an der Wand folgt dem Fortschritt, am Ende verschwindet alles
    const v = shared.uVeil.value, over = this.finale > 1.2;
    v[0] = Math.min(v[0], damp(v[0], over ? 0 : 1 - 0.75 * dust.cleaned, over ? 1.6 : 0.6, dt));
    for (const m of content.machines) if (m.veil !== undefined && this.machines.on.has(m.id)) v[m.veil] = damp(v[m.veil], 0, 0.5, dt);
    if (over) for (let i = 1; i < v.length; i++) v[i] = damp(v[i], 0, i === 7 ? 1.1 : 1.6, dt);
    this.machines.party = damp(this.machines.party, this.finale > 1 && this.finale < 24 ? 1 : 0, 1.4, dt);
    if (this.finale > 1.3 && this.front === Infinity) {
      this.front = content.rect.x1 + 1;
      this.host.shake(0.03);
    }
    if (this.front > content.rect.x0 - 2 && this.front < Infinity) {
      this.front -= dt * 12;
      const x0 = this.front, hit = (x: number, z: number) => x > x0 + Math.sin(z * 0.9) * 0.8;
      dust.blowOff(hit, Math.exp(-dt * 10));
      strands.clear(hit, time, true);
      bunnies.sweep(x0 + 8, 6, hit);
      this.tuftDebt += dt * tufts.count * 0.9;
      while (this.tuftDebt > 1) {
        this.tuftDebt--;
        const z = rng.range(content.rect.z0, content.rect.z1);
        if (field.inside(x0, z) && dust.initialAt(x0, z) > 0.15) tufts.fling(x0, field.at(x0, z) + 0.05, z, -1, rng.range(-0.3, 0.3), time);
      }
    }
  }

  /** Ein Lüfter läuft an und fegt seine Bahn: vorn weg eine Wand aus Staub, liegen bleibt nur, was im Windschatten steckt */
  private gust(dt: number) {
    const { stage: { dust, strands, tufts, bunnies }, content: { field, levels }, rng, time, puffs, noise } = this;
    for (let i = this.gusts.length - 1; i >= 0; i--) {
      const g = this.gusts[i], { rect: r } = g;
      if ((g.wait -= dt) > 0) continue;
      g.x -= dt * 13;
      const front = (z: number) => g.x + Math.sin(z * 0.9 + g.x * 0.2) * 0.9 + Math.sin(z * 2.3) * 0.35;
      const hit = (x: number, z: number) => {
        if (z < r.z0 || z > r.z1 || x < r.x0 || x > r.x1 || x < front(z)) return false;
        // Zum Rand der Bahn hin und in Schwaden bleibt etwas liegen
        const lazy = noise.fbm(x * 0.34, z * 0.8, 3) * 0.9 + noise.get(x * 2.1, z * 2.6) * 0.16;
        if ((r.z1 - z) * 0.42 + lazy < 0.35 || lazy < -0.27) return false;
        const h = field.at(x, z) + 0.28;
        return !(field.at(x + 0.45, z) > h || field.at(x + 0.95, z) > h + 0.2 || field.at(x + 1.6, z) > h + 0.5);
      };
      g.mg += dust.blowOff(hit, Math.exp(-dt * 10), 0, { ...r, x0: g.x - 1.5, x1: Math.min(r.x1, g.x + 7) });
      strands.clear(hit, time, true);
      bunnies.blast(g.x, (r.z0 + r.z1) / 2, (r.z1 - r.z0) / 2, dt * 60, { x: -1, z: 0 });
      for (let n = dt * 210; n > 0; n--) {
        if (rng() > n) continue;
        const z = rng.range(r.z0, r.z1), x = front(z);
        if (!field.inside(x, z) || x < r.x0) continue;
        if (dust.initialAt(x, z) > 0.15) tufts.fling(x, field.at(x, z) + 0.05, z, -1, rng.range(-0.3, 0.3), time);
        if (rng() > 0.6) continue;
        const w = levels.toWorld(this.a.set(x, field.at(x, z), z));
        puffs.add({ kind: 0, x: w.x, y: w.y + rng.range(0.1, 0.9), z: w.z, vx: -rng.range(5, 11), vy: rng.range(0.3, 2.2), vz: rng.range(-0.8, 0.8), life: rng.range(0.8, 1.9), size: rng.range(0.7, 1.5), grow: 2.4, drag: 1.1 }, time, w.y);
      }
      this.host.shake(0.004);
      if (g.x > r.x0 - 1) continue;
      this.gusts.splice(i, 1);
      // Was der Wind mitnahm, kugelt sich am Ende der Bahn zusammen
      this.scatter(Math.min(g.mg * 0.45, 420), r.x0 + 1.6, (r.z0 + r.z1) / 2, -0.4, rng.range(-0.6, 0.6));
    }
  }

  /** So lange läuft das Finale ungestört */
  get showtime() {
    return this.finale > 0 && this.finale < FINALE;
  }

  // ---- Ereignisse ------------------------------------------------------------------

  private trouble(dt: number) {
    const { troubles: t, robot, machines } = this;
    if (this.hold || this.ride || (this.finale > 0 && this.finale < 30)) return;
    t.update(dt, this.time, robot.pos, {
      next: () => this.stir(null),
      hit: (e) => {
        this.host.shake(0.07);
        for (const h of this.helpers.list) if (!h.ride && Math.hypot(h.x - e.x, h.z - e.z) < e.r) h.bury();
      },
      late: (e) => {
        this.host.hud.toast(TROUBLE[e.kind].late);
        if (e.kind === 'short' || e.kind === 'leak') machines.blackout(true);
      },
      done: (e, inTime) => this.calm(e, inTime),
      over: (e) => {
        if (machines.dark) machines.blackout(false);
        this.host.hud.toast(TROUBLE[e.kind].over);
      },
    });
  }

  /** Ereignis auslösen, wo der Spieler hinkommt. null = Zufall */
  stir(kind: TroubleKind | null) {
    const { nav, robot, ropes } = this, { x, z } = robot.pos;
    nav.flood(x, z, (a, b) => this.blocked(a, b));
    const here = nav.areaAt(x, z);
    const ok = (a: number, b: number) => (nav.areaAt(a, b) === here ? nav.reach(a, b) >= 0 : ropes.toward(here, nav.areaAt(a, b)) !== null);
    const e = this.troubles.begin(kind, ok, robot.pos);
    if (e) {
      this.wow = 1.4;
      this.host.shake(0.03);
    }
    return e;
  }

  private calm(e: Trouble, inTime: boolean) {
    const gain = BALANCE.event[e.kind].gain * (inTime ? 1 : 0.35);
    if (this.machines.dark) this.machines.blackout(false);
    this.reward(TROUBLE[e.kind].done, Math.round(gain));
    this.happy = 2;
  }

  // ---- Werkzeuge -------------------------------------------------------------------

  /** Druckluft in Richtung der Düse */
  blow() {
    const { robot: r } = this;
    if (this.ride) return false;
    const dx = r.nozzle.x - r.pos.x, dz = r.nozzle.z - r.pos.z;
    const yaw = this.air.fire(r.pos.x, r.pos.y, r.pos.z, Math.hypot(dx, dz) > 0.3 ? Math.atan2(-dx, -dz) : r.yaw);
    if (yaw === null) return false;
    r.speed -= 2.2;
    this.host.shake(0.025);
    return true;
  }

  /** Seilstation in Reichweite */
  station(): Hop | null {
    return this.ride ? null : this.ropes.near(this.robot.pos.x, this.robot.pos.z);
  }

  /** Greifhaken: spannt beim ersten Mal das Seil und zieht den Roboter hinauf */
  climb() {
    const hop = this.station(), { robot } = this;
    if (!hop || !this.eco.level.hook) return false;
    const fresh = !this.ropes.open.has(hop.anchor.id);
    this.ropes.mount(hop.anchor.id);
    this.ride = this.ropes.ride(hop.anchor, hop.up, 10.5);
    // Vor dem ersten Mal fliegt erst der Haken
    this.shot = fresh ? 0.5 : 0.12;
    robot.hookHome = false;
    robot.flying = true;
    this.home.copy(robot.pos).add(robot.lift);
    this.b.copy(this.home);
    return true;
  }

  private fly(dt: number) {
    const { robot } = this, ride = this.ride!, before = ride.level;
    if (this.shot > 0) {
      this.shot -= dt;
      robot.yaw += Math.atan2(Math.sin(ride.yaw - robot.yaw), Math.cos(ride.yaw - robot.yaw)) * Math.min(1, dt * 7);
      robot.swing = 0;
    } else {
      const done = ride.step(dt), now = ride.level;
      if (now !== before) robot.shift(before.y - now.y, before.z - now.z);
      robot.lift.set(0, now.y, now.z);
      // Vom Standplatz weich auf die Bahn
      const k = smoothstep(0, 0.16, ride.t);
      robot.pos.copy(this.c.copy(this.b).lerp(ride.world, k)).sub(robot.lift);
      robot.yaw += Math.atan2(Math.sin(ride.yaw - robot.yaw), Math.cos(ride.yaw - robot.yaw)) * Math.min(1, dt * 5);
      robot.swing = 0.22 * Math.sin(ride.t * Math.PI) + 0.05 * Math.sin(this.time * 3.1);
      if (done) {
        this.ride = null;
        robot.land();
        robot.hookHome = true;
        this.prevNozzle.copy(robot.nozzle);
        this.tether.visible = false;
        this.host.shake(0.02);
        return;
      }
    }
    // Leine vom Heck zum Karabiner am Seil
    const from = robot.ropeStart(this.a).add(robot.lift), to = this.ropes.hold(ride.anchor, from.y + 1.6, this.c), len = from.distanceTo(to);
    this.tether.visible = this.shot < 0.2;
    this.tether.position.copy(from);
    this.tether.scale.set(1, len, 1);
    this.tether.quaternion.setFromUnitVectors(UP, to.sub(from).normalize());
  }

  // ---- Ausbau ----------------------------------------------------------------------

  buy(id: UpgradeId) {
    if (!this.eco.buy(id)) return false;
    this.happy = 1.8;
    this.refit(false);
    return true;
  }

  /** Ausbaustufen auf Roboter und Mannschaft übertragen */
  private refit(now: boolean) {
    const { level } = this.eco;
    this.robot.equip({ nozzle: NOZZLE[level.suction], tank: level.tank, speed: level.speed, air: level.air, hook: level.hook }, now);
    this.air.level = level.air;
    while (this.helpers.list.length < level.helper && this.helpers.add());
    if (level.dog && !this.dog) {
      const { dock } = this.content;
      this.dog = new Dog(this.field, this.kit, { x: dock.x - Math.sin(dock.yaw) * 1.7, z: dock.z - Math.cos(dock.yaw) * 1.7 });
      this.helpers.group.add(this.dog.holder);
    }
  }

  /** Schmutzigste erreichbare Stelle eines Bereichs, möglichst nah. Bleibt dabei, bis sie sauber ist. */
  dirtiest(zone: number) {
    const { dust } = this.stage, { field, levels } = this.content, { x, z } = this.robot.pos, level = levels.at(z);
    const old = this.spot;
    if (old && field.zone[old.k] === zone && old.level === level && dust.mass[old.k] >= 0.1) return old;
    let best = 0, at: Rest | null = null;
    for (let j = 4; j < field.nz; j += 9)
      for (let i = 4; i < field.nx; i += 9) {
        const k = j * field.nx + i;
        if (field.zone[k] !== zone || !dust.reachable[k] || dust.mass[k] < 0.1) continue;
        const px = field.rect.x0 + (i + 0.5) * field.cell, pz = field.rect.z0 + (j + 0.5) * field.cell;
        // Auf einer anderen Etage sagt der Abstand auf der Karte nichts
        const s = dust.mass[k] / (4 + (levels.at(pz) === level ? Math.hypot(px - x, pz - z) : 12));
        if (s > best) {
          best = s;
          at = { x: px, z: pz, k, level };
        }
      }
    return (this.spot = at);
  }

  // ---- Spielstand ------------------------------------------------------------------

  save(hints: string[]): Omit<SaveData, 'v' | 'at'> {
    const { eco, stage, machines } = this;
    return {
      bank: Math.round(eco.bank), tank: Math.round(eco.tank), earned: Math.round(eco.earned), level: { ...eco.level },
      dust: packDust(stage.dust.snapshot()),
      parts: [...machines.on], zones: [...this.zones], aired: [...this.air.aired], finds: this.finds.list.filter((f) => f.state !== 'verborgen').map((f) => f.item.id),
      ropes: [...this.ropes.open],
      veil: Array.from(stage.shared.uVeil.value, (v) => Math.round(v * 100) / 100),
      bunnies: stage.bunnies.list.filter((b) => b.alive && !b.off && !b.life).map((b) => ({ x: +b.x.toFixed(2), z: +b.z.toFixed(2), r: +b.r.toFixed(2), ...(b.stuck && { stuck: true }), ...(b.mg && { mg: Math.round(b.mg) }) })),
      finished: this.finished, cleaned: Math.round(stage.dust.cleaned * 1000) / 1000, played: Math.round(this.played),
      rate: this.offlineRate, hints,
    };
  }

  /** Spielstand übernehmen. Muss vor dem ersten Schritt geschehen. */
  load(d: SaveData) {
    const { eco, stage, machines, content } = this, { dust, bunnies, strands } = stage;
    Object.assign(eco, { bank: d.bank, tank: d.tank, earned: d.earned });
    for (const id of UPGRADE_IDS) eco.level[id] = d.level[id];
    this.equip();
    eco.tank = Math.min(eco.tank, eco.capacity);
    if (d.dust === null || !dust.restore(unpackDust(d.dust))) {
      // Karte beschädigt oder der Case wurde seitdem umgebaut: Fertig bleibt fertig, Angefangenes beginnt von vorn
      if (d.finished) dust.blowOff(() => true, 0);
      else d = dustyAgain(d);
    }
    strands.clear((x, z) => dust.massAt(x, z) < dust.initialAt(x, z) * 0.5, 0);
    if (d.bunnies) {
      bunnies.list.length = 0;
      for (const b of d.bunnies) bunnies.add(b.x, b.z, b.r, { stuck: b.stuck ?? false, mg: b.mg ?? 0 });
    }
    for (const m of machines.list) if (d.parts.includes(m.id)) machines.start(m, true);
    this.loop?.settle((id) => machines.on.has(id));
    this.troubles.awake = machines.on.size > 0;
    for (const z of content.zones) if (d.zones.includes(z.id)) this.zones.add(z.id);
    this.finds.skip(d.finds);
    for (const id of d.ropes) this.ropes.mount(id, true);
    d.veil.forEach((v, i) => {
      if (i < stage.shared.uVeil.value.length) stage.shared.uVeil.value[i] = clamp01(v);
    });
    this.air.restore(d.aired);
    this.finished = d.finished;
    if (d.finished) {
      this.finale = 60;
      this.front = -Infinity;
    }
    this.played = d.played;
    this.refit(true);
  }

  dispose() {
    for (const t of this.trash) t.dispose();
  }
}

const UP = new THREE.Vector3(0, 1, 0);
