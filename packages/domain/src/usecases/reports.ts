import {
  consumptionViews,
  toAuditDTO,
  toIngredientDTO,
  toMovementDTO,
  type AuditDTO,
  type ConsumptionDTO,
  type IngredientDTO,
  type MovementDTO,
} from "../dto.js";
import { hasPermission } from "../permissions.js";
import type { Repo } from "../repo.js";
import { availableOf } from "../stock.js";
import type { Actor } from "../types.js";
import { formatMoney } from "../money.js";
import { inventoryValueMicro } from "../valuation.js";
import { todayInLima } from "../ids.js";
import { DomainError } from "../errors.js";

export interface DashboardDTO {
  dataStoreNote: string;
  activeIngredients: number;
  inventoryValue: string;
  lowStock: IngredientDTO[];
  upcomingEvents: Array<{ id: string; code: string; name: string; eventDate: string; status: string; attendees: number }>;
  committed: Array<{ ingredientId: string; name: string; reserved: string; unit: string }>;
  shortages: Array<{ eventId: string; eventName: string; ingredientId: string; name: string; missing: string; unit: string }>;
  recentMovements: MovementDTO[];
  hasRecords: boolean;
}

export async function buildDashboard(repo: Repo): Promise<DashboardDTO> {
  const [ingredients, categories, events, movements] = await Promise.all([
    repo.listIngredients(),
    repo.listCategories(),
    repo.listEvents(),
    repo.listMovements(),
  ]);
  const names = new Map(categories.map((category) => [category.id, category.name]));
  const active = ingredients.filter((item) => item.active);
  const value = active.reduce((sum, item) => sum + inventoryValueMicro(item.onHand, item.unitCostMicro), 0n);
  const lowStock = active
    .filter((item) => item.minStock > 0n && availableOf(item) <= item.minStock)
    .map((item) => toIngredientDTO(item, names.get(item.categoryId) ?? null));
  const today = todayInLima();
  const upcoming = events
    .filter((event) => event.eventDate >= today && event.status !== "cancelled" && event.status !== "consumed")
    .sort((left, right) => left.eventDate.localeCompare(right.eventDate))
    .slice(0, 6)
    .map((event) => ({
      id: event.id,
      code: event.code,
      name: event.name,
      eventDate: event.eventDate,
      status: event.status,
      attendees: event.attendees,
    }));
  const committed = active
    .filter((item) => item.reserved > 0n)
    .map((item) => ({
      ingredientId: item.id,
      name: item.name,
      reserved: toIngredientDTO(item, null).reserved,
      unit: item.baseUnit,
    }));
  const ingredientMap = new Map(ingredients.map((item) => [item.id, item]));
  const shortages = [];
  for (const event of events) {
    if (event.status !== "planned" && event.status !== "draft") continue;
    if (event.requirements.length === 0 && event.status === "draft") continue;
    for (const line of event.requirements) {
      const ingredient = ingredientMap.get(line.ingredientId);
      if (!ingredient) continue;
      const cover = ingredient.onHand - (ingredient.reserved - line.reserved);
      if (line.required > cover) {
        shortages.push({
          eventId: event.id,
          eventName: event.name,
          ingredientId: line.ingredientId,
          name: line.ingredientName,
          missing: toIngredientDTO(
            { ...ingredient, onHand: line.required - cover, reserved: 0n },
            null,
          ).onHand,
          unit: line.baseUnit,
        });
      }
    }
  }
  const compensated = new Set<string>();
  for (const movement of movements) {
    if (await repo.getCompensation(movement.id)) compensated.add(movement.id);
  }
  const recentMovements = [...movements]
    .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt))
    .slice(0, 8)
    .map((movement) => toMovementDTO(movement, compensated.has(movement.id)));
  return {
    dataStoreNote: "Los indicadores usan solo registros guardados.",
    activeIngredients: active.length,
    inventoryValue: formatMoney(value),
    lowStock,
    upcomingEvents: upcoming,
    committed,
    shortages,
    recentMovements,
    hasRecords: ingredients.length > 0 || events.length > 0 || movements.length > 0,
  };
}

export interface ReportFilters {
  from?: string;
  to?: string;
  ingredientId?: string;
  dishId?: string;
  eventId?: string;
}

function inRange(iso: string, from?: string, to?: string): boolean {
  const day = iso.slice(0, 10);
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

export async function movementReport(repo: Repo, filters: ReportFilters): Promise<MovementDTO[]> {
  const movements = await repo.listMovements();
  const filtered = [];
  for (const movement of movements) {
    if (filters.ingredientId && movement.ingredientId !== filters.ingredientId) continue;
    if (filters.eventId && movement.eventId !== filters.eventId) continue;
    if (!inRange(movement.occurredAt, filters.from, filters.to)) continue;
    if (filters.dishId) {
      const event = movement.eventId ? await repo.getEvent(movement.eventId) : null;
      if (!event || !event.lines.some((line) => line.dishId === filters.dishId)) continue;
    }
    filtered.push(toMovementDTO(movement, Boolean(await repo.getCompensation(movement.id))));
  }
  return filtered.sort((left, right) => right.occurredAt.localeCompare(left.occurredAt));
}

export interface ConsumptionReportRow extends ConsumptionDTO {
  eventId: string;
  eventCode: string;
  eventName: string;
  eventDate: string;
  plannedCost: string | null;
}

export async function consumptionReport(repo: Repo, filters: ReportFilters): Promise<ConsumptionReportRow[]> {
  const events = await repo.listEvents();
  const rows: ConsumptionReportRow[] = [];
  for (const event of events) {
    if (event.status !== "consumed" || !event.consumption) continue;
    if (filters.eventId && event.id !== filters.eventId) continue;
    if (!inRange(event.eventDate, filters.from, filters.to)) continue;
    if (filters.dishId && !event.lines.some((line) => line.dishId === filters.dishId)) continue;
    const views = consumptionViews(event.consumption);
    event.consumption.forEach((line, index) => {
      if (filters.ingredientId && line.ingredientId !== filters.ingredientId) return;
      const requirement = event.requirements.find((item) => item.ingredientId === line.ingredientId);
      const view = views[index];
      if (!view) return;
      rows.push({
        ...view,
        eventId: event.id,
        eventCode: event.code,
        eventName: event.name,
        eventDate: event.eventDate,
        plannedCost:
          requirement?.unitCostSnapshotMicro != null
            ? formatMoney(inventoryValueMicro(requirement.required, requirement.unitCostSnapshotMicro))
            : null,
      });
    });
  }
  return rows.sort((left, right) => right.eventDate.localeCompare(left.eventDate));
}

export async function listAudit(repo: Repo, actor: Actor): Promise<AuditDTO[]> {
  if (!hasPermission(actor.role, "audit.read")) {
    throw new DomainError("FORBIDDEN", "No tienes permiso para ver la auditoría.", 403);
  }
  const entries = await repo.listAudit();
  return entries.sort((left, right) => right.at.localeCompare(left.at)).map(toAuditDTO);
}
