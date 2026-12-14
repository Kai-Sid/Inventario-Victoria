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

export interface Repo {
  getUser(id: string): Promise<User | null>;
  getUserByEmail(email: string): Promise<User | null>;
  listUsers(): Promise<User[]>;
  saveUser(user: User): Promise<void>;

  getCategory(id: string): Promise<Category | null>;
  listCategories(): Promise<Category[]>;
  saveCategory(category: Category): Promise<void>;

  getIngredient(id: string): Promise<Ingredient | null>;
  listIngredients(): Promise<Ingredient[]>;
  saveIngredient(ingredient: Ingredient): Promise<void>;

  getDish(id: string): Promise<Dish | null>;
  listDishes(): Promise<Dish[]>;
  saveDish(dish: Dish): Promise<void>;

  getEvent(id: string): Promise<CateringEvent | null>;
  listEvents(): Promise<CateringEvent[]>;
  saveEvent(event: CateringEvent): Promise<void>;

  getAsset(id: string): Promise<Asset | null>;
  listAssets(): Promise<Asset[]>;
  saveAsset(asset: Asset): Promise<void>;

  getDispatch(id: string): Promise<AssetDispatch | null>;
  listDispatches(): Promise<AssetDispatch[]>;
  saveDispatch(dispatch: AssetDispatch): Promise<void>;

  addAssetReturn(record: AssetReturn): Promise<void>;
  listAssetReturns(): Promise<AssetReturn[]>;

  addAssetCorrection(record: AssetCorrection): Promise<void>;
  listAssetCorrections(): Promise<AssetCorrection[]>;

  addLogisticsMovement(movement: LogisticsMovement): Promise<void>;
  listLogisticsMovements(): Promise<LogisticsMovement[]>;

  getMovement(id: string): Promise<Movement | null>;
  listMovements(): Promise<Movement[]>;
  addMovement(movement: Movement): Promise<void>;

  getOperation(id: string): Promise<OperationRecord | null>;
  saveOperation(operation: OperationRecord): Promise<void>;

  getCompensation(movementId: string): Promise<Compensation | null>;
  saveCompensation(compensation: Compensation): Promise<void>;

  addAudit(entry: AuditEntry): Promise<void>;
  listAudit(): Promise<AuditEntry[]>;

  findCodeOwner(kind: CodeKind, code: string): Promise<string | null>;
  claimCode(kind: CodeKind, code: string, ownerId: string): Promise<void>;
  releaseCode(kind: CodeKind, code: string, ownerId: string): Promise<void>;
}

export interface Store {
  kind: "memory" | "firestore";
  runTransaction<T>(work: (repo: Repo) => Promise<T>): Promise<T>;
}
