import { useEffect, useState } from "react";
import { Alert, Button, Empty, Field, Input, MovementMark, Spinner } from "../components/ui";
import { api, errorText } from "../lib/api";
import { formatDate, money } from "../lib/format";

interface MovementRow {
  id: string;
  occurredAt: string;
  ingredientName: string;
  typeLabel: string;
  quantity: string;
  baseUnit: string;
  reason: string;
  extendedCost: string;
}
interface ConsumptionRow {
  eventId: string;
  eventName: string;
  eventDate: string;
  ingredientName: string;
  planned: string;
  actual: string;
  difference: string;
  actualCost: string;
  plannedCost: string | null;
  baseUnit: string;
}

export function ReportsPage() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [movements, setMovements] = useState<MovementRow[] | null>(null);
  const [consumption, setConsumption] = useState<ConsumptionRow[] | null>(null);
  const [error, setError] = useState("");

  async function load() {
    setError("");
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    const query = params.toString();
    try {
      const [moves, consumed] = await Promise.all([
        api<{ data: MovementRow[] }>(`/api/reports/movements${query ? `?${query}` : ""}`),
        api<{ data: ConsumptionRow[] }>(`/api/reports/consumption${query ? `?${query}` : ""}`),
      ]);
      setMovements(moves.data);
      setConsumption(consumed.data);
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-4xl">Reportes</h1>
        <p className="text-sm text-muted">El consumo histórico usa el costo guardado en el evento, no el precio actual.</p>
      </div>
      <form className="panel flex flex-wrap items-end gap-3 p-4" onSubmit={(event) => { event.preventDefault(); void load(); }}>
        <Field label="Desde"><Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
        <Field label="Hasta"><Input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
        <Button type="submit">Filtrar</Button>
      </form>
      {error ? <Alert>{error}</Alert> : null}
      {!consumption ? <Spinner /> : consumption.length === 0 ? (
        <Empty title="Sin consumo confirmado" text="Cuando un evento registre su consumo real, aparecerá aquí con el costo aplicado en ese momento." />
      ) : (
        <article className="panel overflow-hidden">
          <header className="border-b border-line px-5 py-4 font-serif text-2xl">Consumo por evento</header>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Evento</th>
                  <th className="px-4 py-3 font-medium">Insumo</th>
                  <th className="px-4 py-3 font-medium">Previsto</th>
                  <th className="px-4 py-3 font-medium">Real</th>
                  <th className="px-4 py-3 font-medium">Costo real</th>
                </tr>
              </thead>
              <tbody>
                {consumption.map((row) => (
                  <tr key={`${row.eventId}-${row.ingredientName}`} className="border-t border-line">
                    <td className="px-4 py-3">{row.eventName}<p className="text-xs text-muted">{formatDate(row.eventDate)}</p></td>
                    <td className="px-4 py-3">{row.ingredientName}</td>
                    <td className="px-4 py-3">{row.planned} {row.baseUnit}</td>
                    <td className="px-4 py-3">{row.actual} {row.baseUnit}</td>
                    <td className="px-4 py-3">{money(row.actualCost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      )}
      {movements && movements.length > 0 ? (
        <article className="panel overflow-hidden">
          <header className="border-b border-line px-5 py-4 font-serif text-2xl">Movimientos del periodo</header>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Fecha</th>
                  <th className="px-4 py-3 font-medium">Insumo</th>
                  <th className="px-4 py-3 font-medium">Tipo</th>
                  <th className="px-4 py-3 font-medium">Cantidad</th>
                  <th className="px-4 py-3 font-medium">Importe</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((row) => (
                  <tr key={row.id} className="border-t border-line">
                    <td className="px-4 py-3">{formatDate(row.occurredAt)}</td>
                    <td className="px-4 py-3">{row.ingredientName}</td>
                    <td className="px-4 py-3"><MovementMark label={row.typeLabel} /></td>
                    <td className="px-4 py-3">{row.quantity} {row.baseUnit}</td>
                    <td className="px-4 py-3">{money(row.extendedCost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      ) : null}
    </div>
  );
}
