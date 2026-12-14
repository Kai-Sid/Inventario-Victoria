import { describe, expect, it } from "vitest";
import { DomainError } from "../src/errors.ts";
import { createId, nowIso } from "../src/ids.ts";
import { MemoryStore } from "../src/memory.ts";
import type { Store } from "../src/repo.ts";
import type { Actor, CateringEvent } from "../src/types.ts";
import {
  createAsset,
  createCategory,
  createIngredient,
  correctDispatch,
  getAssetDTO,
  getDispatchDTO,
  getIngredientDTO,
  issueDispatch,
  listAssetDTOs,
  listAudit,
  postManualMovement,
  prepareDispatch,
  registerReturn,
  closeDispatch,
  releaseAssetRepair,
} from "../src/index.ts";

const admin: Actor = { userId: "user-admin", role: "admin", name: "Ada Admin" };
const cocina: Actor = { userId: "user-cocina", role: "cocina", name: "Ciro Cocina" };
const consulta: Actor = { userId: "user-consulta", role: "consulta", name: "Lia Consulta" };
const almacen: Actor = { userId: "user-almacen", role: "almacen", name: "Aldo Almacén" };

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

async function saveEvent(store: Store): Promise<CateringEvent> {
  const now = nowIso();
  const id = createId();
  const event: CateringEvent = {
    id,
    code: `EVT-${sequence + 1}`,
    name: "Almuerzo de prueba",
    clientName: "Cliente",
    eventDate: "2026-11-20",
    attendees: 40,
    status: "planned",
    notes: null,
    responsibleUserId: admin.userId,
    responsibleName: admin.name,
    lines: [],
    requirements: [],
    consumption: null,
    reservationOperationId: null,
    consumptionOperationId: null,
    createdAt: now,
    updatedAt: now,
  };
  await store.runTransaction((repo) => repo.saveEvent(event));
  return event;
}

async function asset(store: Store, code: string, total = "10") {
  return store.runTransaction((repo) =>
    createAsset(repo, admin, {
      operationId: op("asset"),
      code,
      name: `Artículo ${code}`,
      category: "chairs",
      controlMode: "quantity",
      controlUnit: "und",
      totalRegistered: total,
    }),
  );
}

async function prepare(store: Store, eventId: string, assetId: string, quantity: string, code: string) {
  return store.runTransaction((repo) =>
    prepareDispatch(repo, admin, {
      operationId: op("prep"),
      code,
      eventId,
      departureDate: "2026-11-20",
      deliveryResponsible: "Ana Entrega",
      receptionResponsible: "Luis Recepción",
      lines: [{ assetId, quantity }],
    }),
  );
}

async function confirm(store: Store, dispatchId: string, operationId = op("issue")) {
  return store.runTransaction((repo) => issueDispatch(repo, admin, dispatchId, operationId));
}

