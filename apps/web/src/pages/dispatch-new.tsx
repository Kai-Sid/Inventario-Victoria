import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Alert, Button, Field, Input, Select, Spinner, Textarea } from "../components/ui";
import { ApiError, api, errorText, fetchAll, operationId } from "../lib/api";

interface EventOption { id: string; code: string; name: string; status: string }
interface UnitOption { id: string; code: string; status: string }
interface AssetOption {
  id: string;
  code: string;
  name: string;
  active: boolean;
  controlMode: string;
  controlUnitLabel: string;
  available: string;
  units: UnitOption[];
}
interface DraftLine { key: string; assetId: string; quantity: string; unitIds: string[] }
interface AvailabilityLine {
  assetName: string;
  requested: string;
  available: string;
  shortage: string;
  controlUnitLabel: string;
  ok: boolean;
}

export function DispatchNewPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const presetEvent = params.get("evento") ?? "";
  const [events, setEvents] = useState<EventOption[]>([]);
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [check, setCheck] = useState<AvailabilityLine[] | null>(null);
  const [code, setCode] = useState("");
  const [eventId, setEventId] = useState(presetEvent);
  const [departureDate, setDepartureDate] = useState("");
  const [deliveryResponsible, setDeliveryResponsible] = useState("");
  const [receptionResponsible, setReceptionResponsible] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([{ key: crypto.randomUUID(), assetId: "", quantity: "1", unitIds: [] }]);

  useEffect(() => {
    Promise.all([fetchAll<EventOption>("/api/events"), fetchAll<AssetOption>("/api/assets?active=true")])
      .then(([eventRows, assetRows]) => {
        setEvents(eventRows.filter((item) => item.status !== "cancelled"));
        setAssets(assetRows.filter((item) => item.active));
      })
      .catch((caught) => setError(errorText(caught)))
      .finally(() => setLoading(false));
  }, []);

  function payloadLines() {
    return lines
      .filter((line) => line.assetId)
      .map((line) => ({ assetId: line.assetId, quantity: line.quantity, unitIds: line.unitIds }));
  }

  async function verify() {
    setFormError("");
    setCheck(null);
    try {
      const response = await api<{ data: { ok: boolean; lines: AvailabilityLine[] } }>("/api/logistics/availability", {
        method: "POST",
        body: JSON.stringify({ lines: payloadLines() }),
      });
      setCheck(response.data.lines);
    } catch (caught) {
      setFormError(errorText(caught));
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const response = await api<{ data: { id: string } }>("/api/dispatches", {
        method: "POST",
        body: JSON.stringify({
          operationId: operationId(),
          code,
          eventId,
          departureDate,
          deliveryResponsible,
          receptionResponsible,
          notes: notes || null,
          lines: payloadLines(),
        }),
      });
      navigate(`/despachos/${response.data.id}`);
    } catch (caught) {
      if (caught instanceof ApiError && caught.details && typeof caught.details === "object" && "shortages" in caught.details) {
        const shortages = (caught.details as { shortages: Array<{ name: string; missing: string; unit: string }> }).shortages;
        setFormError(`${caught.message} ${shortages.map((item) => `${item.name}: faltan ${item.missing} ${item.unit}`).join(". ")}`);
      } else {
        setFormError(errorText(caught));
      }
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Spinner />;
  if (error) return <Alert>{error}</Alert>;

  return (
    <div className="space-y-5">
      <Link className="text-sm text-muted hover:text-ink" to="/despachos">Volver a despachos</Link>
      <div>
        <h1 className="font-serif text-4xl">Preparar despacho</h1>
        <p className="text-sm text-muted">Guardar el borrador reserva las unidades y baja el disponible. La salida se confirma en el detalle.</p>
      </div>
      <form className="space-y-4" onSubmit={save}>
        {formError ? <Alert>{formError}</Alert> : null}
        <div className="panel grid gap-3 p-5 sm:grid-cols-2">
          <Field label="Código"><Input value={code} onChange={(event) => setCode(event.target.value)} required /></Field>
          <Field label="Evento">
            <Select value={eventId} onChange={(event) => setEventId(event.target.value)} required>
              <option value="">Selecciona</option>
              {events.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
            </Select>
          </Field>
          <Field label="Fecha de salida"><Input type="date" value={departureDate} onChange={(event) => setDepartureDate(event.target.value)} required /></Field>
          <Field label="Responsable de entrega"><Input value={deliveryResponsible} onChange={(event) => setDeliveryResponsible(event.target.value)} required /></Field>
          <Field label="Responsable de recepción"><Input value={receptionResponsible} onChange={(event) => setReceptionResponsible(event.target.value)} required /></Field>
          <Field label="Observaciones"><Textarea value={notes} onChange={(event) => setNotes(event.target.value)} /></Field>
        </div>
        <div className="space-y-3">
          {lines.map((line, index) => {
            const asset = assets.find((item) => item.id === line.assetId);
            return (
              <article key={line.key} className="panel space-y-3 p-4">
                <div className="grid gap-3 sm:grid-cols-[1fr_140px_auto]">
                  <Field label="Artículo">
                    <Select
                      value={line.assetId}
                      onChange={(event) => {
                        const next = [...lines];
                        next[index] = { ...line, assetId: event.target.value, quantity: "1", unitIds: [] };
                        setLines(next);
                        setCheck(null);
                      }}
                      required
                    >
                      <option value="">Selecciona</option>
                      {assets.map((item) => (
                        <option key={item.id} value={item.id}>{item.name} · disponible {item.available}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Cantidad">
                    <Input
                      inputMode="numeric"
                      value={line.quantity}
                      disabled={asset?.controlMode === "individual"}
                      onChange={(event) => {
                        const next = [...lines];
                        next[index] = { ...line, quantity: event.target.value };
                        setLines(next);
                      }}
                      required
                    />
                  </Field>
                  <div className="flex items-end">
                    <Button
                      variant="ghost"
                      type="button"
                      disabled={lines.length === 1}
                      onClick={() => setLines(lines.filter((item) => item.key !== line.key))}
                    >
                      Quitar
                    </Button>
                  </div>
                </div>
                {asset?.controlMode === "individual" ? (
                  <div className="space-y-1">
                    <p className="text-sm font-medium">Equipos disponibles</p>
                    {asset.units.filter((unit) => unit.status === "available").map((unit) => (
                      <label key={unit.id} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={line.unitIds.includes(unit.id)}
                          onChange={(event) => {
                            const unitIds = event.target.checked ? [...line.unitIds, unit.id] : line.unitIds.filter((id) => id !== unit.id);
                            const next = [...lines];
                            next[index] = { ...line, unitIds, quantity: String(unitIds.length) };
                            setLines(next);
                          }}
                        />
                        {unit.code}
                      </label>
                    ))}
                  </div>
                ) : null}
              </article>
            );
          })}
          <Button type="button" variant="ghost" onClick={() => setLines([...lines, { key: crypto.randomUUID(), assetId: "", quantity: "1", unitIds: [] }])}>
            Agregar artículo
          </Button>
        </div>
        {check ? (
          <div className="panel p-4 text-sm">
            <p className="font-medium">{check.every((line) => line.ok) ? "Hay disponibilidad para esta lista." : "Falta disponibilidad."}</p>
            <ul className="mt-2 space-y-1">
              {check.map((line) => (
                <li key={`${line.assetName}-${line.requested}`}>
                  {line.assetName}: pedido {line.requested}, disponible {line.available} {line.controlUnitLabel}
                  {line.ok ? "" : ` · faltan ${line.shortage}`}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="ghost" onClick={() => void verify()}>Verificar disponibilidad</Button>
          <Button disabled={saving} type="submit">{saving ? "Guardando…" : "Guardar borrador"}</Button>
        </div>
      </form>
    </div>
  );
}
