/** Qualitätsstufen. Die Auflösung regelt sich im Spiel nach der gemessenen Bildrate. */
export type QualityName = 'low' | 'mid' | 'high' | 'ultra';

export interface Quality {
  name: QualityName;
  /** Gerätepixel zum Start und höchstens, wenn das Gerät Luft hat */
  pixelRatio: number;
  maxPixelRatio: number;
  msaa: number;
  shadowMap: number;
  shadowBlockers: number;
  shadowTaps: number;
  /** Staubfilz: Zahl der Schichten und Rasterweite in cm */
  shells: number;
  shellCell: number;
  /** Lange Fasern pro 100 cm² */
  strands: number;
  /** Abschnitte pro Faser: mehr = weichere Bögen */
  strandSegments: number;
  motes: number;
  dofTaps: number;
  /** Schritte für die Lichtschächte (0 = aus) */
  shaftSteps: number;
  boardTexture: number;
  labelTexture: number;
  feltTexture: number;
  clearcoat: boolean;
}

/** Bildtakt in ms: 60 Bilder pro Sekunde, auf schwächeren Handys gleichmäßig 30 */
export const FRAME = { fast: 1000 / 60, steady: 1000 / 30 };

export const QUALITY: Record<QualityName, Quality> = {
  low: {
    name: 'low', pixelRatio: 1.25, maxPixelRatio: 2, msaa: 4, shadowMap: 1024, shadowBlockers: 6, shadowTaps: 8,
    shells: 7, shellCell: 0.16, strands: 700, strandSegments: 8, motes: 260, dofTaps: 16, shaftSteps: 6,
    boardTexture: 2048, labelTexture: 1024, feltTexture: 512, clearcoat: false,
  },
  mid: {
    name: 'mid', pixelRatio: 1.6, maxPixelRatio: 2.4, msaa: 4, shadowMap: 1536, shadowBlockers: 8, shadowTaps: 12,
    shells: 10, shellCell: 0.12, strands: 1400, strandSegments: 10, motes: 450, dofTaps: 22, shaftSteps: 9,
    boardTexture: 3072, labelTexture: 1024, feltTexture: 1024, clearcoat: true,
  },
  high: {
    name: 'high', pixelRatio: 1.5, maxPixelRatio: 1.5, msaa: 4, shadowMap: 2048, shadowBlockers: 12, shadowTaps: 20,
    shells: 14, shellCell: 0.1, strands: 2700, strandSegments: 16, motes: 800, dofTaps: 43, shaftSteps: 14,
    boardTexture: 4096, labelTexture: 2048, feltTexture: 1024, clearcoat: true,
  },
  ultra: {
    name: 'ultra', pixelRatio: 2, maxPixelRatio: 2, msaa: 4, shadowMap: 3072, shadowBlockers: 16, shadowTaps: 28,
    shells: 18, shellCell: 0.09, strands: 3900, strandSegments: 18, motes: 1100, dofTaps: 43, shaftSteps: 18,
    boardTexture: 4096, labelTexture: 2048, feltTexture: 1024, clearcoat: true,
  },
};

export function isTouchDevice() {
  return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
}

/**
 * Safari verrät weder Chip noch Kernzahl, der Bildschirm aber das Alter: Ab 390 Punkten
 * Breite ist es mindestens ein iPhone 12, nur 414 ist älter (XR, 11, Plus-Modelle).
 */
function strongPhone() {
  const side = Math.min(screen.width, screen.height);
  if (/iPhone|iPad|Macintosh/.test(navigator.userAgent)) return side >= 390 && side !== 414;
  const { deviceMemory = 4, hardwareConcurrency = 4 } = navigator as Navigator & { deviceMemory?: number };
  return deviceMemory >= 6 && hardwareConcurrency >= 8;
}

/** Startstufe raten; die Auflösung regelt danach die Laufzeit-Automatik. `?q=` überschreibt. */
export function pickQuality(gpuName: string): Quality {
  const forced = new URLSearchParams(window.location.search).get('q');
  if (forced && forced in QUALITY) return QUALITY[forced as QualityName];
  const gpu = gpuName.toLowerCase();
  if (isTouchDevice()) return strongPhone() ? QUALITY.mid : QUALITY.low;
  if (/swiftshader|llvmpipe|software/.test(gpu)) return QUALITY.low;
  if (/intel|uhd|iris|radeon\(tm\) graphics|vega/.test(gpu)) return QUALITY.mid;
  return QUALITY.high;
}
