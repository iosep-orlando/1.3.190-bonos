import { ApiError } from "../api";
import type { Caller } from "../auth";
import { accruedCents, currentPeriod, paymentDates } from "../finance";
import { formatPrice, formatUSD } from "../money";
import { validateBuy } from "../validation";
import { checkConcentration } from "./alerts";
import { currentCouponBp, getBondDoc, getReferenceBp } from "./bonds";
import { record, requireAvailable, withCashLock } from "./cash";
import { createLot } from "./lots";
import type { BondDoc, WithId } from "../db";

// ---------------------------------------------------------------------------
// Compra en el secundario: al precio limpio de hoy más el interés corrido
// (la parte del cupón en curso que ya pasó). La plataforma hace de
// contraparte; no hay un libro de vendedores.
// ---------------------------------------------------------------------------

export interface Quote {
  nominalCents: number;
  priceBp: number;
  cleanCents: number;
  accruedCents: number;
  totalCents: number;
}

export function quote(bond: WithId<BondDoc>, nominalCents: number, referenceBp: number, at: Date): Quote {
  if (bond.status !== "issued" || bond.priceBp === null || !bond.issueDate || !bond.maturity) throw new ApiError(409, "Esta emisión no cotiza.");
  const period = currentPeriod(paymentDates(bond.issueDate, bond.maturity, bond.frequencyMonths), bond.issueDate, at);
  if (!period) throw new ApiError(409, "Esta emisión ya venció.");
  const cleanCents = Math.round((nominalCents * bond.priceBp) / 10_000);
  const accrued = accruedCents(nominalCents, currentCouponBp(bond, referenceBp) ?? 0, bond.frequencyMonths, period, at);
  return { nominalCents, priceBp: bond.priceBp, cleanCents, accruedCents: accrued, totalCents: cleanCents + accrued };
}

export async function buy(caller: Caller, bondId: string, body: Record<string, unknown>, now = new Date()): Promise<Quote> {
  if (caller.role === "admin") throw new ApiError(403, "El admin no puede invertir.");
  const nominal = validateBuy(body);
  if (!nominal.ok) throw new ApiError(400, nominal.error);
  const bond = await getBondDoc(bondId);
  const referenceBp = await getReferenceBp();
  const q = quote(bond, nominal.value, referenceBp, now);
  // El navegador manda el precio que mostró: si cambió mientras tanto, se avisa en vez de comprar a otro precio.
  if (body.priceBp !== undefined && Number(body.priceBp) !== q.priceBp) throw new ApiError(409, `El precio cambió a ${formatPrice(q.priceBp)}. Revisá el total y confirmá de nuevo.`);
  const ref = `buy:${caller.userId}:${bond._id}:${now.getTime()}`;
  await withCashLock(caller.userId, async () => {
    await requireAvailable(caller.userId, q.totalCents);
    await record({ userId: caller.userId, kind: "purchase", amountCents: -q.totalCents, description: `Compra ${bond.ticker}: ${formatUSD(q.nominalCents)} VN a ${formatPrice(q.priceBp)} + corrido`, bondId: bond._id, ref, at: now });
    await createLot({ bond, userId: caller.userId, email: caller.email, nominalCents: q.nominalCents, source: "secondary", priceBp: q.priceBp, accruedCents: q.accruedCents, costCents: q.totalCents, at: now, ref, referenceBp });
  });
  await checkConcentration(caller.userId);
  return q;
}
