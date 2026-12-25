import * as THREE from 'three';
import { LabelAtlas } from '../build/labelAtlas';
import { CASES } from '../cases';
import { GRADE } from '../cases/light';
import { workbench } from '../cases/workshop';
import { QUALITY } from '../config/quality';
import { clamp, damp, dampAngle, lerp, smoothstep, wrapAngle } from '../core/math';
import { makeContacts } from '../render/contacts';
import { branchShared, resetShared, type Shared } from '../render/shared';
import { makeSurfaceMaterial } from '../render/surface';
import { framing } from './cameraRig';
import type { Input } from './input';
import type { Jar } from './jar';
import { APERTURE_WIDE } from './session';
import { StandIn } from './standin';
import type { Studio } from './studio';

/** Ein Wisch über die ganze Bildbreite dreht den PC um so viel (rad) */
const TURN = 4.4;
/** So lange bleibt ein gedrehter PC stehen, dann dreht er sich zurück (s) */
const REST = 7;
/** Licht der Werkbank: So weit reicht die Schattenkarte, auch über die Nachbarn */
const SHADOW = { play: 66, wide: 66, ahead: 128, behind: 96 };
/** Was die Bank vom PC im Blick übernimmt: Sein Licht fällt auf das Holz */
const LENT = ['uRoomA', 'uRoomB', 'uRoomMin', 'uRoomInv', 'uLamp', 'uLampB', 'uRing', 'uRingAx', 'uRingCol', 'uRings', 'uVeil', 'uInMin', 'uInMax'] as const satisfies readonly (keyof Shared)[];

interface Pose {
  readonly at: THREE.Vector3;
  dist: number;
  yaw: number;
  pitch: number;
  fov: number;
}

/** Die Werkbank als Menü: Alle PCs stehen nebeneinander, einer steht vor der Kamera und lässt sich drehen. */
export class Workshop {
  readonly stands: StandIn[] = [];
  index = 0;
  /** Unterwegs in den PC: Die Kamera nimmt schon die Totale des Spiels ein */
  private going = false;
  private readonly root = new THREE.Group();
  private readonly benchShared: Shared;
  private readonly pose: Pose = { at: new THREE.Vector3(), dist: 100, yaw: 0, pitch: 0.1, fov: 36 };
  private x = 0;
  private y = 0;
  private spin = 0;
  private lean = 0;
  private idle = 0;
  private time = 0;
  /** Abstand der Kamera bei der ersten Ankunft, zieht sich dann zusammen */
  private far = 1;
  private lit = -1;
  private readonly goal = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly ray = new THREE.Raycaster();
  private readonly trash: { dispose(): void }[] = [];

  constructor(private readonly studio: Studio, private readonly input: Input, private readonly jar: Jar, private readonly calm: boolean) {
    const { q, renderer } = studio, labels = new LabelAtlas(1024);
    const { geo, contacts } = workbench(labels, CASES.map((c) => c.place), q.name !== 'low');
    const sh = (this.benchShared = branchShared(studio.shared, [...LENT, 'uHome', 'uLabel', 'uLevel', 'uRoomOn']));
    const map = labels.texture(renderer.capabilities.getMaxAnisotropy()), mat = makeSurfaceMaterial(sh, 'set', { clearcoat: q.clearcoat });
    sh.uLabel.value = map;
    const bench = new THREE.Mesh(geo, mat), marks = makeContacts(contacts);
    bench.name = 'Werkbank';
    bench.castShadow = bench.receiveShadow = true;
    this.root.add(bench, marks);
    studio.scene.add(this.root);
    // Größere Werkstatt: Die Bank ist länger als ein einzelner PC
    studio.backdrop.mesh.scale.setScalar(1.55);
    this.trash.push(geo, mat, map, marks.geometry, marks.material as THREE.Material);
    this.x = CASES[0].place.x;
  }

  /** Alle PCs bauen, soweit sie noch fehlen. Zwischen zweien darf der Browser Luft holen. */
  async fill(pause: () => Promise<void>) {
    for (let i = this.stands.length; i < CASES.length; i++) {
      const info = CASES[i], stand = new StandIn(this.studio, info, info.build(QUALITY.low, 4, () => {}));
      stand.dress(this.jar.pc(info.id));
      this.studio.scene.add(stand.group, stand.beside);
      this.stands.push(stand);
      await pause();
    }
  }

  get current() {
    return this.stands[this.index];
  }

