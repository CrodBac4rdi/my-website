import type { Surface } from '../../build/meshBuilder';
import type { Rect } from '../../world/heightfield';
import type { Level } from '../../world/levels';

/**
 * Bauplan des Table-PCs: ein flacher Tisch aus Nussbaum, die Hardware liegt unter einer Glasplatte.
 * +x nach rechts, +z zum Betrachter, +y nach oben. Innen 50 × 39 cm und 12,4 cm hoch. Links die schwarze
 * Wanne mit Hauptplatine und Grafikkarte, rechts die weiße Fläche mit der Seekarte.
 */
export const MAP: Rect = { x0: -25, z0: -12.6, x1: 25, z1: 21 };
export const FLOOR: Level = {
  id: 'boden', rect: MAP, y: 0, z: 0,
  room: { x0: -24.3, x1: 24.4, z0: -12.2, z1: 29, y1: 11.7 },
};
/** Innenhöhe bis unter die Rahmen, darüber liegt das Glas */
export const TOP = 12.5;

/** Hauptplatine: linke hintere Ecke, Größe, Höhe der Oberfläche */
export const BOARD = { x: -24.6, z: -12.4, w: 24.4, d: 20.5, y: 0.1 } as const;
/** Kühlblock auf dem Prozessor: Mitte, halbe Kante; Anschlüsse links und rechts */
export const CPU = { x: -13.8, z: -4.4, half: 2.7, top: 2.5, port: 1.25 } as const;
/** Grafikkarte, liegt flach vor der Platine. `top` = Oberseite der Acrylplatte */
export const CARD = { x0: -24.9, x1: -1.1, z0: 9.6, z1: 19.7, top: 1.9 } as const;
/** Anschlussblock auf der Karte: Mitte, zwei Gewinde nebeneinander */
export const TERMINAL = { x: -13.8, z: 11.1, port: 1.25, top: 3.0 } as const;
/**
 * Wasserturm: Sockel bis `base`, Glaszylinder voll Wasser bis `head`, darauf der Pumpenkopf bis `top`.
 * Das Wasser kommt in Höhe `inlet` seitlich durchs Glas und verlässt den Kopf in Höhe `port`.
 */
export const TOWER = { x: 8.2, z: 2, half: 3.5, base: 0.8, r: 2.9, head: 6.7, block: 3.3, top: 9.2, inlet: 2.6, port: 7.95 } as const;
/** Radiator vor der Rückwand, davor drei Lüfter. Anschlüsse zeigen nach vorn; der untere liegt so tief, dass der Roboter gerade unter dem Rohr hindurchpasst */
export const RAD = { x0: -25, x1: 15, z0: -18, z1: -15.2, fans: [-17, -5, 7], fanZ: -13.95, port: { x: 14, y: [2.6, 5.5] } } as const;
export const PSU = { x0: 15.3, x1: 24.9, z0: -18, z1: -11.8, y1: 12.3 } as const;
/** Lüfter in der rechten Wand, bläst nach −x */
export const INTAKE = { x: 26.3, y: 6.2, z: -5.4, r: 5.52 } as const;
/** Bis hierhin reicht die Bahn vor dem Lüfter */
export const LANE_Z = 0.8;
export const HUB_AT = { x: 18.4, z: -7.4 } as const;
export const DOCK_AT = { x: 3.1, z: 19.2 } as const;
export const START = { x: 15.4, z: 14.4 } as const;
export const COMPASS = { x: 16.2, z: 11.6, r: 3.1 } as const;
/** Seil auf die Grafikkarte: unten, oben, Kranspitze */
export const ROPE = { a: { x: 0.55, z: 15.2 }, b: { x: -2.75, z: 15.2 }, tip: [-0.45, 3.6, 15.2] } as const;

/** Leuchtengruppen des Raumlichts */
export const LAMP = { rad1: 0, rad2: 1, rad3: 2, intake: 3, beacon: 4, ram: 5, logo: 6 } as const;
/** Staubschleier der Kulisse, je Gruppe abwischbar (7 = außen) */
export const VEIL = { case: 0, tower: 1, cpu: 2, card: 3, rad: 4, ram: 5, vrm: 6, out: 7 } as const;
/** Belegung von uPower */
export const SLOT = {
  hub: 1, standby: 6, dock: 7, post: 8, start: 12, reset: 13, ssd: 14, card: 15, chip: 16, pump: 17,
  /** 14 Leuchtsegmente */
  display: 18,
} as const;
/** Staubregionen: Bauteile, die nach der Reinigung anlaufen */
export const REGION = { pump: 1, hub: 2, cpu: 3, ssd: 4 } as const;
export const ZONE = { chart: 1, lane: 2, board: 3, card: 4 } as const;

/** Geöltes Nussbaumholz; `coat` dreht die Maserung um 90° */
export const WALNUT: Surface = { color: 0x7a5238, rough: 0.5, metal: 0, bump: 0.4, pattern: 'wood', dust: 1 };
export const WALNUT_ACROSS: Surface = { ...WALNUT, coat: 1 };
export const BRASS: Surface = { color: 0xd8ad5e, rough: 0.27, metal: 1, bump: 0.3, pattern: 'brushed', dust: 1 };
export const BRASS_CUT: Surface = { ...BRASS, color: 0xe6c078, rough: 0.18, bump: 0.2 };
/** Satiniertes Silber der Kühlkörper */
export const SILVER: Surface = { color: 0xc6cbd0, rough: 0.36, metal: 0.95, bump: 0.32, pattern: 'blasted', dust: 1 };
export const SILVER_CUT: Surface = { color: 0xe2e5e8, rough: 0.2, metal: 1, bump: 0.35, pattern: 'brushed', dust: 1 };
/** Vernickelte Kühlplatte */
export const NICKEL: Surface = { color: 0xcdcfd0, rough: 0.16, metal: 1, bump: 0.15, pattern: 'brushed', dust: 1 };
/** Schwarze Wanne unter Platine und Karte */
export const TRAY: Surface = { color: 0x1d2024, rough: 0.52, metal: 0.3, bump: 0.5, pattern: 'powder', dust: 1 };
export const WHITE: Surface = { color: 0xd9dad6, rough: 0.42, metal: 0, bump: 0.12, pattern: 'smooth', dust: 1 };
