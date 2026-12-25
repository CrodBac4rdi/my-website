import * as THREE from 'three';
import type { CaseContent } from '../cases/caseTypes';
import type { CaseInfo } from '../cases';
import { makeContacts } from '../render/contacts';
import { makePaneMaterial } from '../render/glass';
import { branchShared, type Shared } from '../render/shared';
import { makeSurfaceMaterial } from '../render/surface';
import { makeWaterMaterial } from '../render/water';
import { bakeRoom } from '../world/roomLight';
import { FanFx, MoverFx } from './fanFx';
import { WaterLoop } from './loop';
import { paintLamps } from './machines';
import { showNumber } from './power';
import type { SaveData } from './save';
import type { Studio } from './studio';
import { showTurbo } from './turbo';

/** Das hat jeder PC für sich: Staub, Leuchten, Raumlicht, Etiketten und seinen Platz */
const OWN = [
  'uWipe', 'uLevel', 'uVeil', 'uFlow', 'uPool', 'uPower', 'uLamp', 'uLampB', 'uRing', 'uRingAx', 'uRingCol', 'uRings',
  'uRoomA', 'uRoomB', 'uRoomMin', 'uRoomInv', 'uRoomOn', 'uLabel', 'uHome', 'uInMin', 'uInMax',
] as const satisfies readonly (keyof Shared)[];

/**
 * PC auf der Werkbank: derselbe Aufbau wie im Spiel in der einfachsten Stufe, mit Staubfilm statt Filz.
 * Lässt sich drehen und zeigt, wie weit er ist.
 */
export class StandIn {
  /** Dreht sich */
  readonly group = new THREE.Group();
  /** Bleibt stehen: was zum PC gehört, aber daneben steht */
  readonly beside = new THREE.Group();
  readonly shared: Shared;
  /** Umriss in PC-Koordinaten */
  readonly box = new THREE.Box3();
  yaw = 0;
  /** RGB-Licht 0..1 */
  private rgb = 0;
  private clean = 0;
  private readonly fans: FanFx[];
  private readonly movers: MoverFx[];
  private readonly loop: WaterLoop | null;
  private readonly on = new Set<string>();
  private readonly pivot: THREE.Vector3;
  private readonly m = new THREE.Matrix4();
  private readonly trash: { dispose(): void }[] = [];

