import * as THREE from 'three';
import type { CaseContent } from '../cases/caseTypes';
import { smoothstep } from '../core/math';
import { Bunnies } from '../dust/bunnies';
import { DustField } from '../dust/dustField';
import { Felt } from '../dust/shells';
import { Strands } from '../dust/strands';
import { Tufts } from '../dust/tufts';
import { makeContacts } from '../render/contacts';
import { makePaneMaterial } from '../render/glass';
import { resetShared } from '../render/shared';
import { makeSurfaceMaterial } from '../render/surface';
import { makeWaterMaterial } from '../render/water';
import { bakeSkyVisibility } from '../world/aoBake';
import { bakeRoom } from '../world/roomLight';
import { Wind } from '../world/wind';
import type { Frame, Shot, Studio } from './studio';

/** Alles Sichtbare eines PCs: Bauteile, Staub, Raumlicht. Kennt keine Spielregeln. Es gibt immer nur eine Bühne. */
export class Stage {
  /** Gruppe in der Szene des Studios */
  readonly scene = new THREE.Group();
  readonly dust: DustField;
  readonly felt: Felt;
  readonly strands: Strands;
  readonly tufts: Tufts;
  readonly bunnies: Bunnies;
  readonly wind: Wind;
  readonly rotors: THREE.Mesh[] = [];
  readonly movers: THREE.Mesh[] = [];
  readonly frame: Frame;
  private readonly trash: { dispose(): void }[] = [];
  /** Netze, die ein Guckloch bekommen können */
  private readonly solids: { mesh: THREE.Mesh; kind: 'part' | 'set' }[] = [];
  private readonly panes: THREE.Mesh[] = [];
  private readonly paneFade = { value: 1 };
  private open = false;

  constructor(readonly studio: Studio, readonly content: CaseContent) {
    const { renderer, q, shared: sh, plain } = studio, { rect, field, levels, overview } = content;
    this.frame = { shadow: content.shadow, at: overview.at, w: overview.w, h: overview.h, air: content.air };
    studio.look(this.frame);
    resetShared(sh);
    sh.uRect.value.set(rect.x0, rect.z0, 1 / (rect.x1 - rect.x0), 1 / (rect.z1 - rect.z0));
    levels.apply(sh);
    sh.uLabel.value = content.labels;
    sh.uInMin.value.copy(content.inner.min);
    sh.uInMax.value.copy(content.inner.max);
    const room = bakeRoom(sh, content.room);
    content.rings.forEach((r, i) => {
      sh.uRing.value[i].set(...r.at, r.radius);
      sh.uRingAx.value[i].set(...r.axis, r.width);
    });
    sh.uRings.value = content.rings.length;
    const contacts = makeContacts(content.contacts);
    this.scene.add(contacts);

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
      } else if (m.kind === 'acryl') {
        const channel = m.channel!, mat = makeSurfaceMaterial(sh, 'acryl', { clearcoat: false, channel });
        add(m.geo, mat, m.cast, m.name);
        this.trash.push(mat, channel.map);
      } else this.solids.push({ mesh: add(m.geo, plain[m.kind], m.cast, m.name), kind: m.kind });
    }
    for (const f of content.fans) {
      const r = add(f.rotor, plain.set, true, `Rotor ${f.id}`);
      r.matrixAutoUpdate = true;
      this.rotors.push(r);
    }
    for (const v of content.movers ?? []) {
      const r = add(v.geo, plain.set, true, `Schlitten ${v.machine}`);
      r.matrixAutoUpdate = true;
      this.movers.push(r);
    }
    if (content.loop) {
      const mat = makeWaterMaterial(sh, { ground: content.loop.ground, fade: this.paneFade, stand: false });
      const water = add(content.loop.geo, mat, false, 'Wasser');
      water.renderOrder = 3;
      studio.tint.add(water, sh);
      this.trash.push(mat, { dispose: () => studio.tint.remove(water) });
    }
    for (const p of content.panes) {
      const pane = add(new THREE.PlaneGeometry(p.w, p.h), makePaneMaterial(sh, this.paneFade), false, 'Glasscheibe');
      pane.position.set(...p.at);
      if (p.flat) pane.rotation.x = -Math.PI / 2;
      if (p.turned) pane.rotation.y = Math.PI / 2;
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
    studio.scene.add(this.scene);

    this.trash.push(
      ao, room, content.labels, contacts.geometry, contacts.material as THREE.Material,
      this.felt, this.strands, this.tufts, this.bunnies, this.dust, this.wind,
    );
  }

  get shared() {
    return this.studio.shared;
  }

  get camera() {
    return this.studio.camera;
  }

  get q() {
    return this.studio.q;
  }

  get setMaterial(): THREE.Material {
    return this.studio.plain.set;
  }

  /** Kleines Licht für dieses Bild, siehe Studio.glow */
  glow(x: number, y: number, z: number, range: number, color: THREE.Color, power: number) {
    this.studio.glow(x, y, z, range, color, power);
  }

  /** Der Guckloch-Shader kostet Tempo und läuft deshalb nur, wenn er gebraucht wird. */
  private readonly openUp = (on: boolean) => {
    if (on === this.open) return;
    this.open = on;
    for (const s of this.solids) s.mesh.material = this.studio[on ? 'holed' : 'plain'][s.kind];
  };

  compile() {
    return this.studio.compile(this.openUp);
  }

  render(shot: Shot, time: number) {
    const { studio, shared, camera } = this;
    studio.prepare(shot);
    this.dust.flush(studio.renderer);
    this.openUp(shared.uPeekA.value.w > 0);
    const before = shared.uWipe.value > -900;
    this.felt.thin = studio.eased > 1 ? 0.55 : 1;
    this.felt.update(camera.position, before);
    this.strands.update(camera.position, time, before);
    this.bunnies.cull(camera, shared.uPx.value);
    this.paneFade.value = smoothstep(0.15, 0.75, shot.wide);
    for (const p of this.panes) p.visible = this.paneFade.value > 0.004;
    studio.shoot(shot);
  }

  dispose() {
    this.scene.removeFromParent();
    for (const t of this.trash) t.dispose();
  }
}
