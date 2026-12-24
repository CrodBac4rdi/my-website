import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { clamp01, damp, makeRng, TAU, wrapAngle } from '../core/math';
import type { Mouth } from '../dust/bunnies';
import { HELPERS, type MiniKit, PuckView } from '../robot/minis';
import { type Field, Walker } from './walker';

const H = BALANCE.helper;
/** Platzbedarf eines Helfers */
export const HELPER_RADIUS = 0.32;

type Mode = 'suchen' | 'fahren' | 'saugen' | 'heim' | 'leeren' | 'zumSeil' | 'ruhen' | 'verschüttet';

/** Ein Helfer: sucht sich Schmutz, saugt ihn weg, bringt ihn heim. */
export class Helper extends Walker {
  readonly name: string;
  readonly holder = new THREE.Group();
  readonly view: PuckView;
  readonly mouth: Mouth = { x: 0, y: -100, z: 0, suction: 0, maxR: H.maxBunny };
  mode: Mode = 'suchen';
  load = 0;
  suction = 0;
  /** eigentliches Ziel, damit sich die Helfer verteilen */
  goal: { x: number; z: number } | null = null;
  private wait = 0;
  private tuft = 0;
  private rope: { anchor: Parameters<Walker['board']>[0]; up: boolean } | null = null;

  constructor(f: Field, kit: MiniKit, readonly n: number, at: { x: number; z: number }, private readonly home: { x: number; z: number }) {
    super(f, at, HELPER_RADIUS);
    this.name = HELPERS[n].name;
    this.view = new PuckView(kit, n);
    this.holder.add(this.view.root);
    this.yaw = -Math.PI / 2;
  }

  bury() {
    this.mode = 'verschüttet';
    this.path = [];
    this.speed = 0;
  }

  /** `others`: alle Helfer, `slow` 0..1 = Drosselung bei Störungen. Gibt frisch abgelieferte mg zurück. */
  update(dt: number, time: number, others: readonly Helper[], slow: number, think: () => boolean): number {
    const { stage } = this.f, { dust, field } = { dust: stage.dust, field: stage.content.field };
    let delivered = 0, suck = false;
    const top = H.speed * (1 - 0.75 * slow);
    if (this.ride) {
      if (this.riding(dt)) this.mode = this.load >= H.tank * 0.9 ? 'heim' : 'suchen';
    } else if (slow >= 1) this.roll(dt, 0);
    else switch (this.mode) {
      case 'verschüttet': {
        let m = 0;
        for (let i = 0; i < 8; i++) m += dust.massAt(this.x + Math.cos((i / 8) * TAU) * 0.3, this.z + Math.sin((i / 8) * TAU) * 0.3) / 8;
        if (m < 0.3) this.mode = 'suchen';
        break;
      }
      case 'suchen':
        this.roll(dt, 0);
        if (this.wait > 0) this.wait -= dt;
        else if (think()) this.choose(others);
        break;
      case 'fahren':
        suck = true;
        if (this.follow(dt, top)) this.mode = 'saugen';
        else if (this.stuck) this.mode = 'suchen';
        break;
      case 'saugen':
        suck = true;
        if (!this.graze(dt, top * 0.72)) this.mode = 'suchen';
        break;
      case 'heim':
      case 'zumSeil':
        if (!this.path.length && !think()) break;
        if (!this.path.length && !this.wayHome()) {
          this.mode = 'suchen';
          break;
        }
        if (this.stuck) this.path = [];
        else if (this.follow(dt, top * 1.15)) {
          if (this.mode === 'zumSeil' && this.rope) {
            this.board(this.rope.anchor, this.rope.up);
            this.rope = null;
          } else {
            this.mode = 'leeren';
            this.wait = 1.1;
          }
        }
        break;
      case 'leeren':
        this.roll(dt, 0);
        this.wait -= dt;
        if (this.wait <= 0) {
          delivered = this.load;
          this.load = 0;
          this.mode = 'suchen';
        }
        break;
      case 'ruhen':
        this.roll(dt, 0);
        this.wait -= dt;
        if (this.wait <= 0) this.mode = 'suchen';
    }
    if (this.load >= H.tank && (this.mode === 'fahren' || this.mode === 'saugen' || this.mode === 'suchen')) {
      this.mode = 'heim';
      this.path = [];
      this.goal = null;
    }

    // ---- Saugen ----
    this.suction = damp(this.suction, suck && slow < 1 ? 1 - 0.5 * slow : 0, 7, dt);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), nx = this.x + fx * 0.14, nz = this.z + fz * 0.14, y = this.ride ? this.y : field.at(nx, nz);
    if (this.suction > 0.05 && !this.ride) {
      this.load += dust.suck(nx, nz, H.radius, H.power * this.suction * dt, y + 0.08).mg;
      stage.strands.suck(nx, nz, H.radius, time, this.n + 1);
      this.tuft += dt * 22 * this.suction;
      while (this.tuft > 1) {
        this.tuft--;
        const a = rng() * TAU, r = H.radius * rng.range(0.7, 1.5), x = nx + Math.cos(a) * r, z = nz + Math.sin(a) * r, m = dust.massAt(x, z);
        if (rng() < m * 1.4) stage.tufts.toNozzle(x, field.at(x, z) + dust.depthAt(x, z) * 0.7, z, time, 0.02 + 0.03 * m, this.n + 1);
      }
    }
    if (!this.ride && Math.abs(this.speed) > 0.1) dust.press(this.x, this.z, 0.1, 0.5);
    Object.assign(this.mouth, { x: nx, y: y + 0.12, z: nz, suction: this.ride ? 0 : this.suction * 0.9 });
    stage.shared.uSink.value[this.n + 1].set(nx, y + 0.1, nz);

