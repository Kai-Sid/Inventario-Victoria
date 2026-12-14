import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { DomainError, type Asset, type AssetCorrection, type AssetDispatch, type AssetReturn, type AuditEntry, type CateringEvent, type Category, type CodeKind, type Compensation, type Dish, type Ingredient, type LogisticsMovement, type Movement, type OperationRecord, type Repo, type Store, type User } from "@victoria/domain";

type Doc = Record<string, unknown>;

function big(value: unknown): bigint {
  return BigInt(String(value ?? "0"));
}

function str(value: bigint): string {
  return value.toString();
}

function userToDoc(user: User): Doc {
  return { ...user };
}

function userFrom(id: string, data: Doc): User {
  return { ...(data as unknown as User), id };
}

function categoryFrom(id: string, data: Doc): Category {
  return { ...(data as unknown as Category), id };
}

function ingredientToDoc(item: Ingredient): Doc {
  return {
    ...item,
    onHand: str(item.onHand),
    reserved: str(item.reserved),
    minStock: str(item.minStock),
    unitCostMicro: str(item.unitCostMicro),
  };
}

function ingredientFrom(id: string, data: Doc): Ingredient {
  return {
    ...(data as unknown as Ingredient),
    id,
    onHand: big(data.onHand),
    reserved: big(data.reserved),
    minStock: big(data.minStock),
    unitCostMicro: big(data.unitCostMicro),
  };
}

function dishToDoc(dish: Dish): Doc {
  return {
    ...dish,
    referencePortions: str(dish.referencePortions),
    lines: dish.lines.map((line) => ({ ...line, quantity: str(line.quantity) })),
  };
}

function dishFrom(id: string, data: Doc): Dish {
  const lines = Array.isArray(data.lines) ? data.lines : [];
  return {
    ...(data as unknown as Dish),
    id,
    referencePortions: big(data.referencePortions),
    lines: lines.map((line) => {
      const row = line as Doc;
      return {
        ingredientId: String(row.ingredientId),
        quantity: big(row.quantity),
        unitCode: row.unitCode as Dish["lines"][number]["unitCode"],
      };
    }),
  };
}

function eventToDoc(event: CateringEvent): Doc {
  return {
    ...event,
    lines: event.lines.map((line) => ({ ...line, portions: str(line.portions) })),
    requirements: event.requirements.map((line) => ({
      ...line,
      required: str(line.required),
      reserved: str(line.reserved),
      unitCostSnapshotMicro: line.unitCostSnapshotMicro === null ? null : str(line.unitCostSnapshotMicro),
    })),
    consumption: event.consumption
      ? event.consumption.map((line) => ({
          ...line,
          planned: str(line.planned),
          actual: str(line.actual),
          unitCostAppliedMicro: str(line.unitCostAppliedMicro),
        }))
      : null,
  };
}

function eventFrom(id: string, data: Doc): CateringEvent {
  const lines = Array.isArray(data.lines) ? data.lines : [];
  const requirements = Array.isArray(data.requirements) ? data.requirements : [];
  const consumption = Array.isArray(data.consumption) ? data.consumption : null;
  return {
    ...(data as unknown as CateringEvent),
    id,
    lines: lines.map((line) => {
      const row = line as Doc;
      return {
        dishId: String(row.dishId),
        dishCode: String(row.dishCode),
        dishName: String(row.dishName),
        portions: big(row.portions),
      };
    }),
    requirements: requirements.map((line) => {
      const row = line as Doc;
      return {
        ingredientId: String(row.ingredientId),
        ingredientName: String(row.ingredientName),
        baseUnit: row.baseUnit as Ingredient["baseUnit"],
        required: big(row.required),
        reserved: big(row.reserved),
        unitCostSnapshotMicro: row.unitCostSnapshotMicro == null ? null : big(row.unitCostSnapshotMicro),
      };
    }),
    consumption: consumption
      ? consumption.map((line) => {
          const row = line as Doc;
          return {
            ingredientId: String(row.ingredientId),
            ingredientName: String(row.ingredientName),
            baseUnit: row.baseUnit as Ingredient["baseUnit"],
            planned: big(row.planned),
            actual: big(row.actual),
            justification: row.justification == null ? null : String(row.justification),
            unitCostAppliedMicro: big(row.unitCostAppliedMicro),
          };
        })
      : null,
  };
}

