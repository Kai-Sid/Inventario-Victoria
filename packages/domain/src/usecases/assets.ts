import { balanceFromUnits, formatCount, parsePositiveCount, syncAssetBalance } from "../assets.js";
import { toAssetDTO, type AssetDTO } from "../asset-dto.js";
import { DomainError } from "../errors.js";
import { createId, nowIso } from "../ids.js";
import { ASSET_CATEGORIES, ASSET_CONTROL_UNITS } from "../labels.js";
import { assertPermission } from "../permissions.js";
import type { Repo } from "../repo.js";
import type {
  Actor,
  Asset,
  AssetCategory,
  AssetControlMode,
  AssetControlUnit,
  LogisticsMovement,
} from "../types.js";
import {
  assertOperationId,
  claimFreshCode,
  commitOperation,
  optionalText,
  replay,
  requiredText,
  writeAudit,
} from "./common.js";

export interface AssetInput {
  operationId: string;
  code: string;
  name: string;
  category: string;
  controlMode: AssetControlMode;
  controlUnit: string;
  totalRegistered?: string;
  units?: Array<{ code: string }>;
  location?: string | null;
  notes?: string | null;
}

export interface AssetUpdateInput {
  operationId: string;
  code?: string;
  name?: string;
  category?: string;
  controlUnit?: string;
  totalRegistered?: string;
  addUnits?: Array<{ code: string }>;
  location?: string | null;
  notes?: string | null;
  active?: boolean;
}

function assertCategory(value: string): AssetCategory {
  if (!(ASSET_CATEGORIES as readonly string[]).includes(value)) {
    throw new DomainError("INVALID_CATEGORY", "Elige una categoría de menajería o mobiliario.");
  }
  return value as AssetCategory;
}

function assertControlUnit(value: string): AssetControlUnit {
  if (!(ASSET_CONTROL_UNITS as readonly string[]).includes(value)) {
    throw new DomainError("INVALID_UNIT", "La unidad de control debe ser unidad, par, juego o equipo.");
  }
  return value as AssetControlUnit;
}

async function requireAsset(repo: Repo, id: string): Promise<Asset> {
  const asset = await repo.getAsset(id);
  if (!asset) throw new DomainError("NOT_FOUND", "No se encontró el artículo.", 404);
  return asset;
}

export async function listAssetDTOs(repo: Repo): Promise<AssetDTO[]> {
  const assets = await repo.listAssets();
  return assets
    .sort((left, right) => left.name.localeCompare(right.name, "es"))
    .map((asset) => toAssetDTO(syncAssetBalance(asset)));
}

export async function getAssetDTO(repo: Repo, id: string): Promise<AssetDTO> {
  return toAssetDTO(syncAssetBalance(await requireAsset(repo, id)));
}

