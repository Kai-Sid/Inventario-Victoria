import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Alert, Badge, Button, Empty, Field, Input, Modal, Pager, Select, Spinner } from "../components/ui";
import { api, errorText, fetchAll, operationId, type Page } from "../lib/api";
import { formatDate, statusLabel } from "../lib/format";

interface Dish { id: string; name: string; active: boolean }
interface EventRow {
  id: string;
  code: string;
  name: string;
  clientName: string | null;
  eventDate: string;
  attendees: number;
  status: string;
  responsibleName: string;
}
interface DraftLine { dishId: string; portions: string }

export function EventsPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page<EventRow> | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [clientName, setClientName] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [attendees, setAttendees] = useState("1");
  const [lines, setLines] = useState<DraftLine[]>([{ dishId: "", portions: "" }]);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams({ page: String(page), pageSize: "10", q });
    if (status) params.set("status", status);
    api<Page<EventRow>>(`/api/events?${params}`)
      .then(setResult)
      .catch((caught) => setError(errorText(caught)));
  }, [page, q, status]);

  async function openForm() {
    setDishes((await fetchAll<Dish>("/api/dishes")).filter((dish) => dish.active));
    setOpen(true);
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    setFormError("");
    try {
      await api("/api/events", {
        method: "POST",
        body: JSON.stringify({
          operationId: operationId(),
          code,
          name,
          clientName: clientName || null,
          eventDate,
          attendees: Number(attendees),
          lines: lines.filter((item) => item.dishId && item.portions),
        }),
      });
      setOpen(false);
      setPage(1);
      const params = new URLSearchParams({ page: "1", pageSize: "10", q, status });
      setResult(await api(`/api/events?${params}`));
    } catch (caught) {
      setFormError(errorText(caught));
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl">Eventos</h1>
          <p className="text-sm text-muted">Crear un evento no descuenta insumos. La reserva y el consumo son pasos aparte.</p>
        </div>
        <Button onClick={() => void openForm()}>Nuevo evento</Button>
      </div>
      <div className="flex flex-wrap gap-3">
        <Input className="max-w-xs" placeholder="Buscar" value={q} onChange={(event) => { setPage(1); setQ(event.target.value); }} />
        <Select className="max-w-[200px]" value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}>
          <option value="">Todos los estados</option>
          {["draft", "planned", "reserved", "in_preparation", "consumed", "cancelled"].map((item) => (
            <option key={item} value={item}>{statusLabel(item)}</option>
          ))}
        </Select>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      {!result ? <Spinner /> : result.data.length === 0 ? (
        <Empty title="Sin eventos" text="Planifica un evento, revisa la disponibilidad y reserva solo cuando el stock alcance." />
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Evento</th>
                  <th className="px-4 py-3 font-medium">Fecha</th>
                  <th className="px-4 py-3 font-medium">Asistentes</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 font-medium">Responsable</th>
                </tr>
              </thead>
              <tbody>
                {result.data.map((item) => (
                  <tr key={item.id} className="border-t border-line">
                    <td className="px-4 py-3">
                      <Link className="font-medium hover:text-gold" to={`/eventos/${item.id}`}>{item.name}</Link>
                      <p className="text-xs text-muted">{item.code}{item.clientName ? ` · ${item.clientName}` : ""}</p>
                    </td>
                    <td className="px-4 py-3">{formatDate(item.eventDate)}</td>
                    <td className="px-4 py-3">{item.attendees}</td>
                    <td className="px-4 py-3"><Badge tone="gold">{statusLabel(item.status)}</Badge></td>
                    <td className="px-4 py-3">{item.responsibleName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={result.page} pages={result.pages} total={result.total} onPage={setPage} />
        </div>
      )}
      {open ? (
        <Modal title="Nuevo evento" onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={create}>
            {formError ? <Alert>{formError}</Alert> : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Código"><Input value={code} onChange={(event) => setCode(event.target.value)} required /></Field>
              <Field label="Nombre"><Input value={name} onChange={(event) => setName(event.target.value)} required /></Field>
              <Field label="Cliente"><Input value={clientName} onChange={(event) => setClientName(event.target.value)} /></Field>
              <Field label="Fecha"><Input type="date" value={eventDate} onChange={(event) => setEventDate(event.target.value)} required /></Field>
              <Field label="Asistentes" hint="Informativo. Las porciones se indican por plato.">
                <Input value={attendees} onChange={(event) => setAttendees(event.target.value)} required />
              </Field>
            </div>
            {lines.map((item, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-[1fr_140px]">
                <Select value={item.dishId} onChange={(event) => setLines(lines.map((row, rowIndex) => rowIndex === index ? { ...row, dishId: event.target.value } : row))}>
                  <option value="">Plato</option>
                  {dishes.map((dish) => <option key={dish.id} value={dish.id}>{dish.name}</option>)}
                </Select>
                <Input placeholder="Porciones" value={item.portions} onChange={(event) => setLines(lines.map((row, rowIndex) => rowIndex === index ? { ...row, portions: event.target.value } : row))} />
              </div>
            ))}
            <Button type="button" variant="ghost" onClick={() => setLines([...lines, { dishId: "", portions: "" }])}>Otro plato</Button>
            <div className="flex justify-end"><Button type="submit">Crear borrador</Button></div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
