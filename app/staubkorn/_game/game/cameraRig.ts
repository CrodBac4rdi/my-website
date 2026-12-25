import * as THREE from 'three';
import type { CaseContent } from '../cases/caseTypes';
import { clamp, damp, dampAngle, lerp, smoothstep, wrapAngle } from '../core/math';
import type { Heightfield } from '../world/heightfield';
import type { Level } from '../world/levels';
import { Sight } from '../world/sight';

const PITCH = 0.38;
/** So hoch über dem Roboter liegt die Bildmitte: Darüber bleibt Platz für die Kulisse */
const RISE = 0.85;
/** So weit bleibt die Bildmitte vom Rand der Etage weg */
const INSET = 0.8;
/** Mindestabstand der Kamera zu den Wänden */
const SKIN = 0.35;

/** Ausweichplatz der Kamera: steiler (rad), näher (Anteil des Abstands), seitlich herum (rad) */
interface Perch {
  up: number;
  near: number;
  side: number;
}

/** Die bequemsten zuerst. Seitlich schwenkt sie nur, wenn sonst nicht viel hilft: Das ändert auch die Fahrtrichtung. */
const PERCHES: readonly Perch[] = (() => {
  const mix = (ups: number[], nears: number[], sides: number[]) => ups.flatMap((up) => nears.flatMap((near) => sides.map((side) => ({ up, near, side }))));
  const cost = (p: Perch) => p.up + 1.1 * (1 - p.near) + 1.15 * Math.abs(p.side);
  return [...mix([0, 0.15, 0.3, 0.45, 0.6, 0.8], [1, 0.86, 0.74, 0.63, 0.54, 0.46, 0.39, 0.33], [0]), ...mix([0, 0.3, 0.6], [1, 0.74, 0.54], [0.4, -0.4, 0.8, -0.8, 1.2, -1.2])].sort((a, b) => cost(a) - cost(b));
})();
/** Hilft kein Platz, schaut sie von schräg oben durch das Guckloch */
const LAST: Perch = { up: 0.6, near: 0.63, side: 0 };

/** Ausschnitt der Totale für dieses Seitenverhältnis: Sichtfeld in Grad, Abstand und Neigung */
export function framing(o: CaseContent['overview'], aspect: number) {
  const portrait = smoothstep(1.15, 0.5, aspect), fov = 36 + 9 * portrait, tan = Math.tan((fov * Math.PI) / 360);
  return { fov, dist: Math.max(o.h / 2 / tan, o.w / 2 / (tan * aspect)) * 1.07, pitch: o.pitch + 0.05 * portrait, portrait };
}

type Room = Level['room'];
type Dot = { x: number; y: number; z: number };

