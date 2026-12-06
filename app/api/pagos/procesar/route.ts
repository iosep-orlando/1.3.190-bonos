import { handle } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { cronAuthorized } from "@/lib/cron";
import { describeResult, processDuePayments } from "@/lib/store/payments";

// Acredita los cupones y amortizaciones vencidos. Lo llama el admin (botón)
// o el cron diario de GitHub Actions con "Authorization: Bearer CRON_SECRET".
export const POST = handle(async (request: Request) => {
  if (!cronAuthorized(request.headers.get("authorization"))) await requireAdmin();
  const result = await processDuePayments();
  return Response.json({ ...result, message: describeResult(result) });
});

