import type { Tenor } from "./finance";
import { parseRateBp } from "./money";
import { isRating, isSector, ratingRank, type Sector } from "./ratings";
import type { ScreenerQuery } from "./store/bonds";


/**
 * Los filtros del screener desde la URL (?calificacion=A-&tirMin=6&tirMax=9
 * &plazo=medio&sector=Energía&orden=tir): lo inválido se ignora.
 */
export function parseScreener(params: Record<string, string | string[] | undefined>): ScreenerQuery {
  const one = (k: string) => {
    const v = params[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const q: ScreenerQuery = {};
  const rating = one("calificacion");
  if (isRating(rating)) q.maxRatingRank = ratingRank(rating);
  const min = parseRateBp(one("tirMin") ?? "");
  if (min !== null) q.minYtmBp = min;
  const max = parseRateBp(one("tirMax") ?? "");
  if (max !== null) q.maxYtmBp = max;
  const tenor = one("plazo");
  if (tenor === "corto" || tenor === "medio" || tenor === "largo") q.tenor = tenor as Tenor;
  const raw = params.sector;
  const sectors = (Array.isArray(raw) ? raw : raw ? raw.split(",") : []).filter(isSector) as Sector[];
  if (sectors.length) q.sectors = sectors;
  const sort = one("orden");
  if (sort === "calificacion") q.sort = "rating";
  else if (sort === "vencimiento") q.sort = "maturity";
  else q.sort = "ytm";
  return q;
}
