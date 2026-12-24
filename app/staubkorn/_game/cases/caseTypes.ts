import type * as THREE from 'three';
import type { PowerSpot } from '../build/kit';
import type { FanSpec } from '../build/parts/cooling';
import type { LightRig } from '../render/environment';
import type { Grade } from '../render/pipeline';
import type { PcbArt } from '../render/surface';
import type { Collider, Heightfield, Rect } from '../world/heightfield';

/** Alles, was die Spielszene von einem Case braucht. Es ist immer nur eins geladen. */
export interface CaseContent {
  name: string;
  /** Staubbereich */
  rect: Rect;
  field: Heightfield;
  colliders: readonly Collider[];
  art: PcbArt;
  /** Platine (Oberseite mit Leiterbahnbild) */
  board: THREE.BufferGeometry;
  labels: THREE.Texture;
  /** Bauteile im Spielbereich (werfen Schatten) */
  parts: THREE.BufferGeometry;
  /** Unscharfer Hintergrund (ohne Schattenwurf) */
  backdrop: THREE.BufferGeometry;
  /** Unsichtbares Gehäuse über dem Bild: wirft nur Schatten und formt das Licht */
  gobo: THREE.BufferGeometry | null;
  fans: { spec: FanSpec; rotor: THREE.BufferGeometry }[];
  spots: PowerSpot[];
  /** 14 Slots der Prozentanzeige, falls vorhanden */
  displaySlot: number | null;
  /** Leuchten, die erst am Schluss angehen */
  finaleSlots: readonly number[];
  /** Dauerhaft an: [Slot, Leistung] */
  always: readonly (readonly [number, number])[];
  rig: LightRig;
  grade: Grade;
  start: { x: number; z: number; yaw: number };
  dock: { x: number; z: number; yaw: number; jar: { x: number; y: number; z: number; r: number; h: number } };
  bunnies: readonly (readonly [number, number, number])[];
  seed: number;
}
