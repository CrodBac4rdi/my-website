import * as THREE from 'three';
import { caseInfo, type CaseInfo, CASES } from '../cases';
import { type PerkId, WORKSHOP } from '../config/balance';
import { FRAME, isTouchDevice, pickQuality, type Quality } from '../config/quality';
import { clamp, clamp01 } from '../core/math';
import { buildMinis, type MiniGeometry } from '../robot/minis';
import { buildRobot, type RobotGeometry } from '../robot/model';
import { Store } from './hud';
import { Input } from './input';
import { Jar, PERK_IDS } from './jar';
import { Session, type SessionHost } from './session';
import { Studio } from './studio';
import { Workshop } from './workshop';

/** Abstand zwischen zwei Sicherungen an der Werkbank (s) */
const SAVE_EVERY = 10;
/** Abwesenheit unter einer Minute ist keine Meldung wert */
const AWAY_MIN = 60;

/** Karte eines PCs auf der Werkbank */
export interface PcCard {
  id: string;
  name: string;
  hint: string;
  /** 0..1 */
  clean: number;
  started: boolean;
  done: boolean;
  /** mg pro Minute ins Staubglas */
  rate: number;
}

/** Vorteil, den man in der Werkstatt kaufen kann */
export interface PerkOffer {
  id: PerkId;
  level: number;
  max: number;
  /** null = voll ausgebaut */
  price: number | null;
  ok: boolean;
}

/** Zustand der Werkstatt für die Oberfläche */
export interface ViewState {
  /** `in` und `out`: unterwegs, die Staubwolke verdeckt den Umbau */
  mode: 'bench' | 'in' | 'case' | 'out';
  /** PC im Blick */
  index: number;
  pcs: readonly PcCard[];
  /** Staubglas in mg, Zufluss in mg pro Minute offen und geschlossen */
  jar: number;
  rate: number;
  idle: number;
  perks: readonly PerkOffer[];
  /** Werkstatt-Ausbau offen */
  open: boolean;
  /** Ertrag, während das Spiel zu war */
  away: { gain: number; seconds: number } | null;
  cloud: { name: string; hint: string; phase: 'in' | 'hold' | 'out' } | null;
  /** Zählt bei jeder neuen Runde hoch */
  round: number;
  touch: boolean;
  /** Der Aufbau ist gescheitert */
  broken: boolean;
}

type Scene = 'bench' | 'case';

