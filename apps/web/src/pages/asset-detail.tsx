import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { Alert, Badge, Button, Field, Input, Select, Spinner, Textarea } from "../components/ui";
import { api, errorText, operationId } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDate } from "../lib/format";

interface UnitRow {
  id: string;
  code: string;
  status: string;
  statusLabel: string;
}
interface AssetDetail {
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
  notes: string | null;
  units: UnitRow[];
  createdAt: string;
  updatedAt: string;
}
interface MetaOption { id: string; label: string }

export function AssetDetailPage() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const canWrite = user?.role === "admin" || user?.role === "almacen";
  const [asset, setAsset] = useState<AssetDetail | null>(null);
  const [categories, setCategories] = useState<MetaOption[]>([]);
  const [units, setUnits] = useState<MetaOption[]>([]);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [controlUnit, setControlUnit] = useState("und");
  const [totalRegistered, setTotalRegistered] = useState("");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [active, setActive] = useState(true);
  const [addUnits, setAddUnits] = useState("");
  const [repairQuantity, setRepairQuantity] = useState("1");
  const [repairUnits, setRepairUnits] = useState<string[]>([]);

  function apply(next: AssetDetail) {
    setAsset(next);
    setName(next.name);
    setCategory(next.category);
    setControlUnit(next.controlUnit);
    setTotalRegistered(next.totalRegistered);
    setLocation(next.location ?? "");
    setNotes(next.notes ?? "");
    setActive(next.active);
    setRepairUnits([]);
  }

  async function load() {
    const response = await api<{ data: AssetDetail }>(`/api/assets/${id}`);
    apply(response.data);
  }

  useEffect(() => {
    setError("");
    load().catch((caught) => setError(errorText(caught)));
    api<{ data: { categories: MetaOption[]; controlUnits: MetaOption[] } }>("/api/asset-meta")
      .then((response) => {
        setCategories(response.data.categories);
        setUnits(response.data.controlUnits);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!asset) return;
    setSaving(true);
    setFormError("");
    try {
      const codes = addUnits.split("\n").map((line) => line.trim()).filter(Boolean).map((code) => ({ code }));
      const response = await api<{ data: AssetDetail }>(`/api/assets/${asset.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          operationId: operationId(),
          name,
          category,
          controlUnit,
          location: location || null,
          notes: notes || null,
          active,
          totalRegistered: asset.controlMode === "quantity" ? totalRegistered : undefined,
          addUnits: asset.controlMode === "individual" && codes.length > 0 ? codes : undefined,
        }),
      });
      apply(response.data);
      setAddUnits("");
    } catch (caught) {
      setFormError(errorText(caught));
    } finally {
      setSaving(false);
    }
  }

  async function releaseRepair() {
    if (!asset) return;
    const label = asset.controlMode === "individual" ? `${repairUnits.length} equipos` : repairQuantity;
    if (!window.confirm(`¿Liberar ${label} de reparación? Volverán a estar disponibles.`)) return;
    setSaving(true);
    setFormError("");
    try {
      const response = await api<{ data: AssetDetail }>(`/api/assets/${asset.id}/release-repair`, {
        method: "POST",
        body: JSON.stringify({
          operationId: operationId(),
          quantity: asset.controlMode === "quantity" ? repairQuantity : undefined,
          unitIds: asset.controlMode === "individual" ? repairUnits : undefined,
        }),
      });
      apply(response.data);
    } catch (caught) {
      setFormError(errorText(caught));
    } finally {
      setSaving(false);
    }
  }

  if (error && !asset) return <Alert>{error}</Alert>;
  if (!asset) return <Spinner />;
  const inRepairUnits = asset.units.filter((unit) => unit.status === "in_repair");

  return (
    <div className="space-y-5">
      <Link className="text-sm text-muted hover:text-ink" to="/menajeria">Volver a menajería</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-muted">{asset.code}</p>
          <h1 className="font-serif text-4xl">{asset.name}</h1>
          <p className="text-sm text-muted">{asset.categoryLabel} · {asset.controlModeLabel} · {asset.controlUnitLabel}</p>
        </div>
        {asset.active ? <Badge tone="ok">Activo</Badge> : <Badge>Inactivo</Badge>}
      </div>
      {formError ? <Alert>{formError}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Disponible", asset.available],
          ["Reservado", asset.reserved],
          ["Despachado", asset.dispatchedOutstanding],
          ["Reparación", asset.inRepair],
          ["De baja", asset.writtenOff],
          ["Total", asset.totalRegistered],
        ].map(([label, value]) => (
          <article key={label} className="panel p-4">
            <p className="text-xs uppercase tracking-[0.14em] text-muted">{label}</p>
            <p className="mt-2 font-serif text-3xl">{value}</p>
          </article>
        ))}
      </div>
      <p className="text-sm text-muted">
        Disponible = total − reservado − despachado pendiente − reparación − baja. Actualizado {formatDate(asset.updatedAt)}
        {asset.location ? ` · Ubicación: ${asset.location}` : ""}.
      </p>
      {asset.notes ? <p className="text-sm">{asset.notes}</p> : null}
      {asset.controlMode === "individual" ? (
        <article className="panel overflow-hidden">
          <header className="border-b border-line px-5 py-4"><h2 className="font-serif text-2xl">Equipos identificados</h2></header>
          <table className="w-full text-left text-sm">
            <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Código</th>
                <th className="px-4 py-3 font-medium">Estado</th>
              </tr>
            </thead>
            <tbody>
              {asset.units.map((unit) => (
                <tr key={unit.id} className="border-t border-line">
                  <td className="px-4 py-3">{unit.code}</td>
                  <td className="px-4 py-3">{unit.statusLabel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      ) : null}
      {canWrite && asset.inRepair !== "0" ? (
        <article className="panel space-y-3 p-5">
          <h2 className="font-serif text-2xl">Liberar reparación</h2>
          <p className="text-sm text-muted">Hasta que se liberen, las unidades dañadas no vuelven al disponible.</p>
          {asset.controlMode === "quantity" ? (
            <Field label="Cantidad">
              <Input className="max-w-[140px]" inputMode="numeric" value={repairQuantity} onChange={(event) => setRepairQuantity(event.target.value)} />
            </Field>
          ) : (
            <div className="space-y-2">
              {inRepairUnits.map((unit) => (
                <label key={unit.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={repairUnits.includes(unit.id)}
                    onChange={(event) => setRepairUnits(event.target.checked ? [...repairUnits, unit.id] : repairUnits.filter((item) => item !== unit.id))}
                  />
                  {unit.code}
                </label>
              ))}
            </div>
          )}
          <Button disabled={saving} onClick={() => void releaseRepair()}>Liberar</Button>
        </article>
      ) : null}
      {canWrite ? (
        <form className="panel grid gap-3 p-5 sm:grid-cols-2" onSubmit={save}>
          <h2 className="font-serif text-2xl sm:col-span-2">Edición autorizada</h2>
          <Field label="Nombre"><Input value={name} onChange={(event) => setName(event.target.value)} required /></Field>
          <Field label="Categoría">
            <Select value={category} onChange={(event) => setCategory(event.target.value)}>
              {categories.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </Select>
          </Field>
          <Field label="Unidad de control">
            <Select value={controlUnit} onChange={(event) => setControlUnit(event.target.value)}>
              {units.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </Select>
          </Field>
          {asset.controlMode === "quantity" ? (
            <Field label="Cantidad total registrada" hint="No puede bajar de lo reservado, despachado, en reparación o de baja.">
              <Input inputMode="numeric" value={totalRegistered} onChange={(event) => setTotalRegistered(event.target.value)} required />
            </Field>
          ) : (
            <Field label="Agregar códigos" hint="Un código por línea. El modo de control no cambia.">
              <Textarea value={addUnits} onChange={(event) => setAddUnits(event.target.value)} />
            </Field>
          )}
          <Field label="Ubicación"><Input value={location} onChange={(event) => setLocation(event.target.value)} /></Field>
          <Field label="Observaciones"><Textarea value={notes} onChange={(event) => setNotes(event.target.value)} /></Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
            Activo para nuevos despachos
          </label>
          <div className="sm:col-span-2">
            <Button disabled={saving} type="submit">{saving ? "Guardando…" : "Guardar cambios"}</Button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-muted">Tu rol puede consultar el artículo. La edición está reservada a almacén y administración.</p>
      )}
    </div>
  );
}
