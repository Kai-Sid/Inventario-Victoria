import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Alert, Badge, Button, Field, Input, Spinner, Textarea } from "../components/ui";
import { api, errorText, operationId } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDate } from "../lib/format";

interface DispatchLine {
  assetId: string;
  assetName: string;
  controlMode: string;
  controlUnitLabel: string;
  quantity: string;
  unitIds: string[];
  returnedGood: string;
  returnedDamaged: string;
  lost: string;
  pending: string;
}
interface ReturnRow {
  id: string;
  createdAt: string;
  registeredByName: string;
  notes: string | null;
  lines: Array<{ assetName: string; returnedGood: string; returnedDamaged: string; lost: string; lossReason: string | null; lossResponsible: string | null }>;
}
interface CorrectionRow {
  id: string;
  createdAt: string;
  assetName: string;
  reason: string;
  goodDelta: string;
  damagedDelta: string;
  lostDelta: string;
  registeredByName: string;
}
interface DispatchDetail {
  id: string;
  code: string;
  eventId: string;
  eventName: string;
  departureDate: string;
  deliveryResponsible: string;
  receptionResponsible: string;
  notes: string | null;
  status: string;
  statusLabel: string;
  lines: DispatchLine[];
  pendingTotal: string;
  registeredByName: string;
  issuedAt: string | null;
  closedAt: string | null;
  returns: ReturnRow[];
  corrections: CorrectionRow[];
}
interface ReturnDraft {
  good: string;
  damaged: string;
  lost: string;
  lossReason: string;
  lossResponsible: string;
  damageNotes: string;
  goodUnitIds: string[];
  damagedUnitIds: string[];
  lostUnitIds: string[];
}
interface UnitOption { id: string; code: string; status: string }
interface AvailabilityLine { assetName: string; requested: string; available: string; shortage: string; ok: boolean }

function outcomeOf(status: string): "good" | "damaged" | "lost" | null {
  if (status === "available") return "good";
  if (status === "in_repair") return "damaged";
  if (status === "written_off") return "lost";
  return null;
}

function emptyReturn(): ReturnDraft {
  return {
    good: "0",
    damaged: "0",
    lost: "0",
    lossReason: "",
    lossResponsible: "",
    damageNotes: "",
    goodUnitIds: [],
    damagedUnitIds: [],
    lostUnitIds: [],
  };
}

