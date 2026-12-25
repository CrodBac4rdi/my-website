import { UPGRADES, type UpgradeId } from '../config/balance';
import { type Levels, UPGRADE_IDS } from './economy';

const VERSION = 1;

/** Spielstand eines Cases. Alles, was fehlt oder nicht passt, fängt frisch an. */
export interface SaveData {
  v: number;
  /** Zeitstempel in ms */
  at: number;
  bank: number;
  tank: number;
  earned: number;
  level: Levels;
  /** Staubkarte, siehe DustField.snapshot; null = frisch verstaubt */
  dust: string | null;
  /** laufende Teile, saubere Bereiche, freigepustete Ziele, Fundstücke */
  parts: string[];
  zones: number[];
  aired: string[];
  finds: string[];
  /** gespannte Seile */
  ropes: string[];
  veil: number[];
  bunnies: { x: number; z: number; r: number; stuck?: boolean; mg?: number }[] | null;
  finished: boolean;
  /** 0..1, für die Werkbank. Fehlt in alten Spielständen */
  cleaned: number;
  /** Spielzeit in s */
  played: number;
  /** mg pro Sekunde, während das Spiel zu ist, ohne Ausbau der Werkstatt */
  rate: number;
  hints: string[];
}

const encode = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x2000) s += String.fromCharCode(...b.subarray(i, i + 0x2000));
  return btoa(s);
};
const decode = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const packDust = encode;
/** Unlesbares ergibt eine leere Karte, die zu keinem Case passt */
export const unpackDust = (s: string) => {
  try {
    return decode(s);
  } catch {
    return new Uint8Array(0);
  }
};

/** Frisch verstaubt: Geld und Ausbau bleiben, alles andere beginnt von vorn */
export const dustyAgain = <T extends Omit<SaveData, 'v' | 'at'>>(d: T): T => ({
  ...d, tank: 0, dust: null, parts: [], zones: [], aired: [], finds: [], ropes: [], veil: [], bunnies: null, finished: false, cleaned: 0, played: 0, rate: 0,
});

/** Spielstand im Browser. `key` null: nur im Speicher (Testbetrieb). */
export class SaveSlot {
  constructor(private readonly key: string | null) {}

  load(): SaveData | null {
    if (!this.key) return null;
    try {
      const d = JSON.parse(localStorage.getItem(this.key) ?? 'null') as Partial<SaveData> | null;
      if (!d || d.v !== VERSION) return null;
      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
      const list = <T>(v: unknown, ok: (x: unknown) => boolean) => (Array.isArray(v) ? (v.filter(ok) as T[]) : []);
      const text = (x: unknown) => typeof x === 'string';
      const level = Object.fromEntries(UPGRADE_IDS.map((id: UpgradeId) => [id, Math.min(UPGRADES[id].price.length, Math.floor(num(d.level?.[id])))])) as Levels;
      return {
        v: VERSION, at: num(d.at), bank: num(d.bank), tank: num(d.tank), earned: num(d.earned), level,
        dust: typeof d.dust === 'string' ? d.dust : null,
        parts: list(d.parts, text), zones: list(d.zones, (x) => typeof x === 'number'), aired: list(d.aired, text), finds: list(d.finds, text), ropes: list(d.ropes, text),
        veil: list(d.veil, (x) => typeof x === 'number'), bunnies: Array.isArray(d.bunnies) ? d.bunnies.filter((b) => [b?.x, b?.z, b?.r].every(Number.isFinite)) : null,
        finished: d.finished === true, cleaned: d.finished === true ? 1 : Math.min(1, num(d.cleaned)), played: num(d.played), rate: num(d.rate), hints: list(d.hints, text),
      };
    } catch {
      return null;
    }
  }

  /** false: Der Browser speichert nicht (voll oder privater Modus) */
  store(d: Omit<SaveData, 'v' | 'at'>): boolean {
    if (!this.key) return true;
    try {
      localStorage.setItem(this.key, JSON.stringify({ v: VERSION, at: Date.now(), ...d }));
      return true;
    } catch {
      return false;
    }
  }

  clear() {
    if (this.key) localStorage.removeItem(this.key);
  }
}
