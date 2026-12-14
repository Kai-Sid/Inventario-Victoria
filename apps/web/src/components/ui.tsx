import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" | "gold" }) {
  const styles = {
    primary: "border border-gold/50 bg-ink text-white shadow-[inset_0_-2px_0_0_rgba(196,154,58,0.9)] hover:bg-inksoft",
    gold: "bg-gold text-ink hover:bg-[#a8832c]",
    ghost: "border border-line bg-card text-ink hover:border-gold/50 hover:bg-paper",
    danger: "bg-danger text-white hover:bg-[#742f2f]",
  }[variant];
  return (
    <button
      className={`inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-medium tracking-wide transition disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
      {...props}
    />
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block font-medium text-ink">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

const control = "w-full rounded-xl border border-line bg-card px-3 py-2.5 text-sm text-copy shadow-sm placeholder:text-muted/70";

export function Input({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${control} ${className}`} {...props} />;
}

export function Select({ className = "", ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`${control} ${className}`} {...props} />;
}

export function Textarea({ className = "", ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${control} min-h-24 ${className}`} {...props} />;
}

export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/55 p-3 sm:items-center" role="dialog">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-auto rounded-2xl border border-line bg-card p-5 shadow-card sm:p-6">
        <div className="mb-5 flex items-start justify-between gap-4 border-b border-line pb-4">
          <h2 className="font-serif text-3xl leading-none text-ink">{title}</h2>
          <button className="rounded-xl border border-line px-3 py-1.5 text-sm text-muted hover:border-gold/50 hover:text-ink" onClick={onClose} type="button">
            Cerrar
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "gold" | "danger" | "ok" }) {
  const styles = {
    neutral: "bg-paper text-copy",
    gold: "bg-[#f6ebcb] text-[#6b5420]",
    danger: "bg-[#f8ecec] text-danger",
    ok: "bg-[#e7f3ec] text-ok",
  }[tone];
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium tracking-wide ${styles}`}>{children}</span>;
}

export function movementTone(label: string): "ok" | "danger" | "gold" | "neutral" {
  const value = label.toLowerCase();
  if (value.includes("ajuste") || value.includes("reserva") || value.includes("liberación") || value.includes("compensación")) return "gold";
  if (value.includes("entrada") || value.includes("compra")) return "ok";
  if (value.includes("salida") || value.includes("consumo") || value.includes("merma")) return "danger";
  return "neutral";
}

export function MovementMark({ label }: { label: string }) {
  return <Badge tone={movementTone(label)}>{label}</Badge>;
}

export function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-card px-6 py-14 text-center">
      <span className="mx-auto mb-4 grid h-11 w-11 place-items-center rounded-full border border-gold/40 font-serif text-xl text-gold">V</span>
      <h3 className="font-serif text-3xl text-ink">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">{text}</p>
    </div>
  );
}

export function Spinner() {
  return (
    <p className="flex items-center justify-center gap-3 py-16 text-sm text-muted" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-gold" />
      Cargando…
    </p>
  );
}

export function Alert({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-[#e7cfcf] bg-[#fbf6f6] px-3 py-2.5 text-sm text-danger">{children}</p>;
}

export function Stat({
  label,
  value,
  note,
  icon,
  alert = false,
}: {
  label: string;
  value: string;
  note?: string;
  icon?: ReactNode;
  alert?: boolean;
}) {
  return (
    <article className={`panel relative overflow-hidden p-5 ${alert ? "ring-1 ring-danger/25" : ""}`}>
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold to-transparent" />
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] uppercase tracking-[0.16em] text-muted">{label}</p>
        {icon ? (
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border ${alert ? "border-danger/30 text-danger" : "border-gold/35 text-gold"}`}>
            {icon}
          </span>
        ) : null}
      </div>
      <p className="mt-4 font-serif text-4xl leading-none text-ink">{value}</p>
      {note ? <p className="mt-3 text-sm leading-relaxed text-muted">{note}</p> : null}
    </article>
  );
}

export function Pager({
  page,
  pages,
  total,
  onPage,
}: {
  page: number;
  pages: number;
  total: number;
  onPage: (page: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-muted">
      <span>{total} registros</span>
      <div className="flex items-center gap-2">
        <Button variant="ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Anterior
        </Button>
        <span>
          {page} / {pages}
        </span>
        <Button variant="ghost" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Siguiente
        </Button>
      </div>
    </div>
  );
}
