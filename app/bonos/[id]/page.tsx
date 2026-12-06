import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import BondChart from "@/components/BondChart";
import { CovenantBadge, RatingBadge, StatusBadge } from "@/components/Badges";
import BuyPanel from "@/components/BuyPanel";
import Countdown from "@/components/Countdown";
import OrderPanel from "@/components/OrderPanel";
import { button, buttonSecondary, panel, td, th } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { AuthError, requireUser, type Caller } from "@/lib/auth";
import { civil, FREQUENCY_LABEL, termLabel, type FrequencyMonths } from "@/lib/finance";
import { formatDate } from "@/lib/format";
import { formatPrice, formatRate, formatUSD, formatUSDCompact } from "@/lib/money";
import { ratingLabel } from "@/lib/ratings";
import { myOrders } from "@/lib/store/book";
import { bondToDTO, complianceOf, getBondDoc, getReferenceBp, issuerToDTO, priceHistory } from "@/lib/store/bonds";
import { availableCash } from "@/lib/store/cash";
import { bondDocuments, CATEGORY_LABEL } from "@/lib/store/documents";
import { scheduleFor } from "@/lib/store/lots";
import { myPosition } from "@/lib/store/portfolio";
import { collections } from "@/lib/db";

export const metadata: Metadata = { title: "Emisión" };

export default function BondPage({ params }: PageProps<"/bonos/[id]">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-8">
      <Suspense fallback={<p className="text-muted">Cargando la emisión…</p>}>
        <Bond params={params} />
      </Suspense>
    </main>
  );
}

async function viewer(): Promise<Caller | null> {
  try {
    return await requireUser();
  } catch (error) {
    if (error instanceof AuthError) return null;
    throw error;
  }
}

