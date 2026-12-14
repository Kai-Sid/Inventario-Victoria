import {
  toDispatchDTO,
  toLogisticsDTO,
  type AvailabilityDTO,
  type AvailabilityLineDTO,
  type DispatchDTO,
  type EventLogisticsDTO,
  type LogisticsMovementDTO,
} from "../asset-dto.js";
import {
  availableOfAsset,
  balanceFromUnits,
  formatCount,
  parseCount,
  parsePositiveCount,
  parseSignedCount,
  pendingOfLine,
  syncAssetBalance,
} from "../assets.js";
import { DomainError } from "../errors.js";
import { createId, nowIso } from "../ids.js";
import { ASSET_CONTROL_UNIT_LABELS } from "../labels.js";
import { assertPermission } from "../permissions.js";
import type { Repo } from "../repo.js";
import type {
  Actor,
  Asset,
  AssetCorrection,
  AssetDispatch,
  AssetReturn,
  AssetReturnLine,
  AssetUnitStatus,
  CateringEvent,
  DispatchLine,
  DispatchStatus,
} from "../types.js";
import { movement } from "./assets.js";
import {
  assertOperationId,
  claimFreshCode,
  commitOperation,
  optionalText,
  replay,
  requiredText,
  writeAudit,
} from "./common.js";

export interface DispatchLineInput {
  assetId: string;
  quantity: string;
  unitIds?: string[];
}

export interface DispatchInput {
  operationId: string;
  code: string;
  eventId: string;
  departureDate: string;
  deliveryResponsible: string;
  receptionResponsible: string;
  notes?: string | null;
  lines: DispatchLineInput[];
}

export interface ReturnLineInput {
  assetId: string;
  returnedGood?: string;
  returnedDamaged?: string;
  lost?: string;
  lossReason?: string | null;
  lossResponsible?: string | null;
  damageNotes?: string | null;
  goodUnitIds?: string[];
  damagedUnitIds?: string[];
  lostUnitIds?: string[];
}

export interface CorrectionInput {
  operationId: string;
  assetId: string;
  reason: string;
  goodDelta: string;
  damagedDelta: string;
  lostDelta: string;
  lossReason?: string | null;
  lossResponsible?: string | null;
  unitMoves?: Array<{ unitId: string; to: "good" | "damaged" | "lost" }>;
}

interface RequestedLine {
  assetId: string;
  quantity: bigint;
  unitIds: string[];
}

interface ParsedReturn {
  asset: Asset;
  line: DispatchLine;
  good: bigint;
  damaged: bigint;
  lost: bigint;
  lossReason: string | null;
  lossResponsible: string | null;
  damageNotes: string | null;
  goodUnitIds: string[];
  damagedUnitIds: string[];
  lostUnitIds: string[];
}

function assertDay(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new DomainError("INVALID_DATE", "La fecha de salida debe tener formato AAAA-MM-DD.");
  }
  return value;
}

function assertUniqueAssets(lines: Array<{ assetId: string }>): void {
  const seen = new Set<string>();
  for (const line of lines) {
    if (seen.has(line.assetId)) {
      throw new DomainError("DUPLICATE_LINE", "Cada artículo solo puede aparecer una vez en el despacho.");
    }
    seen.add(line.assetId);
  }
}

async function requireEvent(repo: Repo, id: string): Promise<CateringEvent> {
  const event = await repo.getEvent(id);
  if (!event) throw new DomainError("NOT_FOUND", "No se encontró el evento.", 404);
  return event;
}

async function requireDispatch(repo: Repo, id: string): Promise<AssetDispatch> {
  const dispatch = await repo.getDispatch(id);
  if (!dispatch) throw new DomainError("NOT_FOUND", "No se encontró el despacho.", 404);
  return dispatch;
}

async function loadAssets(repo: Repo, ids: Iterable<string>): Promise<Map<string, Asset>> {
  const map = new Map<string, Asset>();
  for (const id of [...new Set(ids)].sort()) {
    const asset = await repo.getAsset(id);
    if (!asset) throw new DomainError("NOT_FOUND", "No se encontró un artículo del despacho.", 404);
    map.set(id, structuredClone(syncAssetBalance(asset)));
  }
  return map;
}

async function present(repo: Repo, dispatch: AssetDispatch): Promise<DispatchDTO> {
  const [returns, corrections] = await Promise.all([repo.listAssetReturns(), repo.listAssetCorrections()]);
  return toDispatchDTO(
    dispatch,
    returns.filter((item) => item.dispatchId === dispatch.id),
    corrections.filter((item) => item.dispatchId === dispatch.id),
  );
}

function requestedFrom(input: DispatchLineInput, asset: Asset): RequestedLine {
  if (asset.controlMode === "individual") {
    const unitIds = input.unitIds ?? [];
    if (unitIds.length === 0) throw new DomainError("UNITS_REQUIRED", `Selecciona los equipos de ${asset.name}.`);
    if (new Set(unitIds).size !== unitIds.length) {
      throw new DomainError("DUPLICATE_LINE", `Hay un equipo repetido en ${asset.name}.`);
    }
    const quantity = parsePositiveCount(input.quantity, `cantidad de ${asset.name}`);
    if (quantity !== BigInt(unitIds.length)) {
      throw new DomainError("QUANTITY_MISMATCH", `La cantidad de ${asset.name} no coincide con los equipos seleccionados.`);
    }
    return { assetId: asset.id, quantity, unitIds };
  }
  if ((input.unitIds ?? []).length > 0) {
    throw new DomainError("QUANTITY_MISMATCH", `${asset.name} se controla por cantidad.`);
  }
  return { assetId: asset.id, quantity: parsePositiveCount(input.quantity, `cantidad de ${asset.name}`), unitIds: [] };
}

