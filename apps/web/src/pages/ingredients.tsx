import { useEffect, useState, type FormEvent } from "react";
import { Alert, Badge, Button, Empty, Field, Input, Modal, Pager, Select, Spinner } from "../components/ui";
import { api, errorText, operationId, type Page } from "../lib/api";
import { money } from "../lib/format";

interface Ingredient {
  id: string;
  code: string;
  name: string;
  categoryId: string;
  categoryName: string | null;
  baseUnit: string;
  onHand: string;
  reserved: string;
  available: string;
  onHandMajor: string;
  majorUnit: string;
  minStock: string;
  unitCostPerMajor: string;
  stockValue: string;
  supplierName: string | null;
  storageLocation: string | null;
  active: boolean;
  lowStock: boolean;
}

interface Category {
  id: string;
  name: string;
  kind: string;
  active: boolean;
}

const emptyForm = {
  code: "",
  name: "",
  categoryId: "",
  baseUnit: "g",
  minStock: "0",
  unitCost: "",
  costUnit: "kg",
  supplierName: "",
  storageLocation: "",
  openingQuantity: "",
  openingUnit: "kg",
};

export function IngredientsPage() {
  const [q, setQ] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page<Ingredient> | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  async function load(nextPage = page, query = q, low = lowOnly) {
    setError("");
    try {
      const params = new URLSearchParams({ page: String(nextPage), pageSize: "10", q: query });
      if (low) params.set("lowStock", "true");
      const data = await api<Page<Ingredient>>(`/api/ingredients?${params}`);
      setResult(data);
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  useEffect(() => {
    void load();
    api<{ data: Category[] }>("/api/categories?kind=ingredient")
      .then((response) => setCategories(response.data.filter((item) => item.active)))
      .catch((caught) => setError(errorText(caught)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, q, lowOnly]);

  async function create(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      await api("/api/ingredients", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          operationId: operationId(),
          supplierName: form.supplierName || null,
          storageLocation: form.storageLocation || null,
          openingQuantity: form.openingQuantity || undefined,
        }),
      });
      setOpen(false);
      setForm(emptyForm);
      await load(1);
      setPage(1);
    } catch (caught) {
      setFormError(errorText(caught));
    } finally {
      setSaving(false);
    }
  }

  async function deactivate(item: Ingredient) {
    if (!window.confirm(`¿Desactivar ${item.name}? Se conserva el historial.`)) return;
    try {
      await api(`/api/ingredients/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ operationId: operationId(), active: false }),
      });
      await load();
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl">Insumos</h1>
          <p className="text-sm text-muted">El stock inicial se registra como un ajuste. No se borra un insumo con historia.</p>
        </div>
        <Button onClick={() => setOpen(true)}>Nuevo insumo</Button>
      </div>
      <div className="flex flex-wrap gap-3">
        <Input
          className="max-w-xs"
          placeholder="Buscar por nombre o código"
          value={q}
          onChange={(event) => {
            setPage(1);
            setQ(event.target.value);
          }}
        />
        <label className="flex items-center gap-2 rounded-xl border border-line bg-card px-3 py-2 text-sm shadow-sm">
          <input type="checkbox" checked={lowOnly} onChange={(event) => { setPage(1); setLowOnly(event.target.checked); }} />
          Solo stock bajo
        </label>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      {!result ? <Spinner /> : result.data.length === 0 ? (
        <Empty title="Sin insumos" text="Crea una categoría y luego el primer insumo. Si no hay registros, el valor del inventario no se estima." />
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-sm">
              <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Insumo</th>
                  <th className="px-4 py-3 font-medium">Disponible</th>
                  <th className="px-4 py-3 font-medium">Reservado</th>
                  <th className="px-4 py-3 font-medium">Físico</th>
                  <th className="px-4 py-3 font-medium">Valor</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 font-medium">Acción</th>
                </tr>
              </thead>
              <tbody>
                {result.data.map((item) => (
                  <tr key={item.id} className="border-t border-line">
                    <td className="px-4 py-3">
                      <p className="font-medium">{item.name}</p>
                      <p className="text-xs text-muted">{item.code} · {item.categoryName ?? "Sin categoría"}</p>
                    </td>
                    <td className="px-4 py-3">{item.available} {item.baseUnit}</td>
                    <td className="px-4 py-3">{item.reserved} {item.baseUnit}</td>
                    <td className="px-4 py-3">{item.onHand} {item.baseUnit} <span className="text-muted">({item.onHandMajor} {item.majorUnit})</span></td>
                    <td className="px-4 py-3">{money(item.stockValue)}</td>
                    <td className="px-4 py-3">
                      {item.lowStock ? <Badge tone="danger">Stock bajo</Badge> : item.active ? <Badge tone="ok">Activo</Badge> : <Badge>Inactivo</Badge>}
                    </td>
                    <td className="px-4 py-3">
                      {item.active ? (
                        <Button variant="ghost" onClick={() => void deactivate(item)}>Desactivar</Button>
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
        <Modal title="Nuevo insumo" onClose={() => setOpen(false)}>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={create}>
            {formError ? <div className="sm:col-span-2"><Alert>{formError}</Alert></div> : null}
            <Field label="Código"><Input value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} required /></Field>
            <Field label="Nombre"><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></Field>
            <Field label="Categoría">
              <Select value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })} required>
                <option value="">Selecciona</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </Select>
            </Field>
            <Field label="Unidad base" hint="No se puede cambiar después. Sólidos en gramos, líquidos en mililitros.">
              <Select value={form.baseUnit} onChange={(event) => setForm({ ...form, baseUnit: event.target.value, costUnit: event.target.value === "ml" ? "L" : event.target.value === "und" ? "und" : "kg", openingUnit: event.target.value === "ml" ? "L" : event.target.value === "und" ? "und" : "kg" })}>
                <option value="g">Gramos</option>
                <option value="ml">Mililitros</option>
                <option value="und">Unidades</option>
              </Select>
            </Field>
            <Field label="Stock mínimo"><Input value={form.minStock} onChange={(event) => setForm({ ...form, minStock: event.target.value })} /></Field>
            <Field label="Costo"><Input value={form.unitCost} onChange={(event) => setForm({ ...form, unitCost: event.target.value })} required placeholder="0.00" /></Field>
            <Field label="Costo por">
              <Select value={form.costUnit} onChange={(event) => setForm({ ...form, costUnit: event.target.value })}>
                {unitsFor(form.baseUnit).map((unit) => <option key={unit} value={unit}>{unit}</option>)}
              </Select>
            </Field>
            <Field label="Cantidad inicial" hint="Opcional. Genera un movimiento de apertura.">
              <Input value={form.openingQuantity} onChange={(event) => setForm({ ...form, openingQuantity: event.target.value })} />
            </Field>
            <Field label="Unidad de la cantidad inicial">
              <Select value={form.openingUnit} onChange={(event) => setForm({ ...form, openingUnit: event.target.value })}>
                {unitsFor(form.baseUnit).map((unit) => <option key={unit} value={unit}>{unit}</option>)}
              </Select>
            </Field>
            <Field label="Proveedor"><Input value={form.supplierName} onChange={(event) => setForm({ ...form, supplierName: event.target.value })} /></Field>
            <Field label="Ubicación"><Input value={form.storageLocation} onChange={(event) => setForm({ ...form, storageLocation: event.target.value })} /></Field>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <Button variant="ghost" type="button" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button disabled={saving} type="submit">{saving ? "Guardando…" : "Guardar"}</Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

function unitsFor(base: string): string[] {
  if (base === "ml") return ["ml", "L"];
  if (base === "und") return ["und"];
  return ["g", "kg"];
}
