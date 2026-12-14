import { divRound, formatDecimal } from "./decimal.js";
import { MOVEMENT_LABELS, EVENT_STATUS_LABELS } from "./labels.js";
import { formatMoney, formatUnitPrice } from "./money.js";
import { inventoryValueMicro } from "./valuation.js";
import { availableOf } from "./stock.js";
import type {
  AuditEntry,
  CateringEvent,
  Category,
  ConsumptionLine,
  Dish,
  Ingredient,
  Movement,
  RequirementLine,
  User,
} from "./types.js";
import { convenientUnit, formatQuantity, QTY_SCALE, type BaseUnitCode, type UnitCode } from "./units.js";

export interface IngredientDTO {
  id: string;
  code: string;
  name: string;
  categoryId: string;
  categoryName: string | null;
  baseUnit: BaseUnitCode;
  onHand: string;
  reserved: string;
  available: string;
  onHandMajor: string;
  majorUnit: UnitCode;
  minStock: string;
  unitCost: string;
  unitCostPerMajor: string;
  stockValue: string;
  supplierName: string | null;
  storageLocation: string | null;
  active: boolean;
  lowStock: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DishLineDTO {
  ingredientId: string;
  ingredientName: string;
  quantity: string;
  unitCode: UnitCode;
  baseUnit: BaseUnitCode;
  unitCost: string;
  lineCost: string;
}

export interface DishDTO {
  id: string;
  code: string;
  name: string;
  categoryId: string;
  categoryName: string | null;
  description: string | null;
  yieldLabel: string | null;
  referencePortions: string;
  lines: DishLineDTO[];
  estimatedCost: string;
  costPerPortion: string;
  costComplete: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RequirementDTO {
  ingredientId: string;
  ingredientName: string;
  baseUnit: BaseUnitCode;
  required: string;
  requiredMajor: string;
  majorUnit: UnitCode;
  onHand: string;
  available: string;
  reservedTotal: string;
  reservedForOthers: string;
  reservedForEvent: string;
  shortage: string;
  unitCostSnapshot: string | null;
  estimatedCost: string | null;
}

export interface ConsumptionDTO {
  ingredientId: string;
  ingredientName: string;
  baseUnit: BaseUnitCode;
  planned: string;
  actual: string;
  difference: string;
  justification: string | null;
  unitCostApplied: string;
  actualCost: string;
}

export interface EventDTO {
  id: string;
  code: string;
  name: string;
  clientName: string | null;
  eventDate: string;
  attendees: number;
  status: CateringEvent["status"];
  statusLabel: string;
  notes: string | null;
  responsibleUserId: string;
  responsibleName: string;
  lines: Array<{
    dishId: string;
    dishCode: string;
    dishName: string;
    portions: string;
  }>;
  requirements: RequirementDTO[];
  consumption: ConsumptionDTO[] | null;
  plannedCost: string | null;
  actualCost: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MovementDTO {
  id: string;
  ingredientId: string;
  ingredientName: string;
  type: Movement["type"];
  typeLabel: string;
  quantity: string;
  baseUnit: BaseUnitCode;
  occurredAt: string;
  reason: string;
  eventId: string | null;
  userId: string;
  userName: string;
  sourceDocument: string | null;
  operationId: string;
  unitCost: string;
  extendedCost: string;
  reversesMovementId: string | null;
  compensated: boolean;
  createdAt: string;
}

export interface UserDTO {
  id: string;
  name: string;
  email: string;
  role: User["role"];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryDTO {
  id: string;
  name: string;
  kind: Category["kind"];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuditDTO {
  id: string;
  at: string;
  actorUserId: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  operationId: string | null;
  summary: string;
}

export function toUserDTO(user: User): UserDTO {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    active: user.active,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function toCategoryDTO(category: Category): CategoryDTO {
  return { ...category };
}

export function toIngredientDTO(ingredient: Ingredient, categoryName: string | null): IngredientDTO {
  const available = availableOf(ingredient);
  const major = convenientUnit(ingredient.baseUnit);
  const lowStock = ingredient.active && ingredient.minStock > 0n && available <= ingredient.minStock;
  return {
    id: ingredient.id,
    code: ingredient.code,
    name: ingredient.name,
    categoryId: ingredient.categoryId,
    categoryName,
    baseUnit: ingredient.baseUnit,
    onHand: formatQuantity(ingredient.onHand, ingredient.baseUnit),
    reserved: formatQuantity(ingredient.reserved, ingredient.baseUnit),
    available: formatQuantity(available, ingredient.baseUnit),
    onHandMajor: formatQuantity(ingredient.onHand, major),
    majorUnit: major,
    minStock: formatQuantity(ingredient.minStock, ingredient.baseUnit),
    unitCost: formatUnitPrice(ingredient.unitCostMicro),
    unitCostPerMajor: formatUnitPrice(ingredient.unitCostMicro * (major === ingredient.baseUnit ? 1n : 1000n)),
    stockValue: formatMoney(inventoryValueMicro(ingredient.onHand, ingredient.unitCostMicro)),
    supplierName: ingredient.supplierName,
    storageLocation: ingredient.storageLocation,
    active: ingredient.active,
    lowStock,
    createdAt: ingredient.createdAt,
    updatedAt: ingredient.updatedAt,
  };
}

export function portionsLabel(scaled: bigint): string {
  return formatDecimal(scaled, 3);
}

export function toAuditDTO(entry: AuditEntry): AuditDTO {
  return { ...entry };
}

export function movementExtendedCost(movement: Movement): bigint {
  return inventoryValueMicro(movement.quantity, movement.unitCostMicro);
}

export function toMovementDTO(movement: Movement, compensated: boolean): MovementDTO {
  return {
    id: movement.id,
    ingredientId: movement.ingredientId,
    ingredientName: movement.ingredientName,
    type: movement.type,
    typeLabel: MOVEMENT_LABELS[movement.type],
    quantity: formatQuantity(movement.quantity, movement.baseUnit),
    baseUnit: movement.baseUnit,
    occurredAt: movement.occurredAt,
    reason: movement.reason,
    eventId: movement.eventId,
    userId: movement.userId,
    userName: movement.userName,
    sourceDocument: movement.sourceDocument,
    operationId: movement.operationId,
    unitCost: formatUnitPrice(movement.unitCostMicro),
    extendedCost: formatMoney(movementExtendedCost(movement)),
    reversesMovementId: movement.reversesMovementId,
    compensated,
    createdAt: movement.createdAt,
  };
}

export function requirementViews(
  requirements: RequirementLine[],
  ingredients: Map<string, Ingredient>,
): RequirementDTO[] {
  return requirements.map((line) => {
    const ingredient = ingredients.get(line.ingredientId);
    const onHand = ingredient?.onHand ?? 0n;
    const reservedTotal = ingredient?.reserved ?? 0n;
    const reservedForEvent = line.reserved;
    const reservedForOthers = reservedTotal - reservedForEvent;
    const available = onHand - reservedTotal;
    const cover = onHand - reservedForOthers;
    const shortage = line.required > cover ? line.required - cover : 0n;
    const major = convenientUnit(line.baseUnit);
    const snapshot = line.unitCostSnapshotMicro;
    return {
      ingredientId: line.ingredientId,
      ingredientName: line.ingredientName,
      baseUnit: line.baseUnit,
      required: formatQuantity(line.required, line.baseUnit),
      requiredMajor: formatQuantity(line.required, major),
      majorUnit: major,
      onHand: formatQuantity(onHand, line.baseUnit),
      available: formatQuantity(available, line.baseUnit),
      reservedTotal: formatQuantity(reservedTotal, line.baseUnit),
      reservedForOthers: formatQuantity(reservedForOthers < 0n ? 0n : reservedForOthers, line.baseUnit),
      reservedForEvent: formatQuantity(reservedForEvent, line.baseUnit),
      shortage: formatQuantity(shortage, line.baseUnit),
      unitCostSnapshot: snapshot === null ? null : formatUnitPrice(snapshot),
      estimatedCost: snapshot === null ? null : formatMoney(inventoryValueMicro(line.required, snapshot)),
    };
  });
}

export function consumptionViews(lines: ConsumptionLine[]): ConsumptionDTO[] {
  return lines.map((line) => ({
    ingredientId: line.ingredientId,
    ingredientName: line.ingredientName,
    baseUnit: line.baseUnit,
    planned: formatQuantity(line.planned, line.baseUnit),
    actual: formatQuantity(line.actual, line.baseUnit),
    difference: formatQuantity(line.actual - line.planned, line.baseUnit),
    justification: line.justification,
    unitCostApplied: formatUnitPrice(line.unitCostAppliedMicro),
    actualCost: formatMoney(inventoryValueMicro(line.actual, line.unitCostAppliedMicro)),
  }));
}

export function toEventDTO(event: CateringEvent, ingredients: Map<string, Ingredient>): EventDTO {
  const requirements = requirementViews(event.requirements, ingredients);
  const consumption = event.consumption ? consumptionViews(event.consumption) : null;
  const plannedValues = requirements.map((line) => line.estimatedCost).filter((value): value is string => value !== null);
  const plannedCost =
    event.requirements.length > 0 && event.requirements.every((line) => line.unitCostSnapshotMicro !== null)
      ? formatMoney(
          event.requirements.reduce(
            (sum, line) => sum + inventoryValueMicro(line.required, line.unitCostSnapshotMicro ?? 0n),
            0n,
          ),
        )
      : null;
  const actualCost = consumption
    ? formatMoney(
        event.consumption!.reduce(
          (sum, line) => sum + inventoryValueMicro(line.actual, line.unitCostAppliedMicro),
          0n,
        ),
      )
    : null;
  return {
    id: event.id,
    code: event.code,
    name: event.name,
    clientName: event.clientName,
    eventDate: event.eventDate,
    attendees: event.attendees,
    status: event.status,
    statusLabel: EVENT_STATUS_LABELS[event.status],
    notes: event.notes,
    responsibleUserId: event.responsibleUserId,
    responsibleName: event.responsibleName,
    lines: event.lines.map((line) => ({
      dishId: line.dishId,
      dishCode: line.dishCode,
      dishName: line.dishName,
      portions: portionsLabel(line.portions),
    })),
    requirements,
    consumption,
    plannedCost: plannedValues.length === requirements.length ? plannedCost : plannedCost,
    actualCost,
    createdAt: event.createdAt,
    updatedAt: event.updatedAt,
  };
}

export function dishLineCost(quantity: bigint, unitCostMicro: bigint): bigint {
  return inventoryValueMicro(quantity, unitCostMicro);
}

export function toDishDTO(
  dish: Dish,
  categoryName: string | null,
  ingredients: Map<string, Ingredient>,
): DishDTO {
  let total = 0n;
  let complete = true;
  const lines: DishLineDTO[] = dish.lines.map((line) => {
    const ingredient = ingredients.get(line.ingredientId);
    if (!ingredient) {
      complete = false;
      return {
        ingredientId: line.ingredientId,
        ingredientName: "Insumo no disponible",
        quantity: formatQuantity(line.quantity, "g"),
        unitCode: line.unitCode,
        baseUnit: "g",
        unitCost: "0.0000",
        lineCost: "0.00",
      };
    }
    const cost = dishLineCost(line.quantity, ingredient.unitCostMicro);
    total += cost;
    return {
      ingredientId: line.ingredientId,
      ingredientName: ingredient.name,
      quantity: formatQuantity(line.quantity, line.unitCode),
      unitCode: line.unitCode,
      baseUnit: ingredient.baseUnit,
      unitCost: formatUnitPrice(ingredient.unitCostMicro),
      lineCost: formatMoney(cost),
    };
  });
  const perPortion =
    dish.referencePortions > 0n
      ? formatMoney(divRound(total * QTY_SCALE, dish.referencePortions))
      : "0.00";
  return {
    id: dish.id,
    code: dish.code,
    name: dish.name,
    categoryId: dish.categoryId,
    categoryName,
    description: dish.description,
    yieldLabel: dish.yieldLabel,
    referencePortions: portionsLabel(dish.referencePortions),
    lines,
    estimatedCost: formatMoney(total),
    costPerPortion: perPortion,
    costComplete: complete,
    active: dish.active,
    createdAt: dish.createdAt,
    updatedAt: dish.updatedAt,
  };
}
