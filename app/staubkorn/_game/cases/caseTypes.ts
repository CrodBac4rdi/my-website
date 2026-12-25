import type * as THREE from 'three';
import type { Channel } from '../build/channel';
import type { PowerSpot } from '../build/kit';
import type { Station } from '../build/waterMesh';
import type { Contact } from '../render/contacts';
import type { PcbArt } from '../render/surface';
import type { Ground } from '../render/water';
import type { Collider, Heightfield, Rect } from '../world/heightfield';
import type { Levels } from '../world/levels';
import type { Room } from '../world/roomLight';
import type { WindSource } from '../world/wind';

export type V3 = readonly [number, number, number];

/** Ein Netz in Weltkoordinaten. part = Staub aus der Karte, set = Kulisse mit eigenem Schleier, pcb = Platine, acryl = Platte über einem Wasserkanal */
export interface CaseMesh {
  name: string;
  geo: THREE.BufferGeometry;
  kind: 'part' | 'set' | 'pcb' | 'acryl';
  /** wirft Schatten */
  cast: boolean;
  /** Steht neben dem PC auf der Werkbank und dreht sich nicht mit */
  fixed?: boolean;
  board?: { art: PcbArt; matrix: THREE.Matrix4; set: boolean };
  channel?: Channel;
}

/** Wasserkreislauf. Die Abschnitte stehen in Fließrichtung, der erste beginnt am Behälter */
export interface CaseLoop {
  /** Rohre und Behälter, siehe build/waterMesh.ts */
  geo: THREE.BufferGeometry;
  /**
   * Füllt sich, sobald `machine` läuft und der Abschnitt davor voll ist. `length` = Weg bis zum Ende (cm),
   * `path` = Verlauf des sichtbaren Rohrs für Staubwölkchen an der Spitze
   */
  sections: readonly { machine: string; length: number; path: readonly Station[] }[];
  /** Wasserstand im Behälter (y): anfangs und wenn alles gefüllt ist */
  pool: readonly [number, number];
  ground: Ground;
  /** Meldung, wenn das Wasser zum ersten Mal ganz herum ist */
  done: string;
}

export interface CaseFan {
  id: string;
  rotor: THREE.BufferGeometry;
  /** Nabe und Blasrichtung (Welt) */
  at: V3;
  axis: V3;
  radius: number;
  /** Drehzahl in rad/s, negativ = gegenläufig */
  speed: number;
  /** Keine Blätter, die verwischen könnten: dreht sich nur (Magnetscheibe einer Diskette) */
  bare?: boolean;
}

/** Teil, das ruckweise auf einer Strecke hin- und herfährt, solange `machine` läuft (Schreibkopf) */
export interface CaseMover {
  machine: string;
  geo: THREE.BufferGeometry;
  /** Ruhelage und Weg bis zum anderen Ende (Welt) */
  at: V3;
  way: V3;
}

/** Leuchtring, der sich in blanken Flächen spiegelt */
export interface CaseRing {
  at: V3;
  axis: V3;
  radius: number;
  width: number;
  lamp: number;
}

export interface Spot {
  x: number;
  z: number;
}

/** Zwei Stellen (Karte), zwischen denen sich der Roboter am Seil bewegt */
export interface Anchor {
  id: string;
  /** Wohin es hinauf geht, für Knopf und Auftrag: „Grafikkarte“, „zur Grafikkarte“ */
  name: string;
  to: string;
  a: Spot;
  b: Spot;
  /** Seil und Fahrweg (Welt), beide von a nach b */
  rope: readonly V3[];
  ride: readonly V3[];
}

