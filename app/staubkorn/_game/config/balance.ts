/**
 * Alle Balancing-Werte an einer Stelle.
 * Einheiten: Länge in cm, Zeit in s, Staub in „mg" (Spielwährung, keine echte Masse).
 */
export const BALANCE = {
  robot: {
    /** Höchstgeschwindigkeit in cm/s */
    speed: 4.6,
    accel: 22,
    turnRate: 9,
    radius: 0.46,
    /** Bis zu dieser Kantenhöhe rollt der Roboter einfach drüber. */
    stepHeight: 0.13,
    /** Steigung, die er noch schafft (Höhe pro Strecke). */
    maxSlope: 0.95,
  },
  suction: {
    /** Radius des Saugflecks in cm */
    radius: 0.4,
    /** Abtrag im Zentrum: Schichtdicke (0..1) pro Sekunde */
    power: 3.2,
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
  },
  tank: {
    capacity: 260,
    /** Saugkraft, wenn der Tank voll ist */
    fullPenalty: 0.12,
    /** Entleeren an der Station: mg pro Sekunde */
    unloadRate: 190,
  },
  parts: {
    /** Ab diesem Reinigungsgrad läuft ein Bauteil wieder an */
    reviveAt: 0.88,
    /** Bonus beim Wiederanlaufen */
    fanBonus: 120,
    ledBonus: 15,
  },
  /** Ab hier gilt ein Bereich als sauber (Rest zählt als Restschmutz). */
  areaDoneAt: 0.95,
} as const;
