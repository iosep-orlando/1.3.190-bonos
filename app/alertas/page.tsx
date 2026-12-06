import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import ActionForm from "@/components/ActionForm";
import { buttonSecondary, hint, input, label, linkButton, panel } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { formatPrice } from "@/lib/money";
import { pageUser } from "@/lib/page-auth";
import { myAlerts } from "@/lib/store/alerts";

export const metadata: Metadata = { title: "Alertas" };

export default function AlertsPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-10">
      <h1 className="titulo text-5xl text-bosque">Alertas</h1>
      <p className="mt-3 max-w-2xl text-muted">Te avisamos acá y por mail cuando cambia la calificación de un emisor que tenés, cuando un precio se mueve más de lo que elegiste o cuando un emisor pesa demasiado en tu cartera.</p>
      <Suspense fallback={<p className="mt-8 text-muted">Cargando…</p>}>
        <Alerts />
      </Suspense>
    </main>
  );
}

const KIND_LABEL = { rating: "Calificación", price: "Precio", rebalance: "Rebalanceo" } as const;

async function Alerts() {
  const caller = await pageUser("/alertas");
  const { alerts, unread, settings } = await myAlerts(caller);
  return (
    <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_20rem]">
      <section aria-label="Tus alertas">
        <div className="flex items-baseline justify-between">
          <p className="text-sm text-muted">{unread === 0 ? "Todo leído." : unread === 1 ? "1 sin leer." : `${unread} sin leer.`}</p>
          {unread > 0 && (
            <ActionForm action="/api/alertas" submit="Marcar todas como leídas" pendingLabel="Marcando…" className="" buttonClass={`${linkButton} text-sm`}>
              <input type="hidden" name="id" value="all" />
            </ActionForm>
          )}
        </div>
        {alerts.length === 0 ? (
          <p className={`${panel} mt-4 p-8 text-center text-muted`}>Todavía no hay alertas. Llegan cuando tengas bonos y algo cambie.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {alerts.map((a) => (
              <li key={a.id} className={`${panel} flex gap-4 p-5 ${a.read ? "opacity-70" : "border-l-4 border-l-laton"}`}>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted">
                    {KIND_LABEL[a.kind]}, {formatDateTime(a.createdAt)}
                  </p>
                  <p className="titulo mt-1 text-xl">{a.title}</p>
                  <p className="mt-1 text-sm text-muted">{a.body}</p>
                  {a.bondId && (
                    <Link href={`/bonos/${a.bondId}`} className={`${linkButton} mt-2 inline-block text-sm`}>
                      Ver la emisión
                    </Link>
                  )}
                </div>
                {!a.read && (
                  <ActionForm action="/api/alertas" submit="Leída" pendingLabel="…" className="shrink-0" buttonClass={`${linkButton} text-xs`}>
                    <input type="hidden" name="id" value={a.id} />
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <aside className={`${panel} self-start p-6`}>
        <h2 className="titulo text-xl">Cuándo avisarte</h2>
        <ActionForm action="/api/alertas" method="PUT" submit="Guardar" done="Guardado." className="mt-4 space-y-4" buttonClass={`${buttonSecondary} w-full`}>
          <div>
            <label htmlFor="priceMove" className={label}>
              Variación de precio (%)
            </label>
            <input id="priceMove" name="priceMove" inputMode="decimal" defaultValue={formatPrice(settings.priceMoveBp)} className={input} />
            <p className={hint}>Aviso cuando un bono tuyo sube o baja al menos esto en un cambio de precio.</p>
          </div>
          <div>
            <label htmlFor="maxIssuerWeight" className={label}>
              Peso máximo por emisor (%)
            </label>
            <input id="maxIssuerWeight" name="maxIssuerWeight" inputMode="decimal" defaultValue={formatPrice(settings.maxIssuerWeightBp)} className={input} />
            <p className={hint}>Si un emisor pasa este peso en tu cartera, te sugerimos rebalancear.</p>
          </div>
        </ActionForm>
      </aside>
    </div>
  );
}
