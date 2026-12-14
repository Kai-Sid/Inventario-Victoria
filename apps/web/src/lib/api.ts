const base = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly details: unknown,
  ) {
    super(message);
  }
}

export function operationId(): string {
  return crypto.randomUUID();
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const token = sessionStorage.getItem("victoria.token");
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${base}${path}`, { ...init, headers });
  const body = (await response.json().catch(() => ({}))) as {
    error?: { message?: string; code?: string; details?: unknown };
  };
  if (response.status === 401 && !path.endsWith("/auth/login")) {
    sessionStorage.removeItem("victoria.token");
    if (!window.location.pathname.startsWith("/login")) window.location.assign("/login");
  }
  if (!response.ok) {
    throw new ApiError(
      body.error?.message ?? "No se pudo completar la operación.",
      body.error?.code ?? "ERROR",
      body.error?.details ?? null,
    );
  }
  return body as T;
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Ocurrió un error inesperado.";
}

export interface Page<T> {
  data: T[];
  page: number;
  pageSize: number;
  total: number;
  pages: number;
}

export async function fetchAll<T>(path: string): Promise<T[]> {
  const first = await api<Page<T>>(`${path}${path.includes("?") ? "&" : "?"}page=1&pageSize=50`);
  const items = [...first.data];
  for (let page = 2; page <= first.pages; page += 1) {
    const next = await api<Page<T>>(`${path}${path.includes("?") ? "&" : "?"}page=${page}&pageSize=50`);
    items.push(...next.data);
  }
  return items;
}