  /** Kamera sofort auf diesen PC, `far` > 1: kommt aus der Ferne näher */
  face(index: number, far = 1) {
    this.index = index;
    this.far = far;
    const { content, info } = this.current, p = this.wish(this.pose);
    this.x = info.place.x;
    this.y = content.bench;
    this.pose.at.copy(this.goal);
    Object.assign(this.pose, { ...p, dist: p.dist * far });
    this.settle();
  }

  select(index: number) {
    index = clamp(index, 0, this.stands.length - 1);
    if (index === this.index || this.going) return;
    this.index = index;
    this.spin = 0;
  }

  /** Auf dem Weg hinein */
  approach() {
    this.going = true;
    this.spin = 0;
  }

  /** Der PC wird jetzt gespielt: Sein Modell verschwindet, die Bank bleibt unter ihm */
  open(index: number) {
    this.going = false;
    this.index = index;
    this.x = CASES[index].place.x;
    this.spin = this.lean = 0;
    for (const s of this.stands) s.yaw = 0;
  }

  /** Kulisse der laufenden Runde: Licht des PCs auf der Bank, Nachbarn nur in der Totale */
  frame(wide: number, bench: number) {
    this.y = bench;
    this.borrow(this.studio.shared, 1);
    this.benchShared.uHome.value.identity();
    this.arrange();
    this.stands.forEach((s, i) => s.show(i !== this.index && wide > 0.01));
  }

  /** Zurück an der Bank. Die Kamera macht dort weiter, wo sie im Spiel stand. */
  close(target: THREE.Vector3) {
    this.going = false;
    resetShared(this.studio.shared);
    this.studio.shared.uRoomOn.value = 0;
    const { camera } = this.studio, d = this.v.copy(camera.position).sub(target), { pose, current } = this;
    current.dress(this.jar.pc(current.info.id));
    pose.at.copy(target);
    pose.dist = d.length();
    pose.yaw = Math.atan2(d.x, d.z);
    pose.pitch = Math.asin(clamp(d.y / pose.dist, -1, 1));
    pose.fov = camera.fov;
    this.far = 1;
    this.time = 0;
    for (const s of this.stands) s.show(true);
    this.settle();
  }

  /** Licht neu einstellen */
  private settle() {
    this.lit = -1;
    this.idle = REST;
    this.studio.shared.uRoomOn.value = 0;
  }

  /** Wunschbild: im Menü mit etwas Abstand, unterwegs genau die Totale des Spiels */
  private wish(p: Pose): Omit<Pose, 'at'> {
    const { info, content: { overview: o } } = this.current, f = framing(o, this.studio.camera.aspect), v = info.view ?? {};
    this.goal.set(...o.at);
    if (this.going) return { dist: f.dist, yaw: o.yaw - o.swing, pitch: f.pitch, fov: f.fov };
    // Unten liegen Name und Knöpfe: Der PC rückt im Bild etwas nach oben
    const zoom = v.zoom ?? 1, dist = f.dist * lerp(1.3, 1.16, f.portrait) * zoom;
    this.goal.y -= dist * lerp(0.05, 0.085, f.portrait);
    const sway = this.calm ? 0 : o.swing * 0.55 * Math.cos(this.time * 0.16);
    return { dist, yaw: (v.yaw ?? o.yaw) - sway, pitch: clamp((v.pitch ?? f.pitch + 0.09) + this.lean, 0.03, 1.25), fov: p.fov + (f.fov - p.fov) };
  }

