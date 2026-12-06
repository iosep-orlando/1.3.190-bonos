import type { ObjectId } from "mongodb";
import { ApiError } from "../api";
import { collections, isDuplicateKey, type MovementDoc } from "../db";
import { formatUSD } from "../money";

// ---------------------------------------------------------------------------
// La cuenta de efectivo simulada. No hay un "saldo" guardado: el saldo es la
// suma de los movimientos (depósitos, compras, cupones, amortizaciones), y
// cada movimiento lleva una clave única (`ref`) de la operación que lo
// generó. Un pago que se procesa dos veces choca con el índice único y no
// se acredita dos veces.
// ---------------------------------------------------------------------------

export async function cashBalance(userId: ObjectId): Promise<number> {
  const { movements } = await collections();
  const [row] = await movements.aggregate<{ total: number }>([{ $match: { userId } }, { $group: { _id: null, total: { $sum: "$amountCents" } } }]).toArray();
  return row?.total ?? 0;
}

/** Lo comprometido en órdenes de licitación todavía abiertas. */
export async function committed(userId: ObjectId): Promise<number> {
  const { orders } = await collections();
  const [row] = await orders.aggregate<{ total: number }>([{ $match: { userId, status: "pending" } }, { $group: { _id: null, total: { $sum: "$nominalCents" } } }]).toArray();
  return row?.total ?? 0;
}

export async function availableCash(userId: ObjectId): Promise<number> {
  const [cash, held] = await Promise.all([cashBalance(userId), committed(userId)]);
  return cash - held;
}

/** Registra un movimiento; si esa operación ya estaba registrada, no hace nada (devuelve false). */
export async function record(movement: MovementDoc): Promise<boolean> {
  const { movements } = await collections();
  try {
    await movements.insertOne(movement);
    return true;
  } catch (error) {
    if (isDuplicateKey(error)) return false;
    throw error;
  }
}

const LOCK_MS = 10_000;

/**
 * Las operaciones que gastan efectivo (órdenes y compras) pasan de a una por
 * inversor: sin esto, dos compras al mismo tiempo podrían ver el mismo saldo
 * y gastarlo dos veces. El candado vence solo a los 10 s por si el proceso
 * se cae en el medio.
 */
export async function withCashLock<T>(userId: ObjectId, fn: () => Promise<T>): Promise<T> {
  const { users } = await collections();
  for (let attempt = 0; attempt < 50; attempt++) {
    const now = new Date();
    const locked = await users.findOneAndUpdate(
      { _id: userId, $or: [{ cashLockUntil: { $exists: false } }, { cashLockUntil: { $lt: now } }] },
      { $set: { cashLockUntil: new Date(now.getTime() + LOCK_MS) } },
    );
    if (locked) {
      try {
        return await fn();
      } finally {
        await users.updateOne({ _id: userId }, { $unset: { cashLockUntil: "" } });
      }
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new ApiError(409, "Hay otra operación tuya en curso. Probá de nuevo en unos segundos.");
}

/** Falla con un mensaje claro si no alcanza el efectivo disponible. */
export async function requireAvailable(userId: ObjectId, cents: number): Promise<void> {
  const available = await availableCash(userId);
  if (available < cents) throw new ApiError(400, `No te alcanza el efectivo: tenés ${formatUSD(available)} disponibles y la operación es de ${formatUSD(cents)}. Depositá fondos en tu cartera.`);
}

export async function deposit(userId: ObjectId, cents: number): Promise<number> {
  const at = new Date();
  await record({ userId, kind: "deposit", amountCents: cents, description: "Depósito (simulado)", bondId: null, ref: `deposit:${userId}:${at.getTime()}:${Math.random().toString(36).slice(2, 8)}`, at });
  return cashBalance(userId);
}
