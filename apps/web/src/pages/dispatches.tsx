import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Badge, Button, Empty, Input, Pager, Select, Spinner } from "../components/ui";
import { api, errorText, type Page } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDate } from "../lib/format";

interface DispatchRow {
  id: string;
  code: string;
  eventName: string;
  eventCode: string;
  departureDate: string;
  deliveryResponsible: string;
  receptionResponsible: string;
  status: string;
  statusLabel: string;
  pendingTotal: string;
}

const statuses = [
  ["draft", "Borrador"],
  ["issued", "Despachado"],
  ["partial", "Devolución parcial"],
  ["reconciled", "Conciliado"],
  ["closed", "Cerrado"],
  ["cancelled", "Anulado"],
] as const;

export function DispatchesPage() {
  const { user } = useAuth();
  const canDispatch = user?.role === "admin" || user?.role === "almacen";
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page<DispatchRow> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams({ page: String(page), pageSize: "10", q });
    if (status) params.set("status", status);
    setError("");
    api<Page<DispatchRow>>(`/api/dispatches?${params}`)
      .then(setResult)
      .catch((caught) => setError(errorText(caught)));
  }, [page, q, status]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl">Despachos</h1>
          <p className="text-sm text-muted">La salida queda asociada al evento hasta la devolución o una incidencia justificada.</p>
        </div>
        {canDispatch ? <Link to="/despachos/nuevo"><Button>Preparar despacho</Button></Link> : null}
      </div>
      <div className="flex flex-wrap gap-3">
        <Input className="max-w-xs" placeholder="Buscar código, evento o responsable" value={q} onChange={(event) => { setPage(1); setQ(event.target.value); }} />
        <Select className="max-w-[220px]" value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}>
          <option value="">Todos los estados</option>
          {statuses.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </Select>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      {!result ? <Spinner /> : result.data.length === 0 ? (
        <Empty title="Sin despachos" text="Prepara un despacho desde aquí o desde el detalle de un evento." />
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Despacho</th>
                  <th className="px-4 py-3 font-medium">Evento</th>
                  <th className="px-4 py-3 font-medium">Salida</th>
                  <th className="px-4 py-3 font-medium">Pendiente</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {result.data.map((item) => (
                  <tr key={item.id} className="border-t border-line">
                    <td className="px-4 py-3">
                      <Link className="font-medium hover:underline" to={`/despachos/${item.id}`}>{item.code}</Link>
                      <p className="text-xs text-muted">{item.deliveryResponsible} → {item.receptionResponsible}</p>
                    </td>
                    <td className="px-4 py-3">{item.eventName}<p className="text-xs text-muted">{item.eventCode}</p></td>
                    <td className="px-4 py-3">{formatDate(item.departureDate)}</td>
                    <td className="px-4 py-3">{item.pendingTotal}</td>
                    <td className="px-4 py-3"><Badge tone={item.status === "partial" ? "danger" : item.status === "closed" ? "ok" : "gold"}>{item.statusLabel}</Badge></td>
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
