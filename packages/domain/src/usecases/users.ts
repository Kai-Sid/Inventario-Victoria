import { toUserDTO, type UserDTO } from "../dto.js";
import { DomainError } from "../errors.js";
import { createId, nowIso } from "../ids.js";
import { assertPermission } from "../permissions.js";
import type { Repo } from "../repo.js";
import type { Actor, Role, User } from "../types.js";
import { commitOperation, replay, requiredText, writeAudit } from "./common.js";

const ROLES: Role[] = ["admin", "almacen", "cocina", "consulta"];

export async function listUsers(repo: Repo, actor: Actor): Promise<UserDTO[]> {
  assertPermission(actor, "user.manage");
  const users = await repo.listUsers();
  return users
    .sort((left, right) => left.name.localeCompare(right.name, "es"))
    .map(toUserDTO);
}

export async function createUser(
  repo: Repo,
  actor: Actor,
  input: { operationId: string; name: string; email: string; role: Role; passwordHash: string },
): Promise<UserDTO> {
  assertPermission(actor, "user.manage");
  const operationId = input.operationId.trim();
  const replayed = await replay<UserDTO>(repo, operationId, "user.create");
  if (replayed) return replayed;
  if (!ROLES.includes(input.role)) {
    throw new DomainError("INVALID_ROLE", "El rol no es válido.");
  }
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new DomainError("INVALID_EMAIL", "El correo no es válido.");
  }
  const existing = await repo.getUserByEmail(email);
  if (existing) throw new DomainError("EMAIL_TAKEN", "Ya existe un usuario con ese correo.", 409);
  const now = nowIso();
  const user: User = {
    id: createId(),
    name: requiredText(input.name, "nombre", 80),
    email,
    role: input.role,
    passwordHash: input.passwordHash,
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  await repo.saveUser(user);
  const dto = toUserDTO(user);
  await commitOperation(repo, operationId, "user.create", user.id, actor, dto);
  await writeAudit(repo, actor, "user.create", "user", user.id, operationId, `Creó el usuario ${user.email}.`);
  return dto;
}

export async function updateUser(
  repo: Repo,
  actor: Actor,
  userId: string,
  input: { operationId: string; name?: string; role?: Role; active?: boolean; passwordHash?: string },
): Promise<UserDTO> {
  assertPermission(actor, "user.manage");
  const operationId = input.operationId.trim();
  const replayed = await replay<UserDTO>(repo, operationId, "user.update", userId);
  if (replayed) return replayed;
  const current = await repo.getUser(userId);
  if (!current) throw new DomainError("NOT_FOUND", "No se encontró el usuario.", 404);
  if (input.role && !ROLES.includes(input.role)) {
    throw new DomainError("INVALID_ROLE", "El rol no es válido.");
  }
  if (current.id === actor.userId && input.active === false) {
    throw new DomainError("INVALID_USER", "No puedes desactivar tu propio usuario.");
  }
  const next: User = {
    ...current,
    name: input.name === undefined ? current.name : requiredText(input.name, "nombre", 80),
    role: input.role ?? current.role,
    active: input.active ?? current.active,
    passwordHash: input.passwordHash ?? current.passwordHash,
    updatedAt: nowIso(),
  };
  await repo.saveUser(next);
  const dto = toUserDTO(next);
  await commitOperation(repo, operationId, "user.update", userId, actor, dto);
  await writeAudit(repo, actor, "user.update", "user", userId, operationId, `Actualizó el usuario ${next.email}.`);
  return dto;
}
