import type { CaseContent } from '../cases/caseTypes';
import { BALANCE } from '../config/balance';
import { showGlyphs } from './power';

type Key = NonNullable<CaseContent['turbo']>;

// „LO“ und „HI“ wie auf den Anzeigen von damals
const LO = [0b0111000, 0b0111111], HI = [0b1110110, 0b0110000];

/** Anzeige und Leuchte der Turboplatine. `lamp` und `bright` 0..1 */
export function showTurbo(out: Float32Array, key: Key, high: boolean, lamp: number, bright: number) {
  showGlyphs(out, key.display, high ? HI : LO, bright);
  out[key.lamp] = lamp * bright;
}

/** Turbotaste: Wer darüberfährt, fährt und saugt eine Weile mit hohem Takt. */
export class Turbo {
  /** Restzeit in s, 0 = aus */
  left = 0;
  /** Schon einmal gedrückt? Bis dahin zeigt ein Wegweiser hin */
  used = false;
  live = false;
  private pause = 0;

  constructor(readonly key: Key, private readonly out: Float32Array) {}

  get ready() {
    return this.live && this.pause <= 0;
  }

  get speed() {
    return this.left > 0 ? BALANCE.turbo.speed : 1;
  }

  get power() {
    return this.left > 0 ? BALANCE.turbo.power : 1;
  }

  /** `at`: Roboter auf der Karte, null = in der Luft. `dim`: Helligkeit bei Stromausfall. true in dem Moment, in dem er anspringt */
  update(dt: number, time: number, at: { x: number; z: number } | null, live: boolean, dim: number) {
    const { key } = this, T = BALANCE.turbo;
    this.live = live;
    this.left = live ? Math.max(0, this.left - dt) : 0;
    this.pause = Math.max(0, this.pause - dt);
    const hit = this.ready && at !== null && Math.hypot(at.x - key.x, at.z - key.z) < key.r;
    if (hit) {
      this.left = T.time;
      this.pause = T.time + T.pause;
      this.used = true;
    }
    const on = this.left > 0;
    // Wieder bereit: Sie blinkt, bis jemand kommt
    showTurbo(this.out, key, on, on ? 1 : this.ready ? 0.15 + 0.85 * (0.5 + 0.5 * Math.sin(time * 5)) : 0, live || dim < 1 ? dim : 0);
    return hit;
  }
}
