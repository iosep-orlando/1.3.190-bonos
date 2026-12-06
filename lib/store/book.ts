import { ApiError } from "../api";
import { allocate, clearingBp, type BookOrder } from "../allocation";
import type { Caller } from "../auth";
import { collections, toObjectId, type BondDoc, type OrderDoc, type WithId } from "../db";
import { addMonths, civil } from "../finance";
import { formatRate, formatUSD } from "../money";
import type { OrderDTO } from "../types";
import { validateOrder } from "../validation";
import { getBondDoc, getReferenceBp, ytmOf } from "./bonds";
import { record, requireAvailable, withCashLock } from "./cash";
import { createLot } from "./lots";
import { notifyAllocation } from "./notify";
import { checkConcentration } from "./alerts";

// ---------------------------------------------------------------------------
// Bookbuilding: las órdenes durante la licitación y la adjudicación.
// ---------------------------------------------------------------------------

export function orderToDTO(o: WithId<OrderDoc>, bond: Pick<BondDoc, "ticker" | "name"> | null): OrderDTO {
  return {
    id: o._id.toString(),
    bondId: o.bondId.toString(),
    ticker: bond?.ticker ?? "—",
    bondName: bond?.name ?? "—",
    email: o.email,
    nominalCents: o.nominalCents,
    bidBp: o.bidBp,
    status: o.status,
    allocatedCents: o.allocatedCents,
    createdAt: o.createdAt.toISOString(),
  };
}

export function isOpenForOrders(bond: BondDoc, now: Date): boolean {
  return bond.status === "offering" && now.getTime() < bond.offerEnd.getTime();
}

/**
 * El inversor carga una orden: cuánto nominal y la tasa mínima que acepta.
 * El efectivo queda comprometido hasta la adjudicación (no se debita todavía).
 */
export async function placeOrder(caller: Caller, bondId: string, body: Record<string, unknown>, now = new Date()): Promise<OrderDTO> {
  if (caller.role === "admin") throw new ApiError(403, "El admin no puede invertir.");
  const bond = await getBondDoc(bondId);
  if (!isOpenForOrders(bond, now)) throw new ApiError(409, "La licitación de esta emisión ya cerró.");
  const input = validateOrder(body, bond.minOrderCents);
  if (!input.ok) throw new ApiError(400, input.error);
  const { orders } = await collections();
  return withCashLock(caller.userId, async () => {
    await requireAvailable(caller.userId, input.value.nominalCents);
    const doc: OrderDoc = { bondId: bond._id, userId: caller.userId, email: caller.email, ...input.value, status: "pending", allocatedCents: 0, createdAt: now };
    const { insertedId } = await orders.insertOne(doc);
    return orderToDTO({ _id: insertedId, ...doc }, bond);
  });
}

/** Retirar una orden mientras la licitación sigue abierta. */
export async function cancelOrder(caller: Caller, orderId: string, now = new Date()): Promise<void> {
  const _id = toObjectId(orderId);
  const { orders, bonds } = await collections();
  const order = _id && (await orders.findOne({ _id, userId: caller.userId }));
  if (!order) throw new ApiError(404, "No existe esa orden.");
  const bond = await bonds.findOne({ _id: order.bondId });
  if (!bond || !isOpenForOrders(bond, now)) throw new ApiError(409, "La licitación ya cerró: la orden no se puede retirar.");
  const res = await orders.updateOne({ _id, status: "pending" }, { $set: { status: "cancelled" } });
  if (!res.modifiedCount) throw new ApiError(409, "Esa orden ya no está pendiente.");
}

export async function myOrders(caller: Caller): Promise<OrderDTO[]> {
  const { orders, bonds } = await collections();
  const list = await orders.find({ userId: caller.userId }).sort({ createdAt: -1 }).limit(50).toArray();
  const byId = new Map((await bonds.find({ _id: { $in: [...new Set(list.map((o) => o.bondId))] } }).toArray()).map((b) => [b._id.toString(), b]));
  return list.map((o) => orderToDTO(o, byId.get(o.bondId.toString()) ?? null));
}

export interface BookView {
  orders: OrderDTO[];
  curve: { bidBp: number; nominalCents: number; cumulativeCents: number; orders: number }[];
  demandCents: number;
  clearingBp: number | null;
  /** Cuántas veces se cubrió el monto (en pb: 15000 = 1,5 veces). */
  coverBp: number;
}

