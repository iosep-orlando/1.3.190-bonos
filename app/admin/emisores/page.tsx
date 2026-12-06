import type { Metadata } from "next";
import { connection } from "next/server";
import ActionForm from "@/components/ActionForm";
import { RatingBadge } from "@/components/Badges";
import { buttonSecondary, input, label, linkButton, panel, select } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { RATINGS, SECTORS, ratingLabel } from "@/lib/ratings";
import { listIssuers } from "@/lib/store/bonds";

export const metadata: Metadata = { title: "Emisores" };

export default async function IssuersPage() {
  await connection();
  const issuers = await listIssuers();
  return (
    <>
      <h1 className="titulo text-5xl text-bosque">Emisores</h1>
      <p className="mt-2 max-w-2xl text-muted">Las empresas que emiten y su calificación. Un cambio de calificación se copia a todas sus emisiones y avisa a quienes las tienen.</p>

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_20rem]">
        <ul className="space-y-4">
          {issuers.map((i) => (
            <li key={i.id} className={`${panel} p-6`}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="titulo text-2xl">{i.name}</p>
                  <p className="text-sm text-muted">{i.sector}</p>
                  {i.description && <p className="mt-2 max-w-xl text-sm">{i.description}</p>}
                </div>
                <RatingBadge rating={i.rating} />
              </div>
              <details className="mt-4">
                <summary className={`${linkButton} cursor-pointer text-sm`}>Cambiar la calificación</summary>
                <ActionForm action={`/api/emisores/${i.id}/calificacion`} submit="Publicar el cambio" pendingLabel="Publicando…" done="Publicado: ya se avisó a los tenedores." className="mt-3 grid gap-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end" buttonClass={buttonSecondary}>
                  <div>
                    <label htmlFor={`rating-${i.id}`} className={label}>
                      Nueva
                    </label>
                    <select id={`rating-${i.id}`} name="rating" defaultValue={i.rating} className={select}>
                      {RATINGS.map((r) => (
                        <option key={r} value={r}>
                          {ratingLabel(r)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`note-${i.id}`} className={label}>
                      Motivo
                    </label>
                    <input id={`note-${i.id}`} name="note" className={input} placeholder="Mejora de márgenes y menor deuda" />
                  </div>
                </ActionForm>
              </details>
              <p className="mt-3 text-xs text-muted">
                Historial:{" "}
                {i.ratingHistory
                  .map((h) => `${ratingLabel(h.rating)} (${formatDate(h.at)})`)
                  .reverse()
                  .join(", ")}
              </p>
            </li>
          ))}
        </ul>
        <aside className={`${panel} self-start p-6`}>
          <h2 className="titulo text-xl">Nuevo emisor</h2>
          <ActionForm action="/api/emisores" submit="Agregar" done="Agregado." resetOnDone className="mt-4 space-y-3" buttonClass={`${buttonSecondary} w-full`}>
            <div>
              <label htmlFor="name" className={label}>
                Razón social
              </label>
              <input id="name" name="name" className={input} placeholder="Viñedos del Cerro S.A." required />
            </div>
            <div>
              <label htmlFor="sector" className={label}>
                Sector
              </label>
              <select id="sector" name="sector" className={select}>
                {SECTORS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="rating" className={label}>
                Calificación
              </label>
              <select id="rating" name="rating" defaultValue="A" className={select}>
                {RATINGS.map((r) => (
                  <option key={r} value={r}>
                    {ratingLabel(r)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="description" className={label}>
                Descripción
              </label>
              <textarea id="description" name="description" rows={3} className={input} />
            </div>
          </ActionForm>
        </aside>
      </div>
    </>
  );
}