/** Fenster, Eingabe, Bildschleife und der Wechsel zwischen Werkbank und PC. Was im PC passiert, steht in session.ts. */
export class Game implements SessionHost {
  readonly renderer: THREE.WebGLRenderer;
  readonly q: Quality;
  readonly studio: Studio;
  readonly input: Input;
  readonly jar: Jar;
  readonly bench: Workshop;
  readonly view: Store<ViewState>;
  readonly touch = isTouchDevice();
  readonly calm: boolean;
  session: Session | null = null;
  time = 0;
  /** Testbetrieb: Bilder nur auf Zuruf */
  auto = true;
  ready = false;
  css = { w: 1, h: 1 };
  private readonly direct: CaseInfo | null;
  /** Umbau läuft, die Bildschleife steht */
  private halt = false;
  private moving = false;
  private raf = 0;
  private last = 0;
  private scale = 1;
  /** Gemessene Auflösung je Schauplatz, 0 = noch nicht gemessen */
  private readonly scales: Record<Scene, number> = { bench: 0, case: 0 };
  /** Regler der Auflösung: `ceil` ruckelte zuletzt und bleibt `patience` Messungen lang tabu */
  private readonly perf = { sum: 0, n: 0, rest: 0, ceil: Infinity, patience: 0 };
  private goal = FRAME.fast;
  private fps = 0;
  private gone = false;
  private checked = false;
  private readonly resize: ResizeObserver;
  private leftAt = 0;
  private pub = 0;
  private saveIn = SAVE_EVERY;
  /** Beginn eines Tipps, um ihn vom Drehen zu unterscheiden */
  private tap: { x: number; y: number; t: number } | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
    const gl = this.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    this.q = pickQuality(ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '');
    this.calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const query = new URLSearchParams(window.location.search);
    this.auto = !query.has('test');
    // `?pc=` geht ohne Umweg über die Werkbank in einen PC (Prüfwerkzeuge)
    this.direct = caseInfo(query.get('pc'));
    this.jar = new Jar(CASES.map((c) => c.id), this.auto || query.has('stand'));
    this.view = new Store<ViewState>({
      mode: this.direct ? 'case' : 'bench', index: 0, pcs: [], jar: 0, rate: 0, idle: 0, perks: [], open: false, away: null, cloud: null, round: 0, touch: this.touch, broken: false,
    });
    this.studio = new Studio(this.renderer, this.q);
    this.input = new Input(canvas);
    this.input.onAction = (k) => this.session?.action(k);
    this.input.onKey = (code, down) => {
      if (down) this.key(code);
    };
    this.bench = new Workshop(this.studio, this.input, this.jar, this.calm);
    const gain = this.jar.credit(Date.now());
    if (gain && gain.seconds > AWAY_MIN && gain.gain >= 10) this.view.set({ away: gain });
    if (this.direct) {
      this.begin(this.direct);
      this.session!.fadeIn = true;
    }
    document.addEventListener('visibilitychange', this.onVisible);
    window.addEventListener('pagehide', this.onLeave);
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointerup', this.onUp);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(canvas);
    this.fit();
  }

  // ---- Prüfskripte greifen hier auf die laufende Runde zu ----------------------------

  get play() {
    return this.session!.play;
  }

  get stage() {
    return this.session!.stage;
  }

  get rig() {
    return this.session!.rig;
  }

  get robot() {
    return this.session!.robot;
  }

  get hud() {
    return this.session!.hud;
  }

  // ---- Speichern -------------------------------------------------------------------

  private save() {
    if (this.gone) return;
    if (this.session) this.session.save();
    else this.jar.save();
  }

  private readonly onLeave = () => this.save();

  private readonly onVisible = () => {
    if (document.hidden) {
      this.leftAt = Date.now();
      this.input.release();
      this.save();
    } else if (this.leftAt) {
      const now = Date.now(), seconds = (now - this.leftAt) / 1000, gain = this.jar.credit(now);
      this.session?.credit(seconds);
      if (gain && seconds > AWAY_MIN && gain.gain >= 10 && !this.session) this.view.set({ away: gain });
      this.leftAt = 0;
      this.last = 0;
    }
  };

  // ---- Werkbank und PC ---------------------------------------------------------------

  /** Baut die Runde an einem PC auf. Dauert ein paar hundert Millisekunden am Stück. */
  private begin(info: CaseInfo) {
    const { q, renderer } = this, fine = q.name !== 'low', index = CASES.indexOf(info);
    let robot!: RobotGeometry, minis!: MiniGeometry;
    const content = info.build(q, renderer.capabilities.getMaxAnisotropy(), (labels) => {
      robot = buildRobot(labels, fine);
      minis = buildMinis(labels, fine);
    });
    this.input.bench = false;
    this.input.sticks = true;
    this.input.release();
    this.jar.last = info.id;
    this.bench.open(index);
    this.session = new Session(this, content, { robot, minis });
    this.studio.shafts = 1;
    this.view.set({ mode: 'case', index, open: false, away: null, round: this.view.state.round + 1 });
  }

  private end() {
    this.session?.dispose();
    this.session = null;
  }

  private readonly wait = (seconds: number) => new Promise<void>((done) => setTimeout(done, this.calm ? Math.min(seconds, 0.35) * 1000 : seconds * 1000));
  /** Erst wenn das letzte Bild wirklich zu sehen ist: Der Umbau danach blockiert kurz */
  private readonly painted = () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 0)));

  /** Umbau hinter der Staubwolke: neue Szene aufbauen, Shader übersetzen, Tempo messen */
  private async rebuild(scene: Scene, build: () => void | Promise<void>) {
    this.halt = true;
    await this.painted();
    if (this.gone) return;
    await build();
    if (this.gone) return;
    this.step(1 / 60);
    await (this.session ? this.session.stage.compile() : this.studio.compile());
    if (this.gone) return;
    this.tune(scene);
    this.halt = false;
    this.last = 0;
  }

  private fail(e: unknown) {
    console.error(e);
    if (!this.gone) this.view.set({ broken: true });
  }

  /** Kamera fliegt auf den PC zu, eine Staubwolke zieht vorbei, dahinter geht der Flug im PC weiter */
  async enter(index = this.bench.index) {
    const info = CASES[index];
    if (this.moving || this.session || !info || !this.ready) return;
    this.moving = true;
    this.bench.select(index);
    this.input.release();
    this.view.set({ mode: 'in', index, open: false, away: null });
    try {
      this.bench.approach();
      await this.wait(0.7);
      this.cloud(info, 'in');
      await this.wait(0.55);
      this.cloud(info, 'hold');
      await this.rebuild('case', () => this.begin(info));
      if (this.gone) return;
      this.part(info);
    } catch (e) {
      this.fail(e);
    }
    this.moving = false;
  }

  /** Zurück an die Werkbank */
  async leave() {
    const { session } = this;
    if (this.moving || !session) return;
    this.moving = true;
    const info = CASES[this.bench.index];
    try {
      session.depart(1.3);
      this.view.set({ mode: 'out' });
      await this.wait(1.0);
      this.cloud(null, 'in');
      await this.wait(0.55);
      this.cloud(null, 'hold');
      await this.rebuild('bench', async () => {
        session.save();
        const at = session.rig.target.clone();
        this.end();
        await this.bench.fill(this.painted);
        this.bench.close(at);
        this.input.bench = true;
        this.view.set({ mode: 'bench' });
      });
      if (this.gone) return;
      this.part(info);
    } catch (e) {
      this.fail(e);
    }
    this.moving = false;
  }

  /** Denselben PC neu aufbauen: frisch verstaubt oder ganz von vorn */
  async renew(all: boolean) {
    const { session } = this;
    if (this.moving || !session) return;
    this.moving = true;
    const info = CASES[this.bench.index];
    try {
      this.cloud(info, 'in');
      await this.wait(0.55);
      this.cloud(info, 'hold');
      await this.rebuild('case', () => {
        session.forget(all);
        this.end();
        this.begin(info);
      });
      if (this.gone) return;
      this.part(info);
    } catch (e) {
      this.fail(e);
    }
    this.moving = false;
  }

  private cloud(info: CaseInfo | null, phase: 'in' | 'hold') {
    this.view.set({ cloud: { name: info?.name ?? '', hint: info?.hint ?? '', phase } });
  }

  /** Die Wolke zieht ab */
  private part(info: CaseInfo) {
    const { cloud } = this.view.state;
    this.view.set({ cloud: { name: cloud?.name ?? info.name, hint: cloud?.hint ?? '', phase: 'out' } });
    setTimeout(() => {
      if (!this.gone && this.view.state.cloud?.phase === 'out') this.view.set({ cloud: null });
    }, 900);
  }

  select(index: number) {
    if (this.moving || this.session) return;
    this.bench.select(clamp(index, 0, CASES.length - 1));
    this.view.set({ index: this.bench.index });
  }

  /** Werkstatt-Ausbau */
  shop(open: boolean) {
    this.view.set({ open });
  }

  buy(id: PerkId) {
    if (this.jar.buy(id)) this.pub = 1;
  }

  closeAway() {
    this.view.set({ away: null });
  }

  private key(code: string) {
    if (this.moving) return;
    if (this.session) return this.session.key(code);
    const { open, away } = this.view.state;
    if (code === 'Escape') this.view.set({ open: false, away: null });
    if (code === 'KeyU') this.shop(!open);
    if (open || away) return;
    if (code === 'KeyA' || code === 'ArrowLeft') this.select(this.bench.index - 1);
    if (code === 'KeyD' || code === 'ArrowRight') this.select(this.bench.index + 1);
    if (code === 'Enter' || code === 'Space' || code === 'KeyW' || code === 'ArrowUp') void this.enter();
  }

  /** Tipp auf einen PC: Der Nachbar kommt nach vorn, in den vorderen geht es hinein */
  private readonly onDown = (e: PointerEvent) => {
    this.tap = this.session || this.moving ? null : { x: e.clientX, y: e.clientY, t: performance.now() };
  };

  private readonly onUp = (e: PointerEvent) => {
    const { tap } = this;
    this.tap = null;
    if (!tap || this.session || this.moving || Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 9 || performance.now() - tap.t > 450) return;
    if (this.view.state.open || this.view.state.away) return;
    const r = this.canvas.getBoundingClientRect(), i = this.bench.hit(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    if (i === null) return;
    if (i === this.bench.index) void this.enter();
    else this.select(i);
  };

  // ---- Bild und Tempo --------------------------------------------------------------

  /** Hinter dem Ladebildschirm: Werkbank aufbauen, Shader übersetzen, Tempo messen. Dann loslaufen. */
  async start() {
    if (!this.direct) {
      await this.bench.fill(this.painted);
      if (this.gone) return;
      const at = Math.max(0, CASES.findIndex((c) => c.id === this.jar.last));
      this.bench.face(at, this.calm ? 1 : 1.35);
      this.input.bench = true;
      this.view.set({ index: at });
    }
    this.step(1 / 60);
    if (this.auto) {
      await (this.session ? this.session.stage.compile() : this.studio.compile());
      if (this.gone) return;
      this.tune(this.session ? 'case' : 'bench');
      this.raf = requestAnimationFrame(this.frame);
    }
    this.ready = true;
  }

  /** Erstes Bild eines Schauplatzes: einmal zeichnen, beim ersten Besuch messen */
  private tune(scene: Scene) {
    Object.assign(this.perf, { sum: 0, n: 0, rest: 1, ceil: Infinity, patience: 0 });
    if (!this.auto) return;
    this.draw();
    if (!this.checked) this.checkDepth();
    if (this.scales[scene]) this.setScale(this.scales[scene]);
    else this.measure();
    this.scales[scene] = this.scale;
  }

  private checkDepth() {
    this.checked = true;
    const { camera, pipeline } = this.studio, at = this.session ? this.session.rig.target : this.bench.middle;
    if (pipeline.depthWorks(0.5, 0.5, camera.position.distanceTo(at))) return;
    pipeline.dropMsaa();
    this.studio.shared.uGrain.value = 1;
    this.draw();
  }

  /** Ein paar Bilder stoppen und die Auflösung gleich passend wählen. */
  private measure() {
    const gl = this.renderer.getContext(), px = new Uint8Array(4);
    let best = Infinity;
    for (let i = 0, spent = 0; i < 5 && spent < 160; i++) {
      const t = performance.now();
      this.draw();
      // erst das Auslesen wartet, bis die Grafikkarte fertig ist
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const ms = performance.now() - t;
      spent += ms;
      best = Math.min(best, ms);
    }
    // Gemessen wurde mit der Auflösung, die gerade gilt
    const at = this.scale, fit = (goal: number) => at * Math.sqrt((goal * 0.84) / best), fast = this.goal === FRAME.fast;
    this.setScale(fit(this.goal));
    if (this.touch && fast && fit(FRAME.fast) < 0.85) this.steady(fit(FRAME.steady));
  }

  /** Handys, die 60 Bilder nicht schaffen, laufen gleichmäßig mit 30 und zeigen dafür mehr Pixel. */
  private steady(scale: number) {
    this.goal = FRAME.steady;
    this.perf.ceil = Infinity;
    this.setScale(scale);
  }

  private setScale(s: number) {
    const d = window.devicePixelRatio || 1;
    s = clamp(s, 0.5, Math.min(d, this.q.maxPixelRatio) / Math.min(d, this.q.pixelRatio));
    if (Math.abs(s - this.scale) < 0.015) return false;
    this.scale = s;
    this.scales[this.session ? 'case' : 'bench'] = s;
    this.applySize();
    return true;
  }

  private fit() {
    this.css = { w: Math.max(2, this.canvas.clientWidth), h: Math.max(2, this.canvas.clientHeight) };
    this.applySize();
  }

  private applySize() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.q.pixelRatio) * this.scale;
    // Obergrenze: 4K-Schirme rechnen nicht mehr Pixel als nötig
    const cap = Math.min(1, Math.sqrt((this.q.name === 'ultra' ? 8.3e6 : 3.7e6) / (this.css.w * this.css.h * dpr * dpr)));
    const w = Math.max(2, Math.round((this.css.w * dpr * cap) / 2) * 2), h = Math.max(2, Math.round((this.css.h * dpr * cap) / 2) * 2);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.studio.setSize(w, h);
  }

  private readonly frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    if (this.halt) return;
    if (!this.last) this.last = now;
    const ms = now - this.last;
    if (this.goal === FRAME.steady && ms < this.goal - 4) return;
    this.last = now;
    if (document.hidden) return;
    this.adapt(ms);
    // höchstens drei Rechenschritte nachholen
    const dt = Math.min(ms / 1000, 0.1);
    const n = Math.max(1, Math.min(3, Math.ceil(dt / (1 / 45))));
    for (let i = 0; i < n; i++) this.step(dt / n);
    this.draw();
  };

  /** Auflösung nachregeln, bis die Zielbildrate passt. */
  private adapt(ms: number) {
    const p = this.perf;
    // einzelne Hänger (Tabwechsel) sollen den Schnitt nicht verderben
    p.sum += Math.min(ms, 250);
    if (++p.n < 45 && p.sum < 2000) return;
    const avg = p.sum / p.n;
    this.fps = 1000 / avg;
    p.sum = p.n = 0;
    if (p.rest > 0) {
      p.rest--;
      return;
    }
    const { goal, scale, studio } = this;
    if (avg > goal * 1.18) {
      p.ceil = scale;
      p.patience = 40;
      if (this.setScale(scale * clamp(Math.sqrt(goal / avg), 0.78, 0.94))) p.rest = 1;
      if (this.touch && goal === FRAME.fast && this.scale < 0.8) return this.steady(this.scale * 1.35);
      // erst Pixel sparen, dann an Schatten und Filz
      if ((this.scale < 0.78 && studio.eased === 0) || (this.scale < 0.62 && studio.eased === 1)) studio.eased++;
    } else if (avg < goal * 1.03) {
      // Luft nach oben: in kleinen Schritten schärfer werden
      const up = scale * 1.06;
      if (--p.patience > 0 && up > p.ceil * 0.98) return;
      if (this.setScale(up)) p.rest = 3;
    }
  }

  step(dt: number) {
    this.time += dt;
    this.studio.shared.uTime.value = this.time;
    this.jar.earn(dt);
    // An der Werkbank sichert sonst niemand das Staubglas
    if (!this.session && (this.saveIn -= dt) <= 0) {
      this.saveIn = SAVE_EVERY;
      this.jar.save();
    }
    if (this.session) {
      this.session.step(dt, this.time);
      this.bench.frame(this.session.rig.wide, this.session.content.bench);
    } else this.bench.step(dt, this.time);
    this.publish(dt);
  }

  private publish(dt: number) {
    this.pub += dt;
    if (this.pub < 0.12) return;
    this.pub = 0;
    const { jar } = this;
    this.view.set({
      jar: Math.floor(jar.bank), rate: Math.round(jar.rate(true) * 60), idle: Math.round(jar.rate(false) * 60),
      touch: this.input.touch || (this.view.state.touch && !this.input.cursor),
      perks: PERK_IDS.map((id) => {
        const price = jar.price(id);
        return { id, level: jar.perks[id], max: WORKSHOP.perks[id].price.length, price, ok: price !== null && jar.bank >= price };
      }),
      ...(this.session ? {} : {
        pcs: CASES.map(({ id, name, hint }) => {
          const d = jar.pc(id);
          return { id, name, hint, clean: Math.floor((d?.cleaned ?? 0) * 100) / 100, started: !!d && (d.cleaned > 0.001 || d.earned > 0), done: !!d?.finished, rate: Math.round(jar.rateOf(id, true) * 60) };
        }),
      }),
    });
  }

  draw(target: THREE.WebGLRenderTarget | null = null) {
    if (this.session) this.session.draw(target);
    else this.bench.draw(target);
  }

  // ---- Prüfwerkzeuge ---------------------------------------------------------------

  /** Freie Kamera für Testbilder */
  shot(w: number, h: number, pos: [number, number, number], target: [number, number, number], fov = 32, aperture = 0.145, wide = 0) {
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    const { studio } = this, { camera } = studio;
    studio.setSize(w, h);
    camera.fov = fov;
    camera.position.set(...pos);
    camera.lookAt(...target);
    camera.updateProjectionMatrix();
    const at = new THREE.Vector3(...target), shot = { focus: camera.position.distanceTo(at), aperture, at, wide };
    studio.aimLight(at, wide);
    if (this.session) this.session.stage.render(shot, this.time);
    else {
      studio.prepare(shot);
      studio.shoot(shot);
    }
    return this.renderer.info.render.triangles;
  }

  get stats() {
    const i = this.renderer.info, s = this.session;
    return {
      fps: this.fps, calls: i.render.calls, tris: i.render.triangles, quality: this.q.name, scale: this.scale, eased: this.studio.eased, size: this.studio.pipeline.size.toArray(),
      ...(s && { tank: s.play.eco.tank, bank: s.play.eco.bank, cleaned: clamp01(s.stage.dust.cleaned) }),
    };
  }

  dispose() {
    this.save();
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.resize.disconnect();
    document.removeEventListener('visibilitychange', this.onVisible);
    window.removeEventListener('pagehide', this.onLeave);
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.input.dispose();
    this.end();
    this.bench.dispose();
    this.studio.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
