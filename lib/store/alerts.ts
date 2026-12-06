import type { ObjectId } from "mongodb";
import { ApiError } from "../api";
import type { Caller } from "../auth";
import { collections, toObjectId, type AlertDoc, type BondDoc, type IssuerDoc, type WithId } from "../db";
import { formatPrice, formatRate } from "../money";
import { ratingDirection, ratingLabel, type Rating } from "../ratings";
import type { AlertDTO, AlertSettingsDTO } from "../types";
import { validateAlertSettings } from "../validation";
import { notifyAlert } from "./notify";
import { positionsByIssuer } from "./positions";

// ---------------------------------------------------------------------------
// Alertas: cambios de calificación del emisor, movimientos de precio y
// rebalanceo (un emisor pesa demasiado en la cartera). Se guardan para verlas
// en /alertas y se mandan por mail.
// ---------------------------------------------------------------------------

export const DEFAULT_SETTINGS: AlertSettingsDTO = { priceMoveBp: 200, maxIssuerWeightBp: 4_000 };

export async function settingsOf(userId: ObjectId): Promise<AlertSettingsDTO> {
  const { users } = await collections();
  return (await users.findOne({ _id: userId }))?.alertSettings ?? DEFAULT_SETTINGS;
}

export async function saveSettings(caller: Caller, body: Record<string, unknown>): Promise<AlertSettingsDTO> {
  const input = validateAlertSettings(body);
  if (!input.ok) throw new ApiError(400, input.error);
  const { users } = await collections();
  await users.updateOne({ _id: caller.userId }, { $set: { alertSettings: input.value } });
  return input.value;
}

async function raise(alert: Omit<AlertDoc, "read" | "createdAt">): Promise<void> {
  const { alerts, users } = await collections();
  await alerts.insertOne({ ...alert, read: false, createdAt: new Date() });
  const user = await users.findOne({ _id: alert.userId });
  if (user) await notifyAlert(user.email, alert.title, alert.body);
}

/** Quiénes tienen (o tuvieron hasta hoy) una emisión: los dueños de algún lote. */
async function holdersOf(bondIds: ObjectId[]): Promise<ObjectId[]> {
  const { holdings } = await collections();
  return (await holdings.distinct("userId", { bondId: { $in: bondIds } })) as ObjectId[];
}

export async function onRatingChange(issuer: WithId<IssuerDoc>, from: Rating, to: Rating, note: string): Promise<number> {
  const { bonds } = await collections();
  const list = await bonds.find({ issuerId: issuer._id, status: { $in: ["issued", "offering"] } }).toArray();
  const holders = await holdersOf(list.map((b) => b._id));
  const dir = ratingDirection(from, to);
  const verb = dir === "sube" ? "mejoró" : dir === "baja" ? "bajó" : "confirmó";
  for (const userId of holders) {
    await raise({
      userId,
      kind: "rating",
      title: `${issuer.name}: la calificación ${verb} a ${ratingLabel(to)}`,
      body: `Pasó de ${ratingLabel(from)} a ${ratingLabel(to)}. ${note}. Afecta a ${list.map((b) => b.ticker).join(", ")}.`,
      bondId: list[0]?._id ?? null,
      issuerId: issuer._id,
    });
  }
  return holders.length;
}

export async function onPriceChange(bond: WithId<BondDoc>, fromBp: number, toBp: number): Promise<number> {
  const changeBp = Math.round(((toBp - fromBp) / fromBp) * 10_000);
  let count = 0;
  for (const userId of await holdersOf([bond._id])) {
    const settings = await settingsOf(userId);
    if (Math.abs(changeBp) >= settings.priceMoveBp) {
      await raise({
        userId,
        kind: "price",
        title: `${bond.ticker} ${changeBp > 0 ? "subió" : "bajó"} ${formatRate(Math.abs(changeBp))}`,
        body: `El precio pasó de ${formatPrice(fromBp)} a ${formatPrice(toBp)}. Tu aviso está en ${formatRate(settings.priceMoveBp)}.`,
        bondId: bond._id,
        issuerId: bond.issuerId,
      });
      count += 1;
    }
    await checkConcentration(userId);
  }
  return count;
}

/**
 * Rebalanceo: si un emisor pesa más que el máximo elegido, avisa. Para no
 * repetir el mismo aviso con cada movimiento, no vuelve a avisar del mismo
 * emisor mientras haya uno sin leer de la última semana.
 */
export async function checkConcentration(userId: ObjectId): Promise<boolean> {
  const settings = await settingsOf(userId);
  const { total, byIssuer } = await positionsByIssuer(userId);
  if (total <= 0 || byIssuer.length < 1) return false;
  const top = byIssuer[0];
  const weightBp = Math.round((top.valueCents / total) * 10_000);
  if (weightBp <= settings.maxIssuerWeightBp) return false;
  const { alerts } = await collections();
  const recent = await alerts.findOne({ userId, kind: "rebalance", issuerId: top.issuerId, read: false, createdAt: { $gt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } });
  if (recent) return false;
  await raise({
    userId,
    kind: "rebalance",
    title: `Rebalanceo: ${top.issuerName} pesa ${formatRate(weightBp)} de tu cartera`,
    body: `Tu máximo por emisor es ${formatRate(settings.maxIssuerWeightBp)}. Para diversificar, mirá emisiones de otros emisores o sectores en el screener.`,
    bondId: null,
    issuerId: top.issuerId,
  });
  return true;
}

export function alertToDTO(a: WithId<AlertDoc>): AlertDTO {
  return { id: a._id.toString(), kind: a.kind, title: a.title, body: a.body, bondId: a.bondId?.toString() ?? null, read: a.read, createdAt: a.createdAt.toISOString() };
}

export async function myAlerts(caller: Caller): Promise<{ alerts: AlertDTO[]; unread: number; settings: AlertSettingsDTO }> {
  const { alerts } = await collections();
  const list = await alerts.find({ userId: caller.userId }).sort({ createdAt: -1 }).limit(100).toArray();
  return { alerts: list.map(alertToDTO), unread: list.filter((a) => !a.read).length, settings: await settingsOf(caller.userId) };
}

export async function unreadCount(userId: ObjectId): Promise<number> {
  const { alerts } = await collections();
  return alerts.countDocuments({ userId, read: false });
}

export async function markRead(caller: Caller, id: string | "all"): Promise<void> {
  const { alerts } = await collections();
  if (id === "all") {
    await alerts.updateMany({ userId: caller.userId, read: false }, { $set: { read: true } });
    return;
  }
  const _id = toObjectId(id);
  if (!_id) throw new ApiError(404, "No existe esa alerta.");
  await alerts.updateOne({ _id, userId: caller.userId }, { $set: { read: true } });
}
