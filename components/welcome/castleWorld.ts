// Prozedurale „endlose Burg“: Holzsteg durch eine Leere, Plattformen auf vielen Ebenen
// (manche kopfüber), Treppen ins Nichts, riesige Säulen und Balken, überall einzeln
// stehende blaue Andon-Laternen. Alles statisch → wird einmal berechnet und als
// InstancedMesh gezeichnet. Das Muster ist periodisch (PERIOD), damit die Kamera
// nahtlos zurückspringen kann und der Flug endlos wirkt.

export const MODULE_LEN = 12;
const MODULES_PER_PERIOD = 5;
export const PERIOD = MODULE_LEN * MODULES_PER_PERIOD; // 60
// Kamera bleibt in diesem Korridor, die Architektur beginnt außerhalb davon.
export const FLY_BOUNDS = { x: 4.2, yMin: 1.4, yMax: 6 };

export type Vec3 = [number, number, number];
export type Part = { p: Vec3; s: Vec3; r?: Vec3; light?: number };
export type Lamp = { p: Vec3; inverted: boolean };

export type CastleWorld = {
  wood: Part[];
  paper: Part[];
  lampBodies: Part[];
  lamps: Lamp[];
};

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pattern(density: number): CastleWorld {
  const rnd = mulberry32(17);
  const range = (a: number, b: number) => a + rnd() * (b - a);
  const wood: Part[] = [];
  const paper: Part[] = [];
  const lampBodies: Part[] = [];
  const lamps: Lamp[] = [];

  const addLamp = (x: number, y: number, z: number, inverted = false) => {
    const dir = inverted ? -1 : 1;
    // Andon: Holzsockel, Papierkörper, Deckel
    wood.push({ p: [x, y + dir * 0.05, z], s: [0.56, 0.1, 0.56] });
    lampBodies.push({ p: [x, y + dir * 0.6, z], s: [0.42, 0.9, 0.42] });
    wood.push({ p: [x, y + dir * 1.1, z], s: [0.52, 0.06, 0.52] });
    lamps.push({ p: [x, y + dir * 0.6, z], inverted });
  };

  for (let m = 0; m < MODULES_PER_PERIOD; m++) {
    const z0 = -m * MODULE_LEN;

    // Steg: Planken quer, zwei Seitenbalken, Pfosten
    for (let i = 0; i < 20; i++) {
      wood.push({ p: [0, -0.06, z0 - i * 0.6 - 0.3], s: [3.2, 0.12, 0.54] });
    }
    for (const side of [-1, 1]) {
      wood.push({ p: [side * 1.68, 0.62, z0 - MODULE_LEN / 2], s: [0.1, 0.1, MODULE_LEN] });
      for (let i = 0; i < 4; i++) wood.push({ p: [side * 1.68, 0.3, z0 - i * 3 - 0.5], s: [0.12, 0.62, 0.12] });
    }
    addLamp(m % 2 ? 1.15 : -1.15, 0, z0 - 6);

    // Plattformen („Räume“) zu beiden Seiten, auf vielen Höhen
    const perSide = Math.round(2 * density + rnd() * density);
    for (const side of [-1, 1]) {
      for (let k = 0; k < perSide; k++) {
        const w = range(4, 8);
        const d = range(4, 7);
        const x = side * range(7.5, 22);
        const y = range(-11, 13);
        const z = z0 - range(0, MODULE_LEN);
        const inverted = rnd() < 0.22; // kopfüber hängende Räume
        const dir = inverted ? -1 : 1;
        const roomH = 3.1;

        wood.push({ p: [x, y - dir * 0.18, z], s: [w, 0.36, d] }); // Boden
        // Pfeiler an den Ecken
        for (const cx of [-1, 1]) {
          for (const cz of [-1, 1]) {
            wood.push({ p: [x + cx * (w / 2 - 0.2), y + dir * (roomH / 2), z + cz * (d / 2 - 0.2)], s: [0.26, roomH, 0.26] });
          }
        }
        // Rückwand aus Fusuma (der Leere abgewandt)
        const panels = Math.max(2, Math.floor(d / 1.6));
        const wallX = x + side * (w / 2 - 0.15);
        for (let i = 0; i < panels; i++) {
          const pz = z - d / 2 + (i + 0.5) * (d / panels);
          paper.push({ p: [wallX, y + dir * (roomH / 2 - 0.05), pz], s: [0.08, roomH - 0.5, d / panels - 0.08] });
        }
        // Deckenbalken + manchmal ein Dach
        wood.push({ p: [x, y + dir * roomH, z], s: [w, 0.22, 0.3] });
        if (rnd() < 0.45) wood.push({ p: [x, y + dir * (roomH + 0.2), z], s: [w + 0.8, 0.18, d + 0.8] });

        // Laternen im Raum
        const lampCount = rnd() < 0.7 ? 1 : 2;
        for (let l = 0; l < lampCount; l++) {
          addLamp(x - side * range(0.6, w / 2 - 0.8), y, z + range(-d / 2 + 0.8, d / 2 - 0.8), inverted);
        }
      }
    }

    // Treppe, die frei im Raum hängt und ins Nichts führt
    {
      const side = m % 2 ? 1 : -1;
      const up = rnd() < 0.5 ? 1 : -1;
      const startY = range(-2, 3);
      const z = z0 - range(2, 10);
      for (let i = 0; i < 16; i++) {
        wood.push({ p: [side * (5.4 + i * 0.5), startY + up * i * 0.34, z], s: [0.5, 0.14, 1.4] });
      }
      // Wangen
      const len = Math.hypot(16 * 0.5, 16 * 0.34);
      const angle = Math.atan2(16 * 0.34, 16 * 0.5) * up * side;
      for (const off of [-0.72, 0.72]) {
        wood.push({
          p: [side * (5.4 + 8 * 0.5 - 0.25), startY + up * 8 * 0.34 - 0.1, z + off],
          s: [len, 0.16, 0.08],
          r: [0, 0, angle],
        });
      }
      if (rnd() < 0.6) addLamp(side * (5.4 + 15 * 0.5), startY + up * 15 * 0.34 + 0.07, z, up < 0 && rnd() < 0.5);
    }

    // Riesige Säulen, die oben und unten im Dunkel verschwinden
    for (let c = 0; c < 2; c++) {
      const side = c === 0 ? -1 : 1;
      wood.push({ p: [side * range(9, 26), 0, z0 - range(0, MODULE_LEN)], s: [0.9, 70, 0.9] });
    }
    // Querbalken über der Leere
    wood.push({ p: [0, range(8.5, 15), z0 - range(0, MODULE_LEN)], s: [70, 0.5, 0.55] });
    if (rnd() < 0.5) wood.push({ p: [0, range(-14, -6), z0 - range(0, MODULE_LEN)], s: [70, 0.5, 0.55] });
  }

  return { wood, paper, lampBodies, lamps };
}

