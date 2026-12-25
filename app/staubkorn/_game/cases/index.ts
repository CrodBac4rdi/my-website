import type { LabelAtlas } from '../build/labelAtlas';
import type { Quality } from '../config/quality';
import type { CaseContent } from './caseTypes';
import { buildGlassTower } from './glassTower';
import { type Place, towerDecor } from './workshop';

/** Ein PC auf der Werkbank. `build` baut ihn komplett, im Spiel ist immer nur einer davon geladen. */
export interface CaseInfo {
  id: string;
  name: string;
  /** Worum es geht, eine Zeile */
  hint: string;
  place: Place;
  /** Abweichender Blick auf der Werkbank (rad, Faktor auf den Abstand) */
  view?: { yaw?: number; pitch?: number; zoom?: number };
  build: (q: Quality, maxAnisotropy: number, extraLabels: (labels: LabelAtlas) => void) => CaseContent;
}

/** Von links nach rechts */
export const CASES: readonly CaseInfo[] = [
  {
    id: 'glas-tower',
    name: 'Glas-Tower',
    hint: 'RGB, große Grafikkarte und starker Luftstrom',
    place: { x: 0, mat: { x: 2, z: 4.5, w: 72, d: 47 }, decor: towerDecor },
    build: buildGlassTower,
  },
];

export const caseInfo = (id: string | null) => CASES.find((c) => c.id === id) ?? null;
