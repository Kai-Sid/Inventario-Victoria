import { toMovementDTO, type MovementDTO } from "../dto.js";
import { DomainError } from "../errors.js";
import { createId, nowIso } from "../ids.js";
import type { ManualMovementType } from "../labels.js";
import { assertPermission, type Permission } from "../permissions.js";
import type { Repo } from "../repo.js";
import { issueAvailableStock, receiveStock, unwindInboundStock } from "../stock.js";
import type { Actor, Ingredient, Movement, MovementType } from "../types.js";
import { assertCompatible, parseQuantity, type UnitCode } from "../units.js";
import {
  assertOperationId,
  commitOperation,
  costMicroPerBase,
  optionalText,
  replay,
  requireIngredient,
  requiredText,
  writeAudit,
} from "./common.js";

const PERMISSION: Record<ManualMovementType, Permission> = {
  purchase_in: "movement.purchase",
  kitchen_out: "movement.kitchen",
  waste_out: "movement.waste",
  adjustment_in: "movement.adjustment",
  adjustment_out: "movement.adjustment",
};

const INBOUND = new Set<MovementType>(["purchase_in", "adjustment_in", "compensation_in"]);

export async function listMovementDTOs(repo: Repo): Promise<MovementDTO[]> {
  const [movements, compensations] = await Promise.all([repo.listMovements(), compensationsOf(repo)]);
  return movements
    .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt))
    .map((movement) => toMovementDTO(movement, compensations.has(movement.id)));
}

async function compensationsOf(repo: Repo): Promise<Set<string>> {
  const movements = await repo.listMovements();
  const ids = new Set<string>();
  for (const movement of movements) {
    const mark = await repo.getCompensation(movement.id);
    if (mark) ids.add(movement.id);
  }
  return ids;
}

function applyManual(ingredient: Ingredient, type: ManualMovementType, quantity: bigint, purchaseCost: bigint | null): Ingredient {
  const stock = {
    onHand: ingredient.onHand,
    reserved: ingredient.reserved,
    unitCostMicro: ingredient.unitCostMicro,
  };
  const next =
    type === "purchase_in" || type === "adjustment_in"
      ? receiveStock(stock, quantity, type === "purchase_in" ? purchaseCost : purchaseCost)
      : issueAvailableStock(stock, quantity);
  return { ...ingredient, onHand: next.onHand, reserved: next.reserved, unitCostMicro: next.unitCostMicro };
}

export async function postManualMovement(
  repo: Repo,
  actor: Actor,
  input: {
    operationId: string;
    ingredientId: string;
    type: ManualMovementType;
    quantity: string;
    unitCode: UnitCode;
    reason: string;
    occurredAt?: string;
    sourceDocument?: string | null;
    unitCost?: string;
    costUnit?: UnitCode;
  },
): Promise<MovementDTO> {
  assertPermission(actor, PERMISSION[input.type]);
  const operationId = assertOperationId(input.operationId);
  const replayed = await replay<MovementDTO>(repo, operationId, `movement.${input.type}`, input.ingredientId);
  if (replayed) return replayed;

  const ingredient = await requireIngredient(repo, input.ingredientId);
  if (!ingredient.active && input.type !== "adjustment_in" && input.type !== "adjustment_out") {
    throw new DomainError("INGREDIENT_INACTIVE", "El insumo está inactivo. Solo un ajuste puede modificarlo.");
  }
  assertCompatible(ingredient.baseUnit, input.unitCode);
  const quantity = parseQuantity(input.quantity, input.unitCode);
  let purchaseCost: bigint | null = null;
  if (input.type === "purchase_in") {
    if (!input.unitCost || !input.costUnit) {
      throw new DomainError("INVALID_COST", "La compra necesita el costo unitario y su unidad.");
    }
    purchaseCost = costMicroPerBase(input.unitCost, input.costUnit, ingredient.baseUnit);
  } else if (input.type === "adjustment_in" && input.unitCost && input.costUnit) {
    purchaseCost = costMicroPerBase(input.unitCost, input.costUnit, ingredient.baseUnit);
  }

  const next = applyManual(ingredient, input.type, quantity, purchaseCost);
  next.updatedAt = nowIso();
  const occurredAt = input.occurredAt?.trim() || next.updatedAt;
  if (Number.isNaN(Date.parse(occurredAt))) {
    throw new DomainError("INVALID_DATE", "La fecha del movimiento no es válida.");
  }
  const movement: Movement = {
    id: createId(),
    ingredientId: ingredient.id,
    ingredientName: ingredient.name,
    type: input.type,
    quantity,
    baseUnit: ingredient.baseUnit,
    occurredAt,
    reason: requiredText(input.reason, "motivo", 500),
    eventId: null,
    userId: actor.userId,
    userName: actor.name,
    sourceDocument: optionalText(input.sourceDocument, "documento", 80),
    operationId,
    unitCostMicro: input.type === "purchase_in" || input.type === "adjustment_in" ? next.unitCostMicro : ingredient.unitCostMicro,
    reversesMovementId: null,
    createdAt: next.updatedAt,
  };
  if (input.type === "purchase_in" && purchaseCost !== null) {
    movement.unitCostMicro = purchaseCost;
  }
  if (input.type === "adjustment_in" && purchaseCost !== null) {
    movement.unitCostMicro = purchaseCost;
  }
  await repo.saveIngredient(next);
  await repo.addMovement(movement);
  const dto = toMovementDTO(movement, false);
  await commitOperation(repo, operationId, `movement.${input.type}`, ingredient.id, actor, dto);
  await writeAudit(
    repo,
    actor,
    `movement.${input.type}`,
    "movement",
    movement.id,
    operationId,
    `${movement.reason} · ${ingredient.name}.`,
  );
  return dto;
}

