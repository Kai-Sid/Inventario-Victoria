import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const envFilePath = resolve(dirname(fileURLToPath(import.meta.url)), "../../../.env");

export interface AppConfig {
  nodeEnv: "development" | "test" | "production";
  port: number;
  dataStore: "memory" | "firestore";
  jwtSecret: string;
  corsOrigins: string[];
  adminEmail: string | null;
  adminPassword: string | null;
  adminName: string;
  seedDemo: boolean;
  firebase: {
    projectId: string;
    clientEmail: string;
    privateKey: string;
  } | null;
}

export function normalizePrivateKey(value: string): string {
  let key = value.trim();
  if ((key.startsWith("\"") && key.endsWith("\"")) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1);
  }
  return key.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n").replace(/\r\n/g, "\n");
}

export function parseEnvValue(raw: string): string {
  if (raw.startsWith("\"")) {
    let value = "";
    for (let index = 1; index < raw.length; index += 1) {
      const char = raw[index];
      if (char === "\\") {
        const next = raw[index + 1];
        if (next === undefined) break;
        if (next === "n") value += "\n";
        else if (next === "r") value += "\r";
        else if (next === "t") value += "\t";
        else value += next;
        index += 1;
        continue;
      }
      if (char === "\"") return value;
      value += char;
    }
    return value;
  }
  if (raw.startsWith("'")) {
    const end = raw.indexOf("'", 1);
    if (end > 0) return raw.slice(1, end);
  }
  return raw;
}

function loadEnvFile(): void {
  if (!existsSync(envFilePath)) return;
  const text = readFileSync(envFilePath, "utf8").replace(/^\uFEFF/, "");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator < 0) continue;
    const key = trimmed.slice(0, separator).trim();
    const value = parseEnvValue(trimmed.slice(separator + 1).trim());
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  if (env === process.env) loadEnvFile();
  const nodeEnv = env.NODE_ENV === "production" || env.NODE_ENV === "test" ? env.NODE_ENV : "development";
  const requested = env.DATA_STORE?.trim() || "memory";
  if (requested !== "firestore" && requested !== "memory") {
    throw new Error(
      `DATA_STORE=${requested} no es válido. Usa memory o firestore. No se abrió ninguna conexión.`,
    );
  }
  const dataStore = requested;
  const projectId = env.FIREBASE_PROJECT_ID?.trim() ?? "";
  const clientEmail = env.FIREBASE_CLIENT_EMAIL?.trim() ?? "";
  const privateKey = dataStore === "firestore" ? normalizePrivateKey(env.FIREBASE_PRIVATE_KEY ?? "") : "";
  const firebaseReady = Boolean(projectId && clientEmail && privateKey);
  if (dataStore === "firestore" && !firebaseReady) {
    throw new Error(
      "DATA_STORE=firestore, pero faltan FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL o FIREBASE_PRIVATE_KEY. No se abrió ninguna conexión.",
    );
  }
  if (dataStore === "firestore" && (!privateKey.includes("BEGIN PRIVATE KEY") || !privateKey.includes("END PRIVATE KEY"))) {
    throw new Error(
      "FIREBASE_PRIVATE_KEY no es una clave PEM válida. Déjala en una sola línea y representa los saltos como \\n. No se abrió ninguna conexión.",
    );
  }
  if (nodeEnv === "production" && dataStore !== "firestore") {
    throw new Error("En producción el API solo puede usar Firestore. Define DATA_STORE=firestore y las credenciales del proyecto nuevo.");
  }

  const jwtSecret = env.JWT_SECRET?.trim() ?? "";
  if (nodeEnv === "production" && jwtSecret.length < 24) {
    throw new Error("JWT_SECRET debe tener al menos 24 caracteres en producción.");
  }
  if (nodeEnv !== "test" && jwtSecret.length < 16) {
    throw new Error(
      jwtSecret
        ? `JWT_SECRET debe tener al menos 16 caracteres. El valor leído tiene ${jwtSecret.length}.`
        : "Define JWT_SECRET en el archivo .env. Puedes partir de .env.example.",
    );
  }
  const adminPassword = env.ADMIN_PASSWORD?.trim() || null;
  if (nodeEnv === "production" && (!adminPassword || adminPassword === "cambiar-esta-clave")) {
    throw new Error("Define una ADMIN_PASSWORD propia. No uses el valor de ejemplo.");
  }
  const corsOrigins = (env.CORS_ORIGINS ?? "http://localhost:5180")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (nodeEnv === "production" && corsOrigins.length === 0) {
    throw new Error("CORS_ORIGINS es obligatorio en producción.");
  }

  return {
    nodeEnv,
    port: Number(env.PORT ?? 4002),
    dataStore,
    jwtSecret: jwtSecret || "test-secret-victoria",
    corsOrigins,
    adminEmail: env.ADMIN_EMAIL?.trim().toLowerCase() || null,
    adminPassword,
    adminName: env.ADMIN_NAME?.trim() || "Administrador",
    seedDemo: env.SEED_DEMO === "true",
    firebase: dataStore === "firestore" && firebaseReady ? { projectId, clientEmail, privateKey } : null,
  };
}