async function Bond({ params }: { params: PageProps<"/bonos/[id]">["params"] }) {
  await connection();
  const { id } = await params;
  const doc = await getBondDoc(id).catch((error) => {
    if (error instanceof ApiError) notFound();
    throw error;
  });
  const reference = await getReferenceBp();
  const bond = bondToDTO(doc, reference);
  const { issuers } = await collections();
  const issuer = issuerToDTO((await issuers.findOne({ _id: doc.issuerId }))!);
  const [prices, documents, caller] = await Promise.all([priceHistory(doc._id), bondDocuments(doc._id), viewer()]);
  const compliance = complianceOf(doc);
  const today = civil(new Date());
  const flow = doc.issueDate ? scheduleFor(doc, 100_000, doc.issueDate, reference) : [];
  const nPayments = (doc.termMonths / doc.frequencyMonths) | 0;

  const user = caller?.role === "user" ? caller : null;
  const [cash, position, orders] = user ? await Promise.all([availableCash(user.userId), myPosition(user, doc._id), myOrders(user)]) : [0, null, []];
  const myBondOrders = orders.filter((o) => o.bondId === bond.id);
  const rateLabel = bond.couponType === "fixed" ? "Tasa del cupón" : "Margen sobre la referencia";

  return (
    <>
      <nav aria-label="Ruta" className="text-sm text-muted">
        <Link href="/" className="hover:text-bosque hover:underline">
          Mercado
        </Link>{" "}
        / <span className="tabular">{bond.ticker}</span>
      </nav>

      <header className="mt-6 flex flex-wrap items-end justify-between gap-8">
        <div>
          <p className="text-muted">{bond.issuerName}</p>
          <h1 className="titulo mt-1 text-5xl text-bosque">
            {bond.name} <span className="text-2xl text-muted tabular">{bond.ticker}</span>
          </h1>
          <p className="mt-3 flex flex-wrap items-center gap-2">
            <StatusBadge status={bond.status} />
            <RatingBadge rating={bond.rating} />
            <span className="text-sm text-muted">{bond.sector}</span>
          </p>
        </div>
        {bond.status === "issued" ? (
          <div className="flex gap-10">
            <div>
              <p className="etiqueta">Precio</p>
              <p className="cifra mt-2 text-5xl" data-testid="precio">
                {formatPrice(bond.priceBp)}
              </p>
            </div>
            <div>
              <p className="etiqueta">TIR</p>
              <p className="cifra mt-2 text-5xl text-bosque" data-testid="tir">
                {formatRate(bond.ytmBp)}
              </p>
            </div>
          </div>
        ) : bond.status === "offering" ? (
          <div>
            <p className="etiqueta">Monto a licitar</p>
            <p className="cifra mt-2 text-5xl">{formatUSDCompact(bond.amountCents)}</p>
            <p className="mt-2 text-sm text-muted">
              Cierra el {formatDate(bond.offerEnd)}, <Countdown to={bond.offerEnd} />
            </p>
          </div>
        ) : null}
      </header>

      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-12">
          <section aria-labelledby="ficha">
            <h2 id="ficha" className="titulo text-2xl">
              Ficha técnica
            </h2>
            <dl className="ficha mt-3 text-sm">
              {[
                ["Emisor", bond.issuerName],
                ["Calificación", ratingLabel(bond.rating)],
                ["Moneda", "Dólares (US$)"],
                ["Tipo de cupón", bond.couponType === "fixed" ? "Fijo" : "Variable: referencia + margen"],
                [rateLabel, bond.rateBp === null ? "Se define en la licitación" : formatRate(bond.rateBp)],
                ...(bond.couponType === "floating" && bond.currentCouponBp !== null ? [["Cupón vigente", `${formatRate(bond.currentCouponBp)} (referencia ${formatRate(reference)})`]] : []),
                ["Frecuencia de pago", `${FREQUENCY_LABEL[bond.frequencyMonths as FrequencyMonths]} (${nPayments} cupones)`],
                ["Plazo", termLabel(bond.termMonths)],
                ["Emisión", bond.issueDate ? formatDate(bond.issueDate) : "Al adjudicar"],
                ["Vencimiento", bond.maturity ? formatDate(bond.maturity) : `${termLabel(bond.termMonths)} desde la emisión`],
                ["Amortización", "Íntegra al vencimiento (bullet)"],
                [bond.status === "offering" ? "Monto a licitar" : "Valor nominal emitido", formatUSD(bond.status === "offering" ? bond.amountCents : bond.issuedCents)],
                ["Precio de emisión", "100 % (a la par)"],
                ["Orden mínima", formatUSD(bond.minOrderCents)],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <span className="puntos" aria-hidden />
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          {prices.length > 0 && (
            <section aria-labelledby="precio-h">
              <h2 id="precio-h" className="titulo text-2xl">
                Precio
              </h2>
              <div className="mt-4">
                <BondChart prices={prices} />
              </div>
            </section>
          )}

          {flow.length > 0 && (
            <section aria-labelledby="flujo">
              <h2 id="flujo" className="titulo text-2xl">
                Flujo de pagos por US$ 1.000 de nominal
              </h2>
              {bond.couponType === "floating" && <p className="mt-2 text-sm text-muted">Los cupones futuros están estimados con la referencia de hoy; cada uno se fija el día del pago.</p>}
              <div className={`${panel} mt-4 overflow-x-auto`}>
                <table className="w-full text-sm">
                  <thead className="border-b border-line">
                    <tr>
                      <th className={th}>Fecha</th>
                      <th className={`${th} text-right`}>Cupón</th>
                      <th className={`${th} text-right`}>Capital</th>
                      <th className={`${th} text-right`}>Total</th>
                      <th className={th} />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {flow.map((p) => {
                      const paid = p.date.getTime() <= today.getTime();
                      return (
                        <tr key={p.date.toISOString()} className={paid ? "text-muted" : ""}>
                          <td className={`${td} tabular`}>{formatDate(p.date.toISOString())}</td>
                          <td className={`${td} text-right tabular`}>{formatUSD(p.couponCents)}</td>
                          <td className={`${td} text-right tabular`}>{p.principalCents ? formatUSD(p.principalCents) : "—"}</td>
                          <td className={`${td} text-right font-medium tabular`}>{formatUSD(p.couponCents + p.principalCents)}</td>
                          <td className={`${td} text-xs`}>{paid ? "Pagado" : ""}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section aria-labelledby="fondos" className="grid gap-10 md:grid-cols-2">
            <div>
              <h2 id="fondos" className="titulo text-2xl">
                Uso de los fondos
              </h2>
              {compliance.useOfFunds.length === 0 ? (
                <p className="mt-3 text-sm text-muted">El emisor no detalló el destino de los fondos.</p>
              ) : (
                <ul className="mt-4 space-y-3 text-sm">
                  {compliance.useOfFunds.map((u) => (
                    <li key={u.concept}>
                      <div className="flex justify-between gap-3">
                        <span>{u.concept}</span>
                        <span className="tabular">{formatRate(u.pctBp)}</span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-line/60">
                        <div className="h-1.5 rounded-full bg-bosque" style={{ width: `${u.pctBp / 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h2 className="titulo text-2xl">Covenants</h2>
              {compliance.covenants.length === 0 ? (
                <p className="mt-3 text-sm text-muted">Sin compromisos financieros.</p>
              ) : (
                <ul className="mt-4 divide-y divide-line text-sm">
                  {compliance.covenants.map((c) => (
                    <li key={c.text} className="flex justify-between gap-4 py-2.5">
                      <span>{c.text}</span>
                      <CovenantBadge status={c.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section aria-labelledby="calificacion" className="grid gap-10 md:grid-cols-2">
            <div>
              <h2 id="calificacion" className="titulo text-2xl">
                Historial de calificación
              </h2>
              <ol className="mt-4 space-y-3 text-sm">
                {[...issuer.ratingHistory].reverse().map((h) => (
                  <li key={h.at} className="flex items-baseline gap-3">
                    <span className="w-24 shrink-0 text-muted tabular">{formatDate(h.at)}</span>
                    <RatingBadge rating={h.rating} />
                    <span className="text-muted">{h.note}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div>
              <h2 className="titulo text-2xl">Documentos</h2>
              {documents.filter((d) => d.category !== "reporte").length === 0 ? (
                <p className="mt-3 text-sm text-muted">Todavía no hay documentos publicados.</p>
              ) : (
                <ul className="mt-4 divide-y divide-line text-sm">
                  {documents
                    .filter((d) => d.category !== "reporte")
                    .map((d) => (
                      <li key={d.id} className="flex items-baseline justify-between gap-4 py-2.5">
                        {caller ? (
                          <a href={`/api/documentos/${d.id}`} className="font-medium text-bosque hover:underline">
                            {d.title}
                          </a>
                        ) : (
                          <span>{d.title}</span>
                        )}
                        <span className="text-xs text-muted">
                          {CATEGORY_LABEL[d.category]}, {formatDate(d.createdAt)}
                        </span>
                      </li>
                    ))}
                </ul>
              )}
              {!caller && documents.length > 0 && <p className="mt-2 text-xs text-muted">Entrá para descargarlos.</p>}
            </div>
          </section>
        </div>

        <aside className="order-first lg:order-none lg:sticky lg:top-6 lg:self-start">
          {!caller ? (
            <div className={`${panel} p-6`}>
              <p className="titulo text-xl">Para invertir, entrá con tu email</p>
              <p className="mt-2 text-sm text-muted">Sin contraseña. Si es tu primera vez, se abre tu cuenta con efectivo simulado.</p>
              <Link href={`/login?next=${encodeURIComponent(`/bonos/${bond.id}`)}`} className={`${button} mt-5 w-full`}>
                Entrar
              </Link>
            </div>
          ) : caller.role === "admin" ? (
            <div className={`${panel} p-6`}>
              <p className="text-sm text-muted">Estás como admin: no invertís.</p>
              <Link href={`/admin/bonos/${bond.id}`} className={`${buttonSecondary} mt-4 w-full`}>
                Administrar esta emisión
              </Link>
            </div>
          ) : bond.status === "offering" ? (
            <OrderPanel bond={bond} availableCents={cash} orders={myBondOrders} />
          ) : bond.status === "issued" ? (
            <BuyPanel bond={bond} availableCents={cash} heldCents={position?.nominalCents ?? 0} nextPayment={position?.next ?? null} />
          ) : (
            <div className={`${panel} p-6 text-sm text-muted`}>{bond.status === "matured" ? "Esta emisión ya venció y pagó todo." : "La licitación quedó desierta: no se emitió."}</div>
          )}
        </aside>
      </div>
    </>
  );
}
