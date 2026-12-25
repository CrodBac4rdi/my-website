import * as THREE from 'three';
import { v3 } from '../../build/kit';
import { CHAMBER_RUN, WaterMesh } from '../../build/waterMesh';
import type { CaseLoop } from '../caseTypes';
import { INKS } from './chart';
import { BOARD, CPU, RAD, TERMINAL, TOWER, VEIL } from './plan';

/*
 * Der Wasserkreislauf. Reihenfolge: Pumpe → Prozessor → Grafikkarte → Radiator → Pumpe.
 * Jedes Rohr gehört zu dem Bauteil, aus dem es kommt: Läuft das, schießt das Wasser hinein.
 */

export interface Run {
  /** Eckpunkte; gebogen wird mit `bend` */
  points: readonly (readonly [number, number, number])[];
  bend: number;
}

/** Außen- und Innenradius der Hartrohre */
export const PIPE = { outer: 0.7, inner: 0.52 } as const;
/** So hoch steht das Rohr über seinem Anschluss, bevor es sichtbar wird (Überwurfmutter) */
export const NUT = 0.95;

const T = TOWER, X = RAD.port.x, [low, high] = RAD.port.y;
const cpuIn = CPU.x + CPU.port, cpuOut = CPU.x - CPU.port, gpuIn = TERMINAL.x - TERMINAL.port, gpuOut = TERMINAL.x + TERMINAL.port;

export const RUNS: readonly Run[] = [
  { bend: 1.7, points: [[T.x - T.block, T.port, T.z], [cpuIn, T.port, T.z], [cpuIn, T.port, CPU.z], [cpuIn, CPU.top, CPU.z]] },
  { bend: 1.4, points: [[cpuOut, CPU.top, CPU.z], [cpuOut, 5.4, CPU.z], [gpuIn, 5.4, TERMINAL.z], [gpuIn, TERMINAL.top, TERMINAL.z]] },
  { bend: 1.5, points: [[gpuOut, TERMINAL.top, TERMINAL.z], [gpuOut, high, TERMINAL.z], [X, high, TERMINAL.z], [X, high, RAD.z1]] },
  { bend: 1.5, points: [[X, low, RAD.z1], [X, low, T.z], [T.x + T.r, low, T.z]] },
];

/** Mittellinie mit runden Biegungen, gleichmäßig genug für Rohre */
export function centreline(run: Run, perBend = 9): THREE.Vector3[] {
  const p = run.points.map((q) => v3(...q)), out = [p[0].clone()];
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1].clone().sub(p[i]), b = p[i + 1].clone().sub(p[i]);
    const r = Math.min(run.bend, a.length() * (i === 1 ? 0.96 : 0.5), b.length() * (i === p.length - 2 ? 0.96 : 0.5));
    a.normalize();
    b.normalize();
    // rechter Winkel: Viertelkreis um den inneren Punkt
    const c = p[i].clone().addScaledVector(a, r).addScaledVector(b, r);
    for (let k = 0; k <= perBend; k++) {
      const t = (k / perBend) * (Math.PI / 2);
      out.push(c.clone().addScaledVector(b, -r * Math.cos(t)).addScaledVector(a, -r * Math.sin(t)));
    }
  }
  out.push(p[p.length - 1].clone());
  return out;
}

/** Alle Verschraubungen: Ort und Richtung, in die das Rohr herausläuft */
export function ends() {
  return RUNS.flatMap(({ points: p }, section) => {
    const n = p.length - 1, dir = (a: number, b: number) => v3(...p[b]).sub(v3(...p[a])).normalize();
    return [{ section, end: 0, at: v3(...p[0]), axis: dir(0, 1) }, { section, end: 1, at: v3(...p[n]), axis: dir(n, n - 1) }];
  });
}

/** So lange (cm) ist das Wasser im Radiator verschwunden */
const RADIATOR_RUN = 9;

/** Rohre, Kühlkammer und Ausgleichsbehälter samt Wasserwegen. `channel` = Weg durch die Grafikkarte */
export function buildLoop(channel: number, fine: boolean): CaseLoop {
  const m = new WaterMesh(), T = TOWER, C = CPU, round = fine ? 72 : 40;
  m.cup({ x: T.x, z: T.z, y0: T.base + 0.06, y1: T.head + 0.1, outer: T.r, inner: T.r - 0.22, ceil: T.head + 0.1, rod: 0.34, section: 0, pool: true, lid: false, veil: VEIL.tower, seg: round });
  m.cup({ x: C.x, z: C.z, y0: 1.0, y1: C.top, outer: 2.32, inner: 2.08, ceil: C.top - 0.2, rod: 0, section: 1, pool: false, lid: true, veil: VEIL.cpu, seg: round });
  const from = [0, CHAMBER_RUN, channel, RADIATOR_RUN], machine = ['pump', 'cpu', 'gpu', 'rad'];
  const sections = RUNS.map((run, section) => {
    const path = m.pipe(centreline(run), { section, from: from[section], ...PIPE, seg: fine ? 28 : 16 });
    return { machine: machine[section], length: path[path.length - 1].s, path };
  });
  return {
    geo: m.build(), sections, pool: [T.head - 0.75, T.head - 1.9], done: 'Der Kreislauf ist geschlossen',
    ground: { x: BOARD.x + BOARD.w + 0.1, left: new THREE.Color(0x141c2b), right: new THREE.Color(INKS.paper) },
  };
}
