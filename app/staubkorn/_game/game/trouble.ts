import * as THREE from 'three';
import type { Spot } from '../cases/caseTypes';
import { BALANCE } from '../config/balance';
import { clamp01, makeRng, smoothstep, TAU } from '../core/math';
import type { Marks } from '../fx/marks';
import { BASIN, Puddle } from '../fx/puddle';
import type { Puffs } from '../fx/puffs';
import type { Stage } from './stage';

export type TroubleKind = 'short' | 'heat' | 'fall' | 'leak';

export interface Trouble {
  kind: TroubleKind;
  x: number;
  z: number;
  r: number;
  name: string;
  /** warnt = Staublawine rieselt noch, läuft = Uhr tickt, zuSpaet = Folgen wirken, bis es sauber ist */
  phase: 'warnt' | 'läuft' | 'zuSpaet';
  left: number;
  total: number;
  /** 0..1 */
  cleaned: number;
}

const E = BALANCE.event;
const COLOR: Record<TroubleKind, THREE.Color> = { short: new THREE.Color(0.25, 0.65, 1.0), heat: new THREE.Color(1.0, 0.24, 0.08), fall: new THREE.Color(1.0, 0.78, 0.2), leak: new THREE.Color(1.0, 0.27, 0.09) };
/** Tropfen fallen sichtbar langsam (cm/s²) */
const FALL = 150;

/** Kurzschluss, Hitzestau, Staublawine und Leck: Hier muss der Spieler selbst ran. */
export class Troubles {
  now: Trouble | null = null;
  /** Sekunden bis zum nächsten Ereignis; steht, solange `awake` false ist */
  wait = 45;
  awake = false;
  /** Pfütze eines Lecks; gibt es nur in PCs mit Wasser */
  readonly puddle: Puddle | null;
  private last: TroubleKind | null = null;
  private start = 1;
  private spark = 0;
  private smoke = 0;
  private trickle = 0;
  /** Leck: Höhe der undichten Stelle (Welt), ausgelaufen und weggesaugt (cm³), Spülen */
  private from = 0;
  private poured = 0;
  private drunk = 0;
  private wash = 0;
  private readonly falling: { x: number; z: number; at: number; amount: number }[] = [];
  private flash = 0;
  private readonly rng = makeRng(909);
  private readonly v = new THREE.Vector3();
  private readonly points: [number, number][] = Array.from({ length: 72 }, (_, i) => [Math.sqrt((i + 0.5) / 72) * Math.cos(i * 2.39996), Math.sqrt((i + 0.5) / 72) * Math.sin(i * 2.39996)]);

  constructor(private readonly stage: Stage, private readonly puffs: Puffs, private readonly marks: Marks, private readonly full: (run: number) => boolean) {
    this.puddle = stage.content.trouble.leak?.length ? new Puddle(stage.shared) : null;
    if (this.puddle) stage.scene.add(this.puddle.group);
  }

  /** Ertrag der laufenden Teile, solange etwas nicht stimmt */
  get factor() {
    const t = this.now;
    if (!t || t.kind === 'fall') return 1;
    if (t.kind !== 'heat') return t.phase === 'zuSpaet' ? 0 : 1;
    return t.phase === 'zuSpaet' ? 0.2 : 0.5;
  }

  /** Doppelter Ertrag in der Lawine */
  bonus(x: number, z: number) {
    const t = this.now;
    return t?.kind === 'fall' && t.phase === 'läuft' && Math.hypot(x - t.x, z - t.z) < t.r ? 1 : 0;
  }

  private measure(t: Trouble) {
    let m = 0, n = 0;
    const { dust, content: { field } } = this.stage;
    for (const [a, b] of this.points) {
      const k = field.index(t.x + a * t.r * 0.86, t.z + b * t.r * 0.86);
      if (!dust.reachable[k]) continue;
      m += dust.mass[k];
      n++;
    }
    return n ? m / n : 0;
  }

