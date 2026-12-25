import { BALANCE, UPGRADES, type UpgradeId } from '../config/balance';

export type Levels = Record<UpgradeId, number>;

export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];

/** Vorschlag, was sich als Nächstes lohnt: Reihenfolge der ersten Käufe */
const ADVICE: readonly UpgradeId[] = ['suction', 'tank', 'suction', 'hook', 'helper', 'air', 'speed', 'suction', 'tank', 'dog', 'helper'];

/** Geld, Tank und Ausbaustufen samt den Werten, die daraus folgen */
export class Economy {
  /** im Depot */
  bank = 0;
  /** im Tank, noch nicht im Depot */
  tank = 0;
  /** insgesamt eingenommen, auch schon Ausgegebenes */
  earned = 0;
  readonly level: Levels = { suction: 0, tank: 0, speed: 0, air: 0, hook: 0, helper: 0, dog: 0 };
  /** Davon kommt so viel aus der Werkstatt und wurde hier nicht gekauft */
  readonly base: Levels = { suction: 0, tank: 0, speed: 0, air: 0, hook: 0, helper: 0, dog: 0 };

  get radius() {
    return UPGRADES.suction.radius[this.level.suction];
  }

  get power() {
    return UPGRADES.suction.power[this.level.suction];
  }

  get capacity() {
    return UPGRADES.tank.capacity[this.level.tank];
  }

  get speed() {
    return BALANCE.robot.speed * UPGRADES.speed.factor[this.level.speed];
  }

  get full() {
    return this.tank >= this.capacity;
  }

  /** Schon einmal etwas in diesem PC gekauft? */
  get bought() {
    return UPGRADE_IDS.some((id) => this.level[id] > this.base[id]);
  }

  /** Was der günstigste nächste Schritt kostet */
  get cheapest() {
    return Math.min(...UPGRADE_IDS.map((id) => this.price(id) ?? Infinity));
  }

  price(id: UpgradeId): number | null {
    return UPGRADES[id].price[this.level[id]] ?? null;
  }

  canBuy(id: UpgradeId) {
    const p = this.price(id);
    return p !== null && this.bank >= p;
  }

  /** Alles, was gerade bezahlbar ist, das Sinnvollste zuerst */
  get offer(): UpgradeId | null {
    const seen: Partial<Record<UpgradeId, number>> = {};
    for (const id of ADVICE) {
      seen[id] = (seen[id] ?? 0) + 1;
      if (this.level[id] < seen[id]!) return this.canBuy(id) ? id : null;
    }
    return UPGRADE_IDS.filter((id) => this.canBuy(id)).sort((a, b) => this.price(a)! - this.price(b)!)[0] ?? null;
  }

  buy(id: UpgradeId) {
    if (!this.canBuy(id)) return false;
    this.bank -= this.price(id)!;
    this.level[id]++;
    return true;
  }

  /** Direkt aufs Konto (Bonus, Dauerertrag) */
  earn(mg: number) {
    this.bank += mg;
    this.earned += mg;
  }
}
