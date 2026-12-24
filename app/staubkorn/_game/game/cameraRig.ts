import * as THREE from 'three';
import { clamp, damp, dampAngle, smoothstep } from '../core/math';
import type { Heightfield, Rect } from '../world/heightfield';

const PITCH = 0.52;
/** So weit bleibt die Bildmitte vom Rand des Bereichs weg, sonst füllt der Gehäuseboden das Bild */
const INSET = 1.7;

/** Kamera auf Armlänge hinter dem Roboter, wie ein Makroobjektiv auf dem Schlitten. */
export class CameraRig {
  yaw = 0;
  /** Zusätzliche Neigung durch den Spieler */
  tilt = 0;
  zoom = 1;
  /** Abstand der Schärfeebene */
  focus = 7;
  /** Guckloch 0..1, falls trotz gestiegener Kamera noch ein Bauteil im Blick steht */
  peek = 0;
  readonly target = new THREE.Vector3();
  private yawNow = 0;
  private zoomNow = 1;
  private lift = 0;
  private liftGoal = 0;
  private blind = 0;
  private dist = 8;
  private shakeAmp = 0;
  private shakeTime = 0;
  private readonly offset = new THREE.Vector3();
  private readonly want = new THREE.Vector3();
  private readonly focusAt = new THREE.Vector3();

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  private inward(v: THREE.Vector3, { x0, z0, x1, z1 }: Rect) {
    v.x = clamp(v.x, x0 + INSET, x1 - INSET);
    v.z = clamp(v.z, z0 + INSET, z1 - INSET);
  }

  snap(x: number, y: number, z: number, rect: Rect) {
    this.target.set(x, y + 0.35, z);
    this.inward(this.target, rect);
    this.focusAt.copy(this.target);
    this.yawNow = this.yaw;
    this.zoomNow = this.zoom;
  }

  shake(amount: number) {
    this.shakeAmp = Math.min(0.09, this.shakeAmp + amount);
  }

  /** Sichtfeld und Abstand passend zum Seitenverhältnis (Hochformat braucht mehr Abstand). */
  private frame(aspect: number) {
    const portrait = smoothstep(1.15, 0.5, aspect);
    this.camera.fov = 31 + 11 * portrait;
    return 7.3 + 2.1 * portrait;
  }

  update(dt: number, bot: { x: number; y: number; z: number }, nozzle: THREE.Vector3, vel: { x: number; z: number }, field: Heightfield) {
    const c = this.camera;
    this.yawNow = dampAngle(this.yawNow, this.yaw, 10, dt);
    this.zoomNow = damp(this.zoomNow, this.zoom, 9, dt);
    const base = this.frame(c.aspect) * this.zoomNow;
    // Blick etwas zur Düse und in Fahrtrichtung
    this.want.set(bot.x + (nozzle.x - bot.x) * 0.3 + vel.x * 0.13, bot.y + 0.32, bot.z + (nozzle.z - bot.z) * 0.3 + vel.z * 0.13);
    this.inward(this.want, field.rect);
    this.target.x = damp(this.target.x, this.want.x, 6.5, dt);
    this.target.z = damp(this.target.z, this.want.z, 6.5, dt);
    this.target.y = damp(this.target.y, this.want.y, 4.5, dt);

    // Steht ein Bauteil im Weg, steigt die Kamera: Räder und Düse sollen zu sehen sein
    let need = 0;
    for (let l = 0; l <= 0.45; l += 0.15) {
      const p = PITCH + this.tilt + l;
      const hidden = this.hidden(bot.x, bot.y + 0.22, bot.z, p, base, field) || (l < 0.5 && this.hidden(nozzle.x, nozzle.y + 0.12, nozzle.z, p, base, field));
      if (!hidden) break;
      need = l + 0.15;
    }
    this.liftGoal = need > this.liftGoal ? need : damp(this.liftGoal, need, 0.9, dt);
    this.lift = damp(this.lift, this.liftGoal, 3.2, dt);
    this.dist = damp(this.dist, base, 8, dt);
    const pitch = clamp(PITCH + this.tilt + this.lift, 0.28, 1.35);
    // Über niedrige Teile schaut sie hinweg. Was den Roboter überragt, bekommt ein Guckloch
    const tall = bot.y + 2;
    const masked = this.hidden(bot.x, bot.y + 0.4, bot.z, pitch, this.dist, field, tall) || this.hidden(nozzle.x, nozzle.y + 0.2, nozzle.z, pitch, this.dist, field, tall);
    this.blind = masked ? 0.3 : Math.max(0, this.blind - dt);
    this.peek = damp(this.peek, this.blind > 0 ? 1 : 0, 6, dt);
    if (this.blind === 0 && this.peek < 0.02) this.peek = 0;
    this.offset.set(Math.sin(this.yawNow) * Math.cos(pitch), Math.sin(pitch), Math.cos(this.yawNow) * Math.cos(pitch)).multiplyScalar(this.dist);
    c.position.copy(this.target).add(this.offset);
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
    this.focusAt.lerp(this.want, 1 - Math.exp(-7 * dt));
    this.want.copy(this.focusAt).applyMatrix4(c.matrixWorldInverse);
    this.focus = Math.max(1, -this.want.z);
  }

  /** Liegt zwischen dem Punkt und der (gedachten) Kamera ein Bauteil, das höher als `tall` ist? */
  private hidden(x: number, y: number, z: number, pitch: number, dist: number, field: Heightfield, tall = 0) {
    const cp = Math.cos(pitch) * dist;
    const dx = this.target.x + Math.sin(this.yawNow) * cp - x, dy = this.target.y + Math.sin(pitch) * dist - y, dz = this.target.z + Math.cos(this.yawNow) * cp - z;
    const len = Math.hypot(dx, dy, dz);
    for (let t = 0.5; t < len; t += 0.12) {
      const k = t / len, h = y + dy * k;
      if (h > field.top) return false;
      const px = x + dx * k, pz = z + dz * k;
      if (field.inside(px, pz) && field.at(px, pz) > Math.max(h - 0.05, tall)) return true;
    }
    return false;
  }
}
