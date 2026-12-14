import { toEventDTO, type EventDTO, type RequirementDTO } from "../dto.js";
import { parseDecimal } from "../decimal.js";
import { DomainError } from "../errors.js";
import { createId, nowIso } from "../ids.js";
import { assertPermission } from "../permissions.js";
import type { Repo } from "../repo.js";
import { availableOf, consumeReservedStock, releaseStock, reserveStock } from "../stock.js";
import type { Actor, CateringEvent, EventLine, Movement, RequirementLine } from "../types.js";
import { formatQuantity, parseQuantity, type BaseUnitCode } from "../units.js";
import { aggregateDishLines } from "./dishes.js";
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

export interface EventLineInput {
  dishId: string;
  portions: string;
}

export interface EventInput {
  operationId: string;
  code: string;
  name: string;
  clientName?: string | null;
  eventDate: string;
  attendees: number;
  notes?: string | null;
  lines: EventLineInput[];
}

function assertDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00`))) {
    throw new DomainError("INVALID_DATE", "La fecha del evento debe tener el formato AAAA-MM-DD.");
  }
  return value;
}

function assertAttendees(value: number): number {
  if (!Number.isInteger(value) || value < 1 || value > 100000) {
    throw new DomainError("INVALID_ATTENDEES", "El número de asistentes debe ser un entero mayor que cero.");
  }
  return value;
}

async function buildEventLines(repo: Repo, inputs: EventLineInput[]): Promise<EventLine[]> {
  if (inputs.length === 0) {
    throw new DomainError("EMPTY_EVENT", "Agrega al menos un plato al evento.");
  }
  const seen = new Set<string>();
  const lines: EventLine[] = [];
  for (const input of inputs) {
    if (seen.has(input.dishId)) {
      throw new DomainError("DUPLICATE_DISH", "Cada plato debe aparecer una sola vez. Ajusta sus porciones en la misma línea.");
    }
    seen.add(input.dishId);
    const dish = await repo.getDish(input.dishId);
    if (!dish || !dish.active) {
      throw new DomainError("DISH_INACTIVE", "Solo puedes planificar platos activos.");
    }
    const portions = parseDecimal(input.portions, 3);
    if (portions <= 0n) {
      throw new DomainError("INVALID_PORTIONS", "Las porciones deben ser mayores que cero.");
    }
    lines.push({ dishId: dish.id, dishCode: dish.code, dishName: dish.name, portions });
  }
  return lines;
}

async function requirementsFromLines(repo: Repo, lines: EventLine[]): Promise<RequirementLine[]> {
  const aggregated = await aggregateDishLines(
    repo,
    lines.map((line) => ({ dishId: line.dishId, portions: line.portions })),
  );
  const ingredients = await loadIngredients(
    repo,
    aggregated.map((line) => line.ingredientId),
  );
  return aggregated.map((line) => {
    const ingredient = ingredients.get(line.ingredientId);
    if (!ingredient) {
      throw new DomainError("INVALID_INGREDIENT", "No se encontró un insumo de la receta.");
    }
    return {
      ingredientId: ingredient.id,
      ingredientName: ingredient.name,
      baseUnit: ingredient.baseUnit,
      required: line.quantity,
      reserved: 0n,
      unitCostSnapshotMicro: null,
    };
  });
}

async function present(repo: Repo, event: CateringEvent): Promise<EventDTO> {
  const ingredients = await loadIngredients(
    repo,
    event.requirements.map((line) => line.ingredientId),
  );
  return toEventDTO(event, ingredients);
}

export async function listEventDTOs(repo: Repo): Promise<EventDTO[]> {
  const events = await repo.listEvents();
  const ingredients = await loadIngredients(
    repo,
    events.flatMap((event) => event.requirements.map((line) => line.ingredientId)),
  );
  return events
    .sort((left, right) => left.eventDate.localeCompare(right.eventDate) || left.name.localeCompare(right.name, "es"))
    .map((event) => toEventDTO(event, ingredients));
}

export async function getEventDTO(repo: Repo, id: string): Promise<EventDTO> {
  const event = await repo.getEvent(id);
  if (!event) throw new DomainError("NOT_FOUND", "No se encontró el evento.", 404);
  return present(repo, event);
}

export async function createEvent(repo: Repo, actor: Actor, input: EventInput): Promise<EventDTO> {
  assertPermission(actor, "event.plan");
  const operationId = assertOperationId(input.operationId);
  const replayed = await replay<EventDTO>(repo, operationId, "event.create");
  if (replayed) return replayed;
  const id = createId();
  const now = nowIso();
  const event: CateringEvent = {
    id,
    code: await claimFreshCode(repo, "event", input.code, id),
    name: requiredText(input.name, "nombre", 160),
    clientName: optionalText(input.clientName, "cliente", 160),
    eventDate: assertDate(input.eventDate),
    attendees: assertAttendees(input.attendees),
    status: "draft",
    notes: optionalText(input.notes, "observaciones", 2000),
    responsibleUserId: actor.userId,
    responsibleName: actor.name,
    lines: await buildEventLines(repo, input.lines),
    requirements: [],
    consumption: null,
    reservationOperationId: null,
    consumptionOperationId: null,
    createdAt: now,
    updatedAt: now,
  };
  await repo.saveEvent(event);
  const dto = await present(repo, event);
  await commitOperation(repo, operationId, "event.create", event.id, actor, dto);
  await writeAudit(repo, actor, "event.create", "event", event.id, operationId, `Creó el evento ${event.name}.`);
  return dto;
}

export async function updateDraftEvent(
  repo: Repo,
  actor: Actor,
  eventId: string,
  input: EventInput,
): Promise<EventDTO> {
  assertPermission(actor, "event.plan");
  const operationId = assertOperationId(input.operationId);
  const replayed = await replay<EventDTO>(repo, operationId, "event.update", eventId);
  if (replayed) return replayed;
  const current = await repo.getEvent(eventId);
  if (!current) throw new DomainError("NOT_FOUND", "No se encontró el evento.", 404);
  if (current.status !== "draft") {
    throw new DomainError("INVALID_STATE", "Solo un borrador se puede editar. Libera la reserva o reabre la planificación.");
  }
  let code = current.code;
  if (input.code.trim().toUpperCase() !== current.code) {
    await repo.releaseCode("event", current.code, current.id);
    code = await claimFreshCode(repo, "event", input.code, current.id);
  }
  const next: CateringEvent = {
    ...current,
    code,
    name: requiredText(input.name, "nombre", 160),
    clientName: optionalText(input.clientName, "cliente", 160),
    eventDate: assertDate(input.eventDate),
    attendees: assertAttendees(input.attendees),
    notes: optionalText(input.notes, "observaciones", 2000),
    lines: await buildEventLines(repo, input.lines),
    requirements: [],
    updatedAt: nowIso(),
  };
  await repo.saveEvent(next);
  const dto = await present(repo, next);
  await commitOperation(repo, operationId, "event.update", eventId, actor, dto);
  await writeAudit(repo, actor, "event.update", "event", eventId, operationId, `Actualizó el borrador ${next.name}.`);
  return dto;
}

export async function planEvent(repo: Repo, actor: Actor, eventId: string, operationIdInput: string): Promise<EventDTO> {
  assertPermission(actor, "event.plan");
  const operationId = assertOperationId(operationIdInput);
  const replayed = await replay<EventDTO>(repo, operationId, "event.plan", eventId);
  if (replayed) return replayed;
  const current = await repo.getEvent(eventId);
  if (!current) throw new DomainError("NOT_FOUND", "No se encontró el evento.", 404);
  if (current.status !== "draft" && current.status !== "planned") {
    throw new DomainError("INVALID_STATE", "Solo se puede calcular un evento en borrador o planificado.");
  }
  const requirements = await requirementsFromLines(repo, current.lines);
  const next: CateringEvent = { ...current, status: "planned", requirements, updatedAt: nowIso() };
  await repo.saveEvent(next);
  const dto = await present(repo, next);
  await commitOperation(repo, operationId, "event.plan", eventId, actor, dto);
  await writeAudit(repo, actor, "event.plan", "event", eventId, operationId, `Calculó los requerimientos de ${next.name}.`);
  return dto;
}

export async function reopenEvent(repo: Repo, actor: Actor, eventId: string, operationIdInput: string): Promise<EventDTO> {
  assertPermission(actor, "event.plan");
  const operationId = assertOperationId(operationIdInput);
  const replayed = await replay<EventDTO>(repo, operationId, "event.reopen", eventId);
  if (replayed) return replayed;
  const current = await repo.getEvent(eventId);
  if (!current) throw new DomainError("NOT_FOUND", "No se encontró el evento.", 404);
  if (current.status !== "planned") {
    throw new DomainError("INVALID_STATE", "Solo un evento planificado, sin reserva, puede volver a borrador.");
  }
  const next: CateringEvent = { ...current, status: "draft", requirements: [], updatedAt: nowIso() };
  await repo.saveEvent(next);
  const dto = await present(repo, next);
  await commitOperation(repo, operationId, "event.reopen", eventId, actor, dto);
  await writeAudit(repo, actor, "event.reopen", "event", eventId, operationId, `Reabrió el evento ${next.name}.`);
  return dto;
}

function shortageDetails(lines: RequirementLine[], ingredients: Map<string, { onHand: bigint; reserved: bigint; name: string; baseUnit: BaseUnitCode }>) {
  const shortages: Array<{ ingredientId: string; name: string; required: string; available: string; missing: string; unit: BaseUnitCode }> = [];
  for (const line of lines) {
    const ingredient = ingredients.get(line.ingredientId);
    if (!ingredient) {
      throw new DomainError("INVALID_INGREDIENT", "No se encontró un insumo requerido.");
    }
    const available = availableOf(ingredient);
    if (line.required > available) {
      shortages.push({
        ingredientId: line.ingredientId,
        name: ingredient.name,
        required: formatQuantity(line.required, ingredient.baseUnit),
        available: formatQuantity(available, ingredient.baseUnit),
        missing: formatQuantity(line.required - available, ingredient.baseUnit),
        unit: ingredient.baseUnit,
      });
    }
  }
  return shortages;
}

async function stockMovement(
  repo: Repo,
  actor: Actor,
  ingredientName: string,
  ingredientId: string,
  baseUnit: BaseUnitCode,
  type: Movement["type"],
  quantity: bigint,
  reason: string,
  eventId: string,
  operationId: string,
  unitCostMicro: bigint,
): Promise<void> {
  if (quantity <= 0n) return;
  const now = nowIso();
  const movement: Movement = {
    id: createId(),
    ingredientId,
    ingredientName,
    type,
    quantity,
    baseUnit,
    occurredAt: now,
    reason,
    eventId,
    userId: actor.userId,
    userName: actor.name,
    sourceDocument: null,
    operationId,
    unitCostMicro,
    reversesMovementId: null,
    createdAt: now,
  };
  await repo.addMovement(movement);
}

export async function reserveEvent(repo: Repo, actor: Actor, eventId: string, operationIdInput: string): Promise<EventDTO> {
  assertPermission(actor, "event.reserve");
  const operationId = assertOperationId(operationIdInput);
  const replayed = await replay<EventDTO>(repo, operationId, "event.reserve", eventId);
  if (replayed) return replayed;
  const current = await repo.getEvent(eventId);
  if (!current) throw new DomainError("NOT_FOUND", "No se encontró el evento.", 404);
  if (current.reservationOperationId) {
    throw new DomainError("ALREADY_RESERVED", "Este evento ya tiene una reserva. No se puede reservar dos veces.", 409);
  }
  if (current.status !== "planned") {
    throw new DomainError("INVALID_STATE", "Reserva el stock solo cuando el evento está planificado.");
  }
  const requirements = await requirementsFromLines(repo, current.lines);
  const ingredients = await loadIngredients(
    repo,
    requirements.map((line) => line.ingredientId),
  );
  const shortages = shortageDetails(requirements, ingredients);
  if (shortages.length > 0) {
    throw new DomainError(
      "INSUFFICIENT_STOCK",
      "No hay stock suficiente para reservar todos los insumos. Revisa los faltantes antes de continuar.",
      409,
      { shortages },
    );
  }
  for (const line of requirements) {
    const ingredient = ingredients.get(line.ingredientId)!;
    const next = reserveStock(
      { onHand: ingredient.onHand, reserved: ingredient.reserved, unitCostMicro: ingredient.unitCostMicro },
      line.required,
    );
    const updated = { ...ingredient, reserved: next.reserved, updatedAt: nowIso() };
    ingredients.set(ingredient.id, updated);
    await repo.saveIngredient(updated);
    line.reserved = line.required;
    line.unitCostSnapshotMicro = ingredient.unitCostMicro;
    await stockMovement(
      repo,
      actor,
      ingredient.name,
      ingredient.id,
      ingredient.baseUnit,
      "reserve",
      line.required,
      `Reserva del evento ${current.code}`,
      current.id,
      operationId,
      ingredient.unitCostMicro,
    );
  }
  const next: CateringEvent = {
    ...current,
    status: "reserved",
    requirements,
    reservationOperationId: operationId,
    updatedAt: nowIso(),
  };
  await repo.saveEvent(next);
  const dto = await present(repo, next);
  await commitOperation(repo, operationId, "event.reserve", eventId, actor, dto);
  await writeAudit(repo, actor, "event.reserve", "event", eventId, operationId, `Reservó stock para ${next.name}.`);
  return dto;
}

export async function releaseEvent(repo: Repo, actor: Actor, eventId: string, operationIdInput: string): Promise<EventDTO> {
  assertPermission(actor, "event.cancel");
  const operationId = assertOperationId(operationIdInput);
  const replayed = await replay<EventDTO>(repo, operationId, "event.release", eventId);
  if (replayed) return replayed;
  const current = await repo.getEvent(eventId);
  if (!current) throw new DomainError("NOT_FOUND", "No se encontró el evento.", 404);
  if (current.status !== "reserved" && current.status !== "in_preparation") {
    throw new DomainError("INVALID_STATE", "No hay una reserva activa para liberar.");
  }
  await releaseReservedStock(repo, actor, current, operationId, `Liberación del evento ${current.code}`);
  const next: CateringEvent = {
    ...current,
    status: "planned",
    reservationOperationId: null,
    requirements: current.requirements.map((line) => ({ ...line, reserved: 0n })),
    updatedAt: nowIso(),
  };
  await repo.saveEvent(next);
  const dto = await present(repo, next);
  await commitOperation(repo, operationId, "event.release", eventId, actor, dto);
  await writeAudit(repo, actor, "event.release", "event", eventId, operationId, `Liberó la reserva de ${next.name}.`);
  return dto;
}

async function releaseReservedStock(
  repo: Repo,
  actor: Actor,
  event: CateringEvent,
  operationId: string,
  reason: string,
): Promise<void> {
  const ingredients = await loadIngredients(
    repo,
    event.requirements.map((line) => line.ingredientId),
  );
  for (const line of event.requirements) {
    if (line.reserved <= 0n) continue;
    const ingredient = ingredients.get(line.ingredientId);
    if (!ingredient) throw new DomainError("INVALID_INGREDIENT", "No se encontró un insumo reservado.");
    const next = releaseStock(
      { onHand: ingredient.onHand, reserved: ingredient.reserved, unitCostMicro: ingredient.unitCostMicro },
      line.reserved,
    );
    const updated = { ...ingredient, reserved: next.reserved, updatedAt: nowIso() };
    ingredients.set(ingredient.id, updated);
    await repo.saveIngredient(updated);
    await stockMovement(
      repo,
      actor,
      ingredient.name,
      ingredient.id,
      ingredient.baseUnit,
      "release",
      line.reserved,
      reason,
      event.id,
      operationId,
      ingredient.unitCostMicro,
    );
  }
}

export async function prepareEvent(repo: Repo, actor: Actor, eventId: string, operationIdInput: string): Promise<EventDTO> {
  assertPermission(actor, "event.reserve");
  const operationId = assertOperationId(operationIdInput);
  const replayed = await replay<EventDTO>(repo, operationId, "event.prepare", eventId);
  if (replayed) return replayed;
  const current = await repo.getEvent(eventId);
  if (!current) throw new DomainError("NOT_FOUND", "No se encontró el evento.", 404);
  if (current.status !== "reserved") {
    throw new DomainError("INVALID_STATE", "Confirma la preparación solo después de reservar el stock.");
  }
  const next: CateringEvent = { ...current, status: "in_preparation", updatedAt: nowIso() };
  await repo.saveEvent(next);
  const dto = await present(repo, next);
  await commitOperation(repo, operationId, "event.prepare", eventId, actor, dto);
  await writeAudit(repo, actor, "event.prepare", "event", eventId, operationId, `Confirmó la preparación de ${next.name}.`);
  return dto;
}

export interface ActualLineInput {
  ingredientId: string;
  actual: string;
  justification?: string | null;
}

export async function consumeEvent(
  repo: Repo,
  actor: Actor,
  eventId: string,
  input: { operationId: string; lines: ActualLineInput[] },
): Promise<EventDTO> {
  assertPermission(actor, "event.consume");
  const operationId = assertOperationId(input.operationId);
  const replayed = await replay<EventDTO>(repo, operationId, "event.consume", eventId);
  if (replayed) return replayed;
  const current = await repo.getEvent(eventId);
  if (!current) throw new DomainError("NOT_FOUND", "No se encontró el evento.", 404);
  if (current.consumptionOperationId) {
    throw new DomainError("ALREADY_CONSUMED", "Este evento ya registró su consumo. No se puede confirmar dos veces.", 409);
  }
  if (current.status !== "in_preparation") {
    throw new DomainError("INVALID_STATE", "Registra el consumo real cuando el evento está en preparación.");
  }
  const actuals = new Map(input.lines.map((line) => [line.ingredientId, line]));
  const ingredients = await loadIngredients(
    repo,
    current.requirements.map((line) => line.ingredientId),
  );
  const consumption = [];
  for (const requirement of current.requirements) {
    const provided = actuals.get(requirement.ingredientId);
    const ingredient = ingredients.get(requirement.ingredientId);
    if (!ingredient) throw new DomainError("INVALID_INGREDIENT", "No se encontró un insumo del evento.");
    const actualQty = provided ? parseQuantity(provided.actual, ingredient.baseUnit) : requirement.reserved;
    const difference = actualQty - requirement.reserved;
    const justification = optionalText(provided?.justification, "justificación", 500);
    if (difference !== 0n && !justification) {
      throw new DomainError(
        "JUSTIFICATION_REQUIRED",
        `Justifica la diferencia de ${ingredient.name} entre lo reservado y lo consumido.`,
      );
    }
    const next = consumeReservedStock(
      { onHand: ingredient.onHand, reserved: ingredient.reserved, unitCostMicro: ingredient.unitCostMicro },
      requirement.reserved,
      actualQty,
    );
    const updated = {
      ...ingredient,
      onHand: next.onHand,
      reserved: next.reserved,
      updatedAt: nowIso(),
    };
    ingredients.set(ingredient.id, updated);
    await repo.saveIngredient(updated);
    await stockMovement(
      repo,
      actor,
      ingredient.name,
      ingredient.id,
      ingredient.baseUnit,
      "release",
      requirement.reserved,
      `Cierre de reserva del evento ${current.code}`,
      current.id,
      operationId,
      ingredient.unitCostMicro,
    );
    await stockMovement(
      repo,
      actor,
      ingredient.name,
      ingredient.id,
      ingredient.baseUnit,
      "event_consume",
      actualQty,
      justification ? `Consumo del evento ${current.code}. ${justification}` : `Consumo del evento ${current.code}`,
      current.id,
      operationId,
      ingredient.unitCostMicro,
    );
    consumption.push({
      ingredientId: ingredient.id,
      ingredientName: ingredient.name,
      baseUnit: ingredient.baseUnit,
      planned: requirement.reserved,
      actual: actualQty,
      justification,
      unitCostAppliedMicro: ingredient.unitCostMicro,
    });
  }
  const next: CateringEvent = {
    ...current,
    status: "consumed",
    consumption,
    consumptionOperationId: operationId,
    updatedAt: nowIso(),
  };
  await repo.saveEvent(next);
  const dto = await present(repo, next);
  await commitOperation(repo, operationId, "event.consume", eventId, actor, dto);
  await writeAudit(repo, actor, "event.consume", "event", eventId, operationId, `Registró el consumo real de ${next.name}.`);
  return dto;
}

export async function cancelEvent(repo: Repo, actor: Actor, eventId: string, operationIdInput: string): Promise<EventDTO> {
  assertPermission(actor, "event.cancel");
  const operationId = assertOperationId(operationIdInput);
  const replayed = await replay<EventDTO>(repo, operationId, "event.cancel", eventId);
  if (replayed) return replayed;
  const current = await repo.getEvent(eventId);
  if (!current) throw new DomainError("NOT_FOUND", "No se encontró el evento.", 404);
  if (current.status === "consumed") {
    throw new DomainError(
      "INVALID_STATE",
      "Un evento consumido no se cancela. Corrige el stock con un movimiento compensatorio.",
    );
  }
  if (current.status === "cancelled") {
    throw new DomainError("INVALID_STATE", "El evento ya está cancelado.");
  }
  if (current.status === "reserved" || current.status === "in_preparation") {
    await releaseReservedStock(repo, actor, current, operationId, `Cancelación del evento ${current.code}`);
  }
  const next: CateringEvent = {
    ...current,
    status: "cancelled",
    reservationOperationId: null,
    requirements: current.requirements.map((line) => ({ ...line, reserved: 0n })),
    updatedAt: nowIso(),
  };
  await repo.saveEvent(next);
  const dto = await present(repo, next);
  await commitOperation(repo, operationId, "event.cancel", eventId, actor, dto);
  await writeAudit(repo, actor, "event.cancel", "event", eventId, operationId, `Canceló el evento ${next.name}.`);
  return dto;
}

export async function availability(repo: Repo, eventId: string): Promise<RequirementDTO[]> {
  const event = await repo.getEvent(eventId);
  if (!event) throw new DomainError("NOT_FOUND", "No se encontró el evento.", 404);
  const requirements =
    event.status === "draft" ? await requirementsFromLines(repo, event.lines) : event.requirements;
  return (await present(repo, { ...event, requirements })).requirements;
}
