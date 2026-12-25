import * as THREE from 'three';
import { GRADE, LIGHT } from '../cases/light';
import type { Quality } from '../config/quality';
import { clamp, lerp, smoothstep } from '../core/math';
import { Motes } from '../dust/motes';
import { Backdrop } from '../render/backdrop';
import { makeEnvironment } from '../render/environment';
import { Pipeline } from '../render/pipeline';
import { createShared, GLOW_SLOTS } from '../render/shared';
import { installSoftShadows } from '../render/shadows';
import { makeSurfaceMaterial } from '../render/surface';
import { WaterLight } from '../render/tint';
import { makeDetailTexture, makeFeltTextures } from '../render/textures';

/** Maßstab, für den Schattenabstand und Kantenversatz eingestellt sind (halbe Kartenbreite, Tiefe) */
const TUNED = { half: 7.2, depth: 34 };

/** Bildausschnitt, auf den Licht und Schwebstaub eingestellt sind */
export interface Frame {
  /** Halbe Kantenlänge der Schattenkarte im Spiel und in der Totale; Tiefe zum Licht hin und dahinter */
  shadow: { play: number; wide: number; ahead: number; behind: number };
  /** Mitte und Ausschnitt der Totale */
  at: readonly [number, number, number];
  w: number;
  h: number;
  /** Staubige Luft für die Lichtschächte */
  air: THREE.Box3;
}

export interface Shot {
  /** Abstand der Schärfeebene */
  focus: number;
  /** Blendenradius in cm */
  aperture: number;
  /** Bildmitte */
  at: THREE.Vector3;
  /** Anteil der Totale */
  wide: number;
  target?: THREE.WebGLRenderTarget | null;
}

type Surface = ReturnType<typeof makeSurfaceMaterial>;

/**
 * Das Fotostudio: Renderer, Licht der Werkstatt, Kamera, Bildkette und die gemeinsamen Muster. Bleibt bestehen,
 * während PCs kommen und gehen. Jeder hängt sich mit einer eigenen Gruppe in `scene`.
 */
