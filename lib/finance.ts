// ---------------------------------------------------------------------------
// Matemática de las obligaciones negociables, en funciones puras (sin base
// de datos), para probarlas sueltas con Jest.
//
//   · Fechas "civiles": un día del calendario de Buenos Aires, guardado como
//     las 12:00 UTC de ese día. Así ningún cambio de zona horaria mueve un
//     pago de un día a otro.
//   · El calendario de pagos se arma desde el vencimiento hacia atrás, cada
//     `frecuencia` meses: todos los períodos son regulares.
//   · Montos en centavos (enteros); tasas en puntos básicos (pb).
// ---------------------------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000;
/** Argentina no tiene horario de verano: UTC−3 todo el año. */
const AR_OFFSET = -3 * 60 * 60 * 1000;

/** El día de Buenos Aires de un instante, como fecha civil (12:00 UTC). */
export function civil(at: Date): Date {
  const local = new Date(at.getTime() + AR_OFFSET);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 12));
}

/** Una fecha civil desde "AAAA-MM-DD". */
export function civilFrom(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12));
  return d.getUTCMonth() === +m[2] - 1 ? d : null;
}

/** "AAAA-MM-DD" de una fecha civil. */
export function civilKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Suma meses; si el día no existe (31 de febrero), el último del mes. */
export function addMonths(d: Date, months: number): Date {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + months;
  const last = new Date(Date.UTC(y, m + 1, 0, 12)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last), 12));
}

export function daysBetween(a: Date, b: Date): number {
  return Math.round((civil(b).getTime() - civil(a).getTime()) / DAY);
}

export const FREQUENCIES = [3, 6, 12] as const;
export type FrequencyMonths = (typeof FREQUENCIES)[number];
export const FREQUENCY_LABEL: Record<FrequencyMonths, string> = { 3: "Trimestral", 6: "Semestral", 12: "Anual" };

export function isFrequency(value: unknown): value is FrequencyMonths {
  return (FREQUENCIES as readonly unknown[]).includes(value);
}

/** Las fechas de pago, de la primera al vencimiento (incluido). */
export function paymentDates(issueDate: Date, maturity: Date, frequencyMonths: number): Date[] {
  const dates: Date[] = [];
  for (let k = 0; ; k++) {
    const d = addMonths(maturity, -k * frequencyMonths);
    if (d.getTime() <= issueDate.getTime()) break;
    dates.push(d);
  }
  return dates.reverse();
}

/** El cupón de un período regular: nominal × tasa anual × (meses / 12), redondeado al centavo. */
export function couponCents(nominalCents: number, annualRateBp: number, frequencyMonths: number): number {
  return Math.round((nominalCents * annualRateBp * frequencyMonths) / 120_000);
}

/** El período en curso en `at`: desde el último pago (o la emisión) hasta el próximo. */
export function currentPeriod(dates: Date[], issueDate: Date, at: Date): { start: Date; end: Date } | null {
  const day = civil(at).getTime();
  const i = dates.findIndex((d) => d.getTime() > day);
  if (i < 0) return null;
  return { start: i === 0 ? issueDate : dates[i - 1], end: dates[i] };
}

/**
 * Interés corrido: la parte del cupón en curso que ya pasó. Quien compra en
 * el secundario se lo paga al vendedor, y a cambio cobra el cupón entero.
 */
export function accruedCents(nominalCents: number, annualRateBp: number, frequencyMonths: number, period: { start: Date; end: Date }, at: Date): number {
  const total = daysBetween(period.start, period.end);
  const elapsed = Math.min(Math.max(daysBetween(period.start, at), 0), total);
  return total === 0 ? 0 : Math.round((couponCents(nominalCents, annualRateBp, frequencyMonths) * elapsed) / total);
}

export interface BondTerms {
  issueDate: Date;
  maturity: Date;
  frequencyMonths: number;
  /** Tasa anual del cupón en pb (en las de tasa variable: referencia + margen). */
  couponBp: number;
}

