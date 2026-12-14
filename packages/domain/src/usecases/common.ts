import { divRound } from "../decimal.js";
import { DomainError } from "../errors.js";
import { createId, normalizeCode, nowIso } from "../ids.js";
import { parseMoney } from "../money.js";
import type { Repo } from "../repo.js";
import type { Actor, AuditEntry, CodeKind, Ingredient } from "../types.js";
import { QTY_SCALE, UNITS, assertCompatible, type BaseUnitCode, type UnitCode } from "../units.js";

export function assertOperationId(operationId: string): string {
  const value = operationId.trim();
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(value)) {
    throw new DomainError(
      "INVALID_OPERATION",
      "El identificador de operación debe tener entre 8 y 80 caracteres (letras, números, guion o guion bajo).",
    );
  }
  return value;
}

export async function replay<T>(
  repo: Repo,
  operationId: string,
  type: string,
  entityId?: string,
): Promise<T | null> {
  const existing = await repo.getOperation(operationId);
  if (!existing) return null;
  if (existing.type !== type || (entityId !== undefined && existing.entityId !== entityId)) {
    throw new DomainError(
      "OPERATION_CONFLICT",
      "Ese identificador de operación ya se usó en otra acción. Genera uno nuevo para un intento distinto.",
      409,
    );
  }
  return existing.result as T;
}

export async function commitOperation(
  repo: Repo,
  operationId: string,
  type: string,
  entityId: string,
  actor: Actor,
  result: unknown,
): Promise<void> {
  await repo.saveOperation({
    id: operationId,
    type,
    entityId,
    actorUserId: actor.userId,
    createdAt: nowIso(),
    result,
  });
}

export async function writeAudit(
  repo: Repo,
  actor: Actor,
  action: string,
  entityType: string,
  entityId: string,
  operationId: string | null,
  summary: string,
): Promise<void> {
  const entry: AuditEntry = {
    id: createId(),
    at: nowIso(),
    actorUserId: actor.userId,
    actorName: actor.name,
    action,
    entityType,
    entityId,
    operationId,
    summary,
  };
  await repo.addAudit(entry);
}

export function requiredText(value: string, field: string, max: number): string {
  const text = value.trim();
  if (!text) {
    throw new DomainError("REQUIRED", `Completa el campo ${field}.`);
  }
  if (text.length > max) {
    throw new DomainError("TOO_LONG", `${field} admite como máximo ${max} caracteres.`);
  }
  return text;
}

export function optionalText(value: string | null | undefined, field: string, max: number): string | null {
  const text = (value ?? "").trim();
  if (!text) return null;
  if (text.length > max) {
    throw new DomainError("TOO_LONG", `${field} admite como máximo ${max} caracteres.`);
  }
  return text;
}

export async function claimFreshCode(
  repo: Repo,
  kind: CodeKind,
  code: string,
  ownerId: string,
): Promise<string> {
  const normalized = normalizeCode(code);
  if (!/^[A-Z0-9][A-Z0-9-]{1,30}$/.test(normalized)) {
    throw new DomainError(
      "INVALID_CODE",
      "El código debe iniciar con letra o número y puede incluir guiones (2 a 31 caracteres).",
    );
  }
  await repo.claimCode(kind, normalized, ownerId);
  return normalized;
}

export async function requireIngredient(repo: Repo, id: string): Promise<Ingredient> {
  const ingredient = await repo.getIngredient(id);
  if (!ingredient) {
    throw new DomainError("NOT_FOUND", "No se encontró el insumo.", 404);
  }
  return ingredient;
}

export async function loadIngredients(repo: Repo, ids: Iterable<string>): Promise<Map<string, Ingredient>> {
  const unique = [...new Set(ids)].sort();
  const map = new Map<string, Ingredient>();
  for (const id of unique) {
    const ingredient = await repo.getIngredient(id);
    if (ingredient) map.set(id, ingredient);
  }
  return map;
}

export function costMicroPerBase(amount: string, perUnit: UnitCode, base: BaseUnitCode): bigint {
  assertCompatible(base, perUnit);
  const micro = parseMoney(amount);
  if (micro < 0n) {
    throw new DomainError("INVALID_COST", "El costo no puede ser negativo.");
  }
  const units = UNITS[perUnit].scaledPerUnit / QTY_SCALE;
  return divRound(micro, units);
}