export class Studio {
  readonly shared = createShared();
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.4, 420);
  readonly pipeline: Pipeline;
  readonly motes: Motes;
  readonly backdrop: Backdrop;
  /** Sonnenlicht, das durch Wasser fällt */
  readonly tint: WaterLight;
  /** Oberflächen für alle PCs, je einmal mit Guckloch */
  readonly plain: Record<'part' | 'set', Surface>;
  readonly holed: Record<'part' | 'set', Surface>;
  /** 0 = alles an, 1 = Schatten jedes zweite Bild, 2 = zusätzlich dünnerer Filz */
  eased = 0;
  /** Lichtschächte 0..1 */
  shafts = 1;
  private readonly grade = { ...GRADE };
  private readonly light: THREE.DirectionalLight;
  private readonly env: THREE.Texture;
  private readonly lightX = new THREE.Vector3();
  private readonly lightY = new THREE.Vector3();
  private readonly snapped = new THREE.Vector3();
  private readonly air = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));
  private readonly trash: { dispose(): void }[] = [];
  private readonly pinned = new Set<THREE.WebGLProgram>();
  private readonly kept = new Set<string>();
  private frame: Frame = { shadow: { play: 8, wide: 34, ahead: 52, behind: 15 }, at: [0, 0, 0], w: 40, h: 40, air: this.air.clone() };
  private depth = 0;
  private half = 0;
  private glowNext = 0;
  private warm = false;
  private frames = 0;

  constructor(readonly renderer: THREE.WebGLRenderer, readonly q: Quality) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.BasicShadowMap;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.info.autoReset = false;
    installSoftShadows(q);

    const sh = this.shared, small = q.name === 'low';
    const detail = makeDetailTexture(small ? 256 : 512);
    const { felt, normal } = makeFeltTextures(q.feltTexture);
    sh.uDetail.value = detail;
    sh.uFelt.value = felt;
    sh.uFeltN.value = normal;

    const env = makeEnvironment(renderer, LIGHT);
    this.env = env.texture;
    this.scene.environment = env.texture;
    this.scene.environmentIntensity = LIGHT.envIntensity;
    this.scene.background = env.texture;
    this.scene.backgroundBlurriness = 0.18;
    this.scene.backgroundIntensity = 0.35;
    this.backdrop = new Backdrop(small, LIGHT.keyDir);
    this.scene.add(this.backdrop.mesh);
    sh.uEnv.value = env.texture;
    sh.uEnvLod.value = env.maxLod;
    sh.uEnvGain.value = LIGHT.envIntensity;

    const light = (this.light = new THREE.DirectionalLight(LIGHT.keyColor, LIGHT.keyIntensity));
    light.castShadow = true;
    light.shadow.mapSize.set(q.shadowMap, q.shadowMap);
    light.shadow.camera.near = 0;
    this.scene.add(light, light.target);
    sh.uKeyDir.value.copy(LIGHT.keyDir);
    sh.uKeyCol.value.set(LIGHT.keyColor.r, LIGHT.keyColor.g, LIGHT.keyColor.b).multiplyScalar(LIGHT.keyIntensity / Math.PI);
    sh.uKeyMat.value = light.shadow.matrix;
    this.lightX.set(0, 1, 0).cross(LIGHT.keyDir).normalize();
    this.lightY.copy(LIGHT.keyDir).cross(this.lightX).normalize();

    this.tint = new WaterLight(sh, q);
    const surface = (kind: 'part' | 'set', peek: boolean) => makeSurfaceMaterial(sh, kind, { clearcoat: q.clearcoat, peek });
    this.plain = { part: surface('part', false), set: surface('set', false) };
    this.holed = { part: surface('part', true), set: surface('set', true) };

    this.pipeline = new Pipeline(renderer, sh, q, this.grade, this.air);
    this.motes = new Motes(sh, q.motes, this.pipeline.lens, this.pipeline.depth);
    this.motes.uniforms.uRes = this.pipeline.res;
    this.motes.uniforms.uClip = this.pipeline.clip;
    this.look(this.frame);
    this.trash.push(
      detail, felt, normal, env.texture, this.backdrop, light.shadow, this.motes, this.pipeline, this.tint,
      ...Object.values(this.plain), ...Object.values(this.holed),
    );
  }

  // ---- Licht -----------------------------------------------------------------------

  /** Licht und Luft auf einen PC oder die ganze Werkbank einstellen */
  look(frame: Frame) {
    this.frame = frame;
    this.air.copy(frame.air);
    const { shadow } = this.light;
    this.depth = frame.shadow.ahead + frame.shadow.behind;
    shadow.camera.far = this.depth;
    shadow.bias = (-0.0019 * TUNED.depth) / this.depth;
    this.half = 0;
    this.spanShadow(frame.shadow.play);
  }

  private spanShadow(half: number) {
    if (half === this.half) return;
    this.half = half;
    const { shadow } = this.light, cam = shadow.camera;
    cam.left = cam.bottom = -half;
    cam.right = cam.top = half;
    cam.updateProjectionMatrix();
    shadow.normalBias = (0.015 * half) / TUNED.half;
    shadow.radius = (this.depth * Math.tan(LIGHT.keySoftness)) / half;
    this.shared.uKeyPar.value.set(1 / this.q.shadowMap, (0.0011 * half * TUNED.depth) / (TUNED.half * this.depth), shadow.radius, 0);
  }

  /** Schattenkarte folgt dem Geschehen, in ganzen Texeln (sonst flimmert die Kante). `wide` = Anteil der Totale. */
  aimLight(at: THREE.Vector3, wide = 0) {
    const { shadow, at: mid } = this.frame, dir = LIGHT.keyDir;
    const k = smoothstep(0, 0.7, wide);
    this.spanShadow(lerp(shadow.play, shadow.wide, k));
    const texel = (this.half * 2) / this.q.shadowMap;
    const p = this.snapped.set(lerp(at.x, mid[0], k), lerp(at.y, mid[1], k), lerp(at.z, mid[2], k));
    const a = Math.round(p.dot(this.lightX) / texel) * texel, b = Math.round(p.dot(this.lightY) / texel) * texel;
    const c = p.dot(dir);
    p.copy(this.lightX).multiplyScalar(a).addScaledVector(this.lightY, b).addScaledVector(dir, c - shadow.behind);
    this.light.target.position.copy(p);
    this.light.position.copy(p).addScaledVector(dir, this.depth);
  }

  /** Kleine Lichter pro Bild neu verteilen (die ersten gewinnen). Orte in Weltkoordinaten. */
  beginGlows() {
    this.glowNext = 0;
    for (const v of this.shared.uGlowPos.value) v.set(0, -100, 0, 1);
  }

  glow(x: number, y: number, z: number, range: number, color: THREE.Color, power: number) {
    if (this.glowNext >= GLOW_SLOTS || power <= 0.001) return;
    this.shared.uGlowPos.value[this.glowNext].set(x, y, z, range);
    this.shared.uGlowCol.value[this.glowNext++].set(color.r, color.g, color.b).multiplyScalar(power);
  }

  // ---- Bild ------------------------------------------------------------------------

  setSize(w: number, h: number) {
    this.pipeline.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Objektiv und Pixelmaß einstellen. Danach darf der PC sein Bild vorbereiten, dann folgt `shoot`. */
  prepare(s: Shot) {
    const { renderer: r, camera, shared, pipeline, frame } = this;
    r.info.reset();
    const { y: h } = pipeline.size, tan = Math.tan((camera.fov * Math.PI) / 360);
    shared.uPx.value = (2 * tan) / h;
    const pxPerCm = h / (2 * tan * s.focus);
    pipeline.lens.value.set(s.focus, clamp(s.aperture * pxPerCm, 2, h * 0.05), 0.055, 0.85);
    this.grade.shafts = GRADE.shafts * this.shafts;
    camera.updateMatrixWorld();
    // Schwebstaub: im Spiel um den Roboter, in der Totale im ganzen Gehäuse
    const box = this.motes.uniforms.uBox.value as THREE.Vector3, k = smoothstep(0.2, 0.9, s.wide);
    box.set(lerp(15, frame.w, k), lerp(6.5, frame.h, k), lerp(14, 22, k));
    (this.motes.uniforms.uCenter.value as THREE.Vector3).copy(s.at);
  }

  shoot(s: Shot) {
    const { renderer: r, camera, shared, pipeline } = this;
    r.shadowMap.autoUpdate = this.eased === 0 || this.frames++ % 2 === 0;
    if (r.shadowMap.autoUpdate) {
      const { light } = this;
      light.updateMatrixWorld();
      light.target.updateMatrixWorld();
      light.shadow.updateMatrices(light);
      this.tint.render(r, light.shadow.camera, this.half, this.depth);
    }
    for (let n = this.warm ? 1 : 2; n > 0; n--) {
      // Allererstes Bild: Die Schattenkarte gab es noch nicht, daher gleich noch einmal
      r.setRenderTarget(pipeline.scene);
      r.render(this.scene, camera);
      if (!shared.uKeyMap.value) shared.uKeyMap.value = this.light.shadow.map?.depthTexture ?? null;
      pipeline.finish(camera, this.motes.scene, s.target ?? null);
    }
    this.warm = true;
  }

  /** Alle Shader der Szene im Hintergrund übersetzen, damit nichts einfriert. */
  async compile(open?: (on: boolean) => void) {
    const { renderer: r, pipeline, camera } = this;
    r.setRenderTarget(pipeline.scene);
    const jobs: Promise<unknown>[] = [r.compileAsync(this.scene, camera), r.compileAsync(this.motes.scene, camera), r.compileAsync(this.tint.scene, camera)];
    if (open) {
      open(true);
      jobs.push(r.compileAsync(this.scene, camera));
      open(false);
    }
    jobs.push(...pipeline.compile());
    r.setRenderTarget(null);
    await Promise.all(jobs);
    this.pin();
  }

  /** Übersetzte Shader behalten, auch wenn der PC geht: Der nächste braucht dieselben. */
  private pin() {
    for (const p of (this.renderer.info.programs ?? []) as (THREE.WebGLProgram & { usedTimes: number })[]) {
      if (this.pinned.has(p)) continue;
      this.pinned.add(p);
      p.usedTimes++;
    }
    // Eigene Shader erkennt three nur wieder, solange noch ein Material mit derselben Quelle lebt
    const keep = (o: THREE.Object3D) => {
      const { material, customDepthMaterial } = o as THREE.Mesh;
      for (const m of [material, customDepthMaterial]) {
        if (!(m instanceof THREE.ShaderMaterial) || this.kept.has(m.vertexShader + m.fragmentShader)) continue;
        this.kept.add(m.vertexShader + m.fragmentShader);
        m.dispose = () => {};
      }
    };
    this.scene.traverse(keep);
    this.tint.scene.traverse(keep);
  }

  dispose() {
    for (const t of this.trash) t.dispose();
    this.env.dispose();
    this.renderer.shadowMap.enabled = false;
    this.renderer.shadowMap.autoUpdate = true;
  }
}
