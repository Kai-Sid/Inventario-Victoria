import { useState, type FormEvent } from "react";
import { Alert, Button, Field, Input } from "../components/ui";
import { errorText } from "../lib/api";
import { useAuth } from "../lib/auth";

export function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await login(email, password);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="min-h-screen bg-paper lg:grid lg:grid-cols-2">
      <section className="relative flex min-h-[46vh] flex-col justify-between overflow-hidden bg-ink px-8 py-10 text-white lg:min-h-screen lg:px-12 lg:py-14">
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold to-transparent" />
          <div className="absolute -right-20 top-16 h-64 w-64 rounded-full border border-gold/20" />
          <div className="absolute -right-4 top-28 h-36 w-36 rounded-full border border-gold/15" />
          <svg className="absolute bottom-8 right-8 h-36 w-36 text-gold/30" viewBox="0 0 120 120" fill="none" stroke="currentColor" strokeWidth="1.2">
            <circle cx="58" cy="68" r="28" />
            <circle cx="58" cy="68" r="14" />
            <path d="M96 28c6 10 6 22 0 32" />
            <path d="M102 24c8 12 8 28 0 42" />
            <path d="M22 96h72" />
          </svg>
        </div>
        <img
          src="/logo-victoria.png"
          alt="Victoria Catering & Eventos"
          width={500}
          height={499}
          decoding="async"
          className="relative h-auto w-36 max-w-full object-contain sm:w-48 lg:w-56"
        />
        <div className="relative max-w-lg">
          <h1 className="font-serif text-5xl leading-none sm:text-6xl">Victoria Inventario</h1>
          <div className="mt-5 h-px w-16 bg-gold" />
          <p className="mt-5 max-w-md text-sm leading-relaxed text-white/70">
            Control de insumos, recetas y consumo por evento. El stock solo cambia con un movimiento registrado.
          </p>
        </div>
        <p className="relative text-xs uppercase tracking-[0.22em] text-white/40">Uso interno</p>
      </section>
      <section className="flex items-center px-5 py-12 sm:px-8">
        <form className="panel mx-auto w-full max-w-md space-y-5 p-6 sm:p-8" onSubmit={submit}>
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-gold">Acceso</p>
            <h2 className="mt-2 font-serif text-4xl leading-none text-ink">Ingresar</h2>
            <p className="mt-2 text-sm text-muted">Usa el usuario definido en el entorno del servidor.</p>
          </div>
          {error ? <Alert>{error}</Alert> : null}
          <Field label="Correo">
            <Input autoComplete="username" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </Field>
          <Field label="Contraseña">
            <Input
              autoComplete="current-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </Field>
          <Button className="w-full" disabled={pending} type="submit">
            {pending ? "Verificando…" : "Entrar"}
          </Button>
        </form>
      </section>
    </div>
  );
}
