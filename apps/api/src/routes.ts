import { Router } from "express";
import { z } from "zod";
import {
  ASSET_CATEGORY_LABELS,
  ASSET_CONTROL_MODE_LABELS,
  ASSET_CONTROL_UNIT_LABELS,
  DISPATCH_STATUS_LABELS,
  EVENT_STATUS_LABELS,
  MANUAL_MOVEMENT_TYPES,
  ROLE_LABELS,
  UNIT_LIST,
  availability,
  buildDashboard,
  cancelDraftDispatch,
  cancelEvent,
  checkAvailability,
  closeDispatch,
  compensateMovement,
  consumeEvent,
  consumptionReport,
  correctDispatch,
  createAsset,
  createCategory,
  createDish,
  createEvent,
  createIngredient,
  createUser,
  getAssetDTO,
  getDishDTO,
  getDispatchDTO,
  getEventDTO,
  getEventLogistics,
  getIngredientDTO,
  issueDispatch,
  listAssetDTOs,
  listAudit,
  listCategories,
  listDishDTOs,
  listDispatchDTOs,
  listEventDTOs,
  listIngredientDTOs,
  listLogisticsMovementDTOs,
  listUsers,
  movementReport,
  planEvent,
  postManualMovement,
  prepareDispatch,
  prepareEvent,
  previewDish,
  registerReturn,
  releaseAssetRepair,
  releaseEvent,
  reopenEvent,
  reserveEvent,
  updateAsset,
  updateCategory,
  updateDish,
  updateDraftDispatch,
  updateDraftEvent,
  updateIngredient,
  updateUser,
  type Actor,
  type Repo,
  type Store,
} from "@victoria/domain";
import { hashPassword, verifyPassword } from "./auth/password.js";
import { readToken, signToken } from "./auth/tokens.js";
import { HttpError, pageParams, paginate } from "./http.js";

const operationId = z.string().regex(/^[A-Za-z0-9_-]{8,80}$/);
const unitCode = z.enum(["mg", "g", "kg", "ml", "L", "und"]);
const baseUnit = z.enum(["g", "ml", "und"]);
const role = z.enum(["admin", "almacen", "cocina", "consulta"]);

const categoryBody = z.object({
  operationId,
  name: z.string().min(1).max(80),
  kind: z.enum(["ingredient", "dish"]),
});

const ingredientBody = z.object({
  operationId,
  code: z.string().min(2).max(31),
  name: z.string().min(1).max(120),
  categoryId: z.string().min(1),
  baseUnit,
  minStock: z.string().default("0"),
  unitCost: z.string().min(1),
  costUnit: unitCode,
  supplierName: z.string().max(120).nullable().optional(),
  storageLocation: z.string().max(120).nullable().optional(),
  openingQuantity: z.string().optional(),
  openingUnit: unitCode.optional(),
});

const dishLine = z.object({
  ingredientId: z.string().min(1),
  quantity: z.string().min(1),
  unitCode,
});

const dishBody = z.object({
  operationId,
  code: z.string().min(2).max(31),
  name: z.string().min(1).max(120),
  categoryId: z.string().min(1),
  description: z.string().max(1000).nullable().optional(),
  yieldLabel: z.string().max(120).nullable().optional(),
  referencePortions: z.string().min(1),
  lines: z.array(dishLine).min(1),
  active: z.boolean().optional(),
});

const eventLine = z.object({
  dishId: z.string().min(1),
  portions: z.string().min(1),
});

const eventBody = z.object({
  operationId,
  code: z.string().min(2).max(31),
  name: z.string().min(1).max(160),
  clientName: z.string().max(160).nullable().optional(),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  attendees: z.number().int().positive(),
  notes: z.string().max(2000).nullable().optional(),
  lines: z.array(eventLine).min(1),
});

