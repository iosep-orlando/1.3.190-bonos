import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import ActionForm from "@/components/ActionForm";
import AdjudicatePanel from "@/components/AdjudicatePanel";
import { CovenantBadge, OrderBadge, RatingBadge, StatusBadge } from "@/components/Badges";
import BondChart from "@/components/BondChart";
import DemandChart from "@/components/DemandChart";
import { buttonDanger, buttonSecondary, input, label, linkButton, panel, select, td, th } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { civil, termLabel } from "@/lib/finance";
import { formatDate, formatDateTime } from "@/lib/format";
import { formatPrice, formatRate, formatUSD, formatUSDCompact } from "@/lib/money";
import { bookOf } from "@/lib/store/book";
import { bondToDTO, complianceOf, getBondDoc, getReferenceBp, priceHistory } from "@/lib/store/bonds";
import { bondDocuments, CATEGORY_LABEL, UPLOAD_CATEGORIES } from "@/lib/store/documents";
import { bondSchedule } from "@/lib/store/payments";

export const metadata: Metadata = { title: "Administrar emisión" };

export default async function AdminBondPage({ params }: PageProps<"/admin/bonos/[id]">) {
  await connection();
  const { id } = await params;
  const doc = await getBondDoc(id).catch((error) => {
    if (error instanceof ApiError) notFound();
    throw error;
  });
  const reference = await getReferenceBp();
  const bond = bondToDTO(doc, reference);
  const [book, prices, schedule, documents] = await Promise.all([bookOf(id), priceHistory(doc._id), bondSchedule(doc._id), bondDocuments(doc._id)]);
  const compliance = complianceOf(doc);
  const today = civil(new Date()).getTime();
  const fixed = bond.couponType === "fixed";

  return (
    <>
      <nav className="text-sm text-muted">
        <Link href="/admin" className="hover:underline">
          Emisiones
        </Link>{" "}
        / <span className="tabular">{bond.ticker}</span>
      </nav>
      <header className="mt-4 flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="text-muted">{bond.issuerName}</p>
          <h1 className="titulo text-5xl text-bosque">
            {bond.name} <span className="text-2xl text-muted tabular">{bond.ticker}</span>
          </h1>
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted">
            <StatusBadge status={bond.status} />
            <RatingBadge rating={bond.rating} />
            {fixed ? "Cupón fijo" : "Cupón variable"}, {termLabel(bond.termMonths)}, cada {bond.frequencyMonths} meses
          </p>
        </div>
        <Link href={`/bonos/${bond.id}`} className={linkButton}>
          Ver como inversor
        </Link>
      </header>

      {bond.status === "offering" && (
        <section aria-labelledby="libro" className="mt-10 grid gap-10 lg:grid-cols-[1fr_22rem]">
          <div className="min-w-0">
            <h2 id="libro" className="titulo text-3xl">
              Libro de órdenes
            </h2>
            <dl className="mt-4 flex flex-wrap gap-10">
              <div>
                <dt className="etiqueta">Monto a licitar</dt>
                <dd className="cifra mt-2 text-4xl">{formatUSDCompact(bond.amountCents)}</dd>
              </div>
              <div>
                <dt className="etiqueta">Demanda</dt>
                <dd className="cifra mt-2 text-4xl" data-testid="demanda">
                  {formatUSDCompact(book.demandCents)}
                </dd>
              </div>
              <div>
                <dt className="etiqueta">Cobertura</dt>
                <dd className="cifra mt-2 text-4xl">{(book.coverBp / 10_000).toLocaleString("es-AR", { maximumFractionDigits: 2 })}×</dd>
              </div>
              <div>
                <dt className="etiqueta">Cierre</dt>
                <dd className="mt-3">{formatDateTime(bond.offerEnd)}</dd>
              </div>
            </dl>
            <div className="mt-8">
              <p className="mb-3 text-sm text-muted">{fixed ? "Tasa pedida" : "Margen pedido"} y demanda acumulada contra el monto (línea punteada). En verde, lo que entra con el corte sugerido.</p>
              <DemandChart curve={book.curve} amountCents={bond.amountCents} cutoffBp={book.clearingBp} />
            </div>
            <div className={`${panel} mt-8 overflow-x-auto`}>
              <table className="w-full text-sm">
                <thead className="border-b border-line">
                  <tr>
                    <th className={th}>Inversor</th>
                    <th className={`${th} text-right`}>Nominal</th>
                    <th className={`${th} text-right`}>{fixed ? "Tasa mínima" : "Margen mínimo"}</th>
                    <th className={th}>Cargada</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {book.orders.map((o) => (
                    <tr key={o.id}>
                      <td className={td}>{o.email}</td>
                      <td className={`${td} text-right tabular`}>{formatUSD(o.nominalCents)}</td>
                      <td className={`${td} text-right tabular`}>{formatRate(o.bidBp)}</td>
                      <td className={`${td} text-muted`}>{formatDateTime(o.createdAt)}</td>
                    </tr>
                  ))}
                  {book.orders.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-muted">
                        Todavía no hay órdenes.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <aside className="space-y-6 lg:sticky lg:top-6 lg:self-start">
            <AdjudicatePanel bondId={bond.id} fixed={fixed} curve={book.curve} clearingBp={book.clearingBp} amountCents={bond.amountCents} />
            <div className={`${panel} p-6`}>
              <p className="text-sm text-muted">Si la demanda no conviene, la licitación se puede declarar desierta: no se emite y se libera el efectivo de todos.</p>
              <ActionForm action={`/api/emisiones/${bond.id}/desierta`} submit="Declarar desierta" pendingLabel="Cerrando…" confirm="¿Declarar desierta la licitación? No se emite nada y no se puede deshacer." className="mt-4" buttonClass={`${buttonDanger} w-full`} />
            </div>
          </aside>
        </section>
      )}

      {bond.status !== "offering" && (
        <>
          <section className="mt-10 grid gap-10 lg:grid-cols-[1fr_22rem]">
            <div className="min-w-0">
              <h2 className="titulo text-3xl">Resultado de la licitación</h2>
              {bond.status === "void" ? (
                <p className="mt-3 text-muted">Desierta: no se emitió.</p>
              ) : (
                <dl className="mt-4 flex flex-wrap gap-10">
                  <div>
                    <dt className="etiqueta">{fixed ? "Tasa de corte" : "Margen de corte"}</dt>
                    <dd className="cifra mt-2 text-4xl text-bosque">{formatRate(bond.rateBp)}</dd>
                  </div>
                  <div>
                    <dt className="etiqueta">Emitido</dt>
                    <dd className="cifra mt-2 text-4xl">{formatUSDCompact(bond.issuedCents)}</dd>
                  </div>
                  <div>
                    <dt className="etiqueta">Precio</dt>
                    <dd className="cifra mt-2 text-4xl" data-testid="precio-admin">
                      {formatPrice(bond.priceBp)}
                    </dd>
                  </div>
                  <div>
                    <dt className="etiqueta">TIR</dt>
                    <dd className="cifra mt-2 text-4xl">{formatRate(bond.ytmBp)}</dd>
                  </div>
                </dl>
              )}
              {prices.length > 0 && (
                <div className="mt-8">
                  <BondChart prices={prices} />
                </div>
              )}
            </div>
            {bond.status === "issued" && (
              <aside className={`${panel} self-start p-6`}>
                <h2 className="titulo text-xl">Nuevo precio de mercado</h2>
                <p className="mt-1 text-sm text-muted">Precio limpio por cada 100 de nominal. Recalcula la TIR y avisa a los tenedores si el movimiento supera su umbral.</p>
                <ActionForm action={`/api/emisiones/${bond.id}/precio`} submit="Publicar precio" pendingLabel="Publicando…" done="Precio publicado." className="mt-4 flex items-end gap-3" buttonClass={buttonSecondary}>
                  <div>
                    <label htmlFor="price" className={label}>
                      Precio
                    </label>
                    <input id="price" name="price" inputMode="decimal" className={`${input} w-28`} placeholder={formatPrice(bond.priceBp)} required />
                  </div>
                </ActionForm>
              </aside>
            )}
          </section>

          {book.orders.length > 0 && (
            <section className="mt-12">
              <div className="hilo" />
              <h2 className="titulo mt-6 text-2xl">Adjudicaciones</h2>
              <div className={`${panel} mt-4 overflow-x-auto`}>
                <table className="w-full text-sm">
                  <thead className="border-b border-line">
                    <tr>
                      <th className={th}>Inversor</th>
                      <th className={`${th} text-right`}>Pedido</th>
                      <th className={`${th} text-right`}>{fixed ? "Tasa pedida" : "Margen pedido"}</th>
                      <th className={`${th} text-right`}>Adjudicado</th>
                      <th className={th}>Resultado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {book.orders.map((o) => (
                      <tr key={o.id}>
                        <td className={td}>{o.email}</td>
                        <td className={`${td} text-right tabular`}>{formatUSD(o.nominalCents)}</td>
                        <td className={`${td} text-right tabular`}>{formatRate(o.bidBp)}</td>
                        <td className={`${td} text-right font-medium tabular`}>{formatUSD(o.allocatedCents)}</td>
                        <td className={td}>
                          <OrderBadge status={o.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {schedule.length > 0 && (
            <section className="mt-12">
              <div className="hilo" />
              <div className="mt-6 flex flex-wrap items-baseline justify-between gap-4">
                <h2 className="titulo text-2xl">Calendario de pagos</h2>
                <ActionForm action="/api/pagos/procesar" submit="Acreditar pagos vencidos" pendingLabel="Acreditando…" done="Pagos procesados." className="flex items-center gap-3" buttonClass={buttonSecondary} />
              </div>
              <div className={`${panel} mt-4 overflow-x-auto`}>
                <table className="w-full text-sm">
                  <thead className="border-b border-line">
                    <tr>
                      <th className={th}>Fecha</th>
                      <th className={`${th} text-right`}>Cupones</th>
                      <th className={`${th} text-right`}>Amortización</th>
                      <th className={`${th} text-right`}>Tenedores</th>
                      <th className={th}>Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {schedule.map((s) => (
                      <tr key={s.date}>
                        <td className={`${td} tabular`}>{formatDate(s.date)}</td>
                        <td className={`${td} text-right tabular`}>{formatUSD(s.couponCents)}</td>
                        <td className={`${td} text-right tabular`}>{s.principalCents ? formatUSD(s.principalCents) : "—"}</td>
                        <td className={`${td} text-right tabular`}>{s.holders}</td>
                        <td className={td}>{s.paid ? <span className="text-sube">Pagado</span> : new Date(s.date).getTime() <= today ? <span className="text-aviso">Vencido, sin acreditar</span> : <span className="text-muted">Programado</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      <section className="mt-12 grid gap-10 lg:grid-cols-2">
        <div>
          <div className="hilo" />
          <h2 className="titulo mt-6 text-2xl">Covenants</h2>
          {compliance.covenants.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Esta emisión no tiene covenants.</p>
          ) : (
            <ul className="mt-4 divide-y divide-line text-sm">
              {compliance.covenants.map((c, i) => (
                <li key={c.text} className="py-3">
                  <div className="flex justify-between gap-4">
                    <span>{c.text}</span>
                    <CovenantBadge status={c.status} />
                  </div>
                  <ActionForm action={`/api/emisiones/${bond.id}/covenants`} submit="Registrar revisión" pendingLabel="…" className="mt-2 flex items-center gap-3" buttonClass={`${linkButton} text-xs`}>
                    <input type="hidden" name="index" value={i} />
                    <select name="status" defaultValue={c.status} aria-label={`Estado de «${c.text}»`} className="w-40 rounded-md border border-line bg-white px-2 py-1 text-sm">
                      <option value="cumple">Cumple</option>
                      <option value="en-revision">En revisión</option>
                      <option value="incumple">Incumple</option>
                    </select>
                    <span className="text-xs text-muted">{c.reviewedAt ? `Revisado el ${formatDate(c.reviewedAt)}` : "Sin revisar"}</span>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
          {compliance.useOfFunds.length > 0 && (
            <>
              <h3 className="titulo mt-8 text-xl">Uso de los fondos</h3>
              <ul className="mt-2 text-sm">
                {compliance.useOfFunds.map((u) => (
                  <li key={u.concept} className="flex justify-between border-b border-line py-1.5">
                    <span>{u.concept}</span>
                    <span className="tabular">{formatRate(u.pctBp)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div>
          <div className="hilo" />
          <h2 className="titulo mt-6 text-2xl">Documentos y reportes</h2>
          <ul className="mt-4 divide-y divide-line text-sm">
            {documents.map((d) => (
              <li key={d.id} className="flex items-baseline justify-between gap-4 py-2.5">
                <a href={`/api/documentos/${d.id}`} className="font-medium text-bosque hover:underline">
                  {d.title}
                </a>
                <span className="text-xs text-muted">
                  {CATEGORY_LABEL[d.category]}, {formatDate(d.createdAt)}
                </span>
              </li>
            ))}
            {documents.length === 0 && <li className="py-2.5 text-muted">Todavía no hay documentos.</li>}
          </ul>
          <ActionForm action={`/api/emisiones/${bond.id}/documentos`} multipart submit="Subir PDF" pendingLabel="Subiendo…" done="Subido." resetOnDone className={`${panel} mt-6 grid gap-3 p-5 sm:grid-cols-2`} buttonClass={`${buttonSecondary} sm:col-span-2 sm:justify-self-start`}>
            <div>
              <label htmlFor="category" className={label}>
                Tipo
              </label>
              <select id="category" name="category" className={select}>
                {UPLOAD_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABEL[c]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="title" className={label}>
                Título
              </label>
              <input id="title" name="title" className={input} placeholder="Prospecto definitivo" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="file" className={label}>
                Archivo (PDF, hasta 5 MB)
              </label>
              <input id="file" name="file" type="file" accept="application/pdf" className="text-sm" required />
            </div>
          </ActionForm>
          {bond.issueDate && (
            <ActionForm action={`/api/emisiones/${bond.id}/reporte`} submit="Generar reporte de pagos (PDF)" pendingLabel="Generando…" done="Reporte generado: está en la lista." className="mt-4" buttonClass={buttonSecondary} />
          )}
        </div>
      </section>
    </>
  );
}
