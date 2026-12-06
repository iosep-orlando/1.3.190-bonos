import type { ObjectId } from "mongodb";
import { toObjectId } from "./db";
import { isFrequency, TERMS_MONTHS } from "./finance";
import { parseRateBp, parseUSD } from "./money";
import { isRating, isSector, type Rating, type Sector } from "./ratings";
import type { CouponType, CovenantStatus } from "./types";

// ---------------------------------------------------------------------------
// Validación de todo lo que llega del navegador. El navegador también
// valida, para avisar antes, pero la que vale es esta.
// ---------------------------------------------------------------------------

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(error: string): Result<T> => ({ ok: false, error });
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;

export function normalizeEmail(value: unknown): string {
  return text(value).toLowerCase();
}

export function validateEmail(value: unknown): Result<string> {
  const email = normalizeEmail(value);
  if (!EMAIL_RE.test(email) || email.length > 254) return fail("Ese email no parece válido.");
  return ok(email);
}

const DOLLAR = 100;

/** Un monto en dólares enteros (las ON se negocian en múltiplos de US$ 1 de nominal). */
function wholeDollars(value: unknown, what: string): Result<number> {
  const cents = parseUSD(value);
  if (cents === null || cents <= 0) return fail(`Escribí ${what} en dólares, por ejemplo 10.000.`);
  if (cents % DOLLAR !== 0) return fail(`${what[0].toUpperCase()}${what.slice(1)} va en dólares enteros, sin centavos.`);
  return ok(cents);
}

export function validateIssuer(body: Record<string, unknown>): Result<{ name: string; sector: Sector; rating: Rating; description: string }> {
  const name = text(body.name);
  if (name.length < 3 || name.length > 60) return fail("El nombre del emisor tiene entre 3 y 60 caracteres.");
  if (!isSector(body.sector)) return fail("Elegí el sector.");
  if (!isRating(body.rating)) return fail("Elegí la calificación.");
  const description = text(body.description);
  if (description.length > 400) return fail("La descripción tiene hasta 400 caracteres.");
  return ok({ name, sector: body.sector, rating: body.rating, description });
}

export interface NewBond {
  issuerId: ObjectId;
  ticker: string;
  name: string;
  couponType: CouponType;
  frequencyMonths: number;
  termMonths: number;
  amountCents: number;
  minOrderCents: number;
  offerEnd: Date;
  useOfFunds: { concept: string; pctBp: number }[];
  covenants: string[];
}

export const MIN_ISSUE_CENTS = 100_000 * DOLLAR;
export const MAX_ISSUE_CENTS = 500_000_000 * DOLLAR;
const MIN_OFFER_MS = 10 * 60 * 1000;
const MAX_OFFER_MS = 60 * 24 * 60 * 60 * 1000;

/** El fin de la licitación llega como "AAAA-MM-DDTHH:mm" en hora de Buenos Aires. */
export function parseLocalDateTime(value: unknown): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(text(value));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 3, +m[5]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function validateBond(body: Record<string, unknown>, now: Date): Result<NewBond> {
  const issuerId = toObjectId(body.issuerId);
  if (!issuerId) return fail("Elegí el emisor.");
  const ticker = text(body.ticker).toUpperCase();
  if (!/^[A-Z0-9]{3,8}$/.test(ticker)) return fail("El ticker tiene de 3 a 8 letras o números, por ejemplo LNG3O.");
  const name = text(body.name);
  if (name.length < 3 || name.length > 60) return fail("El nombre tiene entre 3 y 60 caracteres, por ejemplo «ON Clase 3».");
  const couponType = body.couponType;
  if (couponType !== "fixed" && couponType !== "floating") return fail("Elegí si el cupón es fijo o variable.");
  const frequencyMonths = Number(body.frequencyMonths);
  if (!isFrequency(frequencyMonths)) return fail("Elegí la frecuencia de pago.");
  const termMonths = Number(body.termMonths);
  if (!(TERMS_MONTHS as readonly number[]).includes(termMonths)) return fail("Elegí el plazo.");
  if (termMonths % frequencyMonths !== 0) return fail("El plazo tiene que ser un múltiplo de la frecuencia de pago: así todos los períodos son iguales.");
  const amount = wholeDollars(body.amount, "el monto");
  if (!amount.ok) return amount;
  if (amount.value < MIN_ISSUE_CENTS || amount.value > MAX_ISSUE_CENTS) return fail("El monto va de US$ 100.000 a US$ 500 millones.");
  const minOrder = wholeDollars(body.minOrder, "la orden mínima");
  if (!minOrder.ok) return minOrder;
  if (minOrder.value < 100 * DOLLAR || minOrder.value > amount.value) return fail("La orden mínima va de US$ 100 al monto de la emisión.");
  const offerEnd = parseLocalDateTime(body.offerEnd);
  if (!offerEnd) return fail("Falta el cierre de la licitación.");
  const lead = offerEnd.getTime() - now.getTime();
  if (lead < MIN_OFFER_MS || lead > MAX_OFFER_MS) return fail("La licitación cierra entre 10 minutos y 60 días desde ahora.");

  const useOfFunds: { concept: string; pctBp: number }[] = [];
  for (const line of text(body.useOfFunds).split("\n").map((l) => l.trim()).filter(Boolean)) {
    const m = /^(.+?)[\s:–-]+(\d{1,3}(?:[.,]\d{1,2})?)\s*%?$/.exec(line);
    const pct = m ? parseRateBp(m[2]) : null;
    if (!m || pct === null || pct <= 0) return fail(`En el uso de fondos, cada línea es «concepto 40 %». Revisá: «${line}».`);
    useOfFunds.push({ concept: m[1].trim().slice(0, 80), pctBp: pct });
  }
  if (useOfFunds.length && useOfFunds.reduce((s, u) => s + u.pctBp, 0) !== 10_000) return fail("Los porcentajes del uso de fondos tienen que sumar 100 %.");
  const covenants = text(body.covenants).split("\n").map((l) => l.trim().slice(0, 200)).filter(Boolean).slice(0, 10);
  return ok({ issuerId, ticker, name, couponType, frequencyMonths, termMonths, amountCents: amount.value, minOrderCents: minOrder.value, offerEnd, useOfFunds, covenants });
}