/** Kamera auf Armlänge hinter dem Roboter, wie ein Makroobjektiv auf dem Schlitten. Rechnet in Weltkoordinaten. */
export class CameraRig {
  yaw = 0;
  /** Zusätzliche Neigung durch den Spieler */
  tilt = 0;
  zoom = 1;
  /** Abstand der Schärfeebene */
  focus = 7;
  /** Guckloch 0..1, falls trotz gestiegener Kamera noch ein Bauteil im Blick steht */
  peek = 0;
  /** Tatsächliche Blickrichtung: An Wänden weicht die Kamera aus, die Steuerung richtet sich danach */
  heading = 0;
  /** Bildmitte */
  readonly target = new THREE.Vector3();
  /** Ohne Fahrten: harter Schnitt in die Totale und zurück */
  still = false;
  /** 1 = Turbo: Das Bild wird weiter */
  rush = 0;
  private rushNow = 0;
  /** Anteil der Totale 0..1 */
  wide = 0;
  private wideGoal = 0;
  private wideRate = 1;
  private wideTime = 0;
  /** Bildmitte im Spiel, folgt dem Roboter */
  private readonly follow = new THREE.Vector3();
  private readonly room: Room;
  private yawNow = 0;
  private zoomNow = 1;
  /** Aktueller Ausweichplatz, weich nachgeführt */
  private up = 0;
  private near = 1;
  private side = 0;
  /** Seite, auf der sie zuerst sucht: 1 oder −1 */
  private turn = 1;
  private blind = 0;
  private dist = 8;
  private shakeAmp = 0;
  private shakeTime = 0;
  private readonly at = new THREE.Vector3();
  private readonly want = new THREE.Vector3();
  private readonly test = new THREE.Vector3();
  private readonly focusAt = new THREE.Vector3();
  private readonly sight: Sight;

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly content: CaseContent) {
    this.room = { ...content.levels.list[0].room };
    this.sight = new Sight(content.meshes.map((m) => m.geo), content.levels.list);
  }

  private inward(v: THREE.Vector3, { rect, z }: Level) {
    v.x = clamp(v.x, rect.x0 + INSET, rect.x1 - INSET);
    v.z = clamp(v.z, rect.z0 + z + INSET, rect.z1 + z - INSET);
  }

  snap(bot: Dot, level: Level) {
    this.follow.set(bot.x, bot.y + RISE, bot.z);
    this.inward(this.follow, level);
    this.target.copy(this.follow);
    this.focusAt.copy(this.follow);
    Object.assign(this.room, level.room);
    this.yawNow = this.yaw;
    this.zoomNow = this.zoom;
    this.up = this.side = 0;
    this.near = 1;
  }

  /** Totale: zeigt den ganzen PC statt nur den Roboter. `seconds` = 0 springt sofort. */
  overview(on: boolean, seconds: number) {
    if (on && this.wide === 0) this.wideTime = 0;
    this.wideGoal = on ? 1 : 0;
    if (this.still || seconds === 0) this.wide = this.wideGoal;
    else this.wideRate = 1 / seconds;
  }

  shake(amount: number) {
    this.shakeAmp = Math.min(0.09, this.shakeAmp + amount);
  }

  /** Sichtfeld und Abstand passend zum Seitenverhältnis (Hochformat braucht mehr Abstand). */
  private frame(aspect: number) {
    const portrait = smoothstep(1.15, 0.5, aspect);
    this.camera.fov = 36 + 9 * portrait + 7 * this.rushNow;
    return 7.4 + 2.0 * portrait;
  }

  /** Kamerapunkt für diese Neigung. An Wänden rückt sie heran und steigt dafür. */
  private place(pitch: number, dist: number, side: number, out: THREE.Vector3) {
    const { room: r, follow: f } = this;
    pitch = clamp(pitch, 0.12, 1.35);
    const cp = Math.cos(pitch) * dist, yaw = this.yawNow + side;
    const x = f.x + Math.sin(yaw) * cp, z = f.z + Math.cos(yaw) * cp;
    out.x = clamp(x, r.x0 + SKIN, r.x1 - SKIN);
    out.z = clamp(z, r.z0 + SKIN, r.z1 - SKIN);
    out.y = Math.min(r.y1, f.y + Math.sin(pitch) * dist + Math.hypot(x - out.x, z - out.z) * 0.72);
    return out;
  }

  /** `bot`, `nozzle`: Weltkoordinaten; `bot.y` ist der Boden unter den Rädern */
  update(dt: number, bot: Dot, nozzle: Dot, vel: { x: number; z: number }, level: Level, flying = false) {
    const c = this.camera, { field } = this.content;
    this.yawNow = dampAngle(this.yawNow, this.yaw, 10, dt);
    this.zoomNow = damp(this.zoomNow, this.zoom, 9, dt);
    this.rushNow = damp(this.rushNow, this.still ? 0 : this.rush, this.rush ? 6 : 2, dt);
    // Beim Etagenwechsel gleitet der Bewegungsraum mit
    for (const k of ['x0', 'x1', 'z0', 'z1', 'y1'] as const) this.room[k] = damp(this.room[k], level.room[k], 5, dt);
    const base = this.frame(c.aspect) * this.zoomNow * (flying ? 1.35 : 1);
    // Blick etwas zur Düse und in Fahrtrichtung
    this.want.set(bot.x + (nozzle.x - bot.x) * 0.3 + vel.x * 0.13, bot.y + RISE, bot.z + (nozzle.z - bot.z) * 0.3 + vel.z * 0.13);
    // Am Seil verlässt er die Etage, dann hält ihn kein Rand mehr
    if (!flying) this.inward(this.want, level);
    this.follow.x = damp(this.follow.x, this.want.x, flying ? 11 : 6.5, dt);
    this.follow.z = damp(this.follow.z, this.want.z, flying ? 11 : 6.5, dt);
    this.follow.y = damp(this.follow.y, this.want.y, flying ? 11 : 4.5, dt);

    // Steht ein Bauteil im Weg, sucht sie sich einen anderen Platz: Räder und Düse sollen zu sehen sein
    const map = { field, dy: level.y, dz: level.z }, pitch = PITCH + this.tilt;
    const sees = (eye: Dot) => !this.sight.blocked(bot, eye) && !this.hidden(bot.x, bot.y + 0.22, bot.z, eye, map) && !this.hidden(nozzle.x, nozzle.y + 0.12, nozzle.z, eye, map);
    const perch = flying ? PERCHES[0] : PERCHES.find((p) => sees(this.place(pitch + p.up, base * p.near, p.side * this.turn, this.test))) ?? LAST;
    // Ausweichen muss schnell gehen, zurück darf es dauern
    this.up = damp(this.up, perch.up, perch.up > this.up ? 4.5 : 0.9, dt);
    this.near = damp(this.near, perch.near, perch.near < this.near ? 8 : 1.8, dt);
    this.side = damp(this.side, perch.side * this.turn, perch.side ? 4 : 1.2, dt);
    // Gleich gut nach links wie nach rechts: Sie bleibt auf der Seite, auf der sie schon ist
    if (Math.abs(this.side) > 0.1) this.turn = Math.sign(this.side);
    this.dist = damp(this.dist, base, 8, dt);
    const eye = this.place(pitch + this.up, this.dist * this.near, this.side, this.at);
    // Über niedrige Teile schaut sie hinweg. Was den Roboter überragt, bekommt ein Guckloch
    const tall = bot.y - level.y + 2;
    const masked = this.sight.blocked(bot, eye) || (!flying && (this.sight.covers(nozzle, eye) || this.hidden(bot.x, bot.y + 0.4, bot.z, eye, map, tall) || this.hidden(nozzle.x, nozzle.y + 0.2, nozzle.z, eye, map, tall)));
    this.blind = masked && this.wide === 0 ? 0.3 : Math.max(0, this.blind - dt);
    this.peek = damp(this.peek, this.blind > 0 ? 1 : 0, 6, dt);
    if (this.blind === 0 && this.peek < 0.02) this.peek = 0;

    // Totale einblenden
    this.wide = clamp(this.wide + Math.sign(this.wideGoal - this.wide) * Math.min(Math.abs(this.wideGoal - this.wide), dt * this.wideRate), 0, 1);
    const k = smoothstep(0, 1, this.wide);
    this.target.copy(this.follow);
    const dx = eye.x - this.target.x, dy = eye.y - this.target.y, dz = eye.z - this.target.z;
    let dist = Math.hypot(dx, dy, dz);
    this.heading = Math.atan2(dx, dz);
    if (k > 0) {
      const o = this.content.overview, { dist: far, pitch: high } = framing(o, c.aspect);
      if (!this.still) this.wideTime += dt;
      const tip = lerp(Math.asin(clamp(dy / dist, -1, 1)), high, k);
      // langsam hin und her schwenken; ganz herum sähe man nur das Rückblech
      const yaw = this.heading + wrapAngle(o.yaw - o.swing * Math.cos(this.wideTime * 0.16) - this.heading) * k;
      dist = Math.exp(lerp(Math.log(dist), Math.log(far), k));
      this.target.lerp(this.want.set(...o.at), k);
      eye.set(Math.sin(yaw) * Math.cos(tip), Math.sin(tip), Math.cos(yaw) * Math.cos(tip)).multiplyScalar(dist).add(this.target);
    }
    c.position.copy(eye);
    this.shakeTime += dt;
    if (this.shakeAmp > 0.0005) {
      const t = this.shakeTime * 34;
      c.position.x += Math.sin(t * 1.1) * this.shakeAmp;
      c.position.y += Math.sin(t * 1.37 + 1) * this.shakeAmp * 0.8;
      this.shakeAmp *= Math.exp(-7 * dt);
    }
    c.lookAt(this.target);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();

    // Schärfe zwischen Roboter und Düse
    this.want.set((bot.x * 1.4 + nozzle.x) / 2.4, bot.y + 0.3, (bot.z * 1.4 + nozzle.z) / 2.4);
    this.focusAt.lerp(this.want, 1 - Math.exp(-(flying ? 16 : 7) * dt));
    this.want.copy(this.focusAt).applyMatrix4(c.matrixWorldInverse);
    this.focus = lerp(Math.max(1, -this.want.z), dist, k);
  }

  /** Steht zwischen Punkt und Kamera etwas im Weg, das aus dem Boden ragt? Es zählt nur, was höher als `tall` ist. */
  private hidden(x: number, y: number, z: number, eye: Dot, map: { field: Heightfield; dy: number; dz: number }, tall = 0) {
    const dx = eye.x - x, dy = eye.y - y, dz = eye.z - z, len = Math.hypot(dx, dy, dz);
    const { field } = map;
    for (let t = 0.5; t < len; t += 0.12) {
      const k = t / len, h = y - map.dy + dy * k;
      if (h > field.top) return false;
      const px = x + dx * k, pz = z - map.dz + dz * k;
      if (field.inside(px, pz) && field.at(px, pz) > Math.max(h - 0.05, tall)) return true;
    }
    return false;
  }
}
