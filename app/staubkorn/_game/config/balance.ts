/**
 * Alle Balancing-Werte an einer Stelle.
 * Einheiten: Länge in cm, Zeit in s, Staub in „mg" (Spielwährung, keine echte Masse).
 */
export const BALANCE = {
  robot: {
    /** Höchstgeschwindigkeit in cm/s ohne Ausbau */
    speed: 4.6,
    accel: 22,
    turnRate: 9,
    radius: 0.46,
    /** Bis zu dieser Kantenhöhe rollt der Roboter einfach drüber. */
    stepHeight: 0.13,
    /** Steigung, die er noch schafft (Höhe pro Strecke). */
    maxSlope: 0.95,
    /** So weit schiebt ihn voller Gegenwind (cm/s) */
    windPush: 1.5,
  },
  suction: {
    /** Radius des Saugflecks in cm ohne Ausbau */
    radius: 0.4,
    /** Reichweite des Arms ab Robotermitte */
    reach: 1.85,
    /** Bis zu dieser Höhe über den Rädern kommt die Düse */
    reachUp: 1.45,
    /** Anlaufzeit der Turbine */
    spinUp: 0.18,
  },
  dust: {
    /** Dicke einer vollen Schicht in cm */
    maxThickness: 0.3,
    /** Ertrag pro cm² bei voller Schicht */
    mgPerCm2: 6,
    /** Räder drücken den Staub platt (0 = gar nicht, 1 = ganz) */
    wheelPress: 0.85,
  },
  bunny: {
    /** Ertrag einer Wollmaus pro cm Radius */
    mgPerRadius: 42,
    pullRadius: 2.1,
    pull: 34,
    /** Wie stark der Luftstrom Wollmäuse vor sich hertreibt */
    wind: 16,
    /** So lange dauert es, bis eine mittlere Wollmaus eingesaugt ist */
    eatTime: 0.85,
    /** Frisch hereingewehte: alle so viele Sekunden, Ertrag gegenüber alten, Lebenszeit */
    freshEvery: [9, 16],
    freshFactor: 2.2,
    freshLife: 16,
  },
  tank: {
    /** Saugkraft, wenn der Tank voll ist */
    fullPenalty: 0.12,
    /** Entleeren an der Station dauert höchstens so lange (s) */
    unloadTime: 1.5,
    unloadMin: 160,
  },
  parts: {
    /** Ab diesem Reinigungsgrad läuft ein Bauteil wieder an */
    reviveAt: 0.82,
    /** Ganze Bereiche (Grafikkarte) laufen schon früher an */
    zoneAt: 0.6,
  },
  /** Ab hier gilt ein Bereich als sauber, den Rest erledigt eine Druckwelle. */
  zoneDoneAt: 0.93,
  zoneBonus: 220,
  finaleBonus: 1500,
  /** Dauerertrag bei geschlossenem Spiel: Anteil vor und nach dem Abschluss. Eine Nacht soll einen Schub geben, nicht den ganzen Ausbau. */
  offline: { hours: 8, open: 0.06, finished: 0.12 },
  finishedFactor: 1.6,
  helper: {
    radius: 0.27,
    power: 2.1,
    tank: 70,
    speed: 2.5,
    /** größte Wollmaus, die sie schaffen */
    maxBunny: 0.36,
  },
  find: { gain: 180, dogGain: 260 },
  /** Turbotaste im Bürotower: Dauer und Pause (s), Faktoren auf Tempo und Saugkraft */
  turbo: { time: 9, pause: 24, speed: 1.45, power: 1.7 },
  event: {
    /** Pause zwischen zwei Ereignissen (s) */
    every: [70, 105],
    /** So lange nach Ablauf der Uhr erholt sich der PC von selbst, ohne Belohnung (s) */
    giveUp: 75,
    short: { time: 26, gain: 260, patch: 1.05 },
    heat: { time: 34, gain: 300, patch: 1.7 },
    /** Lawine: Vorwarnung, Dauer des doppelten Ertrags, Radius */
    fall: { warn: 4, time: 34, gain: 200, r: 3.1 },
    /** Leck: Wasser in cm³, das in `pour` Sekunden ausläuft; `sip` = so gierig schlürft die Düse */
    leak: { time: 36, gain: 320, r: 2.0, water: 2.4, pour: 9, sip: 1.5 },
  },
} as const;

