import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { RatingBadge } from "@/components/Badges";
import Countdown from "@/components/Countdown";
import { buttonSecondary, input, label, panel, select, td, th } from "@/components/ui";
import { FREQUENCY_LABEL, TENOR_LABEL, termLabel, type FrequencyMonths } from "@/lib/finance";
import { formatDate } from "@/lib/format";
import { formatPrice, formatRate, formatUSDCompact } from "@/lib/money";
import { RATINGS, SECTORS } from "@/lib/ratings";
import { parseScreener } from "@/lib/screener";
import { getReferenceBp, listByStatus, screen } from "@/lib/store/bonds";
import type { BondDTO } from "@/lib/types";

export default function MarketPage({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-10">
      <h1 className="titulo max-w-3xl text-5xl text-bosque">Obligaciones negociables en dólares</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted">
        Deuda de empresas argentinas, en US$. Ofertá en las licitaciones por tasa o comprá las que ya cotizan, y seguí cada cupón desde tu cartera.
      </p>
      <Suspense fallback={<p className="mt-10 text-muted">Cargando el mercado…</p>}>
        <Market searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const coupon = (b: BondDTO) =>
  b.couponType === "fixed" ? (b.rateBp === null ? "Fija, a licitar" : `${formatRate(b.rateBp)} fija`) : b.rateBp === null ? "Variable, margen a licitar" : `Ref. + ${formatRate(b.rateBp)}`;

async function Market({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  await connection();
  const params = await searchParams;
  const query = parseScreener(params);
  const [offering, result, reference] = await Promise.all([listByStatus(["offering"]), screen(query), getReferenceBp()]);
  const value = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : "");
  const filtered = Object.keys(params).some((k) => k !== "orden" && value(k));

  return (
    <>
      <section className="mt-12" aria-labelledby="licitaciones">
        <div className="hilo" />
        <h2 id="licitaciones" className="titulo mt-6 text-3xl">
          En licitación
        </h2>
        {offering.length === 0 ? (
          <p className="mt-4 text-muted">No hay licitaciones abiertas ahora.</p>
        ) : (
          <ul className="mt-6 grid gap-4 md:grid-cols-2">
            {offering.map((b) => (
              <li key={b.id} className={`${panel} flex flex-col p-6`}>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm text-muted">{b.issuerName}</p>
                    <h3 className="titulo mt-1 text-2xl">
                      {b.name} <span className="text-base text-muted tabular">{b.ticker}</span>
                    </h3>
                  </div>
                  <RatingBadge rating={b.rating} />
                </div>
                <dl className="mt-5 grid grid-cols-3 gap-4 text-sm">
                  <div>
                    <dt className="etiqueta">Monto</dt>
                    <dd className="cifra mt-1 text-2xl">{formatUSDCompact(b.amountCents)}</dd>
                  </div>
                  <div>
                    <dt className="etiqueta">Plazo</dt>
                    <dd className="mt-1.5">{termLabel(b.termMonths)}</dd>
                  </div>
                  <div>
                    <dt className="etiqueta">Cupón</dt>
                    <dd className="mt-1.5">{b.couponType === "fixed" ? "Fijo" : "Variable"}, {FREQUENCY_LABEL[b.frequencyMonths as FrequencyMonths].toLowerCase()}</dd>
                  </div>
                </dl>
                <div className="mt-6 flex items-center justify-between gap-4 border-t border-line pt-4">
                  <p className="text-sm text-muted">
                    Cierra el {formatDate(b.offerEnd)} · <Countdown to={b.offerEnd} />
                  </p>
                  <Link href={`/bonos/${b.id}`} className={buttonSecondary}>
                    Ver y ofertar
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-16" aria-labelledby="screener">
        <div className="hilo" />
        <div className="mt-6 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="screener" className="titulo text-3xl">
            Screener
          </h2>
          <p className="text-sm text-muted">Tasa de referencia de las variables: {formatRate(reference)}</p>
        </div>

        <form className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-6" method="get">
          <div className="col-span-2 md:col-span-1">
            <label htmlFor="calificacion" className={label}>
              Calificación mínima
            </label>
            <select id="calificacion" name="calificacion" defaultValue={value("calificacion")} className={select}>
              <option value="">Todas</option>
              {RATINGS.slice(0, 13).map((r) => (
                <option key={r} value={r}>
                  {r}(arg) o mejor
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tirMin" className={label}>
              TIR desde (%)
            </label>
            <input id="tirMin" name="tirMin" inputMode="decimal" defaultValue={value("tirMin")} className={input} placeholder="6" />
          </div>
          <div>
            <label htmlFor="tirMax" className={label}>
              TIR hasta (%)
            </label>
            <input id="tirMax" name="tirMax" inputMode="decimal" defaultValue={value("tirMax")} className={input} placeholder="12" />
          </div>
          <div>
            <label htmlFor="plazo" className={label}>
              Vencimiento
            </label>
            <select id="plazo" name="plazo" defaultValue={value("plazo")} className={select}>
              <option value="">Cualquiera</option>
              {(["corto", "medio", "largo"] as const).map((t) => (
                <option key={t} value={t}>
                  {TENOR_LABEL[t]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sector" className={label}>
              Sector
            </label>
            <select id="sector" name="sector" defaultValue={value("sector")} className={select}>
              <option value="">Todos</option>
              {SECTORS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="orden" className={label}>
              Ordenar por
            </label>
            <select id="orden" name="orden" defaultValue={value("orden") || "tir"} className={select}>
              <option value="tir">Mayor TIR</option>
              <option value="calificacion">Mejor calificación</option>
              <option value="vencimiento">Vencimiento más cercano</option>
            </select>
          </div>
          <div className="col-span-2 flex items-center gap-4 md:col-span-6">
            <button type="submit" className={buttonSecondary}>
              Filtrar
            </button>
            {filtered && (
              <Link href="/" className="text-sm text-muted underline underline-offset-4">
                Quitar filtros
              </Link>
            )}
            <p className="ml-auto text-sm text-muted">
              {result.bonds.length === 1 ? "1 emisión" : `${result.bonds.length} emisiones`}
            </p>
          </div>
        </form>

        <div className={`${panel} mt-6 overflow-x-auto`}>
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-line">
              <tr>
                <th className={th}>Emisión</th>
                <th className={th}>Sector</th>
                <th className={th}>Calificación</th>
                <th className={th}>Cupón</th>
                <th className={th}>Vencimiento</th>
                <th className={`${th} text-right`}>Precio</th>
                <th className={`${th} text-right`}>TIR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {result.bonds.map((b) => (
                <tr key={b.id} className="hover:bg-crema/60">
                  <td className={td}>
                    <Link href={`/bonos/${b.id}`} className="font-medium text-bosque hover:underline">
                      {b.ticker}
                    </Link>
                    <span className="block text-xs text-muted">
                      {b.issuerName}, {b.name}
                    </span>
                  </td>
                  <td className={td}>{b.sector}</td>
                  <td className={td}>
                    <RatingBadge rating={b.rating} />
                  </td>
                  <td className={`${td} tabular`}>{coupon(b)}</td>
                  <td className={`${td} tabular`}>{formatDate(b.maturity)}</td>
                  <td className={`${td} text-right tabular`}>{formatPrice(b.priceBp)}</td>
                  <td className={`${td} text-right font-medium tabular`}>{formatRate(b.ytmBp)}</td>
                </tr>
              ))}
              {result.bonds.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted">
                    Ninguna emisión cumple esos filtros. Probá con una calificación más baja o sin límite de TIR.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted">Precio limpio por cada 100 de nominal. TIR anual, con el precio de hoy; en las variables, suponiendo que la referencia no cambia.</p>
      </section>
    </>
  );
}
