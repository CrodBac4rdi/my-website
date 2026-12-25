import type * as THREE from 'three';
import type { CaseLoop } from '../cases/caseTypes';
import { clamp01, damp, lerp } from '../core/math';
import type { Shared } from '../render/shared';

/** cm/s: so schießt das Wasser in ein leeres Rohr, so läuft der geschlossene Kreislauf, so steht es vor einem Hindernis */
const RUSH = 15, CRUISE = 9, IDLE = 0.9;

/** Wasserkreislauf eines PCs: Welcher Abschnitt ist wie weit gefüllt, wie schnell zieht das Wasser? Das Bild macht render/water.ts. */
export class WaterLoop {
  /** Spitze je Abschnitt in cm */
  readonly front: number[];
  /** Abschnitt, in den es gerade hineinschießt, sonst −1 */
  filling = -1;
  private speed = 0;

  constructor(private readonly shared: Shared, readonly loop: CaseLoop) {
    this.front = loop.sections.map(() => 0);
    this.write();
  }

  /** Das Wasser ist einmal ganz herum */
  get closed() {
    return this.front.every((f, i) => f >= this.loop.sections[i].length);
  }

  /** So hinstellen, wie es nach langer Zeit aussieht */
  settle(on: (machine: string) => boolean) {
    let open = true;
    this.loop.sections.forEach((s, i) => {
      open &&= on(s.machine);
      this.front[i] = open ? s.length : 0;
    });
    this.speed = this.aim(on);
    this.write();
  }

  private aim(on: (machine: string) => boolean) {
    return this.closed ? CRUISE : on(this.loop.sections[0].machine) ? IDLE : 0;
  }

  /** `power` 0..1: Bei Stromausfall bleibt alles stehen */
  update(dt: number, on: (machine: string) => boolean, power = 1) {
    const { front, loop } = this;
    this.filling = -1;
    for (let i = 0; i < front.length; i++) {
      if (front[i] >= loop.sections[i].length) continue;
      if (on(loop.sections[i].machine)) this.filling = i;
      break;
    }
    const aim = (this.filling >= 0 ? RUSH : this.aim(on)) * power;
    this.speed = damp(this.speed, aim, aim > this.speed ? 3.2 : 1.6, dt);
    const way = this.speed * dt, flow = this.shared.uFlow.value;
    for (let i = 0; i < front.length; i++) {
      if (front[i] > 0 && i !== this.filling) flow[i].w += way;
      if (i !== this.filling) continue;
      const next = Math.min(loop.sections[i].length, front[i] + way);
      flow[i].w += next - front[i];
      front[i] = next;
    }
    this.write();
  }

  /** Ort der Spitze, falls sie gerade in einem sichtbaren Rohr steckt */
  tip(out: THREE.Vector3) {
    if (this.filling < 0) return null;
    const f = this.front[this.filling], { path } = this.loop.sections[this.filling];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      if (f < a.s) return null;
      if (f > b.s) continue;
      const t = clamp01((f - a.s) / Math.max(1e-3, b.s - a.s));
      return out.set(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
    }
    return null;
  }

  private write() {
    const { front, loop, shared } = this;
    let full = 0, all = 0;
    loop.sections.forEach((s, i) => {
      const f = shared.uFlow.value[i];
      f.x = front[i];
      f.y = s.length;
      full += front[i];
      all += s.length;
    });
    shared.uPool.value = lerp(loop.pool[0], loop.pool[1], full / all);
  }
}