    this.pose(this.holder, dt);
    if (this.mode === 'verschüttet') this.holder.position.y -= 0.09;
    this.view.fill = damp(this.view.fill, clamp01(this.load / H.tank), 5, dt);
    this.view.update(dt, this.speed, this.accel, this.suction, time);
    return delivered;
  }

  /** Bestes Ziel suchen: viel Staub, kurzer Weg, kein anderer Helfer dort */
  private choose(others: readonly Helper[]) {
    const { nav, closed, stage, player, ropes } = this.f, { dust } = stage;
    nav.flood(this.x, this.z, closed);
    let best = 0, at = -1;
    for (let k = 0; k < nav.dist.length; k++) {
      if (nav.dist[k] < 0) continue;
      const x = nav.x(k), z = nav.z(k), i = stage.content.field.index(x, z);
      if (!dust.reachable[i]) continue;
      const m = dust.mass[i] * 2 + dust.massAt(x + 0.16, z) + dust.massAt(x - 0.16, z) + dust.massAt(x, z + 0.16) + dust.massAt(x, z - 0.16);
      if (m < 0.55) continue;
      let s = m / (nav.cm(k) + 3.5);
      for (const o of others) if (o !== this && o.goal && Math.hypot(o.goal.x - x, o.goal.z - z) < 3.2) s *= 0.3;
      if (Math.hypot(player.x - x, player.z - z) < 2.2) s *= 0.35;
      if (s > best) {
        best = s;
        at = k;
      }
    }
    if (at >= 0) {
      this.path = nav.path(at);
      this.goal = { x: nav.x(at), z: nav.z(at) };
      this.mode = 'fahren';
      return;
    }
    // Hier ist nichts mehr zu tun: auf einer anderen Etage nachsehen oder ausruhen
    this.goal = null;
    for (const anchor of ropes.anchors) {
      if (!ropes.open.has(anchor.id)) continue;
      for (const [from, to, up] of [[anchor.a, anchor.b, true], [anchor.b, anchor.a, false]] as const) {
        const k = nav.cell(from.x, from.z);
        if (nav.dist[k] < 0 || !this.dirty(to)) continue;
        this.path = nav.path(k);
        this.rope = { anchor, up };
        this.mode = 'zumSeil';
        return;
      }
    }
    if (this.load > 4) this.mode = 'heim';
    else {
      this.mode = 'ruhen';
      this.wait = rng.range(3, 6);
    }
  }

  /** Lohnt sich die Etage hinter dem Seil? Grob über den Bereich des Zielpunkts. */
  private dirty(to: { x: number; z: number }) {
    const { field } = this.f.stage.content, zone = field.zone[field.index(to.x, to.z)];
    return this.f.stage.dust.zoneCleaned(zone) < 0.9;
  }

  /** Weg zum Depot, notfalls erst übers Seil hinunter */
  private wayHome() {
    if (this.route(this.home)) {
      this.mode = 'heim';
      return true;
    }
    const { nav, ropes } = this.f, hop = ropes.toward(nav.areaAt(this.x, this.z), nav.areaAt(this.home.x, this.home.z));
    if (!hop) return false;
    const from = hop.up ? hop.anchor.a : hop.anchor.b, k = nav.cell(from.x, from.z);
    if (nav.dist[k] < 0) return false;
    this.path = nav.path(k);
    this.rope = hop;
    this.mode = 'zumSeil';
    return this.path.length > 0;
  }

  /** Vor Ort weitergrasen: dorthin drehen, wo am meisten liegt. false = nichts mehr da */
  private graze(dt: number, top: number) {
    const { dust } = this.f.stage, { map } = this.f;
    let best = -1, dir = 0, most = 0;
    for (let i = -5; i <= 5; i++) {
      const a = this.yaw + i * 0.42, sx = -Math.sin(a), sz = -Math.cos(a);
      if (map.clearance(this.x + sx * 0.4, this.z + sz * 0.4) < this.radius) continue;
      const m = dust.massAt(this.x + sx * 0.4, this.z + sz * 0.4) + dust.massAt(this.x + sx * 0.7, this.z + sz * 0.7) * 0.8 + dust.massAt(this.x + sx * 1.05, this.z + sz * 1.05) * 0.5;
      const s = m - Math.abs(i) * 0.05;
      if (s > best) {
        best = s;
        dir = i * 0.42;
        most = m;
      }
    }
    if (best < 0 || most < 0.16 || this.stuck) return false;
    this.yaw = wrapAngle(this.yaw + Math.max(-4, Math.min(4, dir * 5)) * dt);
    this.roll(dt, top * Math.max(0.25, Math.cos(dir)));
    return true;
  }
}