function availabilityLine(
  asset: Asset,
  requested: bigint,
  available: bigint,
  shortage: bigint,
): AvailabilityLineDTO {
  return {
    assetId: asset.id,
    assetCode: asset.code,
    assetName: asset.name,
    controlUnit: asset.controlUnit,
    controlUnitLabel: ASSET_CONTROL_UNIT_LABELS[asset.controlUnit],
    requested: formatCount(requested),
    available: formatCount(available),
    shortage: formatCount(shortage),
    active: asset.active,
    ok: shortage === 0n,
  };
}

function prospect(asset: Asset, line: RequestedLine): AvailabilityLineDTO {
  if (!asset.active) return availabilityLine(asset, line.quantity, 0n, line.quantity);
  if (asset.controlMode === "individual") {
    const availableIds = asset.units.filter((unit) => unit.status === "available").map((unit) => unit.id);
    const missing = line.unitIds.filter((id) => !availableIds.includes(id));
    return availabilityLine(asset, line.quantity, BigInt(availableIds.length), BigInt(missing.length));
  }
  const available = availableOfAsset(asset);
  const shortage = line.quantity > available ? line.quantity - available : 0n;
  return availabilityLine(asset, line.quantity, available, shortage);
}

function holdCovers(asset: Asset, line: DispatchLine): AvailabilityLineDTO {
  if (asset.controlMode === "individual") {
    const missing = line.unitIds.filter((id) => asset.units.find((unit) => unit.id === id)?.status !== "reserved");
    const covered = line.quantity - BigInt(missing.length);
    return availabilityLine(asset, line.quantity, covered < 0n ? 0n : covered, BigInt(missing.length));
  }
  const shortage = asset.reserved >= line.quantity ? 0n : line.quantity - asset.reserved;
  const visible = availableOfAsset(asset) + (shortage === 0n ? line.quantity : asset.reserved);
  return availabilityLine(asset, line.quantity, visible, shortage);
}

function throwIfShort(lines: AvailabilityLineDTO[]): void {
  if (lines.every((line) => line.ok)) return;
  throw new DomainError("INSUFFICIENT_ASSET", "No hay disponibilidad suficiente para reservar este despacho.", 409, {
    shortages: lines
      .filter((line) => !line.ok)
      .map((line) => ({
        assetId: line.assetId,
        name: line.assetName,
        requested: line.requested,
        available: line.available,
        missing: line.shortage,
        unit: line.controlUnit,
      })),
  });
}

function releaseHold(asset: Asset, line: Pick<DispatchLine, "quantity" | "unitIds">): void {
  if (asset.controlMode === "individual") {
    for (const unitId of line.unitIds) {
      const unit = asset.units.find((item) => item.id === unitId);
      if (!unit || unit.status !== "reserved") {
        throw new DomainError("RESERVATION_MISMATCH", "La reserva del equipo no coincide con el despacho.");
      }
      unit.status = "available";
    }
    Object.assign(asset, balanceFromUnits(asset.units));
    return;
  }
  if (line.quantity > asset.reserved) {
    throw new DomainError("RESERVATION_MISMATCH", "La reserva del artículo no coincide con el despacho.");
  }
  asset.reserved -= line.quantity;
  availableOfAsset(asset);
}

function placeHold(asset: Asset, line: RequestedLine): void {
  if (!asset.active) throw new DomainError("ASSET_INACTIVE", `${asset.name} está inactivo y no se puede reservar.`);
  if (asset.controlMode === "individual") {
    for (const unitId of line.unitIds) {
      const unit = asset.units.find((item) => item.id === unitId);
      if (!unit || unit.status !== "available") {
        throw new DomainError("INSUFFICIENT_ASSET", `${asset.name}: el equipo seleccionado no está disponible.`);
      }
      unit.status = "reserved";
    }
    Object.assign(asset, balanceFromUnits(asset.units));
    return;
  }
  if (line.quantity > availableOfAsset(asset)) {
    throw new DomainError("INSUFFICIENT_ASSET", `No hay suficiente disponibilidad de ${asset.name}.`);
  }
  asset.reserved += line.quantity;
  availableOfAsset(asset);
}

function convertHold(asset: Asset, line: DispatchLine): void {
  if (asset.controlMode === "individual") {
    for (const unitId of line.unitIds) {
      const unit = asset.units.find((item) => item.id === unitId);
      if (!unit || unit.status !== "reserved") {
        throw new DomainError("RESERVATION_MISMATCH", "No se puede confirmar la salida: la reserva del equipo ya no está vigente.");
      }
      unit.status = "dispatched";
    }
    Object.assign(asset, balanceFromUnits(asset.units));
    return;
  }
  if (asset.reserved < line.quantity) {
    throw new DomainError("RESERVATION_MISMATCH", "No se puede confirmar la salida: la reserva ya no cubre el despacho.");
  }
  asset.reserved -= line.quantity;
  asset.dispatchedOutstanding += line.quantity;
  availableOfAsset(asset);
}

function snapshotLine(asset: Asset, line: RequestedLine): DispatchLine {
  return {
    assetId: asset.id,
    assetCode: asset.code,
    assetName: asset.name,
    controlMode: asset.controlMode,
    controlUnit: asset.controlUnit,
    quantity: line.quantity,
    unitIds: [...line.unitIds],
    returnedGood: 0n,
    returnedDamaged: 0n,
    lost: 0n,
  };
}