/** La tasa (fija) o el margen (variable) que pide una orden, en pb. */
export const MAX_BID_BP = 2_500;

export function validateOrder(body: Record<string, unknown>, minOrderCents: number): Result<{ nominalCents: number; bidBp: number }> {
  const nominal = wholeDollars(body.nominal, "el nominal");
  if (!nominal.ok) return nominal;
  if (nominal.value < minOrderCents) return fail(`La orden mínima es de US$ ${(minOrderCents / 100).toLocaleString("es-AR")}.`);
  const bidBp = parseRateBp(body.bid);
  if (bidBp === null || bidBp < 0 || bidBp > MAX_BID_BP) return fail("Escribí la tasa con hasta dos decimales, entre 0 % y 25 %. Por ejemplo 7,25.");
  return ok({ nominalCents: nominal.value, bidBp });
}

export const MIN_TRADE_CENTS = 100 * DOLLAR;

export function validateBuy(body: Record<string, unknown>): Result<number> {
  const nominal = wholeDollars(body.nominal, "el nominal");
  if (!nominal.ok) return nominal;
  if (nominal.value < MIN_TRADE_CENTS) return fail("En el secundario se compra desde US$ 100 de nominal.");
  return nominal;
}

export const MAX_DEPOSIT_CENTS = 1_000_000 * DOLLAR;

export function validateDeposit(body: Record<string, unknown>): Result<number> {
  const cents = parseUSD(body.amount);
  if (cents === null || cents <= 0) return fail("Escribí cuánto depositar, por ejemplo 25.000.");
  if (cents > MAX_DEPOSIT_CENTS) return fail("Cada depósito simulado es de hasta US$ 1.000.000.");
  return ok(cents);
}

/** Precio limpio, en % de la par: de 10 a 200. */
export function validatePrice(body: Record<string, unknown>): Result<number> {
  const bp = parseRateBp(body.price);
  if (bp === null || bp < 1_000 || bp > 20_000) return fail("Escribí el precio en % de la par, entre 10 y 200. Por ejemplo 98,75.");
  return ok(bp);
}

export function validateRatingChange(body: Record<string, unknown>): Result<{ rating: Rating; note: string }> {
  if (!isRating(body.rating)) return fail("Elegí la nueva calificación.");
  const note = text(body.note);
  if (note.length > 200) return fail("El motivo tiene hasta 200 caracteres.");
  return ok({ rating: body.rating, note: note || "Revisión de la calificadora" });
}

export function validateReference(body: Record<string, unknown>): Result<number> {
  const bp = parseRateBp(body.rate);
  if (bp === null || bp > 2_000) return fail("Escribí la tasa de referencia en %, entre 0 y 20.");
  return ok(bp);
}

export function validateAlertSettings(body: Record<string, unknown>): Result<{ priceMoveBp: number; maxIssuerWeightBp: number }> {
  const priceMoveBp = parseRateBp(body.priceMove);
  if (priceMoveBp === null || priceMoveBp < 25 || priceMoveBp > 5_000) return fail("La variación de precio va de 0,25 % a 50 %.");
  const maxIssuerWeightBp = parseRateBp(body.maxIssuerWeight);
  if (maxIssuerWeightBp === null || maxIssuerWeightBp < 500 || maxIssuerWeightBp > 10_000) return fail("El peso máximo por emisor va de 5 % a 100 %.");
  return ok({ priceMoveBp, maxIssuerWeightBp });
}

const COVENANT_STATUS: CovenantStatus[] = ["cumple", "en-revision", "incumple"];

export function validateCovenant(body: Record<string, unknown>): Result<{ index: number; status: CovenantStatus }> {
  const index = Number(body.index);
  if (!Number.isInteger(index) || index < 0) return fail("Falta el covenant.");
  if (!COVENANT_STATUS.includes(body.status as CovenantStatus)) return fail("Elegí el estado del covenant.");
  return ok({ index, status: body.status as CovenantStatus });
}
