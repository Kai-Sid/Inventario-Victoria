import { toIngredientDTO, type IngredientDTO } from "../dto.js";
import { DomainError } from "../errors.js";
import { createId, nowIso } from "../ids.js";
import { assertPermission } from "../permissions.js";
import type { Repo } from "../repo.js";
import { receiveStock } from "../stock.js";
import type { Actor, Ingredient, Movement } from "../types.js";
import { parseQuantity, type BaseUnitCode, type UnitCode } from "../units.js";
import {
  assertOperationId,
  claimFreshCode,
  commitOperation,
  costMicroPerBase,
  loadIngredients,
  optionalText,
  replay,
  requireIngredient,
  requiredText,
  writeAudit,
} from "./common.js";

export interface IngredientInput {
  operationId: string;
  code: string;
  name: string;
  categoryId: string;
  baseUnit: BaseUnitCode;
  minStock: string;
  unitCost: string;
  costUnit: UnitCode;
  supplierName?: string | null;
  storageLocation?: string | null;
  openingQuantity?: string;
  openingUnit?: UnitCode;
}

async function categoryName(repo: Repo, categoryId: string): Promise<string | null> {
  return (await repo.getCategory(categoryId))?.name ?? null;
}

async function ingredientDTO(repo: Repo, ingredient: Ingredient): Promise<IngredientDTO> {
  return toIngredientDTO(ingredient, await categoryName(repo, ingredient.categoryId));
}

export async function listIngredientDTOs(repo: Repo): Promise<IngredientDTO[]> {
  const [ingredients, categories] = await Promise.all([repo.listIngredients(), repo.listCategories()]);
  const names = new Map(categories.map((category) => [category.id, category.name]));
  return ingredients
    .sort((left, right) => left.name.localeCompare(right.name, "es"))
    .map((ingredient) => toIngredientDTO(ingredient, names.get(ingredient.categoryId) ?? null));
}

export async function getIngredientDTO(repo: Repo, id: string): Promise<IngredientDTO> {
  const ingredient = await requireIngredient(repo, id);
  return ingredientDTO(repo, ingredient);
}

export async function createIngredient(repo: Repo, actor: Actor, input: IngredientInput): Promise<IngredientDTO> {
  assertPermission(actor, "ingredient.write");
  const operationId = assertOperationId(input.operationId);
  const replayed = await replay<IngredientDTO>(repo, operationId, "ingredient.create");
  if (replayed) return replayed;

  const category = await repo.getCategory(input.categoryId);
  if (!category || category.kind !== "ingredient" || !category.active) {
    throw new DomainError("INVALID_CATEGORY", "Elige una categoría activa de insumos.");
  }
  const id = createId();
  const code = await claimFreshCode(repo, "ingredient", input.code, id);
  const now = nowIso();
  const unitCostMicro = costMicroPerBase(input.unitCost, input.costUnit, input.baseUnit);
  const minStock = parseQuantity(input.minStock || "0", input.baseUnit);
  let ingredient: Ingredient = {
    id,
    code,
    name: requiredText(input.name, "nombre", 120),
    categoryId: category.id,
    baseUnit: input.baseUnit,
    onHand: 0n,
    reserved: 0n,
    minStock,
    unitCostMicro,
    supplierName: optionalText(input.supplierName, "proveedor", 120),
    storageLocation: optionalText(input.storageLocation, "ubicación", 120),
    active: true,
    createdAt: now,
    updatedAt: now,
  };

  const openingRaw = (input.openingQuantity ?? "").trim();
  if (openingRaw && openingRaw !== "0") {
    const openingUnit = input.openingUnit ?? input.baseUnit;
    const quantity = parseQuantity(openingRaw, openingUnit);
    if (quantity > 0n) {
      const next = receiveStock(
        { onHand: ingredient.onHand, reserved: ingredient.reserved, unitCostMicro: ingredient.unitCostMicro },
        quantity,
        unitCostMicro,
      );
      ingredient = { ...ingredient, onHand: next.onHand, unitCostMicro: next.unitCostMicro, updatedAt: nowIso() };
      const movement: Movement = {
        id: createId(),
        ingredientId: ingredient.id,
        ingredientName: ingredient.name,
        type: "adjustment_in",
        quantity,
        baseUnit: ingredient.baseUnit,
        occurredAt: ingredient.updatedAt,
        reason: "Stock inicial",
        eventId: null,
        userId: actor.userId,
        userName: actor.name,
        sourceDocument: "apertura",
        operationId,
        unitCostMicro,
        reversesMovementId: null,
        createdAt: ingredient.updatedAt,
      };
      await repo.addMovement(movement);
    }
  }

  await repo.saveIngredient(ingredient);
  const dto = await ingredientDTO(repo, ingredient);
  await commitOperation(repo, operationId, "ingredient.create", ingredient.id, actor, dto);
  await writeAudit(
    repo,
    actor,
    "ingredient.create",
    "ingredient",
    ingredient.id,
    operationId,
    `Registró el insumo ${ingredient.name} (${ingredient.code}).`,
  );
  return dto;
}

