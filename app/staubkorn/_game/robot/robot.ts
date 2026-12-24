import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { clamp, clamp01, damp, dampAngle, lerp, makeRng, smoothstep, spring, TAU, wrapAngle } from '../core/math';
import type { DustField } from '../dust/dustField';
import { makeGlassMaterial } from '../render/glass';
import type { Shared } from '../render/shared';
import { makeSurfaceMaterial } from '../render/surface';
import type { DriveMap } from '../world/driveMap';
import type { Heightfield } from '../world/heightfield';
import { JarFill } from '../dust/jarFill';
import { Swirl } from '../dust/swirl';
import { BOT, DIM, type RobotGeometry } from './model';
import { DynTube } from './dynTube';

export interface RobotInput {
  /** Fahrtrichtung in Weltachsen, Länge 0..1 */
  moveX: number;
  moveZ: number;
  /** Ziel der Düse (null: vor dem Roboter) */
  aim: { x: number; z: number } | null;
  suck: boolean;
}

export type Mood = 'normal' | 'busy' | 'wow' | 'full' | 'happy';

const R = BALANCE.robot;
const T = DIM.tank;
/** Reichweite ab Schulter; etwas weniger als die gestreckte Armlänge */
const ARM = DIM.upper + DIM.lower - 0.05;
/** Halber Platzbedarf des Trichters über Bauteilen */
export const RIM = 0.21;

/** Waagerechte Reichweite ab Robotermitte, wenn die Düse auf Höhe `top` (über den Rädern) arbeitet */
export function armReach(top: number) {
  const wy = top + DIM.wrist.y + 0.05 - DIM.shoulder.y;
  return Math.sqrt(Math.max(0.05, ARM * ARM - wy * wy)) + 0.2;
}

/** Der Roboter: Fahrwerk, Arm mit Kinematik, Schlauch, Mimik. */
export class Robot {
  /** Hängt den Roboter auf seine Etage; gerechnet wird in Kartenkoordinaten */
  readonly root = new THREE.Group();
  readonly lift = new THREE.Vector3();
  private readonly group = new THREE.Group();
  readonly pos = new THREE.Vector3();
  /** Trichteröffnung in Bereichskoordinaten */
  readonly nozzle = new THREE.Vector3();
  readonly grime = { value: 0.06 };
  yaw = 0;
  speed = 0;
  /** Sog 0..1 nach Anlauf der Turbine */
  suction = 0;
  mood: Mood = 'normal';
  fill = 0;
  /** Höhe, auf der die Düse aufsetzen kann, ohne anzustoßen */
  nozzleRest = 0;
  bump = 0;
  /** Hängt am Seil: Das Spiel führt `pos` und `yaw`, gefahren wird nicht */
  flying = false;
  /** Neigung am Seil */
  swing = 0;
  /** Höchstgeschwindigkeit in cm/s, wächst mit dem Ausbau */
  top: number = R.speed;
  /** Gegenwind 0..1 */
  wind = 0;
  /** Was sonst noch im Weg steht (festsitzende Wollmäuse) */
  blockers: readonly { x: number; z: number; r: number }[] = [];
  /** Standpunkt des Zuschauers (Karte): im Leerlauf schaut der Roboter gern dorthin */
  readonly viewer = new THREE.Vector3(0, 5, 10);

  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly lids: THREE.Mesh[] = [];
  private readonly wheels: THREE.Group[] = [];
  private readonly spinners: THREE.Mesh[] = [];
  private readonly turret = new THREE.Group();
  private readonly upper: THREE.Mesh;
  private readonly lower: THREE.Mesh;
  private readonly tool = new THREE.Group();
  private readonly brush: THREE.Mesh;
  private readonly fillMesh: THREE.Mesh;
  /** Tank samt Deckel, wächst mit dem Ausbau */
  private readonly pot = new THREE.Group();
  private readonly extras: { bottle: THREE.Mesh; bottle2: THREE.Mesh; winch: THREE.Mesh; hook: THREE.Mesh; sport: THREE.Mesh };
  private readonly size = { tool: 1, r: 1, h: 1, toolTo: 1, rTo: 1, hTo: 1 };
  private readonly funnel: Swirl;
  private readonly cyclone: Swirl;
  /** Wie viel Staub gerade durch den Trichter geht, 0..1 */
  flow = 0;
  private readonly hose: DynTube;
  private readonly antenna: DynTube;
  private readonly tip: THREE.Mesh;
  private readonly trash: { dispose(): void }[] = [];
  private readonly wheelSpin = [0, 0];
  private readonly bob = { y: 0, vy: 0, px: 0, vpx: 0, rz: 0, vrz: 0 };
  private readonly sway = { x: 0, vx: 0, z: 0, vz: 0 };
  private readonly look = { yaw: 0, pitch: 0, open: 1, blink: 0, next: 2, wanderYaw: 0, wanderPitch: 0, wanderNext: 0, atViewer: false };
  private readonly aim = new THREE.Vector3();
  private armYaw = 0;
  private readonly gulps: { t: number; size: number }[] = [];
  private readonly rng = makeRng(7);
  private lastSpeed = 0;
  private spin = 0;
  private idle = 0;
  private yawRate = 0;
  private clock = 0;

