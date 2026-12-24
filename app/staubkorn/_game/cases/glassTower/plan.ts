import type { Rect } from '../../world/heightfield';
import type { Level } from '../../world/levels';

/**
 * Bauplan des Glas-Towers. 1 Einheit = 1 cm, +x zur Gehäusefront, +y nach oben, +z zur Glasscheibe.
 * Gespielt wird auf zwei Etagen: dem Blech über dem Netzteil und der Rückplatte der Grafikkarte.
 */
export const FLOOR: Level = {
  id: 'boden', rect: { x0: -20, z0: -8, x1: 18, z1: 10.4 }, y: 0, z: 0,
  room: { x0: -19.6, x1: 17.8, z0: -7.7, z1: 16, y1: 11.2 },
};
export const CARD: Level = {
  id: 'karte', rect: { x0: -20, z0: 11, x1: 18, z1: 23.6 }, y: 17.6, z: -18.4,
  room: { x0: -19.6, x1: 17.6, z0: -7.4, z1: 16, y1: 34 },
};
export const MAP: Rect = { x0: -20, z0: -8, x1: 18, z1: 24 };

/** Was von der Rückwand bis knapp über die Grafikkarte reicht (Welt, bis z). Der Roboter passt nicht darunter, die Düse schon. */
export const OVERHANG = [
  { x0: -4.9, x1: -1.05, z: -3.95 }, // Speicherriegel
  { x0: -20, x1: -17.35, z: -4.6 }, // Anschlussblock
  { x0: -17.35, x1: -15, z: -5.35 }, // Spannungswandler
] as const;

/** Mainboard: linke obere Ecke und Oberfläche */
export const WALL = { x: -20.9, y: 32.7, z: -8.44, w: 24.4, d: 30.5 } as const;
export const FRONT_FANS = { x: 19.75, y: [6.2, 18.3, 30.4], z: 1, r: 5.52 } as const;
export const TOP_FANS = { x: [-13.9, -1.9, 10.1], y: 36.2, z: 0.9 } as const;
export const REAR_FAN = [-18.95, 29.6, 1.2] as const;
export const CARD_FANS = { x: [-14.7, -4.9, 4.9], y: 13.35, z: -0.6, r: 4.5 } as const;
export const PUMP = { x: -11, y: 25.2, z: -8.1 } as const;

/** Leuchtengruppen des Raumlichts */
export const LAMP = { front: 0, middle: 1, upper: 2, top: 3, card: 4, pump: 5, logo: 6 } as const;
/** Staubschleier der Kulisse, je Gruppe abwischbar */
export const VEIL = { wall: 0, pump: 1, ram: 2, vrm: 3, front: 4, card: 5, rad: 6, glass: 7 } as const;
/** Belegung von uPower */
export const SLOT = {
  hub: 1, standby: 6, post: 7, drive: 11, control: 12, audio: 13, dock: 14, display: 15, start: 29, reset: 30, card: 31, chip: 32,
} as const;
/** Staubregionen: Bauteile, die nach der Reinigung anlaufen */
export const REGION = { hub: 1, control: 2, drive: 3, strip: 4 } as const;
export const ZONE = { floor: 1, front: 2, drive: 3, card: 4 } as const;
/** Kabelkanal quer über den Boden, mit zwei Durchfahrten */
export const DUCT = { x: 8.3, w: 1.25, h: 0.72, gates: [[-1.6, 1.15], [5.0, 7.75]] } as const;
/** Ab hier zählt der Streifen vor den Frontlüftern */
export const STRIP_X = 14.6;
