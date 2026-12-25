import * as THREE from 'three';
import type { LightRig } from '../render/environment';
import type { Grade } from '../render/pipeline';

/** Licht der Werkstatt: tief stehende Sonne von rechts, dazu Fenster und eine warme Lampe. Alle PCs stehen im selben Licht. */
export const LIGHT: LightRig = {
  keyDir: new THREE.Vector3(0.7, 0.52, 0.5).normalize(),
  keyColor: new THREE.Color(1.0, 0.87, 0.7),
  keyIntensity: 9.2,
  keySoftness: 0.05,
  windowColor: new THREE.Color(0.86, 0.94, 1.0),
  windowPower: 13,
  lampColor: new THREE.Color(1.0, 0.62, 0.32),
  lampPower: 7,
  ambientTop: new THREE.Color(0.066, 0.094, 0.135),
  ambientSide: new THREE.Color(0.034, 0.047, 0.067),
  ambientFloor: new THREE.Color(0.022, 0.021, 0.02),
  envIntensity: 1,
};

/** Farbstimmung des Bildes, für alle PCs dieselbe */
export const GRADE: Grade = {
  exposure: 1.12,
  shadows: new THREE.Color(0.93, 0.98, 1.09),
  highlights: new THREE.Color(1.03, 1.0, 0.96),
  contrast: 1.16, saturation: 1.18, vignette: 0.75, bloom: 0.06, shafts: 0.0045,
};
