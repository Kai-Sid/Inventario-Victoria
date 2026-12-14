import {
  createCategory,
  createDish,
  createIngredient,
  type Actor,
  type Store,
} from "@victoria/domain";
import type { AppConfig } from "../config.js";
import { hashPassword } from "../auth/password.js";

export async function ensureAdmin(store: Store, config: AppConfig): Promise<void> {
  if (!config.adminEmail || !config.adminPassword) return;
  const passwordHash = await hashPassword(config.adminPassword);
  const email = config.adminEmail;
  const name = config.adminName;
  await store.runTransaction(async (repo) => {
    const existing = await repo.getUserByEmail(email);
    if (existing) return;
    const now = new Date().toISOString();
    await repo.saveUser({
      id: crypto.randomUUID(),
      name,
      email,
      role: "admin",
      passwordHash,
      active: true,
      createdAt: now,
      updatedAt: now,
    });
  });
}

export async function seedDemo(store: Store, config: AppConfig): Promise<void> {
  if (!config.seedDemo || !config.adminEmail) return;
  const already = await store.runTransaction(async (repo) => {
    const [ingredients, dishes, events, assets, dispatches] = await Promise.all([
      repo.listIngredients(),
      repo.listDishes(),
      repo.listEvents(),
      repo.listAssets(),
      repo.listDispatches(),
    ]);
    return ingredients.length + dishes.length + events.length + assets.length + dispatches.length > 0;
  });
  if (already) return;
  const adminUser = await store.runTransaction((repo) => repo.getUserByEmail(config.adminEmail!));
  if (!adminUser) return;
  const actor: Actor = { userId: adminUser.id, role: "admin", name: adminUser.name };

  const insumos = await store.runTransaction((repo) =>
    createCategory(repo, actor, { operationId: "seed-demo-cat-insumos", name: "Insumos de prueba", kind: "ingredient" }),
  );
  const platos = await store.runTransaction((repo) =>
    createCategory(repo, actor, { operationId: "seed-demo-cat-platos", name: "Platos de prueba", kind: "dish" }),
  );

  const create = (operationId: string, input: Parameters<typeof createIngredient>[2]) =>
    store.runTransaction((repo) => createIngredient(repo, actor, { ...input, operationId }));

  const pollo = await create("seed-demo-pollo", {
    operationId: "seed-demo-pollo",
    code: "POLLO-EJ",
    name: "Pollo (ejemplo de prueba)",
    categoryId: insumos.id,
    baseUnit: "g",
    minStock: "1000",
    unitCost: "18.00",
    costUnit: "kg",
    openingQuantity: "5",
    openingUnit: "kg",
    storageLocation: "Cámara",
  });
  const arroz = await create("seed-demo-arroz", {
    operationId: "seed-demo-arroz",
    code: "ARROZ-EJ",
    name: "Arroz crudo (ejemplo de prueba)",
    categoryId: insumos.id,
    baseUnit: "g",
    minStock: "500",
    unitCost: "4.50",
    costUnit: "kg",
    openingQuantity: "3",
    openingUnit: "kg",
    storageLocation: "Secos",
  });
  const arvejas = await create("seed-demo-arvejas", {
    operationId: "seed-demo-arvejas",
    code: "ARVEJA-EJ",
    name: "Arvejas (ejemplo de prueba)",
    categoryId: insumos.id,
    baseUnit: "g",
    minStock: "200",
    unitCost: "6.00",
    costUnit: "kg",
    openingQuantity: "1",
    openingUnit: "kg",
  });
  const zanahoria = await create("seed-demo-zanahoria", {
    operationId: "seed-demo-zanahoria",
    code: "ZANAHORIA-EJ",
    name: "Zanahoria (ejemplo de prueba)",
    categoryId: insumos.id,
    baseUnit: "g",
    minStock: "200",
    unitCost: "3.20",
    costUnit: "kg",
    openingQuantity: "1",
    openingUnit: "kg",
  });
  const aceite = await create("seed-demo-aceite", {
    operationId: "seed-demo-aceite",
    code: "ACEITE-EJ",
    name: "Aceite (ejemplo de prueba)",
    categoryId: insumos.id,
    baseUnit: "ml",
    minStock: "500",
    unitCost: "8.00",
    costUnit: "L",
    openingQuantity: "2",
    openingUnit: "L",
  });
  const lechuga = await create("seed-demo-lechuga", {
    operationId: "seed-demo-lechuga",
    code: "LECHUGA-EJ",
    name: "Lechuga (ejemplo de prueba)",
    categoryId: insumos.id,
    baseUnit: "g",
    minStock: "300",
    unitCost: "4.00",
    costUnit: "kg",
    openingQuantity: "2",
    openingUnit: "kg",
  });
  const limon = await create("seed-demo-limon", {
    operationId: "seed-demo-limon",
    code: "LIMON-EJ",
    name: "Limón (ejemplo de prueba)",
    categoryId: insumos.id,
    baseUnit: "und",
    minStock: "15",
    unitCost: "0.40",
    costUnit: "und",
    openingQuantity: "8",
    openingUnit: "und",
  });
  const azucar = await create("seed-demo-azucar", {
    operationId: "seed-demo-azucar",
    code: "AZUCAR-EJ",
    name: "Azúcar (ejemplo de prueba)",
    categoryId: insumos.id,
    baseUnit: "g",
    minStock: "200",
    unitCost: "3.80",
    costUnit: "kg",
    openingQuantity: "1",
    openingUnit: "kg",
  });

  const dish = (
    operationId: string,
    code: string,
    name: string,
    lines: Array<{ ingredientId: string; quantity: string; unitCode: "g" | "kg" | "ml" | "L" | "und" | "mg" }>,
  ) =>
    store.runTransaction((repo) =>
      createDish(repo, actor, {
        operationId,
        code,
        name,
        categoryId: platos.id,
        description: "Dato ficticio para demostrar el sistema. No es una receta de Victoria Catering.",
        referencePortions: "10",
        lines,
      }),
    );

  await dish("seed-demo-dish-arroz", "ARROZ-POLLO-EJ", "Arroz con pollo (ejemplo de prueba)", [
    { ingredientId: pollo.id, quantity: "2", unitCode: "kg" },
    { ingredientId: arroz.id, quantity: "1", unitCode: "kg" },
    { ingredientId: arvejas.id, quantity: "300", unitCode: "g" },
    { ingredientId: zanahoria.id, quantity: "200", unitCode: "g" },
    { ingredientId: aceite.id, quantity: "100", unitCode: "ml" },
  ]);
  await dish("seed-demo-dish-ensalada", "ENSALADA-EJ", "Ensalada (ejemplo de prueba)", [
    { ingredientId: lechuga.id, quantity: "500", unitCode: "g" },
    { ingredientId: limon.id, quantity: "5", unitCode: "und" },
    { ingredientId: aceite.id, quantity: "50", unitCode: "ml" },
  ]);
  await dish("seed-demo-dish-postre", "POSTRE-EJ", "Postre (ejemplo de prueba)", [
    { ingredientId: azucar.id, quantity: "200", unitCode: "g" },
  ]);
}