  constructor(private readonly shared: Shared, g: RobotGeometry, tuft: THREE.Texture, o: { clearcoat: boolean; fine: boolean }) {
    const mat = makeSurfaceMaterial(shared, 'robot', { clearcoat: o.clearcoat, grime: this.grime });
    const both = makeSurfaceMaterial(shared, 'robot', { clearcoat: o.clearcoat, grime: this.grime, side: THREE.DoubleSide });
    const glass = makeGlassMaterial(shared, { tint: new THREE.Color(0.8, 0.9, 0.95), density: 0.07, grime: this.grime });
    const mesh = (geo: THREE.BufferGeometry, parent: THREE.Object3D, m: THREE.Material = mat, cast = true) => {
      const x = new THREE.Mesh(geo, m);
      x.castShadow = cast;
      x.receiveShadow = true;
      parent.add(x);
      return x;
    };
    this.root.add(this.group);
    this.group.add(this.body);
    mesh(g.body, this.body);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const w = new THREE.Group();
      w.position.set(x * DIM.wheelX, DIM.wheelR, z * DIM.wheelZ);
      this.spinners.push(mesh(g.wheel, w));
      this.wheels.push(w);
      this.group.add(w);
    }
    this.head.position.copy(DIM.head);
    mesh(g.head, this.head);
    for (const s of [1, -1]) {
      const l = mesh(g.lid, this.head, both, false);
      l.position.set(0, 0.025, -0.107);
      l.scale.set(0.86, s * 0.86, 0.5);
      this.lids.push(l);
    }
    const lens = mesh(g.lens, this.head, glass, false);
    lens.position.set(0, 0.025, -0.14);
    lens.scale.setScalar(0.95);
    lens.renderOrder = 6;
    this.body.add(this.head);
    this.pot.position.set(T.x, T.y, T.z);
    this.body.add(this.pot);
    mesh(g.pot, this.pot);
    const tank = mesh(g.tank, this.pot, glass, false);
    tank.renderOrder = 5;
    const fill = new JarFill(shared, 1.7);
    this.fillMesh = fill.mesh;
    this.pot.add(this.fillMesh);
    this.fillMesh.position.y = 0.012;
    const extra = (geo: THREE.BufferGeometry, x: number, y: number, z: number) => {
      const o = mesh(geo, this.body);
      o.position.set(x, y, z);
      o.visible = false;
      return o;
    };
    const { x: wx, y: wy, z: wz } = DIM.winch;
    this.extras = {
      bottle: extra(g.bottle, 0.292, 0.575, 0.1), bottle2: extra(g.bottle, -0.292, 0.575, 0.1),
      winch: extra(g.winch, wx, wy, wz), hook: extra(g.hook, wx, wy + 0.05, wz + 0.05), sport: extra(g.sport, 0, 0, 0),
    };
    this.extras.bottle2.scale.x = -1;

    this.turret.position.copy(DIM.shoulder);
    this.body.add(this.turret);
    mesh(g.turret, this.turret);
    this.upper = mesh(g.upper, this.turret);
    this.lower = mesh(g.lower, this.turret);
    this.group.add(this.tool);
    mesh(g.nozzle, this.tool);
    this.brush = mesh(g.brush, this.tool);
    const cone = mesh(g.cone, this.tool, glass, false);
    cone.renderOrder = 6;

    this.funnel = new Swirl(shared, tuft, o.fine ? 46 : 26, { r0: 0.225, r1: 0.05, y0: 0.0, y1: 0.24, bend: 0.62, spin: 2.6, rise: 2.4, size: 0.03 }, 5);
    this.tool.add(this.funnel.mesh);
    this.cyclone = new Swirl(shared, tuft, o.fine ? 40 : 22, { r0: T.r * 0.92, r1: T.r * 0.92, y0: 0.02, y1: T.h * 0.94, bend: 1, spin: 2.2, rise: -1.3, size: 0.026 }, 9);
    this.pot.add(this.cyclone.mesh);

