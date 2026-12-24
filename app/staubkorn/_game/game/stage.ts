import * as THREE from 'three';
import type { CaseContent } from '../cases/caseTypes';
import type { Quality } from '../config/quality';
import { clamp, lerp, smoothstep } from '../core/math';
import { Bunnies } from '../dust/bunnies';
import { DustField } from '../dust/dustField';
import { Motes } from '../dust/motes';
import { Felt } from '../dust/shells';
import { Strands } from '../dust/strands';
import { Tufts } from '../dust/tufts';
import { Backdrop } from '../render/backdrop';
import { makeContacts } from '../render/contacts';
import { makeEnvironment } from '../render/environment';
import { makePaneMaterial } from '../render/glass';
import { Pipeline } from '../render/pipeline';
import { createShared, GLOW_SLOTS, type Shared } from '../render/shared';
import { installSoftShadows } from '../render/shadows';
import { makeSurfaceMaterial } from '../render/surface';
import { makeDetailTexture, makeFeltTextures } from '../render/textures';
import { bakeSkyVisibility } from '../world/aoBake';
import { bakeRoom } from '../world/roomLight';
import { Wind } from '../world/wind';

/** Maßstab, für den Schattenabstand und Kantenversatz eingestellt sind (halbe Kartenbreite, Tiefe) */
const TUNED = { half: 7.2, depth: 34 };

