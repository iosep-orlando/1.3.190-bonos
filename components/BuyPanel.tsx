"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { api, errorMessage } from "@/lib/fetcher";
import { formatDate } from "@/lib/format";
import { formatPrice, formatUSD, parseUSD } from "@/lib/money";
import type { BondDTO, PaymentDTO } from "@/lib/types";
import FormError from "./FormError";
import { button, hint, input, label, panel } from "./ui";

interface Quote {
  nominalCents: number;
  priceBp: number;
  cleanCents: number;
  accruedCents: number;
  totalCents: number;
}

/** Comprar en el secundario: precio limpio + corrido, cotizado por el servidor mientras se escribe. */
export default function BuyPanel({ bond, availableCents, heldCents, nextPayment }: { bond: BondDTO; availableCents: number; heldCents: number; nextPayment: PaymentDTO | null }) {
  const router = useRouter();
  const [nominal, setNominal] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const cents = parseUSD(nominal);

  useEffect(() => {
    if (!cents || cents < 10_000 || cents % 100 !== 0) return;
    const timer = setTimeout(() => {
      api<Quote>(`/api/emisiones/${bond.id}/cotizacion?nominal=${cents / 100}`)
        .then(setQuote)
        .catch(() => setQuote(null));
    }, 250);
    return () => clearTimeout(timer);
  }, [cents, bond.id, bond.priceBp]);

  const shown = quote && quote.nominalCents === cents ? quote : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!shown) return;
    setPending(true);
    setError(null);
    setDone(null);
    try {
      const q = await api<Quote>(`/api/emisiones/${bond.id}/comprar`, { method: "POST", json: { nominal: String(shown.nominalCents / 100), priceBp: shown.priceBp } });
      setDone(`Compraste ${formatUSD(q.nominalCents)} de nominal por ${formatUSD(q.totalCents)}.`);
      setNominal("");
      setQuote(null);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={`${panel} p-6`}>
      <h2 className="titulo text-2xl">Comprar</h2>
      {heldCents > 0 && (
        <p className="mt-2 text-sm">
          Tenés <strong className="tabular">{formatUSD(heldCents)}</strong> de nominal.
          {nextPayment && (
            <>
              {" "}
              Próximo cobro: {formatUSD(nextPayment.couponCents + nextPayment.principalCents)} el {formatDate(nextPayment.date)}.
            </>
          )}
        </p>
      )}
      <form onSubmit={submit} className="mt-5 space-y-4">
        <div>
          <label htmlFor="buy-nominal" className={label}>
            Nominal (US$)
          </label>
          <input id="buy-nominal" inputMode="numeric" value={nominal} onChange={(e) => setNominal(e.target.value)} className={input} placeholder="5.000" required />
          <p className={hint}>
            Desde US$ 100, en dólares enteros. Disponible: <span className="tabular">{formatUSD(availableCents)}</span>
          </p>
        </div>
        <dl className="space-y-1.5 rounded-md bg-crema/70 p-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">Precio limpio ({formatPrice(bond.priceBp)})</dt>
            <dd className="tabular">{shown ? formatUSD(shown.cleanCents) : "—"}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">Interés corrido</dt>
            <dd className="tabular">{shown ? formatUSD(shown.accruedCents) : "—"}</dd>
          </div>
          <div className="flex justify-between border-t border-line pt-1.5 font-medium">
            <dt>Total a pagar</dt>
            <dd className="tabular" data-testid="total">
              {shown ? formatUSD(shown.totalCents) : "—"}
            </dd>
          </div>
        </dl>
        <p className="text-xs text-muted">El corrido es la parte del cupón en curso que ya pasó: la pagás ahora y cobrás el cupón entero en la próxima fecha.</p>
        <FormError message={error} />
        {done && (
          <p role="status" className="text-sm text-sube">
            {done}
          </p>
        )}
        <button type="submit" disabled={pending || !shown} className={`${button} w-full`}>
          {pending ? "Comprando…" : shown ? `Comprar por ${formatUSD(shown.totalCents)}` : "Comprar"}
        </button>
      </form>
    </div>
  );
}