function movementToDoc(movement: Movement): Doc {
  return { ...movement, quantity: str(movement.quantity), unitCostMicro: str(movement.unitCostMicro) };
}

function movementFrom(id: string, data: Doc): Movement {
  return {
    ...(data as unknown as Movement),
    id,
    quantity: big(data.quantity),
    unitCostMicro: big(data.unitCostMicro),
  };
}

function assetToDoc(asset: Asset): Doc {
  return {
    ...asset,
    totalRegistered: str(asset.totalRegistered),
    reserved: str(asset.reserved),
    dispatchedOutstanding: str(asset.dispatchedOutstanding),
    inRepair: str(asset.inRepair),
    writtenOff: str(asset.writtenOff),
  };
}

function assetFrom(id: string, data: Doc): Asset {
  const units = Array.isArray(data.units) ? data.units : [];
  return {
    ...(data as unknown as Asset),
    id,
    totalRegistered: big(data.totalRegistered),
    reserved: big(data.reserved),
    dispatchedOutstanding: big(data.dispatchedOutstanding),
    inRepair: big(data.inRepair),
    writtenOff: big(data.writtenOff),
    units: units.map((unit) => {
      const row = unit as Doc;
      return {
        id: String(row.id),
        code: String(row.code),
        status: row.status as Asset["units"][number]["status"],
      };
    }),
  };
}

function dispatchLineFrom(line: Doc) {
  return {
    assetId: String(line.assetId),
    assetCode: String(line.assetCode),
    assetName: String(line.assetName),
    controlMode: line.controlMode as Asset["controlMode"],
    controlUnit: line.controlUnit as Asset["controlUnit"],
    quantity: big(line.quantity),
    unitIds: Array.isArray(line.unitIds) ? line.unitIds.map(String) : [],
    returnedGood: big(line.returnedGood),
    returnedDamaged: big(line.returnedDamaged),
    lost: big(line.lost),
  };
}

function dispatchToDoc(dispatch: AssetDispatch): Doc {
  return {
    ...dispatch,
    lines: dispatch.lines.map((line) => ({
      ...line,
      quantity: str(line.quantity),
      returnedGood: str(line.returnedGood),
      returnedDamaged: str(line.returnedDamaged),
      lost: str(line.lost),
    })),
  };
}

function dispatchFrom(id: string, data: Doc): AssetDispatch {
  const lines = Array.isArray(data.lines) ? data.lines : [];
  return {
    ...(data as unknown as AssetDispatch),
    id,
    lines: lines.map((line) => dispatchLineFrom(line as Doc)),
  };
}

function returnToDoc(record: AssetReturn): Doc {
  return {
    ...record,
    lines: record.lines.map((line) => ({
      ...line,
      returnedGood: str(line.returnedGood),
      returnedDamaged: str(line.returnedDamaged),
      lost: str(line.lost),
    })),
  };
}

function returnFrom(id: string, data: Doc): AssetReturn {
  const lines = Array.isArray(data.lines) ? data.lines : [];
  return {
    ...(data as unknown as AssetReturn),
    id,
    lines: lines.map((line) => {
      const row = line as Doc;
      return {
        assetId: String(row.assetId),
        assetName: String(row.assetName),
        returnedGood: big(row.returnedGood),
        returnedDamaged: big(row.returnedDamaged),
        lost: big(row.lost),
        lossReason: row.lossReason == null ? null : String(row.lossReason),
        lossResponsible: row.lossResponsible == null ? null : String(row.lossResponsible),
        damageNotes: row.damageNotes == null ? null : String(row.damageNotes),
        goodUnitIds: Array.isArray(row.goodUnitIds) ? row.goodUnitIds.map(String) : [],
        damagedUnitIds: Array.isArray(row.damagedUnitIds) ? row.damagedUnitIds.map(String) : [],
        lostUnitIds: Array.isArray(row.lostUnitIds) ? row.lostUnitIds.map(String) : [],
      };
    }),
  };
}