/** El libro para el admin: las órdenes pendientes y la demanda acumulada por tasa (agregada en MongoDB). */
export async function bookOf(bondId: string): Promise<BookView> {
  const bond = await getBondDoc(bondId);
  const { orders } = await collections();
  // En licitación, las pendientes; después, las adjudicadas y las rechazadas.
  const shown = bond.status === "offering" ? ["pending"] : ["allocated", "rejected"];
  const list = await orders.find({ bondId: bond._id, status: { $in: shown as OrderDoc["status"][] } }).sort({ bidBp: 1, createdAt: 1 }).toArray();
  const pending = list.filter((o) => o.status === "pending");
  const byBid = await orders
    .aggregate<{ _id: number; nominalCents: number; orders: number }>([
      { $match: { bondId: bond._id, status: { $in: shown } } },
      { $group: { _id: "$bidBp", nominalCents: { $sum: "$nominalCents" }, orders: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ])
    .toArray();
  let cumulative = 0;
  const curve = byBid.map((l) => ({ bidBp: l._id, nominalCents: l.nominalCents, orders: l.orders, cumulativeCents: (cumulative += l.nominalCents) }));
  const demandCents = cumulative;
  return {
    orders: list.map((o) => orderToDTO(o, bond)),
    curve,
    demandCents,
    clearingBp: clearingBp(pending.map(toBookOrder), bond.amountCents),
    coverBp: bond.amountCents ? Math.round((demandCents / bond.amountCents) * 10_000) : 0,
  };
}

const toBookOrder = (o: WithId<OrderDoc>): BookOrder => ({ id: o._id.toString(), nominalCents: o.nominalCents, bidBp: o.bidBp, createdAt: o.createdAt });

/** Vista previa de una adjudicación con un corte dado (no guarda nada). */
export async function previewAllocation(bondId: string, cutoffBp: number) {
  const bond = await getBondDoc(bondId);
  const { orders } = await collections();
  const pending = await orders.find({ bondId: bond._id, status: "pending" }).toArray();
  return allocate(pending.map(toBookOrder), bond.amountCents, cutoffBp);
}

/**
 * Cierra el libro y adjudica con la tasa de corte elegida (como mucho, la
 * que cubre el monto; más baja emite menos). Fija la tasa, la fecha de
 * emisión y el vencimiento; debita a cada adjudicado y le arma su calendario
 * de pagos; libera el resto. Si nadie queda adentro, la emisión es desierta.
 *
 * El primer paso es un update condicional offering → issued: si dos admins
 * adjudican a la vez, solo uno lo consigue.
 */
export async function adjudicate(bondId: string, cutoffBp: number, now = new Date()) {
  const bond = await getBondDoc(bondId);
  if (bond.status !== "offering") throw new ApiError(409, "Esta emisión ya se adjudicó.");
  const { orders, bonds } = await collections();
  const pending = await orders.find({ bondId: bond._id, status: "pending" }).toArray();
  const clearing = clearingBp(pending.map(toBookOrder), bond.amountCents);
  if (clearing === null) throw new ApiError(409, "No hay órdenes en el libro: no hay nada que adjudicar.");
  if (!pending.some((o) => o.bidBp === cutoffBp)) throw new ApiError(400, "La tasa de corte tiene que ser una de las tasas del libro.");
  if (cutoffBp > clearing) throw new ApiError(400, `Con ${formatRate(clearing)} ya se cubre el monto: no hace falta pagar más tasa.`);

  const result = allocate(pending.map(toBookOrder), bond.amountCents, cutoffBp);
  const issueDate = civil(now);
  const maturity = addMonths(issueDate, bond.termMonths);
  const referenceBp = await getReferenceBp();
  const issued = result.issuedCents > 0;
  const locked = await bonds.findOneAndUpdate(
    { _id: bond._id, status: "offering" },
    {
      $set: issued
        ? { status: "issued", rateBp: cutoffBp, issuedCents: result.issuedCents, issueDate, maturity, priceBp: 10_000, adjudicatedAt: now }
        : { status: "void", issuedCents: 0, adjudicatedAt: now },
    },
    { returnDocument: "after" },
  );
  if (!locked) throw new ApiError(409, "Esta emisión ya se adjudicó.");
  if (issued) {
    const ytmBp = ytmOf(locked, 10_000, referenceBp, now);
    await bonds.updateOne({ _id: bond._id }, { $set: { ytmBp } });
    const { prices } = await collections();
    await prices.insertOne({ bondId: bond._id, priceBp: 10_000, ytmBp, at: now });
  }

  const alloc = new Map(result.allocations.map((a) => [a.id, a.allocatedCents]));
  for (const o of pending) {
    const cents = alloc.get(o._id.toString()) ?? 0;
    const moved = await orders.updateOne({ _id: o._id, status: "pending" }, { $set: { status: cents > 0 ? "allocated" : "rejected", allocatedCents: cents } });
    if (!moved.modifiedCount) continue;
    if (cents > 0) {
      await record({ userId: o.userId, kind: "purchase", amountCents: -cents, description: `Adjudicación ${bond.ticker} (${formatUSD(cents)} VN a la par)`, bondId: bond._id, ref: `order:${o._id}`, at: now });
      await createLot({ bond: locked, userId: o.userId, email: o.email, nominalCents: cents, source: "primary", priceBp: 10_000, accruedCents: 0, costCents: cents, at: now, ref: `order:${o._id}`, referenceBp });
    }
    await notifyAllocation(o.email, locked, o.nominalCents, cents, cutoffBp);
  }
  if (issued) for (const userId of new Set(pending.map((o) => o.userId.toString()))) await checkConcentration(toObjectId(userId)!);
  return { ...result, status: locked.status };
}

/** Declarar desierta la licitación: no se emite nada y se liberan todas las órdenes. */
export async function declareVoid(bondId: string, now = new Date()): Promise<void> {
  const bond = await getBondDoc(bondId);
  const { orders, bonds } = await collections();
  const locked = await bonds.findOneAndUpdate({ _id: bond._id, status: "offering" }, { $set: { status: "void", adjudicatedAt: now } }, { returnDocument: "after" });
  if (!locked) throw new ApiError(409, "Esta emisión ya se adjudicó.");
  const pending = await orders.find({ bondId: bond._id, status: "pending" }).toArray();
  for (const o of pending) {
    const moved = await orders.updateOne({ _id: o._id, status: "pending" }, { $set: { status: "rejected", allocatedCents: 0 } });
    if (moved.modifiedCount) await notifyAllocation(o.email, locked, o.nominalCents, 0, 0);
  }
}
