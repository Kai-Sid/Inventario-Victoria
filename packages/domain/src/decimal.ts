import { DomainError } from "./errors.js";

const DECIMAL_INPUT = /^(\d{1,12})(?:\.(\d+))?$/;

export function parseDecimal(input: string, places: number): bigint {
  const normalized = input.trim().replace(",", ".");
  const match = DECIMAL_INPUT.exec(normalized);
  if (!match) {
    throw new DomainError(
      "INVALID_NUMBER",
      "Ingresa una cantidad válida, mayor o igual que cero, con punto o coma decimal.",
    );
  }
  const fraction = match[2] ?? "";
  if (fraction.length > places) {
    throw new DomainError(
      "TOO_MANY_DECIMALS",
      `Usa como máximo ${places} decimales.`,
    );
  }
  const scale = 10n ** BigInt(places);
  const whole = BigInt(match[1] ?? "0") * scale;
  const frac = BigInt((fraction || "0").padEnd(places, "0"));
  return whole + frac;
}

export function formatDecimal(value: bigint, places: number): string {
  const scale = 10n ** BigInt(places);
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / scale;
  const fraction = (absolute % scale).toString().padStart(places, "0").replace(/0+$/, "");
  const body = fraction.length > 0 ? `${whole}.${fraction}` : `${whole}`;
  return negative ? `-${body}` : body;
}

export function divRound(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) {
    throw new DomainError("DIVISION_BY_ZERO", "No se puede dividir entre cero.");
  }
  const negative = (numerator < 0n) !== (denominator < 0n);
  const left = numerator < 0n ? -numerator : numerator;
  const right = denominator < 0n ? -denominator : denominator;
  const quotient = (left + right / 2n) / right;
  return negative ? -quotient : quotient;
}