function correctionToDoc(record: AssetCorrection): Doc {
  return {
    ...record,
    goodDelta: str(record.goodDelta),
    damagedDelta: str(record.damagedDelta),
    lostDelta: str(record.lostDelta),
  };
}

function correctionFrom(id: string, data: Doc): AssetCorrection {
  return {
    ...(data as unknown as AssetCorrection),
    id,
    goodDelta: big(data.goodDelta),
    damagedDelta: big(data.damagedDelta),
    lostDelta: big(data.lostDelta),
  };
}

function logisticsToDoc(movement: LogisticsMovement): Doc {
  return { ...movement, quantity: str(movement.quantity) };
}

function logisticsFrom(id: string, data: Doc): LogisticsMovement {
  return {
    ...(data as unknown as LogisticsMovement),
    id,
    quantity: big(data.quantity),
  };
}

function persistable(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((item) => persistable(item));
  if (value && typeof value === "object") {
    const out: Doc = {};
    for (const [key, item] of Object.entries(value)) {
      if (item === undefined) continue;
      out[key] = persistable(item);
    }
    return out;
  }
  return value;
}

interface PendingWrite {
  data: Doc | null;
}

interface DocumentTxn {
  get(path: string): Promise<Doc | null>;
  list(collection: string): Promise<Array<{ id: string; data: Doc }>>;
  set(path: string, data: Doc): void;
  delete(path: string): void;
}

export class FirestoreConnectionError extends Error {
  readonly status = 503;
  readonly code = "FIRESTORE_UNAVAILABLE";
  readonly details = null;

  constructor(message: string) {
    super(message);
    this.name = "FirestoreConnectionError";
  }
}

export class PersistentDocumentDatabase {
  readonly docs = new Map<string, Doc>();
}

class BufferedTxn implements DocumentTxn {
  private readonly pending = new Map<string, PendingWrite>();

  constructor(private readonly readStored: (path: string) => Promise<Doc | null>, private readonly readCollection: (collection: string) => Promise<Array<{ id: string; data: Doc }>>) {}

  async get(path: string): Promise<Doc | null> {
    const pending = this.pending.get(path);
    if (pending) return pending.data ? structuredClone(pending.data) : null;
    return this.readStored(path);
  }

  async list(collection: string): Promise<Array<{ id: string; data: Doc }>> {
    const prefix = `${collection}/`;
    const merged = new Map<string, Doc>();
    for (const row of await this.readCollection(collection)) merged.set(row.id, structuredClone(row.data));
    for (const [path, pending] of this.pending) {
      if (!path.startsWith(prefix)) continue;
      const id = path.slice(prefix.length);
      if (!id || id.includes("/")) continue;
      if (pending.data === null) merged.delete(id);
      else merged.set(id, structuredClone(pending.data));
    }
    return [...merged.entries()].map(([id, data]) => ({ id, data }));
  }

  set(path: string, data: Doc): void {
    this.pending.set(path, { data: persistable(data) as Doc });
  }

  delete(path: string): void {
    this.pending.set(path, { data: null });
  }

  entries(): Array<[string, PendingWrite]> {
    return [...this.pending.entries()];
  }
}

class FirestoreRepo implements Repo {
  private readonly users = new Map<string, User>();
  private readonly emails = new Map<string, string>();
  private readonly categories = new Map<string, Category>();
  private readonly ingredients = new Map<string, Ingredient>();
  private readonly dishes = new Map<string, Dish>();
  private readonly events = new Map<string, CateringEvent>();
  private readonly assets = new Map<string, Asset>();
  private readonly dispatches = new Map<string, AssetDispatch>();
  private readonly assetReturns = new Map<string, AssetReturn>();
  private readonly assetCorrections = new Map<string, AssetCorrection>();
  private readonly logistics = new Map<string, LogisticsMovement>();
  private readonly movements = new Map<string, Movement>();
  private readonly operations = new Map<string, OperationRecord>();
  private readonly compensations = new Map<string, Compensation>();
  private readonly audits = new Map<string, AuditEntry>();
  private readonly codes = new Map<string, string | null>();
  private readonly missingEmails = new Set<string>();

