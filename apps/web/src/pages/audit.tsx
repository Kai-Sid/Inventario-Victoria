import { useEffect, useState } from "react";
import { Alert, Empty, Pager, Spinner } from "../components/ui";
import { api, errorText, type Page } from "../lib/api";
import { formatDate } from "../lib/format";

interface AuditRow {
  id: string;
  at: string;
  actorName: string;
  action: string;
  summary: string;
}

export function AuditPage() {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page<AuditRow> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Page<AuditRow>>(`/api/audit?page=${page}&pageSize=15`)
      .then(setResult)
      .catch((caught) => setError(errorText(caught)));
  }, [page]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-4xl">Auditoría</h1>
        <p className="text-sm text-muted">Registro de altas, reservas, consumos, cancelaciones y cambios de costo.</p>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      {!result ? <Spinner /> : result.data.length === 0 ? (
        <Empty title="Sin registros" text="Las acciones importantes aparecerán aquí cuando alguien modifique el inventario." />
      ) : (
        <div className="panel overflow-hidden">
          <ul>
            {result.data.map((entry) => (
              <li key={entry.id} className="border-t border-line px-5 py-3 text-sm first:border-t-0">
                <p>{entry.summary}</p>
                <p className="text-xs text-muted">{formatDate(entry.at)} · {entry.actorName} · {entry.action}</p>
              </li>
            ))}
          </ul>
          <Pager page={result.page} pages={result.pages} total={result.total} onPage={setPage} />
        </div>
      )}
    </div>
  );
}
