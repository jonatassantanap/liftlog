import type { PlateInventory } from '../db/types';

export interface PlateResult {
  /** Plates for ONE side, heaviest first. */
  perSide: number[];
  /** Weight actually loaded (bar + 2 × perSide). */
  achieved: number;
  /** target − achieved (0 when exact). */
  remainder: number;
  belowBar: boolean;
}

/**
 * Greedy plate loading limited by inventory (pairs only). Greedy is optimal
 * for standard plate denominations; it never overshoots the target.
 */
export function calculatePlates(target: number, barWeight: number, inventory: PlateInventory[]): PlateResult {
  if (target <= barWeight) {
    return { perSide: [], achieved: barWeight, remainder: Math.max(0, target - barWeight), belowBar: target < barWeight };
  }
  let perSideRemaining = (target - barWeight) / 2;
  const plates = inventory
    .filter((p) => p.weight > 0 && p.count >= 2)
    .map((p) => ({ weight: p.weight, pairs: Math.floor(p.count / 2) }))
    .sort((a, b) => b.weight - a.weight);
  const perSide: number[] = [];
  for (const p of plates) {
    let n = 0;
    while (n < p.pairs && perSideRemaining + 1e-9 >= p.weight) {
      perSide.push(p.weight);
      perSideRemaining -= p.weight;
      n++;
    }
  }
  const achieved = Math.round((barWeight + 2 * perSide.reduce((a, b) => a + b, 0)) * 1000) / 1000;
  return { perSide, achieved, remainder: Math.round((target - achieved) * 1000) / 1000, belowBar: false };
}

/** Smallest jump the inventory allows (2 × lightest pair). */
export function smallestJump(inventory: PlateInventory[]): number {
  const w = inventory.filter((p) => p.count >= 2 && p.weight > 0).map((p) => p.weight);
  return w.length ? 2 * Math.min(...w) : 0;
}
