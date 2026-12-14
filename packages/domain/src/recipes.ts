import { divRound } from "./decimal.js";
import { DomainError } from "./errors.js";
import { QTY_SCALE } from "./units.js";
import type { BaseUnitCode } from "./units.js";

export interface RecipeComponent {
  ingredientId: string;
  quantity: bigint;
  baseUnit: BaseUnitCode;
}

/**
 * cantidad requerida = cantidad de referencia × (porciones solicitadas / porciones de referencia)
 * Las porciones y las cantidades usan milésimas. El redondeo es half-up.
 */
export function scaleQuantity(
  referenceQuantity: bigint,
  referencePortions: bigint,
  requestedPortions: bigint,
): bigint {
  if (referencePortions <= 0n) {
    throw new DomainError(
      "INVALID_YIELD",
      "El rendimiento de referencia debe ser mayor que cero.",
    );
  }
  if (requestedPortions <= 0n) {
    throw new DomainError("INVALID_PORTIONS", "Las porciones deben ser mayores que cero.");
  }
  if (referenceQuantity < 0n) {
    throw new DomainError("NEGATIVE_QUANTITY", "La cantidad de la receta no puede ser negativa.");
  }
  return divRound(referenceQuantity * requestedPortions, referencePortions);
}

export function scaleRecipe(
  lines: RecipeComponent[],
  referencePortions: bigint,
  requestedPortions: bigint,
): RecipeComponent[] {
  return lines.map((line) => ({
    ...line,
    quantity: scaleQuantity(line.quantity, referencePortions, requestedPortions),
  }));
}

export function aggregateRequirements(groups: RecipeComponent[][]): RecipeComponent[] {
  const totals = new Map<string, RecipeComponent>();
  for (const group of groups) {
    for (const line of group) {
      const current = totals.get(line.ingredientId);
      if (!current) {
        totals.set(line.ingredientId, { ...line });
        continue;
      }
      if (current.baseUnit !== line.baseUnit) {
        throw new DomainError(
          "UNIT_MISMATCH",
          "Un mismo insumo no puede sumarse en dimensiones distintas.",
        );
      }
      current.quantity += line.quantity;
    }
  }
  return [...totals.values()].sort((left, right) =>
    left.ingredientId.localeCompare(right.ingredientId),
  );
}

export function portionsToScaled(portions: bigint): bigint {
  return portions * QTY_SCALE;
}
