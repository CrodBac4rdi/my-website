import * as THREE from 'three';
import type { AirTarget } from '../cases/caseTypes';
import { BALANCE, UPGRADES } from '../config/balance';
import { clamp01, makeRng, smoothstep, wrapAngle } from '../core/math';
import type { Puffs } from '../fx/puffs';
import type { Stage } from './stage';

/** So lange dauert ein Stoß */
const BURST = 0.3;

interface Jet {
  t: number;
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  reach: number;
  width: number;
  mg: number;
  debt: number;
  target: AirTarget | null;
}

/** Druckluft: Ein Stoß fegt einen Fächer frei, löst Klemmendes und putzt, wo keine Düse hinkommt. */
export class Air {
  level = 0;
  /** Sekunden bis zum nächsten Stoß */
  wait = 0;
  /** schon freigepustete Ziele */
  readonly aired = new Set<string>();
  private jet: Jet | null = null;
  private readonly fading = new Map<number, number>();
  private readonly rng = makeRng(505);
  private readonly v = new THREE.Vector3();

  constructor(private readonly stage: Stage, private readonly puffs: Puffs) {}

  /** 0..1 */
  get ready() {
    return this.level ? clamp01(1 - this.wait / UPGRADES.air.cooldown[this.level]) : 0;
  }

  get reach() {
    return UPGRADES.air.reach[this.level];
  }

  /** Ziel, das von hier aus zu treffen ist */
  near(x: number, z: number): AirTarget | null {
    const { targets, levels } = this.stage.content;
    let best: AirTarget | null = null, gap = Infinity;
    for (const t of targets) {
      const d = Math.hypot(t.from.x - x, t.from.z - z);
      if (this.aired.has(t.id) || levels.at(t.from.z) !== levels.at(z) || d > t.reach || d >= gap) continue;
      gap = d;
      best = t;
    }
    return best;
  }

  /** Richtung (Karte) von hier zum Ziel */
  private toward(t: AirTarget, x: number, z: number) {
    const l = this.stage.content.levels.at(z);
    return Math.atan2(-(t.at[0] - x), -(t.at[2] - l.z - z));
  }

  /** Stoß in Blickrichtung `yaw`; ein nahes Ziel zieht den Strahl an. Gibt die Richtung zurück, null = nicht bereit. */
  fire(x: number, y: number, z: number, yaw: number): number | null {
    if (!this.level || this.wait > 0) return null;
    this.wait = UPGRADES.air.cooldown[this.level];
    const target = this.near(x, z);
    if (target) {
      const a = this.toward(target, x, z);
      if (Math.abs(wrapAngle(a - yaw)) < 2.2) yaw = a;
    }
    const dx = -Math.sin(yaw), dz = -Math.cos(yaw), reach = this.reach;
    this.jet = { t: 0, x: x + dx * 0.35, y, z: z + dz * 0.35, dx, dz, reach, width: reach * 0.46, mg: 0, debt: 0, target };
    this.stage.shared.uBlow.value.set(dx, dz);
    const { rng } = this, w = this.stage.content.levels.toWorld(this.v.set(this.jet.x, y + 0.45, this.jet.z));
    // sichtbarer Strahl: flach über den Boden, zu hohen Zielen hinauf
    const up = target ? clamp01((target.at[1] - w.y) / 9) * 1.5 : 0;
    for (let i = 0; i < 34; i++) {
      const a = (rng() - 0.5) * 0.8, s = rng.range(9, 19) * (reach / 3.4), c = Math.cos(a), q = Math.sin(a);
      this.puffs.add({
        kind: 1, x: w.x, y: w.y, z: w.z, vx: (dx * c - dz * q) * s, vz: (dz * c + dx * q) * s, vy: s * (up + rng.range(-0.05, 0.16)),
        life: rng.range(0.35, 0.8), size: rng.range(0.1, 0.24), grow: 4.5, drag: 3.6, wait: rng() * 0.16,
      }, this.stage.shared.uTime.value, w.y - 0.4);
    }
    return yaw;
  }

  /** `loose`: gelöster Staub in mg, wird zu Wollmäusen · `hit`: Ziel ist frei */
  update(dt: number, time: number, on: { loose: (mg: number, x: number, z: number, dx: number, dz: number) => void; hit: (t: AirTarget) => void }) {
    this.wait = Math.max(0, this.wait - dt);
    const { stage, rng } = this, { shared, dust, bunnies, tufts, strands, content } = stage;
    for (const [slot, v] of this.fading) {
      const next = v - dt * 1.1;
      shared.uVeil.value[slot] = Math.max(0, next);
      if (next <= 0) this.fading.delete(slot);
      else this.fading.set(slot, next);
    }
    const j = this.jet;
    if (!j) return;
    j.t += dt;
    const k = clamp01(j.t / BURST), reach = j.reach * (0.3 + 0.7 * smoothstep(0, 0.8, k));
    j.mg += dust.blow(j.x, j.z, j.dx, j.dz, reach, j.width * (reach / j.reach), Math.exp(-dt * 16), j.y);
    if (j.t - dt <= 0) {
      const inside = (x: number, z: number) => {
        const px = x - j.x, pz = z - j.z, along = px * j.dx + pz * j.dz;
        return along > 0 && along < j.reach && Math.abs(px * j.dz - pz * j.dx) < j.width * (0.35 + (0.65 * along) / j.reach) && Math.abs(content.field.at(x, z) - j.y) < 0.9;
      };
      strands.clear(inside, time, true);
      const mx = j.x + j.dx * j.reach * 0.5, mz = j.z + j.dz * j.reach * 0.5;
      bunnies.blast(mx, mz, j.reach * 0.85, 9 + 2.5 * this.level, { x: j.dx, z: j.dz });
    }
    j.debt += dt * 130;
    while (j.debt > 1) {
      j.debt--;
      const along = rng.range(0.1, 1) * reach, side = (rng() - 0.5) * 2 * j.width * (0.35 + (0.65 * along) / j.reach);
      const x = j.x + j.dx * along - j.dz * side, z = j.z + j.dz * along + j.dx * side;
      if (dust.initialAt(x, z) > 0.1) tufts.fling(x, content.field.at(x, z) + 0.06, z, j.dx + (rng() - 0.5) * 0.7, j.dz + (rng() - 0.5) * 0.7, time, 0.75);
    }
    if (j.t < BURST) return;
    this.jet = null;
    if (j.mg > 1) on.loose(j.mg, j.x + j.dx * j.reach * 0.7, j.z + j.dz * j.reach * 0.7, j.dx, j.dz);
    if (j.target && !this.aired.has(j.target.id)) {
      const t = j.target;
      this.aired.add(t.id);
      this.fading.set(t.veil, shared.uVeil.value[t.veil]);
      this.puffs.cloud(t.at[0], t.at[1], t.at[2], 2.6, 26, time, content.levels.at(t.from.z).y);
      on.hit(t);
    }
  }

  /** Aus dem Spielstand */
  restore(ids: readonly string[]) {
    for (const t of this.stage.content.targets) if (ids.includes(t.id)) {
      this.aired.add(t.id);
      this.stage.shared.uVeil.value[t.veil] = 0;
    }
  }
}

/** Gelösten Staub auf Wollmäuse verteilen */
export function bunch(mg: number): number[] {
  const n = Math.max(1, Math.min(4, Math.round(mg / 26)));
  return Array.from({ length: n }, () => mg / n);
}

export const bunnyRadius = (mg: number) => Math.min(0.72, 0.18 + (mg / BALANCE.bunny.mgPerRadius) * 0.62);
