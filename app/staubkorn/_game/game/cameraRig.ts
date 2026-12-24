import * as THREE from 'three';
import { clamp, damp, dampAngle, smoothstep } from '../core/math';
import type { Heightfield } from '../world/heightfield';

const PITCH = 0.52;

/** Kamera auf Armlänge hinter dem Roboter, wie ein Makroobjektiv auf dem Schlitten. */
export class CameraRig {
  yaw = 0;
  /** Zusätzliche Neigung durch den Spieler */
  tilt = 0;
  zoom = 1;
  /** Abstand der Schärfeebene */
  focus = 7;
  readonly target = new THREE.Vector3();
  private yawNow = 0;
  private zoomNow = 1;
  private lift = 0;
  private liftGoal = 0;
  private dist = 8;
  private shakeAmp = 0;
  private shakeTime = 0;
  private readonly offset = new THREE.Vector3();
  private readonly want = new THREE.Vector3();
  private readonly focusAt = new THREE.Vector3();

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  snap(x: number, y: number, z: number) {
    this.target.set(x, y + 0.35, z);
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
    this.target.x = damp(this.target.x, this.want.x, 6.5, dt);
    this.target.z = damp(this.target.z, this.want.z, 6.5, dt);
    this.target.y = damp(this.target.y, this.want.y, 4.5, dt);

    // Steht ein Bauteil im Weg, steigt die Kamera: Räder und Düse sollen zu sehen sein
    let need = 0;
    for (let l = 0; l <= 0.75; l += 0.15) {
      const p = PITCH + this.tilt + l;
      const hidden = this.hidden(bot.x, bot.y + 0.22, bot.z, p, base, field) || (l < 0.5 && this.hidden(nozzle.x, nozzle.y + 0.12, nozzle.z, p, base, field));
      if (!hidden) break;
      need = l + 0.15;
    }
    this.liftGoal = need > this.liftGoal ? need : damp(this.liftGoal, need, 0.9, dt);
    this.lift = damp(this.lift, this.liftGoal, 3.2, dt);
    this.dist = damp(this.dist, base, 8, dt);
    const pitch = clamp(PITCH + this.tilt + this.lift, 0.28, 1.35);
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

  /** Liegt zwischen dem Punkt und der (gedachten) Kamera ein Bauteil? */
  private hidden(x: number, y: number, z: number, pitch: number, dist: number, field: Heightfield) {
    const cp = Math.cos(pitch) * dist;
    const dx = this.target.x + Math.sin(this.yawNow) * cp - x, dy = this.target.y + Math.sin(pitch) * dist - y, dz = this.target.z + Math.cos(this.yawNow) * cp - z;
    const len = Math.hypot(dx, dy, dz);
    for (let t = 0.5; t < len; t += 0.12) {
      const k = t / len, h = y + dy * k;
      if (h > 2.6) return false;
      const px = x + dx * k, pz = z + dz * k;
      if (field.inside(px, pz) && field.at(px, pz) > h - 0.05) return true;
    }
    return false;
  }
}
