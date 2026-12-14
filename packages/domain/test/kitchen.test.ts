import { describe, expect, it } from "vitest";
import { DomainError } from "../src/errors.ts";
import { MemoryStore } from "../src/memory.ts";
import {
  aggregateRequirements,
  availability,
  cancelEvent,
  consumeEvent,
  createCategory,
  createDish,
  createEvent,
  createIngredient,
  listAudit,
  listIngredientDTOs,
  listMovementDTOs,
  planEvent,
  postManualMovement,
  prepareEvent,
  previewDish,
  reserveEvent,
  scaleQuantity,
  updateIngredient,
} from "../src/index.ts";
import { assertCompatible, parseQuantity } from "../src/units.ts";
import type { Actor } from "../src/types.ts";
import type { Store } from "../src/repo.ts";

const admin: Actor = { userId: "user-admin", role: "admin", name: "Ada Admin" };
const cocina: Actor = { userId: "user-cocina", role: "cocina", name: "Ciro Cocina" };
const consulta: Actor = { userId: "user-consulta", role: "consulta", name: "Lia Consulta" };

let sequence = 0;
function op(name: string): string {
  sequence += 1;
  return `op-${name}-${sequence}`;
}

async function fail(work: Promise<unknown>): Promise<DomainError> {
  try {
    await work;
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    return error as DomainError;
  }
  throw new Error("Se esperaba un error de dominio.");
}

async function seedPantry(store: Store) {
  const ingredientCategory = await store.runTransaction((repo) =>
    createCategory(repo, admin, { operationId: op("cat-ins"), name: "Abarrotes", kind: "ingredient" }),
  );
  const dishCategory = await store.runTransaction((repo) =>
    createCategory(repo, admin, { operationId: op("cat-dish"), name: "Platos de prueba", kind: "dish" }),
  );
  const pollo = await store.runTransaction((repo) =>
    createIngredient(repo, admin, {
      operationId: op("pollo"),
      code: "POLLO",
      name: "Pollo (ejemplo)",
      categoryId: ingredientCategory.id,
      baseUnit: "g",
      minStock: "500",
      unitCost: "18.00",
      costUnit: "kg",
      openingQuantity: "5",
      openingUnit: "kg",
    }),
  );
  const arroz = await store.runTransaction((repo) =>
    createIngredient(repo, admin, {
      operationId: op("arroz"),
      code: "ARROZ",
      name: "Arroz crudo (ejemplo)",
      categoryId: ingredientCategory.id,
      baseUnit: "g",
      minStock: "0",
      unitCost: "4.50",
      costUnit: "kg",
      openingQuantity: "3",
      openingUnit: "kg",
    }),
  );
  const aceite = await store.runTransaction((repo) =>
    createIngredient(repo, admin, {
      operationId: op("aceite"),
      code: "ACEITE",
      name: "Aceite (ejemplo)",
      categoryId: ingredientCategory.id,
      baseUnit: "ml",
      minStock: "200",
      unitCost: "8.00",
      costUnit: "L",
      openingQuantity: "1",
      openingUnit: "L",
    }),
  );
  return { ingredientCategory, dishCategory, pollo, arroz, aceite };
}

