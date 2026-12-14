import { DomainError } from "./errors.js";
import type { Repo, Store } from "./repo.js";
import type {
  Asset,
  AssetCorrection,
  AssetDispatch,
  AssetReturn,
  AuditEntry,
  CateringEvent,
  Category,
  CodeKind,
  Compensation,
  Dish,
  Ingredient,
  LogisticsMovement,
  Movement,
  OperationRecord,
  User,
} from "./types.js";

interface DatabaseState {
  users: Map<string, User>;
  emails: Map<string, string>;
  categories: Map<string, Category>;
  ingredients: Map<string, Ingredient>;
  dishes: Map<string, Dish>;
  events: Map<string, CateringEvent>;
  assets: Map<string, Asset>;
  dispatches: Map<string, AssetDispatch>;
  assetReturns: Map<string, AssetReturn>;
  assetCorrections: Map<string, AssetCorrection>;
  logistics: Map<string, LogisticsMovement>;
  movements: Map<string, Movement>;
  operations: Map<string, OperationRecord>;
  compensations: Map<string, Compensation>;
  audit: AuditEntry[];
  codes: Map<string, string>;
}

function emptyState(): DatabaseState {
  return {
    users: new Map(),
    emails: new Map(),
    categories: new Map(),
    ingredients: new Map(),
    dishes: new Map(),
    events: new Map(),
    assets: new Map(),
    dispatches: new Map(),
    assetReturns: new Map(),
    assetCorrections: new Map(),
    logistics: new Map(),
    movements: new Map(),
    operations: new Map(),
    compensations: new Map(),
    audit: [],
    codes: new Map(),
  };
}

class MemoryRepo implements Repo {
  constructor(private readonly state: DatabaseState) {}

  async getUser(id: string): Promise<User | null> {
    return this.state.users.get(id) ?? null;
  }

  async getUserByEmail(email: string): Promise<User | null> {
    const id = this.state.emails.get(email);
    return id ? (this.state.users.get(id) ?? null) : null;
  }

  async listUsers(): Promise<User[]> {
    return [...this.state.users.values()];
  }

  async saveUser(user: User): Promise<void> {
    const previous = this.state.users.get(user.id);
    if (previous && previous.email !== user.email) {
      this.state.emails.delete(previous.email);
    }
    const owner = this.state.emails.get(user.email);
    if (owner && owner !== user.id) {
      throw new DomainError("EMAIL_TAKEN", "Ya existe un usuario con ese correo.", 409);
    }
    this.state.users.set(user.id, user);
    this.state.emails.set(user.email, user.id);
  }

  async getCategory(id: string): Promise<Category | null> {
    return this.state.categories.get(id) ?? null;
  }

  async listCategories(): Promise<Category[]> {
    return [...this.state.categories.values()];
  }

  async saveCategory(category: Category): Promise<void> {
    this.state.categories.set(category.id, category);
  }

  async getIngredient(id: string): Promise<Ingredient | null> {
    return this.state.ingredients.get(id) ?? null;
  }

  async listIngredients(): Promise<Ingredient[]> {
    return [...this.state.ingredients.values()];
  }

  async saveIngredient(ingredient: Ingredient): Promise<void> {
    this.state.ingredients.set(ingredient.id, ingredient);
  }

  async getDish(id: string): Promise<Dish | null> {
    return this.state.dishes.get(id) ?? null;
  }

  async listDishes(): Promise<Dish[]> {
    return [...this.state.dishes.values()];
  }

  async saveDish(dish: Dish): Promise<void> {
    this.state.dishes.set(dish.id, dish);
  }

  async getEvent(id: string): Promise<CateringEvent | null> {
    return this.state.events.get(id) ?? null;
  }

  async listEvents(): Promise<CateringEvent[]> {
    return [...this.state.events.values()];
  }

  async saveEvent(event: CateringEvent): Promise<void> {
    this.state.events.set(event.id, event);
  }

  async getAsset(id: string): Promise<Asset | null> {
    return this.state.assets.get(id) ?? null;
  }

  async listAssets(): Promise<Asset[]> {
    return [...this.state.assets.values()];
  }

  async saveAsset(asset: Asset): Promise<void> {
    this.state.assets.set(asset.id, asset);
  }

  async getDispatch(id: string): Promise<AssetDispatch | null> {
    return this.state.dispatches.get(id) ?? null;
  }

  async listDispatches(): Promise<AssetDispatch[]> {
    return [...this.state.dispatches.values()];
  }

  async saveDispatch(dispatch: AssetDispatch): Promise<void> {
    this.state.dispatches.set(dispatch.id, dispatch);
  }

  async addAssetReturn(record: AssetReturn): Promise<void> {
    if (this.state.assetReturns.has(record.id)) {
      throw new DomainError("RETURN_EXISTS", "Esa devolución ya fue registrada.", 409);
    }
    this.state.assetReturns.set(record.id, record);
  }