  /** Stellen, an denen gerade etwas passieren kann: `ok` prüft, ob der Spieler hinkommt */
  begin(kind: TroubleKind | null, ok: (x: number, z: number) => boolean, near: { x: number; z: number }): Trouble | null {
    const { trouble, field, levels } = this.stage.content, { rng } = this;
    const kinds = (kind ? [kind] : (['short', 'heat', 'fall', 'leak'] as const).filter((k) => k !== this.last)).slice();
    kinds.sort(() => rng() - 0.5);
    // Wo Wasser fließt, ist das Leck der Hauptdarsteller
    if (trouble.leak && kinds.includes('leak') && rng() < 0.4) kinds.sort((a, b) => Number(b === 'leak') - Number(a === 'leak'));
    for (const k of kinds) {
      const at: readonly (Spot & { name?: string; y?: number; run?: number })[] = trouble[k] ?? [];
      const spots = at.filter((s) => ok(s.x, s.z) && Math.hypot(s.x - near.x, s.z - near.z) > 2.5 && (s.run === undefined || this.full(s.run)));
      if (!spots.length) continue;
      // Lieber in der Nähe: Was man kommen sieht, macht mehr Eindruck
      const far = (s: Spot) => Math.hypot(s.x - near.x, s.z - near.z) * rng.range(0.5, 1.5);
      const s = spots.map((s) => ({ s, d: far(s) })).sort((a, b) => a.d - b.d)[0].s, time = E[k].time;
      const t: Trouble = { kind: k, x: s.x, z: s.z, r: k === 'fall' || k === 'leak' ? E[k].r : E[k].patch, name: s.name ?? '', phase: k === 'fall' ? 'warnt' : 'läuft', left: k === 'fall' ? E.fall.warn : time, total: time, cleaned: 0 };
      this.last = k;
      this.now = t;
      if (k === 'leak') {
        const level = levels.at(t.z);
        this.from = (s.y ?? 3) + level.y;
        this.poured = this.drunk = this.trickle = 0;
        this.falling.length = 0;
        this.puddle!.open(field, t.x, t.z, level);
      } else if (k !== 'fall') {
        this.stage.dust.pour(t.x, t.z, t.r * 1.15, 0.85);
        this.start = Math.max(0.15, this.measure(t));
      }
      return t;
    }
    return null;
  }

