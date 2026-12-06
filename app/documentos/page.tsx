import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import ActionForm from "@/components/ActionForm";
import { buttonSecondary, label, panel, select } from "@/components/ui";
import { collections } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { pageUser } from "@/lib/page-auth";
import { bondDocuments, CATEGORY_LABEL, myDocuments } from "@/lib/store/documents";
import { positions } from "@/lib/store/positions";

export const metadata: Metadata = { title: "Documentos" };

export default function DocumentsPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-10">
      <h1 className="titulo text-5xl text-bosque">Documentos</h1>
      <p className="mt-3 max-w-2xl text-muted">Tus constancias de cobros para la declaración de impuestos y los documentos de las emisiones que tenés.</p>
      <Suspense fallback={<p className="mt-8 text-muted">Cargando…</p>}>
        <Documents />
      </Suspense>
    </main>
  );
}

const kb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024)).toLocaleString("es-AR")} KB`;

async function Documents() {
  const caller = await pageUser("/documentos");
  const [mine, pos] = await Promise.all([myDocuments(caller), positions(caller.userId)]);
  const { bonds } = await collections();
  const held = await bonds.find({ _id: { $in: pos.map((p) => p.bondId) } }).sort({ ticker: 1 }).toArray();
  const perBond = await Promise.all(held.map(async (b) => ({ bond: b, docs: (await bondDocuments(b._id)).filter((d) => d.category !== "reporte") })));
  const year = new Date().getUTCFullYear();

  return (
    <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-12">
        <section aria-labelledby="fiscales">
          <h2 id="fiscales" className="titulo text-2xl">
            Constancias de cobros
          </h2>
          {mine.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Generá la del año que necesites: incluye cada cupón y cada devolución de capital que cobraste.</p>
          ) : (
            <ul className="mt-4 divide-y divide-line text-sm">
              {mine.map((d) => (
                <li key={d.id} className="flex items-baseline justify-between gap-4 py-2.5">
                  <a href={`/api/documentos/${d.id}`} className="font-medium text-bosque hover:underline">
                    {d.title}
                  </a>
                  <span className="text-xs text-muted">
                    PDF, {kb(d.size)}, generada el {formatDate(d.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="emisiones">
          <h2 id="emisiones" className="titulo text-2xl">
            De tus emisiones
          </h2>
          {perBond.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Cuando tengas bonos, acá vas a tener sus prospectos y reportes.</p>
          ) : (
            perBond.map(({ bond, docs }) => (
              <div key={bond._id.toString()} className="mt-5">
                <p className="font-medium">
                  <Link href={`/bonos/${bond._id}`} className="text-bosque hover:underline">
                    {bond.ticker}
                  </Link>{" "}
                  <span className="text-muted">{bond.issuerName}</span>
                </p>
                {docs.length === 0 ? (
                  <p className="mt-1 text-sm text-muted">Sin documentos publicados.</p>
                ) : (
                  <ul className="mt-1 divide-y divide-line text-sm">
                    {docs.map((d) => (
                      <li key={d.id} className="flex items-baseline justify-between gap-4 py-2">
                        <a href={`/api/documentos/${d.id}`} className="text-bosque hover:underline">
                          {d.title}
                        </a>
                        <span className="text-xs text-muted">{CATEGORY_LABEL[d.category]}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))
          )}
        </section>
      </div>
      <aside className={`${panel} self-start p-6`}>
        <h2 className="titulo text-xl">Nueva constancia</h2>
        <ActionForm action="/api/documentos/fiscal" submit="Generar PDF" pendingLabel="Generando…" done="Lista: está en la lista de constancias." className="mt-4 space-y-4" buttonClass={`${buttonSecondary} w-full`}>
          <div>
            <label htmlFor="year" className={label}>
              Año
            </label>
            <select id="year" name="year" defaultValue={year} className={select}>
              {[year, year - 1, year - 2].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </ActionForm>
      </aside>
    </div>
  );
}
