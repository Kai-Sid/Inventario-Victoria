import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "./api";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: "admin" | "almacen" | "cocina" | "consulta";
}

interface AuthState {
  user: SessionUser | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const token = sessionStorage.getItem("victoria.token");
    if (!token) {
      setReady(true);
      return;
    }
    api<{ data: SessionUser }>("/api/auth/me")
      .then((result) => setUser(result.data))
      .catch(() => sessionStorage.removeItem("victoria.token"))
      .finally(() => setReady(true));
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      user,
      ready,
      async login(email, password) {
        const result = await api<{ data: { token: string; user: SessionUser } }>("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        sessionStorage.setItem("victoria.token", result.data.token);
        setUser(result.data.user);
      },
      logout() {
        sessionStorage.removeItem("victoria.token");
        setUser(null);
      },
    }),
    [ready, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error("AuthProvider no está montado.");
  return value;
}

export const ROLE_LABEL: Record<SessionUser["role"], string> = {
  admin: "Administración",
  almacen: "Almacén",
  cocina: "Cocina",
  consulta: "Consulta",
};
