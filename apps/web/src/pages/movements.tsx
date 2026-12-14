import { useEffect, useState, type FormEvent } from "react";
import { Alert, Badge, Button, Empty, Field, Input, Modal, MovementMark, Pager, Select, Spinner } from "../components/ui";
import { api, errorText, fetchAll, operationId, type Page } from "../lib/api";
import { formatDate } from "../lib/format";

interface Movement {
  id: string;
  ingredientName: string;
  type: string;
  typeLabel: string;
  quantity: string;
  baseUnit: string;
  occurredAt: string;
  reason: string;
  userName: string;
  sourceDocument: string | null;
  compensated: boolean;
}
interface Ingredient { id: string; name: string; baseUnit: string; active: boolean }

const TYPES = [
  ["purchase_in", "Entrada por compra"],
  ["kitchen_out", "Consumo de cocina"],
  ["waste_out", "Merma"],
  ["adjustment_in", "Ajuste de entrada"],
  ["adjustment_out", "Ajuste de salida"],
] as const;

export function MovementsPage() {
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page<Movement> | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [form, setForm] = useState({ ingredientId: "", movementType: "purchase_in", quantity: "", unitCode: "g", reason: "", sourceDocument: "", unitCost: "", costUnit: "kg" });
  const [formError, setFormError] = useState("");

  async function load() {
    const params = new URLSearchParams({ page: String(page), pageSize: "12", q });
    if (type) params.set("type", type);
    setResult(await api(`/api/movements?${params}`));
  }

  useEffect(() => {
    load().catch((caught) => setError(errorText(caught)));
  }, [page, q, type]);

  async function openForm() {
    setIngredients(await fetchAll<Ingredient>("/api/ingredients?active=true"));
    setOpen(true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setFormError("");
    try {
      await api("/api/movements", {
        method: "POST",
        body: JSON.stringify({
          operationId: operationId(),
          ingredientId: form.ingredientId,
          type: form.movementType,
          quantity: form.quantity,
          unitCode: form.unitCode,
          reason: form.reason,
          sourceDocument: form.sourceDocument || null,
          unitCost: form.unitCost || undefined,
          costUnit: form.unitCost ? form.costUnit : undefined,
        }),
      });
      setOpen(false);
      await load();
    } catch (caught) {
      setFormError(errorText(caught));
    }
  }

  async function compensate(movement: Movement) {
    const reason = window.prompt("Motivo de la compensación. El movimiento original no se borra.");
    if (!reason) return;
    try {
      await api(`/api/movements/${movement.id}/compensate`, {
        method: "POST",
        body: JSON.stringify({ operationId: operationId(), reason }),
      });
      await load();
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  const selected = ingredients.find((item) => item.id === form.ingredientId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl">Movimientos</h1>
          <p className="text-sm text-muted">Los confirmados no se editan. Una corrección crea un movimiento compensatorio.</p>
        </div>
        <Button onClick={() => void openForm()}>Registrar movimiento</Button>
      </div>
      <div className="flex flex-wrap gap-3">
        <Input className="max-w-xs" placeholder="Buscar" value={q} onChange={(event) => { setPage(1); setQ(event.target.value); }} />
        <Select className="max-w-xs" value={type} onChange={(event) => { setPage(1); setType(event.target.value); }}>
          <option value="">Todos los tipos</option>
          {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      {!result ? <Spinner /> : result.data.length === 0 ? (
        <Empty title="Sin movimientos" text="Cada cambio de stock queda aquí, con motivo, usuario e identificador de operación." />
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Fecha</th>
                  <th className="px-4 py-3 font-medium">Insumo</th>
                  <th className="px-4 py-3 font-medium">Tipo</th>
                  <th className="px-4 py-3 font-medium">Cantidad</th>
                  <th className="px-4 py-3 font-medium">Motivo</th>
                  <th className="px-4 py-3 font-medium"></th>
                </tr>
              </thead>
              <tbody>
                {result.data.map((item) => (
                  <tr key={item.id} className="border-t border-line">
                    <td className="px-4 py-3">{formatDate(item.occurredAt)}</td>
                    <td className="px-4 py-3">{item.ingredientName}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex flex-wrap items-center gap-2">
                        <MovementMark label={item.typeLabel} />
                        {item.compensated ? <Badge tone="neutral">Compensado</Badge> : null}
                      </span>
                    </td>
                    <td className="px-4 py-3">{item.quantity} {item.baseUnit}</td>
                    <td className="px-4 py-3">{item.reason}{item.sourceDocument ? ` · ${item.sourceDocument}` : ""}</td>
                    <td className="px-4 py-3">
                      {!item.compensated && !item.type.startsWith("compensation") && item.type !== "reserve" && item.type !== "release" ? (
                        <Button variant="ghost" onClick={() => void compensate(item)}>Compensar</Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={result.page} pages={result.pages} total={result.total} onPage={setPage} />
        </div>
      )}
      {open ? (
        <Modal title="Nuevo movimiento" onClose={() => setOpen(false)}>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={save}>
            {formError ? <div className="sm:col-span-2"><Alert>{formError}</Alert></div> : null}
            <Field label="Insumo">
              <Select value={form.ingredientId} onChange={(event) => {
                const ingredient = ingredients.find((item) => item.id === event.target.value);
                const unit = ingredient?.baseUnit ?? "g";
                setForm({ ...form, ingredientId: event.target.value, unitCode: unit, costUnit: unit === "ml" ? "L" : unit === "und" ? "und" : "kg" });
              }} required>
                <option value="">Selecciona</option>
                {ingredients.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </Select>
            </Field>
            <Field label="Tipo">
              <Select value={form.movementType} onChange={(event) => setForm({ ...form, movementType: event.target.value })}>
                {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </Select>
            </Field>
            <Field label="Cantidad"><Input value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} required /></Field>
            <Field label="Unidad">
              <Select value={form.unitCode} onChange={(event) => setForm({ ...form, unitCode: event.target.value })}>
                {(selected?.baseUnit === "ml" ? ["ml", "L"] : selected?.baseUnit === "und" ? ["und"] : ["g", "kg", "mg"]).map((unit) => <option key={unit} value={unit}>{unit}</option>)}
              </Select>
            </Field>
            {form.movementType === "purchase_in" || form.movementType === "adjustment_in" ? (
              <>
                <Field label="Costo unitario"><Input value={form.unitCost} onChange={(event) => setForm({ ...form, unitCost: event.target.value })} /></Field>
                <Field label="Unidad del costo">
                  <Select value={form.costUnit} onChange={(event) => setForm({ ...form, costUnit: event.target.value })}>
                    {(selected?.baseUnit === "ml" ? ["ml", "L"] : selected?.baseUnit === "und" ? ["und"] : ["g", "kg"]).map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                  </Select>
                </Field>
              </>
            ) : null}
            <Field label="Documento"><Input value={form.sourceDocument} onChange={(event) => setForm({ ...form, sourceDocument: event.target.value })} /></Field>
            <Field label="Motivo"><Input value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} required /></Field>
            <div className="sm:col-span-2 flex justify-end"><Button type="submit">Registrar</Button></div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
