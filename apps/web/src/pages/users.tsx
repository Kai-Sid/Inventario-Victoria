import { useEffect, useState, type FormEvent } from "react";
import { Alert, Button, Field, Input, Select, Spinner } from "../components/ui";
import { api, errorText, operationId } from "../lib/api";
import { ROLE_LABEL, type SessionUser } from "../lib/auth";

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: SessionUser["role"];
  active: boolean;
}

export function UsersPage() {
  const [users, setUsers] = useState<UserRow[] | null>(null);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<SessionUser["role"]>("cocina");

  async function load() {
    const result = await api<{ data: UserRow[] }>("/api/users");
    setUsers(result.data);
  }

  useEffect(() => {
    load().catch((caught) => setError(errorText(caught)));
  }, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await api("/api/users", {
        method: "POST",
        body: JSON.stringify({ operationId: operationId(), name, email, password, role }),
      });
      setName("");
      setEmail("");
      setPassword("");
      await load();
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  async function toggle(user: UserRow) {
    if (user.active && !window.confirm(`¿Desactivar a ${user.name}?`)) return;
    try {
      await api(`/api/users/${user.id}`, {
        method: "PATCH",
        body: JSON.stringify({ operationId: operationId(), active: !user.active }),
      });
      await load();
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-4xl">Usuarios</h1>
        <p className="text-sm text-muted">Los permisos se aplican en el servidor, no solo en esta pantalla.</p>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      <form className="panel grid gap-3 p-5 md:grid-cols-4 md:items-end" onSubmit={create}>
        <Field label="Nombre"><Input value={name} onChange={(event) => setName(event.target.value)} required /></Field>
        <Field label="Correo"><Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></Field>
        <Field label="Contraseña"><Input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} /></Field>
        <Field label="Rol">
          <Select value={role} onChange={(event) => setRole(event.target.value as SessionUser["role"])}>
            {Object.entries(ROLE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </Field>
        <Button className="md:col-span-4 md:justify-self-end" type="submit">Crear usuario</Button>
      </form>
      {!users ? <Spinner /> : (
        <div className="panel overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Nombre</th>
                <th className="px-4 py-3 font-medium">Correo</th>
                <th className="px-4 py-3 font-medium">Rol</th>
                <th className="px-4 py-3 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id} className="border-t border-line">
                  <td className="px-4 py-3">{user.name}</td>
                  <td className="px-4 py-3">{user.email}</td>
                  <td className="px-4 py-3">{ROLE_LABEL[user.role]}{user.active ? "" : " · inactivo"}</td>
                  <td className="px-4 py-3"><Button variant="ghost" onClick={() => void toggle(user)}>{user.active ? "Desactivar" : "Activar"}</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
