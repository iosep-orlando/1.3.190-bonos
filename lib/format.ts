// Formatos para mostrar, en hora de Buenos Aires (el servidor de Render está
// en UTC). Las fechas civiles (pagos, vencimientos) se guardan a las 12:00
// UTC, así que en Buenos Aires siempre caen el mismo día.

export const TIME_ZONE = "America/Argentina/Buenos_Aires";

const dateTime = new Intl.DateTimeFormat("es-AR", { timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const date = new Intl.DateTimeFormat("es-AR", { timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric" });
const month = new Intl.DateTimeFormat("es-AR", { timeZone: TIME_ZONE, month: "short", year: "numeric" });

const clean = (s: string) => s.replace(/\./g, "").replace(/\u00a0/g, " ").replace(/ de /g, " ");

/** "15 dic 2026, 18:00". */
export function formatDateTime(iso: string | null): string {
  return iso ? clean(dateTime.format(new Date(iso))) : "—";
}

/** "15 dic 2026". */
export function formatDate(iso: string | null): string {
  return iso ? clean(date.format(new Date(iso))) : "—";
}

/** "dic 2026". */
export function formatMonth(iso: string): string {
  return clean(month.format(new Date(iso)));
}

/** "1 orden" / "3 órdenes". */
export function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString("es-AR")} ${n === 1 ? one : many}`;
}

/** Cuánto falta: "2 d 3 h", "1 h 5 min", "8 min". */
export function timeLeft(ms: number): string {
  if (ms <= 0) return "0 min";
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "menos de 1 min";
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d > 0) return h ? `${d} d ${h} h` : `${d} d`;
  if (h > 0) return m ? `${h} h ${m} min` : `${h} h`;
  return `${m} min`;
}

/** Para un <input type="datetime-local">: "AAAA-MM-DDTHH:mm" en hora de Buenos Aires. */
export function toLocalInput(d: Date): string {
  return new Date(d.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 16);
}
