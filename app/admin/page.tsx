import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { RatingBadge, StatusBadge } from "@/components/Badges";
import { button, buttonSecondary, hint, input, label, panel, td, th } from "@/components/ui";
import { collections } from "@/lib/db";
import { civil } from "@/lib/finance";
import { formatDate } from "@/lib/format";
import { formatPrice, formatRate, formatUSD, formatUSDCompact } from "@/lib/money";
import { getReferenceBp, listAllBonds } from "@/lib/store/bonds";

export const metadata: Metadata = { title: "Emisiones" };

export default async function AdminPage() {
  await connection();
  const [bonds, reference] = await Promise.all([listAllBonds(), getReferenceBp()]);
  const { payments, orders } = await collections();
  const today = civil(new Date());
  const due = await payments.countDocuments({ status: "scheduled", date: { $lte: today } });
  const demand = await orders
    .aggregate<{ _id: string; nominalCents: number; orders: number }>([{ $match: { status: "pending" } }, { $group: { _id: "$bondId", nominalCents: { $sum: "$nominalCents" }, orders: { $sum: 1 } } }])
    .toArray();
  const demandOf = (id: string) => demand.find((d) => String(d._id) === id);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="titulo text-5xl text-bosque">Emisiones</h1>
          <p className="mt-2 text-muted">Estructurá emisiones, seguí el libro de órdenes, adjudicá y administrá los pagos.</p>
        </div>
        <Link href="/admin/nueva" className={button}>
          Nueva emisión
        </Link>
      </div>

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <div className={`${panel} p-6`}>
          <h2 className="titulo text-xl">Pagos vencidos</h2>
          <p className="mt-1 text-sm text-muted">
            {due === 0 ? "No hay cupones ni amortizaciones pendientes de acreditar." : due === 1 ? "Hay 1 pago para acreditar." : `Hay ${due} pagos para acreditar.`} Un cron diario los acredita solo; con el botón, al instante.
          </p>
          <ActionForm action="/api/pagos/procesar" submit="Acreditar pagos vencidos" pendingLabel="Acreditando…" done="Pagos procesados." className="mt-4 space-y-3" buttonClass={buttonSecondary} />
        </div>
        <div className={`${panel} p-6`}>
          <h2 className="titulo text-xl">Tasa de referencia</h2>
          <p className="mt-1 text-sm text-muted">La de las ON variables (una SOFR simulada). Hoy: {formatRate(reference)}.</p>
          <ActionForm action="/api/referencia" submit="Actualizar" done="Actualizada: las TIR de las variables se recalcularon." className="mt-4 flex flex-wrap items-end gap-3" buttonClass={buttonSecondary}>
            <div>
              <label htmlFor="rate" className={label}>
                Nueva tasa (%)
              </label>
              <input id="rate" name="rate" inputMode="decimal" className={`${input} w-32`} placeholder="4,30" required />
            </div>
          </ActionForm>
        </div>
      </div>

      <div className={`${panel} mt-8 overflow-x-auto`}>
        <table className="w-full min-w-[860px] text-sm">
          <thead className="border-b border-line">
            <tr>
              <th className={th}>Emisión</th>
              <th className={th}>Estado</th>
              <th className={th}>Calificación</th>
              <th className={`${th} text-right`}>Monto</th>
              <th className={`${th} text-right`}>Demanda o emitido</th>
              <th className={`${th} text-right`}>Tasa</th>
              <th className={`${th} text-right`}>Precio</th>
              <th className={th}>Fecha clave</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {bonds.map((b) => {
              const d = demandOf(b.id);
              return (
                <tr key={b.id}>
                  <td className={td}>
                    <Link href={`/admin/bonos/${b.id}`} className="font-medium text-bosque hover:underline">
                      {b.ticker}
                    </Link>
                    <span className="block text-xs text-muted">
                      {b.issuerName}, {b.name}
                    </span>
                  </td>
                  <td className={td}>
                    <StatusBadge status={b.status} />
                  </td>
                  <td className={td}>
                    <RatingBadge rating={b.rating} />
                  </td>
                  <td className={`${td} text-right tabular`}>{formatUSDCompact(b.amountCents)}</td>
                  <td className={`${td} text-right tabular`}>
                    {b.status === "offering" ? (d ? `${formatUSDCompact(d.nominalCents)} (${d.orders})` : "Sin órdenes") : b.issuedCents ? formatUSDCompact(b.issuedCents) : "—"}
                  </td>
                  <td className={`${td} text-right tabular`}>{b.rateBp === null ? "—" : `${b.couponType === "floating" ? "Ref. + " : ""}${formatRate(b.rateBp)}`}</td>
                  <td className={`${td} text-right tabular`}>{formatPrice(b.priceBp)}</td>
                  <td className={`${td} tabular text-muted`}>{b.status === "offering" ? `Cierra ${formatDate(b.offerEnd)}` : b.maturity ? `Vence ${formatDate(b.maturity)}` : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className={hint}>Total emitido vigente: {formatUSD(bonds.filter((b) => b.status === "issued").reduce((s, b) => s + b.issuedCents, 0))}.</p>
    </>
  );
}