/** Alles Sichtbare: Szene, Licht, Staub, Bildkette. Kennt keine Spielregeln. */
export class Stage {
  readonly shared: Shared;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.4, 260);
  readonly pipeline: Pipeline;
  readonly dust: DustField;
  readonly felt: Felt;
  readonly strands: Strands;
  readonly tufts: Tufts;
  readonly bunnies: Bunnies;
  readonly motes: Motes;
  readonly wind: Wind;
  readonly rotors: THREE.Mesh[] = [];
  readonly partMaterial: THREE.Material;
  readonly setMaterial: THREE.Material;
  private readonly light: THREE.DirectionalLight;
  private readonly trash: { dispose(): void }[] = [];
  private readonly lightX = new THREE.Vector3();
  private readonly lightY = new THREE.Vector3();
  private readonly snapped = new THREE.Vector3();
  /** Netze, die ein Guckloch bekommen können, mit normalem und gelochtem Material */
  private readonly solids: { mesh: THREE.Mesh; plain: THREE.Material; holed: THREE.Material }[] = [];
  private readonly panes: THREE.Mesh[] = [];
  private readonly paneFade = { value: 1 };
  private readonly depth: number;
  private open = false;
  private glowNext = 0;
  private warm = false;
  private frames = 0;
  /** 0 = alles an, 1 = Schatten jedes zweite Bild, 2 = zusätzlich dünnerer Filz */
  eased = 0;

  constructor(readonly renderer: THREE.WebGLRenderer, readonly content: CaseContent, readonly q: Quality) {
    const { rect, field, levels } = content;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.BasicShadowMap;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.info.autoReset = false;
    installSoftShadows(q);

    const sh = (this.shared = createShared());
    sh.uRect.value.set(rect.x0, rect.z0, 1 / (rect.x1 - rect.x0), 1 / (rect.z1 - rect.z0));
    levels.apply(sh);
    const detail = makeDetailTexture(q.name === 'low' ? 256 : 512);
    const { felt, normal } = makeFeltTextures(q.feltTexture);
    sh.uDetail.value = detail;
    sh.uFelt.value = felt;
    sh.uFeltN.value = normal;
    sh.uLabel.value = content.labels;
    const room = bakeRoom(sh, content.room);
    content.rings.forEach((r, i) => {
      sh.uRing.value[i].set(...r.at, r.radius);
      sh.uRingAx.value[i].set(...r.axis, r.width);
    });
    sh.uRings.value = content.rings.length;

    // Licht
    const rig = content.rig;
    const env = makeEnvironment(renderer, rig);
    this.scene.environment = env.texture;
    this.scene.environmentIntensity = rig.envIntensity;
    this.scene.background = env.texture;
    this.scene.backgroundBlurriness = 0.18;
    this.scene.backgroundIntensity = 0.35;
    const backdrop = new Backdrop(q.name === 'low', rig.keyDir);
    const contacts = makeContacts(content.contacts);
    this.scene.add(backdrop.mesh, contacts);
    this.trash.push(backdrop, contacts.geometry, contacts.material as THREE.Material);
    sh.uEnv.value = env.texture;
    sh.uEnvLod.value = env.maxLod;
    sh.uEnvGain.value = rig.envIntensity;
    const light = (this.light = new THREE.DirectionalLight(rig.keyColor, rig.keyIntensity));
    this.depth = content.shadow.ahead + content.shadow.behind;
    light.castShadow = true;
    light.shadow.mapSize.set(q.shadowMap, q.shadowMap);
    light.shadow.camera.near = 0;
    light.shadow.camera.far = this.depth;
    light.shadow.bias = (-0.0019 * TUNED.depth) / this.depth;
    this.scene.add(light, light.target);
    sh.uKeyDir.value.copy(rig.keyDir);
    sh.uKeyCol.value.set(rig.keyColor.r, rig.keyColor.g, rig.keyColor.b).multiplyScalar(rig.keyIntensity / Math.PI);
    sh.uKeyMat.value = light.shadow.matrix;
    this.spanShadow(content.shadow.play);
    this.lightX.set(0, 1, 0).cross(rig.keyDir).normalize();
    this.lightY.copy(rig.keyDir).cross(this.lightX).normalize();

    // Staub
    this.dust = new DustField(field, content.seed);
    this.dust.preclean(content.start.x, content.start.z, 0.62, 0.55);
    this.dust.preclean(content.dock.x, content.dock.z, 0.75, 0.4);
    // Landeplätze der Seilstationen sollen von Anfang an auffallen
    for (const a of content.anchors) for (const s of [a.a, a.b]) this.dust.preclean(s.x, s.z, 0.66, 0.3);
    for (const t of content.treasures) this.dust.heap(t.x, t.z, 0.5, 0.7);
    sh.uDust.value = this.dust.texture;
    renderer.initTexture(this.dust.texture);
    const ao = bakeSkyVisibility(renderer, this.dust.texture, sh.uRect.value, Math.round(field.nx / 2), Math.round(field.nz / 2));
    sh.uAo.value = ao.texture;
    this.wind = new Wind(sh, field, content.wind);

    // Bauteile
    const surface = (kind: 'part' | 'set', peek = false) => makeSurfaceMaterial(sh, kind, { clearcoat: q.clearcoat, peek });
    const plain = { part: surface('part'), set: surface('set') }, holed = { part: surface('part', true), set: surface('set', true) };
    this.partMaterial = plain.part;
    this.setMaterial = plain.set;
    const add = (g: THREE.BufferGeometry, m: THREE.Material, cast: boolean, name: string) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = cast;
      o.receiveShadow = true;
      o.name = name;
      o.matrixAutoUpdate = false;
      this.scene.add(o);
      this.trash.push(g);
      return o;
    };
    for (const m of content.meshes) {
      if (m.kind === 'pcb') {
        const { art, matrix, set } = m.board!;
        const mat = makeSurfaceMaterial(sh, 'pcb', { clearcoat: q.clearcoat, art, board: matrix, set });
        add(m.geo, mat, m.cast, m.name);
        this.trash.push(mat, art.art, art.aux);
      } else this.solids.push({ mesh: add(m.geo, plain[m.kind], m.cast, m.name), plain: plain[m.kind], holed: holed[m.kind] });
    }
    for (const f of content.fans) {
      const r = add(f.rotor, plain.set, true, `Rotor ${f.id}`);
      r.matrixAutoUpdate = true;
      this.rotors.push(r);
    }
    for (const p of content.panes) {
      const pane = add(new THREE.PlaneGeometry(p.w, p.h), makePaneMaterial(sh, this.paneFade), false, 'Glasscheibe');
      pane.position.set(...p.at);
      pane.updateMatrix();
      pane.receiveShadow = false;
      pane.renderOrder = 9;
      this.panes.push(pane);
      this.trash.push(pane.material as THREE.Material);
    }
    this.felt = new Felt(sh, this.dust, levels, content.colliders, q);
    this.strands = new Strands(sh, this.dust, levels, q, content.seed + 5);
    this.tufts = new Tufts(sh, q.name === 'low' ? 110 : 260);
    this.bunnies = new Bunnies(sh, this.dust, levels, q, content.seed + 9);
    for (const b of content.bunnies) this.bunnies.add(b.x, b.z, b.r, { stuck: b.stuck ?? false, ...(b.y === undefined ? {} : { y: b.y }) });
    this.scene.add(this.felt.group, this.strands.group, this.tufts.mesh, this.bunnies.group);

    this.pipeline = new Pipeline(renderer, sh, q, content.grade, content.air);
    this.motes = new Motes(sh, q.motes, this.pipeline.lens, this.pipeline.depth);
    this.motes.uniforms.uRes = this.pipeline.res;
    this.motes.uniforms.uClip = this.pipeline.clip;

    this.trash.push(
      detail, felt, normal, env.texture, ao, room, content.labels, plain.part, plain.set, holed.part, holed.set,
      this.felt, this.strands, this.tufts, this.bunnies, this.motes, this.pipeline, this.dust, this.wind, light.shadow,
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
    shadow.normalBias = (0.015 * half) / TUNED.half;
    shadow.radius = (this.depth * Math.tan(this.content.rig.keySoftness)) / half;
    this.shared.uKeyPar.value.set(1 / this.q.shadowMap, (0.0011 * half * TUNED.depth) / (TUNED.half * this.depth), shadow.radius, 0);
  }

  /** Schattenkarte folgt dem Geschehen, in ganzen Texeln (sonst flimmert die Kante). `wide` = Anteil der Totale. */
  aimLight(at: THREE.Vector3, wide = 0) {
    const { shadow, overview, rig } = this.content;
    const k = smoothstep(0, 0.7, wide);
    this.spanShadow(lerp(shadow.play, shadow.wide, k));
    const texel = (this.shadowHalf * 2) / this.q.shadowMap;
    const p = this.snapped.set(lerp(at.x, overview.at[0], k), lerp(at.y, overview.at[1], k), lerp(at.z, overview.at[2], k));
    const a = Math.round(p.dot(this.lightX) / texel) * texel, b = Math.round(p.dot(this.lightY) / texel) * texel;
    const c = p.dot(rig.keyDir);
    p.copy(this.lightX).multiplyScalar(a).addScaledVector(this.lightY, b).addScaledVector(rig.keyDir, c - shadow.behind);
    this.light.target.position.copy(p);
    this.light.position.copy(p).addScaledVector(rig.keyDir, this.depth);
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

  /** Notbremse für schwache Geräte, wenn weniger Auflösung allein nicht reicht. */
  ease() {
    this.eased++;
    if (this.eased === 2) this.felt.thin = 0.55;
  }

  /** Der Guckloch-Shader kostet Tempo und läuft deshalb nur, wenn er gebraucht wird. */
  private openUp(on: boolean) {
    if (on === this.open) return;
    this.open = on;
    for (const s of this.solids) s.mesh.material = on ? s.holed : s.plain;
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

  /** `focus`: Abstand der Schärfeebene, `aperture`: Blendenradius in cm, `wide`: Anteil der Totale */
  render(focus: number, aperture: number, focusPoint: THREE.Vector3, time: number, wide = 0, target: THREE.WebGLRenderTarget | null = null) {
    const { renderer: r, camera, shared, content } = this;
    r.info.reset();
    const { y: h } = this.pipeline.size;
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    shared.uPx.value = (2 * tan) / h;
    const pxPerCm = h / (2 * tan * focus);
    this.pipeline.lens.value.set(focus, clamp(aperture * pxPerCm, 2, h * 0.05), 0.055, 0.85);
    this.dust.flush(r);
    this.openUp(shared.uPeekA.value.w > 0);
    camera.updateMatrixWorld();
    const before = shared.uWipe.value > -900;
    this.felt.update(camera.position, before);
    this.strands.update(camera.position, time, before);
    this.bunnies.cull(camera, shared.uPx.value);
    this.paneFade.value = smoothstep(0.15, 0.75, wide);
    for (const p of this.panes) p.visible = this.paneFade.value > 0.004;
    // Schwebstaub: im Spiel um den Roboter, in der Totale im ganzen Gehäuse
    const box = this.motes.uniforms.uBox.value as THREE.Vector3, k = smoothstep(0.2, 0.9, wide);
    box.set(lerp(15, content.overview.w, k), lerp(6.5, content.overview.h, k), lerp(14, 22, k));
    (this.motes.uniforms.uCenter.value as THREE.Vector3).copy(focusPoint);
    r.shadowMap.autoUpdate = this.eased === 0 || this.frames++ % 2 === 0;
    r.setRenderTarget(this.pipeline.scene);
    r.render(this.scene, camera);
    if (!shared.uKeyMap.value) shared.uKeyMap.value = this.light.shadow.map?.depthTexture ?? null;
    this.pipeline.finish(camera, this.motes.scene, target);
    if (!this.warm) {
      // Erstes Bild: Schattenkarte gab es noch nicht, daher gleich noch einmal
      this.warm = true;
      this.render(focus, aperture, focusPoint, time, wide, target);
    }
  }

  dispose() {
    for (const t of this.trash) t.dispose();
    this.scene.environment?.dispose();
    this.renderer.shadowMap.enabled = false;
    this.renderer.shadowMap.autoUpdate = true;
  }
}
