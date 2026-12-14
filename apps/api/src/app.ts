import cors from "cors";
import express from "express";
import type { Store } from "@victoria/domain";
import type { AppConfig } from "./config.js";
import { HttpError, errorHandler, isOriginAllowed } from "./http.js";
import { apiRouter } from "./routes.js";

export function createApp(store: Store, config: Pick<AppConfig, "corsOrigins" | "jwtSecret" | "nodeEnv">) {
  const app = express();
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || isOriginAllowed(origin, config.corsOrigins)) {
          callback(null, true);
          return;
        }
        callback(new HttpError(403, "ORIGIN_FORBIDDEN", "El origen del navegador no está autorizado."));
      },
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  app.use("/api", apiRouter(store, config.jwtSecret));
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "No existe ese recurso.", details: null } });
  });
  app.use(errorHandler(config.nodeEnv));
  return app;
}
