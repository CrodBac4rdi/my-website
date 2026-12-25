import { clamp } from '../core/math';

export interface Stick {
  active: boolean;
  /** Ursprung in CSS-Pixeln */
  ox: number;
  oy: number;
  /** Auslenkung −1..1 */
  x: number;
  y: number;
}

const STICK = 58;
const DRIVE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyQ', 'KeyE', 'KeyV', 'KeyF', 'KeyR', 'KeyB', 'KeyU']);

/**
 * PC: WASD + Maus. iPhone: linker Daumen fährt, rechter Daumen führt die Düse
 * und saugt; zwei Finger rechts drehen und zoomen.
 */
export class Input {
  touch = false;
  /** Mauszeiger in −1..1, null solange die Maus nicht im Spiel war */
  cursor: { x: number; y: number } | null = null;
  suckHeld = false;
  /** Letzte Zeigerstelle, Maus wie Finger; für den Vorher/Nachher-Vergleich */
  pointer: { x: number; y: number } | null = null;
  /** false: Finger steuern nicht den Roboter, sondern nur `pointer` */
  sticks = true;
  /** Werkbank: Jeder Zeiger dreht, `turn` und `tilt` zählen dann in Bildbreiten */
  bench = false;
  readonly left: Stick = { active: false, ox: 0, oy: 0, x: 0, y: 0 };
  readonly right: Stick = { active: false, ox: 0, oy: 0, x: 0, y: 0 };
  /** Kamera-Änderungen seit dem letzten Bild */
  turn = 0;
  tilt = 0;
  zoom = 1;
  onKey: (code: string, down: boolean) => void = () => {};
  /** Erste Handlung des Spielers (Hinweise ausblenden, Ton freischalten) */
  onAction: (kind: 'drive' | 'suck' | 'look') => void = () => {};
  private readonly keys = new Set<string>();
  private readonly pointers = new Map<number, { side: 'l' | 'r' | 'cam'; x: number; y: number }>();
  private drag: { id: number; x: number; y: number } | null = null;
  private readonly off: (() => void)[] = [];

