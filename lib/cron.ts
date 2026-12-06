import { timingSafeEqual } from "node:crypto";

/** El cron (GitHub Actions) se identifica con "Authorization: Bearer CRON_SECRET". */
export function cronAuthorized(header: string | null, secret = process.env.CRON_SECRET): boolean {
  if (!secret || !header?.startsWith("Bearer ")) return false;
  const given = Buffer.from(header.slice(7));
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
