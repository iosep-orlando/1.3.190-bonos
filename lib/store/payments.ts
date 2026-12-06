import type { ObjectId } from "mongodb";
import { collections, type BondDoc, type WithId } from "../db";
import { civil, couponCents } from "../finance";
import { formatUSD } from "../money";
import { getReferenceBp } from "./bonds";
import { record } from "./cash";
import { notifyPayment } from "./notify";

// ---------------------------------------------------------------------------
// Automatización de pagos: acredita los cupones y las amortizaciones que ya
// vencieron. Lo dispara el admin con un botón o un cron diario (GitHub
// Actions llama a /api/pagos/procesar con CRON_SECRET); correrlo dos veces
// no paga dos veces:
//   1. scheduled → paid es un update condicional: un solo proceso gana;
//   2. el movimiento de la cuenta lleva la clave única `payment:<id>`.
// En las de tasa variable el cupón se recalcula con la referencia del día
// del pago (hasta entonces el calendario muestra una estimación).
// ---------------------------------------------------------------------------

export interface ProcessResult {
  paid: number;
  couponCents: number;
  principalCents: number;
  matured: string[];
}

export async function processDuePayments(now = new Date()): Promise<ProcessResult> {
  const { payments, bonds } = await collections();
  const today = civil(now);
  const referenceBp = await getReferenceBp();
  const due = await payments.find({ status: "scheduled", date: { $lte: today } }).sort({ date: 1 }).toArray();
  const bondCache = new Map<string, WithId<BondDoc> | null>();
  const result: ProcessResult = { paid: 0, couponCents: 0, principalCents: 0, matured: [] };

  for (const p of due) {
    const key = p.bondId.toString();
    if (!bondCache.has(key)) bondCache.set(key, await bonds.findOne({ _id: p.bondId }));
    const bond = bondCache.get(key);
    if (!bond) continue;
    const nominal = await nominalOf(p.holdingId);
    const rateBp = bond.couponType === "floating" && bond.rateBp !== null ? referenceBp + bond.rateBp : p.rateBp;
    const coupon = bond.couponType === "floating" ? couponCents(nominal, rateBp, bond.frequencyMonths) : p.couponCents;
    const won = await payments.updateOne({ _id: p._id, status: "scheduled" }, { $set: { status: "paid", paidAt: now, couponCents: coupon, rateBp } });
    if (!won.modifiedCount) continue;
    if (coupon > 0) await record({ userId: p.userId, kind: "coupon", amountCents: coupon, description: `Cupón ${bond.ticker}`, bondId: bond._id, ref: `payment:${p._id}:coupon`, at: now });
    if (p.principalCents > 0) await record({ userId: p.userId, kind: "principal", amountCents: p.principalCents, description: `Amortización ${bond.ticker} (vencimiento)`, bondId: bond._id, ref: `payment:${p._id}:principal`, at: now });
    result.paid += 1;
    result.couponCents += coupon;
    result.principalCents += p.principalCents;
    await notifyPayment(p.email, bond, p.date, coupon, p.principalCents);
  }

  // Las emisiones que ya pagaron todo pasan a vencidas.
  for (const bond of bondCache.values()) {
    if (!bond || bond.status !== "issued" || !bond.maturity || bond.maturity.getTime() > today.getTime()) continue;
    const left = await payments.countDocuments({ bondId: bond._id, status: "scheduled" });
    if (left === 0) {
      await bonds.updateOne({ _id: bond._id, status: "issued" }, { $set: { status: "matured" } });
      result.matured.push(bond.ticker);
    }
  }
  return result;
}

async function nominalOf(holdingId: ObjectId): Promise<number> {
  const { holdings } = await collections();
  return (await holdings.findOne({ _id: holdingId }))?.nominalCents ?? 0;
}

/** El calendario agregado de una emisión (para el admin): por fecha, cuánto se paga en total. */
export async function bondSchedule(bondId: ObjectId) {
  const { payments } = await collections();
  const rows = await payments
    .aggregate<{ _id: Date; couponCents: number; principalCents: number; holders: number; paid: number }>([
      { $match: { bondId } },
      {
        $group: {
          _id: "$date",
          couponCents: { $sum: "$couponCents" },
          principalCents: { $sum: "$principalCents" },
          holders: { $sum: 1 },
          paid: { $sum: { $cond: [{ $eq: ["$status", "paid"] }, 1, 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ])
    .toArray();
  return rows.map((r) => ({ date: r._id.toISOString(), couponCents: r.couponCents, principalCents: r.principalCents, holders: r.holders, paid: r.paid === r.holders }));
}

export function describeResult(r: ProcessResult): string {
  if (!r.paid) return "No había pagos vencidos.";
  return `Se acreditaron ${r.paid} pagos: ${formatUSD(r.couponCents)} de cupones y ${formatUSD(r.principalCents)} de amortizaciones.`;
}
