import { handle } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { generatePaymentsReport } from "@/lib/store/documents";

// Genera el reporte de pagos en PDF y lo guarda en el storage (admin).
export const POST = handle(async (_request: Request, ctx: RouteContext<"/api/emisiones/[id]/reporte">) => {
  await requireAdmin();
  const { id } = await ctx.params;
  return Response.json({ document: await generatePaymentsReport(id) }, { status: 201 });
});
