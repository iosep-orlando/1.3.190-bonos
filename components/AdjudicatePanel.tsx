"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/fetcher";
import { formatRate, formatUSD } from "@/lib/money";
import FormError from "./FormError";
import { button, label, panel, select } from "./ui";

interface Preview {
  cutoffBp: number | null;
  issuedCents: number;
  allocations: { id: string; allocatedCents: number }[];
}

/**
 * Elegir la tasa de corte: el sistema sugiere la que cubre el monto; el
 * emisor puede bajarla (paga menos tasa y emite menos). Antes de confirmar
 * se ve cuánto se emitiría y cuántas órdenes entran.
 */
export default function AdjudicatePanel({
  bondId,
  fixed,
  curve,
  clearingBp,
  amountCents,
}: {
  bondId: string;
  fixed: boolean;
  curve: { bidBp: number; cumulativeCents: number }[];
  clearingBp: number | null;
  amountCents: number;
}) {
  const router = useRouter();
  const levels = curve.filter((l) => clearingBp !== null && l.bidBp <= clearingBp);
  const [cutoff, setCutoff] = useState<number | null>(clearingBp);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cutoff === null) return;
    api<Preview>(`/api/emisiones/${bondId}/adjudicar`, { method: "POST", json: { cutoffBp: cutoff, preview: true } })
      .then(setPreview)
      .catch((err) => setError(errorMessage(err)));
  }, [bondId, cutoff, curve.length]);

  if (clearingBp === null) {
    return (
      <div className={`${panel} p-6`}>
        <h2 className="titulo text-xl">Adjudicar</h2>
        <p className="mt-2 text-sm text-muted">Sin órdenes no hay nada que adjudicar.</p>
      </div>
    );
  }

  const shown = preview && cutoff !== null ? preview : null;
  const covered = (curve.at(-1)?.cumulativeCents ?? 0) >= amountCents;
  const inside = shown ? shown.allocations.filter((a) => a.allocatedCents > 0).length : 0;

  async function confirmIt() {
    if (cutoff === null || !shown) return;
    if (!window.confirm(`¿Adjudicar con ${formatRate(cutoff)} y emitir ${formatUSD(shown.issuedCents)}? No se puede deshacer.`)) return;
    setPending(true);
    setError(null);
    try {
      await api(`/api/emisiones/${bondId}/adjudicar`, { method: "POST", json: { cutoffBp: cutoff } });
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setPending(false);
    }
  }

  return (
    <div className={`${panel} p-6`}>
      <h2 className="titulo text-xl">Cerrar el libro y adjudicar</h2>
      <p className="mt-2 text-sm text-muted">
        {covered ? (
          <>
            {fixed ? "La tasa" : "El margen"} que cubre el monto es <strong className="text-tinta">{formatRate(clearingBp)}</strong>. Podés cortar más abajo: pagás menos y emitís menos.
          </>
        ) : (
          <>La demanda no cubre el monto: aun con {formatRate(clearingBp)} se emite menos de lo licitado. Podés adjudicar igual o declarar desierta.</>
        )}
      </p>
      <div className="mt-4">
        <label htmlFor="cutoff" className={label}>
          {fixed ? "Tasa de corte" : "Margen de corte"}
        </label>
        <select id="cutoff" value={cutoff ?? ""} onChange={(e) => setCutoff(Number(e.target.value))} className={select}>
          {[...levels].reverse().map((l) => (
            <option key={l.bidBp} value={l.bidBp}>
              {formatRate(l.bidBp)}
              {l.bidBp === clearingBp && covered ? " (cubre el monto)" : `, hasta ${formatUSD(Math.min(l.cumulativeCents, amountCents))}`}
            </option>
          ))}
        </select>
      </div>
      <dl className="mt-4 space-y-1.5 rounded-md bg-crema/70 p-4 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted">Se emitiría</dt>
          <dd className="font-medium tabular" data-testid="emitiria">
            {shown ? formatUSD(shown.issuedCents) : "—"}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted">Órdenes que entran</dt>
          <dd className="tabular">{shown ? `${inside} de ${shown.allocations.length}` : "—"}</dd>
        </div>
      </dl>
      <FormError message={error} />
      <button type="button" onClick={confirmIt} disabled={pending || !shown} className={`${button} mt-4 w-full`}>
        {pending ? "Adjudicando…" : cutoff !== null ? `Adjudicar con ${formatRate(cutoff)}` : "Adjudicar"}
      </button>
    </div>
  );
}
