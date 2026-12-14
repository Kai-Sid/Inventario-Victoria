import { availableOfAsset, formatCount, pendingOfLine } from "./assets.js";
import {
  ASSET_CATEGORY_LABELS,
  ASSET_CONTROL_MODE_LABELS,
  ASSET_CONTROL_UNIT_LABELS,
  ASSET_UNIT_STATUS_LABELS,
  DISPATCH_STATUS_LABELS,
  LOGISTICS_ACTION_LABELS,
} from "./labels.js";
import type {
  Asset,
  AssetCorrection,
  AssetDispatch,
  AssetReturn,
  LogisticsMovement,
} from "./types.js";

export interface AssetUnitDTO {
  id: string;
  code: string;
  status: Asset["units"][number]["status"];
  statusLabel: string;
}

export interface AssetDTO {
  id: string;
  code: string;
  name: string;
  category: Asset["category"];
  categoryLabel: string;
  controlMode: Asset["controlMode"];
  controlModeLabel: string;
  controlUnit: Asset["controlUnit"];
  controlUnitLabel: string;
  totalRegistered: string;
  available: string;
  reserved: string;
  dispatchedOutstanding: string;
  inRepair: string;
  writtenOff: string;
  active: boolean;
  location: string | null;
  notes: string | null;
  units: AssetUnitDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface DispatchLineDTO {
  assetId: string;
  assetCode: string;
  assetName: string;
  controlMode: Asset["controlMode"];
  controlUnit: Asset["controlUnit"];
  controlUnitLabel: string;
  quantity: string;
  unitIds: string[];
  returnedGood: string;
  returnedDamaged: string;
  lost: string;
  pending: string;
}

export interface AssetReturnLineDTO {
  assetId: string;
  assetName: string;
  returnedGood: string;
  returnedDamaged: string;
  lost: string;
  lossReason: string | null;
  lossResponsible: string | null;
  damageNotes: string | null;
  goodUnitIds: string[];
  damagedUnitIds: string[];
  lostUnitIds: string[];
}

export interface AssetReturnDTO {
  id: string;
  dispatchId: string;
  lines: AssetReturnLineDTO[];
  notes: string | null;
  registeredByUserId: string;
  registeredByName: string;
  operationId: string;
  createdAt: string;
}

export interface AssetCorrectionDTO {
  id: string;
  dispatchId: string;
  assetId: string;
  assetName: string;
  reason: string;
  goodDelta: string;
  damagedDelta: string;
  lostDelta: string;
  lossReason: string | null;
  lossResponsible: string | null;
  operationId: string;
  registeredByUserId: string;
  registeredByName: string;
  createdAt: string;
}

export interface DispatchDTO {
  id: string;
  code: string;
  eventId: string;
  eventCode: string;
  eventName: string;
  departureDate: string;
  deliveryResponsible: string;
  receptionResponsible: string;
  notes: string | null;
  status: AssetDispatch["status"];
  statusLabel: string;
  lines: DispatchLineDTO[];
  pendingTotal: string;
  registeredByUserId: string;
  registeredByName: string;
  issuedAt: string | null;
  closedAt: string | null;
  cancelledAt: string | null;
  returns: AssetReturnDTO[];
  corrections: AssetCorrectionDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface LogisticsMovementDTO {
  id: string;
  at: string;
  action: LogisticsMovement["action"];
  actionLabel: string;
  assetId: string | null;
  assetName: string | null;
  dispatchId: string | null;
  dispatchCode: string | null;
  eventId: string | null;
  quantity: string;
  detail: string;
  userId: string;
  userName: string;
  operationId: string;
}

export interface AvailabilityLineDTO {
  assetId: string;
  assetCode: string;
  assetName: string;
  controlUnit: Asset["controlUnit"];
  controlUnitLabel: string;
  requested: string;
  available: string;
  shortage: string;
  active: boolean;
  ok: boolean;
}

export interface AvailabilityDTO {
  ok: boolean;
  lines: AvailabilityLineDTO[];
}

export interface EventMaterialDTO {
  assetId: string;
  assetCode: string;
  assetName: string;
  controlUnit: Asset["controlUnit"];
  controlUnitLabel: string;
  reserved: string;
  dispatched: string;
  returnedGood: string;
  returnedDamaged: string;
  lost: string;
  pending: string;
}

export interface EventLogisticsDTO {
  eventId: string;
  eventCode: string;
  eventName: string;
  material: EventMaterialDTO[];
  dispatches: DispatchDTO[];
  movements: LogisticsMovementDTO[];
}

export function toAssetDTO(asset: Asset): AssetDTO {
  return {
    id: asset.id,
    code: asset.code,
    name: asset.name,
    category: asset.category,
    categoryLabel: ASSET_CATEGORY_LABELS[asset.category],
    controlMode: asset.controlMode,
    controlModeLabel: ASSET_CONTROL_MODE_LABELS[asset.controlMode],
    controlUnit: asset.controlUnit,
    controlUnitLabel: ASSET_CONTROL_UNIT_LABELS[asset.controlUnit],
    totalRegistered: formatCount(asset.totalRegistered),
    available: formatCount(availableOfAsset(asset)),
    reserved: formatCount(asset.reserved),
    dispatchedOutstanding: formatCount(asset.dispatchedOutstanding),
    inRepair: formatCount(asset.inRepair),
    writtenOff: formatCount(asset.writtenOff),
    active: asset.active,
    location: asset.location,
    notes: asset.notes,
    units: asset.units.map((unit) => ({
      id: unit.id,
      code: unit.code,
      status: unit.status,
      statusLabel: ASSET_UNIT_STATUS_LABELS[unit.status],
    })),
    createdAt: asset.createdAt,
    updatedAt: asset.updatedAt,
  };
}

export function toReturnDTO(record: AssetReturn): AssetReturnDTO {
  return {
    id: record.id,
    dispatchId: record.dispatchId,
    notes: record.notes,
    registeredByUserId: record.registeredByUserId,
    registeredByName: record.registeredByName,
    operationId: record.operationId,
    createdAt: record.createdAt,
    lines: record.lines.map((line) => ({
      assetId: line.assetId,
      assetName: line.assetName,
      returnedGood: formatCount(line.returnedGood),
      returnedDamaged: formatCount(line.returnedDamaged),
      lost: formatCount(line.lost),
      lossReason: line.lossReason,
      lossResponsible: line.lossResponsible,
      damageNotes: line.damageNotes,
      goodUnitIds: line.goodUnitIds,
      damagedUnitIds: line.damagedUnitIds,
      lostUnitIds: line.lostUnitIds,
    })),
  };
}

export function toCorrectionDTO(record: AssetCorrection): AssetCorrectionDTO {
  return {
    id: record.id,
    dispatchId: record.dispatchId,
    assetId: record.assetId,
    assetName: record.assetName,
    reason: record.reason,
    goodDelta: formatCount(record.goodDelta),
    damagedDelta: formatCount(record.damagedDelta),
    lostDelta: formatCount(record.lostDelta),
    lossReason: record.lossReason,
    lossResponsible: record.lossResponsible,
    operationId: record.operationId,
    registeredByUserId: record.registeredByUserId,
    registeredByName: record.registeredByName,
    createdAt: record.createdAt,
  };
}

export function toDispatchDTO(
  dispatch: AssetDispatch,
  returns: AssetReturn[],
  corrections: AssetCorrection[],
): DispatchDTO {
  const lines = dispatch.lines.map((line) => ({
    assetId: line.assetId,
    assetCode: line.assetCode,
    assetName: line.assetName,
    controlMode: line.controlMode,
    controlUnit: line.controlUnit,
    controlUnitLabel: ASSET_CONTROL_UNIT_LABELS[line.controlUnit],
    quantity: formatCount(line.quantity),
    unitIds: line.unitIds,
    returnedGood: formatCount(line.returnedGood),
    returnedDamaged: formatCount(line.returnedDamaged),
    lost: formatCount(line.lost),
    pending: formatCount(pendingOfLine(line)),
  }));
  const pendingTotal = dispatch.lines.reduce((sum, line) => sum + pendingOfLine(line), 0n);
  return {
    id: dispatch.id,
    code: dispatch.code,
    eventId: dispatch.eventId,
    eventCode: dispatch.eventCode,
    eventName: dispatch.eventName,
    departureDate: dispatch.departureDate,
    deliveryResponsible: dispatch.deliveryResponsible,
    receptionResponsible: dispatch.receptionResponsible,
    notes: dispatch.notes,
    status: dispatch.status,
    statusLabel: DISPATCH_STATUS_LABELS[dispatch.status],
    lines,
    pendingTotal: formatCount(pendingTotal),
    registeredByUserId: dispatch.registeredByUserId,
    registeredByName: dispatch.registeredByName,
    issuedAt: dispatch.issuedAt,
    closedAt: dispatch.closedAt,
    cancelledAt: dispatch.cancelledAt,
    returns: [...returns].sort((left, right) => left.createdAt.localeCompare(right.createdAt)).map(toReturnDTO),
    corrections: [...corrections].sort((left, right) => left.createdAt.localeCompare(right.createdAt)).map(toCorrectionDTO),
    createdAt: dispatch.createdAt,
    updatedAt: dispatch.updatedAt,
  };
}

export function toLogisticsDTO(movement: LogisticsMovement): LogisticsMovementDTO {
  return {
    id: movement.id,
    at: movement.at,
    action: movement.action,
    actionLabel: LOGISTICS_ACTION_LABELS[movement.action],
    assetId: movement.assetId,
    assetName: movement.assetName,
    dispatchId: movement.dispatchId,
    dispatchCode: movement.dispatchCode,
    eventId: movement.eventId,
    quantity: formatCount(movement.quantity),
    detail: movement.detail,
    userId: movement.userId,
    userName: movement.userName,
    operationId: movement.operationId,
  };
}
