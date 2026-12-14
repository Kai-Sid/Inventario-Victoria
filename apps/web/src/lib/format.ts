const STATUS: Record<string, string> = {
  draft: "Borrador",
  planned: "Planificado",
  reserved: "Reservado",
  in_preparation: "En preparación",
  consumed: "Consumido",
  cancelled: "Cancelado",
};

export function statusLabel(status: string): string {
  return STATUS[status] ?? status;
}

export function formatDate(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-");
    return `${day}/${month}/${year}`;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("es-PE", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Lima",
  }).format(date);
}

export function money(value: string | null | undefined): string {
  if (!value) return "—";
  return `S/ ${value}`;
}
