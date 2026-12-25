import type { UpgradeId } from '../config/balance';

/** Schnittstelle zwischen Spiel und Oberfläche (React liest, das Spiel schreibt). */
export interface Toast {
  id: number;
  text: string;
  /** Ertrag in mg, falls es einen gab */
  gain?: number;
}

/** Ware im Ausbau-Menü */
export interface Offer {
  id: UpgradeId;
  level: number;
  max: number;
  /** null = voll ausgebaut */
  price: number | null;
  ok: boolean;
}

export interface Alarm {
  kind: 'short' | 'heat' | 'fall' | 'leak';
  phase: 'warnt' | 'läuft' | 'zuSpaet';
  place: string;
  /** Sekunden, gerundet */
  left: number;
  /** 0..1 */
  time: number;
  cleaned: number;
}

export interface HudState {
  tank: number;
  capacity: number;
  /** ins Depot gebracht und noch nicht ausgegeben */
  bank: number;
  /** Dauerertrag in mg pro Minute */
  rate: number;
  /** Dasselbe bei geschlossenem Spiel */
  idle: number;
  /** 0..1 */
  cleaned: number;
  zones: readonly { id: number; name: string; clean: number; done: boolean }[];
  /** Laufende Teile und insgesamt */
  parts: readonly [number, number];
  goal: { text: string; progress: number | null; shop: boolean } | null;
  alarm: Alarm | null;
  shop: readonly Offer[];
  /** Empfehlung, die schon bezahlbar ist */
  offer: Offer | null;
  /** Druckluft: Stufe (0 = nicht gekauft) */
  air: number;
  /** Restzeit des Turbos, 0..1 */
  turbo: number;
  /** Seilstation in Reichweite: Beschriftung, und ob der Haken da ist */
  rope: { label: string; ready: boolean; price: number } | null;
  finds: readonly [number, number];
  atDock: boolean;
  wiping: boolean;
  /** Blick auf den ganzen PC */
  wide: boolean;
  done: boolean;
  /** Abschlusstafel: erst nach der Druckwelle, sonst tippt der Daumen versehentlich auf Neustart */
  summary: boolean;
  /** Ausbau-Menü offen */
  open: boolean;
  /** Ertrag, während das Spiel zu war */
  away: { gain: number; seconds: number } | null;
  /** Spielzeit seit der ersten Eingabe, eingefroren sobald alles sauber ist */
  seconds: number;
  earned: number;
  toasts: readonly Toast[];
  /** noch nicht ausprobierte Bedienung */
  hints: { drive: boolean; suck: boolean; look: boolean };
  touch: boolean;
  /** false: Der Browser speichert nichts */
  saves: boolean;
}

/** Wegweiser im Bild, Ort in CSS-Pixeln */
export interface Marker {
  id: string;
  text: string;
  tone: 'goal' | 'alarm' | 'find' | 'dock';
  x: number;
  y: number;
  /** Richtung nach draußen in Radiant, null = zeigt direkt auf die Stelle */
  angle: number | null;
  /** Die Stelle selbst, das Schild schwebt darüber */
  spot: { x: number; y: number };
}

/** Schwebende Zahl am Ort des Geschehens (Welt) */
export interface Pop {
  id: number;
  text: string;
  x: number;
  y: number;
  z: number;
  t: number;
}

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>, keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((k) => same(x[k], y[k]));
};

/** Zustand, den React liest und das Spiel schreibt */
export class Store<T extends object> {
  private readonly subs = new Set<() => void>();

  constructor(public state: T) {}

  subscribe = (fn: () => void) => {
    this.subs.add(fn);
    return () => {
      this.subs.delete(fn);
    };
  };

  get = () => this.state;

  /** Meldet nur echte Änderungen und behält unveränderte Teile, damit React nichts umsonst zeichnet. */
  set(part: Partial<T>) {
    const next = { ...this.state } as Record<string, unknown>;
    let changed = false;
    for (const [k, v] of Object.entries(part))
      if (!same(next[k], v)) {
        next[k] = v;
        changed = true;
      }
    if (!changed) return;
    this.state = next as unknown as T;
    for (const f of this.subs) f();
  }
}

export class HudStore extends Store<HudState> {
  readonly pops: Pop[] = [];
  private nextId = 1;

  constructor(touch: boolean) {
    super({
      tank: 0, capacity: 1, bank: 0, rate: 0, idle: 0, cleaned: 0, zones: [], parts: [0, 0], goal: null, alarm: null, shop: [], offer: null, air: 0, turbo: 0, rope: null,
      finds: [0, 0], atDock: false, wiping: false, wide: false, done: false, summary: false, open: false, away: null, seconds: 0, earned: 0, toasts: [],
      hints: { drive: true, suck: true, look: true }, touch, saves: true,
    });
  }

  toast(text: string, gain?: number) {
    const id = this.nextId++;
    this.set({ toasts: [...this.state.toasts.slice(-2), { id, text, gain }] });
    setTimeout(() => this.set({ toasts: this.state.toasts.filter((t) => t.id !== id) }), 3600);
  }

  pop(text: string, x: number, y: number, z: number) {
    if (this.pops.length > 5) this.pops.shift();
    this.pops.push({ id: this.nextId++, text, x, y, z, t: 0 });
  }

  hintDone(k: keyof HudState['hints']) {
    if (this.state.hints[k]) this.set({ hints: { ...this.state.hints, [k]: false } });
  }
}