const assetCategory = z.enum([
  "chairs",
  "tables",
  "plates",
  "glassware",
  "cutlery",
  "linens",
  "trays",
  "cookware",
  "catering_equipment",
]);
const assetControlMode = z.enum(["quantity", "individual"]);
const assetControlUnit = z.enum(["und", "par", "juego", "equipo"]);
const wholeCount = z.string().regex(/^\d{1,9}$/);
const signedCount = z.string().regex(/^-?\d{1,9}$/);

const assetBody = z.object({
  operationId,
  code: z.string().min(2).max(31),
  name: z.string().min(1).max(120),
  category: assetCategory,
  controlMode: assetControlMode,
  controlUnit: assetControlUnit,
  totalRegistered: wholeCount.optional(),
  units: z.array(z.object({ code: z.string().min(1).max(40) })).optional(),
  location: z.string().max(120).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

const dispatchLine = z.object({
  assetId: z.string().min(1),
  quantity: wholeCount,
  unitIds: z.array(z.string().min(1)).optional(),
});

const dispatchBody = z.object({
  operationId,
  code: z.string().min(2).max(31),
  eventId: z.string().min(1),
  departureDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  deliveryResponsible: z.string().min(1).max(120),
  receptionResponsible: z.string().min(1).max(120),
  notes: z.string().max(2000).nullable().optional(),
  lines: z.array(dispatchLine).min(1),
});

const returnLine = z.object({
  assetId: z.string().min(1),
  returnedGood: wholeCount.optional(),
  returnedDamaged: wholeCount.optional(),
  lost: wholeCount.optional(),
  lossReason: z.string().max(500).nullable().optional(),
  lossResponsible: z.string().max(120).nullable().optional(),
  damageNotes: z.string().max(500).nullable().optional(),
  goodUnitIds: z.array(z.string().min(1)).optional(),
  damagedUnitIds: z.array(z.string().min(1)).optional(),
  lostUnitIds: z.array(z.string().min(1)).optional(),
});

const movementBody = z.object({
  operationId,
  ingredientId: z.string().min(1),
  type: z.enum(MANUAL_MOVEMENT_TYPES),
  quantity: z.string().min(1),
  unitCode,
  reason: z.string().min(3).max(500),
  occurredAt: z.string().optional(),
  sourceDocument: z.string().max(80).nullable().optional(),
  unitCost: z.string().optional(),
  costUnit: unitCode.optional(),
});

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(422, "VALIDATION", "Revisa los datos ingresados.", parsed.error.flatten());
  }
  return parsed.data;
}

