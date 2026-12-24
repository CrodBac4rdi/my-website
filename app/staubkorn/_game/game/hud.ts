/** Schnittstelle zwischen Spiel und Oberfläche (React liest, das Spiel schreibt). */
export interface Toast {
  id: number;
  text: string;
  /** Ertrag in mg, falls es einen gab */
  gain?: number;
}

export interface HudState {
  tank: number;
  capacity: number;
  /** ins Depot gebracht */
  bank: number;
  /** 0..1 */
  cleaned: number;
  atDock: boolean;
  wiping: boolean;
  done: boolean;
  /** Abschlusstafel: erst nach der Druckwelle, sonst tippt der Daumen versehentlich auf Neustart */
  summary: boolean;
  /** Spielzeit seit der ersten Eingabe, eingefroren sobald alles sauber ist */
  seconds: number;
  toasts: readonly Toast[];
  /** noch nicht ausprobierte Bedienung */
  hints: { drive: boolean; suck: boolean; look: boolean; dock: boolean };
  touch: boolean;
}

export class HudStore {
  state: HudState;
  private readonly subs = new Set<() => void>();
  private nextId = 1;

  constructor(capacity: number, touch: boolean) {
    this.state = {
      tank: 0, capacity, bank: 0, cleaned: 0, atDock: false, wiping: false, done: false, summary: false, seconds: 0, toasts: [],
      hints: { drive: true, suck: true, look: true, dock: false }, touch,
    };
  }

  subscribe = (fn: () => void) => {
    this.subs.add(fn);
    return () => {
      this.subs.delete(fn);
    };
  };

  get = () => this.state;

  set(part: Partial<HudState>) {
    let changed = false;
    for (const k in part) if (this.state[k as keyof HudState] !== part[k as keyof HudState]) changed = true;
    if (!changed) return;
    this.state = { ...this.state, ...part };
    for (const f of this.subs) f();
  }

  toast(text: string, gain?: number) {
    const id = this.nextId++;
    this.set({ toasts: [...this.state.toasts.slice(-2), { id, text, gain }] });
    setTimeout(() => this.set({ toasts: this.state.toasts.filter((t) => t.id !== id) }), 3400);
  }

  hintDone(k: keyof HudState['hints']) {
    if (this.state.hints[k]) this.set({ hints: { ...this.state.hints, [k]: false } });
  }
}
