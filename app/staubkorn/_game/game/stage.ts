import * as THREE from 'three';
import type { CaseContent } from '../cases/caseTypes';
import type { Quality } from '../config/quality';
import { clamp, lerp } from '../core/math';
import { Bunnies } from '../dust/bunnies';
import { DustField } from '../dust/dustField';
import { Motes } from '../dust/motes';
import { makeDustShells } from '../dust/shells';
import { Strands } from '../dust/strands';
import { Tufts } from '../dust/tufts';
import { makeEnvironment } from '../render/environment';
import { Pipeline } from '../render/pipeline';
import { createShared, GLOW_SLOTS, type Shared } from '../render/shared';
import { installSoftShadows } from '../render/shadows';
import { makeSurfaceMaterial } from '../render/surface';
import { makeDetailTexture, makeFeltTextures } from '../render/textures';
import { bakeSkyVisibility } from '../world/aoBake';

/** Halbe Kantenlänge der Schattenkarte in cm: im Spiel und in der Totale */
const SHADOW_HALF = 7.2;
const SHADOW_WIDE = 12;
const SHADOW_DEPTH = 34;

/** Alles Sichtbare: Szene, Licht, Staub, Bildkette. Kennt keine Spielregeln. */
export class Stage {
  readonly shared: Shared;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.4, 90);
  readonly pipeline: Pipeline;
  readonly dust: DustField;
  readonly strands: Strands;
  readonly tufts: Tufts;
  readonly bunnies: Bunnies;
  readonly motes: Motes;
  readonly rotors: THREE.Mesh[] = [];
  readonly partMaterial: THREE.Material;
  private readonly light: THREE.DirectionalLight;
  private readonly trash: { dispose(): void }[] = [];
  private readonly lightX = new THREE.Vector3();
  private readonly lightY = new THREE.Vector3();
  private readonly snapped = new THREE.Vector3();
  private readonly shells: THREE.Mesh;
  /** Bauteile, die ein Guckloch bekommen können, und ihr zweites Material dafür */
  private readonly solids: THREE.Mesh[] = [];
  private readonly holed: THREE.Material;
  private glowNext = 0;
  private warm = false;
  private frames = 0;
  /** 0 = alles an, 1 = Schatten jedes zweite Bild, 2 = zusätzlich dünnerer Filz */
  eased = 0;

  constructor(readonly renderer: THREE.WebGLRenderer, readonly content: CaseContent, readonly q: Quality) {
    const { rect, field } = content;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.BasicShadowMap;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.info.autoReset = false;
    installSoftShadows(q);

    const sh = (this.shared = createShared());
    sh.uRect.value.set(rect.x0, rect.z0, 1 / (rect.x1 - rect.x0), 1 / (rect.z1 - rect.z0));
    const detail = makeDetailTexture(q.name === 'low' ? 256 : 512);
    const { felt, normal } = makeFeltTextures(q.feltTexture);
    sh.uDetail.value = detail;
    sh.uFelt.value = felt;
    sh.uFeltN.value = normal;
    sh.uLabel.value = content.labels;

    // Licht
    const rig = content.rig;
    const env = makeEnvironment(renderer, rig);
    this.scene.environment = env.texture;
    this.scene.environmentIntensity = rig.envIntensity;
    this.scene.background = new THREE.Color(0x07080a);
    sh.uEnv.value = env.texture;
    sh.uEnvLod.value = env.maxLod;
    sh.uEnvGain.value = rig.envIntensity;
    const light = (this.light = new THREE.DirectionalLight(rig.keyColor, rig.keyIntensity));
    light.castShadow = true;
    light.shadow.mapSize.set(q.shadowMap, q.shadowMap);
    light.shadow.camera.near = 0;
    light.shadow.camera.far = SHADOW_DEPTH;
    light.shadow.bias = -0.0007;
    this.scene.add(light, light.target);
    sh.uKeyDir.value.copy(rig.keyDir);
    sh.uKeyCol.value.set(rig.keyColor.r, rig.keyColor.g, rig.keyColor.b).multiplyScalar(rig.keyIntensity / Math.PI);
    sh.uKeyMat.value = light.shadow.matrix;
    this.spanShadow(SHADOW_HALF);
    this.lightX.set(0, 1, 0).cross(rig.keyDir).normalize();
    this.lightY.copy(rig.keyDir).cross(this.lightX).normalize();

    // Staub
    this.dust = new DustField(field, content.seed);
    this.dust.preclean(content.start.x + 0.12, content.start.z, 0.62, 0.55);
    this.dust.preclean(content.dock.x - 0.5, content.dock.z, 0.75, 0.4);
    sh.uDust.value = this.dust.texture;
    renderer.initTexture(this.dust.texture);
    const ao = bakeSkyVisibility(renderer, this.dust.texture, sh.uRect.value, Math.round(field.nx / 2), Math.round(field.nz / 2));
    sh.uAo.value = ao.texture;

    // Bauteile
    this.partMaterial = makeSurfaceMaterial(sh, 'part', { clearcoat: q.clearcoat });
    this.holed = makeSurfaceMaterial(sh, 'part', { clearcoat: q.clearcoat, peek: true });
    const pcb = makeSurfaceMaterial(sh, 'pcb', { clearcoat: q.clearcoat, art: content.art });
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, cast: boolean, name: string) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = cast;
      o.receiveShadow = true;
      o.name = name;
      o.matrixAutoUpdate = false;
      this.scene.add(o);
      this.trash.push(g);
      return o;
    };
    this.solids.push(mesh(content.parts, this.partMaterial, true, 'Bauteile'));
    mesh(content.board, pcb, false, 'Platine').frustumCulled = false;
    this.solids.push(mesh(content.backdrop, this.partMaterial, false, 'Hintergrund'));
    if (content.gobo) {
      const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
      mesh(content.gobo, ghost, true, 'Schattenwurf');
      this.trash.push(ghost);
    }
    for (const f of content.fans) {
      const r = mesh(f.rotor, this.partMaterial, true, 'Rotor');
      r.matrixAutoUpdate = true;
      r.position.set(f.spec.x, f.spec.y, f.spec.z);
      this.rotors.push(r);
    }
    const shells = (this.shells = makeDustShells(sh, field, content.colliders, q, 9));
    this.strands = new Strands(sh, this.dust, q, content.seed + 5);
    this.tufts = new Tufts(sh, q.name === 'low' ? 90 : 220);
    this.bunnies = new Bunnies(sh, this.dust, q, content.bunnies, content.seed + 9);
    this.scene.add(shells, this.strands.mesh, this.tufts.mesh, this.bunnies.group);

    this.pipeline = new Pipeline(renderer, sh, q, content.grade);
    this.motes = new Motes(sh, q.motes, this.pipeline.lens, this.pipeline.depth);
    this.motes.uniforms.uRes = this.pipeline.res;
    this.motes.uniforms.uClip = this.pipeline.clip;

    this.trash.push(
      detail, felt, normal, env.texture, ao, content.labels, content.art.art, content.art.aux, this.partMaterial, this.holed, pcb,
      shells.geometry, shells.material as THREE.Material, this.strands, this.tufts, this.bunnies, this.motes, this.pipeline, this.dust, light.shadow,
    );
  }

  private shadowHalf = 0;

  private spanShadow(half: number) {
    if (half === this.shadowHalf) return;
    this.shadowHalf = half;
    const { shadow } = this.light, cam = shadow.camera;
    cam.left = cam.bottom = -half;
    cam.right = cam.top = half;
    cam.updateProjectionMatrix();
    shadow.normalBias = (0.008 * half) / SHADOW_HALF;
    shadow.radius = (SHADOW_DEPTH * Math.tan(this.content.rig.keySoftness)) / half;
    this.shared.uKeyPar.value.set(1 / this.q.shadowMap, (0.0011 * half) / SHADOW_HALF, shadow.radius, 0);
  }

  /** Schattenkarte folgt dem Geschehen, in ganzen Texeln (sonst flimmert die Kante). `wide` = Anteil der Totale. */
  aimLight(x: number, y: number, z: number, wide = 0) {
    this.spanShadow(lerp(SHADOW_HALF, SHADOW_WIDE, Math.min(1, wide * 1.6)));
    const texel = (this.shadowHalf * 2) / this.q.shadowMap;
    const p = this.snapped.set(x, y, z);
    const a = Math.round(p.dot(this.lightX) / texel) * texel, b = Math.round(p.dot(this.lightY) / texel) * texel;
    const c = p.dot(this.content.rig.keyDir);
    p.copy(this.lightX).multiplyScalar(a).addScaledVector(this.lightY, b).addScaledVector(this.content.rig.keyDir, c);
    this.light.target.position.copy(p);
    this.light.position.copy(p).addScaledVector(this.content.rig.keyDir, SHADOW_DEPTH * 0.5);
  }

  /** Kleine Lichter pro Bild neu verteilen (die ersten gewinnen). */
  beginGlows() {
    this.glowNext = 0;
    for (const v of this.shared.uGlowPos.value) v.set(0, -100, 0, 1);
  }

  glow(x: number, y: number, z: number, range: number, color: THREE.Color, power: number) {
    if (this.glowNext >= GLOW_SLOTS || power <= 0.001) return;
    this.shared.uGlowPos.value[this.glowNext].set(x, y, z, range);
    this.shared.uGlowCol.value[this.glowNext++].set(color.r, color.g, color.b).multiplyScalar(power);
  }

  /** Notbremse für schwache Geräte, wenn weniger Auflösung allein nicht reicht. */
  ease() {
    this.eased++;
    if (this.eased !== 2) return;
    const g = this.shells.geometry as THREE.InstancedBufferGeometry;
    const n = Math.max(5, Math.round(this.q.shells * 0.6)), layer = g.getAttribute('aLayer') as THREE.InstancedBufferAttribute;
    for (let i = 0; i < n; i++) layer.setX(i, 1 - (i + 0.5) / n);
    layer.needsUpdate = true;
    g.instanceCount = n;
  }

  /** Der Guckloch-Shader kostet Tempo und läuft deshalb nur, wenn er gebraucht wird. */
  private openUp(on: boolean) {
    for (const m of this.solids) m.material = on ? this.holed : this.partMaterial;
  }

  setSize(w: number, h: number) {
    this.pipeline.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Alle Shader im Hintergrund übersetzen, damit die Seite beim Laden nicht einfriert. */
  async compile() {
    const { renderer: r, pipeline, camera } = this;
    r.setRenderTarget(pipeline.scene);
    const jobs: Promise<unknown>[] = [r.compileAsync(this.scene, camera), r.compileAsync(this.motes.scene, camera)];
    this.openUp(true);
    jobs.push(r.compileAsync(this.scene, camera), ...pipeline.compile());
    this.openUp(false);
    r.setRenderTarget(null);
    await Promise.all(jobs);
  }

  /** `focus`: Abstand der Schärfeebene, `aperture`: Blendenradius in cm */
  render(focus: number, aperture: number, focusPoint: THREE.Vector3, target: THREE.WebGLRenderTarget | null = null) {
    const { renderer: r, camera, shared } = this;
    r.info.reset();
    const { y: h } = this.pipeline.size;
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    shared.uPx.value = (2 * tan) / h;
    const pxPerCm = h / (2 * tan * focus);
    this.pipeline.lens.value.set(focus, clamp(aperture * pxPerCm, 2, h * 0.05), 0.055, 0.85);
    this.dust.flush(r);
    this.openUp(shared.uPeekA.value.w > 0);
    camera.updateMatrixWorld();
    r.shadowMap.autoUpdate = this.eased === 0 || this.frames++ % 2 === 0;
    r.setRenderTarget(this.pipeline.scene);
    r.render(this.scene, camera);
    this.strands.afterRender();
    if (!shared.uKeyMap.value) shared.uKeyMap.value = this.light.shadow.map?.depthTexture ?? null;
    (this.motes.uniforms.uCenter.value as THREE.Vector3).copy(focusPoint);
    this.pipeline.finish(camera, this.motes.scene, target);
    if (!this.warm) {
      // Erstes Bild: Schattenkarte gab es noch nicht, daher gleich noch einmal
      this.warm = true;
      this.render(focus, aperture, focusPoint, target);
    }
  }

  dispose() {
    for (const t of this.trash) t.dispose();
    this.scene.environment?.dispose();
    this.renderer.shadowMap.enabled = false;
    this.renderer.shadowMap.autoUpdate = true;
  }
}