const rng = makeRng(311);

/** Alle Helfer zusammen */
export class Helpers {
  readonly group = new THREE.Group();
  readonly list: Helper[] = [];

  constructor(private readonly f: Field, private readonly kit: MiniKit) {}

  add() {
    const { dock } = this.f.stage.content, n = this.list.length;
    if (n >= HELPERS.length) return null;
    // Jeder hat seinen eigenen Platz vor dem Depot
    const fx = -Math.sin(dock.yaw), fz = -Math.cos(dock.yaw), side = (n % 2 ? 1 : -1) * (0.55 + 0.6 * Math.floor(n / 2));
    const home = { x: dock.x + fx * 1.35 + fz * side, z: dock.z + fz * 1.35 - fx * side };
    const h = new Helper(this.f, this.kit, n, home, home);
    this.list.push(h);
    this.group.add(h.holder);
    return h;
  }

  /** Gibt abgelieferte mg zurück */
  update(dt: number, time: number, slow: number) {
    let mg = 0, turns = 1;
    // Wegsuche ist teuer: höchstens eine pro Schritt
    const think = () => turns-- > 0;
    for (const h of this.list) mg += h.update(dt, time, this.list, slow, think);
    for (const a of this.list)
      for (const b of this.list) {
        if (a.n >= b.n || a.ride || b.ride) continue;
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        if (d > 0.62 || d < 1e-3) continue;
        const push = ((0.62 - d) / d) * Math.min(1, dt * 10) * 0.5;
        a.x -= dx * push;
        a.z -= dz * push;
        b.x += dx * push;
        b.z += dz * push;
      }
    return mg;
  }

  dispose() {
    for (const h of this.list) h.view.dispose();
  }
}
