import { portionsLabel, toDishDTO, type DishDTO } from "../dto.js";
import { parseDecimal } from "../decimal.js";
import { DomainError } from "../errors.js";
import { createId, nowIso } from "../ids.js";
import { assertPermission } from "../permissions.js";
import type { Repo } from "../repo.js";
import { aggregateRequirements, scaleQuantity } from "../recipes.js";
import type { Actor, Dish, DishLine } from "../types.js";
import { assertCompatible, formatQuantity, parseQuantity, type UnitCode } from "../units.js";
import {
  assertOperationId,
  claimFreshCode,
  commitOperation,
  loadIngredients,
  optionalText,
  replay,
  requiredText,
  writeAudit,
} from "./common.js";
import { formatMoney } from "../money.js";
import { inventoryValueMicro } from "../valuation.js";
import { QTY_SCALE } from "../units.js";
import { divRound } from "../decimal.js";

export interface DishLineInput {
  ingredientId: string;
  quantity: string;
  unitCode: UnitCode;
}

export interface DishInput {
  operationId: string;
  code: string;
  name: string;
  categoryId: string;
  description?: string | null;
  yieldLabel?: string | null;
  referencePortions: string;
  lines: DishLineInput[];
}

async function buildLines(repo: Repo, inputs: DishLineInput[]): Promise<DishLine[]> {
  if (inputs.length === 0) {
    throw new DomainError("EMPTY_RECIPE", "La receta necesita al menos un insumo.");
  }
  const seen = new Set<string>();
  const lines: DishLine[] = [];
  for (const input of inputs) {
    if (seen.has(input.ingredientId)) {
      throw new DomainError(
        "DUPLICATE_INGREDIENT",
        "Cada insumo debe aparecer una sola vez en la receta. Suma las cantidades en una línea.",
      );
    }
    seen.add(input.ingredientId);
    const ingredient = await repo.getIngredient(input.ingredientId);
    if (!ingredient || !ingredient.active) {
      throw new DomainError("INVALID_INGREDIENT", "La receta solo puede usar insumos activos.");
    }
    assertCompatible(ingredient.baseUnit, input.unitCode);
    const quantity = parseQuantity(input.quantity, input.unitCode);
    if (quantity <= 0n) {
      throw new DomainError("INVALID_QUANTITY", "La cantidad de cada insumo debe ser mayor que cero.");
    }
    lines.push({ ingredientId: ingredient.id, quantity, unitCode: input.unitCode });
  }
  return lines;
}

async function present(repo: Repo, dish: Dish): Promise<DishDTO> {
  const category = await repo.getCategory(dish.categoryId);
  const ingredients = await loadIngredients(
    repo,
    dish.lines.map((line) => line.ingredientId),
  );
  return toDishDTO(dish, category?.name ?? null, ingredients);
}

export async function listDishDTOs(repo: Repo): Promise<DishDTO[]> {
  const dishes = await repo.listDishes();
  const categories = await repo.listCategories();
  const names = new Map(categories.map((category) => [category.id, category.name]));
  const ingredients = await loadIngredients(
    repo,
    dishes.flatMap((dish) => dish.lines.map((line) => line.ingredientId)),
  );
  return dishes
    .sort((left, right) => left.name.localeCompare(right.name, "es"))
    .map((dish) => toDishDTO(dish, names.get(dish.categoryId) ?? null, ingredients));
}

export async function getDishDTO(repo: Repo, id: string): Promise<DishDTO> {
  const dish = await repo.getDish(id);
  if (!dish) throw new DomainError("NOT_FOUND", "No se encontró el plato.", 404);
  return present(repo, dish);
}

async function saveDish(repo: Repo, actor: Actor, dish: Dish, operationId: string, action: string): Promise<DishDTO> {
  await repo.saveDish(dish);
  const dto = await present(repo, dish);
  await commitOperation(repo, operationId, action, dish.id, actor, dto);
  await writeAudit(repo, actor, action, "dish", dish.id, operationId, `${action === "dish.create" ? "Creó" : "Actualizó"} el plato ${dish.name}.`);
  return dto;
}

