import type * as THREE from 'three';
import type { PowerSpot } from '../build/kit';
import type { LightRig } from '../render/environment';
import type { Grade } from '../render/pipeline';
import type { PcbArt } from '../render/surface';
import type { Collider, Heightfield, Rect } from '../world/heightfield';
import type { Levels } from '../world/levels';
import type { Room } from '../world/roomLight';
import type { WindSource } from '../world/wind';

export type V3 = readonly [number, number, number];

/** Ein Netz in Weltkoordinaten. part = Staub aus der Karte, set = Kulisse mit eigenem Schleier, pcb = Platine */
export interface CaseMesh {
  name: string;
  geo: THREE.BufferGeometry;
  kind: 'part' | 'set' | 'pcb';
  /** wirft Schatten */
  cast: boolean;
  board?: { art: PcbArt; matrix: THREE.Matrix4; set: boolean };
}

export interface CaseFan {
  id: string;
  rotor: THREE.BufferGeometry;
  /** Nabe und Blasrichtung (Welt) */
  at: V3;
  axis: V3;
  radius: number;
  /** Drehzahl in rad/s */
  speed: number;
}

/** Leuchtring, der sich in blanken Flächen spiegelt */
export interface CaseRing {
  at: V3;
  axis: V3;
  radius: number;
  width: number;
  lamp: number;
}

/** Zwei Stellen (Karte), zwischen denen sich der Roboter am Seil bewegt */
export interface Anchor {
  id: string;
  name: string;
  a: { x: number; z: number };
  b: { x: number; z: number };
}

/** Ein Bereich mit eigenem Fortschritt; `id` = Nummer in `field.zone` */
export interface Zone {
  id: number;
  name: string;
}

/** Versteckte Kleinigkeit unter dem Staub */
export interface Treasure {
  id: string;
  name: string;
  geo: THREE.BufferGeometry;
  x: number;
  z: number;
  yaw: number;
}

/** Alles, was die Spielszene von einem Case braucht. Es ist immer nur eins geladen. */
export interface CaseContent {
  id: string;
  name: string;
  levels: Levels;
  /** ganze Karte, alle Etagen */
  rect: Rect;
  field: Heightfield;
  colliders: readonly Collider[];
  zones: readonly Zone[];
  labels: THREE.Texture;
  meshes: readonly CaseMesh[];
  fans: readonly CaseFan[];
  rings: readonly CaseRing[];
  /** Farbpaare der Leuchtengruppen (linear, mit Helligkeit) */
  lamps: readonly { a: THREE.Color; b: THREE.Color }[];
  room: Room;
  wind: readonly WindSource[];
  spots: readonly PowerSpot[];
  /** Dauerhaft an: [Slot, Leistung] */
  always: readonly (readonly [number, number])[];
  rig: LightRig;
  grade: Grade;
  /** Staubige Luft für die Lichtschächte */
  air: THREE.Box3;
  /** Halbe Kantenlänge der Schattenkarte im Spiel und in der Totale; Tiefe zum Licht hin und dahinter */
  shadow: { play: number; wide: number; ahead: number; behind: number };
  /** Totale: Blickpunkt, Ausschnitt in cm, Richtung */
  overview: { at: V3; w: number; h: number; yaw: number; pitch: number; swing: number };
  /** Glasscheiben, die nur von außen zu sehen sind: Mitte, Breite (x), Höhe (y) */
  panes: readonly { at: V3; w: number; h: number }[];
  start: { x: number; z: number; yaw: number };
  dock: { x: number; z: number; yaw: number; jar: { x: number; y: number; z: number; r: number; h: number } };
  anchors: readonly Anchor[];
  treasures: readonly Treasure[];
  /** x, z, Radius; `stuck` = klemmt fest, bis ein Luftstoß sie löst */
  bunnies: readonly { x: number; z: number; r: number; stuck?: boolean; y?: number }[];
  seed: number;
}
