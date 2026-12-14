import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Alert, Empty, Input, Pager, Select, Spinner } from "../components/ui";
import { api, errorText, type Page } from "../lib/api";
import { formatDate } from "../lib/format";

interface MovementRow {
  id: string;
  at: string;
  action: string;
  actionLabel: string;
  assetName: string | null;
  dispatchId: string | null;
  dispatchCode: string | null;
  eventId: string | null;
  quantity: string;
  detail: string;
  userName: string;
}

const actions = [
  ["reserve", "Reserva"],
  ["release_reservation", "Liberación de reserva"],
  ["dispatch_out", "Salida"],
  ["return_good", "Devolución en buen estado"],
  ["return_damaged", "Daño"],
  ["return_lost", "Pérdida"],
  ["repair_release", "Liberación de reparación"],
  ["correction", "Corrección"],
] as const;

export function LogisticsPage() {
  const [params] = useSearchParams();
  const eventFromQuery = params.get("evento") ?? "";
  const [q, setQ] = useState("");
  const [action, setAction] = useState("");
  const [eventId, setEventId] = useState(eventFromQuery);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page<MovementRow> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setEventId(eventFromQuery);
    setPage(1);
  }, [eventFromQuery]);

  useEffect(() => {
    const search = new URLSearchParams({ page: String(page), pageSize: "12", q });
    if (action) search.set("action", action);
    if (eventId) search.set("eventId", eventId);
    setError("");
    api<Page<MovementRow>>(`/api/logistics/movements?${search}`)
      .then(setResult)
      .catch((caught) => setError(errorText(caught)));
  }, [page, q, action, eventId]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-4xl">Movimientos logísticos</h1>
        <p className="text-sm text-muted">Reservas, salidas, devoluciones, daños, pérdidas y correcciones. No incluye el consumo de cocina.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Input className="max-w-xs" placeholder="Buscar artículo, despacho o detalle" value={q} onChange={(event) => { setPage(1); setQ(event.target.value); }} />
        <Select className="max-w-[240px]" value={action} onChange={(event) => { setPage(1); setAction(event.target.value); }}>
          <option value="">Todas las acciones</option>
          {actions.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </Select>
        {eventId ? (
          <button className="text-sm text-muted underline" type="button" onClick={() => { setPage(1); setEventId(""); }}>
            Quitar filtro de evento
          </button>
        ) : null}
      </div>
      {error ? <Alert>{error}</Alert> : null}
      {!result ? <Spinner /> : result.data.length === 0 ? (
        <Empty title="Sin movimientos" text="Aparecen cuando se reserva, despacha, devuelve o corrige menajería." />
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-sm">
              <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Cuándo</th>
                  <th className="px-4 py-3 font-medium">Acción</th>
                  <th className="px-4 py-3 font-medium">Artículo</th>
                  <th className="px-4 py-3 font-medium">Cantidad</th>
                  <th className="px-4 py-3 font-medium">Detalle</th>
                </tr>
              </thead>
              <tbody>
                {result.data.map((item) => (
                  <tr key={item.id} className="border-t border-line">
                    <td className="px-4 py-3 whitespace-nowrap">{formatDate(item.at)}<p className="text-xs text-muted">{item.userName}</p></td>
                    <td className="px-4 py-3">{item.actionLabel}</td>
                    <td className="px-4 py-3">{item.assetName ?? "—"}{item.dispatchId ? <p className="text-xs text-muted"><Link className="hover:underline" to={`/despachos/${item.dispatchId}`}>{item.dispatchCode}</Link></p> : null}</td>
                    <td className="px-4 py-3">{item.quantity}</td>
                    <td className="px-4 py-3">{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={result.page} pages={result.pages} total={result.total} onPage={setPage} />
        </div>
      )}
    </div>
  );
}