  constructor(studio: Studio, readonly info: CaseInfo, readonly content: CaseContent) {
    const { q } = studio, sh = (this.shared = branchShared(studio.shared, OWN));
    this.pivot = new THREE.Vector3(content.overview.at[0], 0, content.overview.at[2]);
    sh.uLabel.value = content.labels;
    sh.uInMin.value.copy(content.inner.min);
    sh.uInMax.value.copy(content.inner.max);
    const room = bakeRoom(sh, { ...content.room, cell: Math.max(content.room.cell, 2.3) });
    content.rings.forEach((r, i) => {
      sh.uRing.value[i].set(...r.at, r.radius);
      sh.uRingAx.value[i].set(...r.axis, r.width);
    });
    sh.uRings.value = content.rings.length;

    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, cast: boolean, fixed = false) => {
      const o = new THREE.Mesh(geo, mat);
      o.castShadow = cast;
      o.receiveShadow = true;
      o.matrixAutoUpdate = false;
      (fixed ? this.beside : this.group).add(o);
      this.trash.push(geo);
      return o;
    };
    const surface = makeSurfaceMaterial(sh, 'set', { clearcoat: q.clearcoat });
    for (const p of content.meshes) {
      if (!p.fixed) {
        p.geo.computeBoundingBox();
        this.box.union(p.geo.boundingBox!);
      }
      if (p.kind === 'pcb') {
        const { art, matrix } = p.board!, mat = makeSurfaceMaterial(sh, 'pcb', { clearcoat: q.clearcoat, art, board: matrix, set: true });
        add(p.geo, mat, p.cast, p.fixed);
        this.trash.push(mat, art.art, art.aux);
      } else if (p.kind === 'acryl') {
        const channel = p.channel!, mat = makeSurfaceMaterial(sh, 'acryl', { clearcoat: false, channel, set: true });
        add(p.geo, mat, p.cast, p.fixed);
        this.trash.push(mat, channel.map);
      } else add(p.geo, surface, p.cast, p.fixed);
    }
    this.loop = content.loop ? new WaterLoop(sh, content.loop) : null;
    if (content.loop) {
      const mat = makeWaterMaterial(sh, { ground: content.loop.ground, fade: { value: 1 }, stand: true });
      const water = add(content.loop.geo, mat, false);
      water.renderOrder = 3;
      studio.tint.add(water, sh);
      this.trash.push(mat, { dispose: () => studio.tint.remove(water) });
    }
    this.fans = content.fans.map((f) => {
      const rotor = add(f.rotor, surface, true);
      rotor.matrixAutoUpdate = true;
      const fx = new FanFx(sh, f, rotor);
      this.group.add(fx.disc);
      return fx;
    });
    this.movers = (content.movers ?? []).map((v) => {
      const part = add(v.geo, surface, true);
      part.matrixAutoUpdate = true;
      return new MoverFx(v, part);
    });
    for (const p of content.panes) {
      const mat = makePaneMaterial(sh, { value: 1 }), pane = add(new THREE.PlaneGeometry(p.w, p.h), mat, false);
      pane.position.set(...p.at);
      if (p.flat) pane.rotation.x = -Math.PI / 2;
      if (p.turned) pane.rotation.y = Math.PI / 2;
      pane.updateMatrix();
      pane.receiveShadow = false;
      pane.renderOrder = 9;
      this.trash.push(mat);
    }
    const contacts = makeContacts(content.contacts);
    this.group.add(contacts);
    this.group.matrixAutoUpdate = this.beside.matrixAutoUpdate = false;
    // Staubkarte und Höhenkarte braucht hier niemand
    this.trash.push(surface, room, content.labels, contacts.geometry, contacts.material as THREE.Material, ...this.fans);
  }

  /** Zustand aus dem Spielstand übernehmen: Staub, laufende Lüfter, Leuchten */
  dress(d: SaveData | null) {
    const { content, shared, on } = this, veil = shared.uVeil.value, power = shared.uPower.value;
    on.clear();
    for (const id of d?.parts ?? []) on.add(id);
    this.clean = d?.cleaned ?? 0;
    veil.forEach((_, i) => (veil[i] = d?.finished ? 0 : i === 0 ? 1 - 0.9 * this.clean : Math.min(1, d?.veil[i] ?? 1)));
    power.fill(0);
    for (const [slot, p] of content.always) power[slot] = p;
    for (const s of content.spots) if (on.has(s.id)) for (const slot of s.slots) power[slot] = s.power;
    this.rgb = 0;
    for (const m of content.machines) {
      if (m.rgb && on.has(m.id)) this.rgb = 1;
      for (const f of this.fans) if (m.fans.includes(f.fan.id)) f.running = on.has(m.id);
      for (const v of this.movers) if (v.mover.machine === m.id) v.running = on.has(m.id);
    }
    this.loop?.settle((id) => on.has(id));
    showNumber(power, content.display, this.clean * 100, 1);
    if (content.turbo && on.has(content.turbo.machine)) showTurbo(power, content.turbo, false, 0, 1);
  }

  /** Hinstellen: Versatz seines Nullpunkts zur Welt. Gedreht wird um die eigene Mitte. */
  put(x: number, y: number) {
    const { group, beside, pivot: p } = this;
    beside.matrix.makeTranslation(x, y, 0);
    group.matrix.makeTranslation(x + p.x, y, p.z).multiply(this.m.makeRotationY(this.yaw)).multiply(this.m.makeTranslation(-p.x, 0, -p.z));
    this.shared.uHome.value.copy(group.matrix).invert();
    group.matrixWorldNeedsUpdate = beside.matrixWorldNeedsUpdate = true;
  }

  update(dt: number, time: number) {
    for (const f of this.fans) f.update(dt);
    for (const v of this.movers) v.update(dt);
    this.loop?.update(dt, (id) => this.on.has(id));
    if (this.content.lamps.length) paintLamps(this.shared, this.content, () => this.rgb, time);
  }

  show(on: boolean) {
    this.group.visible = this.beside.visible = on;
  }

  dispose() {
    this.group.removeFromParent();
    this.beside.removeFromParent();
    for (const t of this.trash) t.dispose();
  }
}