  constructor(private readonly txn: DocumentTxn) {}

  private async read<T>(cache: Map<string, T>, path: string, id: string, map: (data: Doc) => T): Promise<T | null> {
    const cached = cache.get(id);
    if (cached) return cached;
    const data = await this.txn.get(path);
    if (!data) return null;
    const entity = map(data);
    cache.set(id, entity);
    return entity;
  }

  private async readAll<T>(collection: string, cache: Map<string, T>, map: (id: string, data: Doc) => T): Promise<T[]> {
    const rows = await this.txn.list(collection);
    const merged = new Map<string, T>();
    for (const row of rows) merged.set(row.id, map(row.id, row.data));
    for (const [id, value] of cache) merged.set(id, value);
    return [...merged.values()];
  }

  async getUser(id: string): Promise<User | null> {
    return this.read(this.users, `users/${id}`, id, (data) => userFrom(id, data));
  }

  async getUserByEmail(email: string): Promise<User | null> {
    const cached = this.emails.get(email);
    if (cached) return this.getUser(cached);
    if (this.missingEmails.has(email)) return null;
    const data = await this.txn.get(`userEmails/${email}`);
    if (!data) {
      this.missingEmails.add(email);
      return null;
    }
    const userId = String(data.userId ?? "");
    if (!userId) return null;
    this.emails.set(email, userId);
    return this.getUser(userId);
  }

  async listUsers(): Promise<User[]> {
    return this.readAll("users", this.users, userFrom);
  }

  async saveUser(user: User): Promise<void> {
    const previous = await this.getUser(user.id);
    const ownerId = this.emails.get(user.email);
    const ownerDoc = ownerId ? null : await this.txn.get(`userEmails/${user.email}`);
    const owner = ownerId || (ownerDoc ? String(ownerDoc.userId ?? "") : "");
    if (owner && owner !== user.id) {
      throw new DomainError("EMAIL_TAKEN", "Ya existe un usuario con ese correo.", 409);
    }
    if (previous && previous.email !== user.email) {
      this.emails.delete(previous.email);
      this.missingEmails.add(previous.email);
      this.txn.delete(`userEmails/${previous.email}`);
    }
    this.users.set(user.id, user);
    this.emails.set(user.email, user.id);
    this.missingEmails.delete(user.email);
    this.txn.set(`users/${user.id}`, userToDoc(user));
    this.txn.set(`userEmails/${user.email}`, { userId: user.id });
  }

  async getCategory(id: string): Promise<Category | null> {
    return this.read(this.categories, `categories/${id}`, id, (data) => categoryFrom(id, data));
  }

  async listCategories(): Promise<Category[]> {
    return this.readAll("categories", this.categories, categoryFrom);
  }

  async saveCategory(category: Category): Promise<void> {
    this.categories.set(category.id, category);
    this.txn.set(`categories/${category.id}`, { ...category });
  }

  async getIngredient(id: string): Promise<Ingredient | null> {
    return this.read(this.ingredients, `ingredients/${id}`, id, (data) => ingredientFrom(id, data));
  }

  async listIngredients(): Promise<Ingredient[]> {
    return this.readAll("ingredients", this.ingredients, ingredientFrom);
  }

  async saveIngredient(ingredient: Ingredient): Promise<void> {
    this.ingredients.set(ingredient.id, ingredient);
    this.txn.set(`ingredients/${ingredient.id}`, ingredientToDoc(ingredient));
  }

  async getDish(id: string): Promise<Dish | null> {
    return this.read(this.dishes, `dishes/${id}`, id, (data) => dishFrom(id, data));
  }

  async listDishes(): Promise<Dish[]> {
    return this.readAll("dishes", this.dishes, dishFrom);
  }

