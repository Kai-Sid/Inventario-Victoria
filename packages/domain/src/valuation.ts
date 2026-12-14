import { divRound } from "./decimal.js";
import { DomainError } from "./errors.js";
import { extendCost } from "./money.js";
import { QTY_SCALE } from "./units.js";

/** Costo promedio ponderado. El costo está en micro-soles por unidad base. */
export function weightedAverageCost(
  onHand: bigint,
  currentCost: bigint,
  incoming: bigint,
  incomingCost: bigint,
): bigint {
  if (incoming < 0n || onHand < 0n) {
    throw new DomainError("NEGATIVE_QUANTITY", "No se puede valorizar una cantidad negativa.");
  }
  const total = onHand + incoming;
  if (total === 0n) return 0n;
  if (onHand === 0n) return incomingCost;
  return divRound(onHand * currentCost + incoming * incomingCost, total);
}

export function inventoryValueMicro(onHand: bigint, unitCostMicro: bigint): bigint {
  return extendCost(onHand, unitCostMicro, QTY_SCALE);
}