export async function compensateMovement(
  repo: Repo,
  actor: Actor,
  movementId: string,
  input: { operationId: string; reason: string },
): Promise<MovementDTO> {
  assertPermission(actor, "movement.reverse");
  const operationId = assertOperationId(input.operationId);
  const replayed = await replay<MovementDTO>(repo, operationId, "movement.compensate", movementId);
  if (replayed) return replayed;
  const original = await repo.getMovement(movementId);
  if (!original) throw new DomainError("NOT_FOUND", "No se encontró el movimiento.", 404);
  if (original.type === "reserve" || original.type === "release") {
    throw new DomainError(
      "NOT_COMPENSABLE",
      "Las reservas se liberan desde el evento. No se compensan como un movimiento de stock.",
    );
  }
  if (original.type === "compensation_in" || original.type === "compensation_out") {
    throw new DomainError(
      "NOT_COMPENSABLE",
      "Una compensación no se revierte con otra compensación. Registra un ajuste justificado.",
    );
  }
  const existing = await repo.getCompensation(original.id);
  if (existing) {
    throw new DomainError("ALREADY_COMPENSATED", "Ese movimiento ya tiene una compensación.", 409);
  }
  const ingredient = await requireIngredient(repo, original.ingredientId);
  const inbound = INBOUND.has(original.type);
  const stock = {
    onHand: ingredient.onHand,
    reserved: ingredient.reserved,
    unitCostMicro: ingredient.unitCostMicro,
  };
  const nextStock = inbound
    ? unwindInboundStock(stock, original.quantity, original.unitCostMicro)
    : receiveStock(stock, original.quantity, original.unitCostMicro);
  const now = nowIso();
  const movement: Movement = {
    id: createId(),
    ingredientId: ingredient.id,
    ingredientName: ingredient.name,
    type: inbound ? "compensation_out" : "compensation_in",
    quantity: original.quantity,
    baseUnit: ingredient.baseUnit,
    occurredAt: now,
    reason: requiredText(input.reason, "motivo", 500),
    eventId: original.eventId,
    userId: actor.userId,
    userName: actor.name,
    sourceDocument: original.sourceDocument,
    operationId,
    unitCostMicro: original.unitCostMicro,
    reversesMovementId: original.id,
    createdAt: now,
  };
  await repo.saveIngredient({ ...ingredient, ...nextStock, updatedAt: now });
  await repo.addMovement(movement);
  await repo.saveCompensation({
    movementId: original.id,
    operationId,
    compensatoryMovementId: movement.id,
    createdAt: now,
  });
  const dto = toMovementDTO(movement, false);
  await commitOperation(repo, operationId, "movement.compensate", movementId, actor, dto);
  await writeAudit(
    repo,
    actor,
    "movement.compensate",
    "movement",
    movement.id,
    operationId,
    `Compensó un movimiento de ${ingredient.name}. Motivo: ${movement.reason}.`,
  );
  return dto;
}
