import {
  consumeEvent,
  createAsset,
  createCategory,
  createDish,
  createEvent,
  createIngredient,
  createUser,
  getAssetDTO,
  getIngredientDTO,
  issueDispatch,
  listAssetDTOs,
  listAudit,
  planEvent,
  prepareEvent,
  prepareDispatch,
  registerReturn,
  reserveEvent,
} from "@victoria/domain";
import type { Actor, Store } from "@victoria/domain";
import { describe, expect, it } from "vitest";
import { DomainError } from "@victoria/domain";
import { FirestoreConnectionError, PersistentDocumentDatabase, createPersistentDocumentStore, probeFirestore } from "../src/data/firestore.ts";

const admin: Actor = { userId: "user-admin", role: "admin", name: "Ada Admin" };
const consulta: Actor = { userId: "user-consulta", role: "consulta", name: "Lia Consulta" };

function database(): PersistentDocumentDatabase {
  return new PersistentDocumentDatabase();
}

function reopen(stored: PersistentDocumentDatabase): Store {
  return createPersistentDocumentStore(stored);
}

describe("adaptador de documentos Firestore", () => {
  it("conserva insumos, reservas, consumos, menajería y auditoría al reabrir el almacén", async () => {
    const stored = database();
    const first = reopen(stored);
    const category = await first.runTransaction((repo) =>
      createCategory(repo, admin, { operationId: "op-fs-cat-01", name: "Abarrotes", kind: "ingredient" }),
    );
    const rice = await first.runTransaction((repo) =>
      createIngredient(repo, admin, {
        operationId: "op-fs-rice-1",
        code: "ARROZ",
        name: "Arroz crudo",
        categoryId: category.id,
        baseUnit: "g",
        minStock: "0",
        unitCost: "4.50",
        costUnit: "kg",
        openingQuantity: "2",
        openingUnit: "kg",
      }),
    );
    const dishes = await first.runTransaction((repo) =>
      createCategory(repo, admin, { operationId: "op-fs-cat-02", name: "Platos", kind: "dish" }),
    );
    const dish = await first.runTransaction((repo) =>
      createDish(repo, admin, {
        operationId: "op-fs-dish-01",
        code: "ARROZ-PLATO",
        name: "Arroz",
        categoryId: dishes.id,
        referencePortions: "10",
        lines: [{ ingredientId: rice.id, quantity: "1000", unitCode: "g" }],
      }),
    );
    const event = await first.runTransaction((repo) =>
      createEvent(repo, admin, {
        operationId: "op-fs-evt-01",
        code: "EVT-FS",
        name: "Almuerzo",
        eventDate: "2026-11-20",
        attendees: 10,
        lines: [{ dishId: dish.id, portions: "10" }],
      }),
    );
    await first.runTransaction((repo) => planEvent(repo, admin, event.id, "op-fs-plan-1"));
    await first.runTransaction((repo) => reserveEvent(repo, admin, event.id, "op-fs-res-01"));
    await first.runTransaction((repo) => prepareEvent(repo, admin, event.id, "op-fs-prep-1"));
    const reserved = await reopen(stored).runTransaction((repo) => getIngredientDTO(repo, rice.id));
    expect(reserved.onHand).toBe("2000");
    expect(reserved.reserved).toBe("1000");
    expect(reserved.available).toBe("1000");

    await reopen(stored).runTransaction((repo) =>
      consumeEvent(repo, admin, event.id, {
        operationId: "op-fs-cons-1",
        lines: [{ ingredientId: rice.id, actual: "1000" }],
      }),
    );
    const consumed = await reopen(stored).runTransaction((repo) => getIngredientDTO(repo, rice.id));
    expect(consumed.onHand).toBe("1000");
    expect(consumed.reserved).toBe("0");

    const chairs = await reopen(stored).runTransaction((repo) =>
      createAsset(repo, admin, {
        operationId: "op-fs-asset-1",
        code: "SILLA-FS",
        name: "Silla",
        category: "chairs",
        controlMode: "quantity",
        controlUnit: "und",
        totalRegistered: "8",
      }),
    );
    const again = await reopen(stored).runTransaction((repo) =>
      createAsset(repo, admin, {
        operationId: "op-fs-asset-1",
        code: "OTRA",
        name: "No duplica",
        category: "tables",
        controlMode: "quantity",
        controlUnit: "und",
        totalRegistered: "1",
      }),
    );
    expect(again.id).toBe(chairs.id);
    const draft = await reopen(stored).runTransaction((repo) =>
      prepareDispatch(repo, admin, {
        operationId: "op-fs-dsp-01",
        code: "DSP-FS",
        eventId: event.id,
        departureDate: "2026-11-20",
        deliveryResponsible: "Ana",
        receptionResponsible: "Luis",
        lines: [{ assetId: chairs.id, quantity: "3" }],
      }),
    );
    await reopen(stored).runTransaction((repo) => issueDispatch(repo, admin, draft.id, "op-fs-issue1"));
    await reopen(stored).runTransaction((repo) =>
      registerReturn(repo, admin, draft.id, {
        operationId: "op-fs-ret-01",
        lines: [{ assetId: chairs.id, returnedGood: "1", returnedDamaged: "1", lost: "0" }],
      }),
    );
    const after = await reopen(stored).runTransaction((repo) => getAssetDTO(repo, chairs.id));
    expect(after.available).toBe("6");
    expect(after.dispatchedOutstanding).toBe("1");
    expect(after.inRepair).toBe("1");
    expect(stored.docs.has(`assets/${chairs.id}`)).toBe(true);
    expect(stored.docs.has(`dispatches/${draft.id}`)).toBe(true);
    expect([...stored.docs.keys()].some((path) => path.startsWith("assetReturns/"))).toBe(true);
    expect([...stored.docs.keys()].some((path) => path.startsWith("movements/"))).toBe(true);
    expect([...stored.docs.keys()].some((path) => path.startsWith("operations/"))).toBe(true);

    const audit = await reopen(stored).runTransaction((repo) => listAudit(repo, admin));
    const actions = audit.map((entry) => entry.action);
    expect(actions).toContain("asset.create");
    expect(actions).toContain("dispatch.issue");
    expect(actions).toContain("dispatch.return");
    expect(actions).toContain("dispatch.damage");
    expect(actions).toContain("event.reserve");
    expect(actions).toContain("event.consume");
  });

  it("no confirma una transacción fallida ni deja duplicados o escrituras sin permiso", async () => {
    const stored = database();
    const store = reopen(stored);
    const denied = await store.runTransaction((repo) =>
      createAsset(repo, consulta, {
        operationId: "op-fs-deny-01",
        code: "COPA",
        name: "Copa",
        category: "glassware",
        controlMode: "quantity",
        controlUnit: "und",
        totalRegistered: "4",
      }).then(
        () => null,
        (error: unknown) => error,
      ),
    );
    expect(denied).toBeInstanceOf(DomainError);
    expect((denied as DomainError).code).toBe("FORBIDDEN");
    expect([...stored.docs.keys()].some((path) => path.startsWith("assets/"))).toBe(false);

    const chairs = await store.runTransaction((repo) =>
      createAsset(repo, admin, {
        operationId: "op-fs-silla-2",
        code: "SILLA-2",
        name: "Silla",
        category: "chairs",
        controlMode: "quantity",
        controlUnit: "und",
        totalRegistered: "2",
      }),
    );
    const eventId = "event-manual";
    await store.runTransaction(async (repo) => {
      await repo.saveEvent({
        id: eventId,
        code: "EVT-2",
        name: "Cena",
        clientName: null,
        eventDate: "2026-12-01",
        attendees: 4,
        status: "planned",
        notes: null,
        responsibleUserId: admin.userId,
        responsibleName: admin.name,
        lines: [],
        requirements: [],
        consumption: null,
        reservationOperationId: null,
        consumptionOperationId: null,
        createdAt: "2026-10-16T00:00:00.000Z",
        updatedAt: "2026-10-16T00:00:00.000Z",
      });
      await repo.claimCode("event", "EVT-2", eventId);
    });
    const blocked = await store.runTransaction((repo) =>
      prepareDispatch(repo, admin, {
        operationId: "op-fs-over-01",
        code: "DSP-OVER",
        eventId,
        departureDate: "2026-12-01",
        deliveryResponsible: "Ana",
        receptionResponsible: "Luis",
        lines: [{ assetId: chairs.id, quantity: "9" }],
      }).then(
        () => null,
        (error: unknown) => error,
      ),
    );
    expect(blocked).toBeInstanceOf(DomainError);
    const untouched = await reopen(stored).runTransaction((repo) => getAssetDTO(repo, chairs.id));
    expect(untouched.available).toBe("2");
    expect(untouched.reserved).toBe("0");
    expect([...stored.docs.keys()].some((path) => path.startsWith("dispatches/"))).toBe(false);

    await expect(
      store.runTransaction(async (repo) => {
        await repo.saveCategory({
          id: "cat-abort",
          name: "No debe quedar",
          kind: "ingredient",
          active: true,
          createdAt: "2026-10-16T00:00:00.000Z",
          updatedAt: "2026-10-16T00:00:00.000Z",
        });
        throw new Error("corte");
      }),
    ).rejects.toThrow("corte");
    expect(stored.docs.has("categories/cat-abort")).toBe(false);

    await store.runTransaction((repo) =>
      createUser(repo, admin, {
        operationId: "op-fs-user-01",
        name: "Cocina",
        email: "cocina.fs@victoria.local",
        role: "cocina",
        passwordHash: "hash",
      }),
    );
    const duplicate = await store.runTransaction((repo) =>
      createUser(repo, admin, {
        operationId: "op-fs-user-02",
        name: "Otra",
        email: "cocina.fs@victoria.local",
        role: "consulta",
        passwordHash: "hash",
      }).then(
        () => null,
        (error: unknown) => error,
      ),
    );
    expect(duplicate).toBeInstanceOf(DomainError);
    expect((duplicate as DomainError).code).toBe("EMAIL_TAKEN");
    const listed = await reopen(stored).runTransaction((repo) => listAssetDTOs(repo));
    expect(listed).toHaveLength(1);
  });

  it("comprueba la conexión leyendo y sin crear, modificar o borrar documentos", async () => {
    const stored = database();
    stored.docs.set("users/user-admin", { id: "user-admin", email: "admin@victoria.local", name: "Ada", role: "admin" });
    stored.docs.set("ingredients/arroz", { name: "Arroz" });
    const before = [...stored.docs.entries()].map(([path, data]) => [path, structuredClone(data)] as const);

    await probeFirestore(reopen(stored));

    expect([...stored.docs.keys()]).toEqual([...before.map(([path]) => path)]);
    for (const [path, data] of before) {
      expect(stored.docs.get(path)).toEqual(data);
    }
    expect([...stored.docs.keys()].some((path) => path.includes("__"))).toBe(false);
  });

  it("conserva los errores de permisos o credenciales sin exponer una clave", async () => {
    const stored = database();
    stored.docs.set("ingredients/arroz", { name: "Arroz" });
    const store = reopen(stored);
    const failure = new Error(
      "7 PERMISSION_DENIED: Missing or insufficient permissions. -----BEGIN PRIVATE KEY-----\nNO-MOSTRAR\n-----END PRIVATE KEY-----",
    );
    store.probeConnection = async () => {
      throw failure;
    };

    await expect(probeFirestore(store)).rejects.toThrow(FirestoreConnectionError);
    await expect(probeFirestore(store)).rejects.toThrow(/PERMISSION_DENIED/);
    await expect(probeFirestore(store)).rejects.toThrow(/No se escribió ningún documento/);
    await expect(probeFirestore(store)).rejects.not.toThrow(/NO-MOSTRAR/);
    await expect(probeFirestore(store)).rejects.not.toThrow(/BEGIN PRIVATE KEY/);
    expect(stored.docs.get("ingredients/arroz")).toEqual({ name: "Arroz" });
    expect(stored.docs.size).toBe(1);
  });

  it("trata un error de dominio durante la lectura como conexión utilizable", async () => {
    const store = reopen(database());
    store.probeConnection = async () => {
      throw new DomainError("NOT_FOUND", "No existe.", 404);
    };
    await expect(probeFirestore(store)).resolves.toBeUndefined();
  });
});