  async saveDish(dish: Dish): Promise<void> {
    this.dishes.set(dish.id, dish);
    this.txn.set(`dishes/${dish.id}`, dishToDoc(dish));
  }

  async getEvent(id: string): Promise<CateringEvent | null> {
    return this.read(this.events, `events/${id}`, id, (data) => eventFrom(id, data));
  }

  async listEvents(): Promise<CateringEvent[]> {
    return this.readAll("events", this.events, eventFrom);
  }

  async saveEvent(event: CateringEvent): Promise<void> {
    this.events.set(event.id, event);
    this.txn.set(`events/${event.id}`, eventToDoc(event));
  }

  async getAsset(id: string): Promise<Asset | null> {
    return this.read(this.assets, `assets/${id}`, id, (data) => assetFrom(id, data));
  }

  async listAssets(): Promise<Asset[]> {
    return this.readAll("assets", this.assets, assetFrom);
  }

  async saveAsset(asset: Asset): Promise<void> {
    this.assets.set(asset.id, asset);
    this.txn.set(`assets/${asset.id}`, assetToDoc(asset));
  }

  async getDispatch(id: string): Promise<AssetDispatch | null> {
    return this.read(this.dispatches, `dispatches/${id}`, id, (data) => dispatchFrom(id, data));
  }

  async listDispatches(): Promise<AssetDispatch[]> {
    return this.readAll("dispatches", this.dispatches, dispatchFrom);
  }

  async saveDispatch(dispatch: AssetDispatch): Promise<void> {
    this.dispatches.set(dispatch.id, dispatch);
    this.txn.set(`dispatches/${dispatch.id}`, dispatchToDoc(dispatch));
  }

  async addAssetReturn(record: AssetReturn): Promise<void> {
    await this.appendOnly(this.assetReturns, "assetReturns", record.id, record, returnToDoc(record), "RETURN_EXISTS", "Esa devolución ya fue registrada.");
  }

  async listAssetReturns(): Promise<AssetReturn[]> {
    return this.readAll("assetReturns", this.assetReturns, returnFrom);
  }

  async addAssetCorrection(record: AssetCorrection): Promise<void> {
    await this.appendOnly(
      this.assetCorrections,
      "assetCorrections",
      record.id,
      record,
      correctionToDoc(record),
      "CORRECTION_EXISTS",
      "Esa corrección ya fue registrada.",
    );
  }

  async listAssetCorrections(): Promise<AssetCorrection[]> {
    return this.readAll("assetCorrections", this.assetCorrections, correctionFrom);
  }

  async addLogisticsMovement(movement: LogisticsMovement): Promise<void> {
    await this.appendOnly(
      this.logistics,
      "logisticsMovements",
      movement.id,
      movement,
      logisticsToDoc(movement),
      "MOVEMENT_EXISTS",
      "El movimiento logístico ya existe.",
    );
  }

  async listLogisticsMovements(): Promise<LogisticsMovement[]> {
    return this.readAll("logisticsMovements", this.logistics, logisticsFrom);
  }

  private async appendOnly<T>(
    cache: Map<string, T>,
    collection: string,
    id: string,
    value: T,
    data: Doc,
    code: string,
    message: string,
  ): Promise<void> {
    if (cache.has(id)) throw new DomainError(code, message, 409);
    const existing = await this.txn.get(`${collection}/${id}`);
    if (existing) throw new DomainError(code, message, 409);
    cache.set(id, value);
    this.txn.set(`${collection}/${id}`, data);
  }

  async getMovement(id: string): Promise<Movement | null> {
    return this.read(this.movements, `movements/${id}`, id, (data) => movementFrom(id, data));
  }

  async listMovements(): Promise<Movement[]> {
    return this.readAll("movements", this.movements, movementFrom);
  }

  async addMovement(movement: Movement): Promise<void> {
    if (this.movements.has(movement.id)) {
      throw new DomainError("MOVEMENT_EXISTS", "El movimiento ya existe.", 409);
    }
    const existing = await this.txn.get(`movements/${movement.id}`);
    if (existing) throw new DomainError("MOVEMENT_EXISTS", "El movimiento ya existe.", 409);
    this.movements.set(movement.id, movement);
    this.txn.set(`movements/${movement.id}`, movementToDoc(movement));
  }

