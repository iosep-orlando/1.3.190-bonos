import { formatRate, formatUSDCompact } from "@/lib/money";

/**
 * La curva del libro: una barra por tasa con lo pedido a esa tasa, y la
 * demanda acumulada contra el monto de la emisión. La barra del corte que
 * cubre el monto va en verde bosque; las de arriba del corte, apagadas.
 */
export default function DemandChart({
  curve,
  amountCents,
  cutoffBp,
}: {
  curve: { bidBp: number; nominalCents: number; cumulativeCents: number; orders: number }[];
  amountCents: number;
  cutoffBp: number | null;
}) {
  if (!curve.length) return <p className="text-sm text-muted">Todavía no hay órdenes en el libro.</p>;
  const max = Math.max(amountCents, curve.at(-1)!.cumulativeCents);
  return (
    <figure>
      <div className="space-y-2" role="table" aria-label="Demanda por tasa">
        <div role="row" className="grid grid-cols-[4.5rem_1fr_7rem] gap-3 text-xs text-muted">
          <span role="columnheader">Tasa</span>
          <span role="columnheader">Pedido a esa tasa y acumulado</span>
          <span role="columnheader" className="text-right">Acumulado</span>
        </div>
        {curve.map((l) => {
          const inside = cutoffBp === null || l.bidBp <= cutoffBp;
          return (
            <div role="row" key={l.bidBp} className="grid grid-cols-[4.5rem_1fr_7rem] items-center gap-3 text-sm">
              <span role="cell" className={`tabular ${l.bidBp === cutoffBp ? "font-semibold text-bosque" : ""}`}>
                {formatRate(l.bidBp)}
              </span>
              <span role="cell" className="relative h-5">
                {/* Acumulado (fondo) y lo pedido a esa tasa (frente), sobre la misma escala. */}
                <span className="absolute inset-y-0 left-0 rounded-r-sm bg-bosque/10" style={{ width: `${(l.cumulativeCents / max) * 100}%` }} />
                <span
                  className={`absolute inset-y-1 rounded-r-sm ${inside ? "bg-bosque" : "bg-muted/40"}`}
                  style={{ left: `${((l.cumulativeCents - l.nominalCents) / max) * 100}%`, width: `max(2px, calc(${(l.nominalCents / max) * 100}% - 2px))` }}
                />
                <span aria-hidden className="absolute -inset-y-1 border-l border-dashed border-laton" style={{ left: `${(amountCents / max) * 100}%` }} />
              </span>
              <span role="cell" className="text-right tabular text-muted">
                {formatUSDCompact(l.cumulativeCents)}
              </span>
            </div>
          );
        })}
      </div>
      <div className="relative mt-2 grid grid-cols-[4.5rem_1fr_7rem] gap-3">
        <span />
        <span className="relative h-5 text-xs text-aviso">
          <span className="absolute top-0 -translate-x-1/2 whitespace-nowrap" style={{ left: `${Math.min(Math.max((amountCents / max) * 100, 12), 88)}%` }}>
            Monto: {formatUSDCompact(amountCents)}
          </span>
        </span>
        <span />
      </div>
    </figure>
  );
}