async function saveAssets(repo: Repo, assets: Map<string, Asset>): Promise<void> {
  for (const asset of [...assets.values()].sort((left, right) => left.id.localeCompare(right.id))) {
    asset.updatedAt = nowIso();
    await repo.saveAsset(syncAssetBalance(asset));
  }
}

function headerOf(input: DispatchInput, event: CateringEvent) {
  if (event.status === "cancelled") {
    throw new DomainError("EVENT_CANCELLED", "No se puede despachar menajería de un evento cancelado.");
  }
  return {
    eventId: event.id,
    eventCode: event.code,
    eventName: event.name,
    departureDate: assertDay(input.departureDate),
    deliveryResponsible: requiredText(input.deliveryResponsible, "responsable de entrega", 120),
    receptionResponsible: requiredText(input.receptionResponsible, "responsable de recepción", 120),
    notes: optionalText(input.notes, "observaciones", 2000),
  };
}

async function resolveLines(repo: Repo, inputs: DispatchLineInput[]) {
  if (inputs.length === 0) throw new DomainError("EMPTY_DISPATCH", "El despacho necesita al menos un artículo.");
  assertUniqueAssets(inputs);
  const assets = await loadAssets(repo, inputs.map((line) => line.assetId));
  const requested = inputs.map((line) => requestedFrom(line, assets.get(line.assetId)!));
  return { assets, requested };
}

function refreshStatus(dispatch: AssetDispatch): void {
  const pending = dispatch.lines.reduce((sum, line) => sum + pendingOfLine(line), 0n);
  const moved = dispatch.lines.some((line) => line.returnedGood + line.returnedDamaged + line.lost > 0n);
  let status: DispatchStatus = "issued";
  if (pending === 0n) status = "reconciled";
  else if (moved) status = "partial";
  dispatch.status = status;
}

function uniqueIds(ids: string[] | undefined): string[] {
  return [...new Set(ids ?? [])];
}

function parseReturnLine(asset: Asset, line: DispatchLine, input: ReturnLineInput): ParsedReturn {
  let good = 0n;
  let damaged = 0n;
  let lost = 0n;
  let goodUnitIds: string[] = [];
  let damagedUnitIds: string[] = [];
  let lostUnitIds: string[] = [];
  if (asset.controlMode === "individual") {
    goodUnitIds = uniqueIds(input.goodUnitIds);
    damagedUnitIds = uniqueIds(input.damagedUnitIds);
    lostUnitIds = uniqueIds(input.lostUnitIds);
    const all = [...goodUnitIds, ...damagedUnitIds, ...lostUnitIds];
    if (new Set(all).size !== all.length) {
      throw new DomainError("DUPLICATE_LINE", `Hay un equipo repetido en la devolución de ${asset.name}.`);
    }
    for (const unitId of all) {
      if (!line.unitIds.includes(unitId)) {
        throw new DomainError("UNIT_STATE", `Ese equipo no salió en el despacho de ${asset.name}.`);
      }
      const unit = asset.units.find((item) => item.id === unitId);
      if (!unit || unit.status !== "dispatched") {
        throw new DomainError("UNIT_STATE", `Ese equipo de ${asset.name} no está pendiente de devolución.`);
      }
    }
    good = BigInt(goodUnitIds.length);
    damaged = BigInt(damagedUnitIds.length);
    lost = BigInt(lostUnitIds.length);
    const declaredGood = parseCount(input.returnedGood ?? formatCount(good), `devueltas de ${asset.name}`);
    const declaredDamaged = parseCount(input.returnedDamaged ?? formatCount(damaged), `dañadas de ${asset.name}`);
    const declaredLost = parseCount(input.lost ?? formatCount(lost), `perdidas de ${asset.name}`);
    if (declaredGood !== good || declaredDamaged !== damaged || declaredLost !== lost) {
      throw new DomainError("QUANTITY_MISMATCH", `Las cantidades de ${asset.name} no coinciden con los equipos indicados.`);
    }
  } else {
    if ((input.goodUnitIds ?? []).length || (input.damagedUnitIds ?? []).length || (input.lostUnitIds ?? []).length) {
      throw new DomainError("QUANTITY_MISMATCH", `${asset.name} se concilia por cantidad.`);
    }
    good = parseCount(input.returnedGood ?? "0", `devueltas de ${asset.name}`);
    damaged = parseCount(input.returnedDamaged ?? "0", `dañadas de ${asset.name}`);
    lost = parseCount(input.lost ?? "0", `perdidas de ${asset.name}`);
  }
  if (good + damaged + lost > pendingOfLine(line)) {
    throw new DomainError(
      "RETURN_EXCEEDS",
      `La devolución de ${asset.name} supera lo que sigue pendiente (${formatCount(pendingOfLine(line))}).`,
    );
  }
  let lossReason: string | null = null;
  let lossResponsible: string | null = null;
  if (lost > 0n) {
    lossReason = requiredText(input.lossReason ?? "", "motivo de la pérdida", 500);
    lossResponsible = requiredText(input.lossResponsible ?? "", "responsable de la pérdida", 120);
  } else if ((input.lossReason ?? "").trim() || (input.lossResponsible ?? "").trim()) {
    throw new DomainError(
      "LOSS_JUSTIFICATION",
      "No registres motivo de pérdida si no confirmas unidades perdidas. Lo pendiente no se da de baja solo.",
    );
  }
  const damageNotes = optionalText(input.damageNotes, "observación del daño", 500);
  if (damaged === 0n && damageNotes) {
    throw new DomainError("DAMAGE_NOTES", "La observación de daño solo aplica si hay unidades dañadas.");
  }
  return {
    asset,
    line,
    good,
    damaged,
    lost,
    lossReason,
    lossResponsible,
    damageNotes,
    goodUnitIds,
    damagedUnitIds,
    lostUnitIds,
  };
}

