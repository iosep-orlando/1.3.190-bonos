import type { Caller } from "../auth";
import { collections, type BondDoc, type WithId } from "../db";
import { addMonths, civil } from "../finance";
import type { HoldingDTO, MovementDTO, PaymentDTO, PortfolioDTO } from "../types";
import { myOrders } from "./book";
import { availableCash, cashBalance, committed } from "./cash";
import { positions } from "./positions";

// ---------------------------------------------------------------------------
// El tablero del inversor: valor de mercado, próximos cobros (agregados por
// mes en MongoDB), rendimiento histórico y movimientos.
// ---------------------------------------------------------------------------

export function paymentToDTO(p: { _id: { toString(): string }; bondId: { toString(): string }; date: Date; couponCents: number; principalCents: number; status: "scheduled" | "paid"; rateBp: number }, ticker: string): PaymentDTO {
  return { id: p._id.toString(), bondId: p.bondId.toString(), ticker, date: p.date.toISOString(), couponCents: p.couponCents, principalCents: p.principalCents, status: p.status, rateBp: p.rateBp };
}

export async function portfolio(caller: Caller, now = new Date()): Promise<PortfolioDTO> {
  const { bonds, payments, movements, holdings, prices } = await collections();
  const userId = caller.userId;
  const [cash, held, available, pos, orders] = await Promise.all([cashBalance(userId), committed(userId), availableCash(userId), positions(userId), myOrders(caller)]);
  const bondDocs = await bonds.find({ _id: { $in: pos.map((p) => p.bondId) } }).toArray();
  const byId = new Map<string, WithId<BondDoc>>(bondDocs.map((b) => [b._id.toString(), b]));

  // Tenencias vivas a precio de hoy.
  const live = pos
    .map((p) => ({ p, b: byId.get(p.bondId.toString())! }))
    .filter(({ b }) => b && b.status === "issued")
    .map(({ p, b }) => ({ p, b, value: Math.round((p.nominalCents * (b.priceBp ?? 10_000)) / 10_000) }));
  const marketValueCents = live.reduce((s, x) => s + x.value, 0);
  const holdingsDTO: HoldingDTO[] = live
    .map(({ p, b, value }) => ({
      bondId: b._id.toString(),
      ticker: b.ticker,
      bondName: b.name,
      issuerName: b.issuerName,
      rating: b.rating,
      status: b.status,
      nominalCents: p.nominalCents,
      costCents: p.costCents,
      priceBp: b.priceBp,
      ytmBp: b.ytmBp,
      marketValueCents: value,
      weightBp: marketValueCents ? Math.round((value / marketValueCents) * 10_000) : 0,
    }))
    .sort((a, b) => b.marketValueCents - a.marketValueCents);

  // Próximos cobros: los 12 meses que vienen, agrupados por mes en MongoDB.
  const today = civil(now);
  const upcomingRows = await payments
    .aggregate<{ _id: string; couponCents: number; principalCents: number }>([
      { $match: { userId, status: "scheduled", date: { $gt: today, $lte: addMonths(today, 12) } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$date" } }, couponCents: { $sum: "$couponCents" }, principalCents: { $sum: "$principalCents" } } },
      { $sort: { _id: 1 } },
    ])
    .toArray();
  const nextDocs = await payments.find({ userId, status: "scheduled" }).sort({ date: 1 }).limit(8).toArray();
  const tickerOf = (id: { toString(): string }) => byId.get(id.toString())?.ticker ?? "—";

  // Lo cobrado: cupones y amortizaciones.
  const received = await movements.find({ userId, kind: { $in: ["coupon", "principal"] } }).sort({ at: 1 }).toArray();
  const receivedCents = received.reduce((s, m) => s + m.amountCents, 0);
  const costCents = pos.reduce((s, p) => s + p.costCents, 0);

  // Rendimiento histórico: el valor de la cartera a fin de cada mes del último año,
  // con el último precio de cada emisión hasta esa fecha.
  const lots = await holdings.find({ userId }).toArray();
  const allMovements = await movements.find({ userId }).sort({ at: 1 }).toArray();
  const priceDocs = await prices.find({ bondId: { $in: pos.map((p) => p.bondId) } }).sort({ at: 1 }).toArray();
  const history: PortfolioDTO["history"] = [];
  for (let i = 11; i >= 0; i--) {
    const end = i === 0 ? now : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i + 1, 0, 23, 59));
    let value = 0;
    for (const lot of lots) {
      const b = byId.get(lot.bondId.toString());
      if (!b || lot.acquiredAt > end || (b.maturity && b.maturity <= end && b.status === "matured")) continue;
      const last = priceDocs.filter((p) => p.bondId.equals(lot.bondId) && p.at <= end).at(-1);
      value += Math.round((lot.nominalCents * (last?.priceBp ?? lot.priceBp)) / 10_000);
    }
    history.push({
      month: end.toISOString(),
      valueCents: value,
      cashCents: allMovements.filter((m) => m.at <= end).reduce((s, m) => s + m.amountCents, 0),
      receivedCents: received.filter((m) => m.at <= end).reduce((s, m) => s + m.amountCents, 0),
    });
  }

  const movementDocs = await movements.find({ userId }).sort({ at: -1 }).limit(30).toArray();
  const movementsDTO: MovementDTO[] = movementDocs.map((m) => ({ id: m._id.toString(), kind: m.kind, amountCents: m.amountCents, description: m.description, at: m.at.toISOString() }));

  return {
    cashCents: cash,
    availableCents: available,
    committedCents: held,
    marketValueCents,
    costCents,
    receivedCents,
    holdings: holdingsDTO,
    upcoming: upcomingRows.map((r) => ({ month: `${r._id}-15T12:00:00.000Z`, couponCents: r.couponCents, principalCents: r.principalCents })),
    nextPayments: nextDocs.map((p) => paymentToDTO(p, tickerOf(p.bondId))),
    history,
    orders: orders.filter((o) => o.status === "pending" || Date.now() - new Date(o.createdAt).getTime() < 90 * 24 * 60 * 60 * 1000),
    movements: movementsDTO,
  };
}

/** Lo que tiene un inversor de una emisión (para la página del bono). */
export async function myPosition(caller: Caller, bondId: import("mongodb").ObjectId) {
  const { holdings, payments } = await collections();
  const lots = await holdings.find({ userId: caller.userId, bondId }).toArray();
  const nominalCents = lots.reduce((s, l) => s + l.nominalCents, 0);
  const next = await payments.find({ userId: caller.userId, bondId, status: "scheduled" }).sort({ date: 1 }).limit(1).toArray();
  return { nominalCents, next: next[0] ? paymentToDTO(next[0], "") : null };
}