  constructor(private readonly el: HTMLElement) {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, type: K, fn: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(type, fn as EventListener, o);
      this.off.push(() => t.removeEventListener(type, fn as EventListener, o));
    };
    // capture: die Website hat eigene Tastenkürzel, die im Spiel nicht auslösen sollen
    on(window, 'keydown', (e) => this.key(e, true), { capture: true });
    on(window, 'keyup', (e) => this.key(e, false), { capture: true });
    on(window, 'blur', () => this.release());
    on(el, 'pointerdown', (e) => this.down(e));
    on(window, 'pointermove', (e) => this.move(e));
    on(window, 'pointerup', (e) => this.up(e));
    on(window, 'pointercancel', (e) => this.up(e));
    on(el, 'contextmenu', (e) => e.preventDefault());
    on(el, 'wheel', (e) => {
      e.preventDefault();
      this.zoom *= Math.exp(clamp(e.deltaY, -120, 120) * 0.0011);
    }, { passive: false });
    // iOS: kein Gummiband, kein Doppeltipp-Zoom
    on(el, 'touchstart', (e) => e.preventDefault(), { passive: false });
    on(el, 'touchmove', (e) => e.preventDefault(), { passive: false });
  }

  private key(e: KeyboardEvent, down: boolean) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    // Knöpfe im HUD bleiben mit der Tastatur bedienbar
    if (e.code === 'Space' && t?.closest?.('button, a')) return;
    if (DRIVE.has(e.code)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    } else if (e.key.length === 1) e.stopImmediatePropagation();
    if (down && !e.repeat) {
      if (/^(Key[WASD]|Arrow)/.test(e.code)) this.onAction('drive');
      if (e.code === 'Space') this.onAction('suck');
      if (e.code === 'KeyQ' || e.code === 'KeyE') this.onAction('look');
    }
    if (down) this.keys.add(e.code);
    else this.keys.delete(e.code);
    if (!e.repeat) this.onKey(e.code, down);
  }

  private down(e: PointerEvent) {
    const r = this.el.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (this.bench) {
      this.touch = e.pointerType === 'touch';
      this.drag ??= { id: e.pointerId, x, y };
      return;
    }
    if (e.pointerType !== 'touch') {
      this.touch = false;
      this.setCursor(e);
      if (e.button === 0) {
        this.suckHeld = true;
        this.onAction('suck');
      } else if (e.button === 2 || e.button === 1) {
        this.drag = { id: e.pointerId, x, y };
        this.onAction('look');
      }
      return;
    }
    this.touch = true;
    this.point(e);
    if (!this.sticks) return;
    const isLeft = x < r.width * 0.5;
    const taken = [...this.pointers.values()];
    if (isLeft && !taken.some((p) => p.side === 'l')) {
      this.pointers.set(e.pointerId, { side: 'l', x, y });
      Object.assign(this.left, { active: true, ox: x, oy: y, x: 0, y: 0 });
    } else if (!isLeft && !taken.some((p) => p.side !== 'l')) {
      this.pointers.set(e.pointerId, { side: 'r', x, y });
      Object.assign(this.right, { active: true, ox: x, oy: y, x: 0, y: 0 });
      this.onAction('suck');
    } else {
      // zweiter Finger rechts: Kamera
      for (const p of this.pointers.values()) if (p.side === 'r') p.side = 'cam';
      this.pointers.set(e.pointerId, { side: 'cam', x, y });
      this.right.active = false;
      this.onAction('look');
    }
  }

  private point(e: PointerEvent) {
    const r = this.el.getBoundingClientRect();
    return (this.pointer = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: 1 - ((e.clientY - r.top) / r.height) * 2 });
  }

  private setCursor(e: PointerEvent) {
    this.cursor = this.point(e);
  }

  private move(e: PointerEvent) {
    const r = this.el.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (this.bench) {
      if (this.drag?.id !== e.pointerId) return;
      this.turn += (x - this.drag.x) / r.width;
      this.tilt += (y - this.drag.y) / r.height;
      Object.assign(this.drag, { x, y });
      return;
    }
    if (e.pointerType !== 'touch') {
      this.setCursor(e);
      if (this.drag && this.drag.id === e.pointerId) {
        this.turn -= (x - this.drag.x) * 0.0052;
        this.tilt += (y - this.drag.y) * 0.0034;
        this.drag.x = x;
        this.drag.y = y;
      }
      return;
    }
    if (!this.sticks) this.point(e);
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    if (p.side === 'cam') {
      const other = [...this.pointers.values()].find((o) => o.side === 'cam' && o !== p);
      this.turn -= (x - p.x) * 0.0038;
      this.tilt += (y - p.y) * 0.002;
      if (other) {
        const d0 = Math.hypot(p.x - other.x, p.y - other.y), d1 = Math.hypot(x - other.x, y - other.y);
        if (d0 > 20 && d1 > 20) this.zoom *= clamp(d0 / d1, 0.9, 1.1);
      }
    } else {
      const s = p.side === 'l' ? this.left : this.right;
      let dx = x - s.ox, dy = y - s.oy;
      const l = Math.hypot(dx, dy);
      if (l > STICK) {
        // Ursprung läuft mit, damit der Daumen nie „festhängt"
        s.ox += dx * (1 - STICK / l);
        s.oy += dy * (1 - STICK / l);
        dx *= STICK / l;
        dy *= STICK / l;
      }
      s.x = dx / STICK;
      s.y = dy / STICK;
      if (p.side === 'l' && l > 12) this.onAction('drive');
    }
    p.x = x;
    p.y = y;
  }

  /** Wird der PC auf der Werkbank gerade gehalten? */
  get held() {
    return this.bench && this.drag !== null;
  }

  private up(e: PointerEvent) {
    if (this.bench) {
      if (this.drag?.id === e.pointerId) this.drag = null;
      return;
    }
    if (e.pointerType !== 'touch') {
      if (e.button === 0 || e.type === 'pointercancel') this.suckHeld = false;
      if (this.drag?.id === e.pointerId) this.drag = null;
      return;
    }
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (p?.side === 'l') Object.assign(this.left, { active: false, x: 0, y: 0 });
    if (p?.side === 'r') Object.assign(this.right, { active: false, x: 0, y: 0 });
  }

  release() {
    this.keys.clear();
    this.suckHeld = false;
    this.drag = null;
    this.turn = this.tilt = 0;
    this.pointers.clear();
    Object.assign(this.left, { active: false, x: 0, y: 0 });
    Object.assign(this.right, { active: false, x: 0, y: 0 });
  }

  /** Fahrwunsch relativ zum Bild: x rechts, y nach oben (weg von der Kamera) */
  drive(): { x: number; y: number } {
    const k = this.keys;
    let x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let y = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    if (this.left.active) {
      const l = Math.hypot(this.left.x, this.left.y);
      const g = l < 0.14 ? 0 : (l - 0.14) / 0.86 / l;
      x = this.left.x * g;
      y = -this.left.y * g;
    }
    const l = Math.hypot(x, y);
    return l > 1 ? { x: x / l, y: y / l } : { x, y };
  }

  get turnKeys() {
    return (this.keys.has('KeyQ') ? 1 : 0) - (this.keys.has('KeyE') ? 1 : 0);
  }

  get space() {
    return this.keys.has('Space');
  }

  dispose() {
    for (const f of this.off) f();
    this.release();
  }
}
