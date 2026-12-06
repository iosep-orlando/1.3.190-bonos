import { ApiError } from "../api";
import { collections, toObjectId } from "../db";
import { ratingRank, type Rating } from "../ratings";
import type { CovenantStatus } from "../types";
import { onPriceChange, onRatingChange } from "./alerts";
import { getBondDoc, getReferenceBp, ytmOf } from "./bonds";

// ---------------------------------------------------------------------------
// Lo que cambia el admin en el mercado: precios, calificaciones y el estado
// de los covenants. Cada cambio de precio o de calificación dispara las
// alertas de quienes tienen esas emisiones.
// ---------------------------------------------------------------------------

export async function setPrice(bondId: string, priceBp: number, now = new Date()) {
  const bond = await getBondDoc(bondId);
  if (bond.status !== "issued" || bond.priceBp === null) throw new ApiError(409, "Solo cotizan las emisiones vigentes.");
  const ytmBp = ytmOf(bond, priceBp, await getReferenceBp(), now);
  const { bonds, prices } = await collections();
  await bonds.updateOne({ _id: bond._id }, { $set: { priceBp, ytmBp } });
  await prices.insertOne({ bondId: bond._id, priceBp, ytmBp, at: now });
  const alerts = await onPriceChange(bond, bond.priceBp, priceBp);
  return { priceBp, ytmBp, alerts };
}

export async function changeRating(issuerId: string, rating: Rating, note: string, now = new Date()) {
  const _id = toObjectId(issuerId);
  const { issuers, bonds } = await collections();
  const issuer = _id && (await issuers.findOne({ _id }));
  if (!issuer) throw new ApiError(404, "No existe ese emisor.");
  if (issuer.rating === rating) throw new ApiError(400, "Esa ya es la calificación actual.");
  await issuers.updateOne({ _id: issuer._id }, { $set: { rating }, $push: { ratingHistory: { rating, at: now, note } } });
  // La calificación está copiada en cada emisión para filtrar en el screener.
  await bonds.updateMany({ issuerId: issuer._id }, { $set: { rating, ratingRank: ratingRank(rating) } });
  const alerts = await onRatingChange(issuer, issuer.rating, rating, note);
  return { rating, alerts };
}

export async function setCovenant(bondId: string, index: number, status: CovenantStatus, now = new Date()) {
  const bond = await getBondDoc(bondId);
  if (!bond.covenants[index]) throw new ApiError(404, "No existe ese covenant.");
  const { bonds } = await collections();
  await bonds.updateOne({ _id: bond._id }, { $set: { [`covenants.${index}.status`]: status, [`covenants.${index}.reviewedAt`]: now } });
}
