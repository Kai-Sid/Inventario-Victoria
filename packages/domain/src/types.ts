import type { BaseUnitCode, UnitCode } from "./units.js";

export type Role = "admin" | "almacen" | "cocina" | "consulta";

export type EventStatus =
  | "draft"
  | "planned"
  | "reserved"
  | "in_preparation"
  | "consumed"
  | "cancelled";

export type MovementType =
  | "purchase_in"
  | "kitchen_out"
  | "waste_out"
  | "adjustment_in"
  | "adjustment_out"
  | "reserve"
  | "release"
  | "event_consume"
  | "compensation_in"
  | "compensation_out";

export type CodeKind = "ingredient" | "dish" | "event" | "asset" | "dispatch" | "asset-unit";

export type AssetCategory =
  | "chairs"
  | "tables"
  | "plates"
  | "glassware"
  | "cutlery"
  | "linens"
  | "trays"
  | "cookware"
  | "catering_equipment";

export type AssetControlMode = "quantity" | "individual";

export type AssetControlUnit = "und" | "par" | "juego" | "equipo";

export type AssetUnitStatus = "available" | "reserved" | "dispatched" | "in_repair" | "written_off";

export type DispatchStatus = "draft" | "issued" | "partial" | "reconciled" | "closed" | "cancelled";

export type LogisticsAction =
  | "reserve"
  | "release_reservation"
  | "dispatch_out"
  | "return_good"
  | "return_damaged"
  | "return_lost"
  | "repair_release"
  | "correction";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  passwordHash: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  kind: "ingredient" | "dish";
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Ingredient {
  id: string;
  code: string;
  name: string;
  categoryId: string;
  baseUnit: BaseUnitCode;
  onHand: bigint;
  reserved: bigint;
  minStock: bigint;
  unitCostMicro: bigint;
  supplierName: string | null;
  storageLocation: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DishLine {
  ingredientId: string;
  quantity: bigint;
  unitCode: UnitCode;
}

export interface Dish {
  id: string;
  code: string;
  name: string;
  categoryId: string;
  description: string | null;
  yieldLabel: string | null;
  referencePortions: bigint;
  lines: DishLine[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EventLine {
  dishId: string;
  dishCode: string;
  dishName: string;
  portions: bigint;
}

export interface RequirementLine {
  ingredientId: string;
  ingredientName: string;
  baseUnit: BaseUnitCode;
  required: bigint;
  reserved: bigint;
  unitCostSnapshotMicro: bigint | null;
}

export interface ConsumptionLine {
  ingredientId: string;
  ingredientName: string;
  baseUnit: BaseUnitCode;
  planned: bigint;
  actual: bigint;
  justification: string | null;
  unitCostAppliedMicro: bigint;
}

export interface CateringEvent {
  id: string;
  code: string;
  name: string;
  clientName: string | null;
  eventDate: string;
  attendees: number;
  status: EventStatus;
  notes: string | null;
  responsibleUserId: string;
  responsibleName: string;
  lines: EventLine[];
  requirements: RequirementLine[];
  consumption: ConsumptionLine[] | null;
  reservationOperationId: string | null;
  consumptionOperationId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Movement {
  id: string;
  ingredientId: string;
  ingredientName: string;
  type: MovementType;
  quantity: bigint;
  baseUnit: BaseUnitCode;
  occurredAt: string;
  reason: string;
  eventId: string | null;
  userId: string;
  userName: string;
  sourceDocument: string | null;
  operationId: string;
  unitCostMicro: bigint;
  reversesMovementId: string | null;
  createdAt: string;
}

export interface OperationRecord {
  id: string;
  type: string;
  entityId: string;
  actorUserId: string;
  createdAt: string;
  result: unknown;
}

export interface Compensation {
  movementId: string;
  operationId: string;
  compensatoryMovementId: string;
  createdAt: string;
}

export interface AuditEntry {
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

export interface AssetUnit {
  id: string;
  code: string;
  status: AssetUnitStatus;
}

export interface Asset {
  id: string;
  code: string;
  name: string;
  category: AssetCategory;
  controlMode: AssetControlMode;
  controlUnit: AssetControlUnit;
  totalRegistered: bigint;
  reserved: bigint;
  dispatchedOutstanding: bigint;
  inRepair: bigint;
  writtenOff: bigint;
  active: boolean;
  location: string | null;
  notes: string | null;
  units: AssetUnit[];
  createdAt: string;
  updatedAt: string;
}

export interface DispatchLine {
  assetId: string;
  assetCode: string;
  assetName: string;
  controlMode: AssetControlMode;
  controlUnit: AssetControlUnit;
  quantity: bigint;
  unitIds: string[];
  returnedGood: bigint;
  returnedDamaged: bigint;
  lost: bigint;
}

export interface AssetDispatch {
  id: string;
  code: string;
  eventId: string;
  eventCode: string;
  eventName: string;
  departureDate: string;
  deliveryResponsible: string;
  receptionResponsible: string;
  notes: string | null;
  status: DispatchStatus;
  lines: DispatchLine[];
  registeredByUserId: string;
  registeredByName: string;
  issueOperationId: string | null;
  closeOperationId: string | null;
  issuedAt: string | null;
  closedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AssetReturnLine {
  assetId: string;
  assetName: string;
  returnedGood: bigint;
  returnedDamaged: bigint;
  lost: bigint;
  lossReason: string | null;
  lossResponsible: string | null;
  damageNotes: string | null;
  goodUnitIds: string[];
  damagedUnitIds: string[];
  lostUnitIds: string[];
}

export interface AssetReturn {
  id: string;
  dispatchId: string;
  lines: AssetReturnLine[];
  notes: string | null;
  registeredByUserId: string;
  registeredByName: string;
  operationId: string;
  createdAt: string;
}

export interface AssetCorrection {
  id: string;
  dispatchId: string;
  assetId: string;
  assetName: string;
  reason: string;
  goodDelta: bigint;
  damagedDelta: bigint;
  lostDelta: bigint;
  lossReason: string | null;
  lossResponsible: string | null;
  operationId: string;
  registeredByUserId: string;
  registeredByName: string;
  createdAt: string;
}

export interface LogisticsMovement {
  id: string;
  at: string;
  action: LogisticsAction;
  assetId: string | null;
  assetName: string | null;
  dispatchId: string | null;
  dispatchCode: string | null;
  eventId: string | null;
  quantity: bigint;
  detail: string;
  userId: string;
  userName: string;
  operationId: string;
}

export interface Actor {
  userId: string;
  role: Role;
  name: string;
}
