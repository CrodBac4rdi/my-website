import * as THREE from 'three';

export const POWER_SLOTS = 48;
export const GLOW_SLOTS = 6;

/**
 * Uniforms, die sich alle Shader teilen (per Referenz). Ein Wert ändern
 * → Bauteile, Staubfilz, Fasern und Partikel reagieren gleichzeitig.
 */
export function createShared() {
  return {
    uTime: { value: 0 },
    /** Welt-Größe eines Pixels in 1 cm Abstand (für Fasern und Partikel) */
    uPx: { value: 0.001 },
    /** 1 = keine Kantenglättung: dünne Fasern lösen sich dann in Rauschen auf statt in Deckung */
    uGrain: { value: 0 },
    /** Staubkarte: R Masse, G plattgedrückt, B Anfangszustand, A Höhe der Oberfläche / 2,55 cm */
    uDust: { value: null as THREE.Texture | null },
    /** Bereich in x/z: min.xy, 1/Größe.zw */
    uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uDustMax: { value: 0.3 },
    /** Staubwall außerhalb des Spielfelds, 1 = liegt, 0 = im Finale weggeblasen */
    uOuter: { value: 1 },
    /** Vorher/Nachher-Wischer: links dieser x-Position gilt der Anfangszustand */
    uWipe: { value: -1000 },
    /** Welt → Bereich (für senkrechte Bereiche in späteren Cases) */
    uZone: { value: new THREE.Matrix4() },
    /** Sichtbarer Himmel in 4 Höhen (0 / 0,3 / 0,8 / 1,6 cm) */
    uAo: { value: null as THREE.Texture | null },
    uFelt: { value: null as THREE.Texture | null },
    uFeltN: { value: null as THREE.Texture | null },
    uDetail: { value: null as THREE.Texture | null },
    uLabel: { value: null as THREE.Texture | null },
    /** Düse: Position (Bereich) + Sog 0..1 */
    uNoz: { value: new THREE.Vector4(0, -100, 0, 0) },
    uNozR: { value: 0.3 },
    /** Roboter: Position (Bereich) + Radius, für den Kontaktschatten */
    uBot: { value: new THREE.Vector4(0, -100, 0, 0.5) },
    /** Guckloch durch Bauteile vor dem Roboter: xyz = Roboter, w = Öffnung 0..1; B = Düse */
    uPeekA: { value: new THREE.Vector4(0, -100, 0, 0) },
    uPeekB: { value: new THREE.Vector3(0, -100, 0) },
    /** Leistung der Leuchtelemente */
    uPower: { value: new Float32Array(POWER_SLOTS) },
    uGlowPos: { value: Array.from({ length: GLOW_SLOTS }, () => new THREE.Vector4(0, -100, 0, 1)) },
    uGlowCol: { value: Array.from({ length: GLOW_SLOTS }, () => new THREE.Vector3()) },
    // Hauptlicht für die eigenen Shader (Filz, Fasern, Partikel)
    uKeyDir: { value: new THREE.Vector3(0, 1, 0) },
    uKeyCol: { value: new THREE.Vector3(1, 1, 1) },
    uKeyMap: { value: null as THREE.Texture | null },
    uKeyMat: { value: new THREE.Matrix4() },
    /** Schattenkarte: Texelgröße, Bias, Halbschatten-Faktor, frei */
    uKeyPar: { value: new THREE.Vector4(1 / 2048, 0.001, 1, 0) },
    uEnv: { value: null as THREE.Texture | null },
    uEnvLod: { value: 5 },
    uEnvGain: { value: 1 },
  };
}

export type Shared = ReturnType<typeof createShared>;