  update(
    dt: number, time: number, bot: THREE.Vector3,
    on: { next: () => void; hit: (t: Trouble) => void; late: (t: Trouble) => void; done: (t: Trouble, inTime: boolean) => void; over: (t: Trouble) => void },
  ) {
    const t = this.now, { rng, puffs, stage } = this, { content, tufts, dust } = stage;
    if (!t) {
      if (!this.awake) return;
      this.wait -= dt;
      if (this.wait <= 0) {
        this.wait = rng.range(...E.every);
        on.next();
      }
      return;
    }
    t.left -= dt;
    const { field, levels } = content, ground = field.at(t.x, t.z), level = levels.at(t.z);
    if (t.phase === 'warnt') {
      // Es rieselt schon
      this.trickle += dt * (6 + 26 * (1 - t.left / E.fall.warn));
      while (this.trickle > 1) {
        this.trickle--;
        const a = rng() * TAU, r = Math.sqrt(rng()) * t.r * 0.8;
        tufts.fall(t.x + Math.cos(a) * r, ground + 0.05, t.z + Math.sin(a) * r, 8, time, rng.range(0.05, 0.14));
      }
      if (t.left > 0) return;
      t.phase = 'läuft';
      t.left = t.total;
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU * 2.4, r = Math.sqrt(i / 9) * t.r * 0.72;
        dust.pour(t.x + Math.cos(a) * r, t.z + Math.sin(a) * r, t.r * rng.range(0.4, 0.62), rng.range(0.55, 0.9));
      }
      const w = levels.toWorld(this.v.set(t.x, ground, t.z));
      puffs.cloud(w.x, w.y + 0.3, w.z, t.r, 46, time, w.y);
      for (let i = 0; i < 40; i++) {
        const a = rng() * TAU;
        tufts.fling(t.x + Math.cos(a) * t.r * 0.4, ground + 0.4, t.z + Math.sin(a) * t.r * 0.4, Math.cos(a), Math.sin(a), time, 0.8);
      }
      this.start = Math.max(0.2, this.measure(t));
      on.hit(t);
      return;
    }
    if (t.kind === 'leak') this.drip(dt, time, t);
    else t.cleaned = clamp01((1 - this.measure(t) / this.start) / 0.8);
    if (t.cleaned >= 1) {
      this.now = null;
      this.wait = rng.range(...E.every);
      on.done(t, t.phase === 'läuft');
      return;
    }
    if (t.left <= (t.kind === 'fall' ? 0 : -E.giveUp)) {
      this.now = null;
      this.wait = rng.range(...E.every);
      on.over(t);
      return;
    }
    if (t.phase === 'läuft' && t.left <= 0) {
      t.phase = 'zuSpaet';
      on.late(t);
    }
    const near = clamp01(1 - (Math.hypot(bot.x - t.x, bot.z - t.z) - 3) / 16), y = ground + level.y, z = t.z + level.z;
    if (t.kind === 'short') {
      this.flash = Math.max(0, this.flash - dt * 9);
      this.spark -= dt;
      if (this.spark <= 0) {
        this.spark = rng.range(0.07, t.phase === 'läuft' ? 0.42 : 1.1);
        const a = rng() * TAU, r = Math.sqrt(rng()) * t.r * 0.6;
        puffs.sparks(t.x + Math.cos(a) * r, y + 0.12, z + Math.sin(a) * r, 5 + Math.round(9 * near), time, y);
        this.flash = rng.range(0.5, 1);
      }
      stage.glow(t.x, y + 0.5, z, 3.6, COLOR.short, this.flash * 2.2);
    }
    if (t.kind === 'heat') {
      this.smoke += dt * 24;
      while (this.smoke > 1) {
        this.smoke--;
        const a = rng() * TAU, r = Math.sqrt(rng()) * t.r * 0.8;
        puffs.add({ kind: 2, x: t.x + Math.cos(a) * r, y: y + 0.1, z: z + Math.sin(a) * r, vx: rng.range(-0.3, 0.3), vz: rng.range(-0.3, 0.3), vy: rng.range(1.4, 3), life: rng.range(1.4, 3), size: rng.range(0.16, 0.36), grow: 4, drag: 0.35 }, time);
      }
      stage.glow(t.x, y + 0.45, z, 4.2, COLOR.heat, (0.8 + 0.4 * Math.sin(time * 5)) * (t.phase === 'läuft' ? 0.7 + 0.5 * (1 - t.left / t.total) : 1.5));
    }
  }

  /** Leck: Es tropft, die Pfütze wächst. Vorbei ist es erst, wenn alles Wasser weggesaugt ist */
  private drip(dt: number, time: number, t: Trouble) {
    const { rng, puffs, stage: { content: { field, levels } } } = this, L = E.leak, w = levels.toWorld(this.v.set(t.x, field.at(t.x, t.z), t.z)), way = Math.max(0.3, this.from - w.y), fly = Math.sqrt((2 * way) / FALL);
    // Zum Schluss hin tropft es nur noch
    const speed = (L.water / L.pour) * (1.5 - this.poured / L.water), one = 0.055 * rng.range(0.7, 1.3);
    this.trickle += speed * dt;
    if (this.trickle > one && this.poured < L.water) {
      const x = rng.range(-0.1, 0.1), z = rng.range(-0.1, 0.1), size = 0.62 * Math.cbrt((one * 3) / (4 * Math.PI)), hang = 0.16;
      this.trickle -= one;
      this.poured += one;
      // Der Tropfen quillt hervor, reißt ab und fällt
      puffs.add({ kind: 5, x: w.x + x, y: this.from, z: w.z + z, vx: 0, vy: -0.4, vz: 0, life: hang, size: size * 0.4, grow: 2.4 }, time);
      puffs.add({ kind: 5, x: w.x + x, y: this.from, z: w.z + z, vx: 0, vy: 0, vz: 0, life: fly, size, fall: FALL, wait: hang }, time);
      this.falling.push({ x: t.x + x, z: t.z + z, at: time + hang + fly, amount: one });
    }
    t.cleaned = clamp01(this.drunk / (L.water * 0.94));
  }

  /** Düse in der Pfütze: gibt cm³ zurück */
  sip(x: number, z: number, r: number, amount: number) {
    const got = this.puddle?.suck(x, z, r, amount) ?? 0;
    this.drunk += got;
    return got;
  }

  /** Wasser am Boden läuft weiter, auch wenn das Ereignis schon vorbei ist */
  flood(dt: number, time: number) {
    const { puddle: p, puffs, stage: { dust, strands, content: { levels, field } } } = this;
    if (!p) return;
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      if (time < f.at) continue;
      this.falling.splice(i, 1);
      p.drop(f.x, f.z, f.amount, time);
      const w = levels.toWorld(this.v.set(f.x, field.at(f.x, f.z), f.z));
      puffs.splash(w.x, w.y + p.at(f.x, f.z), w.z, 4, 1, time, w.y);
    }
    p.update(dt, this.now?.kind !== 'leak');
    this.wash += dt;
    if (this.wash < 0.12 || p.volume <= 0) return;
    this.wash = 0;
    // Wo Wasser steht, schwimmt der Staub davon
    const wet = (x: number, z: number) => p.at(x, z) > 0.03, r = BASIN / 2;
    dust.blowOff(wet, 0.6, 0, { x0: p.x - r, z0: p.z - r, x1: p.x + r, z1: p.z + r });
    strands.clear(wet, time);
  }

  dispose() {
    this.puddle?.dispose();
  }

  /** Ring am Boden: Uhr, danach blinkend */
  mark(time: number) {
    const t = this.now;
    if (!t) return;
    const { field, levels } = this.stage.content, w = levels.toWorld(this.v.set(t.x, field.at(t.x, t.z) + 0.36, t.z));
    const left = t.phase === 'warnt' ? 1 : t.phase === 'läuft' ? t.left / t.total : 1;
    const blink = t.phase === 'läuft' && t.left > 8 ? 1 : 0.6 + 0.4 * Math.sin(time * (t.phase === 'warnt' ? 12 : 8));
    this.marks.ring(w.x, w.y, w.z, t.r * 1.15, COLOR[t.kind], left, blink);
  }

  /** Restzeit weich, für Anzeigen */
  urgency() {
    const t = this.now;
    return t ? (t.phase === 'läuft' ? smoothstep(12, 0, t.left) : 1) : 0;
  }
}