export async function createAsset(repo: Repo, actor: Actor, input: AssetInput): Promise<AssetDTO> {
  assertPermission(actor, "asset.write");
  const operationId = assertOperationId(input.operationId);
  const replayed = await replay<AssetDTO>(repo, operationId, "asset.create");
  if (replayed) return replayed;

  const id = createId();
  const code = await claimFreshCode(repo, "asset", input.code, id);
  const now = nowIso();
  const category = assertCategory(input.category);
  const controlUnit = assertControlUnit(input.controlUnit);
  const name = requiredText(input.name, "nombre", 120);
  let asset: Asset = {
    id,
    code,
    name,
    category,
    controlMode: input.controlMode,
    controlUnit,
    totalRegistered: 0n,
    reserved: 0n,
    dispatchedOutstanding: 0n,
    inRepair: 0n,
    writtenOff: 0n,
    active: true,
    location: optionalText(input.location, "ubicación", 120),
    notes: optionalText(input.notes, "observaciones", 2000),
    units: [],
    createdAt: now,
    updatedAt: now,
  };

  if (input.controlMode === "individual") {
    const requested = input.units ?? [];
    if (requested.length === 0) {
      throw new DomainError(
        "UNITS_REQUIRED",
        "Un equipo de identificación individual necesita al menos un código.",
      );
    }
    if (input.totalRegistered !== undefined && input.totalRegistered.trim() !== "") {
      throw new DomainError(
        "CONTROL_MODE",
        "La cantidad de un equipo individual sale de sus códigos. No envíes una cantidad total.",
      );
    }
    const seen = new Set<string>();
    for (const requestedUnit of requested) {
      const unitId = createId();
      const unitCode = await claimFreshCode(repo, "asset-unit", requestedUnit.code, unitId);
      if (seen.has(unitCode)) {
        throw new DomainError("CODE_TAKEN", `El código ${unitCode} está repetido.`, 409);
      }
      seen.add(unitCode);
      asset.units.push({ id: unitId, code: unitCode, status: "available" });
    }
    asset = syncAssetBalance(asset);
  } else if (input.controlMode === "quantity") {
    if ((input.units ?? []).length > 0) {
      throw new DomainError("CONTROL_MODE", "Un artículo por cantidad no lleva identificadores individuales.");
    }
    asset.totalRegistered = parsePositiveCount(input.totalRegistered ?? "", "cantidad total");
    asset = syncAssetBalance(asset);
  } else {
    throw new DomainError("CONTROL_MODE", "El modo de control no es válido.");
  }

  await repo.saveAsset(asset);
  const dto = toAssetDTO(asset);
  await commitOperation(repo, operationId, "asset.create", asset.id, actor, dto);
  await writeAudit(
    repo,
    actor,
    "asset.create",
    "asset",
    asset.id,
    operationId,
    `Registró ${asset.name} (${asset.code}): ${dto.totalRegistered} ${asset.controlUnit}. Disponible calculado: ${dto.available}.`,
  );
  return dto;
}

export async function updateAsset(repo: Repo, actor: Actor, assetId: string, input: AssetUpdateInput): Promise<AssetDTO> {
  assertPermission(actor, "asset.write");
  const operationId = assertOperationId(input.operationId);
  const replayed = await replay<AssetDTO>(repo, operationId, "asset.update", assetId);
  if (replayed) return replayed;

  const current = syncAssetBalance(await requireAsset(repo, assetId));
  let code = current.code;
  if (input.code && input.code.trim() && input.code.trim().toUpperCase() !== current.code) {
    await repo.releaseCode("asset", current.code, current.id);
    code = await claimFreshCode(repo, "asset", input.code, current.id);
  }

  const next: Asset = {
    ...current,
    code,
    name: input.name === undefined ? current.name : requiredText(input.name, "nombre", 120),
    category: input.category === undefined ? current.category : assertCategory(input.category),
    controlUnit: input.controlUnit === undefined ? current.controlUnit : assertControlUnit(input.controlUnit),
    location: input.location === undefined ? current.location : optionalText(input.location, "ubicación", 120),
    notes: input.notes === undefined ? current.notes : optionalText(input.notes, "observaciones", 2000),
    active: input.active ?? current.active,
    units: current.units.map((unit) => ({ ...unit })),
    updatedAt: nowIso(),
  };

  if (next.controlMode === "quantity" && input.totalRegistered !== undefined) {
    const total = parsePositiveCount(input.totalRegistered, "cantidad total");
    const committed = next.reserved + next.dispatchedOutstanding + next.inRepair + next.writtenOff;
    if (total < committed) {
      throw new DomainError(
        "ASSET_BALANCE",
        "La cantidad registrada no puede ser menor que lo reservado, despachado, en reparación o dado de baja.",
      );
    }
    next.totalRegistered = total;
  }
  if (next.controlMode === "individual" && input.totalRegistered !== undefined) {
    throw new DomainError(
      "CONTROL_MODE",
      "La cantidad de un equipo individual se calcula con sus identificadores.",
    );
  }
  if (next.controlMode === "quantity" && (input.addUnits ?? []).length > 0) {
    throw new DomainError("CONTROL_MODE", "Este artículo no admite identificadores individuales.");
  }
  if (next.controlMode === "individual") {
    for (const requestedUnit of input.addUnits ?? []) {
      const unitId = createId();
      const unitCode = await claimFreshCode(repo, "asset-unit", requestedUnit.code, unitId);
      next.units.push({ id: unitId, code: unitCode, status: "available" });
    }
  }

  const saved = syncAssetBalance(next);
  await repo.saveAsset(saved);
  const dto = toAssetDTO(saved);
  await commitOperation(repo, operationId, "asset.update", saved.id, actor, dto);
  const outstanding =
    !saved.active && (saved.reserved > 0n || saved.dispatchedOutstanding > 0n)
      ? " Sigue reservado o despachado; eso no se borra al desactivar."
      : "";
  await writeAudit(
    repo,
    actor,
    "asset.update",
    "asset",
    saved.id,
    operationId,
    `Actualizó ${saved.name} (${saved.code}). Disponible calculado: ${dto.available}.${outstanding}`,
  );
  return dto;
}

