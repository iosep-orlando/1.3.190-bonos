import { ObjectId, type Filter } from "mongodb";
import { ApiError } from "../api";
import { collections, isDuplicateKey, toObjectId, type BondDoc, type IssuerDoc, type WithId } from "../db";
import { addMonths, civil, tenorRange, yieldBpForCleanPrice, type Tenor } from "../finance";
import { ratingRank, type Rating, type Sector } from "../ratings";
import type { BondDTO, BondStatus, ComplianceDTO, IssuerDTO } from "../types";
import type { NewBond } from "../validation";

// ---------------------------------------------------------------------------
// Emisiones: alta, screener, detalle, tasa de referencia y precio.
// ---------------------------------------------------------------------------

/** La tasa de referencia de las variables (una SOFR simulada): la fija el admin. */
export const DEFAULT_REFERENCE_BP = 430;

export async function getReferenceBp(): Promise<number> {
  const { settings } = await collections();
  return (await settings.findOne({ _id: "reference" }))?.rateBp ?? DEFAULT_REFERENCE_BP;
}

export async function setReferenceBp(rateBp: number): Promise<number> {
  const { settings, bonds } = await collections();
  await settings.updateOne({ _id: "reference" }, { $set: { rateBp, updatedAt: new Date() } }, { upsert: true });
  // Las TIR de las variables dependen de la referencia: se recalculan.
  const floating = await bonds.find({ status: "issued", couponType: "floating" }).toArray();
  for (const b of floating) await bonds.updateOne({ _id: b._id }, { $set: { ytmBp: ytmOf(b, b.priceBp!, rateBp, new Date()) } });
  return rateBp;
}

/** La tasa anual que paga hoy: la fija, o referencia + margen. */
export function currentCouponBp(bond: Pick<BondDoc, "couponType" | "rateBp">, referenceBp: number): number | null {
  if (bond.rateBp === null) return null;
  return bond.couponType === "fixed" ? bond.rateBp : referenceBp + bond.rateBp;
}

export function ytmOf(bond: WithId<BondDoc>, priceBp: number, referenceBp: number, at: Date): number | null {
  const coupon = currentCouponBp(bond, referenceBp);
  if (coupon === null || !bond.issueDate || !bond.maturity) return null;
  return yieldBpForCleanPrice({ issueDate: bond.issueDate, maturity: bond.maturity, frequencyMonths: bond.frequencyMonths, couponBp: coupon }, priceBp, at);
}

export function bondToDTO(b: WithId<BondDoc>, referenceBp: number): BondDTO {
  return {
    id: b._id.toString(),
    ticker: b.ticker,
    name: b.name,
    issuerId: b.issuerId.toString(),
    issuerName: b.issuerName,
    sector: b.sector,
    rating: b.rating,
    couponType: b.couponType,
    rateBp: b.rateBp,
    frequencyMonths: b.frequencyMonths,
    termMonths: b.termMonths,
    amountCents: b.amountCents,
    issuedCents: b.issuedCents,
    minOrderCents: b.minOrderCents,
    offerEnd: b.offerEnd.toISOString(),
    issueDate: b.issueDate?.toISOString() ?? null,
    maturity: b.maturity?.toISOString() ?? null,
    status: b.status,
    priceBp: b.priceBp,
    ytmBp: b.ytmBp,
    currentCouponBp: currentCouponBp(b, referenceBp),
  };
}

export function issuerToDTO(i: WithId<IssuerDoc>): IssuerDTO {
  return {
    id: i._id.toString(),
    name: i.name,
    sector: i.sector,
    rating: i.rating,
    description: i.description,
    ratingHistory: i.ratingHistory.map((h) => ({ rating: h.rating, at: h.at.toISOString(), note: h.note })),
  };
}

export async function getBondDoc(id: string): Promise<WithId<BondDoc>> {
  const _id = toObjectId(id);
  const { bonds } = await collections();
  const bond = _id && (await bonds.findOne({ _id }));
  if (!bond) throw new ApiError(404, "No existe esa emisión.");
  return bond;
}

export async function getBond(id: string): Promise<BondDTO> {
  return bondToDTO(await getBondDoc(id), await getReferenceBp());
}

export async function listIssuers(): Promise<IssuerDTO[]> {
  const { issuers } = await collections();
  return (await issuers.find({}).sort({ name: 1 }).toArray()).map(issuerToDTO);
}

export async function getIssuer(id: string): Promise<IssuerDTO> {
  const _id = toObjectId(id);
  const { issuers } = await collections();
  const issuer = _id && (await issuers.findOne({ _id }));
  if (!issuer) throw new ApiError(404, "No existe ese emisor.");
  return issuerToDTO(issuer);
}

export async function createIssuer(input: { name: string; sector: Sector; rating: Rating; description: string }): Promise<IssuerDTO> {
  const { issuers } = await collections();
  const now = new Date();
  const doc: IssuerDoc = { ...input, ratingHistory: [{ rating: input.rating, at: now, note: "Calificación inicial" }], createdAt: now };
  try {
    const { insertedId } = await issuers.insertOne(doc);
    return issuerToDTO({ _id: insertedId, ...doc });
  } catch (error) {
    if (isDuplicateKey(error)) throw new ApiError(409, "Ya hay un emisor con ese nombre.");
    throw error;
  }
}

