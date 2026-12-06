"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, errorMessage } from "@/lib/fetcher";
import { formatRate, formatUSD, parseRateBp, parseUSD } from "@/lib/money";
import type { BondDTO, OrderDTO } from "@/lib/types";
import { OrderBadge } from "./Badges";
import FormError from "./FormError";
import { button, hint, input, label, linkButton, panel } from "./ui";

/** Cargar una orden en la licitación: nominal y la tasa mínima que se acepta. */
export default function OrderPanel({ bond, availableCents, orders }: { bond: BondDTO; availableCents: number; orders: OrderDTO[] }) {
  const router = useRouter();
  const [nominal, setNominal] = useState("");
  const [bid, setBid] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const cents = parseUSD(nominal);
  const bidBp = parseRateBp(bid);
  const fixed = bond.couponType === "fixed";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setDone(null);
    try {
      const { order } = await api<{ order: OrderDTO }>(`/api/emisiones/${bond.id}/ordenes`, { method: "POST", json: { nominal, bid } });
      setDone(`Orden cargada: ${formatUSD(order.nominalCents)} a ${formatRate(order.bidBp)} o más.`);
      setNominal("");
      setBid("");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  async function cancel(id: string) {
    setError(null);
    try {
      await api(`/api/ordenes/${id}`, { method: "DELETE" });
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const live = orders.filter((o) => o.status === "pending");
  return (
    <div className={`${panel} p-6`}>
      <h2 className="titulo text-2xl">Ofertar en la licitación</h2>
      <p className="mt-2 text-sm text-muted">
        Se emite a la par. Decís cuánto querés y {fixed ? "la tasa mínima" : "el margen mínimo"} que aceptás; al cierre se corta donde se cubre el monto y todos los que entran cobran esa misma tasa.
      </p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <div>
          <label htmlFor="nominal" className={label}>
            Nominal (US$)
          </label>
          <input id="nominal" inputMode="numeric" value={nominal} onChange={(e) => setNominal(e.target.value)} className={input} placeholder={(bond.minOrderCents / 100).toLocaleString("es-AR")} required />
          <p className={hint}>
            Mínimo {formatUSD(bond.minOrderCents)}. Disponible: <span className="tabular">{formatUSD(availableCents)}</span>
          </p>
        </div>
        <div>
          <label htmlFor="bid" className={label}>
            {fixed ? "Tasa mínima que aceptás (%)" : "Margen mínimo sobre la referencia (%)"}
          </label>
          <input id="bid" inputMode="decimal" value={bid} onChange={(e) => setBid(e.target.value)} className={input} placeholder={fixed ? "7,50" : "3,00"} required />
          <p className={hint}>Si el corte queda por debajo, tu orden queda afuera y el efectivo se libera.</p>
        </div>
        <FormError message={error} />
        {done && (
          <p role="status" className="text-sm text-sube">
            {done}
          </p>
        )}
        <button type="submit" disabled={pending || !cents || bidBp === null} className={`${button} w-full`}>
          {pending ? "Cargando…" : cents ? `Ofertar ${formatUSD(cents)}` : "Ofertar"}
        </button>
        <p className="text-xs text-muted">El monto queda comprometido hasta la adjudicación; recién ahí se debita lo adjudicado.</p>
      </form>
      {live.length > 0 && (
        <div className="mt-6 border-t border-line pt-4">
          <p className="text-sm font-medium">Tus órdenes en el libro</p>
          <ul className="mt-2 space-y-2 text-sm">
            {live.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3">
                <span className="tabular">
                  {formatUSD(o.nominalCents)} a {formatRate(o.bidBp)}
                </span>
                <span className="flex items-center gap-3">
                  <OrderBadge status={o.status} />
                  <button type="button" onClick={() => cancel(o.id)} className={`${linkButton} text-xs`}>
                    Retirar
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