/** Bauteil, das nach der Reinigung wieder läuft. Bonus und Dauerertrag stehen unter `id` in balance.ts. */
export interface Machine {
  id: string;
  /** Auslöser: Staubregion, ganzer Bereich oder mit Druckluft freigepustetes Ziel */
  by: { region: number } | { zone: number } | { air: string };
  /** Lüfter, die dann anlaufen */
  fans: readonly string[];
  /** Schleier der Kulisse, der dann verschwindet */
  veil?: number;
  /** Schaltet die Beleuchtung ein */
  rgb?: boolean;
  /** Pustet die verstopften Durchfahrten frei */
  gates?: boolean;
  /** Windstärke 0..1, die dazukommt */
  wind?: number;
  /** Beim Anlaufen fegt ein Luftstoß dieses Rechteck von +x nach −x leer (Karte) */
  sweep?: Rect;
  /** Auftrag vorher und Meldung danach */
  goal: string;
  done: string;
  /** Ort für den Wegweiser (Karte) */
  at: Spot;
}

/** Teil der Kulisse, das nur Druckluft sauber bekommt */
export interface AirTarget {
  id: string;
  name: string;
  /** Mitte (Welt) */
  at: V3;
  /** Von hier aus trifft man es (Karte) */
  from: Spot;
  reach: number;
  veil: number;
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
  contacts: readonly Contact[];
  fans: readonly CaseFan[];
  movers?: readonly CaseMover[];
  loop?: CaseLoop;
  rings: readonly CaseRing[];
  /** Farbpaare der Leuchtengruppen (linear, mit Helligkeit) */
  lamps: readonly { a: THREE.Color; b: THREE.Color }[];
  room: Room;
  wind: readonly WindSource[];
  spots: readonly PowerSpot[];
  /** Erstes von 14 Leuchtsegmenten der Anzeige */
  display: number;
  /** Dauerhaft an: [Slot, Leistung] */
  always: readonly (readonly [number, number])[];
  /** Staubige Luft für die Lichtschächte */
  air: THREE.Box3;
  /** Innenraum: Hier liegt der Schleier dick, außen wischt gelegentlich jemand drüber */
  inner: THREE.Box3;
  /** Höhe der Werkbank unter dem PC (Oberseite der Matte) */
  bench: number;
  /** Blickrichtung zu Spielbeginn */
  yaw: number;
  /** Was die Aufträge und der Ausbau in diesem PC sagen: erster Auftrag, wofür Druckluft, wofür der Haken */
  words: { first: string; air: string; hook: string };
  /** Halbe Kantenlänge der Schattenkarte im Spiel und in der Totale; Tiefe zum Licht hin und dahinter */
  shadow: { play: number; wide: number; ahead: number; behind: number };
  /** Totale: Blickpunkt, Ausschnitt in cm, Richtung */
  overview: { at: V3; w: number; h: number; yaw: number; pitch: number; swing: number };
  /** Glasscheiben, die nur von außen zu sehen sind: Mitte, Breite (x), Höhe (y). `flat` = liegt, Höhe läuft dann in z; `turned` = Breite läuft in z */
  panes: readonly { at: V3; w: number; h: number; flat?: boolean; turned?: boolean }[];
  start: { x: number; z: number; yaw: number };
  dock: { x: number; z: number; yaw: number; jar: { x: number; y: number; z: number; r: number; h: number } };
  anchors: readonly Anchor[];
  machines: readonly Machine[];
  targets: readonly AirTarget[];
  /** Verstopfte Durchfahrten (Karte) */
  gates: readonly Spot[];
  /** Taste, die den Roboter kurz beschleunigt, sobald `machine` läuft: Ort (Karte), Radius, Leuchte und erstes von 14 Leuchtsegmenten */
  turbo?: Spot & { r: number; machine: string; lamp: number; display: number };
  /**
   * Wo Ereignisse zuschlagen können (Karte). Ein Leck tropft aus der Höhe `y` über dem Boden der Ebene, sobald in Rohr `run`
   * Wasser steht (Index in `loop.sections`)
   */
  trouble: {
    short: readonly (Spot & { name: string })[]; heat: readonly (Spot & { name: string })[]; fall: readonly Spot[];
    leak?: readonly (Spot & { name: string; y: number; run: number })[];
  };
  treasures: readonly Treasure[];
  /** x, z, Radius; `stuck` = klemmt fest, bis ein Luftstoß sie löst */
  bunnies: readonly { x: number; z: number; r: number; stuck?: boolean; y?: number }[];
  seed: number;
}
