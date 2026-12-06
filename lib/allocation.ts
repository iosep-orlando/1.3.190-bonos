// ---------------------------------------------------------------------------
// Licitación por tasa (bookbuilding), como en las ON argentinas: el precio de
// emisión es la par (100 %) y cada orden dice la tasa mínima que acepta. Se
// ordenan de la menor tasa a la mayor y se aceptan hasta cubrir el monto:
// la tasa de la última orden aceptada es la tasa de corte, y TODOS los
// adjudicados cobran esa tasa (subasta holandesa).
//
// Las órdenes por debajo del corte reciben todo lo pedido; las que piden
// exactamente el corte se prorratean con lo que queda (método del mayor
// resto, en dólares enteros: nunca sobra ni falta un dólar); las de arriba
// quedan afuera.
// ---------------------------------------------------------------------------

/** Las adjudicaciones van en dólares enteros: 100 centavos. */
export const UNIT_CENTS = 100;

export interface BookOrder {
  id: string;
  nominalCents: number;
  bidBp: number;
  createdAt: Date;
}

export interface Allocation {
  id: string;
  allocatedCents: number;
}

export interface AuctionResult {
  cutoffBp: number | null;
  issuedCents: number;
  allocations: Allocation[];
}

/** La demanda acumulada por tasa, de la más baja a la más alta (la curva del libro). */
export function demandCurve(orders: BookOrder[]): { bidBp: number; nominalCents: number; cumulativeCents: number; orders: number }[] {
  const byBid = new Map<number, { nominalCents: number; orders: number }>();
  for (const o of orders) {
    const level = byBid.get(o.bidBp) ?? { nominalCents: 0, orders: 0 };
    level.nominalCents += o.nominalCents;
    level.orders += 1;
    byBid.set(o.bidBp, level);
  }
  let cumulative = 0;
  return [...byBid.entries()]
    .sort(([a], [b]) => a - b)
    .map(([bidBp, level]) => ({ bidBp, ...level, cumulativeCents: (cumulative += level.nominalCents) }));
}

/** La tasa de corte que cubre el monto (la que sugiere el sistema), o la más alta si no se cubre. */
export function clearingBp(orders: BookOrder[], amountCents: number): number | null {
  const curve = demandCurve(orders);
  if (!curve.length) return null;
  return (curve.find((l) => l.cumulativeCents >= amountCents) ?? curve[curve.length - 1]).bidBp;
}

/**
 * Adjudica con la tasa de corte que elige el emisor (`cutoffBp`). Si elige
 * una más baja que la que cubre el monto, emite menos: es la decisión de
 * precio del bookbuilding (pagar menos tasa a cambio de colocar menos).
 */
export function allocate(orders: BookOrder[], amountCents: number, cutoffBp: number): AuctionResult {
  const zero = orders.map((o) => ({ id: o.id, allocatedCents: 0 }));
  const inside = orders.filter((o) => o.bidBp <= cutoffBp);
  if (!inside.length || amountCents <= 0) return { cutoffBp: null, issuedCents: 0, allocations: zero };

  const result = new Map<string, number>();
  const below = inside.filter((o) => o.bidBp < cutoffBp);
  const atCut = inside.filter((o) => o.bidBp === cutoffBp).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  let remaining = amountCents;

  // Por debajo del corte: todo, mientras alcance (si el emisor bajó el corte
  // hasta un nivel que ya no cubre, igual alcanza: es menos demanda).
  for (const o of below.sort((a, b) => a.bidBp - b.bidBp || a.createdAt.getTime() - b.createdAt.getTime())) {
    const take = Math.min(o.nominalCents, remaining);
    result.set(o.id, take);
    remaining -= take;
  }

  // En el corte: prorrata en dólares enteros, con el mayor resto.
  const demandAtCut = atCut.reduce((s, o) => s + o.nominalCents, 0);
  if (demandAtCut <= remaining) {
    for (const o of atCut) result.set(o.id, o.nominalCents);
    remaining -= demandAtCut;
  } else if (remaining > 0) {
    const units = Math.floor(remaining / UNIT_CENTS);
    const shares = atCut.map((o) => {
      const exact = (o.nominalCents / UNIT_CENTS) * (units / (demandAtCut / UNIT_CENTS));
      return { o, base: Math.floor(exact), rest: exact - Math.floor(exact) };
    });
    let left = units - shares.reduce((s, x) => s + x.base, 0);
    // Los dólares que sobran: a los restos más grandes; si empatan, a la orden más antigua.
    const order = [...shares].sort((a, b) => b.rest - a.rest || a.o.createdAt.getTime() - b.o.createdAt.getTime());
    for (const s of order) {
      if (left <= 0) break;
      s.base += 1;
      left -= 1;
    }
    for (const s of shares) result.set(s.o.id, s.base * UNIT_CENTS);
    remaining -= units * UNIT_CENTS;
  }

  const allocations = orders.map((o) => ({ id: o.id, allocatedCents: result.get(o.id) ?? 0 }));
  const issuedCents = allocations.reduce((s, a) => s + a.allocatedCents, 0);
  return { cutoffBp: issuedCents > 0 ? cutoffBp : null, issuedCents, allocations };
}