// Ein Hauch Laternenlicht wird ins Holz „gebacken“ (statt echter Lichter):
// jede Instanz bekommt einen Helligkeitswert je nach Nähe zur nächsten Laterne.
function bakeLight(parts: Part[], lamps: Lamp[], radius: number) {
  const twoSigma2 = 2 * radius * radius;
  for (const part of parts) {
    let light = 0;
    for (const lamp of lamps) {
      const dx = part.p[0] - lamp.p[0];
      const dy = part.p[1] - lamp.p[1];
      const dz = part.p[2] - lamp.p[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < 64) light += Math.exp(-d2 / twoSigma2);
    }
    part.light = Math.min(1, light);
  }
}

const shiftZ = <T extends { p: Vec3 }>(items: T[], dz: number): T[] =>
  items.map((item) => ({ ...item, p: [item.p[0], item.p[1], item.p[2] + dz] as Vec3 }));

/**
 * Drei Perioden hintereinander (+PERIOD, 0, −PERIOD): Die Kamera fliegt von z=0 bis −PERIOD
 * und springt dann zurück. Davor liegt immer mindestens eine volle Periode, der Nebel
 * verschluckt alles, bevor die Welt endet.
 */
export function buildCastleWorld(density = 1): CastleWorld {
  const base = pattern(density);
  bakeLight(base.wood, base.lamps, 2.4);
  bakeLight(base.paper, base.lamps, 2.8);
  const world: CastleWorld = { wood: [], paper: [], lampBodies: [], lamps: [] };
  for (const offset of [PERIOD, 0, -PERIOD]) {
    world.wood.push(...shiftZ(base.wood, offset));
    world.paper.push(...shiftZ(base.paper, offset));
    world.lampBodies.push(...shiftZ(base.lampBodies, offset));
    world.lamps.push(...shiftZ(base.lamps, offset));
  }
  return world;
}
