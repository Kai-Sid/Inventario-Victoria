import { divRound, formatDecimal, parseDecimal } from "./decimal.js";

/** 1 sol = 1_000_000 micro-soles. Permite costos por gramo o mililitro sin perder céntimos. */
export const MICRO = 1_000_000n;

export function parseMoney(input: string): bigint {
  return parseDecimal(input, 4) * 100n;
}

export function formatMoney(micro: bigint): string {
  const negative = micro < 0n;
  const absolute = negative ? -micro : micro;
  const cents = (absolute + 5_000n) / 10_000n;
  const body = `${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`;
  return negative ? `-${body}` : body;
}

export function formatUnitPrice(micro: bigint): string {
  const negative = micro < 0n;
  const absolute = negative ? -micro : micro;
  const units = (absolute + 50n) / 100n;
  const body = formatDecimal(units, 4);
  return negative ? `-${body}` : body;
}

export function extendCost(quantityScaled: bigint, unitCostMicro: bigint, scale: bigint): bigint {
  return divRound(quantityScaled * unitCostMicro, scale);
}
