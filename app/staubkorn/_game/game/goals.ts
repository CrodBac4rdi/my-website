import type { Spot } from '../cases/caseTypes';
import { BALANCE, UPGRADES, type UpgradeId } from '../config/balance';
import { clamp01 } from '../core/math';
import type { Play } from './play';

export interface Goal {
  id: string;
  text: string;
  /** Wohin der Wegweiser zeigt (Karte) */
  at: Spot | null;
  /** 0..1 */
  progress: number | null;
  /** Führt ins Ausbau-Menü */
  shop?: boolean;
}

const NAMES: Partial<Record<UpgradeId, string>> = { hook: 'den Greifhaken', air: 'die Druckluft' };

/** Immer genau ein Auftrag: das, was als Nächstes am meisten bringt. */
export function nextGoal(p: Play): Goal | null {
  const { eco, machines, ropes, robot, content } = p, { dust } = p.stage;
  if (p.finished) return null;
  const dock = { x: content.dock.x, z: content.dock.z };
  const bought = Object.values(eco.level).some((l) => l > 0), first = UPGRADES.tank.price[0];
  if (eco.full) return { id: 'depot', text: 'Tank voll. Bring den Staub zum Depot', at: dock, progress: null };
  if (!bought) {
    if (eco.bank >= first) return { id: 'kaufen', text: 'Kauf dein erstes Upgrade', at: null, progress: null, shop: true };
    if (eco.bank + eco.tank >= first) return { id: 'depot', text: 'Bring den Staub zum Depot', at: dock, progress: null };
    return { id: 'saugen', text: 'Saug den Staub vom Boden', at: null, progress: clamp01((eco.bank + eco.tank) / first) };
  }
  /** Erst sparen, dann kaufen */
  const need = (id: UpgradeId, why: string): Goal => {
    const price = eco.price(id) ?? 0;
    return eco.bank >= price
      ? { id: `kauf-${id}`, text: `Kauf ${NAMES[id]} ${why}`, at: null, progress: null, shop: true }
      : { id: `spar-${id}`, text: `Spar auf ${NAMES[id]} ${why}`, at: null, progress: clamp01((eco.bank + eco.tank) / price) };
  };
  /** Liegt die Stelle in einem anderen Gebiet, geht es erst zum Seil */
  const go = (id: string, text: string, at: Spot, progress: number | null): Goal => {
    const hop = ropes.toward(p.nav.areaAt(robot.pos.x, robot.pos.z), p.nav.areaAt(at.x, at.z), true);
    if (!hop) return { id, text, at, progress };
    if (hop.up && !eco.level.hook) return need('hook', `für den Weg zur ${hop.anchor.name}`);
    return { id: `${id}-seil`, text: hop.up ? `Mit dem Haken hinauf zur ${hop.anchor.name}` : 'Mit dem Seil wieder hinunter', at: hop.up ? hop.anchor.a : hop.anchor.b, progress: null };
  };
  for (const m of machines.list) {
    if (machines.on.has(m.id)) continue;
    if ('air' in m.by && !eco.level.air) return need('air', 'für die Pumpe');
    return go(m.id, m.goal, m.at, 'air' in m.by ? null : machines.progress(m));
  }
  let best = -1, zone = null as (typeof content.zones)[number] | null;
  for (const z of content.zones) {
    const c = dust.zoneCleaned(z.id);
    if (!p.zones.has(z.id) && c > best) {
      best = c;
      zone = z;
    }
  }
  if (!zone) return null;
  const at = p.dirtiest(zone.id);
  return go(`rest-${zone.id}`, `${zone.name} zu Ende putzen`, at ?? { x: robot.pos.x, z: robot.pos.z }, clamp01(best / BALANCE.zoneDoneAt));
}
