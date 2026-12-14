import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Alert, Badge, Button, Spinner } from "../components/ui";
import { ApiError, api, errorText, operationId } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDate, money, statusLabel } from "../lib/format";
import { EventLogistics } from "./event-logistics";

interface Requirement {
  ingredientId: string;
  ingredientName: string;
  baseUnit: string;
  required: string;
  available: string;
  reservedForOthers: string;
  reservedForEvent: string;
  shortage: string;
  estimatedCost: string | null;
}
interface Consumption {
  ingredientId: string;
  ingredientName: string;
  baseUnit: string;
  planned: string;
  actual: string;
  difference: string;
  justification: string | null;
  actualCost: string;
}
interface EventDetail {
  id: string;
  code: string;
  name: string;
  clientName: string | null;
  eventDate: string;
  attendees: number;
  status: string;
  notes: string | null;
  responsibleName: string;
  lines: Array<{ dishId: string; dishName: string; portions: string }>;
  requirements: Requirement[];
  consumption: Consumption[] | null;
  plannedCost: string | null;
  actualCost: string | null;
}
interface ActualDraft { actual: string; justification: string }

export function EventDetailPage() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [error, setError] = useState("");
  const [actuals, setActuals] = useState<Record<string, ActualDraft>>({});
  const [pending, setPending] = useState(false);

  async function load() {
    const result = await api<{ data: EventDetail }>(`/api/events/${id}`);
    setEvent(result.data);
    const next: Record<string, ActualDraft> = {};
    for (const line of result.data.requirements) {
      next[line.ingredientId] = { actual: line.reservedForEvent || line.required, justification: "" };
    }
    setActuals(next);
  }

  useEffect(() => {
    load().catch((caught) => setError(errorText(caught)));
  }, [id]);

  async function act(path: string, body: unknown, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setPending(true);
    setError("");
    try {
      await api(path, { method: "POST", body: JSON.stringify(body) });
      await load();
    } catch (caught) {
      if (caught instanceof ApiError && caught.details && typeof caught.details === "object" && "shortages" in caught.details) {
        const shortages = (caught.details as { shortages: Array<{ name: string; missing: string; unit: string }> }).shortages;
        setError(`${caught.message} ${shortages.map((item) => `${item.name}: faltan ${item.missing} ${item.unit}`).join(". ")}`);
      } else {
        setError(errorText(caught));
      }
    } finally {
      setPending(false);
    }
  }

  if (error && !event) return <Alert>{error}</Alert>;
  if (!event) return <Spinner />;

  return (
    <div className="space-y-5">
      <Link className="text-sm text-muted hover:text-ink" to="/eventos">Volver a eventos</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-muted">{event.code}</p>
          <h1 className="font-serif text-4xl">{event.name}</h1>
          <p className="text-sm text-muted">
            {formatDate(event.eventDate)} · {event.attendees} asistentes
            {event.clientName ? ` · ${event.clientName}` : ""} · {event.responsibleName}
          </p>
        </div>
        <Badge tone="gold">{statusLabel(event.status)}</Badge>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      <article className="panel p-5">
        <h2 className="font-serif text-2xl">Platos</h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {event.lines.map((line) => (
            <li key={line.dishId} className="rounded-xl bg-paper px-3 py-2 text-sm">{line.dishName}: {line.portions} porciones</li>
          ))}
        </ul>
      </article>
      <div className="flex flex-wrap gap-2">
        {event.status === "draft" || event.status === "planned" ? (
          <Button disabled={pending} onClick={() => void act(`/api/events/${event.id}/plan`, { operationId: operationId() })}>Calcular requerimientos</Button>
        ) : null}
        {event.status === "planned" ? (
          <Button disabled={pending} onClick={() => void act(`/api/events/${event.id}/reserve`, { operationId: operationId() }, "¿Reservar el stock de este evento?")}>Reservar stock</Button>
        ) : null}
        {event.status === "planned" ? (
          <Button variant="ghost" disabled={pending} onClick={() => void act(`/api/events/${event.id}/reopen`, { operationId: operationId() })}>Volver a borrador</Button>
        ) : null}
        {event.status === "reserved" ? (
          <Button disabled={pending} onClick={() => void act(`/api/events/${event.id}/prepare`, { operationId: operationId() }, "¿Confirmar que la preparación comenzó?")}>Confirmar preparación</Button>
        ) : null}
        {event.status === "reserved" || event.status === "in_preparation" ? (
          <Button variant="ghost" disabled={pending} onClick={() => void act(`/api/events/${event.id}/release`, { operationId: operationId() }, "¿Liberar la reserva y volver a planificado?")}>Liberar reserva</Button>
        ) : null}
        {event.status !== "consumed" && event.status !== "cancelled" ? (
          <Button variant="danger" disabled={pending} onClick={() => void act(`/api/events/${event.id}/cancel`, { operationId: operationId() }, "¿Cancelar el evento y liberar sus reservas?")}>Cancelar</Button>
        ) : null}
      </div>
      {event.requirements.length > 0 ? (
        <article className="panel overflow-hidden">
          <header className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="font-serif text-2xl">Requerimientos</h2>
            <p className="text-sm text-muted">Costo planificado {event.plannedCost ? money(event.plannedCost) : "se fija al reservar"}</p>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Insumo</th>
                  <th className="px-4 py-3 font-medium">Previsto</th>
                  <th className="px-4 py-3 font-medium">Disponible</th>
                  <th className="px-4 py-3 font-medium">Reservado por otros</th>
                  <th className="px-4 py-3 font-medium">Este evento</th>
                  <th className="px-4 py-3 font-medium">Faltante</th>
                </tr>
              </thead>
              <tbody>
                {event.requirements.map((line) => (
                  <tr key={line.ingredientId} className="border-t border-line">
                    <td className="px-4 py-3">{line.ingredientName}</td>
                    <td className="px-4 py-3">{line.required} {line.baseUnit}</td>
                    <td className="px-4 py-3">{line.available} {line.baseUnit}</td>
                    <td className="px-4 py-3">{line.reservedForOthers} {line.baseUnit}</td>
                    <td className="px-4 py-3">{line.reservedForEvent} {line.baseUnit}</td>
                    <td className={`px-4 py-3 ${line.shortage !== "0" ? "text-danger" : ""}`}>{line.shortage} {line.baseUnit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      ) : (
        <p className="text-sm text-muted">Calcula los requerimientos para ver el consumo previsto, sin descontar stock.</p>
      )}
      {event.status === "in_preparation" ? (
        <article className="panel space-y-3 p-5">
          <h2 className="font-serif text-2xl">Consumo real</h2>
          <p className="text-sm text-muted">Si la cantidad difiere de lo reservado, escribe una justificación. El servidor vuelve a validar el stock.</p>
          {event.requirements.map((line) => (
            <div key={line.ingredientId} className="grid gap-2 border-t border-line py-3 sm:grid-cols-[1fr_140px_1fr] sm:items-center">
              <p className="text-sm">{line.ingredientName} · previsto {line.reservedForEvent} {line.baseUnit}</p>
              <input
                className="rounded-xl border border-line px-3 py-2 text-sm"
                value={actuals[line.ingredientId]?.actual ?? ""}
                onChange={(input) => setActuals({ ...actuals, [line.ingredientId]: { ...actuals[line.ingredientId], actual: input.target.value } })}
              />
              <input
                className="rounded-xl border border-line px-3 py-2 text-sm"
                placeholder="Justificación si hay diferencia"
                value={actuals[line.ingredientId]?.justification ?? ""}
                onChange={(input) => setActuals({ ...actuals, [line.ingredientId]: { ...actuals[line.ingredientId], justification: input.target.value } })}
              />
            </div>
          ))}
          <Button
            disabled={pending}
            onClick={() => void act(
              `/api/events/${event.id}/consume`,
              {
                operationId: operationId(),
                lines: event.requirements.map((line) => ({
                  ingredientId: line.ingredientId,
                  actual: actuals[line.ingredientId]?.actual ?? line.reservedForEvent,
                  justification: actuals[line.ingredientId]?.justification || null,
                })),
              },
              "¿Registrar el consumo real? Esta acción descuenta el inventario.",
            )}
          >
            Registrar consumo
          </Button>
        </article>
      ) : null}
      {event.consumption ? (
        <article className="panel overflow-hidden">
          <header className="border-b border-line px-5 py-4">
            <h2 className="font-serif text-2xl">Consumo confirmado · {money(event.actualCost)}</h2>
          </header>
          <table className="w-full text-left text-sm">
            <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Insumo</th>
                <th className="px-4 py-3 font-medium">Previsto</th>
                <th className="px-4 py-3 font-medium">Real</th>
                <th className="px-4 py-3 font-medium">Diferencia</th>
                <th className="px-4 py-3 font-medium">Justificación</th>
              </tr>
            </thead>
            <tbody>
              {event.consumption.map((line) => (
                <tr key={line.ingredientId} className="border-t border-line">
                  <td className="px-4 py-3">{line.ingredientName}</td>
                  <td className="px-4 py-3">{line.planned} {line.baseUnit}</td>
                  <td className="px-4 py-3">{line.actual} {line.baseUnit}</td>
                  <td className="px-4 py-3">{line.difference}</td>
                  <td className="px-4 py-3">{line.justification ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      ) : null}
      <EventLogistics eventId={event.id} canManage={user?.role === "admin" || user?.role === "almacen"} />
    </div>
  );
}