  async getOperation(id: string): Promise<OperationRecord | null> {
    return this.read(this.operations, `operations/${id}`, id, (data) => ({
      ...(data as unknown as OperationRecord),
      id,
    }));
  }

  async saveOperation(operation: OperationRecord): Promise<void> {
    const existing = await this.getOperation(operation.id);
    if (existing) throw new DomainError("OPERATION_EXISTS", "La operación ya fue registrada.", 409);
    this.operations.set(operation.id, operation);
    this.txn.set(`operations/${operation.id}`, { ...operation });
  }

  async getCompensation(movementId: string): Promise<Compensation | null> {
    return this.read(
      this.compensations,
      `compensations/${movementId}`,
      movementId,
      (data) => ({ ...(data as unknown as Compensation), movementId }),
    );
  }

  async saveCompensation(compensation: Compensation): Promise<void> {
    const existing = await this.getCompensation(compensation.movementId);
    if (existing) throw new DomainError("ALREADY_COMPENSATED", "Ese movimiento ya fue compensado.", 409);
    this.compensations.set(compensation.movementId, compensation);
    this.txn.set(`compensations/${compensation.movementId}`, { ...compensation });
  }

  async addAudit(entry: AuditEntry): Promise<void> {
    this.audits.set(entry.id, entry);
    this.txn.set(`audit/${entry.id}`, { ...entry });
  }

  async listAudit(): Promise<AuditEntry[]> {
    const rows = await this.txn.list("audit");
    const merged = new Map<string, AuditEntry>();
    for (const row of rows) merged.set(row.id, { ...(row.data as unknown as AuditEntry), id: row.id });
    for (const [id, entry] of this.audits) merged.set(id, entry);
    return [...merged.values()];
  }

  private codePath(kind: CodeKind, code: string): string {
    return `codes/${kind}__${code}`;
  }

  async findCodeOwner(kind: CodeKind, code: string): Promise<string | null> {
    const path = this.codePath(kind, code);
    if (this.codes.has(path)) return this.codes.get(path) ?? null;
    const data = await this.txn.get(path);
    if (!data) {
      this.codes.set(path, null);
      return null;
    }
    const owner = String(data.ownerId ?? "");
    this.codes.set(path, owner || null);
    return owner || null;
  }

  async claimCode(kind: CodeKind, code: string, ownerId: string): Promise<void> {
    const path = this.codePath(kind, code);
    const owner = await this.findCodeOwner(kind, code);
    if (owner && owner !== ownerId) {
      throw new DomainError("CODE_TAKEN", `El código ${code} ya está en uso.`, 409);
    }
    this.codes.set(path, ownerId);
    this.txn.set(path, { ownerId, kind, code });
  }

  async releaseCode(kind: CodeKind, code: string, ownerId: string): Promise<void> {
    const path = this.codePath(kind, code);
    const owner = await this.findCodeOwner(kind, code);
    if (!owner) return;
    if (owner !== ownerId) {
      throw new DomainError("CODE_TAKEN", "No puedes liberar un código de otro registro.", 409);
    }
    this.codes.set(path, null);
    this.txn.delete(path);
  }
}

function isConnectionFailure(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /UNAVAILABLE|UNAUTHENTICATED|PERMISSION_DENIED|DEADLINE|ECONN|ENOTFOUND|credential|private key|DECODER|Could not load the default credentials|14 UNAVAILABLE|7 PERMISSION_DENIED/i.test(message);
}

class FirestoreStore implements Store {
  readonly kind = "firestore" as const;

  constructor(private readonly db: Firestore) {}

  async probeConnection(): Promise<void> {
    await this.db.collection("users").limit(1).select().get();
  }