function applyReturn(parsed: ParsedReturn): void {
  const { asset, line } = parsed;
  if (asset.controlMode === "individual") {
    const mark = (ids: string[], status: AssetUnitStatus) => {
      for (const unitId of ids) {
        const unit = asset.units.find((item) => item.id === unitId);
        if (!unit) throw new DomainError("UNIT_STATE", "No se encontró el equipo.");
        unit.status = status;
      }
    };
    mark(parsed.goodUnitIds, "available");
    mark(parsed.damagedUnitIds, "in_repair");
    mark(parsed.lostUnitIds, "written_off");
    Object.assign(asset, balanceFromUnits(asset.units));
  } else {
    const leaving = parsed.good + parsed.damaged + parsed.lost;
    if (leaving > asset.dispatchedOutstanding) {
      throw new DomainError("RETURN_EXCEEDS", "No se puede conciliar más de lo que sigue despachado.");
    }
    asset.dispatchedOutstanding -= leaving;
    asset.inRepair += parsed.damaged;
    asset.writtenOff += parsed.lost;
    availableOfAsset(asset);
  }
  line.returnedGood += parsed.good;
  line.returnedDamaged += parsed.damaged;
  line.lost += parsed.lost;
  pendingOfLine(line);
}

function bucketStatus(bucket: "good" | "damaged" | "lost"): AssetUnitStatus {
  if (bucket === "good") return "available";
  if (bucket === "damaged") return "in_repair";
  return "written_off";
}

function statusBucket(status: AssetUnitStatus): "good" | "damaged" | "lost" | null {
  if (status === "available") return "good";
  if (status === "in_repair") return "damaged";
  if (status === "written_off") return "lost";
  return null;
}

function absolute(value: bigint): bigint {
  return value < 0n ? -value : value;
}

async function trackReservation(
  repo: Repo,
  actor: Actor,
  operationId: string,
  dispatch: AssetDispatch,
  lines: DispatchLine[],
  action: "reserve" | "release_reservation",
  detail: string,
): Promise<void> {
  for (const line of lines) {
    await repo.addLogisticsMovement(
      movement(actor, operationId, {
        action,
        assetId: line.assetId,
        assetName: line.assetName,
        dispatchId: dispatch.id,
        dispatchCode: dispatch.code,
        eventId: dispatch.eventId,
        quantity: line.quantity,
        detail,
      }),
    );
  }
}

export async function listDispatchDTOs(repo: Repo): Promise<DispatchDTO[]> {
  const [dispatches, returns, corrections] = await Promise.all([
    repo.listDispatches(),
    repo.listAssetReturns(),
    repo.listAssetCorrections(),
  ]);
  return dispatches
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .map((dispatch) =>
      toDispatchDTO(
        dispatch,
        returns.filter((item) => item.dispatchId === dispatch.id),
        corrections.filter((item) => item.dispatchId === dispatch.id),
      ),
    );
}

export async function getDispatchDTO(repo: Repo, id: string): Promise<DispatchDTO> {
  return present(repo, await requireDispatch(repo, id));
}

export async function listLogisticsMovementDTOs(repo: Repo): Promise<LogisticsMovementDTO[]> {
  const movements = await repo.listLogisticsMovements();
  return movements.sort((left, right) => right.at.localeCompare(left.at)).map(toLogisticsDTO);
}

export async function getEventLogistics(repo: Repo, eventId: string): Promise<EventLogisticsDTO> {
  const event = await requireEvent(repo, eventId);
  const dispatches = (await listDispatchDTOs(repo)).filter((item) => item.eventId === event.id);
  const movements = (await listLogisticsMovementDTOs(repo)).filter((item) => item.eventId === event.id);
  const stored = (await repo.listDispatches()).filter((item) => item.eventId === event.id && item.status !== "cancelled");
  const buckets = new Map<string, {
    assetId: string;
    assetCode: string;
    assetName: string;
    controlUnit: DispatchLine["controlUnit"];
    reserved: bigint;
    dispatched: bigint;
    returnedGood: bigint;
    returnedDamaged: bigint;
    lost: bigint;
    pending: bigint;
  }>();
  for (const dispatch of stored) {
    for (const line of dispatch.lines) {
      const current = buckets.get(line.assetId) ?? {
        assetId: line.assetId,
        assetCode: line.assetCode,
        assetName: line.assetName,
        controlUnit: line.controlUnit,
        reserved: 0n,
        dispatched: 0n,
        returnedGood: 0n,
        returnedDamaged: 0n,
        lost: 0n,
        pending: 0n,
      };
      if (dispatch.status === "draft") current.reserved += line.quantity;
      else {
        current.dispatched += line.quantity;
        current.returnedGood += line.returnedGood;
        current.returnedDamaged += line.returnedDamaged;
        current.lost += line.lost;
        current.pending += pendingOfLine(line);
      }
      buckets.set(line.assetId, current);
    }
  }
  return {
    eventId: event.id,
    eventCode: event.code,
    eventName: event.name,
    dispatches,
    movements,
    material: [...buckets.values()]
      .map((item) => ({
        assetId: item.assetId,
        assetCode: item.assetCode,
        assetName: item.assetName,
        controlUnit: item.controlUnit,
        controlUnitLabel: ASSET_CONTROL_UNIT_LABELS[item.controlUnit],
        reserved: formatCount(item.reserved),
        dispatched: formatCount(item.dispatched),
        returnedGood: formatCount(item.returnedGood),
        returnedDamaged: formatCount(item.returnedDamaged),
        lost: formatCount(item.lost),
        pending: formatCount(item.pending),
      }))
      .sort((left, right) => left.assetName.localeCompare(right.assetName, "es")),
  };
}

