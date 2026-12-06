import { ApiError, handle, readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { parseRateBp } from "@/lib/money";
import { adjudicate, previewAllocation } from "@/lib/store/book";

// Adjudicar con una tasa de corte { cutoff: "7,50" } (admin). Con
// { preview: true } solo calcula cuánto se emitiría, sin guardar nada.
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/emisiones/[id]/adjudicar">) => {
  await requireAdmin();
  const { id } = await ctx.params;
  const body = await readJson(request);
  const cutoffBp = typeof body.cutoffBp === "number" ? body.cutoffBp : parseRateBp(body.cutoff);
  if (cutoffBp === null) throw new ApiError(400, "Elegí la tasa de corte.");
  if (body.preview) return Response.json(await previewAllocation(id, cutoffBp));
  return Response.json(await adjudicate(id, cutoffBp));
});
