import type { Surface } from './meshBuilder';

/** Materialpalette aller Bauteile. Farben sRGB, Metalle nach Messwerten. */
export const S = {
  icBlack: { color: 0x1f2022, rough: 0.56, metal: 0, bump: 0.5, pattern: 'grain' },
  icDark: { color: 0x17181a, rough: 0.48, metal: 0, bump: 0.35, pattern: 'grain' },
  tin: { color: 0xc6c8ca, rough: 0.34, metal: 1, bump: 0.25, pattern: 'scratched' },
  solder: { color: 0xc9cbce, rough: 0.27, metal: 1, bump: 0.35, pattern: 'smooth' },
  gold: { color: 0xe3b04c, rough: 0.27, metal: 1, bump: 0.25, pattern: 'scratched' },
  copper: { color: 0xd08a5c, rough: 0.35, metal: 1, bump: 0.3, pattern: 'scratched' },
  steel: { color: 0xb9bcbf, rough: 0.3, metal: 1, bump: 0.3, pattern: 'scratched' },
  aluCan: { color: 0xcfd2d5, rough: 0.27, metal: 1, bump: 0.25, pattern: 'brushed' },
  zinc: { color: 0xa9adb0, rough: 0.42, metal: 1, bump: 0.4, pattern: 'scratched' },
  resistor: { color: 0x131416, rough: 0.34, metal: 0, bump: 0.15, pattern: 'smooth' },
  ceramicTan: { color: 0xa88b67, rough: 0.46, metal: 0, bump: 0.2, pattern: 'blasted' },
  ceramicBrown: { color: 0x83654a, rough: 0.44, metal: 0, bump: 0.2, pattern: 'blasted' },
  ceramicGrey: { color: 0x9c958a, rough: 0.46, metal: 0, bump: 0.2, pattern: 'blasted' },
  ceramicWhite: { color: 0xe4e2da, rough: 0.5, metal: 0, bump: 0.2, pattern: 'blasted' },
  ferrite: { color: 0x3b3c3e, rough: 0.72, metal: 0.1, bump: 0.75, pattern: 'blasted' },
  tantal: { color: 0xd39a2b, rough: 0.42, metal: 0, bump: 0.35, pattern: 'grain' },
  plasticBlack: { color: 0x18191b, rough: 0.5, metal: 0, bump: 0.55, pattern: 'grain' },
  plasticGrey: { color: 0x54575b, rough: 0.52, metal: 0, bump: 0.5, pattern: 'grain' },
  plasticWhite: { color: 0xe6e3da, rough: 0.46, metal: 0, bump: 0.45, pattern: 'grain' },
  plasticBlue: { color: 0x1d4fa3, rough: 0.46, metal: 0, bump: 0.45, pattern: 'grain' },
  anodBlack: { color: 0x2b2d31, rough: 0.44, metal: 0.8, bump: 0.35, pattern: 'blasted' },
  anodGrey: { color: 0x6d7278, rough: 0.4, metal: 0.95, bump: 0.45, pattern: 'brushed' },
  aluCut: { color: 0xd3d6d9, rough: 0.2, metal: 1, bump: 0.45, pattern: 'brushed' },
  fanBlack: { color: 0x202226, rough: 0.42, metal: 0, bump: 0.3, pattern: 'smooth' },
  rubber: { color: 0x141415, rough: 0.86, metal: 0, bump: 0.75, pattern: 'rubber' },
  fr4: { color: 0x9d9a5c, rough: 0.72, metal: 0, bump: 0.8, pattern: 'grain' },
  tray: { color: 0x2a2c2f, rough: 0.55, metal: 0.25, bump: 0.6, pattern: 'powder' },
  sticker: { color: 0xeceae4, rough: 0.55, metal: 0, bump: 0.1, pattern: 'smooth' },
  diffuser: { color: 0xdfe3e6, rough: 0.5, metal: 0, bump: 0.15, pattern: 'smooth' },
  ledWhite: { color: 0xe9e2c4, rough: 0.35, metal: 0, bump: 0.1, pattern: 'smooth' },
  sleeveBlack: { color: 0x1d1e20, rough: 0.78, metal: 0, bump: 0.9, pattern: 'braid' },
  sleeveGrey: { color: 0x6a6e73, rough: 0.74, metal: 0, bump: 0.9, pattern: 'braid' },
} satisfies Record<string, Surface>;

export const wire = (color: number): Surface => ({ color, rough: 0.4, metal: 0, bump: 0.2, pattern: 'smooth' });

/** RGB-Leuchte: Farbe und Helligkeit kommen aus der Leuchtengruppe des Raums, ausgeschaltet milchiger Kunststoff */
export const rgb = (group: number, gain = 1): Surface => ({ color: 0xc9ccd0, rough: 0.42, metal: 0, bump: 0.1, pattern: 'smooth', glow: 64 + group, glowGain: gain, dust: 1 });

/** Leuchtfläche: `slot` = Index in uPower */
export const glow = (color: number, slot: number, gain = 1): Surface => ({ color, rough: 0.4, metal: 0, bump: 0.1, pattern: 'smooth', glow: slot, glowGain: gain, dust: 1 });

/** Leuchtsegment einer Ziffernanzeige: ohne Strom dunkelrot statt leuchtend rot */
export const segment = (slot: number): Surface => ({ ...glow(0x6e2014, slot, 14), rough: 0.3 });
