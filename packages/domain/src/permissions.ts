import { DomainError } from "./errors.js";
import type { Actor, Role } from "./types.js";

export type Permission =
  | "catalog.write"
  | "ingredient.write"
  | "movement.purchase"
  | "movement.kitchen"
  | "movement.waste"
  | "movement.adjustment"
  | "movement.reverse"
  | "dish.write"
  | "event.plan"
  | "event.reserve"
  | "event.consume"
  | "event.cancel"
  | "audit.read"
  | "user.manage"
  | "asset.write"
  | "asset.dispatch"
  | "asset.return"
  | "asset.correct";

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  consulta: [],
  cocina: [
    "movement.kitchen",
    "movement.waste",
    "dish.write",
    "event.plan",
    "event.reserve",
    "event.consume",
    "event.cancel",
  ],
  almacen: [
    "catalog.write",
    "ingredient.write",
    "movement.purchase",
    "movement.waste",
    "movement.adjustment",
    "movement.reverse",
    "audit.read",
    "asset.write",
    "asset.dispatch",
    "asset.return",
    "asset.correct",
  ],
  admin: [
    "catalog.write",
    "ingredient.write",
    "movement.purchase",
    "movement.kitchen",
    "movement.waste",
    "movement.adjustment",
    "movement.reverse",
    "dish.write",
    "event.plan",
    "event.reserve",
    "event.consume",
    "event.cancel",
    "audit.read",
    "user.manage",
    "asset.write",
    "asset.dispatch",
    "asset.return",
    "asset.correct",
  ],
};

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function assertPermission(actor: Actor, permission: Permission): void {
  if (!hasPermission(actor.role, permission)) {
    throw new DomainError(
      "FORBIDDEN",
      "No tienes permiso para realizar esta acción.",
      403,
    );
  }
}

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Administración",
  almacen: "Almacén",
  cocina: "Cocina",
  consulta: "Consulta",
};
