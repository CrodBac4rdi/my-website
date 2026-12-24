import * as THREE from 'three';
import { damp, makeRng } from '../core/math';
import { DogView, type MiniKit } from '../robot/minis';
import type { Find, Finds } from './finds';
import { type Field, Walker } from './walker';

const rng = makeRng(77);

/** Der kleine Suchhund: trottet mit, wittert vergrabene Teile und zeigt sie an. */
export class Dog extends Walker {
  readonly holder = new THREE.Group();
  readonly view: DogView;
  /** Worauf er gerade zeigt */
  pointing: Find | null = null;
  private target: Find | null = null;
  private pause = 2.5;
  private sniff = 0;
  private walked = 0;
  private joy = 0;
  private think = 0;
  private excited = 0;

  constructor(f: Field, kit: MiniKit, at: { x: number; z: number }) {
    super(f, at, 0.3, 7);
    this.view = new DogView(kit);
    this.holder.add(this.view.root);
  }

  /** Lob: Das Teil ist ausgegraben */
  praise(f: Find) {
    if (this.target !== f && this.pointing !== f) return;
    this.target = this.pointing = null;
    this.path = [];
    this.joy = 2.6;
    this.pause = rng.range(9, 15);
  }

  update(dt: number, time: number, finds: Finds, alert: (f: Find) => void) {
    const { player, nav, closed, ropes } = this.f;
    const gap = Math.hypot(player.x - this.x, player.z - this.z);
    let excited = 0;
    this.view.pose = 'gehen';
    this.think -= dt;
    if (this.ride) this.riding(dt);
    else if (this.joy > 0) {
      // Freudentanz
      this.joy -= dt;
      this.yaw += dt * 7;
      this.roll(dt, 1.1);
      excited = 1;
    } else if (this.pointing) {
      this.roll(dt, 0);
      this.view.pose = 'sitzen';
      excited = 0.8;
      const { x, z } = this.pointing.item;
      this.yaw += Math.atan2(Math.sin(Math.atan2(-(x - this.x), -(z - this.z)) - this.yaw), Math.cos(Math.atan2(-(x - this.x), -(z - this.z)) - this.yaw)) * Math.min(1, dt * 6);
      if (this.pointing.state !== 'verborgen') this.praise(this.pointing);
    } else if (this.sniff > 0) {
      this.sniff -= dt;
      this.roll(dt, 0.35);
      this.view.pose = 'schnueffeln';
    } else if (this.target) {
      this.walked += this.speed * dt;
      if (this.walked > 3.4) {
        this.walked = 0;
        this.sniff = rng.range(0.7, 1.3);
      }
      const { x, z } = this.target.item;
      if (this.target.state !== 'verborgen') this.praise(this.target);
      else if (Math.hypot(x - this.x, z - this.z) < 0.62 || (this.follow(dt, 3.4) && Math.hypot(x - this.x, z - this.z) < 2.2)) {
        this.pointing = this.target;
        this.pointing.pointed = true;
        alert(this.pointing);
      } else if (!this.path.length || this.stuck) this.target = null;
    } else {
      // Beim Spieler bleiben, bis die Nase wieder anschlägt
      this.pause -= dt;
      const here = nav.areaAt(this.x, this.z), there = nav.areaAt(player.x, player.z);
      if (this.pause <= 0 && this.think <= 0) {
        this.think = 1.5;
        nav.flood(this.x, this.z, closed);
        const f = finds.nearest(this.x, this.z, (x, z) => nav.reach(x, z) >= 0);
        if (f) {
          this.target = f;
          this.path = nav.path(nav.cell(f.item.x, f.item.z));
          this.walked = 0;
        } else this.pause = 5;
      } else if (here !== there && this.think <= 0) {
        // Der Spieler ist woanders: übers Seil hinterher
        const hop = ropes.toward(here, there);
        if (hop) {
          const from = hop.up ? hop.anchor.a : hop.anchor.b;
          if (Math.hypot(from.x - this.x, from.z - this.z) < 0.5) this.board(hop.anchor, hop.up);
          else if (!this.path.length) this.route(from);
        }
        this.think = 0.6;
      } else if (here === there) {
        if (gap > 2.6 && !this.path.length && this.think <= 0) {
          this.route(player);
          this.think = 0.8;
        }
        if (gap < 1.7) this.path = [];
      }
      if (this.path.length) this.follow(dt, gap > 5 ? 4.6 : 3.2);
      else {
        this.roll(dt, 0);
        if (this.speed < 0.1 && here === there) this.view.pose = gap < 3 ? 'sitzen' : 'gehen';
      }
      excited = gap < 2.4 ? 0.35 : 0.1;
    }
    this.excited = damp(this.excited, excited, 5, dt);
    this.pose(this.holder, dt, 0.5);
    this.view.update(dt, this.speed, time, this.excited);
  }
}
