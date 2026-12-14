import { useEffect, useState, type FormEvent } from "react";
import { Alert, Button, Empty, Field, Input, Modal, Pager, Select, Spinner, Textarea } from "../components/ui";
import { api, errorText, fetchAll, operationId, type Page } from "../lib/api";
import { money } from "../lib/format";

interface Ingredient {
  id: string;
  name: string;
  baseUnit: string;
  active: boolean;
}
interface Category { id: string; name: string; kind: string; active: boolean }
interface DishLine { ingredientId: string; ingredientName: string; quantity: string; unitCode: string; lineCost: string }
interface Dish {
  id: string;
  code: string;
  name: string;
  categoryName: string | null;
  referencePortions: string;
  estimatedCost: string;
  costPerPortion: string;
  active: boolean;
  lines: DishLine[];
  description: string | null;
  categoryId: string;
}
interface DraftLine { ingredientId: string; quantity: string; unitCode: string }

export function DishesPage() {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page<Dish> | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [description, setDescription] = useState("");
  const [portions, setPortions] = useState("10");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [line, setLine] = useState<DraftLine>({ ingredientId: "", quantity: "", unitCode: "g" });
  const [formError, setFormError] = useState("");

  async function load() {
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: "8", q });
      setResult(await api<Page<Dish>>(`/api/dishes?${params}`));
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  useEffect(() => {
    void load();
  }, [page, q]);

  function units(base: string): string[] {
    if (base === "ml") return ["ml", "L"];
    if (base === "und") return ["und"];
    return ["g", "kg"];
  }

  async function openForm() {
    setFormError("");
    const [items, cats] = await Promise.all([
      fetchAll<Ingredient>("/api/ingredients?active=true"),
      api<{ data: Category[] }>("/api/categories?kind=dish"),
    ]);
    setIngredients(items.filter((item) => item.active));
    setCategories(cats.data.filter((item) => item.active));
    setOpen(true);
  }

  function addLine() {
    if (!line.ingredientId || !line.quantity) return;
    if (lines.some((item) => item.ingredientId === line.ingredientId)) {
      setFormError("Cada insumo va una sola vez. Suma la cantidad en la misma línea.");
      return;
    }
    setLines([...lines, line]);
    setLine({ ingredientId: "", quantity: "", unitCode: "g" });
    setFormError("");
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setFormError("");
    try {
      await api("/api/dishes", {
        method: "POST",
        body: JSON.stringify({
          operationId: operationId(),
          code,
          name,
          categoryId,
          description: description || null,
          referencePortions: portions,
          lines,
        }),
      });
      setOpen(false);
      setCode("");
      setName("");
      setDescription("");
      setLines([]);
      await load();
    } catch (caught) {
      setFormError(errorText(caught));
    }
  }

  const selected = ingredients.find((item) => item.id === line.ingredientId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl">Platos y recetas</h1>
          <p className="text-sm text-muted">El costo usa el precio vigente. Los eventos guardan una copia al reservar.</p>
        </div>
        <Button onClick={() => void openForm()}>Nuevo plato</Button>
      </div>
      <Input className="max-w-xs" placeholder="Buscar plato" value={q} onChange={(event) => { setPage(1); setQ(event.target.value); }} />
      {error ? <Alert>{error}</Alert> : null}
      {!result ? <Spinner /> : result.data.length === 0 ? (
        <Empty title="Sin platos" text="Una receta vincula cada línea con un insumo activo. Los ejemplos de prueba, si existen, no son recetas de Victoria." />
      ) : (
        <div className="grid gap-4">
          {result.data.map((dish) => (
            <article key={dish.id} className="panel p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.16em] text-muted">{dish.code} · {dish.categoryName}</p>
                  <h2 className="font-serif text-3xl">{dish.name}</h2>
                  <p className="text-sm text-muted">{dish.referencePortions} porciones de referencia</p>
                </div>
                <div className="text-right text-sm">
                  <p>Receta {money(dish.estimatedCost)}</p>
                  <p className="text-muted">Porción {money(dish.costPerPortion)}</p>
                </div>
              </div>
              <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                {dish.lines.map((item) => (
                  <li key={item.ingredientId} className="rounded-xl bg-paper px-3 py-2 text-sm">
                    {item.ingredientName}: {item.quantity} {item.unitCode}
                    <span className="text-muted"> · {money(item.lineCost)}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
          <div className="panel"><Pager page={result.page} pages={result.pages} total={result.total} onPage={setPage} /></div>
        </div>
      )}
      {open ? (
        <Modal title="Nuevo plato" onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={save}>
            {formError ? <Alert>{formError}</Alert> : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Código"><Input value={code} onChange={(event) => setCode(event.target.value)} required /></Field>
              <Field label="Nombre"><Input value={name} onChange={(event) => setName(event.target.value)} required /></Field>
              <Field label="Categoría">
                <Select value={categoryId} onChange={(event) => setCategoryId(event.target.value)} required>
                  <option value="">Selecciona</option>
                  {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </Select>
              </Field>
              <Field label="Porciones de referencia"><Input value={portions} onChange={(event) => setPortions(event.target.value)} required /></Field>
            </div>
            <Field label="Descripción"><Textarea value={description} onChange={(event) => setDescription(event.target.value)} /></Field>
            <div className="grid gap-2 rounded-xl bg-paper p-3 sm:grid-cols-[1fr_120px_120px_auto] sm:items-end">
              <Field label="Insumo">
                <Select value={line.ingredientId} onChange={(event) => {
                  const ingredient = ingredients.find((item) => item.id === event.target.value);
                  setLine({ ...line, ingredientId: event.target.value, unitCode: ingredient?.baseUnit === "ml" ? "ml" : ingredient?.baseUnit === "und" ? "und" : "g" });
                }}>
                  <option value="">Selecciona</option>
                  {ingredients.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </Select>
              </Field>
              <Field label="Cantidad"><Input value={line.quantity} onChange={(event) => setLine({ ...line, quantity: event.target.value })} /></Field>
              <Field label="Unidad">
                <Select value={line.unitCode} onChange={(event) => setLine({ ...line, unitCode: event.target.value })}>
                  {units(selected?.baseUnit ?? "g").map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                </Select>
              </Field>
              <Button type="button" variant="ghost" onClick={addLine}>Añadir</Button>
            </div>
            <ul className="text-sm">
              {lines.map((item) => (
                <li key={item.ingredientId} className="flex justify-between border-t border-line py-2">
                  <span>{ingredients.find((ingredient) => ingredient.id === item.ingredientId)?.name}: {item.quantity} {item.unitCode}</span>
                  <button type="button" className="text-danger" onClick={() => setLines(lines.filter((row) => row.ingredientId !== item.ingredientId))}>Quitar</button>
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" type="button" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button type="submit">Guardar receta</Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
