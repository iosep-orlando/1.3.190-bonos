import type { ObjectId } from "mongodb";
import { collections } from "../db";

// ---------------------------------------------------------------------------
// Lo que tiene cada inversor: el nominal vivo por emisión, sumado en MongoDB
// con un pipeline (lotes → emisión). Los lotes de emisiones vencidas ya se
// cobraron: no cuentan.
// ---------------------------------------------------------------------------

export interface Position {
  bondId: ObjectId;
  nominalCents: number;
  costCents: number;
}

export async function positions(userId: ObjectId): Promise<Position[]> {
  const { holdings } = await collections();
  return holdings
    .aggregate<{ _id: ObjectId; nominalCents: number; costCents: number }>([
      { $match: { userId } },
      { $group: { _id: "$bondId", nominalCents: { $sum: "$nominalCents" }, costCents: { $sum: "$costCents" } } },
    ])
    .toArray()
    .then((rows) => rows.map((r) => ({ bondId: r._id, nominalCents: r.nominalCents, costCents: r.costCents })));
}

/** Valor de mercado (nominal × precio limpio) por emisor, de mayor a menor. */
export async function positionsByIssuer(userId: ObjectId): Promise<{ total: number; byIssuer: { issuerId: ObjectId; issuerName: string; valueCents: number }[] }> {
  const { bonds } = await collections();
  const list = await positions(userId);
  const docs = await bonds.find({ _id: { $in: list.map((p) => p.bondId) }, status: "issued" }).toArray();
  const byIssuer = new Map<string, { issuerId: ObjectId; issuerName: string; valueCents: number }>();
  for (const b of docs) {
    const p = list.find((x) => x.bondId.equals(b._id))!;
    const value = Math.round((p.nominalCents * (b.priceBp ?? 10_000)) / 10_000);
    const entry = byIssuer.get(b.issuerId.toString()) ?? { issuerId: b.issuerId, issuerName: b.issuerName, valueCents: 0 };
    entry.valueCents += value;
    byIssuer.set(b.issuerId.toString(), entry);
  }
  const sorted = [...byIssuer.values()].sort((a, b) => b.valueCents - a.valueCents);
  return { total: sorted.reduce((s, x) => s + x.valueCents, 0), byIssuer: sorted };
}