/** Laufende Teile je Case: Bonus beim Anlaufen, danach Dauerertrag in mg pro Sekunde */
export const MACHINES: Record<string, Record<string, { gain: number; rate: number }>> = {
  'buero-tower': {
    cpu: { gain: 130, rate: 0.3 },
    hdd: { gain: 220, rate: 0.4 },
    panel: { gain: 180, rate: 0.35 },
    front: { gain: 280, rate: 0.5 },
    floppy: { gain: 360, rate: 0.6 },
    psu: { gain: 340, rate: 0.6 },
  },
  'glas-tower': {
    hub: { gain: 130, rate: 0.3 },
    control: { gain: 220, rate: 0.4 },
    strip: { gain: 280, rate: 0.5 },
    drive: { gain: 180, rate: 0.35 },
    card: { gain: 360, rate: 0.6 },
    pump: { gain: 340, rate: 0.6 },
  },
  'table-pc': {
    pump: { gain: 130, rate: 0.3 },
    hub: { gain: 220, rate: 0.4 },
    cpu: { gain: 260, rate: 0.5 },
    ssd: { gain: 180, rate: 0.35 },
    gpu: { gain: 360, rate: 0.6 },
    rad: { gain: 340, rate: 0.6 },
  },
};

/** Bonus für mit Druckluft freigepustete Teile, je Case */
export const AIRED: Record<string, Record<string, number>> = {
  'buero-tower': { psu: 80, ram: 110, cards: 130, front: 120, cd: 120 },
  'glas-tower': { pump: 80, ram: 110, vrm: 110, front: 130, gpu: 130 },
  'table-pc': { rad: 80, ram: 120, vrm: 120 },
};

/** Bonus, wenn das Wasser zum ersten Mal ganz herum ist */
export const LOOPS: Record<string, number> = { 'table-pc': 320 };

/**
 * Ausbau. `price[n]` kostet der Schritt auf Stufe n + 1; Wertelisten beginnen bei Stufe 0.
 */
export const UPGRADES = {
  suction: { price: [150, 430, 900, 1900, 3800], radius: [0.4, 0.46, 0.53, 0.6, 0.68, 0.76], power: [3.2, 4, 5, 6.3, 8, 10] },
  tank: { price: [150, 400, 850, 1800], capacity: [260, 420, 680, 1100, 1800] },
  speed: { price: [240, 620, 1500], factor: [1, 1.18, 1.38, 1.6] },
  air: { price: [320, 980, 2400], reach: [0, 3.4, 4.3, 5.4], cooldown: [1, 7, 5.5, 4] },
  hook: { price: [650] },
  helper: { price: [700, 1100, 1900, 3400] },
  dog: { price: [900] },
} as const;

export type UpgradeId = keyof typeof UPGRADES;

/** Werkstatt: Fertige PCs füllen das Staubglas, davon kauft man Vorteile, die in jedem PC gelten. */
export const WORKSHOP = {
  /** So viel mehr zahlt ein fertiger PC ein, solange das Spiel offen ist (gegenüber `offline.finished`) */
  live: 2,
  /** `price[n]` kostet der Schritt auf Stufe n + 1 */
  perks: {
    yield: { price: [900, 2200, 4800, 9500, 18000] },
    motor: { price: [1500, 6000] },
    pot: { price: [1200, 4500] },
    crew: { price: [2600, 9000] },
    nose: { price: [3200] },
    night: { price: [2000, 5200, 12000] },
  },
  /** Mehr Ertrag je Stufe */
  yield: 0.1,
  /** Mehr Ertrag fertiger PCs je Stufe, offen wie geschlossen */
  night: 0.35,
} as const;

export type PerkId = keyof typeof WORKSHOP.perks;
