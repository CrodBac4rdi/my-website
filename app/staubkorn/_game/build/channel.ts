import * as THREE from 'three';
import type { Rect } from '../world/heightfield';

/** Gefräster Kanal unter einer Acrylplatte: Karte und Höhen für den Shader (render/surface.ts, Art „acryl“) */
export interface Channel {
  /** R = Abstand zum Kanalrand (cm, innen positiv), G = Weg des Wassers (cm), B = Gravur, A = Seitenversatz zur Kanalmitte (cm) */
  map: THREE.DataTexture;
  /** min.xy, 1/Größe.zw */
  rect: THREE.Vector4;
  /** y von Kanalgrund, Kanaldecke und Oberseite; w = Abschnitt des Kreislaufs */
  cut: THREE.Vector4;
  /** Kühlrippen: min.xy, max.zw */
  fins: THREE.Vector4;
  length: number;
}

/**
 * Kanal entlang `path` (x, z, halbe Breite) auswerten. Halbe Genauigkeit reicht: Der Weg soll überall glatt laufen,
 * damit die Schlieren nicht in Stufen ziehen.
 */
export function channelMap(rect: Rect, path: readonly (readonly [number, number, number])[], width: number, o: {
  cut: readonly [plate: number, water: number, top: number]; section: number; fins: Rect; engrave: (g: CanvasRenderingContext2D) => void;
}): Channel {
  const W = rect.x1 - rect.x0, D = rect.z1 - rect.z0, w = width, h = Math.round((width * D) / W);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.setTransform(w / W, 0, 0, h / D, (-rect.x0 * w) / W, (-rect.z0 * h) / D);
  g.fillStyle = g.strokeStyle = '#fff';
  o.engrave(g);
  const ink = g.getImageData(0, 0, w, h).data;
  // Strecken: Anfang, Richtung, Länge, Breite und deren Zuwachs, Weg bis hierher
  let from = 0;
  const legs = path.slice(1).map(([bx, bz, br], i) => {
    const [ax, az, ar] = path[i], L = Math.hypot(bx - ax, bz - az), leg = [ax, az, (bx - ax) / L, (bz - az) / L, L, ar, (br - ar) / L, from];
    from += L;
    return leg;
  });
  const half = THREE.DataUtils.toHalfFloat, data = new Uint16Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    const z = rect.z0 + ((j + 0.5) / h) * D;
    for (let i = 0; i < w; i++) {
      const x = rect.x0 + ((i + 0.5) / w) * W, k = (j * w + i) * 4;
      // In den Ecken gehen Weg und Versatz der beiden Strecken weich ineinander über, sonst risse das Muster dort
      let best = -9, s = 0, off = 0, sum = 0;
      for (const [ax, az, dx, dz, L, r, dr, s0] of legs) {
        const px = x - ax, pz = z - az, t = px * dx + pz * dz, on = Math.min(L, Math.max(0, t)), d = r + dr * on - Math.hypot(px - dx * on, pz - dz * on);
        best = Math.max(best, d);
        const weight = Math.exp(Math.max(-3, d) * 9);
        s += weight * (s0 + on);
        off += weight * (pz * dx - px * dz);
        sum += weight;
      }
      data[k] = half(best);
      data[k + 1] = half(s / sum);
      data[k + 2] = half(ink[k + 3] / 255);
      data[k + 3] = half(off / sum);
    }
  }
  canvas.width = canvas.height = 0;
  const map = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return { map, rect: new THREE.Vector4(rect.x0, rect.z0, 1 / W, 1 / D), cut: new THREE.Vector4(...o.cut, o.section), fins: new THREE.Vector4(o.fins.x0, o.fins.z0, o.fins.x1, o.fins.z1), length: from };
}
