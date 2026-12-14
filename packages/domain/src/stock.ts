import { divRound } from "./decimal.js";
import { DomainError } from "./errors.js";
import { weightedAverageCost } from "./valuation.js";

export interface StockSnapshot {
  onHand: bigint;
  reserved: bigint;
  unitCostMicro: bigint;
}

export function availableOf(stock: Pick<StockSnapshot, "onHand" | "reserved">): bigint {
  return stock.onHand - stock.reserved;
}

export function assertStockInvariant(stock: StockSnapshot): void {
  if (stock.onHand < 0n || stock.reserved < 0n || stock.reserved > stock.onHand) {
    throw new DomainError(
      "STOCK_NEGATIVE",
      "La operación dejaría el inventario en negativo o con más reservas que existencias.",
    );
  }
}

function assertPositive(quantity: bigint): void {
  if (quantity <= 0n) {
    throw new DomainError("INVALID_QUANTITY", "La cantidad del movimiento debe ser mayor que cero.");
  }
}

export function receiveStock(
  stock: StockSnapshot,
  quantity: bigint,
  unitCostMicro: bigint | null,
): StockSnapshot {
  assertPositive(quantity);
  if (unitCostMicro !== null && unitCostMicro < 0n) {
    throw new DomainError("INVALID_COST", "El costo no puede ser negativo.");
  }
  const nextCost =
    unitCostMicro === null
      ? stock.unitCostMicro
      : weightedAverageCost(stock.onHand, stock.unitCostMicro, quantity, unitCostMicro);
  const next = { ...stock, onHand: stock.onHand + quantity, unitCostMicro: nextCost };
  assertStockInvariant(next);
  return next;
}

/** Deshace una entrada valorizada sin alterar los movimientos históricos. */
export function unwindInboundStock(
  stock: StockSnapshot,
  quantity: bigint,
  inboundCost: bigint,
): StockSnapshot {
  assertPositive(quantity);
  if (quantity > availableOf(stock)) {
    throw new DomainError(
      "INSUFFICIENT_STOCK",
      "No se puede compensar la entrada porque ese stock ya no está disponible.",
    );
  }
  const remaining = stock.onHand - quantity;
  let unitCostMicro = 0n;
  if (remaining > 0n) {
    const numerator = stock.onHand * stock.unitCostMicro - quantity * inboundCost;
    unitCostMicro = numerator <= 0n ? 0n : divRound(numerator, remaining);
  }
  const next = { ...stock, onHand: remaining, unitCostMicro };
  assertStockInvariant(next);
  return next;
}

export function issueAvailableStock(stock: StockSnapshot, quantity: bigint): StockSnapshot {
  assertPositive(quantity);
  if (quantity > availableOf(stock)) {
    throw new DomainError(
      "INSUFFICIENT_STOCK",
      "No hay stock disponible suficiente. La cantidad reservada para eventos no se puede consumir por un movimiento manual.",
    );
  }
  const next = { ...stock, onHand: stock.onHand - quantity };
  assertStockInvariant(next);
  return next;
}

export function reserveStock(stock: StockSnapshot, quantity: bigint): StockSnapshot {
  assertPositive(quantity);
  if (quantity > availableOf(stock)) {
    throw new DomainError("INSUFFICIENT_STOCK", "No hay stock disponible para reservar esta cantidad.");
  }
  const next = { ...stock, reserved: stock.reserved + quantity };
  assertStockInvariant(next);
  return next;
}

export function releaseStock(stock: StockSnapshot, quantity: bigint): StockSnapshot {
  assertPositive(quantity);
  if (quantity > stock.reserved) {
    throw new DomainError("INVALID_RELEASE", "No se puede liberar más de lo reservado.");
  }
  const next = { ...stock, reserved: stock.reserved - quantity };
  assertStockInvariant(next);
  return next;
}

/**
 * Consume `actual` y libera la reserva de este evento.
 * El máximo consumible es el disponible más lo reservado por este mismo evento.
 */
export function consumeReservedStock(
  stock: StockSnapshot,
  reservedForThis: bigint,
  actual: bigint,
): StockSnapshot {
  if (actual < 0n || reservedForThis < 0n) {
    throw new DomainError("NEGATIVE_QUANTITY", "La cantidad no puede ser negativa.");
  }
  if (reservedForThis > stock.reserved) {
    throw new DomainError("INVALID_RELEASE", "La reserva del evento no coincide con el inventario.");
  }
  const maxConsumable = stock.onHand - (stock.reserved - reservedForThis);
  if (actual > maxConsumable) {
    throw new DomainError(
      "INSUFFICIENT_STOCK",
      "El consumo real dejaría el inventario en negativo o usaría stock reservado por otro evento.",
    );
  }
  const next = {
    ...stock,
    onHand: stock.onHand - actual,
    reserved: stock.reserved - reservedForThis,
  };
  assertStockInvariant(next);
  return next;
}
