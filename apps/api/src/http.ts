import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { DomainError, type Actor } from "@victoria/domain";
import { readToken } from "./auth/tokens.js";
import { FirestoreConnectionError } from "./data/firestore.js";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const VITE_DEV_PORT_MIN = 5180;
const VITE_DEV_PORT_MAX = 5199;

function canonicalOrigin(value: string): { protocol: string; hostname: string; port: string } | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return { protocol: url.protocol, hostname: url.hostname.toLowerCase(), port: url.port };
  } catch {
    return null;
  }
}

function loopbackHttpPort(origin: { protocol: string; hostname: string; port: string }): number | null {
  if (origin.protocol !== "http:" || !LOOPBACK_HOSTS.has(origin.hostname)) return null;
  const port = Number(origin.port);
  return Number.isInteger(port) ? port : null;
}

function inViteDevWindow(port: number): boolean {
  return port >= VITE_DEV_PORT_MIN && port <= VITE_DEV_PORT_MAX;
}

export function isOriginAllowed(origin: string, allowed: readonly string[]): boolean {
  const request = canonicalOrigin(origin);
  if (!request) return false;
  const requestPort = loopbackHttpPort(request);
  const devWindowOpen = allowed.some((entry) => {
    const candidate = canonicalOrigin(entry);
    if (!candidate) return false;
    const port = loopbackHttpPort(candidate);
    return port !== null && inViteDevWindow(port);
  });
  if (requestPort !== null && devWindowOpen && inViteDevWindow(requestPort)) return true;
  return allowed.some((entry) => {
    const candidate = canonicalOrigin(entry);
    if (!candidate || candidate.protocol !== request.protocol || candidate.port !== request.port) return false;
    if (candidate.hostname === request.hostname) return true;
    return LOOPBACK_HOSTS.has(candidate.hostname) && LOOPBACK_HOSTS.has(request.hostname);
  });
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

declare module "express-serve-static-core" {
  interface Request {
    actor?: Actor;
  }
}

export function requireAuth(secret: string) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const header = req.header("authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) {
      next(new HttpError(401, "UNAUTHENTICATED", "Inicia sesión para continuar."));
      return;
    }
    try {
      req.actor = readToken(token, secret);
      next();
    } catch {
      next(new HttpError(401, "UNAUTHENTICATED", "La sesión no es válida o expiró."));
    }
  };
}

export function errorHandler(nodeEnv: string) {
  return (error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof DomainError || error instanceof HttpError || error instanceof FirestoreConnectionError) {
      res.status(error.status).json({
        error: { code: error.code, message: error.message, details: error.details ?? null },
      });
      return;
    }
    if (error instanceof ZodError) {
      res.status(422).json({
        error: {
          code: "VALIDATION",
          message: "Revisa los datos ingresados.",
          details: error.flatten(),
        },
      });
      return;
    }
    console.error(error);
    res.status(500).json({
      error: {
        code: "INTERNAL",
        message: "Ocurrió un error interno.",
        details: nodeEnv === "production" ? null : error instanceof Error ? error.message : "Error",
      },
    });
  };
}

export function pageParams(req: Request): { page: number; pageSize: number; q: string } {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 10));
  const q = String(req.query.q ?? "").trim().toLowerCase();
  return { page, pageSize, q };
}

export function paginate<T>(items: T[], page: number, pageSize: number) {
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, pages);
  const start = (current - 1) * pageSize;
  return {
    data: items.slice(start, start + pageSize),
    page: current,
    pageSize,
    total: items.length,
    pages,
  };
}
