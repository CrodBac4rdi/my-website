import { BALANCE, type PerkId, WORKSHOP } from '../config/balance';
import type { Levels } from './economy';
import { type SaveData, SaveSlot } from './save';

export const PERK_IDS = Object.keys(WORKSHOP.perks) as PerkId[];
export type Perks = Record<PerkId, number>;

const KEY = 'staubkorn-werkstatt';
const VERSION = 1;

/**
 * Das Staubglas: gemeinsame Kasse der Werkstatt. Fertige PCs zahlen ein, auch wenn man gerade an einem
 * anderen putzt oder das Spiel zu ist. Bezahlt werden damit Vorteile für alle PCs.
 */
export class Jar {
  bank = 0;
  readonly perks = Object.fromEntries(PERK_IDS.map((id) => [id, 0])) as Perks;
  /** Zuletzt besuchter PC */
  last = '';
  /** Zeitstempel der letzten Gutschrift in ms, 0 = noch nie */
  private at = 0;
  private readonly slots = new Map<string, SaveSlot>();
  private readonly pcs = new Map<string, SaveData | null>();

  /** `keep` false: Testbetrieb, nichts bleibt gespeichert */
  constructor(ids: readonly string[], private readonly keep: boolean) {
    for (const id of ids) {
      const slot = new SaveSlot(keep ? `staubkorn-${id}` : null);
      this.slots.set(id, slot);
      this.pcs.set(id, slot.load());
    }
    if (keep) this.read();
    // Spielstände aus der Zeit vor der Werkstatt: Sie öffnet bei dem PC, an dem zuletzt geputzt wurde
    if (!this.last) for (const [id, d] of this.pcs) if (d && d.at > (this.pc(this.last)?.at ?? 0)) this.last = id;
    // Ein fertiger PC spart nicht mehr für sich: Sein Geld gehört ins Glas
    for (const [id, d] of this.pcs) {
      if (!d?.finished || d.bank + d.tank <= 0) continue;
      this.bank += d.bank + d.tank;
      this.store(id, { ...d, bank: 0, tank: 0 });
    }
  }

  private read() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { v?: number; at?: number; bank?: number; perks?: Partial<Perks>; last?: string } | null;
      if (!d || d.v !== VERSION) return;
      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
      this.bank = num(d.bank);
      this.at = num(d.at);
      this.last = typeof d.last === 'string' ? d.last : '';
      for (const id of PERK_IDS) this.perks[id] = Math.min(WORKSHOP.perks[id].price.length, Math.floor(num(d.perks?.[id])));
    } catch {
      // Unlesbar: Das Glas beginnt leer, die PCs bleiben
    }
  }

  save() {
    this.at = Date.now();
    if (!this.keep) return true;
    try {
      localStorage.setItem(KEY, JSON.stringify({ v: VERSION, at: this.at, bank: Math.round(this.bank), perks: this.perks, last: this.last }));
      return true;
    } catch {
      return false;
    }
  }

  // ---- PCs -------------------------------------------------------------------------

  /** Spielstand eines PCs, null = noch nie angefasst */
  pc(id: string) {
    return this.pcs.get(id) ?? null;
  }

  store(id: string, d: Omit<SaveData, 'v' | 'at'>) {
    this.pcs.set(id, { v: 1, at: Date.now(), ...d });
    return this.slots.get(id)?.store(d) ?? true;
  }

  clear(id: string) {
    this.pcs.set(id, null);
    this.slots.get(id)?.clear();
  }

  // ---- Ertrag ----------------------------------------------------------------------

  private get bonus() {
    return 1 + WORKSHOP.night * this.perks.night;
  }

  /** Was ein fertiger PC mit dem jetzigen Ausbau der Werkstatt einzahlt. `rate`: Play.offlineRate, `open`: Spiel läuft gerade */
  flow(rate: number, open: boolean) {
    return rate * this.gain * this.bonus * (open ? WORKSHOP.live : 1);
  }

  /** mg pro Sekunde eines fertigen PCs */
  rateOf(id: string, open: boolean) {
    const d = this.pc(id);
    return d?.finished ? this.flow(d.rate, open) : 0;
  }

  /** mg pro Sekunde aller fertigen PCs zusammen */
  rate(open: boolean) {
    let r = 0;
    for (const id of this.pcs.keys()) r += this.rateOf(id, open);
    return r;
  }

  /** Läuft jeden Schritt mit, egal wo man gerade ist */
  earn(dt: number) {
    this.bank += this.rate(true) * dt;
  }

  /** Gutschrift für die Zeit, in der das Spiel zu war */
  credit(now: number): { gain: number; seconds: number } | null {
    if (!this.at) return null;
    const seconds = Math.min((now - this.at) / 1000, BALANCE.offline.hours * 3600), gain = Math.floor(seconds * this.rate(false));
    this.at = now;
    if (!(gain > 0)) return null;
    this.bank += gain;
    return { gain, seconds: Math.round(seconds) };
  }

  // ---- Vorteile --------------------------------------------------------------------

  price(id: PerkId): number | null {
    return WORKSHOP.perks[id].price[this.perks[id]] ?? null;
  }

  buy(id: PerkId) {
    const p = this.price(id);
    if (p === null || this.bank < p) return false;
    this.bank -= p;
    this.perks[id]++;
    this.save();
    return true;
  }

  /** Faktor auf alles, was Roboter und laufende Teile einbringen */
  get gain() {
    return 1 + WORKSHOP.yield * this.perks.yield;
  }

  /** Ausbau, mit dem der Roboter in jedem PC mindestens beginnt */
  get start(): Partial<Levels> {
    const p = this.perks;
    return { suction: p.motor, tank: p.pot, helper: p.crew, dog: p.nose };
  }
}