    this.hose = new DynTube(o.fine ? 170 : 96, o.fine ? 9 : 7, { color: 0x34363a, rough: 0.46, metal: 0, bump: 0.25, pattern: 'smooth', dust: 0.8 }, 0.042, 2.2);
    this.antenna = new DynTube(10, 5, { color: 0xb9bcbf, rough: 0.3, metal: 1, bump: 0.1 }, 0.004, 0.5);
    mesh(this.hose.geometry, this.group).frustumCulled = false;
    mesh(this.antenna.geometry, this.body).frustumCulled = false;
    this.tip = mesh(new THREE.SphereGeometry(0.016, 12, 8), this.body, new THREE.MeshBasicMaterial({ color: 0xffb84a }), false);
    this.group.traverse((x) => {
      if (x instanceof THREE.Mesh) x.frustumCulled = false;
    });
    this.trash.push(...Object.values(g), mat, both, glass, this.hose, this.antenna, fill, this.funnel, this.cyclone, this.tip.geometry, this.tip.material as THREE.Material);
  }

  place(x: number, z: number, yaw: number, y: number) {
    this.pos.set(x, y, z);
    this.yaw = this.armYaw = yaw;
    this.bob.y = y;
    const f = this.forward(yaw);
    this.nozzle.set(x + f.x * 1.0, y + 0.12, z + f.z * 1.0);
    this.aim.copy(this.nozzle);
  }

  /** Ausbaustufen sichtbar machen. `now` ohne Wachstums-Animation (Spielstand geladen) */
  equip(l: { nozzle: number; tank: number; speed: number; air: number; hook: number }, now = false) {
    const s = this.size;
    s.toolTo = l.nozzle;
    s.rTo = 1 + 0.045 * l.tank;
    s.hTo = 1 + 0.17 * l.tank;
    if (now) Object.assign(s, { tool: s.toolTo, r: s.rTo, h: s.hTo });
    const e = this.extras;
    e.bottle.visible = l.air > 0;
    e.bottle2.visible = l.air > 1;
    e.winch.visible = e.hook.visible = l.hook > 0;
    e.sport.visible = l.speed > 0;
  }

  /** Greifer liegt auf der Winde (nicht unterwegs) */
  set hookHome(on: boolean) {
    this.extras.hook.visible = on && this.extras.winch.visible;
  }

  /** Seilanfang in Kartenkoordinaten */
  ropeStart(out: THREE.Vector3) {
    out.copy(DIM.winch);
    out.y += 0.04;
    this.body.updateWorldMatrix(true, false);
    return this.body.localToWorld(out).sub(this.root.position);
  }

  /** Auf eine andere Etage der Karte versetzen, ohne dass sich im Bild etwas bewegt */
  shift(dy: number, dz: number) {
    for (const v of [this.pos, this.nozzle, this.aim]) {
      v.y += dy;
      v.z += dz;
    }
    this.bob.y += dy;
  }

  /** Nach dem Seil: aufsetzen und einfedern */
  land() {
    this.flying = false;
    this.swing = 0;
    this.speed = 0;
    this.bob.vy = -2.2;
  }

  forward(yaw = this.yaw) {
    return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
  }

  /** Klumpen wandert sichtbar durch den Schlauch */
  gulp(size: number) {
    if (this.gulps.length < 6) this.gulps.push({ t: 1, size });
  }

  update(dt: number, time: number, input: RobotInput, map: DriveMap, dust: DustField) {
    this.clock = time;
    this.root.position.set(0, 0, 0);
    this.root.updateMatrixWorld(true);
    const s = this.size;
    s.tool = damp(s.tool, s.toolTo, 5, dt);
    s.r = damp(s.r, s.rTo, 5, dt);
    s.h = damp(s.h, s.hTo, 5, dt);
    this.tool.scale.set(s.tool, 1 + (s.tool - 1) * 0.3, s.tool);
    this.pot.scale.set(s.r, s.h, s.r);
    const a = this.flying ? this.hang(dt) : this.drive(dt, time, input, map, dust);
    this.group.updateMatrixWorld(true);

    // ---- Arm ----
    this.updateArm(dt, input, map);
    const target = input.suck ? 1 : 0;
    this.suction = damp(this.suction, target, 1 / (target ? BALANCE.suction.spinUp * 0.5 : 0.14), dt);
    if (this.suction < 0.003) this.suction = 0;
    this.spin += dt * (this.suction * 17 + 0.0);
    this.brush.rotation.y = this.spin;

    this.updateHose(dt);
    this.updateFace(dt, input);
    this.updateAntenna(dt, a);

    // ---- Tank ----
    const fl = clamp01(this.fill);
    this.fillMesh.visible = fl > 0.004;
    const wob = 1 + this.suction * 0.025 * Math.sin(time * 23);
    this.fillMesh.scale.set(T.r * 0.93, Math.max(0.01, fl * T.h * 0.86) * wob, T.r * 0.93);
    this.fillMesh.rotation.y -= this.suction * dt * 9;
    this.funnel.flow.value = this.flow;
    this.cyclone.flow.value = this.flow * 0.9;
    this.cyclone.floor.value = 0.02 + fl * T.h * 0.86;
    // Staub setzt sich auf dem Roboter ab
    const dirt = dust.massAt(this.pos.x, this.pos.z) * Math.abs(this.speed) * 0.0032 - 0.0009;
    this.grime.value = clamp(this.grime.value + dirt * dt, 0.05, 0.22);
    this.root.position.copy(this.lift);
  }

  /** Frei am Seil: Räder hängen durch, der Rumpf pendelt */
  private hang(dt: number) {
    const p = this.pos, b = this.bob;
    this.speed = damp(this.speed, 0, 5, dt);
    this.yawRate = damp(this.yawRate, 0, 5, dt);
    this.idle = this.bump = 0;
    b.y = p.y;
    b.vy = 0;
    [b.px, b.vpx] = spring(b.px, b.vpx, this.swing, 2.2, 0.25, dt);
    [b.rz, b.vrz] = spring(b.rz, b.vrz, 0.06 * Math.sin(this.clock * 7), 2.2, 0.3, dt);
    this.group.position.set(p.x, 0, p.z);
    this.group.rotation.y = this.yaw;
    this.body.position.y = b.y;
    this.body.rotation.set(b.px, 0, b.rz, 'YXZ');
    this.wheels.forEach((w, i) => {
      w.position.y = damp(w.position.y, p.y + DIM.wheelR - 0.05, 30, dt);
      this.wheelSpin[i % 2] += dt * 0.9;
      this.spinners[i].rotation.x = -this.wheelSpin[i % 2];
    });
    return 0;
  }

  /** Fahren und Fahrwerk. Gibt die Beschleunigung für die Antenne zurück. */
  private drive(dt: number, time: number, input: RobotInput, map: DriveMap, dust: DustField) {
    const f = map.field;
    const p = this.pos;
    const mag = clamp01(Math.hypot(input.moveX, input.moveZ));
    let want = 0;
    const yaw0 = this.yaw;
    if (mag > 0.05) {
      const target = Math.atan2(-input.moveX, -input.moveZ);
      const diff = wrapAngle(target - this.yaw);
      const rate = R.turnRate * (0.35 + 0.65 * mag);
      this.yaw += clamp(diff * 9, -rate, rate) * dt;
      // erst drehen, dann Gas
      want = this.top * mag * Math.pow(Math.max(0, Math.cos(diff)), 1.4);
      this.idle = 0;
    } else {
      this.idle += dt;
      // im Stand dreht sich der Rumpf mit, wenn der Arm sich verrenken müsste
      if (input.aim) {
        const diff = wrapAngle(Math.atan2(-(input.aim.x - p.x), -(input.aim.z - p.z)) - this.yaw);
        const dist = Math.hypot(input.aim.x - p.x, input.aim.z - p.z);
        // je weiter er greifen muss, desto genauer dreht er sich hin
        const over = Math.abs(diff) - lerp(0.75, 0.06, smoothstep(1.35, 1.7, dist));
        if (over > 0 && dist > 0.7) this.yaw += Math.sign(diff) * Math.min(over * 5, 3.2) * dt;
      }
    }
    this.yaw = wrapAngle(this.yaw);
    this.yawRate = damp(this.yawRate, wrapAngle(this.yaw - yaw0) / Math.max(dt, 1e-3), 14, dt);
    // Staub bremst ein wenig
    const drag = 1 - 0.16 * dust.massAt(p.x, p.z);
    const acc = want > this.speed ? R.accel : R.accel * 1.5;
    this.speed += clamp(want * drag - this.speed, -acc * dt, acc * dt);
    const fw = this.forward();
    // Der Luftstrom schiebt, am meisten auf offener Fläche
    p.x += (fw.x * this.speed - this.wind * R.windPush) * dt;
    p.z += fw.z * this.speed * dt;
    for (const b of this.blockers) {
      const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz), gap = b.r * 0.86 + R.radius * 0.9;
      if (d >= gap || d < 1e-3) continue;
      p.x += (dx / d) * (gap - d);
      p.z += (dz / d) * (gap - d);
      this.speed *= 1 - 0.5 * Math.max(0, -(fw.x * dx + fw.z * dz) / d);
    }
    const hit = map.resolve(p, R.radius);
    if (hit) {
      const into = -(fw.x * hit.nx + fw.z * hit.nz);
      if (into > 0.2 && this.speed > 1.6 && this.bump < 0.05) {
        this.bump = clamp01(this.speed / this.top) * into;
        this.bob.vpx += this.bump * 2.4;
      }
      if (into > 0) this.speed *= 1 - into * 0.75;
    }
    this.bump = Math.max(0, this.bump - dt * 3);

    // ---- Fahrwerk ----
    const cos = Math.cos(this.yaw), sin = Math.sin(this.yaw);
    const wx = (x: number, z: number) => p.x + x * cos + z * sin, wz = (x: number, z: number) => p.z - x * sin + z * cos;
    const h: number[] = [];
    this.wheels.forEach((w, i) => {
      const { x, z } = w.position;
      const X = wx(x, z), Z = wz(x, z);
      const g = Math.max(f.at(X, Z), f.at(X + fw.x * 0.07, Z + fw.z * 0.07) - 0.02, f.at(X - fw.x * 0.07, Z - fw.z * 0.07) - 0.02);
      h[i] = g + dust.depthAt(X, Z) * 0.22;
      if (Math.abs(this.speed) > 0.05 || Math.abs(this.yawRate) > 0.2) dust.press(X, Z, 0.085, BALANCE.dust.wheelPress);
    });
    const ground = (h[0] + h[1] + h[2] + h[3]) / 4;
    const pitch = Math.atan2((h[2] + h[3] - h[0] - h[1]) / 2, DIM.wheelZ * 2), roll = Math.atan2((h[1] + h[3] - h[0] - h[2]) / 2, DIM.wheelX * 2);
    p.y = damp(p.y, ground, 26, dt);
    const a = (this.speed - this.lastSpeed) / Math.max(dt, 1e-3);
    this.lastSpeed = this.speed;
    const b = this.bob;
    const hum = this.suction * 0.0022;
    [b.y, b.vy] = spring(b.y, b.vy, ground + hum * Math.sin(time * 97), 5.2, 0.55, dt);
    // Bug steigt beim Anfahren, Rumpf neigt sich in die Kurve
    [b.px, b.vpx] = spring(b.px, b.vpx, -pitch + clamp(a * 0.0042, -0.11, 0.11) + hum * Math.sin(time * 131), 4.2, 0.42, dt);
    [b.rz, b.vrz] = spring(b.rz, b.vrz, roll + clamp(this.yawRate * this.speed * 0.0042, -0.09, 0.09), 4.2, 0.45, dt);
    this.group.position.set(p.x, 0, p.z);
    this.group.rotation.y = this.yaw;
    this.body.position.y = b.y;
    this.body.rotation.set(b.px, 0, b.rz, 'YXZ');
    const track = this.yawRate * DIM.wheelX;
    this.wheelSpin[0] += ((this.speed + track) / DIM.wheelR) * dt;
    this.wheelSpin[1] += ((this.speed - track) / DIM.wheelR) * dt;
    this.wheels.forEach((w, i) => {
      w.position.y = damp(w.position.y, h[i] + DIM.wheelR - 0.004, 30, dt);
      this.spinners[i].rotation.x = -this.wheelSpin[i % 2];
    });
    return a;
  }

  private readonly s = new THREE.Vector3();
  private readonly w = new THREE.Vector3();

  private updateArm(dt: number, input: RobotInput, map: DriveMap) {
    const f = map.field, p = this.pos;
    const s = this.s.copy(DIM.shoulder);
    this.body.localToWorld(s);
    if (this.flying) {
      // Arm angelegt
      const fw = this.forward();
      const k = 1 - Math.exp(-14 * dt);
      this.aim.x += (p.x + fw.x * 0.85 - this.aim.x) * k;
      this.aim.z += (p.z + fw.z * 0.85 - this.aim.z) * k;
      this.aim.y += (p.y + 0.42 - this.aim.y) * k;
      this.nozzle.copy(this.aim);
      this.nozzleRest = p.y - 9;
      this.solveArm(dt, s);
      return;
    }
    // Wunschpunkt: Mauszeiger/Stick, sonst locker vor dem Bug
    let ax: number, az: number;
    const fw = this.forward();
    if (input.aim) {
      ax = input.aim.x;
      az = input.aim.z;
    } else {
      const d = input.suck ? 1.05 : 0.98;
      const sweep = input.suck ? 0.42 * Math.sin(this.clock * 4.2) : 0.05 * Math.sin(this.clock * 1.1);
      ax = p.x + fw.x * d + fw.z * -sweep;
      az = p.z + fw.z * d + fw.x * sweep;
    }
    // nicht in den eigenen Rumpf greifen
    let dx = ax - p.x, dz = az - p.z, d = Math.hypot(dx, dz);
    let dir = Math.atan2(-dx, -dz);
    const rel = clamp(wrapAngle(dir - this.yaw), -2.15, 2.15);
    dir = this.yaw + rel;
    const room = (a: number) => 0.72 + 0.1 * smoothstep(0.3, 0, Math.abs(a)) + 0.12 * smoothstep(1.2, 2.1, Math.abs(a));
    const min = room(rel);
    d = Math.max(d, min);
    dx = -Math.sin(dir) * d;
    dz = -Math.cos(dir) * d;
    // Reichweite ab Schulter, unerreichbar hohe Teile meiden
    // links und hinten steht der Staubwall, dahinter gibt es nichts zu saugen
    const g = { x: Math.max(p.x + dx, f.rect.x0 + 0.3), z: Math.max(p.z + dz, f.rect.z0 + 0.3) };
    this.slide(g, f);
    const wall = (x: number, z: number, h: number) => f.maxAround(x, z, RIM + 0.015) > p.y + h;
    let gx = g.x, gz = g.z;
    for (let i = 0; i < 14; i++) {
      const top = f.maxAround(gx, gz, 0.17);
      const wy = top + DIM.wrist.y + 0.05 - s.y;
      const reach = Math.sqrt(Math.max(0.05, ARM * ARM - wy * wy));
      const ex = gx - s.x, ez = gz - s.z, e = Math.hypot(ex, ez);
      const tooHigh = wall(gx, gz, BALANCE.suction.reachUp);
      const lim = Math.min(BALANCE.suction.reach, reach);
      if (e <= lim && !tooHigh) break;
      const k = tooHigh ? Math.max(0.3, (e - 0.09) / e) : lim / e;
      gx = s.x + ex * k;
      gz = s.z + ez * k;
      if (Math.hypot(gx - p.x, gz - p.z) < min) {
        gx = p.x - Math.sin(dir) * min;
        gz = p.z - Math.cos(dir) * min;
        break;
      }
    }
    if (wall(gx, gz, BALANCE.suction.reachUp)) {
      // Kein Platz vor der Wand: seitlich ausweichen, möglichst dort, wo die Düse schon ist
      const side = wrapAngle(Math.atan2(-(this.aim.x - p.x), -(this.aim.z - p.z)) - this.yaw) - rel;
      let best = Infinity;
      for (let i = 1; i <= 28; i++) {
        const step = Math.ceil(i / 2) * 0.15 * (i % 2 ? 1 : -1), a = rel + step;
        const x = p.x - Math.sin(this.yaw + a) * room(a), z = p.z - Math.cos(this.yaw + a) * room(a);
        const cost = Math.abs(step) + (step * side < 0 ? 0.4 : 0);
        if (Math.abs(a) > 2.15 || cost >= best || !f.inside(x, z, 0.3) || wall(x, z, BALANCE.suction.reachUp)) continue;
        best = cost;
        gx = x;
        gz = z;
      }
    }
    const ox = this.aim.x, oz = this.aim.z;
    // über Stecker und Hebel hebt er die Düse hinweg, durch höhere Wände darf sie nicht gleiten
    const over = 1.9;
    for (let t = 1 - Math.exp(-17 * dt); ; t = Math.min(1, t + 0.2)) {
      this.aim.x = lerp(ox, gx, t);
      this.aim.z = lerp(oz, gz, t);
      if (t >= 1 || !wall(this.aim.x, this.aim.z, over)) break;
    }
    const top = Math.min(f.maxAround(this.aim.x, this.aim.z, RIM), p.y + over);
    this.nozzleRest = top;
    const lift = input.suck ? 0.028 : 0.17;
    // vor Kanten rechtzeitig anheben, auch wenn das Fahrwerk den Arm mitnimmt
    const soon = this.speed * 0.16;
    const ahead = f.maxAround(this.aim.x + (gx - this.aim.x) * 0.6 + fw.x * soon, this.aim.z + (gz - this.aim.z) * 0.6 + fw.z * soon, RIM);
    const goal = Math.max(top, Math.min(ahead, p.y + BALANCE.suction.reachUp)) + lift;
    this.aim.y = goal > this.aim.y ? damp(this.aim.y, goal, 24, dt) : damp(this.aim.y, goal, 11, dt);
    // steigt schnell, aber nie ruckartig
    if (this.aim.y < top + 0.02) this.aim.y = Math.min(top + 0.02, this.aim.y + 13 * dt);
    this.nozzle.copy(this.aim);
    this.solveArm(dt, s);
  }

  /** Kinematik im Rumpfsystem: Schulter `s` und Düse sind gegeben */
  private solveArm(dt: number, s: THREE.Vector3) {
    const w = this.w.copy(this.nozzle);
    this.armYaw = dampAngle(this.armYaw, Math.atan2(-(w.x - s.x), -(w.z - s.z)), 30, dt);
    const back = DIM.wrist.z;
    w.x += Math.sin(this.armYaw) * back;
    w.z += Math.cos(this.armYaw) * back;
    w.y += DIM.wrist.y * this.tool.scale.y;
    this.tool.position.set(0, 0, 0);
    this.group.worldToLocal(this.tool.position.copy(this.nozzle));
    this.tool.rotation.y = wrapAngle(this.armYaw - this.yaw);
    this.tool.rotation.x = clamp(-this.speed * 0.012, -0.07, 0.07);
    this.body.worldToLocal(w);
    const lx = w.x - DIM.shoulder.x, ly = w.y - DIM.shoulder.y, lz = w.z - DIM.shoulder.z;
    this.turret.rotation.y = Math.atan2(-lx, -lz);
    const h = Math.hypot(lx, lz);
    const L1 = DIM.upper, L2 = DIM.lower;
    const D = clamp(Math.hypot(h, ly), Math.abs(L1 - L2) + 0.02, L1 + L2 - 0.002);
    const beta = Math.atan2(h, ly);
    const t1 = beta - Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1));
    const ex = Math.sin(t1) * L1, ey = Math.cos(t1) * L1;
    const t2 = Math.atan2(h - ex, ly - ey);
    this.upper.rotation.x = -t1;
    this.lower.position.set(0, ey, -ex);
    this.lower.rotation.x = -t2;
  }

  /**
   * Zeigt der Spieler dicht neben ein hohes Bauteil, rutscht die Düse an der Kante
   * entlang, statt obendrauf zu klettern. Nur in engen Spalten bleibt sie oben.
   */
  private slide(g: { x: number; z: number }, f: Heightfield) {
    const x0 = g.x, z0 = g.z, ground = f.at(x0, z0) + 0.1;
    for (let it = 0; it < 6; it++) {
      let px = 0, pz = 0, n = 0;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU, c = Math.cos(a), s = Math.sin(a);
        if (f.at(g.x + c * (RIM + 0.02), g.z + s * (RIM + 0.02)) > ground) {
          px -= c;
          pz -= s;
          n++;
        }
      }
      if (!n) return;
      const l = Math.hypot(px, pz);
      if (l < 0.3) break;
      const step = 0.035 + 0.012 * n;
      g.x += (px / l) * step;
      g.z += (pz / l) * step;
      if (f.at(g.x, g.z) > ground) break;
    }
    if (f.maxAround(g.x, g.z, RIM) <= ground) return;
    // eingeklemmt: die niedrigste Stelle in der Nähe suchen und dort aufsetzen
    let best = Infinity, bx = x0, bz = z0;
    for (let i = 0; i < 25; i++) {
      const r = i === 0 ? 0 : 0.12 * Math.ceil(i / 8), a = i * 0.785;
      const x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r;
      const cost = Math.max(0, f.maxAround(x, z, RIM) - ground) * 1.6 + r;
      if (cost < best) {
        best = cost;
        bx = x;
        bz = z;
      }
    }
    g.x = bx;
    g.z = bz;
  }

  private readonly h0 = new THREE.Vector3();
  private readonly h1 = new THREE.Vector3();
  private readonly h2 = new THREE.Vector3();
  private readonly h3 = new THREE.Vector3();

  private updateHose(dt: number) {
    const { h0, h1, h2, h3 } = this;
    this.group.updateMatrixWorld(true);
    h0.copy(DIM.hoseFrom).multiply(this.pot.scale).add(this.pot.position);
    h1.set(h0.x + 0.16, h0.y + 0.42, h0.z - 0.16);
    this.body.localToWorld(h0);
    this.body.localToWorld(h1);
    h3.set(0, DIM.hoseTo, 0);
    h2.set(0.14, DIM.hoseTo + 0.62, 0.22);
    this.tool.localToWorld(h3);
    this.tool.localToWorld(h2);
    for (const v of [h0, h1, h2, h3]) this.group.worldToLocal(v);
    for (let i = this.gulps.length - 1; i >= 0; i--) {
      this.gulps[i].t -= dt * 1.7;
      if (this.gulps[i].t < -0.1) this.gulps.splice(i, 1);
    }
    const ribs = 62;
    this.hose.update(
      (t, o) => {
        const u = 1 - t;
        o.set(0, 0, 0).addScaledVector(h0, u * u * u).addScaledVector(h1, 3 * u * u * t).addScaledVector(h2, 3 * u * t * t).addScaledVector(h3, t * t * t);
      },
      (t) => {
        let r = 0.041 + 0.0058 * Math.sin(t * ribs * TAU);
        r += 0.008 * (smoothstep(0.03, 0, t) + smoothstep(0.97, 1, t));
        for (const g of this.gulps) r += g.size * Math.exp(-((t - g.t) * (t - g.t)) / 0.0022);
        return r;
      },
    );
  }

  private updateFace(dt: number, input: RobotInput) {
    const l = this.look;
    // Blick folgt der Düse, im Leerlauf schaut er sich um
    const v = this.w.copy(this.nozzle);
    this.body.worldToLocal(v).sub(DIM.head);
    let ty = Math.atan2(-v.x, -v.z), tp = Math.atan2(v.y, Math.hypot(v.x, v.z));
    if (this.idle > 2.5 && !input.suck) {
      l.wanderNext -= dt;
      if (l.wanderNext <= 0) {
        l.atViewer = !l.atViewer && this.rng.chance(0.65);
        l.wanderNext = l.atViewer ? this.rng.range(2.2, 3.6) : this.rng.range(0.9, 2.2);
        if (l.atViewer) l.next = 0.7;
        l.wanderYaw = this.rng.range(-0.9, 0.9);
        l.wanderPitch = this.rng.range(-0.25, 0.3);
      }
      ty = l.wanderYaw;
      tp = l.wanderPitch;
      if (l.atViewer) {
        this.body.worldToLocal(v.copy(this.viewer)).sub(DIM.head);
        ty = Math.atan2(-v.x, -v.z);
        tp = Math.atan2(v.y, Math.hypot(v.x, v.z));
      }
    } else l.atViewer = false;
    const range = l.atViewer ? 2.5 : 1.05;
    l.yaw = damp(l.yaw, clamp(ty, -range, range), l.atViewer ? 6 : 9, dt);
    l.pitch = damp(l.pitch, clamp(tp, -0.55, l.atViewer ? 0.62 : 0.4), 9, dt);
    this.head.rotation.set(l.pitch, l.yaw, this.mood === 'wow' || l.atViewer ? 0.16 : -l.yaw * 0.12, 'YXZ');
    l.next -= dt;
    if (l.next <= 0) {
      l.blink = 1;
      l.next = this.rng.chance(0.22) ? 0.22 : this.rng.range(1.8, 5.2);
    }
    l.blink = Math.max(0, l.blink - dt * 6.5);
    const open = { normal: 0.84, busy: 0.62, wow: 1, full: 0.5, happy: 0.58 }[this.mood];
    l.open = damp(l.open, open, 12, dt);
    const shut = 1 - l.open * (1 - Math.sin(clamp01(l.blink) * Math.PI));
    // Lider: oben und unten; „happy" zieht das untere Lid hoch
    this.lids[0].rotation.x = -lerp(-0.2, 1.36, shut) + 1.2;
    this.lids[1].rotation.x = lerp(-0.2, 1.36, clamp01(shut * (this.mood === 'happy' ? 1.35 : 0.72))) - 1.2;
  }

  private updateAntenna(dt: number, accel: number) {
    const s = this.sway;
    [s.x, s.vx] = spring(s.x, s.vx, clamp(-this.yawRate * 0.03, -0.2, 0.2), 3.4, 0.13, dt);
    [s.z, s.vz] = spring(s.z, s.vz, clamp(accel * 0.008, -0.2, 0.2) + this.suction * 0.012 * Math.sin(this.spin * 3), 3.4, 0.13, dt);
    const x0 = -0.2, y0 = 0.59, z0 = 0.25, len = 0.5;
    this.antenna.update(
      (t, o) => o.set(x0 + s.x * t * t - 0.03 * t, y0 + len * t * (1 - 0.35 * (s.x * s.x + s.z * s.z) * t), z0 + (s.z + 0.09) * t * t),
      (t) => 0.0062 - 0.0028 * t,
    );
    this.tip.position.set(x0 + s.x - 0.03, y0 + len * (1 - 0.35 * (s.x * s.x + s.z * s.z)), z0 + s.z + 0.09);
  }

  /** Leuchtelemente über uPower, `lamps` 0..1 */
  power(lamps: number, warn: boolean) {
    const u = this.shared.uPower.value;
    const eye = lamps * (3.4 + this.suction * 1.6);
    u[BOT.eye] = warn ? 0 : eye;
    u[BOT.eyeWarm] = warn ? eye : 0;
    u[BOT.head] = lamps * 4;
    u[BOT.nozzle] = lamps * (0.9 + this.suction * 3.4);
    u[BOT.tail] = this.speed < 0.2 ? 1.6 : 0.5;
  }

  dispose() {
    for (const t of this.trash) t.dispose();
  }
}