/** Alta de una emisión: queda en licitación hasta que el admin adjudica. */
export async function createBond(input: NewBond): Promise<BondDTO> {
  const { issuers, bonds } = await collections();
  const issuer = await issuers.findOne({ _id: input.issuerId });
  if (!issuer) throw new ApiError(404, "No existe ese emisor.");
  const doc: BondDoc = {
    issuerId: issuer._id,
    issuerName: issuer.name,
    sector: issuer.sector,
    rating: issuer.rating,
    ratingRank: ratingRank(issuer.rating),
    ticker: input.ticker,
    name: input.name,
    couponType: input.couponType,
    rateBp: null,
    frequencyMonths: input.frequencyMonths,
    termMonths: input.termMonths,
    amountCents: input.amountCents,
    issuedCents: 0,
    minOrderCents: input.minOrderCents,
    offerEnd: input.offerEnd,
    issueDate: null,
    maturity: null,
    status: "offering",
    priceBp: null,
    ytmBp: null,
    useOfFunds: input.useOfFunds,
    covenants: input.covenants.map((text) => ({ text, status: "cumple", reviewedAt: null })),
    createdAt: new Date(),
    adjudicatedAt: null,
  };
  try {
    const { insertedId } = await bonds.insertOne(doc);
    return bondToDTO({ _id: insertedId, ...doc }, await getReferenceBp());
  } catch (error) {
    if (isDuplicateKey(error)) throw new ApiError(409, `Ya hay una emisión con el ticker ${input.ticker}.`);
    throw error;
  }
}

export interface ScreenerQuery {
  maxRatingRank?: number;
  minYtmBp?: number;
  maxYtmBp?: number;
  tenor?: Tenor;
  sectors?: Sector[];
  sort?: "ytm" | "rating" | "maturity";
}

/**
 * El screener: emisiones que cotizan, filtradas en MongoDB (no en memoria)
 * por calificación, TIR, vencimiento y sector, con un pipeline de agregación
 * que también trae cuánto nominal hay en circulación por sector.
 */
export async function screen(q: ScreenerQuery, at = new Date()): Promise<{ bonds: BondDTO[]; sectors: { sector: Sector; count: number }[] }> {
  const { bonds } = await collections();
  const match: Filter<BondDoc> = { status: "issued" };
  if (q.maxRatingRank) match.ratingRank = { $lte: q.maxRatingRank };
  if (q.minYtmBp !== undefined || q.maxYtmBp !== undefined) {
    match.ytmBp = { ...(q.minYtmBp !== undefined && { $gte: q.minYtmBp }), ...(q.maxYtmBp !== undefined && { $lte: q.maxYtmBp }) };
  }
  if (q.tenor) {
    const { from, to } = tenorRange(q.tenor, at);
    match.maturity = { ...(from && { $gt: from }), ...(to && { $lte: to }) };
  }
  if (q.sectors?.length) match.sector = { $in: q.sectors };
  const sort: Record<string, 1 | -1> =
    q.sort === "rating" ? { ratingRank: 1, ytmBp: -1 } : q.sort === "maturity" ? { maturity: 1, ytmBp: -1 } : { ytmBp: -1, ratingRank: 1 };
  const [list, bySector] = await Promise.all([
    bonds.aggregate<WithId<BondDoc>>([{ $match: match }, { $sort: sort }]).toArray(),
    bonds.aggregate<{ _id: Sector; count: number }>([{ $match: { status: "issued" } }, { $group: { _id: "$sector", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray(),
  ]);
  const reference = await getReferenceBp();
  return { bonds: list.map((b) => bondToDTO(b, reference)), sectors: bySector.map((s) => ({ sector: s._id, count: s.count })) };
}

export async function listByStatus(status: BondStatus[]): Promise<BondDTO[]> {
  const { bonds } = await collections();
  const reference = await getReferenceBp();
  return (await bonds.find({ status: { $in: status } }).sort({ offerEnd: 1, createdAt: -1 }).toArray()).map((b) => bondToDTO(b, reference));
}

export async function listAllBonds(): Promise<BondDTO[]> {
  const { bonds } = await collections();
  const reference = await getReferenceBp();
  return (await bonds.find({}).sort({ createdAt: -1 }).toArray()).map((b) => bondToDTO(b, reference));
}

export async function priceHistory(bondId: ObjectId): Promise<{ at: string; priceBp: number; ytmBp: number | null }[]> {
  const { prices } = await collections();
  return (await prices.find({ bondId }).sort({ at: 1 }).toArray()).map((p) => ({ at: p.at.toISOString(), priceBp: p.priceBp, ytmBp: p.ytmBp }));
}

export function complianceOf(b: BondDoc): ComplianceDTO {
  return {
    useOfFunds: b.useOfFunds,
    covenants: b.covenants.map((c) => ({ text: c.text, status: c.status, reviewedAt: c.reviewedAt?.toISOString() ?? null })),
  };
}

/** El calendario teórico para un nominal dado (la tabla «flujo por US$ 1.000»). */
export function maturityFor(issueDate: Date, termMonths: number): Date {
  return addMonths(civil(issueDate), termMonths);
}
