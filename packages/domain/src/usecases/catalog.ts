import { toCategoryDTO, type CategoryDTO } from "../dto.js";
import { DomainError } from "../errors.js";
import { createId, nowIso } from "../ids.js";
import { assertPermission } from "../permissions.js";
import type { Repo } from "../repo.js";
import type { Actor, Category } from "../types.js";
import { commitOperation, optionalText, replay, requiredText, writeAudit } from "./common.js";

export async function listCategories(repo: Repo): Promise<CategoryDTO[]> {
  const categories = await repo.listCategories();
  return categories
    .sort((left, right) => left.name.localeCompare(right.name, "es"))
    .map(toCategoryDTO);
}

export async function createCategory(
  repo: Repo,
  actor: Actor,
  input: { operationId: string; name: string; kind: Category["kind"] },
): Promise<CategoryDTO> {
  assertPermission(actor, "catalog.write");
  const operationId = input.operationId.trim();
  const replayed = await replay<CategoryDTO>(repo, operationId, "category.create");
  if (replayed) return replayed;

  const name = requiredText(input.name, "nombre", 80);
  const categories = await repo.listCategories();
  const duplicate = categories.find(
    (category) => category.kind === input.kind && category.name.toLocaleLowerCase("es") === name.toLocaleLowerCase("es"),
  );
  if (duplicate) {
    throw new DomainError("DUPLICATE", "Ya existe una categoría con ese nombre.", 409);
  }
  const now = nowIso();
  const category: Category = {
    id: createId(),
    name,
    kind: input.kind,
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  await repo.saveCategory(category);
  const dto = toCategoryDTO(category);
  await commitOperation(repo, operationId, "category.create", category.id, actor, dto);
  await writeAudit(repo, actor, "category.create", "category", category.id, operationId, `Creó la categoría ${name}.`);
  return dto;
}

export async function updateCategory(
  repo: Repo,
  actor: Actor,
  categoryId: string,
  input: { operationId: string; name?: string; active?: boolean },
): Promise<CategoryDTO> {
  assertPermission(actor, "catalog.write");
  const operationId = input.operationId.trim();
  const replayed = await replay<CategoryDTO>(repo, operationId, "category.update", categoryId);
  if (replayed) return replayed;
  const current = await repo.getCategory(categoryId);
  if (!current) throw new DomainError("NOT_FOUND", "No se encontró la categoría.", 404);
  const name = input.name === undefined ? current.name : requiredText(input.name, "nombre", 80);
  const active = input.active ?? current.active;
  if (!active && current.active) {
    if (current.kind === "ingredient") {
      const used = (await repo.listIngredients()).some((item) => item.active && item.categoryId === categoryId);
      if (used) {
        throw new DomainError(
          "CATEGORY_IN_USE",
          "No puedes desactivar una categoría asignada a insumos activos.",
        );
      }
    } else {
      const used = (await repo.listDishes()).some((item) => item.active && item.categoryId === categoryId);
      if (used) {
        throw new DomainError(
          "CATEGORY_IN_USE",
          "No puedes desactivar una categoría asignada a platos activos.",
        );
      }
    }
  }
  const next: Category = { ...current, name, active, updatedAt: nowIso() };
  await repo.saveCategory(next);
  const dto = toCategoryDTO(next);
  await commitOperation(repo, operationId, "category.update", categoryId, actor, dto);
  await writeAudit(repo, actor, "category.update", "category", categoryId, operationId, `Actualizó la categoría ${name}.`);
  return dto;
}

export function blankToNull(value: string | null | undefined): string | null {
  return optionalText(value, "texto", 200);
}
