import type { LabelAtlas } from '../build/labelAtlas';
import type { Quality } from '../config/quality';
import type { CaseContent } from './caseTypes';
import { buildGlassTower } from './glassTower';
import { buildOfficeTower } from './officeTower';
import { officeDecor } from './officeTower/decor';
import { buildTablePc } from './tablePc';
import { tableDecor } from './tablePc/decor';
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
    id: 'buero-tower',
    name: 'Büro-Tower',
    hint: 'Flachbandkabel, Diskettenlaufwerk und wenig Platz',
    place: { x: -96, mat: { x: 1.4, z: 1.4, w: 66, d: 49 }, decor: officeDecor },
    build: buildOfficeTower,
  },
  {
    id: 'glas-tower',
    name: 'Glas-Tower',
    hint: 'RGB, große Grafikkarte und starker Luftstrom',
    place: { x: 0, mat: { x: 2, z: 4.5, w: 72, d: 47 }, decor: towerDecor },
    build: buildGlassTower,
  },
  {
    id: 'table-pc',
    name: 'Table-PC',
    hint: 'Weite Fläche unter Glas, Wasser in Hartrohren',
    place: { x: 104, mat: { x: 1, z: 4, w: 80, d: 58 }, decor: tableDecor },
    build: buildTablePc,
  },
];

export const caseInfo = (id: string | null) => CASES.find((c) => c.id === id) ?? null;
