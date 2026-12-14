import { DomainError } from "./errors.js";
import { divRound, formatDecimal, parseDecimal } from "./decimal.js";

export const QTY_SCALE = 1000n;

export type Dimension = "mass" | "volume" | "count";
export type BaseUnitCode = "g" | "ml" | "und";
export type UnitCode = "mg" | "g" | "kg" | "ml" | "L" | "und";

export interface UnitDefinition {
  code: UnitCode;
  name: string;
  plural: string;
  dimension: Dimension;
  base: BaseUnitCode;
  /** Unidades internas (milésimas de la unidad base) que equivalen a 1 de esta unidad. */
  scaledPerUnit: bigint;
}

export const UNITS: Record<UnitCode, UnitDefinition> = {
  mg: { code: "mg", name: "miligramo", plural: "miligramos", dimension: "mass", base: "g", scaledPerUnit: 1n },
  g: { code: "g", name: "gramo", plural: "gramos", dimension: "mass", base: "g", scaledPerUnit: 1000n },
  kg: { code: "kg", name: "kilogramo", plural: "kilogramos", dimension: "mass", base: "g", scaledPerUnit: 1_000_000n },
  ml: { code: "ml", name: "mililitro", plural: "mililitros", dimension: "volume", base: "ml", scaledPerUnit: 1000n },
  L: { code: "L", name: "litro", plural: "litros", dimension: "volume", base: "ml", scaledPerUnit: 1_000_000n },
  und: { code: "und", name: "unidad", plural: "unidades", dimension: "count", base: "und", scaledPerUnit: 1000n },
};

export const UNIT_LIST = Object.values(UNITS);

const DIMENSION_LABEL: Record<Dimension, string> = {
  mass: "masa (mg, g, kg)",
  volume: "volumen (ml, L)",
  count: "conteo (unidades)",
};

export function isUnitCode(value: string): value is UnitCode {
  return value in UNITS;
}

export function isBaseUnit(value: string): value is BaseUnitCode {
  return value === "g" || value === "ml" || value === "und";
}

export function assertCompatible(base: BaseUnitCode, unit: UnitCode): void {
  if (UNITS[base].dimension !== UNITS[unit].dimension) {
    throw new DomainError(
      "UNIT_MISMATCH",
      `No se puede usar ${UNITS[unit].plural} en un insumo medido en ${UNITS[base].plural}. Elige una unidad de ${DIMENSION_LABEL[UNITS[base].dimension]}.`,
    );
  }
}

export function parseQuantity(value: string, unit: UnitCode): bigint {
  const amount = parseDecimal(value, 3);
  if (amount < 0n) {
    throw new DomainError("NEGATIVE_QUANTITY", "La cantidad no puede ser negativa.");
  }
  const factor = UNITS[unit].scaledPerUnit;
  if ((amount * factor) % QTY_SCALE !== 0n) {
    throw new DomainError(
      "UNIT_PRECISION",
      "La cantidad excede la precisión permitida (3 decimales de la unidad base).",
    );
  }
  return (amount * factor) / QTY_SCALE;
}

export function formatQuantity(scaled: bigint, unit: UnitCode): string {
  const value = divRound(scaled * QTY_SCALE, UNITS[unit].scaledPerUnit);
  return formatDecimal(value, 3);
}

export function convenientUnit(base: BaseUnitCode): UnitCode {
  if (base === "g") return "kg";
  if (base === "ml") return "L";
  return "und";
}

export function unitsForBase(base: BaseUnitCode): UnitDefinition[] {
  return UNIT_LIST.filter((unit) => unit.base === base);
}
