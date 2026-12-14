import { DomainError } from "./errors.js";
import type { Asset, DispatchLine } from "./types.js";

export interface AssetBalance {
  totalRegistered: bigint;
  reserved: bigint;
  dispatchedOutstanding: bigint;
  inRepair: bigint;
  writtenOff: bigint;
}

/**
 * Disponible = total registrado − reservado − despachado pendiente de devolución
 * − en reparación − dado de baja.
 * El disponible no se persiste: cada lectura lo recalcula.
 */
export function availableOfAsset(balance: AssetBalance): bigint {
  const available =
    balance.totalRegistered -
    balance.reserved -
    balance.dispatchedOutstanding -
    balance.inRepair -
    balance.writtenOff;
  if (
    available < 0n ||
    balance.totalRegistered < 0n ||
    balance.reserved < 0n ||
    balance.dispatchedOutstanding < 0n ||
    balance.inRepair < 0n ||
    balance.writtenOff < 0n
  ) {
    throw new DomainError(
      "ASSET_BALANCE",
      "La operación dejaría el artículo con un saldo inconsistente.",
    );
  }
  return available;
}

export function pendingOfLine(
  line: Pick<DispatchLine, "quantity" | "returnedGood" | "returnedDamaged" | "lost">,
): bigint {
  if (line.returnedGood < 0n || line.returnedDamaged < 0n || line.lost < 0n || line.quantity < 0n) {
    throw new DomainError("RETURN_EXCEEDS", "Las cantidades conciliadas no pueden ser negativas.");
  }
  const reconciled = line.returnedGood + line.returnedDamaged + line.lost;
  if (reconciled > line.quantity) {
    throw new DomainError(
      "RETURN_EXCEEDS",
      "Las cantidades conciliadas superan lo despachado de ese artículo.",
    );
  }
  return line.quantity - reconciled;
}

export function balanceFromUnits(units: Asset["units"]): AssetBalance {
  const count = (status: Asset["units"][number]["status"]) =>
    BigInt(units.filter((unit) => unit.status === status).length);
  const reserved = count("reserved");
  const dispatchedOutstanding = count("dispatched");
  const inRepair = count("in_repair");
  const writtenOff = count("written_off");
  const available = count("available");
  return {
    totalRegistered: available + reserved + dispatchedOutstanding + inRepair + writtenOff,
    reserved,
    dispatchedOutstanding,
    inRepair,
    writtenOff,
  };
}

export function syncAssetBalance(asset: Asset): Asset {
  if (asset.controlMode === "individual") {
    const balance = balanceFromUnits(asset.units);
    const next = { ...asset, ...balance };
    availableOfAsset(next);
    return next;
  }
  availableOfAsset(asset);
  return asset;
}

export function parseCount(input: string, field: string): bigint {
  const text = input.trim();
  if (!/^\d{1,9}$/.test(text)) {
    throw new DomainError("INVALID_QUANTITY", `${field} debe ser un entero mayor o igual que cero, sin decimales.`);
  }
  return BigInt(text);
}

export function parsePositiveCount(input: string, field: string): bigint {
  const value = parseCount(input, field);
  if (value <= 0n) {
    throw new DomainError("INVALID_QUANTITY", `${field} debe ser mayor que cero.`);
  }
  return value;
}

export function parseSignedCount(input: string, field: string): bigint {
  const text = input.trim();
  if (!/^-?\d{1,9}$/.test(text)) {
    throw new DomainError("INVALID_QUANTITY", `${field} debe ser un entero, sin decimales.`);
  }
  return BigInt(text);
}

export function formatCount(value: bigint): string {
  return value.toString();
}
