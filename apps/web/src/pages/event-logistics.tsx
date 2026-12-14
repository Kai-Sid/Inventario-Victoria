import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Badge, Button, Spinner } from "../components/ui";
import { api, errorText } from "../lib/api";
import { formatDate } from "../lib/format";

interface MaterialRow {
  assetId: string;
  assetName: string;
  controlUnitLabel: string;
  reserved: string;
  dispatched: string;
  returnedGood: string;
  returnedDamaged: string;
  lost: string;
  pending: string;
}
interface DispatchRow {
  id: string;
  code: string;
  status: string;
  statusLabel: string;
  departureDate: string;
  pendingTotal: string;
}
interface MovementRow {
  id: string;
  at: string;
  actionLabel: string;
  assetName: string | null;
  quantity: string;
  detail: string;
}
interface Logistics {
  material: MaterialRow[];
  dispatches: DispatchRow[];
  movements: MovementRow[];
}

export function EventLogistics({ eventId, canManage }: { eventId: string; canManage: boolean }) {
  const [data, setData] = useState<Logistics | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setData(null);
    setError("");
    api<{ data: Logistics }>(`/api/events/${eventId}/logistics`)
      .then((response) => setData(response.data))
      .catch((caught) => setError(errorText(caught)));
  }, [eventId]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-3xl">Menajería y mobiliario</h2>
          <p className="text-sm text-muted">Material reutilizable del evento. No descuenta insumos de cocina.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManage ? <Link to={`/despachos/nuevo?evento=${eventId}`}><Button>Preparar despacho</Button></Link> : null}
          <Link to={`/logistica?evento=${eventId}`}><Button variant="ghost">Historial logístico</Button></Link>
        </div>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      {!data && !error ? <Spinner /> : null}
      {data && data.material.length === 0 ? <p className="text-sm text-muted">Este evento todavía no tiene material asignado.</p> : null}
      {data && data.material.length > 0 ? (
        <article className="panel overflow-hidden">
          <header className="border-b border-line px-5 py-4"><h3 className="font-serif text-2xl">Material asignado</h3></header>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Artículo</th>
                  <th className="px-4 py-3 font-medium">Reservado</th>
                  <th className="px-4 py-3 font-medium">Despachado</th>
                  <th className="px-4 py-3 font-medium">Buen estado</th>
                  <th className="px-4 py-3 font-medium">Daño</th>
                  <th className="px-4 py-3 font-medium">Pérdida</th>
                  <th className="px-4 py-3 font-medium">Pendiente</th>
                </tr>
              </thead>
              <tbody>
                {data.material.map((item) => (
                  <tr key={item.assetId} className="border-t border-line">
                    <td className="px-4 py-3">{item.assetName}<p className="text-xs text-muted">{item.controlUnitLabel}</p></td>
                    <td className="px-4 py-3">{item.reserved}</td>
                    <td className="px-4 py-3">{item.dispatched}</td>
                    <td className="px-4 py-3">{item.returnedGood}</td>
                    <td className="px-4 py-3">{item.returnedDamaged}</td>
                    <td className="px-4 py-3">{item.lost}</td>
                    <td className={`px-4 py-3 ${item.pending !== "0" ? "text-danger" : ""}`}>{item.pending}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      ) : null}
      {data && data.dispatches.length > 0 ? (
        <div className="grid gap-2">
          {data.dispatches.map((item) => (
            <Link key={item.id} className="panel flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm" to={`/despachos/${item.id}`}>
              <span>
                <span className="font-medium">{item.code}</span>
                <span className="text-muted"> · salida {formatDate(item.departureDate)} · pendiente {item.pendingTotal}</span>
              </span>
              <Badge tone={item.status === "partial" ? "danger" : "gold"}>{item.statusLabel}</Badge>
            </Link>
          ))}
        </div>
      ) : null}
      {data && data.movements.length > 0 ? (
        <article className="panel p-5">
          <h3 className="font-serif text-2xl">Últimos movimientos</h3>
          <ul className="mt-3 space-y-2 text-sm">
            {data.movements.slice(0, 6).map((item) => (
              <li key={item.id} className="border-t border-line pt-2">
                <span className="text-muted">{formatDate(item.at)} · {item.actionLabel}</span>
                <p>{item.assetName ?? "Despacho"} · {item.quantity}. {item.detail}</p>
              </li>
            ))}
          </ul>
        </article>
      ) : null}
    </section>
  );
}
