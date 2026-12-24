import * as THREE from 'three';
import type { Anchor } from '../cases/caseTypes';
import { clamp, damp, wrapAngle } from '../core/math';
import type { Level } from '../world/levels';
import type { Dot, Nav } from '../world/nav';
import type { DriveMap } from '../world/driveMap';
import type { Ride, Ropes } from './ropes';
import type { Stage } from './stage';

/** Was die kleinen Roboter von der Spielwelt brauchen */
export interface Field {
  stage: Stage;
  map: DriveMap;
  nav: Nav;
  ropes: Ropes;
  /** Spieler auf der Karte */
  player: THREE.Vector3;
  /** Durchfahrten, die noch verstopft sind */
  closed: (x: number, z: number) => boolean;
}

/** Gemeinsames Fahrverhalten von Helfern und Hund: Wegpunkte abfahren, Seil benutzen, Platz machen. */
export class Walker {
  x: number;
  z: number;
  y = 0;
  yaw = 0;
  speed = 0;
  accel = 0;
  path: Dot[] = [];
  ride: Ride | null = null;
  level: Level;
  /** aufgeladen, wenn er nicht vorankommt */
  private jam = 0;
  private readonly normal = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly lay = new THREE.Quaternion();
  private readonly turn = new THREE.Quaternion();
  private readonly out = new THREE.Vector3();

  constructor(protected readonly f: Field, at: Dot, readonly radius: number, protected readonly turnRate = 6) {
    this.x = at.x;
    this.z = at.z;
    this.level = f.stage.content.levels.at(at.z);
    this.y = f.stage.content.field.at(at.x, at.z);
  }

  get stuck() {
    return this.jam > 0.7;
  }

  /** Fährt auf den Punkt zu. true = angekommen */
  protected drive(dt: number, tx: number, tz: number, top: number, near = 0.16) {
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
    if (d < near) return true;
    const diff = wrapAngle(Math.atan2(-dx, -dz) - this.yaw);
    this.yaw = wrapAngle(this.yaw + clamp(diff * 8, -this.turnRate, this.turnRate) * dt);
    this.roll(dt, top * Math.max(0, Math.cos(diff)) ** 2 * Math.min(1, 0.35 + d));
    return false;
  }

  /** Geradeaus rollen, an Bauteilen entlanggleiten */
  protected roll(dt: number, want: number) {
    const before = this.speed, { player } = this.f;
    this.speed += clamp(want - this.speed, -14 * dt, 9 * dt);
    this.accel = (this.speed - before) / Math.max(dt, 1e-3);
    const wind = this.f.stage.wind.at(this.x, this.z), ox = this.x, oz = this.z;
    this.x += (-Math.sin(this.yaw) * this.speed - wind * 0.5) * dt;
    this.z += -Math.cos(this.yaw) * this.speed * dt;
    // dem Spieler Platz machen
    const px = this.x - player.x, pz = this.z - player.z, pd = Math.hypot(px, pz), min = this.radius + 0.42;
    if (pd < min && pd > 1e-3) {
      this.x += (px / pd) * (min - pd) * Math.min(1, dt * 14);
      this.z += (pz / pd) * (min - pd) * Math.min(1, dt * 14);
    }
    this.f.map.resolve(this, this.radius);
    const went = Math.hypot(this.x - ox, this.z - oz);
    this.jam = want > 0.6 && went < want * dt * 0.25 ? this.jam + dt : Math.max(0, this.jam - dt * 2);
  }

  /** Nächsten Wegpunkt anfahren. true = Weg zu Ende */
  protected follow(dt: number, top: number) {
    const p = this.path[0];
    if (!p) return true;
    if (this.drive(dt, p.x, p.z, top, this.path.length > 1 ? 0.3 : 0.16)) this.path.shift();
    return !this.path.length;
  }

  protected route(to: Dot) {
    const { nav, closed } = this.f;
    nav.flood(this.x, this.z, closed);
    this.path = nav.path(nav.cell(to.x, to.z));
    this.jam = 0;
    return this.path.length > 0;
  }

  protected board(anchor: Anchor, up: boolean, speed = 9) {
    this.ride = this.f.ropes.ride(anchor, up, speed);
    this.speed = 0;
  }

  /** Am Seil. true = gerade angekommen */
  protected riding(dt: number) {
    const r = this.ride!;
    const done = r.step(dt);
    this.level = r.level;
    this.x = r.world.x;
    this.y = r.world.y - this.level.y;
    this.z = r.world.z - this.level.z;
    this.yaw += wrapAngle(r.yaw - this.yaw) * Math.min(1, dt * 6);
    if (done) this.ride = null;
    return done;
  }

  /** Netz an seinen Platz in der Welt: liegt in Hangneigung auf dem Untergrund */
  protected pose(root: THREE.Object3D, dt: number, sink = 0.2) {
    const { field, dust, levels } = { ...this.f.stage.content, dust: this.f.stage.dust };
    if (!this.ride) {
      const e = this.radius * 0.8, h = (x: number, z: number) => field.at(x, z);
      const y = Math.max(h(this.x, this.z), (h(this.x - e, this.z) + h(this.x + e, this.z)) / 2, (h(this.x, this.z - e) + h(this.x, this.z + e)) / 2);
      this.y = damp(this.y, y + dust.depthAt(this.x, this.z) * sink, 22, dt);
      this.normal.set(clamp((h(this.x - e, this.z) - h(this.x + e, this.z)) / (2 * e), -0.8, 0.8), 1, clamp((h(this.x, this.z - e) - h(this.x, this.z + e)) / (2 * e), -0.8, 0.8)).normalize();
    } else this.normal.set(0, 1, 0);
    this.lay.slerp(this.turn.setFromUnitVectors(this.up, this.normal), 1 - Math.exp(-14 * dt));
    root.quaternion.copy(this.lay).multiply(this.turn.setFromAxisAngle(this.up, this.yaw));
    root.position.copy(this.ride ? this.out.set(this.x, this.y + this.level.y, this.z + this.level.z) : levels.toWorld(this.out.set(this.x, this.y, this.z)));
  }
}
