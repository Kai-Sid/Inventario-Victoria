import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { MemoryStore } from "@victoria/domain";
import { hashPassword } from "../src/auth/password.ts";
import { createApp } from "../src/app.ts";
import { envFilePath, parseEnvValue, readConfig } from "../src/config.ts";
import { ensureAdmin } from "../src/data/seed.ts";
import { describe, expect, it } from "vitest";

const appConfig = {
  nodeEnv: "test" as const,
  port: 0,
  dataStore: "memory" as const,
  jwtSecret: "test-secret-victoria",
  corsOrigins: ["http://localhost:5173"],
  adminEmail: "admin@victoria.local",
  adminPassword: "cambiar-esta-clave",
  adminName: "Administrador",
  seedDemo: false,
  firebase: null,
};

describe("API", () => {
  it("informa el almacén en memoria y exige sesión", async () => {
    const store = new MemoryStore();
    await ensureAdmin(store, appConfig);
    const app = createApp(store, appConfig);
    const health = await request(app).get("/api/health");
    expect(health.status).toBe(200);
    expect(health.body.data.dataStore).toBe("memory");
    expect(health.body.data.firebaseConfigured).toBe(false);

    const denied = await request(app).get("/api/ingredients");
    expect(denied.status).toBe(401);

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "admin@victoria.local", password: "cambiar-esta-clave" });
    expect(login.status).toBe(200);
    const dashboard = await request(app)
      .get("/api/dashboard")
      .set("Authorization", `Bearer ${login.body.data.token}`);
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.data.activeIngredients).toBe(0);
    expect(dashboard.body.data.inventoryValue).toBe("0.00");
  });

  it("registra menajería, rechaza a cocina y sigue listando insumos", async () => {
    const store = new MemoryStore();
    await ensureAdmin(store, appConfig);
    const app = createApp(store, appConfig);
    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "admin@victoria.local", password: "cambiar-esta-clave" });
    const token = login.body.data.token as string;
    const created = await request(app)
      .post("/api/assets")
      .set("Authorization", `Bearer ${token}`)
      .send({
        operationId: "op-asset-api-1",
        code: "SILLA",
        name: "Silla Tiffany",
        category: "chairs",
        controlMode: "quantity",
        controlUnit: "und",
        totalRegistered: "12",
      });
    expect(created.status).toBe(200);
    expect(created.body.data.available).toBe("12");
    expect(created.body.data.reserved).toBe("0");

    const replayed = await request(app)
      .post("/api/assets")
      .set("Authorization", `Bearer ${token}`)
      .send({
        operationId: "op-asset-api-1",
        code: "OTRA",
        name: "Otra",
        category: "tables",
        controlMode: "quantity",
        controlUnit: "und",
        totalRegistered: "1",
      });
    expect(replayed.status).toBe(200);
    expect(replayed.body.data.id).toBe(created.body.data.id);

    const invalid = await request(app)
      .post("/api/assets")
      .set("Authorization", `Bearer ${token}`)
      .send({ operationId: "corta" });
    expect(invalid.status).toBe(422);

    const user = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${token}`)
      .send({
        operationId: "op-user-cocina-1",
        name: "Cocina prueba",
        email: "cocina@victoria.local",
        role: "cocina",
        password: "clave-cocina",
      });
    expect(user.status).toBe(200);
    const cocina = await request(app)
      .post("/api/auth/login")
      .send({ email: "cocina@victoria.local", password: "clave-cocina" });
    const denied = await request(app)
      .post("/api/assets")
      .set("Authorization", `Bearer ${cocina.body.data.token}`)
      .send({
        operationId: "op-asset-api-2",
        code: "MESA",
        name: "Mesa",
        category: "tables",
        controlMode: "quantity",
        controlUnit: "und",
        totalRegistered: "2",
      });
    expect(denied.status).toBe(403);

    const ingredients = await request(app).get("/api/ingredients").set("Authorization", `Bearer ${token}`);
    expect(ingredients.status).toBe(200);
    expect(ingredients.body.data).toEqual([]);
  });
});

describe("inicio de sesión", () => {
  it("acepta el loopback equivalente y no convierte otro origen en error interno", async () => {
    const store = new MemoryStore();
    await ensureAdmin(store, appConfig);
    const app = createApp(store, appConfig);

    const loopback = await request(app)
      .post("/api/auth/login")
      .set("Origin", "http://127.0.0.1:5173")
      .send({ email: "admin@victoria.local", password: "cambiar-esta-clave" });
    expect(loopback.status).toBe(200);
    expect(loopback.headers["access-control-allow-origin"]).toBe("http://127.0.0.1:5173");

    const ipv6 = await request(app)
      .post("/api/auth/login")
      .set("Origin", "http://[::1]:5173")
      .send({ email: "Admin@Victoria.local", password: "cambiar-esta-clave" });
    expect(ipv6.status).toBe(200);

    const foreign = await request(app)
      .post("/api/auth/login")
      .set("Origin", "https://evil.example")
      .send({ email: "admin@victoria.local", password: "cambiar-esta-clave" });
    expect(foreign.status).toBe(403);
    expect(foreign.body.error.code).toBe("ORIGIN_FORBIDDEN");

    const otherPort = await request(app).get("/api/health").set("Origin", "http://127.0.0.1:4000");
    expect(otherPort.status).toBe(403);
  });

  it("permite el rango local de Vite y rechaza otros hosts en esos puertos", async () => {
    const store = new MemoryStore();
    const app = createApp(store, { ...appConfig, corsOrigins: ["http://localhost:5180"] });

    const moved = await request(app).get("/api/health").set("Origin", "http://127.0.0.1:5183");
    expect(moved.status).toBe(200);
    expect(moved.headers["access-control-allow-origin"]).toBe("http://127.0.0.1:5183");

    const below = await request(app).get("/api/health").set("Origin", "http://localhost:5177");
    expect(below.status).toBe(403);

    const above = await request(app).get("/api/health").set("Origin", "http://localhost:5200");
    expect(above.status).toBe(403);

    const remote = await request(app).get("/api/health").set("Origin", "http://192.0.2.10:5180");
    expect(remote.status).toBe(403);
  });

  it("busca por el correo normalizado y conserva la contraseña ya guardada", async () => {
    const store = new MemoryStore();
    const passwordHash = await hashPassword("clave-ya-guardada");
    await store.runTransaction((repo) =>
      repo.saveUser({
        id: "user-admin",
        name: "Administrador",
        email: "admin@victoria.local",
        role: "admin",
        passwordHash,
        active: true,
        createdAt: "2026-10-16T00:00:00.000Z",
        updatedAt: "2026-10-16T00:00:00.000Z",
      }),
    );
    await ensureAdmin(store, appConfig);
    const app = createApp(store, appConfig);

    const kept = await request(app)
      .post("/api/auth/login")
      .send({ email: "Admin@Victoria.local", password: "clave-ya-guardada" });
    expect(kept.status).toBe(200);

    const unchanged = await request(app)
      .post("/api/auth/login")
      .send({ email: "admin@victoria.local", password: "cambiar-esta-clave" });
    expect(unchanged.status).toBe(401);
    expect(unchanged.body.error.code).toBe("INVALID_CREDENTIALS");
  });
});

describe("archivo de entorno", () => {
  it("apunta al .env de la raíz del repositorio", () => {
    expect(envFilePath).toBe(resolve(dirname(fileURLToPath(import.meta.url)), "../../../.env"));
  });

  it("interpreta comillas dobles y los saltos escritos como \\n", () => {
    expect(parseEnvValue('"secreto-local-de-desarrollo"')).toBe("secreto-local-de-desarrollo");
    expect(parseEnvValue('"-----BEGIN PRIVATE KEY-----\\nLINEA\\n-----END PRIVATE KEY-----\\n"')).toBe(
      "-----BEGIN PRIVATE KEY-----\nLINEA\n-----END PRIVATE KEY-----\n",
    );
    expect(parseEnvValue("'literal\\n'")).toBe("literal\\n");
  });
});

describe("configuración", () => {
  const pem = "-----BEGIN PRIVATE KEY-----\\nLINEA\\n-----END PRIVATE KEY-----\\n";

  it("no conecta Firestore si faltan credenciales", () => {
    expect(() =>
      readConfig({
        NODE_ENV: "development",
        DATA_STORE: "firestore",
        JWT_SECRET: "secreto-local-de-desarrollo",
      } as NodeJS.ProcessEnv),
    ).toThrow(/No se abrió ninguna conexión/);
  });

  it("mantiene memory aunque existan variables de Firebase", () => {
    const config = readConfig({
      NODE_ENV: "development",
      DATA_STORE: "memory",
      JWT_SECRET: "secreto-local-de-desarrollo",
      FIREBASE_PROJECT_ID: "proyecto-propio",
      FIREBASE_CLIENT_EMAIL: "api@proyecto-propio.iam.gserviceaccount.com",
      FIREBASE_PRIVATE_KEY: pem,
    } as NodeJS.ProcessEnv);
    expect(config.dataStore).toBe("memory");
    expect(config.firebase).toBeNull();
  });

  it("no cambia a Firestore si DATA_STORE no se pide", () => {
    const config = readConfig({
      NODE_ENV: "development",
      JWT_SECRET: "secreto-local-de-desarrollo",
      FIREBASE_PROJECT_ID: "proyecto-propio",
      FIREBASE_CLIENT_EMAIL: "api@proyecto-propio.iam.gserviceaccount.com",
      FIREBASE_PRIVATE_KEY: pem,
    } as NodeJS.ProcessEnv);
    expect(config.dataStore).toBe("memory");
    expect(config.firebase).toBeNull();
  });

  it("acepta la clave privada cuando los saltos ya son reales", () => {
    const config = readConfig({
      NODE_ENV: "development",
      DATA_STORE: "firestore",
      JWT_SECRET: "secreto-local-de-desarrollo",
      FIREBASE_PROJECT_ID: "proyecto-propio",
      FIREBASE_CLIENT_EMAIL: "api@proyecto-propio.iam.gserviceaccount.com",
      FIREBASE_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\nLINEA\n-----END PRIVATE KEY-----\n",
    } as NodeJS.ProcessEnv);
    expect(config.firebase?.privateKey.includes("BEGIN PRIVATE KEY")).toBe(true);
    expect(config.firebase?.privateKey.includes("END PRIVATE KEY")).toBe(true);
    expect(config.firebase?.privateKey.includes("\n")).toBe(true);
    expect(config.firebase?.privateKey.includes("\\n")).toBe(false);
  });

  it("interpreta los saltos de línea de la clave privada", () => {
    const config = readConfig({
      NODE_ENV: "development",
      DATA_STORE: "firestore",
      JWT_SECRET: "secreto-local-de-desarrollo",
      FIREBASE_PROJECT_ID: "proyecto-propio",
      FIREBASE_CLIENT_EMAIL: "api@proyecto-propio.iam.gserviceaccount.com",
      FIREBASE_PRIVATE_KEY: pem,
    } as NodeJS.ProcessEnv);
    expect(config.dataStore).toBe("firestore");
    expect(config.firebase?.privateKey).toBe("-----BEGIN PRIVATE KEY-----\nLINEA\n-----END PRIVATE KEY-----\n");
  });

  it("rechaza una clave que no es PEM", () => {
    expect(() =>
      readConfig({
        NODE_ENV: "development",
        DATA_STORE: "firestore",
        JWT_SECRET: "secreto-local-de-desarrollo",
        FIREBASE_PROJECT_ID: "proyecto-propio",
        FIREBASE_CLIENT_EMAIL: "api@proyecto-propio.iam.gserviceaccount.com",
        FIREBASE_PRIVATE_KEY: "clave-sin-formato",
      } as NodeJS.ProcessEnv),
    ).toThrow(/PEM/);
  });
});