/** Precio sucio (por cada 100 de nominal) para una TIR anual dada, compuesta con la frecuencia del cupón. */
export function dirtyPriceForYield(terms: BondTerms, yieldBp: number, at: Date): number | null {
  const all = paymentDates(terms.issueDate, terms.maturity, terms.frequencyMonths);
  const dates = all.filter((d) => d.getTime() > civil(at).getTime());
  const period = currentPeriod(all, terms.issueDate, at);
  if (!dates.length || !period) return null;
  const f = 12 / terms.frequencyMonths;
  const c = terms.couponBp / 100 / f;
  const first = daysBetween(at, period.end) / Math.max(daysBetween(period.start, period.end), 1);
  const r = 1 + yieldBp / 10_000 / f;
  return dates.reduce((pv, _d, i) => pv + (c + (i === dates.length - 1 ? 100 : 0)) / r ** (first + i), 0);
}

/** Interés corrido por cada 100 de nominal (con decimales, para la TIR). */
function accruedPer100(terms: BondTerms, at: Date): number {
  const dates = paymentDates(terms.issueDate, terms.maturity, terms.frequencyMonths);
  const period = currentPeriod(dates, terms.issueDate, at);
  if (!period) return 0;
  const f = 12 / terms.frequencyMonths;
  return ((terms.couponBp / 100 / f) * Math.max(daysBetween(period.start, at), 0)) / Math.max(daysBetween(period.start, period.end), 1);
}

/** Precio limpio (en pb de la par: 10000 = 100 %) para una TIR. */
export function cleanPriceBpForYield(terms: BondTerms, yieldBp: number, at: Date): number | null {
  const dirty = dirtyPriceForYield(terms, yieldBp, at);
  return dirty === null ? null : Math.round((dirty - accruedPer100(terms, at)) * 100);
}

/**
 * TIR (rendimiento al vencimiento) en pb a partir del precio limpio: la tasa
 * que iguala el valor presente de los pagos que quedan con el precio sucio.
 * Se busca por bisección: el precio baja siempre que la tasa sube.
 */
export function yieldBpForCleanPrice(terms: BondTerms, cleanPriceBp: number, at: Date): number | null {
  const target = cleanPriceBp / 100 + accruedPer100(terms, at);
  if (dirtyPriceForYield(terms, 0, at) === null) return null;
  let lo = -5_000; // −50 %
  let hi = 100_000; // 1000 %
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (dirtyPriceForYield(terms, mid, at)! > target) lo = mid;
    else hi = mid;
  }
  return Math.round((lo + hi) / 2);
}

export type Tenor = "corto" | "medio" | "largo";
export const TENOR_LABEL: Record<Tenor, string> = { corto: "Corto (hasta 2 años)", medio: "Medio (2 a 5 años)", largo: "Largo (más de 5 años)" };

/** El plazo que le queda: corto < 2 años ≤ medio ≤ 5 años < largo. */
export function tenorOf(maturity: Date, at: Date): Tenor {
  const years = daysBetween(at, maturity) / 365.25;
  return years < 2 ? "corto" : years <= 5 ? "medio" : "largo";
}

/** Los límites de vencimiento de cada plazo, para filtrar en MongoDB. */
export function tenorRange(tenor: Tenor, at: Date): { from: Date | null; to: Date | null } {
  const two = addMonths(civil(at), 24);
  const five = addMonths(civil(at), 60);
  if (tenor === "corto") return { from: null, to: two };
  if (tenor === "medio") return { from: two, to: five };
  return { from: five, to: null };
}

export const TERMS_MONTHS = [12, 18, 24, 36, 48, 60, 84, 120] as const;

/** "3 años", "18 meses". */
export function termLabel(months: number): string {
  return months % 12 === 0 ? `${months / 12} ${months === 12 ? "año" : "años"}` : `${months} meses`;
}
