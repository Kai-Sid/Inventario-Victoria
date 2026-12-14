import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Alert, Badge, Button, Empty, Field, Input, Modal, Pager, Select, Spinner, Textarea } from "../components/ui";
import { api, errorText, operationId, type Page } from "../lib/api";
import { useAuth } from "../lib/auth";

interface AssetRow {
  id: string;
  code: string;
  name: string;
  category: string;
  categoryLabel: string;
  controlMode: string;
  controlModeLabel: string;
  controlUnit: string;
  controlUnitLabel: string;
  totalRegistered: string;
  available: string;
  reserved: string;
  dispatchedOutstanding: string;
  inRepair: string;
  writtenOff: string;
  active: boolean;
  location: string | null;
}

interface MetaOption {
  id: string;
  label: string;
}

const emptyForm = {
  code: "",
  name: "",
  category: "chairs",
  controlMode: "quantity",
  controlUnit: "und",
  totalRegistered: "1",
  unitCodes: "",
  location: "",
  notes: "",
};

export function AssetsPage() {
  const { user } = useAuth();
  const canWrite = user?.role === "admin" || user?.role === "almacen";
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [controlMode, setControlMode] = useState("");
  const [active, setActive] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page<AssetRow> | null>(null);
  const [categories, setCategories] = useState<MetaOption[]>([]);
  const [modes, setModes] = useState<MetaOption[]>([]);
  const [units, setUnits] = useState<MetaOption[]>([]);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);

  async function load(nextPage = page) {
    const params = new URLSearchParams({ page: String(nextPage), pageSize: "10", q });
    if (category) params.set("category", category);
    if (controlMode) params.set("controlMode", controlMode);
    if (active) params.set("active", active);
    setResult(await api<Page<AssetRow>>(`/api/assets?${params}`));
  }

  useEffect(() => {
    setError("");
    load().catch((caught) => setError(errorText(caught)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, q, category, controlMode, active]);

  useEffect(() => {
    api<{ data: { categories: MetaOption[]; controlModes: MetaOption[]; controlUnits: MetaOption[] } }>("/api/asset-meta")
      .then((response) => {
        setCategories(response.data.categories);
        setModes(response.data.controlModes);
        setUnits(response.data.controlUnits);
      })
      .catch((caught) => setError(errorText(caught)));
  }, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const codes = form.unitCodes
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((code) => ({ code }));
      await api("/api/assets", {
        method: "POST",
        body: JSON.stringify({
          operationId: operationId(),
          code: form.code,
          name: form.name,
          category: form.category,
          controlMode: form.controlMode,
          controlUnit: form.controlUnit,
          totalRegistered: form.controlMode === "quantity" ? form.totalRegistered : undefined,
          units: form.controlMode === "individual" ? codes : undefined,
          location: form.location || null,
          notes: form.notes || null,
        }),
      });
      setOpen(false);
      setForm(emptyForm);
      setPage(1);
      await load(1);
    } catch (caught) {
      setFormError(errorText(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl">Menajería y mobiliario</h1>
          <p className="text-sm text-muted">Artículos reutilizables. El disponible lo calcula el servidor y no se edita a mano.</p>
        </div>
        {canWrite ? <Button onClick={() => setOpen(true)}>Nuevo artículo</Button> : null}
      </div>
      <div className="flex flex-wrap gap-3">
        <Input className="max-w-xs" placeholder="Buscar por nombre o código" value={q} onChange={(event) => { setPage(1); setQ(event.target.value); }} />
        <Select className="max-w-[220px]" value={category} onChange={(event) => { setPage(1); setCategory(event.target.value); }}>
          <option value="">Todas las categorías</option>
          {categories.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </Select>
        <Select className="max-w-[220px]" value={controlMode} onChange={(event) => { setPage(1); setControlMode(event.target.value); }}>
          <option value="">Todos los controles</option>
          {modes.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </Select>
        <Select className="max-w-[180px]" value={active} onChange={(event) => { setPage(1); setActive(event.target.value); }}>
          <option value="">Activos e inactivos</option>
          <option value="true">Activos</option>
          <option value="false">Inactivos</option>
        </Select>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      {!result ? <Spinner /> : result.data.length === 0 ? (
        <Empty title="Sin artículos" text="Registra sillas, vajilla o equipos. El disponible aparece cuando el servidor calcula el saldo." />
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Artículo</th>
                  <th className="px-4 py-3 font-medium">Disponible</th>
                  <th className="px-4 py-3 font-medium">Reservado</th>
                  <th className="px-4 py-3 font-medium">Despachado</th>
                  <th className="px-4 py-3 font-medium">Reparación</th>
                  <th className="px-4 py-3 font-medium">Baja</th>
                  <th className="px-4 py-3 font-medium">Total</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {result.data.map((item) => (
                  <tr key={item.id} className="border-t border-line">
                    <td className="px-4 py-3">
                      <Link className="font-medium hover:underline" to={`/menajeria/${item.id}`}>{item.name}</Link>
                      <p className="text-xs text-muted">{item.code} · {item.categoryLabel} · {item.controlModeLabel}</p>
                    </td>
                    <td className="px-4 py-3">{item.available} {item.controlUnitLabel}</td>
                    <td className="px-4 py-3">{item.reserved}</td>
                    <td className="px-4 py-3">{item.dispatchedOutstanding}</td>
                    <td className="px-4 py-3">{item.inRepair}</td>
                    <td className="px-4 py-3">{item.writtenOff}</td>
                    <td className="px-4 py-3">{item.totalRegistered}</td>
                    <td className="px-4 py-3">{item.active ? <Badge tone="ok">Activo</Badge> : <Badge>Inactivo</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={result.page} pages={result.pages} total={result.total} onPage={setPage} />
        </div>
      )}
      {open ? (
        <Modal title="Nuevo artículo" onClose={() => setOpen(false)}>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={create}>
            {formError ? <div className="sm:col-span-2"><Alert>{formError}</Alert></div> : null}
            <Field label="Código"><Input value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} required /></Field>
            <Field label="Nombre"><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></Field>
            <Field label="Categoría">
              <Select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
                {categories.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </Select>
            </Field>
            <Field label="Unidad de control">
              <Select value={form.controlUnit} onChange={(event) => setForm({ ...form, controlUnit: event.target.value })}>
                {units.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </Select>
            </Field>
            <Field label="Control" hint="La cantidad agrupa piezas iguales. El equipo individual exige un código por pieza.">
              <Select value={form.controlMode} onChange={(event) => setForm({ ...form, controlMode: event.target.value })}>
                {modes.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </Select>
            </Field>
            {form.controlMode === "quantity" ? (
              <Field label="Cantidad total registrada" hint="El disponible inicial será esta cantidad. No se envía un disponible aparte.">
                <Input inputMode="numeric" min={1} value={form.totalRegistered} onChange={(event) => setForm({ ...form, totalRegistered: event.target.value })} required />
              </Field>
            ) : (
              <Field label="Códigos de cada equipo" hint="Un código por línea. El total se calcula con esos identificadores.">
                <Textarea value={form.unitCodes} onChange={(event) => setForm({ ...form, unitCodes: event.target.value })} required />
              </Field>
            )}
            <Field label="Ubicación"><Input value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} /></Field>
            <Field label="Observaciones"><Textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></Field>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <Button variant="ghost" type="button" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button disabled={saving} type="submit">{saving ? "Guardando…" : "Registrar"}</Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
