import * as THREE from 'three';
import type { CaseContent, V3 } from '../cases/caseTypes';
import { clamp, damp, dampAngle, lerp, smoothstep, wrapAngle } from '../core/math';
import type { Heightfield } from '../world/heightfield';
import type { Level } from '../world/levels';
import type { RoomBox } from '../world/roomLight';

const PITCH = 0.38;
/** So hoch über dem Roboter liegt die Bildmitte: Darüber bleibt Platz für die Kulisse */
const RISE = 0.85;
/** So weit bleibt die Bildmitte vom Rand der Etage weg */
const INSET = 0.8;
/** Mindestabstand der Kamera zu den Wänden */
const SKIN = 0.35;

/** Näher als dieser Anteil rückt sie vor Bauteilen nicht heran */
const CLOSE = 0.3;

type Room = Level['room'];
type Dot = { x: number; y: number; z: number };

/** Strecke p → q gegen einen Quader, rundum um `skin` vergrößert: Anteil bis zum Eintritt, 1 = trifft nicht */
function enter(p: Dot, q: Dot, lo: V3, hi: V3, skin: number, from = 0) {
  let a = from, b = 1;
  for (const [s, e, l, h] of [[p.x, q.x, lo[0], hi[0]], [p.y, q.y, lo[1], hi[1]], [p.z, q.z, lo[2], hi[2]]] as const) {
    const d = e - s, u = l - skin - s, v = h + skin - s;
    if (Math.abs(d) < 1e-6) {
      if (u > 0 || v < 0) return 1;
      continue;
    }
    a = Math.max(a, Math.min(u / d, v / d));
    b = Math.min(b, Math.max(u / d, v / d));
  }
  return a < b ? a : 1;
}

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
  private lift = 0;
  private liftGoal = 0;
  private blind = 0;
  private dist = 8;
  /** Anteil des waagerechten Abstands, der vor großen Bauteilen übrig bleibt */
  private arm = 1;
  private shakeAmp = 0;
  private shakeTime = 0;
  private readonly at = new THREE.Vector3();
  private readonly want = new THREE.Vector3();
  private readonly test = new THREE.Vector3();
  private readonly focusAt = new THREE.Vector3();
  private readonly blocks: readonly RoomBox[];

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly content: CaseContent) {
    this.room = { ...content.levels.list[0].room };
    // Durchlässige Klötze (Gitter, Glas) versperren die Sicht nicht
    this.blocks = content.room.solids.filter((b) => (b[2] ?? 0) < 0.3);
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
    this.arm = 1;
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
    this.camera.fov = 36 + 9 * portrait;
    return 7.4 + 2.0 * portrait;
  }

  /** Wie weit reicht der Blick von der Bildmitte zu diesem Punkt, bis ein großes Bauteil im Weg steht? */
  private clear(eye: Dot) {
    let t = 1;
    for (const [lo, hi] of this.blocks) {
      const a = enter(this.follow, eye, lo, hi, SKIN);
      if (a > 0) t = Math.min(t, a);
    }
    return Math.max(t, CLOSE);
  }

  /** Kamerapunkt für diese Neigung. An Wänden und vor großen Bauteilen (`arm` < 1) rückt sie heran und steigt dafür. */
  private place(pitch: number, dist: number, out: THREE.Vector3, arm?: number) {
    const { room: r, follow: f } = this, cp = Math.cos(pitch) * dist;
    const x = f.x + Math.sin(this.yawNow) * cp, z = f.z + Math.cos(this.yawNow) * cp;
    out.x = clamp(x, r.x0 + SKIN, r.x1 - SKIN);
    out.z = clamp(z, r.z0 + SKIN, r.z1 - SKIN);
    const lost = Math.hypot(x - out.x, z - out.z);
    out.y = Math.min(r.y1, f.y + Math.sin(pitch) * dist + lost * 0.72);
    const a = arm ?? this.clear(out);
    if (a < 1) {
      const hx = out.x - f.x, hz = out.z - f.z;
      out.set(f.x + hx * a, Math.min(r.y1, out.y + Math.hypot(hx, hz) * (1 - a) * 0.72), f.z + hz * a);
    }
    return out;
  }

  /** `bot`, `nozzle`: Weltkoordinaten; `bot.y` ist der Boden unter den Rädern */
  update(dt: number, bot: Dot, nozzle: Dot, vel: { x: number; z: number }, level: Level, flying = false) {
    const c = this.camera, { field } = this.content;
    this.yawNow = dampAngle(this.yawNow, this.yaw, 10, dt);
    this.zoomNow = damp(this.zoomNow, this.zoom, 9, dt);
    // Beim Etagenwechsel gleitet der Bewegungsraum mit
    for (const k of ['x0', 'x1', 'z0', 'z1', 'y1'] as const) this.room[k] = damp(this.room[k], level.room[k], 5, dt);
    const base = this.frame(c.aspect) * this.zoomNow * (flying ? 1.35 : 1);
    // Blick etwas zur Düse und in Fahrtrichtung
    this.want.set(bot.x + (nozzle.x - bot.x) * 0.3 + vel.x * 0.13, bot.y + RISE, bot.z + (nozzle.z - bot.z) * 0.3 + vel.z * 0.13);
    this.inward(this.want, level);
    this.follow.x = damp(this.follow.x, this.want.x, 6.5, dt);
    this.follow.z = damp(this.follow.z, this.want.z, 6.5, dt);
    this.follow.y = damp(this.follow.y, this.want.y, flying ? 7 : 4.5, dt);

    // Steht ein Bauteil im Weg, steigt die Kamera: Räder und Düse sollen zu sehen sein
    const map = { field, dy: level.y, dz: level.z };
    let need = 0;
    if (!flying)
      for (let l = 0; l <= 0.45; l += 0.15) {
        const eye = this.place(PITCH + this.tilt + l, base, this.test);
        const hidden = this.hidden(bot.x, bot.y + 0.22, bot.z, eye, map) || (l < 0.5 && this.hidden(nozzle.x, nozzle.y + 0.12, nozzle.z, eye, map));
        if (!hidden) break;
        need = l + 0.15;
      }
    this.liftGoal = need > this.liftGoal ? need : damp(this.liftGoal, need, 0.9, dt);
    this.lift = damp(this.lift, this.liftGoal, 3.2, dt);
    this.dist = damp(this.dist, base, 8, dt);
    const pitch = clamp(PITCH + this.tilt + this.lift, 0.12, 1.35), free = this.clear(this.place(pitch, this.dist, this.at, 1));
    this.arm = damp(this.arm, free, free < this.arm ? 13 : 2.4, dt);
    const eye = this.place(pitch, this.dist, this.at, this.arm);
    // Über niedrige Teile schaut sie hinweg. Was den Roboter überragt, bekommt ein Guckloch
    const tall = bot.y - level.y + 2;
    const masked = !flying && (this.hidden(bot.x, bot.y + 0.4, bot.z, eye, map, tall) || this.hidden(nozzle.x, nozzle.y + 0.2, nozzle.z, eye, map, tall));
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
      const o = this.content.overview, portrait = smoothstep(1.15, 0.5, c.aspect);
      if (!this.still) this.wideTime += dt;
      const tan = Math.tan((c.fov * Math.PI) / 360);
      const far = Math.max(o.h / 2 / tan, o.w / 2 / (tan * c.aspect)) * 1.07;
      const tip = lerp(Math.asin(clamp(dy / dist, -1, 1)), o.pitch + 0.05 * portrait, k);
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

  /** Steht zwischen Punkt und Kamera etwas im Weg? Auf der Karte zählt nur, was höher als `tall` ist. */
  private hidden(x: number, y: number, z: number, eye: Dot, map: { field: Heightfield; dy: number; dz: number }, tall = 0) {
    const dx = eye.x - x, dy = eye.y - y, dz = eye.z - z, len = Math.hypot(dx, dy, dz);
    for (const [lo, hi] of this.blocks) if (enter({ x, y, z }, eye, lo, hi, 0, 0.02) < 1) return true;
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
