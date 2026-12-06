import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import ActionForm from "@/components/ActionForm";
import { OrderBadge, RatingBadge } from "@/components/Badges";
import PortfolioChart from "@/components/PortfolioChart";
import { buttonSecondary, hint, input, label, panel, td, th } from "@/components/ui";
import { formatDate, formatMonth } from "@/lib/format";
import { formatChange, formatPrice, formatRate, formatUSD } from "@/lib/money";
import { pageUser } from "@/lib/page-auth";
import { portfolio } from "@/lib/store/portfolio";

export const metadata: Metadata = { title: "Cartera" };

export default function PortfolioPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-10">
      <Suspense fallback={<p className="text-muted">Cargando tu cartera…</p>}>
        <Portfolio />
      </Suspense>
    </main>
  );
}

const MOVEMENT_LABEL = { deposit: "Depósito", purchase: "Compra", coupon: "Cupón", principal: "Capital" } as const;

async function Portfolio() {
  const caller = await pageUser("/cartera");
  const p = await portfolio(caller);
  const total = p.marketValueCents + p.cashCents;
  const gain = p.marketValueCents + p.receivedCents - p.costCents;
  const gainBp = p.costCents ? Math.round((gain / p.costCents) * 10_000) : 0;
  const maxUpcoming = Math.max(1, ...p.upcoming.map((u) => u.couponCents + u.principalCents));

  return (
    <>
      <section aria-labelledby="patrimonio" className="grid gap-10 lg:grid-cols-[1fr_20rem]">
        <div>
          <p id="patrimonio" className="text-muted">
            Patrimonio de {caller.email}
          </p>
          <p className="cifra mt-3 text-7xl text-bosque" data-testid="patrimonio">
            {formatUSD(total)}
          </p>
          <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-4 text-sm sm:grid-cols-4">
            <div>
              <dt className="etiqueta">En bonos, a precio de hoy</dt>
              <dd className="mt-1 text-lg tabular">{formatUSD(p.marketValueCents)}</dd>
            </div>
            <div>
              <dt className="etiqueta">Efectivo disponible</dt>
              <dd className="mt-1 text-lg tabular" data-testid="disponible">
                {formatUSD(p.availableCents)}
              </dd>
            </div>
            <div>
              <dt className="etiqueta">En licitaciones</dt>
              <dd className="mt-1 text-lg tabular">{formatUSD(p.committedCents)}</dd>
            </div>
            <div>
              <dt className="etiqueta">Cobrado (cupones y capital)</dt>
              <dd className="mt-1 text-lg tabular" data-testid="cobrado">
                {formatUSD(p.receivedCents)}
              </dd>
            </div>
          </dl>
          {p.costCents > 0 && (
            <p className="mt-4 text-sm">
              Resultado total:{" "}
              <strong className={gain >= 0 ? "text-sube" : "text-baja"}>
                {gain >= 0 ? "+" : "−"}
                {formatUSD(Math.abs(gain))} ({formatChange(gainBp)})
              </strong>{" "}
              <span className="text-muted">sobre {formatUSD(p.costCents)} invertidos, con cobros y valor de mercado.</span>
            </p>
          )}
        </div>
        <div className={`${panel} p-6`}>
          <h2 className="titulo text-xl">Depositar fondos</h2>
          <p className="mt-1 text-sm text-muted">Dinero simulado, para practicar.</p>
          <ActionForm action="/api/cartera/deposito" submit="Depositar" pendingLabel="Depositando…" done="Listo: ya está en tu efectivo." resetOnDone className="mt-4 space-y-3" buttonClass={`${buttonSecondary} w-full`}>
            <div>
              <label htmlFor="amount" className={label}>
                Monto (US$)
              </label>
              <input id="amount" name="amount" inputMode="decimal" className={input} placeholder="50.000" required />
              <p className={hint}>Hasta US$ 1.000.000 por depósito.</p>
            </div>
          </ActionForm>
        </div>
      </section>

      <section aria-labelledby="historia" className="mt-14">
        <div className="hilo" />
        <h2 id="historia" className="titulo mt-6 text-2xl">
          Patrimonio, último año
        </h2>
        <p className="mt-1 text-sm text-muted">Bonos a precio de cada fin de mes, más el efectivo. Comprar o cobrar un vencimiento no lo mueve; los cupones, los precios y los depósitos, sí.</p>
        <div className="mt-4">
          <PortfolioChart history={p.history} />
        </div>
      </section>

      <section aria-labelledby="cobros" className="mt-14 grid gap-10 lg:grid-cols-2">
        <div>
          <div className="hilo" />
          <h2 id="cobros" className="titulo mt-6 text-2xl">
            Próximos cobros
          </h2>
          {p.upcoming.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No tenés cobros en los próximos 12 meses.</p>
          ) : (
            <ul className="mt-4 space-y-2 text-sm" aria-label="Cobros por mes, próximos 12 meses">
              {p.upcoming.map((u) => {
                const amount = u.couponCents + u.principalCents;
                return (
                  <li key={u.month} className="grid grid-cols-[5.5rem_1fr_7.5rem] items-center gap-3">
                    <span className="text-muted">{formatMonth(u.month)}</span>
                    <span className="flex h-3 overflow-hidden rounded-r-sm">
                      <span className="bg-bosque" style={{ width: `${(u.couponCents / maxUpcoming) * 100}%` }} />
                      {u.principalCents > 0 && <span className="ml-0.5 bg-laton" style={{ width: `${(u.principalCents / maxUpcoming) * 100}%` }} />}
                    </span>
                    <span className="text-right tabular">{formatUSD(amount)}</span>
                  </li>
                );
              })}
            </ul>
          )}
          {p.upcoming.some((u) => u.principalCents > 0) && (
            <p className="mt-3 flex gap-4 text-xs text-muted">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-3 rounded-sm bg-bosque" /> Cupones
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-3 rounded-sm bg-laton" /> Devolución de capital
              </span>
            </p>
          )}
        </div>
        <div>
          <div className="hilo" />
          <h2 className="titulo mt-6 text-2xl">Calendario</h2>
          {p.nextPayments.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Cuando tengas bonos, acá vas a ver cada pago.</p>
          ) : (
            <ul className="mt-4 divide-y divide-line text-sm">
              {p.nextPayments.map((n) => (
                <li key={n.id} className="flex items-baseline justify-between gap-4 py-2">
                  <span className="w-28 text-muted tabular">{formatDate(n.date)}</span>
                  <Link href={`/bonos/${n.bondId}`} className="font-medium text-bosque hover:underline">
                    {n.ticker}
                  </Link>
                  <span className="ml-auto text-muted">{n.principalCents ? "Cupón y capital" : "Cupón"}</span>
                  <span className="w-28 text-right tabular">{formatUSD(n.couponCents + n.principalCents)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section aria-labelledby="tenencias" className="mt-14">
        <div className="hilo" />
        <h2 id="tenencias" className="titulo mt-6 text-2xl">
          Tenencias
        </h2>
        {p.holdings.length === 0 ? (
          <p className="mt-3 text-sm text-muted">
            Todavía no tenés bonos.{" "}
            <Link href="/" className="text-bosque underline underline-offset-4">
              Mirá el mercado
            </Link>{" "}
            para ofertar en una licitación o comprar una que ya cotiza.
          </p>
        ) : (
          <div className={`${panel} mt-4 overflow-x-auto`}>
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b border-line">
                <tr>
                  <th className={th}>Emisión</th>
                  <th className={th}>Calificación</th>
                  <th className={`${th} text-right`}>Nominal</th>
                  <th className={`${th} text-right`}>Precio</th>
                  <th className={`${th} text-right`}>Valor</th>
                  <th className={`${th} text-right`}>TIR</th>
                  <th className={`${th} text-right`}>Peso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {p.holdings.map((h) => (
                  <tr key={h.bondId}>
                    <td className={td}>
                      <Link href={`/bonos/${h.bondId}`} className="font-medium text-bosque hover:underline">
                        {h.ticker}
                      </Link>
                      <span className="block text-xs text-muted">{h.issuerName}</span>
                    </td>
                    <td className={td}>
                      <RatingBadge rating={h.rating} />
                    </td>
                    <td className={`${td} text-right tabular`}>{formatUSD(h.nominalCents)}</td>
                    <td className={`${td} text-right tabular`}>{formatPrice(h.priceBp)}</td>
                    <td className={`${td} text-right font-medium tabular`}>{formatUSD(h.marketValueCents)}</td>
                    <td className={`${td} text-right tabular`}>{formatRate(h.ytmBp)}</td>
                    <td className={`${td} text-right tabular`}>{formatRate(h.weightBp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {p.orders.length > 0 && (
        <section aria-labelledby="ordenes" className="mt-14">
          <div className="hilo" />
          <h2 id="ordenes" className="titulo mt-6 text-2xl">
            Órdenes en licitaciones
          </h2>
          <ul className="mt-4 divide-y divide-line text-sm">
            {p.orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-baseline justify-between gap-3 py-2.5">
                <Link href={`/bonos/${o.bondId}`} className="font-medium text-bosque hover:underline">
                  {o.ticker}
                </Link>
                <span className="tabular">
                  {formatUSD(o.nominalCents)} a {formatRate(o.bidBp)}
                </span>
                <span className="ml-auto text-muted tabular">{o.status === "allocated" ? `Adjudicado ${formatUSD(o.allocatedCents)}` : ""}</span>
                <OrderBadge status={o.status} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="movimientos" className="mt-14">
        <div className="hilo" />
        <h2 id="movimientos" className="titulo mt-6 text-2xl">
          Movimientos de efectivo
        </h2>
        {p.movements.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Empezá con un depósito simulado.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line text-sm">
            {p.movements.map((m) => (
              <li key={m.id} className="flex items-baseline gap-4 py-2">
                <span className="w-28 shrink-0 text-muted tabular">{formatDate(m.at)}</span>
                <span className="w-16 shrink-0 text-muted">{MOVEMENT_LABEL[m.kind]}</span>
                <span className="min-w-0 flex-1 truncate">{m.description}</span>
                <span className={`shrink-0 tabular ${m.amountCents > 0 ? "text-sube" : ""}`}>
                  {m.amountCents > 0 ? "+" : "−"}
                  {formatUSD(Math.abs(m.amountCents))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
