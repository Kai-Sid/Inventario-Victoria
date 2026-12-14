import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { IconAlert, IconBox, IconCalendar, IconCoin, IconSwap } from "../components/icons";
import { Alert, Badge, Empty, MovementMark, Spinner, Stat } from "../components/ui";
import { api, errorText } from "../lib/api";
import { formatDate, money, statusLabel } from "../lib/format";

interface Dashboard {
  activeIngredients: number;
  inventoryValue: string;
  lowStock: Array<{ id: string; name: string; available: string; baseUnit: string; minStock: string }>;
  upcomingEvents: Array<{ id: string; code: string; name: string; eventDate: string; status: string; attendees: number }>;
  committed: Array<{ ingredientId: string; name: string; reserved: string; unit: string }>;
  shortages: Array<{ eventId: string; eventName: string; name: string; missing: string; unit: string }>;
  recentMovements: Array<{ id: string; ingredientName: string; typeLabel: string; quantity: string; baseUnit: string; occurredAt: string }>;
  hasRecords: boolean;
}

export function DashboardPage() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ data: Dashboard }>("/api/dashboard")
      .then((result) => setData(result.data))
      .catch((caught) => setError(errorText(caught)));
  }, []);

  if (error) return <Alert>{error}</Alert>;
  if (!data) return <Spinner />;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] uppercase tracking-[0.22em] text-gold">Resumen</p>
        <h1 className="mt-1 font-serif text-4xl leading-none text-ink">Panel</h1>
        <p className="mt-2 text-sm text-muted">Indicadores calculados solo con registros guardados.</p>
      </div>
      {!data.hasRecords ? (
        <Empty
          title="Todavía no hay inventario"
          text="Cuando registres insumos, movimientos o eventos, aquí aparecerán el valor, las alertas y el consumo."
        />
      ) : null}
      <section className="grid gap-4 md:grid-cols-3">
        <Stat label="Insumos activos" value={String(data.activeIngredients)} icon={<IconBox className="h-4 w-4" />} />
        <Stat
          label="Valor estimado"
          value={money(data.inventoryValue)}
          note="Costo promedio sobre el stock físico, incluido lo reservado."
          icon={<IconCoin className="h-4 w-4" />}
        />
        <Stat
          label="Bajo el mínimo"
          value={String(data.lowStock.length)}
          note="Disponible menor o igual al mínimo, si el mínimo es mayor que cero."
          icon={<IconAlert className="h-4 w-4" />}
          alert={data.lowStock.length > 0}
        />
      </section>
      <section className="grid gap-4 xl:grid-cols-2">
        <Section title="Próximos eventos" icon={<IconCalendar className="h-4 w-4" />}>
          {data.upcomingEvents.length === 0 ? (
            <Quiet text="No hay eventos próximos abiertos." />
          ) : (
            <ul>
              {data.upcomingEvents.map((event) => (
                <li key={event.id} className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm">
                  <div>
                    <Link className="font-medium text-ink hover:text-gold" to={`/eventos/${event.id}`}>
                      {event.name}
                    </Link>
                    <p className="text-muted">{formatDate(event.eventDate)} · {event.attendees} asistentes</p>
                  </div>
                  <Badge tone="gold">{statusLabel(event.status)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Stock bajo" icon={<IconAlert className="h-4 w-4" />}>
          {data.lowStock.length === 0 ? (
            <Quiet text="Ningún insumo activo está en o bajo su mínimo." />
          ) : (
            <ul>
              {data.lowStock.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm">
                  <span className="font-medium text-ink">{item.name}</span>
                  <span className="text-right text-danger">
                    {item.available} {item.baseUnit}
                    <span className="mt-0.5 block text-xs">mín. {item.minStock}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Comprometido en eventos" icon={<IconBox className="h-4 w-4" />}>
          {data.committed.length === 0 ? (
            <Quiet text="No hay reservas activas." />
          ) : (
            <ul>
              {data.committed.map((item) => (
                <li key={item.ingredientId} className="flex justify-between gap-3 border-t border-line px-5 py-3 text-sm">
                  <span>{item.name}</span>
                  <span className="font-medium text-ink">{item.reserved} {item.unit}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Faltantes planificados" icon={<IconAlert className="h-4 w-4" />}>
          {data.shortages.length === 0 ? (
            <Quiet text="Los eventos en borrador o planificados no muestran faltantes." />
          ) : (
            <ul>
              {data.shortages.map((item) => (
                <li key={`${item.eventId}-${item.name}`} className="border-t border-line px-5 py-3 text-sm">
                  <Link className="font-medium text-ink hover:text-gold" to={`/eventos/${item.eventId}`}>{item.eventName}</Link>
                  <p className="text-danger">Falta {item.missing} {item.unit} de {item.name}</p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </section>
      <Section title="Movimientos recientes" icon={<IconSwap className="h-4 w-4" />}>
        {data.recentMovements.length === 0 ? (
          <Quiet text="Aún no hay movimientos." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-paper text-xs uppercase tracking-[0.12em] text-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">Fecha</th>
                  <th className="px-5 py-3 font-medium">Insumo</th>
                  <th className="px-5 py-3 font-medium">Tipo</th>
                  <th className="px-5 py-3 font-medium">Cantidad</th>
                </tr>
              </thead>
              <tbody>
                {data.recentMovements.map((movement) => (
                  <tr key={movement.id} className="border-t border-line">
                    <td className="px-5 py-3">{formatDate(movement.occurredAt)}</td>
                    <td className="px-5 py-3 font-medium text-ink">{movement.ingredientName}</td>
                    <td className="px-5 py-3"><MovementMark label={movement.typeLabel} /></td>
                    <td className="px-5 py-3">{movement.quantity} {movement.baseUnit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <article className="panel overflow-hidden">
      <header className="flex items-center gap-3 border-b border-line px-5 py-4">
        <span className="grid h-8 w-8 place-items-center rounded-full border border-gold/35 text-gold">{icon}</span>
        <h2 className="font-serif text-2xl leading-none text-ink">{title}</h2>
      </header>
      {children}
    </article>
  );
}

function Quiet({ text }: { text: string }) {
  return <p className="px-5 py-10 text-center text-sm text-muted">{text}</p>;
}
