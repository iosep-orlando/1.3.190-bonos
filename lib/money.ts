// Dinero en centavos de dólar (enteros) y tasas en puntos básicos
// (1 pb = 0,01 %): con enteros no hay errores de redondeo de coma flotante.

const usd = new Intl.NumberFormat("es-AR", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usdShort = new Intl.NumberFormat("es-AR", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** "US$ 1.234,56". */
export function formatUSD(cents: number): string {
  return usd.format(cents / 100).replace(/ /g, " ");
}

/** "US$ 1.235" (sin centavos, para cifras grandes). */
export function formatUSDShort(cents: number): string {
  return usdShort.format(Math.round(cents / 100)).replace(/ /g, " ");
}

/** "US$ 12,5 M" / "US$ 850 mil" para montos de emisión. */
export function formatUSDCompact(cents: number): string {
  const dollars = cents / 100;
  if (dollars >= 1_000_000) return `US$ ${(dollars / 1_000_000).toLocaleString("es-AR", { maximumFractionDigits: 1 })} M`;
  if (dollars >= 1_000) return `US$ ${(dollars / 1_000).toLocaleString("es-AR", { maximumFractionDigits: 0 })} mil`;
  return formatUSD(cents);
}

/** 750 → "7,50 %". */
export function formatRate(bp: number | null | undefined): string {
  if (bp === null || bp === undefined) return "—";
  return `${(bp / 100).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
}

/** Un precio en pb de la par: 9850 → "98,50". */
export function formatPrice(bp: number | null | undefined): string {
  if (bp === null || bp === undefined) return "—";
  return (bp / 100).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Una variación en pb: +125 → "+1,25 %". */
export function formatChange(bp: number): string {
  const sign = bp > 0 ? "+" : bp < 0 ? "−" : "";
  return `${sign}${formatRate(Math.abs(bp))}`;
}

/**
 * Un número escrito por una persona, en formato argentino o con punto
 * decimal: "1.000", "1.000,50", "1000.5", "7,25". null si no es un número
 * con 2 decimales como mucho.
 */
export function parseDecimal(input: unknown): number | null {
  if (typeof input === "number") return Number.isFinite(input) ? input : null;
  if (typeof input !== "string") return null;
  let s = input.replace(/US\$|\$|%|\s/gi, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Number(s);
}

/** Dólares escritos → centavos (entero), o null. */
export function parseUSD(input: unknown): number | null {
  const n = parseDecimal(input);
  return n === null ? null : Math.round(n * 100);
}

/** Un porcentaje escrito ("7,25") → puntos básicos (725), o null. */
export function parseRateBp(input: unknown): number | null {
  const n = parseDecimal(input);
  return n === null ? null : Math.round(n * 100);
}
