// Calificaciones en escala nacional argentina: "AA+(arg)". El rango
// numérico (1 = la mejor) es lo que se guarda para filtrar en MongoDB.

export const RATINGS = ["AAA", "AA+", "AA", "AA-", "A+", "A", "A-", "BBB+", "BBB", "BBB-", "BB+", "BB", "BB-", "B+", "B", "B-", "CCC", "CC", "C", "D"] as const;
export type Rating = (typeof RATINGS)[number];

export function isRating(value: unknown): value is Rating {
  return typeof value === "string" && (RATINGS as readonly string[]).includes(value);
}

/** AAA = 1 … D = 20. */
export function ratingRank(rating: Rating): number {
  return RATINGS.indexOf(rating) + 1;
}

/** "AA+(arg)". */
export function ratingLabel(rating: Rating): string {
  return `${rating}(arg)`;
}

/** Grado de inversión: BBB- o mejor. */
export function isInvestmentGrade(rating: Rating): boolean {
  return ratingRank(rating) <= ratingRank("BBB-");
}

/** Sube, baja o se mantiene. */
export function ratingDirection(from: Rating, to: Rating): "sube" | "baja" | "igual" {
  const d = ratingRank(from) - ratingRank(to);
  return d > 0 ? "sube" : d < 0 ? "baja" : "igual";
}

export const SECTORS = ["Energía", "Petróleo y gas", "Agroindustria", "Telecomunicaciones", "Finanzas", "Infraestructura", "Minería", "Consumo"] as const;
export type Sector = (typeof SECTORS)[number];

export function isSector(value: unknown): value is Sector {
  return typeof value === "string" && (SECTORS as readonly string[]).includes(value);
}
