import type {
  AssetCategory,
  AssetControlMode,
  AssetControlUnit,
  AssetUnitStatus,
  DispatchStatus,
  EventStatus,
  LogisticsAction,
  MovementType,
} from "./types.js";

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  purchase_in: "Entrada por compra",
  kitchen_out: "Consumo de cocina",
  waste_out: "Merma",
  adjustment_in: "Ajuste de entrada",
  adjustment_out: "Ajuste de salida",
  reserve: "Reserva para evento",
  release: "Liberación de reserva",
  event_consume: "Consumo de evento",
  compensation_in: "Compensación de entrada",
  compensation_out: "Compensación de salida",
};

export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  draft: "Borrador",
  planned: "Planificado",
  reserved: "Reservado",
  in_preparation: "En preparación",
  consumed: "Consumido",
  cancelled: "Cancelado",
};

export const MANUAL_MOVEMENT_TYPES = [
  "purchase_in",
  "kitchen_out",
  "waste_out",
  "adjustment_in",
  "adjustment_out",
] as const;

export type ManualMovementType = (typeof MANUAL_MOVEMENT_TYPES)[number];

export const ASSET_CATEGORIES = [
  "chairs",
  "tables",
  "plates",
  "glassware",
  "cutlery",
  "linens",
  "trays",
  "cookware",
  "catering_equipment",
] as const satisfies readonly AssetCategory[];

export const ASSET_CATEGORY_LABELS: Record<AssetCategory, string> = {
  chairs: "Sillas",
  tables: "Mesas",
  plates: "Platos",
  glassware: "Vasos y copas",
  cutlery: "Cubiertos",
  linens: "Manteles",
  trays: "Bandejas",
  cookware: "Ollas y utensilios",
  catering_equipment: "Equipos de catering",
};

export const ASSET_CONTROL_UNITS = ["und", "par", "juego", "equipo"] as const satisfies readonly AssetControlUnit[];

export const ASSET_CONTROL_UNIT_LABELS: Record<AssetControlUnit, string> = {
  und: "Unidad",
  par: "Par",
  juego: "Juego",
  equipo: "Equipo",
};

export const ASSET_CONTROL_MODE_LABELS: Record<AssetControlMode, string> = {
  quantity: "Por cantidad",
  individual: "Identificación individual",
};

export const ASSET_UNIT_STATUS_LABELS: Record<AssetUnitStatus, string> = {
  available: "Disponible",
  reserved: "Reservada",
  dispatched: "Despachada",
  in_repair: "En reparación",
  written_off: "De baja",
};

export const DISPATCH_STATUS_LABELS: Record<DispatchStatus, string> = {
  draft: "Borrador",
  issued: "Despachado",
  partial: "Devolución parcial",
  reconciled: "Conciliado",
  closed: "Cerrado",
  cancelled: "Anulado",
};

export const LOGISTICS_ACTION_LABELS: Record<LogisticsAction, string> = {
  reserve: "Reserva para despacho",
  release_reservation: "Liberación de reserva",
  dispatch_out: "Salida a evento",
  return_good: "Devolución en buen estado",
  return_damaged: "Devolución dañada",
  return_lost: "Pérdida confirmada",
  repair_release: "Liberación de reparación",
  correction: "Corrección auditada",
};