export function DispatchDetailPage() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const canDispatch = user?.role === "admin" || user?.role === "almacen";
  const [dispatch, setDispatch] = useState<DispatchDetail | null>(null);
  const [returns, setReturns] = useState<Record<string, ReturnDraft>>({});
  const [unitsByAsset, setUnitsByAsset] = useState<Record<string, UnitOption[]>>({});
  const [availability, setAvailability] = useState<AvailabilityLine[] | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [correctionAsset, setCorrectionAsset] = useState("");
  const [nextGood, setNextGood] = useState("");
  const [nextDamaged, setNextDamaged] = useState("");
  const [nextLost, setNextLost] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [lossReason, setLossReason] = useState("");
  const [lossResponsible, setLossResponsible] = useState("");
  const [unitOutcome, setUnitOutcome] = useState<Record<string, "good" | "damaged" | "lost">>({});

  function remember(next: DispatchDetail) {
    setDispatch(next);
    const drafts: Record<string, ReturnDraft> = {};
    for (const line of next.lines) drafts[line.assetId] = emptyReturn();
    setReturns(drafts);
    if (!correctionAsset && next.lines[0]) setCorrectionAsset(next.lines[0].assetId);
  }

  async function load() {
    const response = await api<{ data: DispatchDetail }>(`/api/dispatches/${id}`);
    remember(response.data);
    const individual = response.data.lines.filter((line) => line.controlMode === "individual");
    if (individual.length === 0) return;
    const loaded = await Promise.all(individual.map(async (line) => {
      const asset = await api<{ data: { units: UnitOption[] } }>(`/api/assets/${line.assetId}`);
      return [line.assetId, asset.data.units] as const;
    }));
    setUnitsByAsset(Object.fromEntries(loaded));
  }

  useEffect(() => {
    setError("");
    load().catch((caught) => setError(errorText(caught)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function act(path: string, body: unknown, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setPending(true);
    setError("");
    try {
      await api(path, { method: "POST", body: JSON.stringify(body) });
      setAvailability(null);
      await load();
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  async function verify() {
    setError("");
    try {
      const response = await api<{ data: { lines: AvailabilityLine[] } }>(`/api/dispatches/${id}/availability`);
      setAvailability(response.data.lines);
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  async function submitReturn() {
    if (!dispatch) return;
    if (!window.confirm("¿Registrar esta devolución? Las cantidades se validan contra lo despachado.")) return;
    setPending(true);
    setError("");
    try {
      await api(`/api/dispatches/${dispatch.id}/returns`, {
        method: "POST",
        body: JSON.stringify({
          operationId: operationId(),
          lines: dispatch.lines.map((line) => {
            const draft = returns[line.assetId] ?? emptyReturn();
            return {
              assetId: line.assetId,
              returnedGood: line.controlMode === "individual" ? String(draft.goodUnitIds.length) : draft.good,
              returnedDamaged: line.controlMode === "individual" ? String(draft.damagedUnitIds.length) : draft.damaged,
              lost: line.controlMode === "individual" ? String(draft.lostUnitIds.length) : draft.lost,
              lossReason: draft.lossReason || null,
              lossResponsible: draft.lossResponsible || null,
              damageNotes: draft.damageNotes || null,
              goodUnitIds: draft.goodUnitIds,
              damagedUnitIds: draft.damagedUnitIds,
              lostUnitIds: draft.lostUnitIds,
            };
          }),
        }),
      });
      await load();
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  async function submitCorrection() {
    if (!dispatch) return;
    const line = dispatch.lines.find((item) => item.assetId === correctionAsset);
    if (!line) return;
    try {
      let goodDelta = 0n;
      let damagedDelta = 0n;
      let lostDelta = 0n;
      let unitMoves: Array<{ unitId: string; to: "good" | "damaged" | "lost" }> | undefined;
      if (line.controlMode === "individual") {
        unitMoves = [];
        for (const unitId of line.unitIds) {
          const unit = (unitsByAsset[line.assetId] ?? []).find((item) => item.id === unitId);
          const from = unit ? outcomeOf(unit.status) : null;
          if (!from) continue;
          const to = unitOutcome[unitId] ?? from;
          if (to === from) continue;
          unitMoves.push({ unitId, to });
          if (from === "good") goodDelta -= 1n;
          if (from === "damaged") damagedDelta -= 1n;
          if (from === "lost") lostDelta -= 1n;
          if (to === "good") goodDelta += 1n;
          if (to === "damaged") damagedDelta += 1n;
          if (to === "lost") lostDelta += 1n;
        }
      } else {
        goodDelta = BigInt(nextGood || "0") - BigInt(line.returnedGood);
        damagedDelta = BigInt(nextDamaged || "0") - BigInt(line.returnedDamaged);
        lostDelta = BigInt(nextLost || "0") - BigInt(line.lost);
      }
      if (goodDelta + damagedDelta + lostDelta !== 0n) {
        setError("La corrección solo reclasifica lo ya conciliado. La suma de buen estado, daño y pérdida debe mantenerse.");
        return;
      }
      if (goodDelta === 0n && damagedDelta === 0n && lostDelta === 0n) {
        setError("La corrección no cambia ninguna cantidad.");
        return;
      }
      if (!window.confirm("¿Registrar la corrección? Queda auditada y no borra la devolución original.")) return;
      await act(`/api/dispatches/${dispatch.id}/corrections`, {
        operationId: operationId(),
        assetId: line.assetId,
        reason: correctionReason,
        goodDelta: goodDelta.toString(),
        damagedDelta: damagedDelta.toString(),
        lostDelta: lostDelta.toString(),
        lossReason: lostDelta > 0n ? lossReason : null,
        lossResponsible: lostDelta > 0n ? lossResponsible : null,
        unitMoves,
      });
    } catch {
      setError("Revisa las cantidades de la corrección. Deben ser enteros.");
    }
  }

  if (error && !dispatch) return <Alert>{error}</Alert>;
  if (!dispatch) return <Spinner />;
  const openReturn = dispatch.status === "issued" || dispatch.status === "partial";
  const selected = dispatch.lines.find((line) => line.assetId === correctionAsset);

  return (
    <div className="space-y-5">
      <Link className="text-sm text-muted hover:text-ink" to="/despachos">Volver a despachos</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-muted">{dispatch.code}</p>
          <h1 className="font-serif text-4xl">{dispatch.eventName}</h1>
          <p className="text-sm text-muted">
            Salida {formatDate(dispatch.departureDate)} · {dispatch.deliveryResponsible} entrega a {dispatch.receptionResponsible}
            · Registró {dispatch.registeredByName}
          </p>
        </div>
        <Badge tone={dispatch.status === "partial" ? "danger" : dispatch.status === "closed" ? "ok" : "gold"}>{dispatch.statusLabel}</Badge>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      {dispatch.notes ? <p className="text-sm">{dispatch.notes}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Link to={`/eventos/${dispatch.eventId}`}><Button variant="ghost">Ver evento</Button></Link>
        <Link to={`/logistica?evento=${dispatch.eventId}`}><Button variant="ghost">Historial logístico</Button></Link>
        {dispatch.status === "draft" && canDispatch ? (
          <Button variant="ghost" disabled={pending} onClick={() => void verify()}>Verificar disponibilidad</Button>
        ) : null}
        {dispatch.status === "draft" && canDispatch ? (
          <Button disabled={pending} onClick={() => void act(`/api/dispatches/${dispatch.id}/issue`, { operationId: operationId() }, "¿Registrar la salida? Esta confirmación no se puede repetir.")}>
            Registrar salida
          </Button>
        ) : null}
        {dispatch.status === "draft" && canDispatch ? (
          <Button variant="danger" disabled={pending} onClick={() => void act(`/api/dispatches/${dispatch.id}/cancel`, { operationId: operationId() }, "¿Anular el borrador y liberar la reserva?")}>
            Anular borrador
          </Button>
        ) : null}
        {dispatch.status === "reconciled" && canDispatch ? (
          <Button disabled={pending} onClick={() => void act(`/api/dispatches/${dispatch.id}/close`, { operationId: operationId() }, "¿Cerrar el despacho? Se conserva el historial.")}>
            Cerrar despacho
          </Button>
        ) : null}
      </div>
      {availability ? (
        <div className="panel p-4 text-sm">
          {availability.map((line) => (
            <p key={line.assetName}>{line.assetName}: pedido {line.requested}, cobertura {line.available}{line.ok ? "" : ` · falta ${line.shortage}`}</p>
          ))}
        </div>
      ) : null}
      <article className="panel overflow-hidden">
        <header className="border-b border-line px-5 py-4">
          <h2 className="font-serif text-2xl">Artículos · pendiente {dispatch.pendingTotal}</h2>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Artículo</th>
                <th className="px-4 py-3 font-medium">Despachado</th>
                <th className="px-4 py-3 font-medium">Buen estado</th>
                <th className="px-4 py-3 font-medium">Daño</th>
                <th className="px-4 py-3 font-medium">Pérdida</th>
                <th className="px-4 py-3 font-medium">Pendiente</th>
              </tr>
            </thead>
            <tbody>
              {dispatch.lines.map((line) => (
                <tr key={line.assetId} className="border-t border-line">
                  <td className="px-4 py-3">{line.assetName}<p className="text-xs text-muted">{line.controlUnitLabel}</p></td>
                  <td className="px-4 py-3">{line.quantity}</td>
                  <td className="px-4 py-3">{line.returnedGood}</td>
                  <td className="px-4 py-3">{line.returnedDamaged}</td>
                  <td className="px-4 py-3">{line.lost}</td>
                  <td className={`px-4 py-3 ${line.pending !== "0" ? "text-danger" : ""}`}>{line.pending}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
      {openReturn && canDispatch ? (
        <article className="panel space-y-4 p-5">
          <h2 className="font-serif text-2xl">Registrar devolución</h2>
          <p className="text-sm text-muted">Lo que no vuelva queda pendiente. Una devolución incompleta no registra pérdidas sola.</p>
          {dispatch.lines.filter((line) => line.pending !== "0").map((line) => {
            const draft = returns[line.assetId] ?? emptyReturn();
            const pendingUnits = (unitsByAsset[line.assetId] ?? []).filter((unit) => line.unitIds.includes(unit.id) && unit.status === "dispatched");
            return (
              <div key={line.assetId} className="space-y-2 border-t border-line pt-3">
                <p className="text-sm font-medium">{line.assetName} · pendiente {line.pending}</p>
                {line.controlMode === "individual" ? (
                  <div className="space-y-2">
                    {pendingUnits.map((unit) => (
                      <div key={unit.id} className="flex flex-wrap gap-3 text-sm">
                        <span className="w-28">{unit.code}</span>
                        {(["goodUnitIds", "damagedUnitIds", "lostUnitIds"] as const).map((bucket) => (
                          <label key={bucket} className="flex items-center gap-1">
                            <input
                              type="radio"
                              name={`${line.assetId}-${unit.id}`}
                              checked={draft[bucket].includes(unit.id)}
                              onChange={() => {
                                const cleared: ReturnDraft = {
                                  ...draft,
                                  goodUnitIds: draft.goodUnitIds.filter((item) => item !== unit.id),
                                  damagedUnitIds: draft.damagedUnitIds.filter((item) => item !== unit.id),
                                  lostUnitIds: draft.lostUnitIds.filter((item) => item !== unit.id),
                                };
                                cleared[bucket] = [...cleared[bucket], unit.id];
                                setReturns({ ...returns, [line.assetId]: cleared });
                              }}
                            />
                            {bucket === "goodUnitIds" ? "Buen estado" : bucket === "damagedUnitIds" ? "Dañado" : "Perdido"}
                          </label>
                        ))}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-3">
                    <Field label="Buen estado"><Input inputMode="numeric" value={draft.good} onChange={(event) => setReturns({ ...returns, [line.assetId]: { ...draft, good: event.target.value } })} /></Field>
                    <Field label="Dañadas"><Input inputMode="numeric" value={draft.damaged} onChange={(event) => setReturns({ ...returns, [line.assetId]: { ...draft, damaged: event.target.value } })} /></Field>
                    <Field label="Perdidas"><Input inputMode="numeric" value={draft.lost} onChange={(event) => setReturns({ ...returns, [line.assetId]: { ...draft, lost: event.target.value } })} /></Field>
                  </div>
                )}
                <div className="grid gap-2 sm:grid-cols-3">
                  <Field label="Motivo de la pérdida"><Input value={draft.lossReason} onChange={(event) => setReturns({ ...returns, [line.assetId]: { ...draft, lossReason: event.target.value } })} /></Field>
                  <Field label="Responsable de la pérdida"><Input value={draft.lossResponsible} onChange={(event) => setReturns({ ...returns, [line.assetId]: { ...draft, lossResponsible: event.target.value } })} /></Field>
                  <Field label="Nota del daño"><Input value={draft.damageNotes} onChange={(event) => setReturns({ ...returns, [line.assetId]: { ...draft, damageNotes: event.target.value } })} /></Field>
                </div>
              </div>
            );
          })}
          <Button disabled={pending} onClick={() => void submitReturn()}>Registrar devolución</Button>
        </article>
      ) : null}
      {dispatch.status !== "draft" && dispatch.status !== "cancelled" && canDispatch ? (
        <article className="panel space-y-3 p-5">
          <h2 className="font-serif text-2xl">Corrección auditada</h2>
          <p className="text-sm text-muted">No edita la devolución original. Reclasifica cantidades ya conciliadas y exige motivo.</p>
          <Field label="Artículo">
            <select className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm" value={correctionAsset} onChange={(event) => {
              const line = dispatch.lines.find((item) => item.assetId === event.target.value);
              setCorrectionAsset(event.target.value);
              setNextGood(line?.returnedGood ?? "");
              setNextDamaged(line?.returnedDamaged ?? "");
              setNextLost(line?.lost ?? "");
            }}>
              {dispatch.lines.map((line) => <option key={line.assetId} value={line.assetId}>{line.assetName}</option>)}
            </select>
          </Field>
          {selected ? <p className="text-sm text-muted">Hoy: buen estado {selected.returnedGood}, daño {selected.returnedDamaged}, pérdida {selected.lost}.</p> : null}
          {selected?.controlMode === "individual" ? (
            <div className="space-y-2">
              {selected.unitIds.map((unitId) => {
                const unit = (unitsByAsset[selected.assetId] ?? []).find((item) => item.id === unitId);
                const current = unit ? outcomeOf(unit.status) : null;
                if (!unit || !current) return <p key={unitId} className="text-sm text-muted">{unit?.code ?? unitId} sigue despachado. Usa la devolución.</p>;
                return (
                  <label key={unitId} className="grid gap-2 text-sm sm:grid-cols-[160px_1fr] sm:items-center">
                    <span>{unit.code}</span>
                    <select
                      className="rounded-xl border border-line bg-white px-3 py-2"
                      value={unitOutcome[unitId] ?? current}
                      onChange={(event) => setUnitOutcome({ ...unitOutcome, [unitId]: event.target.value as "good" | "damaged" | "lost" })}
                    >
                      <option value="good">Buen estado</option>
                      <option value="damaged">Daño</option>
                      <option value="lost">Pérdida</option>
                    </select>
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-3">
              <Field label="Buen estado corregido"><Input inputMode="numeric" value={nextGood} onChange={(event) => setNextGood(event.target.value)} /></Field>
              <Field label="Daño corregido"><Input inputMode="numeric" value={nextDamaged} onChange={(event) => setNextDamaged(event.target.value)} /></Field>
              <Field label="Pérdida corregida"><Input inputMode="numeric" value={nextLost} onChange={(event) => setNextLost(event.target.value)} /></Field>
            </div>
          )}
          <Field label="Motivo"><Textarea value={correctionReason} onChange={(event) => setCorrectionReason(event.target.value)} /></Field>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Motivo si aumenta la pérdida"><Input value={lossReason} onChange={(event) => setLossReason(event.target.value)} /></Field>
            <Field label="Responsable si aumenta la pérdida"><Input value={lossResponsible} onChange={(event) => setLossResponsible(event.target.value)} /></Field>
          </div>
          <Button variant="ghost" disabled={pending} onClick={() => void submitCorrection()}>Registrar corrección</Button>
        </article>
      ) : null}
      {dispatch.returns.length > 0 ? (
        <article className="panel space-y-3 p-5">
          <h2 className="font-serif text-2xl">Devoluciones</h2>
          {dispatch.returns.map((item) => (
            <div key={item.id} className="border-t border-line pt-3 text-sm">
              <p className="text-muted">{formatDate(item.createdAt)} · {item.registeredByName}</p>
              {item.lines.map((line) => (
                <p key={`${item.id}-${line.assetName}`}>
                  {line.assetName}: buen estado {line.returnedGood}, daño {line.returnedDamaged}, pérdida {line.lost}
                  {line.lossReason ? ` · ${line.lossReason} (${line.lossResponsible})` : ""}
                </p>
              ))}
            </div>
          ))}
        </article>
      ) : null}
      {dispatch.corrections.length > 0 ? (
        <article className="panel space-y-3 p-5">
          <h2 className="font-serif text-2xl">Correcciones</h2>
          {dispatch.corrections.map((item) => (
            <p key={item.id} className="border-t border-line pt-3 text-sm">
              {formatDate(item.createdAt)} · {item.assetName} · buen estado {item.goodDelta}, daño {item.damagedDelta}, pérdida {item.lostDelta}. {item.reason} · {item.registeredByName}
            </p>
          ))}
        </article>
      ) : null}
      {dispatch.closedAt ? <p className="text-sm text-muted">Cerrado el {formatDate(dispatch.closedAt)}. El historial no se borra.</p> : null}
    </div>
  );
}
