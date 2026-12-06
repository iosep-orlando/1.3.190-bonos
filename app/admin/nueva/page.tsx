import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { button, hint, input, label, panel, select } from "@/components/ui";
import { FREQUENCIES, FREQUENCY_LABEL, TERMS_MONTHS, termLabel } from "@/lib/finance";
import { toLocalInput } from "@/lib/format";
import { ratingLabel } from "@/lib/ratings";
import { listIssuers } from "@/lib/store/bonds";

export const metadata: Metadata = { title: "Nueva emisión" };

/** Por defecto la licitación cierra en 3 días, a las 18:00 de Buenos Aires. */
function defaultOfferEnd(now: Date): Date {
  const end = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
  end.setUTCHours(21, 0, 0, 0);
  return end;
}

export default async function NewBondPage() {
  await connection();
  const issuers = await listIssuers();
  const end = defaultOfferEnd(new Date());
  return (
    <>
      <nav className="text-sm text-muted">
        <Link href="/admin" className="hover:underline">
          Emisiones
        </Link>{" "}
        / Nueva
      </nav>
      <h1 className="titulo mt-4 text-5xl text-bosque">Estructurar una emisión</h1>
      <p className="mt-2 max-w-2xl text-muted">Se emite en dólares, a la par, con amortización íntegra al vencimiento. La tasa (o el margen, si es variable) la define la licitación.</p>
      {issuers.length === 0 ? (
        <p className="mt-8">
          Primero{" "}
          <Link href="/admin/emisores" className="text-bosque underline">
            cargá un emisor
          </Link>
          .
        </p>
      ) : (
        <ActionForm action="/api/emisiones" submit="Abrir la licitación" pendingLabel="Creando…" redirectTo="/admin/bonos/:bond.id" className={`${panel} mt-8 grid gap-5 p-8 md:grid-cols-2`} buttonClass={`${button} md:col-span-2 md:justify-self-start`}>
          <div className="md:col-span-2">
            <label htmlFor="issuerId" className={label}>
              Emisor
            </label>
            <select id="issuerId" name="issuerId" className={select} required>
              {issuers.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}, {i.sector}, {ratingLabel(i.rating)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="name" className={label}>
              Nombre
            </label>
            <input id="name" name="name" className={input} placeholder="ON Clase 4" required />
          </div>
          <div>
            <label htmlFor="ticker" className={label}>
              Ticker
            </label>
            <input id="ticker" name="ticker" className={`${input} uppercase`} placeholder="ECB4O" required />
            <p className={hint}>De 3 a 8 letras o números.</p>
          </div>
          <div>
            <label htmlFor="couponType" className={label}>
              Cupón
            </label>
            <select id="couponType" name="couponType" className={select}>
              <option value="fixed">Fijo: se licita la tasa</option>
              <option value="floating">Variable: se licita el margen sobre la referencia</option>
            </select>
          </div>
          <div>
            <label htmlFor="frequencyMonths" className={label}>
              Frecuencia de pago
            </label>
            <select id="frequencyMonths" name="frequencyMonths" defaultValue="6" className={select}>
              {FREQUENCIES.map((f) => (
                <option key={f} value={f}>
                  {FREQUENCY_LABEL[f]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="termMonths" className={label}>
              Plazo
            </label>
            <select id="termMonths" name="termMonths" defaultValue="36" className={select}>
              {TERMS_MONTHS.map((t) => (
                <option key={t} value={t}>
                  {termLabel(t)} {t <= 24 ? "(corto)" : t <= 60 ? "(medio)" : "(largo)"}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="offerEnd" className={label}>
              Cierre de la licitación (hora de Buenos Aires)
            </label>
            <input id="offerEnd" name="offerEnd" type="datetime-local" defaultValue={toLocalInput(end)} className={input} required />
          </div>
          <div>
            <label htmlFor="amount" className={label}>
              Monto a licitar (US$)
            </label>
            <input id="amount" name="amount" inputMode="numeric" className={input} placeholder="5.000.000" required />
          </div>
          <div>
            <label htmlFor="minOrder" className={label}>
              Orden mínima (US$)
            </label>
            <input id="minOrder" name="minOrder" inputMode="numeric" defaultValue="1.000" className={input} required />
          </div>
          <div>
            <label htmlFor="useOfFunds" className={label}>
              Uso de los fondos
            </label>
            <textarea id="useOfFunds" name="useOfFunds" rows={4} className={input} placeholder={"Ampliación de planta 60 %\nCapital de trabajo 40 %"} />
            <p className={hint}>Una línea por destino, con su porcentaje. Tienen que sumar 100 %.</p>
          </div>
          <div>
            <label htmlFor="covenants" className={label}>
              Covenants
            </label>
            <textarea id="covenants" name="covenants" rows={4} className={input} placeholder={"Deuda neta / EBITDA menor a 3,0\nNo distribuir dividendos con atrasos"} />
            <p className={hint}>Uno por línea, hasta 10.</p>
          </div>
        </ActionForm>
      )}
    </>
  );
}
