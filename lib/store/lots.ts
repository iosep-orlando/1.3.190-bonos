import type { ObjectId } from "mongodb";
import { collections, isDuplicateKey, type BondDoc, type PaymentDoc, type WithId } from "../db";
import { civil, couponCents, paymentDates } from "../finance";
import { currentCouponBp } from "./bonds";

// ---------------------------------------------------------------------------
// Un lote de una tenencia y sus pagos programados. El calendario se guarda
// (no se calcula al vuelo): el tablero, los próximos cobros y el proceso de
// pagos leen la colección `payments` directamente.
// ---------------------------------------------------------------------------

export interface NewLot {
  bond: WithId<BondDoc>;
  userId: ObjectId;
  email: string;
  nominalCents: number;
  source: "primary" | "secondary";
  priceBp: number;
  accruedCents: number;
  costCents: number;
  at: Date;
  ref: string;
  referenceBp: number;
}

/** Los pagos que le tocan a un nominal desde `from` (sin incluir ese día) hasta el vencimiento. */
export function scheduleFor(bond: BondDoc, nominalCents: number, from: Date, referenceBp: number): { date: Date; couponCents: number; principalCents: number; rateBp: number }[] {
  if (!bond.issueDate || !bond.maturity) return [];
  const rateBp = currentCouponBp(bond, referenceBp) ?? 0;
  const dates = paymentDates(bond.issueDate, bond.maturity, bond.frequencyMonths).filter((d) => d.getTime() > civil(from).getTime());
  return dates.map((date, i) => ({
    date,
    couponCents: couponCents(nominalCents, rateBp, bond.frequencyMonths),
    principalCents: i === dates.length - 1 ? nominalCents : 0,
    rateBp,
  }));
}

/** Crea el lote y su calendario. Idempotente: el mismo `ref` no crea dos lotes. */
export async function createLot(lot: NewLot): Promise<ObjectId | null> {
  const { holdings, payments } = await collections();
  let holdingId: ObjectId;
  try {
    ({ insertedId: holdingId } = await holdings.insertOne({
      userId: lot.userId,
      bondId: lot.bond._id,
      nominalCents: lot.nominalCents,
      source: lot.source,
      priceBp: lot.priceBp,
      accruedCents: lot.accruedCents,
      costCents: lot.costCents,
      acquiredAt: lot.at,
      ref: lot.ref,
    }));
  } catch (error) {
    if (isDuplicateKey(error)) return null;
    throw error;
  }
  const docs: PaymentDoc[] = scheduleFor(lot.bond, lot.nominalCents, lot.at, lot.referenceBp).map((p) => ({
    bondId: lot.bond._id,
    holdingId,
    userId: lot.userId,
    email: lot.email,
    ...p,
    status: "scheduled",
    paidAt: null,
  }));
  if (docs.length) await payments.insertMany(docs);
  return holdingId;
}