export async function releaseAssetRepair(
  repo: Repo,
  actor: Actor,
  assetId: string,
  input: { operationId: string; quantity?: string; unitIds?: string[]; notes?: string | null },
): Promise<AssetDTO> {
  assertPermission(actor, "asset.write");
  const operationId = assertOperationId(input.operationId);
  const replayed = await replay<AssetDTO>(repo, operationId, "asset.repair_release", assetId);
  if (replayed) return replayed;

  const asset = syncAssetBalance(await requireAsset(repo, assetId));
  const notes = optionalText(input.notes, "observaciones", 500);
  let released = 0n;

  if (asset.controlMode === "individual") {
    const unitIds = input.unitIds ?? [];
    if (unitIds.length === 0) {
      throw new DomainError("UNITS_REQUIRED", "Indica qué equipos salen de reparación.");
    }
    const unique = new Set(unitIds);
    if (unique.size !== unitIds.length) {
      throw new DomainError("DUPLICATE_LINE", "Hay un equipo repetido en la liberación.");
    }
    for (const unitId of unitIds) {
      const unit = asset.units.find((item) => item.id === unitId);
      if (!unit || unit.status !== "in_repair") {
        throw new DomainError("REPAIR_STATE", "Solo se liberan equipos que están en reparación.");
      }
      unit.status = "available";
    }
    released = BigInt(unitIds.length);
    Object.assign(asset, balanceFromUnits(asset.units));
  } else {
    released = parsePositiveCount(input.quantity ?? "", "cantidad a liberar");
    if ((input.unitIds ?? []).length > 0) {
      throw new DomainError("CONTROL_MODE", "Este artículo se libera por cantidad.");
    }
    if (released > asset.inRepair) {
      throw new DomainError("REPAIR_STATE", "No hay tantas unidades en reparación.");
    }
    asset.inRepair -= released;
  }

  asset.updatedAt = nowIso();
  const saved = syncAssetBalance(asset);
  await repo.saveAsset(saved);
  await repo.addLogisticsMovement(movement(actor, operationId, {
    action: "repair_release",
    assetId: saved.id,
    assetName: saved.name,
    dispatchId: null,
    dispatchCode: null,
    eventId: null,
    quantity: released,
    detail: notes ? `Volvieron a estar disponibles. ${notes}` : "Volvieron a estar disponibles después de la revisión.",
  }));
  const dto = toAssetDTO(saved);
  await commitOperation(repo, operationId, "asset.repair_release", saved.id, actor, dto);
  await writeAudit(
    repo,
    actor,
    "asset.repair_release",
    "asset",
    saved.id,
    operationId,
    `Liberó ${formatCount(released)} ${saved.controlUnit} de ${saved.name}. Disponible calculado: ${dto.available}.`,
  );
  return dto;
}

export function movement(
  actor: Actor,
  operationId: string,
  input: Omit<LogisticsMovement, "id" | "at" | "userId" | "userName" | "operationId">,
): LogisticsMovement {
  return {
    id: createId(),
    at: nowIso(),
    userId: actor.userId,
    userName: actor.name,
    operationId,
    ...input,
  };
}