export function apiRouter(store: Store, jwtSecret: string): Router {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.json({
      data: {
        ok: true,
        service: "victoria-inventario-api",
        dataStore: store.kind,
        firebaseConfigured: store.kind === "firestore",
      },
    });
  });

  router.post("/auth/login", async (req, res, next) => {
    try {
      const body = parseBody(
        z.object({ email: z.string().email(), password: z.string().min(1) }),
        req.body,
      );
      const email = body.email.trim().toLowerCase();
      const user = await store.runTransaction((repo) => repo.getUserByEmail(email));
      if (!user || !user.active || !(await verifyPassword(body.password, user.passwordHash))) {
        throw new HttpError(401, "INVALID_CREDENTIALS", "Correo o contraseña incorrectos.");
      }
      const actor: Actor = { userId: user.id, role: user.role, name: user.name };
      res.json({
        data: {
          token: signToken(actor, jwtSecret),
          user: { id: user.id, name: user.name, email: user.email, role: user.role },
        },
      });
    } catch (error) {
      next(error);
    }
  });

  router.use((req, _res, next) => {
    const header = req.header("authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) {
      next(new HttpError(401, "UNAUTHENTICATED", "Inicia sesión para continuar."));
      return;
    }
    try {
      req.actor = readToken(token, jwtSecret);
      next();
    } catch {
      next(new HttpError(401, "UNAUTHENTICATED", "La sesión no es válida o expiró."));
    }
  });

  const actorOf = (req: { actor?: Actor }): Actor => {
    if (!req.actor) throw new HttpError(401, "UNAUTHENTICATED", "Inicia sesión para continuar.");
    return req.actor;
  };

  const tx = (
    req: { actor?: Actor },
    res: { json: (body: unknown) => void },
    next: (error?: unknown) => void,
    work: (repo: Repo, actor: Actor) => Promise<unknown>,
  ) => {
    store
      .runTransaction((repo) => work(repo, actorOf(req)))
      .then((data) => res.json({ data }))
      .catch(next);
  };

  router.get("/auth/me", (req, res, next) => {
    store
      .runTransaction((repo) => repo.getUser(actorOf(req).userId))
      .then((user) => {
        if (!user || !user.active) throw new HttpError(401, "UNAUTHENTICATED", "El usuario no está activo.");
        res.json({ data: { id: user.id, name: user.name, email: user.email, role: user.role } });
      })
      .catch(next);
  });

  router.get("/units", (_req, res) => {
    res.json({
      data: UNIT_LIST.map((unit) => ({
        code: unit.code,
        name: unit.name,
        plural: unit.plural,
        dimension: unit.dimension,
        base: unit.base,
      })),
    });
  });

  router.get("/roles", (_req, res) => {
    res.json({ data: Object.entries(ROLE_LABELS).map(([id, label]) => ({ id, label })) });
  });

  router.get("/event-statuses", (_req, res) => {
    res.json({ data: Object.entries(EVENT_STATUS_LABELS).map(([id, label]) => ({ id, label })) });
  });

  router.get("/categories", (req, res, next) => {
    store
      .runTransaction((repo) => listCategories(repo))
      .then((items) => {
        const kind = String(req.query.kind ?? "");
        res.json({ data: kind ? items.filter((item) => item.kind === kind) : items });
      })
      .catch(next);
  });

  router.post("/categories", (req, res, next) => {
    const body = parseBody(categoryBody, req.body);
    tx(req, res, next, (repo, actor) => createCategory(repo, actor, body));
  });

  router.patch("/categories/:id", (req, res, next) => {
    const body = parseBody(
      z.object({ operationId, name: z.string().min(1).max(80).optional(), active: z.boolean().optional() }),
      req.body,
    );
    tx(req, res, next, (repo, actor) => updateCategory(repo, actor, req.params.id, body));
  });

  router.get("/ingredients", (req, res, next) => {
    store
      .runTransaction((repo) => listIngredientDTOs(repo))
      .then((items) => {
        const { page, pageSize, q } = pageParams(req);
        const categoryId = String(req.query.categoryId ?? "");
        const active = String(req.query.active ?? "");
        const lowStock = String(req.query.lowStock ?? "");
        const filtered = items.filter((item) => {
          if (categoryId && item.categoryId !== categoryId) return false;
          if (active === "true" && !item.active) return false;
          if (active === "false" && item.active) return false;
          if (lowStock === "true" && !item.lowStock) return false;
          if (q && !`${item.name} ${item.code}`.toLowerCase().includes(q)) return false;
          return true;
        });
        res.json(paginate(filtered, page, pageSize));
      })
      .catch(next);
  });

  router.get("/ingredients/:id", (req, res, next) => {
    tx(req, res, next, (repo) => getIngredientDTO(repo, req.params.id));
  });

  router.post("/ingredients", (req, res, next) => {
    const body = parseBody(ingredientBody, req.body);
    tx(req, res, next, (repo, actor) =>
      createIngredient(repo, actor, { ...body, minStock: body.minStock ?? "0" }),
    );
  });

  router.patch("/ingredients/:id", (req, res, next) => {
    const body = parseBody(
      ingredientBody.partial().extend({
        operationId,
        active: z.boolean().optional(),
        costReason: z.string().max(300).optional(),
      }),
      req.body,
    );
    tx(req, res, next, (repo, actor) => updateIngredient(repo, actor, req.params.id, body));
  });

  router.get("/dishes", (req, res, next) => {
    store
      .runTransaction((repo) => listDishDTOs(repo))
      .then((items) => {
        const { page, pageSize, q } = pageParams(req);
        const filtered = items.filter((item) => !q || `${item.name} ${item.code}`.toLowerCase().includes(q));
        res.json(paginate(filtered, page, pageSize));
      })
      .catch(next);
  });

  router.get("/dishes/:id", (req, res, next) => {
    tx(req, res, next, (repo) => getDishDTO(repo, req.params.id));
  });

  router.post("/dishes", (req, res, next) => {
    const body = parseBody(dishBody, req.body);
    tx(req, res, next, (repo, actor) => createDish(repo, actor, body));
  });

  router.patch("/dishes/:id", (req, res, next) => {
    const body = parseBody(dishBody, req.body);
    tx(req, res, next, (repo, actor) => updateDish(repo, actor, req.params.id, body));
  });

  router.post("/dishes/:id/preview", (req, res, next) => {
    const body = parseBody(z.object({ portions: z.string().min(1) }), req.body);
    tx(req, res, next, (repo) => previewDish(repo, req.params.id, body.portions));
  });

  router.get("/events", (req, res, next) => {
    store
      .runTransaction((repo) => listEventDTOs(repo))
      .then((items) => {
        const { page, pageSize, q } = pageParams(req);
        const status = String(req.query.status ?? "");
        const filtered = items.filter((item) => {
          if (status && item.status !== status) return false;
          if (q && !`${item.name} ${item.code} ${item.clientName ?? ""}`.toLowerCase().includes(q)) return false;
          return true;
        });
        res.json(paginate(filtered, page, pageSize));
      })
      .catch(next);
  });

  router.get("/events/:id", (req, res, next) => {
    tx(req, res, next, (repo) => getEventDTO(repo, req.params.id));
  });

  router.get("/events/:id/availability", (req, res, next) => {
    tx(req, res, next, (repo) => availability(repo, req.params.id));
  });

  router.post("/events", (req, res, next) => {
    const body = parseBody(eventBody, req.body);
    tx(req, res, next, (repo, actor) => createEvent(repo, actor, body));
  });

  router.patch("/events/:id", (req, res, next) => {
    const body = parseBody(eventBody, req.body);
    tx(req, res, next, (repo, actor) => updateDraftEvent(repo, actor, req.params.id, body));
  });

  router.post("/events/:id/plan", (req, res, next) => {
    const body = parseBody(z.object({ operationId }), req.body);
    tx(req, res, next, (repo, actor) => planEvent(repo, actor, req.params.id, body.operationId));
  });

  router.post("/events/:id/reopen", (req, res, next) => {
    const body = parseBody(z.object({ operationId }), req.body);
    tx(req, res, next, (repo, actor) => reopenEvent(repo, actor, req.params.id, body.operationId));
  });

  router.post("/events/:id/reserve", (req, res, next) => {
    const body = parseBody(z.object({ operationId }), req.body);
    tx(req, res, next, (repo, actor) => reserveEvent(repo, actor, req.params.id, body.operationId));
  });

  router.post("/events/:id/release", (req, res, next) => {
    const body = parseBody(z.object({ operationId }), req.body);
    tx(req, res, next, (repo, actor) => releaseEvent(repo, actor, req.params.id, body.operationId));
  });

  router.post("/events/:id/prepare", (req, res, next) => {
    const body = parseBody(z.object({ operationId }), req.body);
    tx(req, res, next, (repo, actor) => prepareEvent(repo, actor, req.params.id, body.operationId));
  });

  router.post("/events/:id/consume", (req, res, next) => {
    const body = parseBody(
      z.object({
        operationId,
        lines: z.array(z.object({ ingredientId: z.string(), actual: z.string(), justification: z.string().nullable().optional() })).default([]),
      }),
      req.body,
    );
    tx(req, res, next, (repo, actor) =>
      consumeEvent(repo, actor, req.params.id, { operationId: body.operationId, lines: body.lines ?? [] }),
    );
  });

  router.post("/events/:id/cancel", (req, res, next) => {
    const body = parseBody(z.object({ operationId }), req.body);
    tx(req, res, next, (repo, actor) => cancelEvent(repo, actor, req.params.id, body.operationId));
  });

  router.get("/movements", (req, res, next) => {
    const filters = {
      from: optionalQuery(req.query.from),
      to: optionalQuery(req.query.to),
      ingredientId: optionalQuery(req.query.ingredientId),
      dishId: optionalQuery(req.query.dishId),
      eventId: optionalQuery(req.query.eventId),
    };
    store
      .runTransaction((repo) => movementReport(repo, filters))
      .then((items) => {
        const { page, pageSize, q } = pageParams(req);
        const type = String(req.query.type ?? "");
        const filtered = items.filter((item) => {
          if (type && item.type !== type) return false;
          if (q && !`${item.ingredientName} ${item.reason} ${item.typeLabel}`.toLowerCase().includes(q)) return false;
          return true;
        });
        res.json(paginate(filtered, page, pageSize));
      })
      .catch(next);
  });

  router.post("/movements", (req, res, next) => {
    const body = parseBody(movementBody, req.body);
    tx(req, res, next, (repo, actor) => postManualMovement(repo, actor, body));
  });

  router.post("/movements/:id/compensate", (req, res, next) => {
    const body = parseBody(z.object({ operationId, reason: z.string().min(3).max(500) }), req.body);
    tx(req, res, next, (repo, actor) => compensateMovement(repo, actor, req.params.id, body));
  });

  router.get("/dashboard", (req, res, next) => {
    tx(req, res, next, (repo) => buildDashboard(repo));
  });

  router.get("/reports/movements", (req, res, next) => {
    tx(req, res, next, (repo) =>
      movementReport(repo, {
        from: optionalQuery(req.query.from),
        to: optionalQuery(req.query.to),
        ingredientId: optionalQuery(req.query.ingredientId),
        dishId: optionalQuery(req.query.dishId),
        eventId: optionalQuery(req.query.eventId),
      }),
    );
  });

  router.get("/reports/consumption", (req, res, next) => {
    tx(req, res, next, (repo) =>
      consumptionReport(repo, {
        from: optionalQuery(req.query.from),
        to: optionalQuery(req.query.to),
        ingredientId: optionalQuery(req.query.ingredientId),
        dishId: optionalQuery(req.query.dishId),
        eventId: optionalQuery(req.query.eventId),
      }),
    );
  });

  router.get("/audit", (req, res, next) => {
    store
      .runTransaction((repo) => listAudit(repo, actorOf(req)))
      .then((items) => {
        const { page, pageSize } = pageParams(req);
        res.json(paginate(items, page, pageSize));
      })
      .catch(next);
  });

  router.get("/asset-meta", (_req, res) => {
    res.json({
      data: {
        categories: Object.entries(ASSET_CATEGORY_LABELS).map(([id, label]) => ({ id, label })),
        controlModes: Object.entries(ASSET_CONTROL_MODE_LABELS).map(([id, label]) => ({ id, label })),
        controlUnits: Object.entries(ASSET_CONTROL_UNIT_LABELS).map(([id, label]) => ({ id, label })),
        dispatchStatuses: Object.entries(DISPATCH_STATUS_LABELS).map(([id, label]) => ({ id, label })),
      },
    });
  });

  router.get("/assets", (req, res, next) => {
    store
      .runTransaction((repo) => listAssetDTOs(repo))
      .then((items) => {
        const { page, pageSize, q } = pageParams(req);
        const category = String(req.query.category ?? "");
        const controlMode = String(req.query.controlMode ?? "");
        const active = String(req.query.active ?? "");
        const filtered = items.filter((item) => {
          if (category && item.category !== category) return false;
          if (controlMode && item.controlMode !== controlMode) return false;
          if (active === "true" && !item.active) return false;
          if (active === "false" && item.active) return false;
          if (q && !`${item.name} ${item.code} ${item.categoryLabel}`.toLowerCase().includes(q)) return false;
          return true;
        });
        res.json(paginate(filtered, page, pageSize));
      })
      .catch(next);
  });

  router.get("/assets/:id", (req, res, next) => {
    tx(req, res, next, (repo) => getAssetDTO(repo, req.params.id));
  });

  router.post("/assets", (req, res, next) => {
    const body = parseBody(assetBody, req.body);
    tx(req, res, next, (repo, actor) => createAsset(repo, actor, body));
  });

  router.patch("/assets/:id", (req, res, next) => {
    const body = parseBody(
      z.object({
        operationId,
        code: z.string().min(2).max(31).optional(),
        name: z.string().min(1).max(120).optional(),
        category: assetCategory.optional(),
        controlUnit: assetControlUnit.optional(),
        totalRegistered: wholeCount.optional(),
        addUnits: z.array(z.object({ code: z.string().min(1).max(40) })).optional(),
        location: z.string().max(120).nullable().optional(),
        notes: z.string().max(2000).nullable().optional(),
        active: z.boolean().optional(),
      }),
      req.body,
    );
    tx(req, res, next, (repo, actor) => updateAsset(repo, actor, req.params.id, body));
  });

  router.post("/assets/:id/release-repair", (req, res, next) => {
    const body = parseBody(
      z.object({
        operationId,
        quantity: wholeCount.optional(),
        unitIds: z.array(z.string().min(1)).optional(),
        notes: z.string().max(500).nullable().optional(),
      }),
      req.body,
    );
    tx(req, res, next, (repo, actor) => releaseAssetRepair(repo, actor, req.params.id, body));
  });

  router.get("/dispatches", (req, res, next) => {
    store
      .runTransaction((repo) => listDispatchDTOs(repo))
      .then((items) => {
        const { page, pageSize, q } = pageParams(req);
        const status = String(req.query.status ?? "");
        const eventId = String(req.query.eventId ?? "");
        const filtered = items.filter((item) => {
          if (status && item.status !== status) return false;
          if (eventId && item.eventId !== eventId) return false;
          if (q && !`${item.code} ${item.eventName} ${item.eventCode} ${item.deliveryResponsible}`.toLowerCase().includes(q)) return false;
          return true;
        });
        res.json(paginate(filtered, page, pageSize));
      })
      .catch(next);
  });

  router.get("/dispatches/:id", (req, res, next) => {
    tx(req, res, next, (repo) => getDispatchDTO(repo, req.params.id));
  });

  router.get("/dispatches/:id/availability", (req, res, next) => {
    tx(req, res, next, (repo) => checkAvailability(repo, { dispatchId: req.params.id }));
  });

  router.post("/dispatches", (req, res, next) => {
    const body = parseBody(dispatchBody, req.body);
    tx(req, res, next, (repo, actor) => prepareDispatch(repo, actor, body));
  });

  router.patch("/dispatches/:id", (req, res, next) => {
    const body = parseBody(dispatchBody, req.body);
    tx(req, res, next, (repo, actor) => updateDraftDispatch(repo, actor, req.params.id, body));
  });

  router.post("/dispatches/:id/cancel", (req, res, next) => {
    const body = parseBody(z.object({ operationId }), req.body);
    tx(req, res, next, (repo, actor) => cancelDraftDispatch(repo, actor, req.params.id, body.operationId));
  });

  router.post("/dispatches/:id/issue", (req, res, next) => {
    const body = parseBody(z.object({ operationId }), req.body);
    tx(req, res, next, (repo, actor) => issueDispatch(repo, actor, req.params.id, body.operationId));
  });

  router.post("/dispatches/:id/returns", (req, res, next) => {
    const body = parseBody(
      z.object({
        operationId,
        notes: z.string().max(2000).nullable().optional(),
        lines: z.array(returnLine).min(1),
      }),
      req.body,
    );
    tx(req, res, next, (repo, actor) => registerReturn(repo, actor, req.params.id, body));
  });

  router.post("/dispatches/:id/close", (req, res, next) => {
    const body = parseBody(z.object({ operationId }), req.body);
    tx(req, res, next, (repo, actor) => closeDispatch(repo, actor, req.params.id, body.operationId));
  });

  router.post("/dispatches/:id/corrections", (req, res, next) => {
    const body = parseBody(
      z.object({
        operationId,
        assetId: z.string().min(1),
        reason: z.string().min(3).max(500),
        goodDelta: signedCount,
        damagedDelta: signedCount,
        lostDelta: signedCount,
        lossReason: z.string().max(500).nullable().optional(),
        lossResponsible: z.string().max(120).nullable().optional(),
        unitMoves: z.array(z.object({ unitId: z.string().min(1), to: z.enum(["good", "damaged", "lost"]) })).optional(),
      }),
      req.body,
    );
    tx(req, res, next, (repo, actor) => correctDispatch(repo, actor, req.params.id, body));
  });

  router.post("/logistics/availability", (req, res, next) => {
    const body = parseBody(z.object({ lines: z.array(dispatchLine).min(1) }), req.body);
    tx(req, res, next, (repo) => checkAvailability(repo, { lines: body.lines }));
  });

  router.get("/logistics/movements", (req, res, next) => {
    store
      .runTransaction((repo) => listLogisticsMovementDTOs(repo))
      .then((items) => {
        const { page, pageSize, q } = pageParams(req);
        const eventId = String(req.query.eventId ?? "");
        const assetId = String(req.query.assetId ?? "");
        const action = String(req.query.action ?? "");
        const filtered = items.filter((item) => {
          if (eventId && item.eventId !== eventId) return false;
          if (assetId && item.assetId !== assetId) return false;
          if (action && item.action !== action) return false;
          if (q && !`${item.assetName ?? ""} ${item.dispatchCode ?? ""} ${item.detail} ${item.actionLabel}`.toLowerCase().includes(q)) {
            return false;
          }
          return true;
        });
        res.json(paginate(filtered, page, pageSize));
      })
      .catch(next);
  });

  router.get("/events/:id/logistics", (req, res, next) => {
    tx(req, res, next, (repo) => getEventLogistics(repo, req.params.id));
  });

  router.post("/events/:id/logistics/availability", (req, res, next) => {
    const body = parseBody(z.object({ lines: z.array(dispatchLine).min(1) }), req.body);
    tx(req, res, next, async (repo) => {
      await getEventDTO(repo, req.params.id);
      return checkAvailability(repo, { lines: body.lines });
    });
  });

  router.get("/users", (req, res, next) => {
    tx(req, res, next, (repo, actor) => listUsers(repo, actor));
  });

  router.post("/users", async (req, res, next) => {
    try {
      const body = parseBody(
        z.object({
          operationId,
          name: z.string().min(1).max(80),
          email: z.string().email(),
          role,
          password: z.string().min(8).max(80),
        }),
        req.body,
      );
      const passwordHash = await hashPassword(body.password);
      const data = await store.runTransaction((repo) =>
        createUser(repo, actorOf(req), { ...body, passwordHash }),
      );
      res.json({ data });
    } catch (error) {
      next(error);
    }
  });

  router.patch("/users/:id", async (req, res, next) => {
    try {
      const body = parseBody(
        z.object({
          operationId,
          name: z.string().min(1).max(80).optional(),
          role: role.optional(),
          active: z.boolean().optional(),
          password: z.string().min(8).max(80).optional(),
        }),
        req.body,
      );
      const passwordHash = body.password ? await hashPassword(body.password) : undefined;
      const data = await store.runTransaction((repo) =>
        updateUser(repo, actorOf(req), req.params.id, { ...body, passwordHash }),
      );
      res.json({ data });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

function optionalQuery(value: unknown): string | undefined {
  const text = String(value ?? "").trim();
  return text ? text : undefined;
}
