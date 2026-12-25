import type { CaseContent, Machine } from '../cases/caseTypes';
import { BALANCE, MACHINES } from '../config/balance';
import { clamp01, damp, lerp, makeRng, smoothstep } from '../core/math';
import { LAMP_SLOTS, type Shared } from '../render/shared';
import type { FanFx, MoverFx } from './fanFx';
import type { PowerBank } from './power';
import type { Stage } from './stage';

/** Farben der Leuchtengruppen für dieses Bild. `level` 0..1 je Gruppe, `party`: Welle durchs Gehäuse beim Finale */
export function paintLamps(to: Pick<Shared, 'uLamp' | 'uLampB' | 'uRingCol'>, { lamps, rings }: Pick<CaseContent, 'lamps' | 'rings'>, level: (i: number) => number, time: number, party = 0) {
  lamps.forEach((c, i) => {
    const breath = 0.5 + 0.5 * Math.sin(time * 0.42 + i * 1.3), wave = 0.5 + 0.5 * Math.sin(time * 2.6 - i * 1.15);
    const k = lerp(breath, wave, party), v = level(i) * (0.86 + 0.14 * Math.sin(time * 0.9 + i * 2)) * (1 + party * 0.55 * wave);
    to.uLamp.value[i].set(lerp(c.a.r, c.b.r, k), lerp(c.a.g, c.b.g, k), lerp(c.a.b, c.b.b, k)).multiplyScalar(v);
    to.uLampB.value[i].set(lerp(c.b.r, c.a.r, k), lerp(c.b.g, c.a.g, k), lerp(c.b.b, c.a.b, k)).multiplyScalar(v);
  });
  rings.forEach((r, i) => to.uRingCol.value[i].copy(to.uLamp.value[r.lamp]));
}

/** Alles, was nach der Reinigung wieder läuft: Lüfter, Leuchten, Dauerertrag */
export class Machines {
  readonly on = new Set<string>();
  /** Stromausfall nach einem Kurzschluss */
  dark = false;
  /** Wie hell das RGB-Licht insgesamt ist, 0..1 */
  glow = 0;
  /** Finale: 0..1, die Farben laufen als Welle durchs Gehäuse */
  party = 0;
  private readonly lamp = Array.from({ length: LAMP_SLOTS }, () => ({ t: 0, v: 0 }));
  private readonly rng = makeRng(23);

  constructor(private readonly stage: Stage, private readonly power: PowerBank, readonly fans: readonly FanFx[], readonly movers: readonly MoverFx[]) {}

  get list(): readonly Machine[] {
    return this.stage.content.machines;
  }

  get rgb() {
    return this.list.some((m) => m.rgb && this.on.has(m.id));
  }

  /** mg pro Sekunde */
  get rate() {
    let r = 0;
    for (const id of this.on) r += MACHINES[this.stage.content.id]?.[id]?.rate ?? 0;
    return r;
  }

  /** Reinigungsgrad 0..1 bezogen auf die Schwelle */
  progress(m: Machine) {
    if ('region' in m.by) return clamp01(this.stage.dust.regionCleaned(m.by.region) / BALANCE.parts.reviveAt);
    if ('zone' in m.by) return clamp01(this.stage.dust.zoneCleaned(m.by.zone) / BALANCE.parts.zoneAt);
    return 0;
  }

  /** `now`: aus dem Spielstand, ohne Anlauf */
  start(m: Machine, now = false) {
    this.on.add(m.id);
    for (const f of this.fans) if (m.fans.includes(f.fan.id)) {
      f.running = !this.dark;
      if (now) f.speed = Math.abs(f.fan.speed);
    }
    for (const v of this.movers) if (v.mover.machine === m.id) v.running = !this.dark;
    const spot = this.stage.content.spots.find((s) => s.id === m.id);
    spot?.slots.forEach((slot, i) => (now ? this.power.set(slot, spot.power) : this.power.turnOn(slot, spot.power, 0.15 + i * 0.12)));
    if (m.rgb && now) this.lamp.forEach((l) => (l.t = 9));
    this.breeze();
  }

  private breeze() {
    this.stage.wind.level = this.dark ? 0 : clamp01(this.list.reduce((s, m) => s + (this.on.has(m.id) ? (m.wind ?? 0) : 0), 0));
  }

  /** Strom weg oder wieder da */
  blackout(on: boolean) {
    this.dark = on;
    for (const m of this.list) if (this.on.has(m.id)) for (const f of this.fans) if (m.fans.includes(f.fan.id)) f.running = !on;
    for (const v of this.movers) v.running = !on && this.on.has(v.mover.machine);
    if (!on) this.lamp.forEach((l) => (l.t = 0));
    this.breeze();
  }

  update(dt: number, time: number) {
    const { shared, content } = this.stage;
    for (const f of this.fans) f.update(dt);
    for (const v of this.movers) v.update(dt);
    const on = this.rgb && !this.dark;
    let sum = 0;
    content.lamps.forEach((_, i) => {
      const l = this.lamp[i];
      l.t = on ? l.t + dt : 0;
      // eine Gruppe nach der anderen, mit kurzem Zögern beim Zünden
      const t = l.t - i * 0.22;
      const aim = t <= 0 ? 0 : t < 0.5 ? (this.rng() < 0.5 * (1 - t / 0.5) ? 0.1 : 0.4 + t) : 1;
      l.v = on ? (t < 0.5 ? aim : damp(l.v, 1, 5, dt)) : damp(l.v, 0, 9, dt);
      sum += l.v;
    });
    paintLamps(shared, content, (i) => this.lamp[i].v, time, this.party);
    this.glow = content.lamps.length ? sum / content.lamps.length : 0;
    // Stromausfall löscht auch alle kleinen Leuchten
    this.power.dim = damp(this.power.dim, this.dark ? 0.04 : 1, this.dark ? 12 : 4, dt);
  }

  /** Anteil, zu dem ein Teil schon sauber ist, weich ab der Hälfte (für Anzeigen am Bauteil) */
  hint(m: Machine) {
    return smoothstep(0.35, 1, this.progress(m));
  }
}