describe("unidades y recetas", () => {
  it("convierte dentro de la misma dimensión y rechaza masa a volumen", () => {
    expect(parseQuantity("2", "kg")).toBe(parseQuantity("2000", "g"));
    expect(parseQuantity("1", "L")).toBe(parseQuantity("1000", "ml"));
    expect(parseQuantity("300", "g")).toBe(300_000n);
    expect(() => assertCompatible("g", "ml")).toThrow(DomainError);
    expect(() => assertCompatible("ml", "kg")).toThrow(DomainError);
    expect(() => assertCompatible("g", "kg")).not.toThrow();
  });

  it("rechaza convertir kilogramos a mililitros al cargar una receta", async () => {
    const store = new MemoryStore();
    const { dishCategory, pollo } = await seedPantry(store);
    const error = await fail(
      store.runTransaction((repo) =>
        createDish(repo, cocina, {
          operationId: op("bad-unit"),
          code: "MAL",
          name: "Conversión inválida",
          categoryId: dishCategory.id,
          referencePortions: "10",
          lines: [{ ingredientId: pollo.id, quantity: "100", unitCode: "ml" }],
        }),
      ),
    );
    expect(error.code).toBe("UNIT_MISMATCH");
  });

  it("escala una receta de varios ingredientes y suma los insumos compartidos", () => {
    const pollo = parseQuantity("2", "kg");
    const arroz = parseQuantity("1", "kg");
    const arvejas = parseQuantity("300", "g");
    const ten = 10_000n;
    const hundred = 100_000n;
    expect(scaleQuantity(pollo, ten, hundred)).toBe(parseQuantity("20", "kg"));
    expect(scaleQuantity(arroz, ten, hundred)).toBe(parseQuantity("10", "kg"));
    expect(scaleQuantity(arvejas, ten, hundred)).toBe(parseQuantity("3000", "g"));
    expect(scaleQuantity(parseQuantity("100", "g"), 3_000n, 1_000n)).toBe(parseQuantity("33.333", "g"));

    const oilA = { ingredientId: "aceite", quantity: scaleQuantity(parseQuantity("100", "ml"), ten, hundred), baseUnit: "ml" as const };
    const oilB = { ingredientId: "aceite", quantity: scaleQuantity(parseQuantity("50", "ml"), ten, hundred), baseUnit: "ml" as const };
    const lettuce = { ingredientId: "lechuga", quantity: scaleQuantity(parseQuantity("500", "g"), ten, hundred), baseUnit: "g" as const };
    const totals = aggregateRequirements([[oilA, lettuce], [oilB]]);
    expect(totals).toHaveLength(2);
    expect(totals.find((line) => line.ingredientId === "aceite")?.quantity).toBe(parseQuantity("1500", "ml"));
    expect(totals.find((line) => line.ingredientId === "lechuga")?.quantity).toBe(parseQuantity("5000", "g"));
  });
});