export async function checkAvailability(
  repo: Repo,
  input: { lines?: DispatchLineInput[]; dispatchId?: string },
): Promise<AvailabilityDTO> {
  if (input.dispatchId) {
    const dispatch = await requireDispatch(repo, input.dispatchId);
    if (dispatch.status !== "draft") {
      const lines = dispatch.lines.map((line) =>
        availabilityLine(
          {
            id: line.assetId,
            code: line.assetCode,
            name: line.assetName,
            controlUnit: line.controlUnit,
            active: dispatch.status !== "cancelled",
          } as Asset,
          line.quantity,
          line.quantity,
          dispatch.status === "cancelled" ? line.quantity : 0n,
        ),
      );
      return { ok: dispatch.status !== "cancelled", lines };
    }
    const assets = await loadAssets(repo, dispatch.lines.map((line) => line.assetId));
    const lines = dispatch.lines.map((line) => holdCovers(assets.get(line.assetId)!, line));
    return { ok: lines.every((line) => line.ok), lines };
  }
  const { assets, requested } = await resolveLines(repo, input.lines ?? []);
  const lines = requested.map((line) => prospect(assets.get(line.assetId)!, line));
  return { ok: lines.every((line) => line.ok), lines };
}

export async function prepareDispatch(repo: Repo, actor: Actor, input: DispatchInput): Promise<DispatchDTO> {
  assertPermission(actor, "asset.dispatch");
  const operationId = assertOperationId(input.operationId);
  const replayed = await replay<DispatchDTO>(repo, operationId, "dispatch.prepare");
  if (replayed) return replayed;
  const event = await requireEvent(repo, input.eventId);
  const header = headerOf(input, event);
  const { assets, requested } = await resolveLines(repo, input.lines);
  throwIfShort(requested.map((line) => prospect(assets.get(line.assetId)!, line)));
  for (const line of requested) placeHold(assets.get(line.assetId)!, line);
  const id = createId();
  const code = await claimFreshCode(repo, "dispatch", input.code, id);
  const now = nowIso();
  const dispatch: AssetDispatch = {
    id,
    code,
    ...header,
    status: "draft",
    lines: requested.map((line) => snapshotLine(assets.get(line.assetId)!, line)),
    registeredByUserId: actor.userId,
    registeredByName: actor.name,
    issueOperationId: null,
    closeOperationId: null,
    issuedAt: null,
    closedAt: null,
    cancelledAt: null,
    createdAt: now,
    updatedAt: now,
  };
  await saveAssets(repo, assets);
  await repo.saveDispatch(dispatch);
  await trackReservation(repo, actor, operationId, dispatch, dispatch.lines, "reserve", `Reservó unidades para el despacho ${dispatch.code}.`);
  const dto = await present(repo, dispatch);
  await commitOperation(repo, operationId, "dispatch.prepare", dispatch.id, actor, dto);
  await writeAudit(
    repo,
    actor,
    "dispatch.prepare",
    "dispatch",
    dispatch.id,
    operationId,
    `Preparó el despacho ${dispatch.code} para ${dispatch.eventName}. La reserva redujo la disponibilidad.`,
  );
  return dto;
}

export async function updateDraftDispatch(repo: Repo, actor: Actor, dispatchId: string, input: DispatchInput): Promise<DispatchDTO> {
  assertPermission(actor, "asset.dispatch");
  const operationId = assertOperationId(input.operationId);
  const replayed = await replay<DispatchDTO>(repo, operationId, "dispatch.update", dispatchId);
  if (replayed) return replayed;
  const current = await requireDispatch(repo, dispatchId);
  if (current.status !== "draft") {
    throw new DomainError("DISPATCH_LOCKED", "Un despacho confirmado no se edita. Registra una corrección auditada.", 409);
  }
  const event = await requireEvent(repo, input.eventId);
  if (event.id !== current.eventId) throw new DomainError("EVENT_LOCKED", "No se cambia el evento de un despacho ya creado.");
  const header = headerOf(input, event);
  const { assets, requested } = await resolveLines(repo, input.lines);
  const missing = current.lines.map((line) => line.assetId).filter((id) => !assets.has(id));
  for (const [id, asset] of await loadAssets(repo, missing)) assets.set(id, asset);
  for (const line of current.lines) releaseHold(assets.get(line.assetId)!, line);
  throwIfShort(requested.map((line) => prospect(assets.get(line.assetId)!, line)));
  for (const line of requested) placeHold(assets.get(line.assetId)!, line);
  let code = current.code;
  if (input.code.trim().toUpperCase() !== current.code) {
    await repo.releaseCode("dispatch", current.code, current.id);
    code = await claimFreshCode(repo, "dispatch", input.code, current.id);
  }
  const next: AssetDispatch = {
    ...current,
    ...header,
    code,
    lines: requested.map((line) => snapshotLine(assets.get(line.assetId)!, line)),
    updatedAt: nowIso(),
  };
  await saveAssets(repo, assets);
  await repo.saveDispatch(next);
  await trackReservation(repo, actor, operationId, next, current.lines, "release_reservation", `Liberó la reserva anterior del despacho ${next.code}.`);
  await trackReservation(repo, actor, operationId, next, next.lines, "reserve", `Volvió a reservar para el despacho ${next.code}.`);
  const dto = await present(repo, next);
  await commitOperation(repo, operationId, "dispatch.update", next.id, actor, dto);
  await writeAudit(repo, actor, "dispatch.update", "dispatch", next.id, operationId, `Actualizó el borrador ${next.code}.`);
  return dto;
}