  async listAssetReturns(): Promise<AssetReturn[]> {
    return [...this.state.assetReturns.values()];
  }

  async addAssetCorrection(record: AssetCorrection): Promise<void> {
    if (this.state.assetCorrections.has(record.id)) {
      throw new DomainError("CORRECTION_EXISTS", "Esa corrección ya fue registrada.", 409);
    }
    this.state.assetCorrections.set(record.id, record);
  }

  async listAssetCorrections(): Promise<AssetCorrection[]> {
    return [...this.state.assetCorrections.values()];
  }

  async addLogisticsMovement(movement: LogisticsMovement): Promise<void> {
    if (this.state.logistics.has(movement.id)) {
      throw new DomainError("MOVEMENT_EXISTS", "El movimiento logístico ya existe.", 409);
    }
    this.state.logistics.set(movement.id, movement);
  }

  async listLogisticsMovements(): Promise<LogisticsMovement[]> {
    return [...this.state.logistics.values()];
  }

  async getMovement(id: string): Promise<Movement | null> {
    return this.state.movements.get(id) ?? null;
  }

  async listMovements(): Promise<Movement[]> {
    return [...this.state.movements.values()];
  }

  async addMovement(movement: Movement): Promise<void> {
    if (this.state.movements.has(movement.id)) {
      throw new DomainError("MOVEMENT_EXISTS", "El movimiento ya existe.", 409);
    }
    this.state.movements.set(movement.id, movement);
  }

  async getOperation(id: string): Promise<OperationRecord | null> {
    return this.state.operations.get(id) ?? null;
  }

  async saveOperation(operation: OperationRecord): Promise<void> {
    if (this.state.operations.has(operation.id)) {
      throw new DomainError("OPERATION_EXISTS", "La operación ya fue registrada.", 409);
    }
    this.state.operations.set(operation.id, operation);
  }

  async getCompensation(movementId: string): Promise<Compensation | null> {
    return this.state.compensations.get(movementId) ?? null;
  }

  async saveCompensation(compensation: Compensation): Promise<void> {
    if (this.state.compensations.has(compensation.movementId)) {
      throw new DomainError("ALREADY_COMPENSATED", "Ese movimiento ya fue compensado.", 409);
    }
    this.state.compensations.set(compensation.movementId, compensation);
  }

  async addAudit(entry: AuditEntry): Promise<void> {
    this.state.audit.push(entry);
  }

  async listAudit(): Promise<AuditEntry[]> {
    return [...this.state.audit];
  }

  async findCodeOwner(kind: CodeKind, code: string): Promise<string | null> {
    return this.state.codes.get(`${kind}:${code}`) ?? null;
  }

  async claimCode(kind: CodeKind, code: string, ownerId: string): Promise<void> {
    const key = `${kind}:${code}`;
    const owner = this.state.codes.get(key);
    if (owner && owner !== ownerId) {
      throw new DomainError("CODE_TAKEN", `El código ${code} ya está en uso.`, 409);
    }
    this.state.codes.set(key, ownerId);
  }

  async releaseCode(kind: CodeKind, code: string, ownerId: string): Promise<void> {
    const key = `${kind}:${code}`;
    const owner = this.state.codes.get(key);
    if (!owner) return;
    if (owner !== ownerId) {
      throw new DomainError("CODE_TAKEN", "No puedes liberar un código de otro registro.", 409);
    }
    this.state.codes.delete(key);
  }
}

function cloneMap<T>(source: Map<string, T>): Map<string, T> {
  return new Map(structuredClone([...source.entries()]) as Array<[string, T]>);
}

export class MemoryStore implements Store {
  readonly kind = "memory" as const;
  private state: DatabaseState = emptyState();
  private tail: Promise<void> = Promise.resolve();

  async runTransaction<T>(work: (repo: Repo) => Promise<T>): Promise<T> {
    const run = this.tail.then(async () => {
      const snapshot: DatabaseState = {
        users: cloneMap(this.state.users),
        emails: cloneMap(this.state.emails),
        categories: cloneMap(this.state.categories),
        ingredients: cloneMap(this.state.ingredients),
        dishes: cloneMap(this.state.dishes),
        events: cloneMap(this.state.events),
        assets: cloneMap(this.state.assets),
        dispatches: cloneMap(this.state.dispatches),
        assetReturns: cloneMap(this.state.assetReturns),
        assetCorrections: cloneMap(this.state.assetCorrections),
        logistics: cloneMap(this.state.logistics),
        movements: cloneMap(this.state.movements),
        operations: cloneMap(this.state.operations),
        compensations: cloneMap(this.state.compensations),
        codes: cloneMap(this.state.codes),
        audit: structuredClone(this.state.audit),
      };
      const repo = new MemoryRepo(snapshot);
      const result = await work(repo);
      this.state = snapshot;
      return result;
    });
    this.tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}