describe("inventario, reservas y consumo", () => {
  it("calcula el costo de una receta de varios ingredientes a partir del costo vigente", async () => {
    const store = new MemoryStore();
    const { dishCategory, pollo, arroz, aceite } = await seedPantry(store);
    const dish = await store.runTransaction((repo) =>
      createDish(repo, cocina, {
        operationId: op("arroz-pollo"),
        code: "ARROZ-POLLO",
        name: "Arroz con pollo (ejemplo de prueba)",
        categoryId: dishCategory.id,
        description: "Dato ficticio para pruebas. No es una receta de Victoria.",
        referencePortions: "10",
        lines: [
          { ingredientId: pollo.id, quantity: "2", unitCode: "kg" },
          { ingredientId: arroz.id, quantity: "1", unitCode: "kg" },
          { ingredientId: aceite.id, quantity: "100", unitCode: "ml" },
        ],
      }),
    );
    expect(dish.estimatedCost).toBe("41.30");
    expect(dish.costPerPortion).toBe("4.13");
    const preview = await store.runTransaction((repo) => previewDish(repo, dish.id, "100"));
    expect(preview.lines).toHaveLength(3);
    expect(preview.lines.find((line) => line.ingredientId === pollo.id)?.quantity).toBe("20000");
    expect(preview.estimatedCost).toBe("413.00");
  });

  it("suma insumos compartidos por varios platos y muestra el faltante sin descontar stock", async () => {
    const store = new MemoryStore();
    const { dishCategory, aceite } = await seedPantry(store);
    const ensalada = await store.runTransaction((repo) =>
      createDish(repo, cocina, {
        operationId: op("ensalada"),
        code: "ENSALADA",
        name: "Ensalada (ejemplo de prueba)",
        categoryId: dishCategory.id,
        referencePortions: "10",
        lines: [{ ingredientId: aceite.id, quantity: "100", unitCode: "ml" }],
      }),
    );
    const arroz = await store.runTransaction((repo) =>
      createDish(repo, cocina, {
        operationId: op("arroz"),
        code: "ARROZ-PLATO",
        name: "Arroz (ejemplo de prueba)",
        categoryId: dishCategory.id,
        referencePortions: "10",
        lines: [{ ingredientId: aceite.id, quantity: "50", unitCode: "ml" }],
      }),
    );
    const event = await store.runTransaction((repo) =>
      createEvent(repo, cocina, {
        operationId: op("evt"),
        code: "EVT-100",
        name: "Almuerzo de prueba",
        eventDate: "2026-11-20",
        attendees: 100,
        lines: [
          { dishId: ensalada.id, portions: "100" },
          { dishId: arroz.id, portions: "100" },
        ],
      }),
    );
    const planned = await store.runTransaction((repo) => planEvent(repo, cocina, event.id, op("plan")));
    const oil = planned.requirements.find((line) => line.ingredientId === aceite.id);
    expect(oil?.required).toBe("1500");
    expect(planned.requirements).toHaveLength(1);
    const before = await store.runTransaction((repo) => listIngredientDTOs(repo));
    expect(before.find((item) => item.id === aceite.id)?.onHand).toBe("1000");
    const view = await store.runTransaction((repo) => availability(repo, event.id));
    expect(view[0]?.shortage).toBe("500");
    expect(view[0]?.available).toBe("1000");
    const error = await fail(store.runTransaction((repo) => reserveEvent(repo, cocina, event.id, op("reserve"))));
    expect(error.code).toBe("INSUFFICIENT_STOCK");
    const after = await store.runTransaction((repo) => listIngredientDTOs(repo));
    expect(after.find((item) => item.id === aceite.id)?.onHand).toBe("1000");
    expect(after.find((item) => item.id === aceite.id)?.reserved).toBe("0");
  });

  it("serializa reservas concurrentes y no deja el stock en negativo", async () => {
    const store = new MemoryStore();
    const { ingredientCategory, dishCategory } = await seedPantry(store);
    const harina = await store.runTransaction((repo) =>
      createIngredient(repo, admin, {
        operationId: op("harina"),
        code: "HARINA",
        name: "Harina (ejemplo)",
        categoryId: ingredientCategory.id,
        baseUnit: "g",
        minStock: "0",
        unitCost: "3.00",
        costUnit: "kg",
        openingQuantity: "1000",
        openingUnit: "g",
      }),
    );
    const dish = await store.runTransaction((repo) =>
      createDish(repo, cocina, {
        operationId: op("masa"),
        code: "MASA",
        name: "Masa (ejemplo)",
        categoryId: dishCategory.id,
        referencePortions: "1",
        lines: [{ ingredientId: harina.id, quantity: "800", unitCode: "g" }],
      }),
    );
    const makeEvent = (code: string) =>
      store.runTransaction(async (repo) => {
        const created = await createEvent(repo, cocina, {
          operationId: op(code),
          code,
          name: code,
          eventDate: "2026-12-01",
          attendees: 20,
          lines: [{ dishId: dish.id, portions: "1" }],
        });
        return planEvent(repo, cocina, created.id, op(`plan-${code}`));
      });
    const [first, second] = await Promise.all([makeEvent("EVT-A"), makeEvent("EVT-B")]);
    const results = await Promise.allSettled([
      store.runTransaction((repo) => reserveEvent(repo, cocina, first.id, op("res-a"))),
      store.runTransaction((repo) => reserveEvent(repo, cocina, second.id, op("res-b"))),
    ]);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const stock = (await store.runTransaction((repo) => listIngredientDTOs(repo))).find((item) => item.id === harina.id);
    expect(stock?.onHand).toBe("1000");
    expect(stock?.reserved).toBe("800");
    expect(stock?.available).toBe("200");
  });

  it("impide un consumo duplicado, exige justificación y libera la reserva al cancelar", async () => {
    const store = new MemoryStore();
    const { ingredientCategory, dishCategory } = await seedPantry(store);
    const sal = await store.runTransaction((repo) =>
      createIngredient(repo, admin, {
        operationId: op("sal"),
        code: "SAL",
        name: "Sal (ejemplo)",
        categoryId: ingredientCategory.id,
        baseUnit: "g",
        minStock: "100",
        unitCost: "2.00",
        costUnit: "kg",
        openingQuantity: "1000",
        openingUnit: "g",
      }),
    );
    const dish = await store.runTransaction((repo) =>
      createDish(repo, cocina, {
        operationId: op("caldo"),
        code: "CALDO",
        name: "Caldo (ejemplo)",
        categoryId: dishCategory.id,
        referencePortions: "1",
        lines: [{ ingredientId: sal.id, quantity: "800", unitCode: "g" }],
      }),
    );
    const created = await store.runTransaction((repo) =>
      createEvent(repo, cocina, {
        operationId: op("evt-sal"),
        code: "EVT-SAL",
        name: "Cena de prueba",
        eventDate: "2026-12-02",
        attendees: 10,
        lines: [{ dishId: dish.id, portions: "1" }],
      }),
    );
    await store.runTransaction((repo) => planEvent(repo, cocina, created.id, op("plan-sal")));
    const reserved = await store.runTransaction((repo) => reserveEvent(repo, cocina, created.id, op("res-sal")));
    expect(reserved.status).toBe("reserved");
    const denied = await fail(
      store.runTransaction((repo) =>
        postManualMovement(repo, cocina, {
          operationId: op("kitchen"),
          ingredientId: sal.id,
          type: "kitchen_out",
          quantity: "300",
          unitCode: "g",
          reason: "Uso manual que invadiría la reserva",
        }),
      ),
    );
    expect(denied.code).toBe("INSUFFICIENT_STOCK");
    await store.runTransaction((repo) =>
      postManualMovement(repo, cocina, {
        operationId: op("kitchen-ok"),
        ingredientId: sal.id,
        type: "kitchen_out",
        quantity: "200",
        unitCode: "g",
        reason: "Consumo del disponible",
      }),
    );

    const missingReason = await fail(
      store.runTransaction((repo) =>
        consumeEvent(repo, cocina, created.id, {
          operationId: op("consume-bad"),
          lines: [{ ingredientId: sal.id, actual: "700" }],
        }),
      ),
    );
    expect(missingReason.code).toBe("INVALID_STATE");

    await store.runTransaction((repo) => prepareEvent(repo, cocina, created.id, op("prep")));
    const stillMissing = await fail(
      store.runTransaction((repo) =>
        consumeEvent(repo, cocina, created.id, {
          operationId: op("consume-justify"),
          lines: [{ ingredientId: sal.id, actual: "700" }],
        }),
      ),
    );
    expect(stillMissing.code).toBe("JUSTIFICATION_REQUIRED");
    const stockUntouched = (await store.runTransaction((repo) => listIngredientDTOs(repo))).find((item) => item.id === sal.id);
    expect(stockUntouched?.onHand).toBe("800");
    expect(stockUntouched?.reserved).toBe("800");

    const consumeOperation = op("consume-ok");
    const consumed = await store.runTransaction((repo) =>
      consumeEvent(repo, cocina, created.id, {
        operationId: consumeOperation,
        lines: [{ ingredientId: sal.id, actual: "700", justification: "Se usó menos sal de la prevista." }],
      }),
    );
    expect(consumed.status).toBe("consumed");
    expect(consumed.consumption?.[0]?.planned).toBe("800");
    expect(consumed.consumption?.[0]?.actual).toBe("700");
    expect(consumed.consumption?.[0]?.difference).toBe("-100");
    const afterConsume = (await store.runTransaction((repo) => listIngredientDTOs(repo))).find((item) => item.id === sal.id);
    expect(afterConsume?.onHand).toBe("100");
    expect(afterConsume?.reserved).toBe("0");

    const replay = await store.runTransaction((repo) =>
      consumeEvent(repo, cocina, created.id, {
        operationId: consumeOperation,
        lines: [{ ingredientId: sal.id, actual: "1", justification: "No debe aplicarse" }],
      }),
    );
    expect(replay.consumption?.[0]?.actual).toBe("700");
    const movements = await store.runTransaction((repo) => listMovementDTOs(repo));
    expect(movements.filter((movement) => movement.operationId === consumeOperation && movement.type === "event_consume")).toHaveLength(1);
    const duplicated = await fail(
      store.runTransaction((repo) =>
        consumeEvent(repo, cocina, created.id, {
          operationId: op("consume-again"),
          lines: [{ ingredientId: sal.id, actual: "700" }],
        }),
      ),
    );
    expect(duplicated.code).toBe("ALREADY_CONSUMED");

    const auditAfter = await store.runTransaction((repo) => listAudit(repo, admin));
    const consumeAudits = auditAfter.filter((entry) => entry.action === "event.consume" && entry.entityId === created.id);
    expect(consumeAudits).toHaveLength(1);

    const pimienta = await store.runTransaction((repo) =>
      createIngredient(repo, admin, {
        operationId: op("pimienta"),
        code: "PIMIENTA",
        name: "Pimienta (ejemplo)",
        categoryId: ingredientCategory.id,
        baseUnit: "g",
        minStock: "0",
        unitCost: "20.00",
        costUnit: "kg",
        openingQuantity: "500",
        openingUnit: "g",
      }),
    );
    const dishPimienta = await store.runTransaction((repo) =>
      createDish(repo, cocina, {
        operationId: op("salsa"),
        code: "SALSA",
        name: "Salsa (ejemplo)",
        categoryId: dishCategory.id,
        referencePortions: "1",
        lines: [{ ingredientId: pimienta.id, quantity: "200", unitCode: "g" }],
      }),
    );
    const other = await store.runTransaction(async (repo) => {
      const next = await createEvent(repo, cocina, {
        operationId: op("evt-cancel"),
        code: "EVT-CANCEL",
        name: "Evento a cancelar",
        eventDate: "2026-12-03",
        attendees: 4,
        lines: [{ dishId: dishPimienta.id, portions: "1" }],
      });
      await planEvent(repo, cocina, next.id, op("plan-cancel"));
      return reserveEvent(repo, cocina, next.id, op("res-cancel"));
    });
    const cancelOperation = op("cancel");
    const cancelled = await store.runTransaction((repo) => cancelEvent(repo, cocina, other.id, cancelOperation));
    expect(cancelled.status).toBe("cancelled");
    const released = (await store.runTransaction((repo) => listIngredientDTOs(repo))).find((item) => item.id === pimienta.id);
    expect(released?.reserved).toBe("0");
    expect(released?.onHand).toBe("500");
    const replayCancel = await store.runTransaction((repo) => cancelEvent(repo, cocina, other.id, cancelOperation));
    expect(replayCancel.status).toBe("cancelled");
    expect((await store.runTransaction((repo) => listIngredientDTOs(repo))).find((item) => item.id === pimienta.id)?.onHand).toBe("500");
    const secondCancel = await fail(
      store.runTransaction((repo) => cancelEvent(repo, cocina, other.id, op("cancel-2"))),
    );
    expect(secondCancel.code).toBe("INVALID_STATE");
  });

  it("no reaplica una compra repetida y conserva el costo histórico del evento", async () => {
    const store = new MemoryStore();
    const { ingredientCategory, dishCategory } = await seedPantry(store);
    const azucar = await store.runTransaction((repo) =>
      createIngredient(repo, admin, {
        operationId: op("azucar"),
        code: "AZUCAR",
        name: "Azúcar (ejemplo)",
        categoryId: ingredientCategory.id,
        baseUnit: "g",
        minStock: "0",
        unitCost: "10.00",
        costUnit: "kg",
        openingQuantity: "10",
        openingUnit: "kg",
      }),
    );
    const purchase = op("purchase");
    await store.runTransaction((repo) =>
      postManualMovement(repo, admin, {
        operationId: purchase,
        ingredientId: azucar.id,
        type: "purchase_in",
        quantity: "10",
        unitCode: "kg",
        unitCost: "30.00",
        costUnit: "kg",
        reason: "Compra de prueba",
        sourceDocument: "FAC-001",
      }),
    );
    await store.runTransaction((repo) =>
      postManualMovement(repo, admin, {
        operationId: purchase,
        ingredientId: azucar.id,
        type: "purchase_in",
        quantity: "10",
        unitCode: "kg",
        unitCost: "30.00",
        costUnit: "kg",
        reason: "Reintento",
      }),
    );
    const movements = await store.runTransaction((repo) => listMovementDTOs(repo));
    expect(movements.filter((movement) => movement.operationId === purchase)).toHaveLength(1);
    const averaged = (await store.runTransaction((repo) => listIngredientDTOs(repo))).find((item) => item.id === azucar.id);
    expect(averaged?.onHand).toBe("20000");
    expect(averaged?.unitCostPerMajor).toBe("20");

    await store.runTransaction((repo) =>
      updateIngredient(repo, admin, azucar.id, {
        operationId: op("revalue-back"),
        unitCost: "10.00",
        costUnit: "kg",
        costReason: "Se restablece el costo para aislar la foto del evento.",
      }),
    );
    const dish = await store.runTransaction((repo) =>
      createDish(repo, cocina, {
        operationId: op("postre"),
        code: "POSTRE",
        name: "Postre (ejemplo de prueba)",
        categoryId: dishCategory.id,
        referencePortions: "10",
        lines: [{ ingredientId: azucar.id, quantity: "1", unitCode: "kg" }],
      }),
    );
    const event = await store.runTransaction(async (repo) => {
      const created = await createEvent(repo, cocina, {
        operationId: op("evt-cost"),
        code: "EVT-COSTO",
        name: "Evento de costo",
        eventDate: "2026-12-10",
        attendees: 10,
        lines: [{ dishId: dish.id, portions: "10" }],
      });
      await planEvent(repo, cocina, created.id, op("plan-cost"));
      return reserveEvent(repo, cocina, created.id, op("res-cost"));
    });
    expect(event.requirements[0]?.unitCostSnapshot).toBe("0.01");
    expect(event.plannedCost).toBe("10.00");
    await store.runTransaction((repo) =>
      postManualMovement(repo, admin, {
        operationId: op("purchase-later"),
        ingredientId: azucar.id,
        type: "purchase_in",
        quantity: "10",
        unitCode: "kg",
        unitCost: "30.00",
        costUnit: "kg",
        reason: "Compra posterior al evento",
      }),
    );
    const prepared = await store.runTransaction((repo) => prepareEvent(repo, cocina, event.id, op("prep-cost")));
    expect(prepared.requirements[0]?.unitCostSnapshot).toBe("0.01");
    const consumed = await store.runTransaction((repo) =>
      consumeEvent(repo, cocina, event.id, { operationId: op("consume-cost"), lines: [] }),
    );
    expect(consumed.requirements[0]?.unitCostSnapshot).toBe("0.01");
    expect(consumed.plannedCost).toBe("10.00");
    expect(consumed.consumption?.[0]?.unitCostApplied).not.toBe("0.01");
    const audits = await store.runTransaction((repo) => listAudit(repo, admin));
    expect(audits.some((entry) => entry.action === "event.reserve")).toBe(true);
    expect(audits.some((entry) => entry.action === "ingredient.revalue")).toBe(true);
    const forbidden = await fail(
      store.runTransaction((repo) => reserveEvent(repo, consulta, event.id, op("nope"))),
    );
    expect(forbidden.code).toBe("FORBIDDEN");
  });
});
