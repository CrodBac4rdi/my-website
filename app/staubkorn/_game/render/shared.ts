import * as THREE from 'three';

export const POWER_SLOTS = 48;
export const GLOW_SLOTS = 6;
/** Obere Ebenen eines Cases (der Boden zählt nicht mit) */
export const LEVEL_SLOTS = 3;
/** Leuchtengruppen im Raumlicht (Lüfterringe, Lichtleisten …) */
export const LAMP_SLOTS = 7;
/** Leuchtringe, die sich in blanken Flächen spiegeln */
export const RING_SLOTS = 8;
/** Saugmünder, zu denen Flusen fliegen: 0 = Spieler, danach die Helfer */
export const SINK_SLOTS = 6;
/** Staubschleier der Kulisse, einzeln abwischbar */
export const VEIL_SLOTS = 8;
/** Abschnitte eines Wasserkreislaufs */
export const FLOW_SLOTS = 4;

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
    /** Karte in x/z: min.xy, 1/Größe.zw */
    uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uDustMax: { value: 0.3 },
    /** Vorher/Nachher-Wischer: links dieser x-Position gilt der Anfangszustand */
    uWipe: { value: -1000 },
    /** Obere Ebenen, höchste zuerst: ab z der Karte, Hub in y, Versatz in z, ab y der Welt */
    uLevel: { value: Array.from({ length: LEVEL_SLOTS }, () => new THREE.Vector4(1e6, 0, 0, 1e6)) },
    /** Raumlicht als kleines Volumen: Himmelsanteil und je Leuchtengruppe ein Kanal */
    uRoomA: { value: null as THREE.Texture | null },
    uRoomB: { value: null as THREE.Texture | null },
    uRoomMin: { value: new THREE.Vector3() },
    uRoomInv: { value: new THREE.Vector3(1, 1, 1) },
    /** 1 = Raumlicht gilt, 0 = freier Himmel. Auf der Werkbank blendet es beim Wechsel des PCs um */
    uRoomOn: { value: 1 },
    uLamp: { value: Array.from({ length: LAMP_SLOTS }, () => new THREE.Vector3()) },
    /** zweite Farbe jeder Gruppe, nur auf den Leuchtflächen selbst zu sehen */
    uLampB: { value: Array.from({ length: LAMP_SLOTS }, () => new THREE.Vector3()) },
    /** Leuchtringe: Mitte + Radius, Achse + Breite, Farbe. `uRings` = wie viele gerade zählen */
    uRing: { value: Array.from({ length: RING_SLOTS }, () => new THREE.Vector4(0, -100, 0, 1)) },
    uRingAx: { value: Array.from({ length: RING_SLOTS }, () => new THREE.Vector4(0, 1, 0, 0.2)) },
    uRingCol: { value: Array.from({ length: RING_SLOTS }, () => new THREE.Vector3()) },
    uRings: { value: 0 },
    /** Welt → Koordinaten des PCs. Im Spiel dasselbe, auf der Werkbank steht er versetzt und gedreht */
    uHome: { value: new THREE.Matrix4() },
    /** Innenraum des PCs: Darin liegt der Schleier dick, außen wischt gelegentlich jemand drüber */
    uInMin: { value: new THREE.Vector3(-1e3, -1e3, -1e3) },
    uInMax: { value: new THREE.Vector3(1e3, 1e3, 1e3) },
    /** Staub auf der Kulisse 0..1 */
    uVeil: { value: new Float32Array(VEIL_SLOTS).fill(1) },
    /** Wasserkreislauf je Abschnitt: wie weit es schon steht (cm), Länge, Staub auf den Rohren 0..1, zurückgelegter Weg der Schlieren */
    uFlow: { value: Array.from({ length: FLOW_SLOTS }, () => new THREE.Vector4(0, 1, 1, 0)) },
    /** Wasserstand im Ausgleichsbehälter (y) */
    uPool: { value: 0 },
    /** Luftstrom nach −x: Windschatten-Karte; Grundstrom, Böe, Weg der Böen, Weg der Luft */
    uWindMap: { value: null as THREE.Texture | null },
    uWind: { value: new THREE.Vector4() },
    /** Sichtbarer Himmel in 4 Höhen (0 / 0,3 / 0,8 / 1,6 cm) */
    uAo: { value: null as THREE.Texture | null },
    uFelt: { value: null as THREE.Texture | null },
    uFeltN: { value: null as THREE.Texture | null },
    uDetail: { value: null as THREE.Texture | null },
    uLabel: { value: null as THREE.Texture | null },
    /** Düse: Position (Karte) + Sog 0..1 */
    uNoz: { value: new THREE.Vector4(0, -100, 0, 0) },
    uNozR: { value: 0.3 },
    uSink: { value: Array.from({ length: SINK_SLOTS }, () => new THREE.Vector3(0, -100, 0)) },
    /** Richtung des letzten Druckluftstoßes (Karte) */
    uBlow: { value: new THREE.Vector2(0, -1) },
    /** Roboter: Position (Karte) + Radius, für den Kontaktschatten */
    uBot: { value: new THREE.Vector4(0, -100, 0, 0.5) },
    /** Guckloch durch Bauteile vor dem Roboter (Welt): xyz = Roboter, w = Öffnung 0..1; B = Düse */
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
    /** Sonnenlicht hinter Wasser, siehe render/tint.ts. Par: an, Pixel je cm, Tiefe des Lichtraums (cm), Unschärfe für einfache Abfragen */
    uWet: { value: null as THREE.Texture | null },
    uWetPar: { value: new THREE.Vector4(0, 60, 60, 1) },
    uEnv: { value: null as THREE.Texture | null },
    uEnvLod: { value: 5 },
    uEnvGain: { value: 1 },
  };
}

export type Shared = ReturnType<typeof createShared>;

/** Eigene Werte für ein paar Uniforms, der Rest bleibt gemeinsam: So stehen mehrere PCs mit eigenem Licht und Staub auf der Werkbank. */
export function branchShared(shared: Shared, own: readonly (keyof Shared)[]): Shared {
  const fresh = createShared();
  return { ...shared, ...Object.fromEntries(own.map((k) => [k, fresh[k]])) };
}

/** Gehört zum Studio, nicht zum einzelnen PC: Zeit, Licht, Umgebung und die gemeinsamen Muster */
const LASTING = new Set<string>(['uTime', 'uPx', 'uGrain', 'uDetail', 'uFelt', 'uFeltN', 'uKeyDir', 'uKeyCol', 'uKeyMap', 'uKeyMat', 'uKeyPar', 'uWet', 'uWetPar', 'uEnv', 'uEnvLod', 'uEnvGain']);

/** Alles, was ein PC eingetragen hat, zurück auf Anfang. Die Uniforms selbst bleiben dieselben Objekte. */
export function resetShared(shared: Shared) {
  const fresh = createShared();
  for (const key of Object.keys(fresh) as (keyof Shared)[]) if (!LASTING.has(key)) (shared[key] as { value: unknown }).value = fresh[key].value;
}