describe("menajería y mobiliario", () => {
  it("crea un artículo por cantidad y un equipo con identificación individual", async () => {
    const store = new MemoryStore();
    const created = await asset(store, "SILLA", "20");
    expect(created.code).toBe("SILLA");
    expect(created.totalRegistered).toBe("20");
    expect(created.available).toBe("20");
    expect(created.reserved).toBe("0");
    expect(created.dispatchedOutstanding).toBe("0");
    expect(created.inRepair).toBe("0");
    expect(created.writtenOff).toBe("0");
    expect(created.active).toBe(true);
    expect(created.controlMode).toBe("quantity");

    const oven = await store.runTransaction((repo) =>
      createAsset(repo, almacen, {
        operationId: op("oven"),
        code: "HORNO",
        name: "Horno de catering",
        category: "catering_equipment",
        controlMode: "individual",
        controlUnit: "equipo",
        units: [{ code: "HORNO-01" }, { code: "HORNO-02" }],
      }),
    );
    expect(oven.controlMode).toBe("individual");
    expect(oven.totalRegistered).toBe("2");
    expect(oven.available).toBe("2");
    expect(oven.units.map((unit) => unit.code)).toEqual(["HORNO-01", "HORNO-02"]);
    expect(oven.units.every((unit) => unit.status === "available")).toBe(true);
  });

  it("impide un despacho superior al stock disponible", async () => {
    const store = new MemoryStore();
    const event = await saveEvent(store);
    const chairs = await asset(store, "SILLA", "4");
    const error = await fail(prepare(store, event.id, chairs.id, "5", "DSP-1"));
    expect(error.code).toBe("INSUFFICIENT_ASSET");
    const after = await store.runTransaction((repo) => getAssetDTO(repo, chairs.id));
    expect(after.available).toBe("4");
    expect(after.reserved).toBe("0");
    expect(after.dispatchedOutstanding).toBe("0");
  });

  it("confirma un despacho y reduce la disponibilidad", async () => {
    const store = new MemoryStore();
    const event = await saveEvent(store);
    const chairs = await asset(store, "SILLA", "10");
    const draft = await prepare(store, event.id, chairs.id, "4", "DSP-1");
    const held = await store.runTransaction((repo) => getAssetDTO(repo, chairs.id));
    expect(draft.status).toBe("draft");
    expect(held.available).toBe("6");
    expect(held.reserved).toBe("4");

    const issued = await confirm(store, draft.id);
    const after = await store.runTransaction((repo) => getAssetDTO(repo, chairs.id));
    expect(issued.status).toBe("issued");
    expect(issued.registeredByName).toBe(admin.name);
    expect(after.available).toBe("6");
    expect(after.reserved).toBe("0");
    expect(after.dispatchedOutstanding).toBe("4");
    expect(Number(after.available)).toBeLessThan(Number(chairs.available));
  });

  it("registra una devolución completa y devuelve las unidades al disponible", async () => {
    const store = new MemoryStore();
    const event = await saveEvent(store);
    const chairs = await asset(store, "SILLA", "10");
    const draft = await prepare(store, event.id, chairs.id, "4", "DSP-1");
    await confirm(store, draft.id);
    const returned = await store.runTransaction((repo) =>
      registerReturn(repo, admin, draft.id, {
        operationId: op("ret"),
        lines: [{ assetId: chairs.id, returnedGood: "4", returnedDamaged: "0", lost: "0" }],
      }),
    );
    const line = returned.lines[0];
    expect(line?.returnedGood).toBe("4");
    expect(line?.pending).toBe("0");
    expect(returned.status).toBe("reconciled");
    const after = await store.runTransaction((repo) => getAssetDTO(repo, chairs.id));
    expect(after.available).toBe("10");
    expect(after.dispatchedOutstanding).toBe("0");
    const closed = await store.runTransaction((repo) => closeDispatch(repo, admin, draft.id, op("close")));
    expect(closed.status).toBe("closed");
  });

  it("registra una devolución parcial y mantiene el despacho abierto", async () => {
    const store = new MemoryStore();
    const event = await saveEvent(store);
    const chairs = await asset(store, "SILLA", "10");
    const draft = await prepare(store, event.id, chairs.id, "4", "DSP-1");
    await confirm(store, draft.id);
    const returned = await store.runTransaction((repo) =>
      registerReturn(repo, admin, draft.id, {
        operationId: op("ret"),
        lines: [{ assetId: chairs.id, returnedGood: "1", returnedDamaged: "0", lost: "0" }],
      }),
    );
    expect(returned.status).toBe("partial");
    expect(returned.lines[0]?.pending).toBe("3");
    expect(returned.lines[0]?.lost).toBe("0");
    const after = await store.runTransaction((repo) => getAssetDTO(repo, chairs.id));
    expect(after.available).toBe("7");
    expect(after.dispatchedOutstanding).toBe("3");
    const blocked = await fail(store.runTransaction((repo) => closeDispatch(repo, admin, draft.id, op("close"))));
    expect(blocked.code).toBe("DISPATCH_PENDING");
    const still = await store.runTransaction((repo) => getAssetDTO(repo, chairs.id));
    expect(still.dispatchedOutstanding).toBe("3");
  });

  it("registra artículos dañados sin devolverlos al stock disponible", async () => {
    const store = new MemoryStore();
    const event = await saveEvent(store);
    const chairs = await asset(store, "SILLA", "10");
    const draft = await prepare(store, event.id, chairs.id, "4", "DSP-1");
    await confirm(store, draft.id);
    const returned = await store.runTransaction((repo) =>
      registerReturn(repo, admin, draft.id, {
        operationId: op("ret"),
        lines: [{ assetId: chairs.id, returnedGood: "0", returnedDamaged: "2", lost: "0", damageNotes: "Pata rota" }],
      }),
    );
    expect(returned.lines[0]?.returnedDamaged).toBe("2");
    expect(returned.lines[0]?.pending).toBe("2");
    expect(returned.status).toBe("partial");
    const damaged = await store.runTransaction((repo) => getAssetDTO(repo, chairs.id));
    expect(damaged.available).toBe("6");
    expect(damaged.inRepair).toBe("2");
    expect(damaged.dispatchedOutstanding).toBe("2");

    const released = await store.runTransaction((repo) =>
      releaseAssetRepair(repo, almacen, chairs.id, { operationId: op("repair"), quantity: "2" }),
    );
    expect(released.inRepair).toBe("0");
    expect(released.available).toBe("8");
  });

  it("registra pérdidas solo con motivo y responsable", async () => {
    const store = new MemoryStore();
    const event = await saveEvent(store);
    const chairs = await asset(store, "SILLA", "10");
    const draft = await prepare(store, event.id, chairs.id, "4", "DSP-1");
    await confirm(store, draft.id);
    const missing = await fail(
      store.runTransaction((repo) =>
        registerReturn(repo, admin, draft.id, {
          operationId: op("ret-bad"),
          lines: [{ assetId: chairs.id, returnedGood: "0", returnedDamaged: "0", lost: "1" }],
        }),
      ),
    );
    expect(missing.code).toBe("REQUIRED");
    const untouched = await store.runTransaction((repo) => getAssetDTO(repo, chairs.id));
    expect(untouched.writtenOff).toBe("0");
    expect(untouched.dispatchedOutstanding).toBe("4");

    const returned = await store.runTransaction((repo) =>
      registerReturn(repo, admin, draft.id, {
        operationId: op("ret"),
        lines: [{
          assetId: chairs.id,
          returnedGood: "1",
          returnedDamaged: "0",
          lost: "1",
          lossReason: "No apareció al recoger el salón",
          lossResponsible: "Nora Eventos",
        }],
      }),
    );
    expect(returned.lines[0]?.lost).toBe("1");
    expect(returned.lines[0]?.pending).toBe("2");
    expect(returned.status).toBe("partial");
    const after = await store.runTransaction((repo) => getAssetDTO(repo, chairs.id));
    expect(after.available).toBe("7");
    expect(after.writtenOff).toBe("1");
    expect(after.dispatchedOutstanding).toBe("2");
  });

  it("impide devoluciones superiores a la cantidad despachada", async () => {
    const store = new MemoryStore();
    const event = await saveEvent(store);
    const chairs = await asset(store, "SILLA", "10");
    const draft = await prepare(store, event.id, chairs.id, "4", "DSP-1");
    await confirm(store, draft.id);
    const error = await fail(
      store.runTransaction((repo) =>
        registerReturn(repo, admin, draft.id, {
          operationId: op("ret"),
          lines: [{ assetId: chairs.id, returnedGood: "5", returnedDamaged: "0", lost: "0" }],
        }),
      ),
    );
    expect(error.code).toBe("RETURN_EXCEEDS");
    const after = await store.runTransaction((repo) => getAssetDTO(repo, chairs.id));
    expect(after.available).toBe("6");
    expect(after.dispatchedOutstanding).toBe("4");
  });

  it("impide operaciones duplicadas", async () => {
    const store = new MemoryStore();
    const event = await saveEvent(store);
    const operationId = op("same-asset");
    const first = await store.runTransaction((repo) =>
      createAsset(repo, admin, {
        operationId,
        code: "MESA",
        name: "Mesa redonda",
        category: "tables",
        controlMode: "quantity",
        controlUnit: "und",
        totalRegistered: "8",
      }),
    );
    const replayed = await store.runTransaction((repo) =>
      createAsset(repo, admin, {
        operationId,
        code: "MESA-2",
        name: "Otra mesa",
        category: "tables",
        controlMode: "quantity",
        controlUnit: "und",
        totalRegistered: "8",
      }),
    );
    expect(replayed.id).toBe(first.id);
    const listed = await store.runTransaction((repo) => listAssetDTOs(repo));
    expect(listed.filter((item) => item.code === "MESA")).toHaveLength(1);

    const draft = await prepare(store, event.id, first.id, "3", "DSP-9");
    const issueId = op("same-issue");
    await confirm(store, draft.id, issueId);
    await confirm(store, draft.id, issueId);
    const once = await store.runTransaction((repo) => getAssetDTO(repo, first.id));
    expect(once.dispatchedOutstanding).toBe("3");
    expect(once.available).toBe("5");
    const second = await fail(confirm(store, draft.id));
    expect(second.code).toBe("DISPATCH_ALREADY_ISSUED");

    const returnId = op("same-return");
    await store.runTransaction((repo) =>
      registerReturn(repo, admin, draft.id, {
        operationId: returnId,
        lines: [{ assetId: first.id, returnedGood: "3", returnedDamaged: "0", lost: "0" }],
      }),
    );
    await store.runTransaction((repo) =>
      registerReturn(repo, admin, draft.id, {
        operationId: returnId,
        lines: [{ assetId: first.id, returnedGood: "3", returnedDamaged: "0", lost: "0" }],
      }),
    );
    const back = await store.runTransaction((repo) => getAssetDTO(repo, first.id));
    expect(back.available).toBe("8");
    expect(back.dispatchedOutstanding).toBe("0");
    const extra = await fail(
      store.runTransaction((repo) =>
        registerReturn(repo, admin, draft.id, {
          operationId: op("extra-return"),
          lines: [{ assetId: first.id, returnedGood: "1", returnedDamaged: "0", lost: "0" }],
        }),
      ),
    );
    expect(extra.code).toBe("DISPATCH_LOCKED");
  });

  it("mantiene pendientes las cantidades que no se conciliaron", async () => {
    const store = new MemoryStore();
    const event = await saveEvent(store);
    const chairs = await asset(store, "SILLA", "10");
    const draft = await prepare(store, event.id, chairs.id, "5", "DSP-1");
    await confirm(store, draft.id);
    const returned = await store.runTransaction((repo) =>
      registerReturn(repo, admin, draft.id, {
        operationId: op("ret"),
        lines: [{ assetId: chairs.id, returnedGood: "2", returnedDamaged: "0", lost: "0" }],
      }),
    );
    expect(returned.status).toBe("partial");
    expect(returned.pendingTotal).toBe("3");
    expect(returned.lines[0]?.lost).toBe("0");
    const blocked = await fail(store.runTransaction((repo) => closeDispatch(repo, admin, draft.id, op("close"))));
    expect(blocked.code).toBe("DISPATCH_PENDING");
    const reloaded = await store.runTransaction((repo) => getDispatchDTO(repo, draft.id));
    expect(reloaded.status).toBe("partial");
  });

  it("comprueba permisos y deja auditoría de alta, despacho, devolución, daño, pérdida y corrección", async () => {
    const store = new MemoryStore();
    const event = await saveEvent(store);
    const denied = await fail(
      store.runTransaction((repo) =>
        createAsset(repo, consulta, {
          operationId: op("nope"),
          code: "COPA",
          name: "Copa",
          category: "glassware",
          controlMode: "quantity",
          controlUnit: "und",
          totalRegistered: "6",
        }),
      ),
    );
    expect(denied.code).toBe("FORBIDDEN");
    const glasses = await asset(store, "COPA", "6");
    const draft = await prepare(store, event.id, glasses.id, "4", "DSP-1");
    const forbiddenDispatch = await fail(
      store.runTransaction((repo) =>
        prepareDispatch(repo, cocina, {
          operationId: op("cocina-2"),
          code: "DSP-3",
          eventId: event.id,
          departureDate: "2026-11-20",
          deliveryResponsible: "Ana Entrega",
          receptionResponsible: "Luis Recepción",
          lines: [{ assetId: glasses.id, quantity: "1" }],
        }),
      ),
    );
    expect(forbiddenDispatch.code).toBe("FORBIDDEN");

    await confirm(store, draft.id);
    await store.runTransaction((repo) =>
      registerReturn(repo, admin, draft.id, {
        operationId: op("ret"),
        lines: [{
          assetId: glasses.id,
          returnedGood: "1",
          returnedDamaged: "1",
          lost: "1",
          damageNotes: "Borde astillado",
          lossReason: "Se rompió en el traslado",
          lossResponsible: "Nora Eventos",
        }],
      }),
    );
    await store.runTransaction((repo) =>
      correctDispatch(repo, admin, draft.id, {
        operationId: op("fix"),
        assetId: glasses.id,
        reason: "El daño era en realidad una pérdida ya revisada",
        goodDelta: "0",
        damagedDelta: "-1",
        lostDelta: "1",
        lossReason: "Se confirmó que no se puede reparar",
        lossResponsible: "Nora Eventos",
      }),
    );
    const auditDenied = await fail(store.runTransaction((repo) => listAudit(repo, consulta)));
    expect(auditDenied.code).toBe("FORBIDDEN");
    const audit = await store.runTransaction((repo) => listAudit(repo, admin));
    const actions = audit.map((entry) => entry.action);
    expect(actions).toContain("asset.create");
    expect(actions).toContain("dispatch.issue");
    expect(actions).toContain("dispatch.return");
    expect(actions).toContain("dispatch.damage");
    expect(actions).toContain("dispatch.loss");
    expect(actions).toContain("dispatch.correct");
  });

  it("no altera el stock de cocina al despachar menajería", async () => {
    const store = new MemoryStore();
    const event = await saveEvent(store);
    const category = await store.runTransaction((repo) =>
      createCategory(repo, admin, { operationId: op("cat"), name: "Abarrotes", kind: "ingredient" }),
    );
    const rice = await store.runTransaction((repo) =>
      createIngredient(repo, admin, {
        operationId: op("rice"),
        code: "ARROZ",
        name: "Arroz crudo (ejemplo)",
        categoryId: category.id,
        baseUnit: "g",
        minStock: "0",
        unitCost: "4.50",
        costUnit: "kg",
        openingQuantity: "2",
        openingUnit: "kg",
      }),
    );
    await store.runTransaction((repo) =>
      postManualMovement(repo, cocina, {
        operationId: op("kitchen"),
        ingredientId: rice.id,
        type: "kitchen_out",
        quantity: "250",
        unitCode: "g",
        reason: "Preparación del día",
      }),
    );
    const before = await store.runTransaction((repo) => getIngredientDTO(repo, rice.id));
    const chairs = await asset(store, "SILLA", "10");
    const draft = await prepare(store, event.id, chairs.id, "2", "DSP-1");
    await confirm(store, draft.id);
    const after = await store.runTransaction((repo) => getIngredientDTO(repo, rice.id));
    expect(after.onHand).toBe(before.onHand);
    expect(after.available).toBe(before.available);
    const ware = await store.runTransaction((repo) => getAssetDTO(repo, chairs.id));
    expect(ware.dispatchedOutstanding).toBe("2");
    expect(ware.available).toBe("8");
  });
});
