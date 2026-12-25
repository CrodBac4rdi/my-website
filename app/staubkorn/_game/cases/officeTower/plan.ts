import type { Surface } from '../../build/meshBuilder';
import type { Rect } from '../../world/heightfield';
import type { Level } from '../../world/levels';

/**
 * Bauplan des Bürotowers. Er liegt auf der Seite, die Haube ist ab: +x zur Blende, −x zur Rückwand,
 * −z zur früheren Oberseite, +z zum Betrachter, +y nach oben. Gespielt wird auf dem Seitenblech mit der
 * Hauptplatine und oben im offenen Diskettenlaufwerk.
 */
export const FLOOR: Level = {
  id: 'boden', rect: { x0: -20, z0: -9, x1: 20, z1: 14.2 }, y: 0, z: 0,
  room: { x0: -19.4, x1: 19.4, z0: -8.8, z1: 24, y1: 15 },
};
export const FLOPPY: Level = {
  id: 'floppy', rect: { x0: 4.4, z0: 15.2, x1: 19, z1: 25.4 }, y: 16.4, z: -36.8,
  room: { x0: -16, x1: 18.4, z0: -34, z1: 4, y1: 34 },
};
export const MAP: Rect = { x0: -20, z0: -9, x1: 20, z1: 25.4 };

/** Hauptplatine im Baby-AT-Format, Oberfläche bei `y` */
export const BOARD = { x0: -19.6, z0: -8.6, x1: 2.4, z1: 12.9, y: 0.1 } as const;
export const ISA = { x: -11.05, z: [7.84, 9.87, 11.9] } as const;
export const PCI = { x: -11.2, z: [1.34, 3.37, 5.4] } as const;
/** Speicher: vier Sockel, zwei bestückt */
export const SIMM = { x: -5.9, z: [-7.9, -6.9, -5.9, -4.9] } as const;
export const CPU = { x: -1, z: 2.2, w: 5.05, d: 5.5 } as const;
/** Steckkarten: Lage der Platine quer (z), Länge von der Rückwand, Unter- und Oberkante */
export const SOUND = { z: 9.87, x0: -19.55, x1: -5.4, y0: 1.32, y1: 9.7 } as const;
export const VIDEO = { z: 3.37, x0: -19.55, x1: -6.4, y0: 1.32, y1: 9.1 } as const;
/** Festplatte, liegt flach vor der Blende */
export const DISK = { x0: 5.3, z0: 3.1, x1: 20, z1: 13.3, top: 2.2 } as const;
/** Flachbandkabel als Rampe hinauf: Anfang am Boden, Mitte quer */
export const RAMP = { x0: 2.4, z: 9.2, w: 5.08 } as const;
/** Kante zwischen Platine und Frontbereich, mit zwei Durchlässen */
export const RAIL = { x: 3.4, w: 0.5, h: 0.8, gates: [[-7.7, -5.2], [0.1, 2.6]] } as const;
/** Platine der Frontblende: Anzeige, Leuchten, Turbotaste */
export const PANEL = { x: 11.0, z: -0.9, w: 6.6, d: 3.6, y: 0.1 } as const;
export const TURBO = { x: 13.2, z: -1.6 } as const;
/** Hier geht es los: zwischen Kabelrampe und Prozessor */
export const START = { x: 0.7, z: 5.85 } as const;
/** Frontlüfter, bläst nach −x */
export const FAN = { x: 18.9, y: 4.75, z: -1.2, r: 3.72 } as const;
export const SPEAKER = [19.7, 9.4, 8.3] as const;
export const PSU = { x0: -19.9, y0: 0.6, z0: -22.4, x1: -5.7, y1: 15.6, z1: -13.8 } as const;
export const CAGE = { x0: 1, y0: 0, z0: -22.4, x1: 19.6, y1: 14.9, z1: -9.2 } as const;
/** Ab hier zählt der Streifen vor dem Lüfter */
export const STRIP_X = 14.9;

/** Staubschleier der Kulisse, je Gruppe abwischbar (7 = außen) */
export const VEIL = { case: 0, cpu: 1, ram: 2, cards: 3, psu: 4, front: 5, drives: 6, out: 7 } as const;
/** Belegung von uPower */
export const SLOT = {
  /** Stromlampe der Platine und Dock sind immer an */
  standby: 1, dock: 2, cpu: 3, hdd: 4, turbo: 5, power: 6, disk: 7, floppy: 8,
  /** 14 Leuchtsegmente */
  display: 9,
  /** Zeilen auf dem Röhrenmonitor */
  crt: 24,
  /** 14 Leuchtsegmente der Taktanzeige */
  clock: 33,
} as const;
/** Staubregionen: Bauteile, die nach der Reinigung anlaufen */
export const REGION = { cpu: 1, hdd: 2, panel: 3, strip: 4 } as const;
export const ZONE = { board: 1, front: 2, disk: 3, floppy: 4 } as const;

/** Verzinktes Stahlblech, wie es damals innen überall zu sehen war */
export const SHEET: Surface = { color: 0xa3a7a4, rough: 0.44, metal: 0.86, bump: 0.42, pattern: 'scratched', dust: 1 };
export const SHEET_EDGE: Surface = { ...SHEET, color: 0xb9bcb8, rough: 0.36 };
/** Vergilbter Kunststoff der Blende */
export const BEIGE: Surface = { color: 0xd3c49c, rough: 0.5, metal: 0, bump: 0.4, pattern: 'grain', dust: 1 };
export const BEIGE_OLD: Surface = { ...BEIGE, color: 0xc7b585 };