export async function cancelDraftDispatch(repo: Repo, actor: Actor, dispatchId: string, operationIdInput: string): Promise<DispatchDTO> {
  assertPermission(actor, "asset.dispatch");
  const operationId = assertOperationId(operationIdInput);
  const replayed = await replay<DispatchDTO>(repo, operationId, "dispatch.cancel", dispatchId);
  if (replayed) return replayed;
  const dispatch = await requireDispatch(repo, dispatchId);
  if (dispatch.status === "cancelled") throw new DomainError("DISPATCH_CANCELLED", "Ese borrador ya fue anulado.", 409);
  if (dispatch.status !== "draft") throw new DomainError("DISPATCH_LOCKED", "No se anula un despacho confirmado.", 409);
  const assets = await loadAssets(repo, dispatch.lines.map((line) => line.assetId));
  for (const line of dispatch.lines) releaseHold(assets.get(line.assetId)!, line);
  dispatch.status = "cancelled";
  dispatch.cancelledAt = nowIso();
  dispatch.updatedAt = dispatch.cancelledAt;
  await saveAssets(repo, assets);
  await repo.saveDispatch(dispatch);
  await trackReservation(repo, actor, operationId, dispatch, dispatch.lines, "release_reservation", `Anuló el borrador ${dispatch.code} y liberó la reserva.`);
  const dto = await present(repo, dispatch);
  await commitOperation(repo, operationId, "dispatch.cancel", dispatch.id, actor, dto);
  await writeAudit(repo, actor, "dispatch.cancel", "dispatch", dispatch.id, operationId, `Anuló el borrador ${dispatch.code}.`);
  return dto;
}

export async function issueDispatch(repo: Repo, actor: Actor, dispatchId: string, operationIdInput: string): Promise<DispatchDTO> {
  assertPermission(actor, "asset.dispatch");
  const operationId = assertOperationId(operationIdInput);
  const replayed = await replay<DispatchDTO>(repo, operationId, "dispatch.issue", dispatchId);
  if (replayed) return replayed;
  const dispatch = await requireDispatch(repo, dispatchId);
  if (dispatch.status !== "draft") throw new DomainError("DISPATCH_ALREADY_ISSUED", "Ese despacho ya fue confirmado.", 409);
  const assets = await loadAssets(repo, dispatch.lines.map((line) => line.assetId));
  for (const line of dispatch.lines) convertHold(assets.get(line.assetId)!, line);
  const now = nowIso();
  dispatch.status = "issued";
  dispatch.issueOperationId = operationId;
  dispatch.issuedAt = now;
  dispatch.updatedAt = now;
  await saveAssets(repo, assets);
  await repo.saveDispatch(dispatch);
  for (const line of dispatch.lines) {
    await repo.addLogisticsMovement(
      movement(actor, operationId, {
        action: "dispatch_out",
        assetId: line.assetId,
        assetName: line.assetName,
        dispatchId: dispatch.id,
        dispatchCode: dispatch.code,
        eventId: dispatch.eventId,
        quantity: line.quantity,
        detail: `Confirmó la salida de ${formatCount(line.quantity)} en el despacho ${dispatch.code}.`,
      }),
    );
  }
  const dto = await present(repo, dispatch);
  await commitOperation(repo, operationId, "dispatch.issue", dispatch.id, actor, dto);
  await writeAudit(
    repo,
    actor,
    "dispatch.issue",
    "dispatch",
    dispatch.id,
    operationId,
    `Confirmó el despacho ${dispatch.code} hacia ${dispatch.eventName}. Quien registra: ${actor.name}.`,
  );
  return dto;
}