export async function updateIngredient(
  repo: Repo,
  actor: Actor,
  ingredientId: string,
  input: {
    operationId: string;
    code?: string;
    name?: string;
    categoryId?: string;
    minStock?: string;
    unitCost?: string;
    costUnit?: UnitCode;
    costReason?: string;
    supplierName?: string | null;
    storageLocation?: string | null;
    active?: boolean;
  },
): Promise<IngredientDTO> {
  assertPermission(actor, "ingredient.write");
  const operationId = assertOperationId(input.operationId);
  const replayed = await replay<IngredientDTO>(repo, operationId, "ingredient.update", ingredientId);
  if (replayed) return replayed;
  const current = await requireIngredient(repo, ingredientId);
  let code = current.code;
  if (input.code && input.code.trim() && input.code.trim().toUpperCase() !== current.code) {
    await repo.releaseCode("ingredient", current.code, current.id);
    code = await claimFreshCode(repo, "ingredient", input.code, current.id);
  }
  let categoryId = current.categoryId;
  if (input.categoryId && input.categoryId !== current.categoryId) {
    const category = await repo.getCategory(input.categoryId);
    if (!category || category.kind !== "ingredient" || !category.active) {
      throw new DomainError("INVALID_CATEGORY", "Elige una categoría activa de insumos.");
    }
    categoryId = category.id;
  }
  let unitCostMicro = current.unitCostMicro;
  if (input.unitCost !== undefined) {
    const reason = requiredText(input.costReason ?? "", "motivo del cambio de costo", 300);
    unitCostMicro = costMicroPerBase(input.unitCost, input.costUnit ?? current.baseUnit, current.baseUnit);
    if (unitCostMicro !== current.unitCostMicro) {
      await writeAudit(
        repo,
        actor,
        "ingredient.revalue",
        "ingredient",
        current.id,
        operationId,
        `Revaluó ${current.name}. Motivo: ${reason}.`,
      );
    }
  }
  const active = input.active ?? current.active;
  if (!active && current.active) {
    const dishes = await repo.listDishes();
    const used = dishes.some((dish) => dish.active && dish.lines.some((line) => line.ingredientId === current.id));
    if (used) {
      throw new DomainError(
        "INGREDIENT_IN_USE",
        "No puedes desactivar un insumo que pertenece a un plato activo. Quítalo de la receta o desactiva el plato.",
      );
    }
  }
  const next: Ingredient = {
    ...current,
    code,
    name: input.name === undefined ? current.name : requiredText(input.name, "nombre", 120),
    categoryId,
    minStock: input.minStock === undefined ? current.minStock : parseQuantity(input.minStock, current.baseUnit),
    unitCostMicro,
    supplierName:
      input.supplierName === undefined ? current.supplierName : optionalText(input.supplierName, "proveedor", 120),
    storageLocation:
      input.storageLocation === undefined
        ? current.storageLocation
        : optionalText(input.storageLocation, "ubicación", 120),
    active,
    updatedAt: nowIso(),
  };
  await repo.saveIngredient(next);
  const dto = await ingredientDTO(repo, next);
  await commitOperation(repo, operationId, "ingredient.update", next.id, actor, dto);
  await writeAudit(
    repo,
    actor,
    "ingredient.update",
    "ingredient",
    next.id,
    operationId,
    `Actualizó el insumo ${next.name}.`,
  );
  return dto;
}

export async function ingredientMap(repo: Repo): Promise<Map<string, Ingredient>> {
  return loadIngredients(
    repo,
    (await repo.listIngredients()).map((item) => item.id),
  );
}