  step(dt: number, time: number) {
    const { input, pose } = this;
    this.time += dt;
    // Drehen: Schwung bleibt nach dem Loslassen noch kurz erhalten
    if (!this.going) {
      const cur = this.current, turned = input.turn * TURN + input.turnKeys * -2 * dt;
      if (input.held || input.turnKeys) {
        cur.yaw += turned;
        this.spin = lerp(this.spin, turned / Math.max(dt, 1e-3), 0.35);
        this.lean = clamp(this.lean + input.tilt * 1.5, -0.12, 0.95);
        this.idle = 0;
      } else {
        this.spin *= Math.exp(-2.6 * dt);
        cur.yaw += this.spin * dt;
        this.idle += dt;
        this.lean = damp(this.lean, 0, this.idle > REST ? 1.2 : 0, dt);
        if (this.idle > REST) cur.yaw = dampAngle(cur.yaw, 0, 1.3, dt);
      }
      cur.yaw = wrapAngle(cur.yaw);
    }
    input.turn = input.tilt = 0;
    this.stands.forEach((s, i) => {
      if (i !== this.index || this.going) s.yaw = dampAngle(s.yaw, 0, 5, dt);
      s.update(dt, time);
    });

    // Bank und Kamera gleiten
    const { info, content } = this.current, k = this.calm ? 60 : 3.4;
    this.x = damp(this.x, info.place.x, k, dt);
    this.y = damp(this.y, content.bench, k, dt);
    this.far = damp(this.far, 1, 1.5, dt);
    const w = this.wish(pose), rate = this.calm ? 60 : this.going ? 3.6 : 3;
    pose.at.lerp(this.goal, 1 - Math.exp(-rate * dt));
    pose.dist = damp(pose.dist, w.dist * this.far, rate, dt);
    pose.yaw = dampAngle(pose.yaw, w.yaw, rate, dt);
    pose.pitch = damp(pose.pitch, w.pitch, rate, dt);
    pose.fov = damp(pose.fov, w.fov, rate, dt);

    // Das Licht des nächsten PCs liegt auf dem Holz und blendet beim Wechsel über
    let near = 0;
    CASES.forEach((c, i) => {
      if (i < this.stands.length && Math.abs(c.place.x - this.x) < Math.abs(CASES[near].place.x - this.x)) near = i;
    });
    const s = this.stands[near], off = Math.abs(CASES[near].place.x - this.x);
    this.arrange();
    this.borrow(s.shared, smoothstep(26, 4, off));
    this.benchShared.uHome.value.copy(s.shared.uHome.value);
    if (this.lit !== near) {
      this.lit = near;
      const { overview: o, air } = s.content;
      this.studio.look({ shadow: SHADOW, at: [0, 12, 0], w: Math.max(o.w, 60), h: Math.max(o.h, 40), air });
    }
    // Lichtschächte gelten nur für den PC, wie er im Spiel steht
    this.studio.shafts = smoothstep(9, 1, off) * smoothstep(0.3, 0.05, Math.abs(s.yaw));
  }

  /** Alles an seinen Platz: Der PC im Blick steht im Nullpunkt */
  private arrange() {
    this.root.position.set(-this.x, this.y, 0);
    this.stands.forEach((s) => s.put(s.info.place.x - this.x, this.y - s.content.bench));
    // Die Wand liegt weiter hinten und zieht langsamer vorbei
    this.studio.backdrop.mesh.rotation.y = (this.x - CASES[0].place.x) * 0.0014;
  }

  private borrow(from: Shared, on: number) {
    for (const k of LENT) (this.benchShared[k] as { value: unknown }).value = from[k].value;
    this.benchShared.uRoomOn.value = on;
  }

  draw(target: THREE.WebGLRenderTarget | null = null) {
    const { studio, pose } = this, { camera } = studio, cp = Math.cos(pose.pitch);
    camera.fov = pose.fov;
    camera.position.set(Math.sin(pose.yaw) * cp, Math.sin(pose.pitch), Math.cos(pose.yaw) * cp).multiplyScalar(pose.dist).add(pose.at);
    camera.lookAt(pose.at);
    camera.updateProjectionMatrix();
    studio.beginGlows();
    studio.aimLight(this.v.set(0, 12, 0), 1);
    studio.pipeline.fade = 1;
    studio.pipeline.exposure = GRADE.exposure;
    const shot = { focus: pose.dist, aperture: APERTURE_WIDE, at: pose.at, wide: 1, target };
    studio.prepare(shot);
    studio.shoot(shot);
  }

  /** Welcher PC steht unter diesem Bildschirmpunkt (−1..1)? null = keiner */
  hit(x: number, y: number): number | null {
    this.ray.setFromCamera(new THREE.Vector2(x, y), this.studio.camera);
    let best: number | null = null, near = Infinity;
    this.stands.forEach((s, i) => {
      const r = this.ray.ray.clone().applyMatrix4(s.shared.uHome.value), p = r.intersectBox(s.box, this.v);
      if (!p) return;
      const d = p.distanceTo(r.origin);
      if (d < near) {
        near = d;
        best = i;
      }
    });
    return best;
  }

  /** Bildmitte */
  get middle() {
    return this.pose.at;
  }

  dispose() {
    this.root.removeFromParent();
    for (const s of this.stands) s.dispose();
    for (const t of this.trash) t.dispose();
  }
}