export async function registerReturn(
  repo: Repo,
  actor: Actor,
  dispatchId: string,
  input: { operationId: string; notes?: string | null; lines: ReturnLineInput[] },
): Promise<DispatchDTO> {
  assertPermission(actor, "asset.return");
  const operationId = assertOperationId(input.operationId);
  const replayed = await replay<DispatchDTO>(repo, operationId, "dispatch.return", dispatchId);
  if (replayed) return replayed;
  const dispatch = await requireDispatch(repo, dispatchId);
  if (dispatch.status !== "issued" && dispatch.status !== "partial") {
    throw new DomainError("DISPATCH_LOCKED", "Solo se registran devoluciones sobre un despacho confirmado que todavía tiene pendientes.", 409);
  }
  assertUniqueAssets(input.lines);
  const assets = await loadAssets(repo, input.lines.map((line) => line.assetId));
  const parsed: ParsedReturn[] = [];
  for (const inputLine of input.lines) {
    const line = dispatch.lines.find((item) => item.assetId === inputLine.assetId);
    if (!line) throw new DomainError("NOT_ON_DISPATCH", "Ese artículo no pertenece a este despacho.");
    const outcome = parseReturnLine(assets.get(inputLine.assetId)!, line, inputLine);
    if (outcome.good + outcome.damaged + outcome.lost === 0n) continue;
    parsed.push(outcome);
  }
  if (parsed.length === 0) throw new DomainError("EMPTY_RETURN", "Indica al menos una cantidad devuelta, dañada o perdida.");
  for (const outcome of parsed.sort((left, right) => left.asset.id.localeCompare(right.asset.id))) applyReturn(outcome);
  refreshStatus(dispatch);
  dispatch.updatedAt = nowIso();
  const record: AssetReturn = {
    id: createId(),
    dispatchId: dispatch.id,
    notes: optionalText(input.notes, "observaciones", 2000),
    registeredByUserId: actor.userId,
    registeredByName: actor.name,
    operationId,
    createdAt: dispatch.updatedAt,
    lines: parsed.map((outcome): AssetReturnLine => ({
      assetId: outcome.asset.id,
      assetName: outcome.asset.name,
      returnedGood: outcome.good,
      returnedDamaged: outcome.damaged,
      lost: outcome.lost,
      lossReason: outcome.lossReason,
      lossResponsible: outcome.lossResponsible,
      damageNotes: outcome.damageNotes,
      goodUnitIds: outcome.goodUnitIds,
      damagedUnitIds: outcome.damagedUnitIds,
      lostUnitIds: outcome.lostUnitIds,
    })),
  };
  await saveAssets(repo, assets);
  await repo.saveDispatch(dispatch);
  await repo.addAssetReturn(record);
  for (const outcome of parsed) {
    const base = {
      assetId: outcome.asset.id,
      assetName: outcome.asset.name,
      dispatchId: dispatch.id,
      dispatchCode: dispatch.code,
      eventId: dispatch.eventId,
    };
    if (outcome.good > 0n) {
      await repo.addLogisticsMovement(movement(actor, operationId, {
        ...base,
        action: "return_good",
        quantity: outcome.good,
        detail: `Devolvió ${formatCount(outcome.good)} en buen estado. Volvieron a estar disponibles.`,
      }));
    }
    if (outcome.damaged > 0n) {
      await repo.addLogisticsMovement(movement(actor, operationId, {
        ...base,
        action: "return_damaged",
        quantity: outcome.damaged,
        detail: outcome.damageNotes ? `Pasaron a reparación. ${outcome.damageNotes}` : "Pasaron a reparación y no están disponibles.",
      }));
    }
    if (outcome.lost > 0n) {
      await repo.addLogisticsMovement(movement(actor, operationId, {
        ...base,
        action: "return_lost",
        quantity: outcome.lost,
        detail: `Pérdida confirmada. Motivo: ${outcome.lossReason}. Responsable: ${outcome.lossResponsible}.`,
      }));
    }
  }
  const dto = await present(repo, dispatch);
  await commitOperation(repo, operationId, "dispatch.return", dispatch.id, actor, dto);
  await writeAudit(
    repo,
    actor,
    "dispatch.return",
    "dispatch",
    dispatch.id,
    operationId,
    `Registró una devolución del despacho ${dispatch.code}. Estado: ${dispatch.status}.`,
  );
  const damaged = parsed.filter((item) => item.damaged > 0n);
  if (damaged.length > 0) {
    await writeAudit(
      repo,
      actor,
      "dispatch.damage",
      "dispatch",
      dispatch.id,
      operationId,
      `Registró daño en ${damaged.map((item) => `${item.asset.name} (${formatCount(item.damaged)})`).join(", ")}. No volvieron al disponible.`,
    );
  }
  for (const item of parsed.filter((outcome) => outcome.lost > 0n)) {
    await writeAudit(
      repo,
      actor,
      "dispatch.loss",
      "dispatch",
      dispatch.id,
      operationId,
      `Registró la pérdida de ${formatCount(item.lost)} ${item.asset.controlUnit} de ${item.asset.name}. Motivo: ${item.lossReason}. Responsable: ${item.lossResponsible}.`,
    );
  }
  return dto;
}

export async function closeDispatch(repo: Repo, actor: Actor, dispatchId: string, operationIdInput: string): Promise<DispatchDTO> {
  assertPermission(actor, "asset.return");
  const operationId = assertOperationId(operationIdInput);
  const replayed = await replay<DispatchDTO>(repo, operationId, "dispatch.close", dispatchId);
  if (replayed) return replayed;
  const dispatch = await requireDispatch(repo, dispatchId);
  if (dispatch.status === "closed") throw new DomainError("DISPATCH_CLOSED", "Ese despacho ya está cerrado.", 409);
  if (dispatch.status !== "reconciled") {
    throw new DomainError("DISPATCH_PENDING", "El despacho sigue abierto: todavía hay cantidades pendientes de conciliación.", 409);
  }
  dispatch.status = "closed";
  dispatch.closeOperationId = operationId;
  dispatch.closedAt = nowIso();
  dispatch.updatedAt = dispatch.closedAt;
  await repo.saveDispatch(dispatch);
  const dto = await present(repo, dispatch);
  await commitOperation(repo, operationId, "dispatch.close", dispatch.id, actor, dto);
  await writeAudit(repo, actor, "dispatch.close", "dispatch", dispatch.id, operationId, `Cerró el despacho ${dispatch.code}. El historial queda conservado.`);
  return dto;
}