export async function createDish(repo: Repo, actor: Actor, input: DishInput): Promise<DishDTO> {
  assertPermission(actor, "dish.write");
  const operationId = assertOperationId(input.operationId);
  const replayed = await replay<DishDTO>(repo, operationId, "dish.create");
  if (replayed) return replayed;
  const category = await repo.getCategory(input.categoryId);
  if (!category || category.kind !== "dish" || !category.active) {
    throw new DomainError("INVALID_CATEGORY", "Elige una categoría activa de platos.");
  }
  const portions = parseDecimal(input.referencePortions, 3);
  if (portions <= 0n) {
    throw new DomainError("INVALID_YIELD", "Las porciones de referencia deben ser mayores que cero.");
  }
  const id = createId();
  const now = nowIso();
  const dish: Dish = {
    id,
    code: await claimFreshCode(repo, "dish", input.code, id),
    name: requiredText(input.name, "nombre", 120),
    categoryId: category.id,
    description: optionalText(input.description, "descripción", 1000),
    yieldLabel: optionalText(input.yieldLabel, "rendimiento", 120),
    referencePortions: portions,
    lines: await buildLines(repo, input.lines),
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  return saveDish(repo, actor, dish, operationId, "dish.create");
}

export async function updateDish(
  repo: Repo,
  actor: Actor,
  dishId: string,
  input: DishInput & { active?: boolean },
): Promise<DishDTO> {
  assertPermission(actor, "dish.write");
  const operationId = assertOperationId(input.operationId);
  const replayed = await replay<DishDTO>(repo, operationId, "dish.update", dishId);
  if (replayed) return replayed;
  const current = await repo.getDish(dishId);
  if (!current) throw new DomainError("NOT_FOUND", "No se encontró el plato.", 404);
  const category = await repo.getCategory(input.categoryId);
  if (!category || category.kind !== "dish" || !category.active) {
    throw new DomainError("INVALID_CATEGORY", "Elige una categoría activa de platos.");
  }
  const portions = parseDecimal(input.referencePortions, 3);
  if (portions <= 0n) {
    throw new DomainError("INVALID_YIELD", "Las porciones de referencia deben ser mayores que cero.");
  }
  let code = current.code;
  if (normalizeDiff(input.code, current.code)) {
    await repo.releaseCode("dish", current.code, current.id);
    code = await claimFreshCode(repo, "dish", input.code, current.id);
  }
  const next: Dish = {
    ...current,
    code,
    name: requiredText(input.name, "nombre", 120),
    categoryId: category.id,
    description: optionalText(input.description, "descripción", 1000),
    yieldLabel: optionalText(input.yieldLabel, "rendimiento", 120),
    referencePortions: portions,
    lines: await buildLines(repo, input.lines),
    active: input.active ?? current.active,
    updatedAt: nowIso(),
  };
  return saveDish(repo, actor, next, operationId, "dish.update");
}

function normalizeDiff(next: string, current: string): boolean {
  return next.trim().toUpperCase() !== current;
}

export interface ScaledLineDTO {
  ingredientId: string;
  ingredientName: string;
  quantity: string;
  baseUnit: string;
  estimatedCost: string;
}

export async function previewDish(
  repo: Repo,
  dishId: string,
  portions: string,
): Promise<{ portions: string; lines: ScaledLineDTO[]; estimatedCost: string; costPerPortion: string }> {
  const dish = await repo.getDish(dishId);
  if (!dish) throw new DomainError("NOT_FOUND", "No se encontró el plato.", 404);
  const requested = parseDecimal(portions, 3);
  if (requested <= 0n) throw new DomainError("INVALID_PORTIONS", "Las porciones deben ser mayores que cero.");
  const ingredients = await loadIngredients(
    repo,
    dish.lines.map((line) => line.ingredientId),
  );
  let total = 0n;
  const lines = dish.lines.map((line) => {
    const ingredient = ingredients.get(line.ingredientId);
    if (!ingredient) {
      throw new DomainError("INVALID_INGREDIENT", "La receta tiene un insumo que ya no existe.");
    }
    const quantity = scaleQuantity(line.quantity, dish.referencePortions, requested);
    const cost = inventoryValueMicro(quantity, ingredient.unitCostMicro);
    total += cost;
    return {
      ingredientId: ingredient.id,
      ingredientName: ingredient.name,
      quantity: formatQuantity(quantity, ingredient.baseUnit),
      baseUnit: ingredient.baseUnit,
      estimatedCost: formatMoney(cost),
    };
  });
  return {
    portions: portionsLabel(requested),
    lines,
    estimatedCost: formatMoney(total),
    costPerPortion: formatMoney(divRound(total * QTY_SCALE, requested)),
  };
}

export async function aggregateDishLines(repo: Repo, groups: Array<{ dishId: string; portions: bigint }>) {
  const scaledGroups = [];
  for (const group of groups) {
    const dish = await repo.getDish(group.dishId);
    if (!dish || !dish.active) {
      throw new DomainError("DISH_INACTIVE", "Uno de los platos no está activo.");
    }
    const ingredients = await loadIngredients(
      repo,
      dish.lines.map((line) => line.ingredientId),
    );
    scaledGroups.push(
      dish.lines.map((line) => {
        const ingredient = ingredients.get(line.ingredientId);
        if (!ingredient || !ingredient.active) {
          throw new DomainError(
            "INGREDIENT_INACTIVE",
            `El plato ${dish.name} usa un insumo inactivo o inexistente.`,
          );
        }
        return {
          ingredientId: ingredient.id,
          baseUnit: ingredient.baseUnit,
          quantity: scaleQuantity(line.quantity, dish.referencePortions, group.portions),
        };
      }),
    );
  }
  return aggregateRequirements(scaledGroups);
}
