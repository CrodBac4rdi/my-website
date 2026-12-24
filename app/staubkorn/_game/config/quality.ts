/** Qualitätsstufen. Ziel: 60 fps am PC, 30 fps am iPhone. */
export type QualityName = 'low' | 'mid' | 'high' | 'ultra';

export interface Quality {
  name: QualityName;
  /** Obergrenze für die Gerätepixel */
  maxPixelRatio: number;
  msaa: number;
  shadowMap: number;
  shadowBlockers: number;
  shadowTaps: number;
  /** Staubfilz: Zahl der Schichten und Rasterweite in cm */
  shells: number;
  shellCell: number;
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
  /** Zielbildrate für die automatische Auflösung */
  targetFps: number;
}

export const QUALITY: Record<QualityName, Quality> = {
  low: {
    name: 'low', maxPixelRatio: 1.25, msaa: 4, shadowMap: 1024, shadowBlockers: 6, shadowTaps: 8,
    shells: 7, shellCell: 0.16, strands: 1450, strandSegments: 8, motes: 260, dofTaps: 16, shaftSteps: 6,
    boardTexture: 2048, labelTexture: 1024, feltTexture: 512, clearcoat: false, targetFps: 30,
  },
  mid: {
    name: 'mid', maxPixelRatio: 1.6, msaa: 4, shadowMap: 1536, shadowBlockers: 8, shadowTaps: 12,
    shells: 10, shellCell: 0.12, strands: 2900, strandSegments: 10, motes: 450, dofTaps: 22, shaftSteps: 9,
    boardTexture: 3072, labelTexture: 1024, feltTexture: 1024, clearcoat: true, targetFps: 30,
  },
  high: {
    name: 'high', maxPixelRatio: 1.5, msaa: 4, shadowMap: 2048, shadowBlockers: 12, shadowTaps: 20,
    shells: 14, shellCell: 0.1, strands: 5600, strandSegments: 16, motes: 800, dofTaps: 43, shaftSteps: 14,
    boardTexture: 4096, labelTexture: 2048, feltTexture: 1024, clearcoat: true, targetFps: 60,
  },
  ultra: {
    name: 'ultra', maxPixelRatio: 2, msaa: 4, shadowMap: 3072, shadowBlockers: 16, shadowTaps: 28,
    shells: 18, shellCell: 0.09, strands: 8000, strandSegments: 18, motes: 1100, dofTaps: 43, shaftSteps: 18,
    boardTexture: 4096, labelTexture: 2048, feltTexture: 1024, clearcoat: true, targetFps: 60,
  },
};

export function isTouchDevice() {
  return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
}

/** Startstufe raten; die Auflösung regelt danach die Laufzeit-Automatik. `?q=` überschreibt. */
export function pickQuality(gpuName: string): Quality {
  const forced = new URLSearchParams(window.location.search).get('q');
  if (forced && forced in QUALITY) return QUALITY[forced as QualityName];
  const gpu = gpuName.toLowerCase();
  if (isTouchDevice()) {
    const strong = Math.min(screen.width, screen.height) >= 390 && (navigator.hardwareConcurrency ?? 4) >= 6;
    return strong ? QUALITY.mid : QUALITY.low;
  }
  if (/swiftshader|llvmpipe|software/.test(gpu)) return QUALITY.low;
  if (/intel|uhd|iris|radeon\(tm\) graphics|vega/.test(gpu)) return QUALITY.mid;
  return QUALITY.high;
}