export async function correctDispatch(repo: Repo, actor: Actor, dispatchId: string, input: CorrectionInput): Promise<DispatchDTO> {
  assertPermission(actor, "asset.correct");
  const operationId = assertOperationId(input.operationId);
  const replayed = await replay<DispatchDTO>(repo, operationId, "dispatch.correct", dispatchId);
  if (replayed) return replayed;
  const dispatch = await requireDispatch(repo, dispatchId);
  if (dispatch.status === "draft" || dispatch.status === "cancelled") {
    throw new DomainError("DISPATCH_LOCKED", "Corrige solo despachos que ya fueron confirmados.", 409);
  }
  const line = dispatch.lines.find((item) => item.assetId === input.assetId);
  if (!line) throw new DomainError("NOT_ON_DISPATCH", "Ese artículo no pertenece a este despacho.");
  const reason = requiredText(input.reason, "motivo", 500);
  const assets = await loadAssets(repo, [line.assetId]);
  const asset = assets.get(line.assetId)!;
  const goodDelta = parseSignedCount(input.goodDelta, "ajuste de buen estado");
  const damagedDelta = parseSignedCount(input.damagedDelta, "ajuste de daño");
  const lostDelta = parseSignedCount(input.lostDelta, "ajuste de pérdida");
  if (goodDelta + damagedDelta + lostDelta !== 0n) {
    throw new DomainError("CORRECTION_UNBALANCED", "Una corrección reclasifica unidades ya conciliadas. La suma de los ajustes debe ser cero.");
  }
  if (goodDelta === 0n && damagedDelta === 0n && lostDelta === 0n) {
    throw new DomainError("EMPTY_CORRECTION", "La corrección no cambia ninguna cantidad.");
  }
  const moves = input.unitMoves ?? [];
  if (asset.controlMode === "individual") {
    if (moves.length === 0) throw new DomainError("UNITS_REQUIRED", "Indica qué equipos cambia la corrección.");
    if (new Set(moves.map((move) => move.unitId)).size !== moves.length) {
      throw new DomainError("DUPLICATE_LINE", "Hay un equipo repetido en la corrección.");
    }
    let computedGood = 0n;
    let computedDamaged = 0n;
    let computedLost = 0n;
    for (const move of moves) {
      if (!line.unitIds.includes(move.unitId)) throw new DomainError("UNIT_STATE", "Ese equipo no pertenece a la línea del despacho.");
      const unit = asset.units.find((item) => item.id === move.unitId);
      const from = unit ? statusBucket(unit.status) : null;
      if (!unit || !from) {
        throw new DomainError("CORRECTION_REJECTED", "Solo se reclasifican equipos ya conciliados. Si sigue despachado, registra una devolución.");
      }
      if (from === "good") computedGood -= 1n;
      if (from === "damaged") computedDamaged -= 1n;
      if (from === "lost") computedLost -= 1n;
      if (move.to === "good") computedGood += 1n;
      if (move.to === "damaged") computedDamaged += 1n;
      if (move.to === "lost") computedLost += 1n;
      unit.status = bucketStatus(move.to);
    }
    if (computedGood !== goodDelta || computedDamaged !== damagedDelta || computedLost !== lostDelta) {
      throw new DomainError("QUANTITY_MISMATCH", "Los ajustes no coinciden con los equipos indicados.");
    }
    Object.assign(asset, balanceFromUnits(asset.units));
  } else if (moves.length > 0) {
    throw new DomainError("QUANTITY_MISMATCH", "Este artículo se corrige por cantidad.");
  } else {
    if (asset.inRepair + damagedDelta < 0n || asset.writtenOff + lostDelta < 0n) {
      throw new DomainError("CORRECTION_REJECTED", "La corrección dejaría un saldo negativo. Si ya se liberó de reparación, esa salida no se reescribe.");
    }
    asset.inRepair += damagedDelta;
    asset.writtenOff += lostDelta;
    availableOfAsset(asset);
  }
  if (line.returnedGood + goodDelta < 0n || line.returnedDamaged + damagedDelta < 0n || line.lost + lostDelta < 0n) {
    throw new DomainError("CORRECTION_REJECTED", "La corrección no puede dejar una conciliación negativa.");
  }
  line.returnedGood += goodDelta;
  line.returnedDamaged += damagedDelta;
  line.lost += lostDelta;
  pendingOfLine(line);
  let lossReason: string | null = null;
  let lossResponsible: string | null = null;
  if (lostDelta > 0n) {
    lossReason = requiredText(input.lossReason ?? "", "motivo de la pérdida", 500);
    lossResponsible = requiredText(input.lossResponsible ?? "", "responsable de la pérdida", 120);
  }
  const now = nowIso();
  const correction: AssetCorrection = {
    id: createId(),
    dispatchId: dispatch.id,
    assetId: asset.id,
    assetName: asset.name,
    reason,
    goodDelta,
    damagedDelta,
    lostDelta,
    lossReason,
    lossResponsible,
    operationId,
    registeredByUserId: actor.userId,
    registeredByName: actor.name,
    createdAt: now,
  };
  dispatch.updatedAt = now;
  await saveAssets(repo, assets);
  await repo.saveDispatch(dispatch);
  await repo.addAssetCorrection(correction);
  await repo.addLogisticsMovement(movement(actor, operationId, {
    action: "correction",
    assetId: asset.id,
    assetName: asset.name,
    dispatchId: dispatch.id,
    dispatchCode: dispatch.code,
    eventId: dispatch.eventId,
    quantity: (absolute(goodDelta) + absolute(damagedDelta) + absolute(lostDelta)) / 2n,
    detail: `Corrección de ${asset.name}. Buen estado ${formatCount(goodDelta)}, daño ${formatCount(damagedDelta)}, pérdida ${formatCount(lostDelta)}. Motivo: ${reason}.`,
  }));
  const dto = await present(repo, dispatch);
  await commitOperation(repo, operationId, "dispatch.correct", dispatch.id, actor, dto);
  await writeAudit(
    repo,
    actor,
    "dispatch.correct",
    "dispatch",
    dispatch.id,
    operationId,
    `Corrigió la conciliación de ${asset.name} en el despacho ${dispatch.code}. Motivo: ${reason}.`,
  );
  return dto;
}