  runTransaction<T>(work: (repo: Repo) => Promise<T>): Promise<T> {
    const run = this.db.runTransaction(async (tx) => {
      const txn = new BufferedTxn(
        async (path) => {
          const snap = await tx.get(this.db.doc(path));
          return snap.exists ? (snap.data() as Doc) : null;
        },
        async (collection) => {
          const snap = await tx.get(this.db.collection(collection));
          return snap.docs.map((doc) => ({ id: doc.id, data: doc.data() as Doc }));
        },
      );
      const repo = new FirestoreRepo(txn);
      const result = await work(repo);
      for (const [path, pending] of txn.entries()) {
        const ref = this.db.doc(path);
        if (pending.data === null) tx.delete(ref);
        else tx.set(ref, pending.data);
      }
      return result;
    });
    return run.catch((error: unknown) => {
      if (error instanceof DomainError || error instanceof FirestoreConnectionError) throw error;
      if (isConnectionFailure(error)) {
        const detail = error instanceof Error ? error.message : "error desconocido";
        throw new FirestoreConnectionError(
          `No se pudo completar la operación en Firestore. La transacción no se confirmó. ${detail}`,
        );
      }
      throw error;
    });
  }
}

class PersistentDocumentStore implements Store {
  readonly kind = "firestore" as const;
  private tail: Promise<void> = Promise.resolve();

  constructor(private readonly database: PersistentDocumentDatabase) {}

  async probeConnection(): Promise<void> {
    await this.runTransaction(async (repo) => {
      await repo.listUsers();
    });
  }

  runTransaction<T>(work: (repo: Repo) => Promise<T>): Promise<T> {
    const run = this.tail.then(async () => {
      const txn = new BufferedTxn(
        async (path) => {
          const stored = this.database.docs.get(path);
          return stored ? structuredClone(stored) : null;
        },
        async (collection) => {
          const prefix = `${collection}/`;
          const rows: Array<{ id: string; data: Doc }> = [];
          for (const [path, data] of this.database.docs) {
            if (!path.startsWith(prefix)) continue;
            const id = path.slice(prefix.length);
            if (!id || id.includes("/")) continue;
            rows.push({ id, data: structuredClone(data) });
          }
          return rows;
        },
      );
      const repo = new FirestoreRepo(txn);
      const result = await work(repo);
      for (const [path, pending] of txn.entries()) {
        if (pending.data === null) this.database.docs.delete(path);
        else this.database.docs.set(path, structuredClone(pending.data));
      }
      return result;
    });
    this.tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}

export function createPersistentDocumentStore(database: PersistentDocumentDatabase): Store {
  return new PersistentDocumentStore(database);
}

function connectionDetail(error: unknown): string {
  const detail = error instanceof Error ? error.message : "error desconocido";
  return detail.replace(/-----BEGIN [A-Z ]*-----[\s\S]*?-----END [A-Z ]*-----/g, "[credencial omitida]");
}

export async function probeFirestore(store: Store): Promise<void> {
  const candidate = store as Store & { probeConnection?: () => Promise<void> };
  try {
    if (typeof candidate.probeConnection !== "function") {
      throw new Error("El almacén no admite una comprobación de solo lectura.");
    }
    await candidate.probeConnection();
  } catch (error) {
    if (error instanceof DomainError) return;
    if (error instanceof FirestoreConnectionError) throw error;
    throw new FirestoreConnectionError(
      `No se pudo leer Firestore. Revisa el proyecto, la cuenta de servicio y que la base exista. No se escribió ningún documento. ${connectionDetail(error)}`,
    );
  }
}

export function createFirestoreStore(config: {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}): Store {
  try {
    const privateKey = config.privateKey.replace(/\\n/g, "\n");
    const app =
      getApps()[0] ??
      initializeApp({
        credential: cert({
          projectId: config.projectId,
          clientEmail: config.clientEmail,
          privateKey,
        }),
      });
    return new FirestoreStore(getFirestore(app));
  } catch (error) {
    const detail = error instanceof Error ? error.message : "error desconocido";
    throw new FirestoreConnectionError(
      `No se pudo iniciar Firebase Admin. Revisa FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL y FIREBASE_PRIVATE_KEY. No se abrió ninguna conexión. ${detail}`,
    );
  }
}
