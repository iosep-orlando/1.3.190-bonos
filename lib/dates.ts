/** Suma días a una fecha (UTC). */
export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + Math.round(days * 24 * 60 * 60 * 1000));
}
