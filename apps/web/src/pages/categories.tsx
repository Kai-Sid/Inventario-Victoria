import { useEffect, useState, type FormEvent } from "react";
import { Alert, Button, Empty, Field, Input, Spinner } from "../components/ui";
import { api, errorText, operationId } from "../lib/api";

interface Category {
  id: string;
  name: string;
  kind: "ingredient" | "dish";
  active: boolean;
}

interface Unit {
  code: string;
  name: string;
  dimension: string;
  base: string;
}

export function CategoriesPage() {
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"ingredient" | "dish">("ingredient");

  async function load() {
    try {
      const [cats, unitList] = await Promise.all([
        api<{ data: Category[] }>("/api/categories"),
        api<{ data: Unit[] }>("/api/units"),
      ]);
      setCategories(cats.data);
      setUnits(unitList.data);
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await api("/api/categories", { method: "POST", body: JSON.stringify({ operationId: operationId(), name, kind }) });
      setName("");
      await load();
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  async function toggle(category: Category) {
    if (category.active && !window.confirm(`¿Desactivar la categoría ${category.name}?`)) return;
    try {
      await api(`/api/categories/${category.id}`, {
        method: "PATCH",
        body: JSON.stringify({ operationId: operationId(), active: !category.active }),
      });
      await load();
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-4xl">Categorías y unidades</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Las unidades son un catálogo cerrado para impedir conversiones entre masa, volumen y unidades.
        </p>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      <form className="panel grid gap-3 p-5 md:grid-cols-[1fr_180px_auto] md:items-end" onSubmit={create}>
        <Field label="Nombre"><Input value={name} onChange={(event) => setName(event.target.value)} required /></Field>
        <Field label="Tipo">
          <select className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm" value={kind} onChange={(event) => setKind(event.target.value as "ingredient" | "dish")}>
            <option value="ingredient">Insumos</option>
            <option value="dish">Platos</option>
          </select>
        </Field>
        <Button type="submit">Agregar</Button>
      </form>
      {!categories ? <Spinner /> : categories.length === 0 ? (
        <Empty title="Sin categorías" text="Crea al menos una categoría de insumos y otra de platos." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {(["ingredient", "dish"] as const).map((group) => (
            <article key={group} className="panel overflow-hidden">
              <header className="border-b border-line px-5 py-4 font-serif text-2xl">{group === "ingredient" ? "Insumos" : "Platos"}</header>
              <ul>
                {categories.filter((item) => item.kind === group).map((item) => (
                  <li key={item.id} className="flex items-center justify-between border-t border-line px-5 py-3 text-sm">
                    <span className={item.active ? "" : "text-muted"}>{item.name}</span>
                    <Button variant="ghost" onClick={() => void toggle(item)}>{item.active ? "Desactivar" : "Activar"}</Button>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      )}
      <article className="panel overflow-hidden">
        <header className="border-b border-line px-5 py-4">
          <h2 className="font-serif text-2xl">Unidades permitidas</h2>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-5 py-3 font-medium">Unidad</th>
                <th className="px-5 py-3 font-medium">Dimensión</th>
                <th className="px-5 py-3 font-medium">Base</th>
              </tr>
            </thead>
            <tbody>
              {units.map((unit) => (
                <tr key={unit.code} className="border-t border-line">
                  <td className="px-5 py-3">{unit.name} ({unit.code})</td>
                  <td className="px-5 py-3">{unit.dimension === "mass" ? "Masa" : unit.dimension === "volume" ? "Volumen" : "Conteo"}</td>
                  <td className="px-5 py-3">{unit.base}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </div>
  );
}
